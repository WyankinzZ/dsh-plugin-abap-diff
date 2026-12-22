import type {
  SapDumpDetail,
  SapDumpSummary,
  SapFunctionGroupMembers,
  SapInactiveItem,
  SapObjectRef,
  SapPackageInventory,
  SapSearchHit,
  SapSourceResponse,
  SapTransportDetail,
  SapTransportItem,
  SapTransportObject,
  SapTransportTask,
  TouchedObjectRecord,
} from '../shared/types.ts';
import { hasMcpTool, invokeReadToolResult, tryReadTargetDetailed } from './mcp-reader.ts';
import { buildTargetSpecForRecord, fetchInactiveObjects } from './sap-reconcile.ts';
import {
  buildAdtObjectUrl,
  detectToolOutputError,
  normalizeObjectType,
  parseAdtUrl,
  stripSourceSubpath,
} from './tool-registry.ts';

export interface ObjectImpactQuery {
  serverName: string;
  objectType: string;
  objectName: string;
  objectUrl?: string;
  parent?: string;
}

export interface ObjectImpactResult {
  references: SapObjectRef[];
  rawText: string;
  toolUsed: string;
}

const KNOWN_TYPE_RE =
  /^(PROG|CLAS|INTF|FUGR|FUNC|INCL|TABL|STRU|DOMA|DTEL|DDLS|BDEF|SRVD|SRVB|VIEW|MSAG|DEVC|ENHO|TTYP|DDLX|DCLS)$/i;

function pushRef(
  seen: Set<string>,
  out: SapObjectRef[],
  ref: SapObjectRef,
): void {
  const type = normalizeObjectType(ref.objectType || 'OBJ');
  const name = String(ref.objectName || '').trim().toUpperCase();
  if (!name) return;
  const key = `${type}:${name}:${ref.parent?.toUpperCase() ?? ''}`;
  if (seen.has(key)) return;
  seen.add(key);
  out.push({
    ...ref,
    objectType: type,
    objectName: name,
  });
}

export function parseReferenceList(text: string): SapObjectRef[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const out: SapObjectRef[] = [];
  const seen = new Set<string>();

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object'
          ? ((parsed as Record<string, unknown>).references ??
            (parsed as Record<string, unknown>).callers ??
            (parsed as Record<string, unknown>).dependencies ??
            (parsed as Record<string, unknown>).items ??
            (parsed as Record<string, unknown>).results ??
            (parsed as Record<string, unknown>).nodes ??
            (parsed as Record<string, unknown>).objects)
          : null;
      if (Array.isArray(list)) {
        for (const item of list) {
          if (!item || typeof item !== 'object') continue;
          const rec = item as Record<string, unknown>;
          const urlRaw =
            typeof (
              rec.object_url ??
              rec.objectUrl ??
              rec.uri ??
              rec.URI ??
              rec.url ??
              rec['adtcore:uri']
            ) === 'string'
              ? String(
                  rec.object_url ??
                    rec.objectUrl ??
                    rec.uri ??
                    rec.URI ??
                    rec.url ??
                    rec['adtcore:uri'],
                )
              : undefined;
          const parsedUrl = urlRaw ? parseAdtUrl(urlRaw) : null;
          const rawType = rec.object_type ?? rec.objectType ?? rec.type ?? rec.Type ?? rec['adtcore:type'];
          const rawName =
            rec.object_name ??
            rec.objectName ??
            rec.name ??
            rec.Name ??
            rec['adtcore:name'] ??
            rec.ddls_name;
          const rawDesc = rec.description ?? rec.Description ?? rec['adtcore:description'] ?? rec.text;
          const rawPkg = rec.package_name ?? rec.packageName ?? rec.PackageName ?? rec.package;
          const rawParent = rec.parent ?? rec.function_group;

          const objectType =
            parsedUrl?.objectType && parsedUrl.objectType !== 'OBJ'
              ? parsedUrl.objectType
              : typeof rawType === 'string' && rawType.trim()
                ? normalizeObjectType(rawType)
                : 'OBJ';
          const objectName =
            parsedUrl?.objectName ||
            (typeof rawName === 'string' ? rawName.trim() : '');
          if (!objectName) continue;

          pushRef(seen, out, {
            objectType,
            objectName,
            ...(typeof rawDesc === 'string' && rawDesc.trim() ? { description: rawDesc.trim() } : {}),
            ...(typeof rawPkg === 'string' && rawPkg.trim() ? { packageName: rawPkg.trim() } : {}),
            ...(urlRaw ? { objectUrl: urlRaw } : {}),
            ...(parsedUrl?.parent
              ? { parent: parsedUrl.parent }
              : typeof rawParent === 'string' && rawParent.trim()
                ? { parent: rawParent.trim().toUpperCase() }
                : {}),
          });
        }
        if (out.length > 0) return out;
      }
    } catch {
      // fall through to text parser
    }
  }

  for (const rawLine of trimmed.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const urlMatch = /(\/sap\/bc\/adt\/[^\s"',)]+)/i.exec(line);
    if (urlMatch) {
      const parsed = parseAdtUrl(urlMatch[1]);
      if (parsed) {
        pushRef(seen, out, {
          objectType: parsed.objectType,
          objectName: parsed.objectName,
          objectUrl: urlMatch[1],
          ...(parsed.parent ? { parent: parsed.parent } : {}),
        });
        continue;
      }
    }
    const pairMatch = /\b(PROG|CLAS|INTF|FUGR|FUNC|INCL|TABL|STRU|DOMA|DTEL|DDLS|BDEF|SRVD|SRVB|VIEW|MSAG|DEVC|ENHO|TTYP|DDLX|DCLS)(?:\/[A-Z]+)?\s+([A-Z0-9_/$~-]{2,})(?:\s+[-–:]\s+(.+))?$/i.exec(
      line,
    );
    if (pairMatch && KNOWN_TYPE_RE.test(pairMatch[1])) {
      pushRef(seen, out, {
        objectType: normalizeObjectType(pairMatch[1]),
        objectName: pairMatch[2],
        ...(pairMatch[3]?.trim() ? { description: pairMatch[3].trim() } : {}),
      });
    }
  }
  return out;
}

export async function getObjectImpact(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  query: ObjectImpactQuery,
): Promise<ObjectImpactResult> {
  const serverName = query.serverName.trim();
  const type = normalizeObjectType(query.objectType);
  const name = query.objectName.trim().toUpperCase();
  const parent = query.parent?.trim().toUpperCase();
  const objectUrl = buildAdtObjectUrl({
    objectType: type,
    objectName: name,
    parent,
    objectUrl: stripSourceSubpath(query.objectUrl),
  });

  const attempts: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  if (type === 'DDLS') {
    if (hasMcpTool(ctx, `mcp__${serverName}__GetCDSDependencies`)) {
      attempts.push({
        toolName: 'GetCDSDependencies',
        args: { ddls_name: name, dependency_level: 'hierarchy', with_associations: true },
      });
    }
    if (objectUrl && hasMcpTool(ctx, `mcp__${serverName}__FindReferences`)) {
      attempts.push({ toolName: 'FindReferences', args: { object_url: objectUrl } });
    }
  } else {
    if (objectUrl && hasMcpTool(ctx, `mcp__${serverName}__FindReferences`)) {
      attempts.push({ toolName: 'FindReferences', args: { object_url: objectUrl } });
    }
    if (
      objectUrl &&
      (type === 'CLAS' || type === 'FUNC' || type === 'PROG' || type === 'INTF') &&
      hasMcpTool(ctx, `mcp__${serverName}__GetCallersOf`)
    ) {
      attempts.push({
        toolName: 'GetCallersOf',
        args: { object_uri: objectUrl, max_depth: 3 },
      });
    }
  }

  if (attempts.length === 0 && hasMcpTool(ctx, `mcp__${serverName}__SAP`)) {
    if (type === 'DDLS') {
      attempts.push({
        toolName: 'SAP',
        args: {
          action: 'read',
          target: `CDS_DEPS ${name}`,
        },
      });
      attempts.push({
        toolName: 'SAP',
        args: {
          action: 'analyze',
          params: { type: 'cds_impact', cds_view: name },
        },
      });
    } else if (objectUrl) {
      attempts.push({
        toolName: 'SAP',
        args: {
          action: 'analyze',
          params: { type: 'references', object_url: objectUrl },
        },
      });
    } else {
      attempts.push({
        toolName: 'SAP',
        args: {
          action: 'analyze',
          params: { type: 'callers', object_type: type, object_name: name },
        },
      });
    }
  }

  if (attempts.length === 0) {
    throw new Error(`系统 ${serverName} 未挂载 FindReferences / GetCDSDependencies / GetCallersOf / SAP 工具`);
  }

  const combinedRefs: SapObjectRef[] = [];
  const seen = new Set<string>();
  const rawParts: string[] = [];
  const toolsUsed: string[] = [];
  let lastError: string | null = null;

  for (const attempt of attempts) {
    const res = await invokeReadToolResult(ctx, serverName, attempt.toolName, attempt.args);
    if (res.output === null) {
      lastError = res.error || `${attempt.toolName} 调用失败或超时`;
      continue;
    }
    const err = detectToolOutputError(undefined, res.output);
    if (err) {
      lastError = err;
      continue;
    }
    toolsUsed.push(attempt.toolName);
    rawParts.push(res.output);
    for (const r of parseReferenceList(res.output)) {
      pushRef(seen, combinedRefs, r);
    }
  }

  if (toolsUsed.length === 0 && lastError) {
    throw new Error(lastError);
  }

  return {
    references: combinedRefs,
    rawText: rawParts.join('\n\n'),
    toolUsed: toolsUsed.join(' + '),
  };
}

export interface SapSearchQuery {
  serverName: string;
  query: string;
  objectType?: string;
  limit?: number;
}

export interface SapSourceQuery {
  serverName: string;
  objectType: string;
  objectName: string;
  includeType?: string;
  parent?: string;
  objectUrl?: string;
  previewRows?: number;
}

export interface SapTransportQuery {
  serverName: string;
  user?: string;
}

export interface SapDumpsQuery {
  serverName: string;
  user?: string;
  program?: string;
  limit?: number;
}

function detectLanguageForType(objectType: string): 'abap' | 'cds' | 'json' {
  const t = normalizeObjectType(objectType);
  if (t === 'DDLS' || t === 'BDEF' || t === 'SRVD' || t === 'DDLX' || t === 'DCLS') return 'cds';
  if (t === 'SRVB' || t === 'UI5') return 'json';
  return 'abap';
}

export function parseJsonFlexible(text: string): unknown | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith('[') && !trimmed.startsWith('{')) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

export async function searchSapObjects(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  query: SapSearchQuery,
): Promise<SapSearchHit[]> {
  const serverName = query.serverName.trim();
  const q = query.query.trim();
  if (!q) return [];
  const limit = Math.min(50, Math.max(1, Math.floor(query.limit ?? 30)));
  const objectTypeFilter = query.objectType?.trim().toUpperCase() || undefined;

  let out: string | null = null;
  let callError: string | undefined;
  if (hasMcpTool(ctx, `mcp__${serverName}__SearchObject`)) {
    const res = await invokeReadToolResult(ctx, serverName, 'SearchObject', {
      query: q,
      maxResults: limit,
      ...(objectTypeFilter ? { object_type: objectTypeFilter } : {}),
    });
    out = res.output;
    callError = res.error;
  } else if (hasMcpTool(ctx, `mcp__${serverName}__SAP`)) {
    const res = await invokeReadToolResult(ctx, serverName, 'SAP', {
      action: 'search',
      target: q,
      params: objectTypeFilter ? { type: objectTypeFilter, max: limit } : { maxResults: limit },
    });
    out = res.output;
    callError = res.error;
  } else {
    throw new Error(`系统 ${serverName} 未挂载 SearchObject 或 SAP 工具`);
  }

  if (out === null) {
    throw new Error(callError || `${serverName} SearchObject 调用失败或超时`);
  }
  const err = detectToolOutputError(undefined, out);
  if (err) throw new Error(err);

  const refs = parseReferenceList(out);
  return refs.slice(0, limit).map((ref) => ({
    serverName,
    objectType: ref.objectType,
    objectName: ref.objectName,
    ...(ref.description ? { description: ref.description } : {}),
    ...(ref.packageName ? { packageName: ref.packageName } : {}),
    ...(ref.objectUrl ? { objectUrl: ref.objectUrl } : {}),
    ...(ref.parent ? { parent: ref.parent } : {}),
  }));
}

export async function readSapObjectSource(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  query: SapSourceQuery,
): Promise<SapSourceResponse> {
  const serverName = query.serverName.trim();
  const objectType = normalizeObjectType(query.objectType);
  const objectName = query.objectName.trim().toUpperCase();
  const includeRaw = query.includeType?.trim().toLowerCase();
  const includeType = includeRaw && includeRaw !== 'main' ? includeRaw : undefined;
  const parent = query.parent?.trim().toUpperCase() || undefined;
  const resolvedUrl =
    query.objectUrl?.trim() ||
    buildAdtObjectUrl({
      objectType,
      objectName,
      includeType,
      parent,
    });
  const baseLanguage = detectLanguageForType(objectType);
  const cappedRows = Math.min(50, Math.max(0, Math.floor(query.previewRows ?? 0)));

  const syntheticRecord: TouchedObjectRecord = {
    filePath:
      objectType === 'FUNC' && parent
        ? `${serverName}/FUGR/${parent}/${objectName}.func.abap`
        : `${serverName}/${objectType}/${objectName}.abap`,
    serverName,
    objectType,
    objectName,
    includeType,
    language: baseLanguage,
    objectUrl: resolvedUrl,
    changeKind: 'M',
    active: true,
    additions: 0,
    deletions: 0,
    lastTool: 'GetSource',
    updatedAt: '',
  };

  const readRes = await tryReadTargetDetailed(ctx, buildTargetSpecForRecord(ctx, syntheticRecord));
  const sourceText = readRes.source;

  let language = baseLanguage;
  if (sourceText && (sourceText.trim().startsWith('{') || sourceText.trim().startsWith('['))) {
    language = 'json';
  }

  let tablePreviewText: string | undefined;
  if (objectType === 'TABL' && cappedRows > 0) {
    let previewOut: string | null = null;
    if (hasMcpTool(ctx, `mcp__${serverName}__GetTableContents`)) {
      const res = await invokeReadToolResult(ctx, serverName, 'GetTableContents', {
        table_name: objectName,
        max_rows: cappedRows,
      });
      previewOut = res.output;
    } else if (hasMcpTool(ctx, `mcp__${serverName}__SAP`)) {
      const res = await invokeReadToolResult(ctx, serverName, 'SAP', {
        action: 'query',
        target: `TABL_CONTENTS ${objectName}`,
        params: { max_rows: cappedRows },
      });
      previewOut = res.output;
    }
    if (previewOut !== null) {
      const previewErr = detectToolOutputError(undefined, previewOut);
      if (!previewErr && previewOut.trim()) {
        tablePreviewText = previewOut;
      }
    }
  }

  if (sourceText === null && !tablePreviewText) {
    throw new Error(readRes.error || `无法读取 ${objectType} ${objectName} 源码`);
  }

  return {
    serverName,
    objectType,
    objectName,
    ...(includeType ? { includeType } : {}),
    ...(parent ? { parent } : {}),
    language,
    sourceText: sourceText ?? '',
    fetchedAt: new Date().toISOString(),
    ...(tablePreviewText ? { tablePreviewText } : {}),
  };
}

function parseTransportsOutput(text: string): SapTransportItem[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const out: SapTransportItem[] = [];
  const seen = new Set<string>();

  const pushItem = (item: SapTransportItem) => {
    const tr = item.trkorr.trim().toUpperCase();
    if (!tr || seen.has(tr)) return;
    seen.add(tr);
    out.push({ ...item, trkorr: tr });
  };

  const parsed = parseJsonFlexible(trimmed);
  if (parsed) {
    const list = Array.isArray(parsed)
      ? parsed
      : typeof parsed === 'object'
        ? ((parsed as Record<string, unknown>).transports ??
          (parsed as Record<string, unknown>).requests ??
          (parsed as Record<string, unknown>).workbench ??
          (parsed as Record<string, unknown>).customizing ??
          (parsed as Record<string, unknown>).items ??
          (parsed as Record<string, unknown>).results)
        : null;
    if (Array.isArray(list)) {
      for (const entry of list) {
        if (typeof entry === 'string') {
          const m = /\b([A-Z]\w{2}K\d{5,})\b/i.exec(entry);
          if (m) pushItem({ trkorr: m[1] });
          continue;
        }
        if (!entry || typeof entry !== 'object') continue;
        const rec = entry as Record<string, unknown>;
        const trkorr = String(
          rec.trkorr ?? rec.transport ?? rec.number ?? rec.request ?? rec.id ?? '',
        ).trim();
        if (!trkorr) continue;
        pushItem({
          trkorr,
          type: typeof (rec.type ?? rec.trfunction) === 'string' ? String(rec.type ?? rec.trfunction) : undefined,
          status: typeof (rec.status ?? rec.trstatus) === 'string' ? String(rec.status ?? rec.trstatus) : undefined,
          statusText: typeof rec.statusText === 'string' && rec.statusText.trim() ? rec.statusText.trim() : undefined,
          bucket: typeof rec.bucket === 'string' && rec.bucket.trim() ? rec.bucket.trim().toLowerCase() : undefined,
          owner: typeof (rec.owner ?? rec.as4user ?? rec.user) === 'string' ? String(rec.owner ?? rec.as4user ?? rec.user) : undefined,
          description: typeof (rec.description ?? rec.as4text ?? rec.text) === 'string' ? String(rec.description ?? rec.as4text ?? rec.text) : undefined,
          targetSystem: typeof (rec.targetSystem ?? rec.tarsystem ?? rec.target) === 'string' ? String(rec.targetSystem ?? rec.tarsystem ?? rec.target) : undefined,
          tasksCount: Array.isArray(rec.tasks)
            ? rec.tasks.length
            : typeof rec.tasksCount === 'number'
              ? rec.tasksCount
              : undefined,
        });
      }
      if (out.length > 0) return out;
    }
  }

  for (const rawLine of trimmed.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const m = /\b([A-Z][A-Z0-9]{2}K\d{5,})\b(?:\s*[:|-]?\s*(.+))?/i.exec(line);
    if (m) {
      pushItem({
        trkorr: m[1],
        ...(m[2]?.trim() ? { description: m[2].trim() } : {}),
      });
    }
  }
  return out;
}

function extractUserFromConnectionInfo(text: string): string | undefined {
  const parsed = parseJsonFlexible(text);
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const rec = parsed as Record<string, unknown>;
    const raw = rec.user ?? rec.username ?? rec.user_name ?? rec.sy_uname ?? rec.syUname;
    if (typeof raw === 'string' && raw.trim()) return raw.trim().toUpperCase();
  }
  const m = /\b(?:user(?:_?name)?|sy-uname)\s*[:=]\s*([A-Z0-9_$-]{2,})/i.exec(text);
  return m?.[1]?.toUpperCase();
}

export async function listSapTransports(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  query: SapTransportQuery,
): Promise<SapTransportItem[]> {
  const serverName = query.serverName.trim();
  let user = query.user?.trim().toUpperCase() || undefined;
  let lastErr: string | null = null;

  if (hasMcpTool(ctx, `mcp__${serverName}__ListTransports`)) {
    const res = await invokeReadToolResult(
      ctx,
      serverName,
      'ListTransports',
      user ? { user } : {},
    );
    if (res.output !== null) {
      const err = detectToolOutputError(undefined, res.output);
      if (!err) {
        return parseTransportsOutput(res.output);
      }
      lastErr = err;
    } else if (res.error) {
      lastErr = res.error;
    }
  }

  if (hasMcpTool(ctx, `mcp__${serverName}__GetUserTransports`)) {
    if (!user && hasMcpTool(ctx, `mcp__${serverName}__GetConnectionInfo`)) {
      const connRes = await invokeReadToolResult(ctx, serverName, 'GetConnectionInfo', {});
      if (connRes.output) {
        user = extractUserFromConnectionInfo(connRes.output);
      }
    }
    if (!user) {
      lastErr = '未获取到当前 SAP 用户名，请在上方筛选框输入用户名后重试';
    } else {
      const res = await invokeReadToolResult(ctx, serverName, 'GetUserTransports', {
        user_name: user,
      });
      if (res.output !== null) {
        const err = detectToolOutputError(undefined, res.output);
        if (!err) {
          return parseTransportsOutput(res.output);
        }
        lastErr = err;
      } else if (res.error) {
        lastErr = res.error;
      }
    }
  }

  if (hasMcpTool(ctx, `mcp__${serverName}__SAP`)) {
    const res = await invokeReadToolResult(ctx, serverName, 'SAP', {
      action: 'system',
      params: user ? { type: 'list_transports', user } : { type: 'list_transports' },
    });
    if (res.output !== null) {
      const err = detectToolOutputError(undefined, res.output);
      if (!err) {
        return parseTransportsOutput(res.output);
      }
      lastErr = err;
    } else if (res.error) {
      lastErr = res.error;
    }
  }

  if (lastErr) throw new Error(lastErr);
  throw new Error(`系统 ${serverName} 未挂载 ListTransports / GetUserTransports / SAP 工具`);
}

function normalizeTransportObject(raw: unknown): SapTransportObject | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const objectName = String(rec.name ?? rec.obj_name ?? rec.object_name ?? '').trim();
  if (!objectName) return null;
  const rawType = String(rec.wbtype ?? rec.type ?? rec.object ?? 'OBJ').trim();
  let objectType = normalizeObjectType(rawType);
  if (objectType === 'REPS' || objectType === 'REPT') objectType = 'PROG';
  if (objectType === 'FUNC') objectType = 'FUNC';
  return {
    ...(typeof rec.pgmid === 'string' && rec.pgmid.trim() ? { pgmid: rec.pgmid.trim() } : {}),
    objectType,
    rawType: typeof rec.type === 'string' ? rec.type.trim() : rawType,
    objectName,
    ...(typeof (rec.info ?? rec.description) === 'string' && String(rec.info ?? rec.description).trim()
      ? { info: String(rec.info ?? rec.description).trim() }
      : {}),
  };
}

export async function getSapTransportDetail(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  query: { serverName: string; trkorr: string },
): Promise<SapTransportDetail> {
  const serverName = query.serverName.trim();
  const trkorr = query.trkorr.trim().toUpperCase();
  if (!trkorr) throw new Error('Missing trkorr');

  let out: string | null = null;
  let callError: string | undefined;
  if (hasMcpTool(ctx, `mcp__${serverName}__GetTransport`)) {
    const res = await invokeReadToolResult(ctx, serverName, 'GetTransport', { transport: trkorr });
    out = res.output;
    callError = res.error;
  } else if (hasMcpTool(ctx, `mcp__${serverName}__SAP`)) {
    const res = await invokeReadToolResult(ctx, serverName, 'SAP', {
      action: 'system',
      params: { type: 'get_transport', transport: trkorr },
    });
    out = res.output;
    callError = res.error;
  } else {
    throw new Error(`系统 ${serverName} 未挂载 GetTransport 或 SAP 工具`);
  }

  if (out === null) throw new Error(callError || `${serverName} 读取 TR ${trkorr} 失败`);
  const err = detectToolOutputError(undefined, out);
  if (err) throw new Error(err);

  const parsed = parseJsonFlexible(out);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      trkorr,
      description: out.trim().slice(0, 300),
      objects: [],
      tasks: [],
    };
  }

  const rec = parsed as Record<string, unknown>;
  const directObjects: SapTransportObject[] = [];
  if (Array.isArray(rec.objects)) {
    for (const o of rec.objects) {
      const norm = normalizeTransportObject(o);
      if (norm) directObjects.push(norm);
    }
  }

  const tasks: SapTransportTask[] = [];
  if (Array.isArray(rec.tasks)) {
    for (const t of rec.tasks) {
      if (!t || typeof t !== 'object') continue;
      const tr = t as Record<string, unknown>;
      const tNum = String(tr.number ?? tr.trkorr ?? '').trim().toUpperCase();
      if (!tNum) continue;
      const tObjs: SapTransportObject[] = [];
      if (Array.isArray(tr.objects)) {
        for (const o of tr.objects) {
          const norm = normalizeTransportObject(o);
          if (norm) tObjs.push(norm);
        }
      }
      tasks.push({
        trkorr: tNum,
        ...(typeof tr.owner === 'string' && tr.owner.trim() ? { owner: tr.owner.trim() } : {}),
        ...(typeof tr.type === 'string' && tr.type.trim() ? { type: tr.type.trim() } : {}),
        ...(typeof tr.status === 'string' && tr.status.trim() ? { status: tr.status.trim() } : {}),
        ...(typeof tr.statusText === 'string' && tr.statusText.trim() ? { statusText: tr.statusText.trim() } : {}),
        ...(typeof tr.description === 'string' && tr.description.trim() ? { description: tr.description.trim() } : {}),
        objects: tObjs,
      });
    }
  }

  return {
    trkorr: String(rec.number ?? rec.trkorr ?? trkorr).trim().toUpperCase(),
    ...(typeof rec.owner === 'string' && rec.owner.trim() ? { owner: rec.owner.trim() } : {}),
    ...(typeof rec.description === 'string' && rec.description.trim() ? { description: rec.description.trim() } : {}),
    ...(typeof rec.type === 'string' && rec.type.trim() ? { type: rec.type.trim() } : {}),
    ...(typeof rec.status === 'string' && rec.status.trim() ? { status: rec.status.trim() } : {}),
    ...(typeof rec.statusText === 'string' && rec.statusText.trim() ? { statusText: rec.statusText.trim() } : {}),
    ...(typeof (rec.target ?? rec.targetSystem) === 'string' && String(rec.target ?? rec.targetSystem).trim()
      ? { targetSystem: String(rec.target ?? rec.targetSystem).trim() }
      : {}),
    ...(typeof rec.changedAt === 'string' && rec.changedAt.trim() ? { changedAt: rec.changedAt.trim() } : {}),
    ...(typeof rec.client === 'string' && rec.client.trim() ? { client: rec.client.trim() } : {}),
    objects: directObjects,
    tasks,
  };
}

function parseDumpsOutput(text: string): SapDumpSummary[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const out: SapDumpSummary[] = [];
  const seen = new Set<string>();

  const parsed = parseJsonFlexible(trimmed);
  if (parsed) {
    const list = Array.isArray(parsed)
      ? parsed
      : typeof parsed === 'object'
        ? ((parsed as Record<string, unknown>).dumps ??
          (parsed as Record<string, unknown>).items ??
          (parsed as Record<string, unknown>).results)
        : null;
    if (Array.isArray(list)) {
      for (const entry of list) {
        if (!entry || typeof entry !== 'object') continue;
        const rec = entry as Record<string, unknown>;
        const dumpId = String(rec.dumpId ?? rec.dump_id ?? rec.id ?? '').trim();
        if (!dumpId || seen.has(dumpId)) continue;
        seen.add(dumpId);
        const atRaw = typeof rec.at === 'string' ? rec.at : undefined;
        const isoMatch = atRaw ? /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})/.exec(atRaw) : null;
        out.push({
          dumpId,
          exceptionType: typeof (rec.exceptionType ?? rec.errorType ?? rec.exception ?? rec.error) === 'string'
            ? String(rec.exceptionType ?? rec.errorType ?? rec.exception ?? rec.error)
            : undefined,
          program: typeof (rec.program ?? rec.object ?? rec.report) === 'string'
            ? String(rec.program ?? rec.object ?? rec.report)
            : undefined,
          user: typeof (rec.user ?? rec.uname) === 'string' ? String(rec.user ?? rec.uname) : undefined,
          date: typeof rec.date === 'string' ? rec.date : isoMatch?.[1],
          time: typeof rec.time === 'string' ? rec.time : isoMatch?.[2],
          summary: typeof (rec.summary ?? rec.message ?? rec.title) === 'string'
            ? String(rec.summary ?? rec.message ?? rec.title)
            : undefined,
        });
      }
      if (out.length > 0) return out;
    }
  }

  for (const rawLine of trimmed.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const m = /^([A-Za-z0-9_.:-]{4,})\s+(?:([A-Z0-9_]+)\s+)?(?:in\s+([A-Z0-9_/$~]+)\s*)?(?:[-–:]\s*(.+))?$/i.exec(line);
    if (m && !/^(no dumps|total|count)/i.test(line)) {
      if (seen.has(m[1])) continue;
      seen.add(m[1]);
      out.push({
        dumpId: m[1],
        ...(m[2] ? { exceptionType: m[2] } : {}),
        ...(m[3] ? { program: m[3] } : {}),
        summary: m[4]?.trim() || line,
      });
    }
  }
  return out;
}

export async function listSapDumps(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  query: SapDumpsQuery,
): Promise<SapDumpSummary[]> {
  const serverName = query.serverName.trim();
  const limit = Math.min(50, Math.max(1, Math.floor(query.limit ?? 15)));
  const user = query.user?.trim().toUpperCase() || undefined;
  const program = query.program?.trim().toUpperCase() || undefined;

  let out: string | null = null;
  let callError: string | undefined;
  if (hasMcpTool(ctx, `mcp__${serverName}__ListDumps`)) {
    const res = await invokeReadToolResult(ctx, serverName, 'ListDumps', {
      max_results: limit,
      ...(user ? { user } : {}),
      ...(program ? { program } : {}),
    });
    out = res.output;
    callError = res.error;
  } else if (hasMcpTool(ctx, `mcp__${serverName}__SAP`)) {
    const res = await invokeReadToolResult(ctx, serverName, 'SAP', {
      action: 'analyze',
      params: {
        type: 'list_dumps',
        max_results: limit,
        ...(user ? { user } : {}),
        ...(program ? { program } : {}),
      },
    });
    out = res.output;
    callError = res.error;
  } else {
    throw new Error(`系统 ${serverName} 未挂载 ListDumps 或 SAP 工具`);
  }

  if (out === null) throw new Error(callError || `${serverName} ListDumps 调用失败或超时`);
  const err = detectToolOutputError(undefined, out);
  if (err) throw new Error(err);

  return parseDumpsOutput(out).slice(0, limit);
}

export async function getSapDumpDetail(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  query: { serverName: string; dumpId: string },
): Promise<SapDumpDetail> {
  const serverName = query.serverName.trim();
  const dumpId = query.dumpId.trim();
  if (!dumpId) throw new Error('Missing dumpId');

  let out: string | null = null;
  let callError: string | undefined;
  if (hasMcpTool(ctx, `mcp__${serverName}__GetDump`)) {
    const res = await invokeReadToolResult(ctx, serverName, 'GetDump', { dump_id: dumpId });
    out = res.output;
    callError = res.error;
  } else if (hasMcpTool(ctx, `mcp__${serverName}__SAP`)) {
    const res = await invokeReadToolResult(ctx, serverName, 'SAP', {
      action: 'analyze',
      params: { type: 'get_dump', dump_id: dumpId },
    });
    out = res.output;
    callError = res.error;
  } else {
    throw new Error(`系统 ${serverName} 未挂载 GetDump 或 SAP 工具`);
  }

  if (out === null) throw new Error(callError || `${serverName} GetDump 调用失败或超时`);
  const err = detectToolOutputError(undefined, out);
  if (err) throw new Error(err);

  const firstLine = out.split(/\r?\n/).find((l) => l.trim().length > 0)?.trim();
  return {
    dumpId,
    ...(firstLine ? { summary: firstLine.slice(0, 180) } : {}),
    rawText: out,
  };
}

export async function listSapInactiveObjects(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  query: { serverName: string },
): Promise<SapInactiveItem[]> {
  const serverName = query.serverName.trim();
  const res = await fetchInactiveObjects(ctx, serverName);
  if (!res.supported && res.error) {
    throw new Error(res.error);
  }
  const items: SapInactiveItem[] = [];
  for (const key of res.parsed.keys) {
    const colon = key.indexOf(':');
    const objectType = colon > 0 ? key.slice(0, colon) : 'OBJ';
    const objectName = colon > 0 ? key.slice(colon + 1) : key;
    const objectUrl = buildAdtObjectUrl({ objectType, objectName });
    items.push({
      serverName,
      objectType,
      objectName,
      ...(objectUrl ? { objectUrl } : {}),
    });
  }
  for (const name of res.parsed.untypedNames) {
    items.push({
      serverName,
      objectType: 'OBJ',
      objectName: name,
    });
  }
  return items.sort((a, b) => a.objectName.localeCompare(b.objectName));
}

export async function getSapPackageInventory(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  query: { serverName: string; packageName: string },
): Promise<SapPackageInventory> {
  const serverName = query.serverName.trim();
  const packageName = query.packageName.trim().toUpperCase();
  if (!packageName) throw new Error('Missing packageName');

  let out: string | null = null;
  let callError: string | undefined;
  if (hasMcpTool(ctx, `mcp__${serverName}__GetPackage`)) {
    const res = await invokeReadToolResult(ctx, serverName, 'GetPackage', { package_name: packageName });
    out = res.output;
    callError = res.error;
  } else if (hasMcpTool(ctx, `mcp__${serverName}__SAP`)) {
    const res = await invokeReadToolResult(ctx, serverName, 'SAP', {
      action: 'read',
      target: `DEVC ${packageName}`,
      params: { inventory: true },
    });
    out = res.output;
    callError = res.error;
  } else {
    throw new Error(`系统 ${serverName} 未挂载 GetPackage 或 SAP 工具`);
  }

  if (out === null) throw new Error(callError || `${serverName} 读取开发包 ${packageName} 失败`);
  const err = detectToolOutputError(undefined, out);
  if (err) throw new Error(err);

  const subpackages: Array<{ name: string; description?: string }> = [];
  const subSeen = new Set<string>();
  const objects: SapSearchHit[] = [];
  const objSeen = new Set<string>();
  let description: string | undefined;

  const parsed = parseJsonFlexible(out);
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const rec = parsed as Record<string, unknown>;
    if (typeof rec.description === 'string' && rec.description.trim()) {
      description = rec.description.trim();
    }
    const rawSubs = Array.isArray(rec.subpackages)
      ? rec.subpackages
      : Array.isArray(rec.subPackages)
        ? rec.subPackages
        : [];
    for (const sub of rawSubs) {
      if (typeof sub === 'string' && sub.trim()) {
        const name = sub.trim().toUpperCase();
        if (!subSeen.has(name) && name !== packageName) {
          subSeen.add(name);
          subpackages.push({ name });
        }
      } else if (sub && typeof sub === 'object') {
        const sr = sub as Record<string, unknown>;
        const name = String(sr.name ?? sr.devclass ?? sr.package ?? '').trim().toUpperCase();
        if (name && !subSeen.has(name) && name !== packageName) {
          subSeen.add(name);
          const desc = typeof (sr.description ?? sr.ctext) === 'string' ? String(sr.description ?? sr.ctext).trim() : undefined;
          subpackages.push({ name, ...(desc ? { description: desc } : {}) });
        }
      }
    }

    const rawObjs = Array.isArray(rec.objects)
      ? rec.objects
      : Array.isArray(rec.items)
        ? rec.items
        : Array.isArray(rec.results)
          ? rec.results
          : [];
    for (const entry of rawObjs) {
      if (!entry || typeof entry !== 'object') continue;
      const er = entry as Record<string, unknown>;
      const rawType = String(er.type ?? er.object_type ?? er.objectType ?? er.object ?? 'OBJ').trim();
      const objectType = normalizeObjectType(rawType);
      const objectName = String(er.name ?? er.obj_name ?? er.object_name ?? er.objectName ?? '').trim().toUpperCase();
      if (!objectName) continue;
      if (objectType === 'DEVC') {
        if (objectName !== packageName && !subSeen.has(objectName)) {
          subSeen.add(objectName);
          const desc = typeof er.description === 'string' ? er.description.trim() : undefined;
          subpackages.push({ name: objectName, ...(desc ? { description: desc } : {}) });
        }
        continue;
      }
      const key = `${objectType}:${objectName}`;
      if (objSeen.has(key)) continue;
      objSeen.add(key);
      const author = typeof er.author === 'string' && er.author.trim() ? er.author.trim() : undefined;
      const rawDesc = typeof er.description === 'string' && er.description.trim() ? er.description.trim() : author ? `作者: ${author}` : undefined;
      const objectUrl = buildAdtObjectUrl({ objectType, objectName });
      objects.push({
        serverName,
        objectType,
        objectName,
        packageName,
        ...(rawDesc ? { description: rawDesc } : {}),
        ...(objectUrl ? { objectUrl } : {}),
      });
    }
  } else {
    for (const ref of parseReferenceList(out)) {
      if (ref.objectType === 'DEVC') {
        if (ref.objectName !== packageName && !subSeen.has(ref.objectName)) {
          subSeen.add(ref.objectName);
          subpackages.push({ name: ref.objectName, ...(ref.description ? { description: ref.description } : {}) });
        }
        continue;
      }
      const key = `${ref.objectType}:${ref.objectName}`;
      if (objSeen.has(key)) continue;
      objSeen.add(key);
      objects.push({
        serverName,
        ...ref,
        packageName: ref.packageName || packageName,
      });
    }
  }

  objects.sort((a, b) => a.objectType.localeCompare(b.objectType) || a.objectName.localeCompare(b.objectName));
  subpackages.sort((a, b) => a.name.localeCompare(b.name));

  return {
    serverName,
    packageName,
    ...(description ? { description } : {}),
    subpackages,
    objects,
    fetchedAt: new Date().toISOString(),
  };
}

export async function getSapFunctionGroupMembers(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  query: { serverName: string; functionGroup: string },
): Promise<SapFunctionGroupMembers> {
  const serverName = query.serverName.trim();
  const functionGroup = query.functionGroup.trim().toUpperCase();
  if (!functionGroup || !/^[A-Z0-9_/$~-]+$/.test(functionGroup)) {
    throw new Error('Invalid functionGroup');
  }

  const functions: Array<{ name: string; description?: string }> = [];
  const fnSeen = new Set<string>();
  const includes: string[] = [];
  const incSeen = new Set<string>();

  const pushFn = (nameRaw: unknown, descRaw?: unknown) => {
    const name = typeof nameRaw === 'string' ? nameRaw.trim().toUpperCase() : '';
    if (!name || fnSeen.has(name)) return;
    fnSeen.add(name);
    const description = typeof descRaw === 'string' && descRaw.trim() ? descRaw.trim() : undefined;
    functions.push({ name, ...(description ? { description } : {}) });
  };

  if (hasMcpTool(ctx, `mcp__${serverName}__GetFunctionGroup`)) {
    const res = await invokeReadToolResult(ctx, serverName, 'GetFunctionGroup', {
      function_group: functionGroup,
    });
    if (res.output) {
      const parsed = parseJsonFlexible(res.output);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const rec = parsed as Record<string, unknown>;
        const rawFms = Array.isArray(rec.functions)
          ? rec.functions
          : Array.isArray(rec.function_modules)
            ? rec.function_modules
            : [];
        for (const fm of rawFms) {
          if (typeof fm === 'string') pushFn(fm);
          else if (fm && typeof fm === 'object') {
            const fr = fm as Record<string, unknown>;
            pushFn(fr.name ?? fr.funcname, fr.description ?? fr.stext);
          }
        }
      }
    }
  } else if (hasMcpTool(ctx, `mcp__${serverName}__SAP`)) {
    // Query TFDIR + TFTIT for function modules belonging to SAPL<FUGR>
    const pname = `SAPL${functionGroup}`;
    const sqlRes = await invokeReadToolResult(ctx, serverName, 'SAP', {
      action: 'query',
      target: 'SQL',
      params: {
        sql_query: `SELECT b~funcname, t~stext FROM tfdir AS b LEFT JOIN tftit AS t ON t~funcname = b~funcname AND t~spras = @sy-langu WHERE b~pname = '${pname}' ORDER BY b~funcname`,
        max_rows: 100,
      },
    });
    if (sqlRes.output) {
      const parsed = parseJsonFlexible(sqlRes.output);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const rows = (parsed as Record<string, unknown>).Rows ?? (parsed as Record<string, unknown>).rows;
        if (Array.isArray(rows)) {
          for (const r of rows) {
            if (!r || typeof r !== 'object') continue;
            const rr = r as Record<string, unknown>;
            pushFn(rr.FUNCNAME ?? rr.funcname, rr.STEXT ?? rr.stext);
          }
        }
      }
    }

    // Read main SAPL<FUGR> program to extract global TOP / F01 / UXX includes
    const progRes = await invokeReadToolResult(ctx, serverName, 'SAP', {
      action: 'read',
      target: `PROG ${pname}`,
      params: { include_context: false },
    });
    if (progRes.output) {
      for (const rawLine of progRes.output.split(/\r?\n/)) {
        if (/^\s*(?:\*|")/.test(rawLine)) continue;
        const m = /^\s*INCLUDE\s+([A-Z0-9_/$~-]+)\s*(?:\.|,)/i.exec(rawLine);
        if (m?.[1]) {
          const inc = m[1].toUpperCase();
          if (!incSeen.has(inc)) {
            incSeen.add(inc);
            includes.push(inc);
          }
        }
      }
    }
  } else {
    throw new Error(`系统 ${serverName} 未挂载 GetFunctionGroup 或 SAP 工具`);
  }

  functions.sort((a, b) => a.name.localeCompare(b.name));
  return {
    serverName,
    functionGroup,
    functions,
    includes,
    fetchedAt: new Date().toISOString(),
  };
}
