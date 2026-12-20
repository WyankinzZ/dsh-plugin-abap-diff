import { createTwoFilesPatch, diffLines } from 'diff';
import type {
  DiffDetailResponse,
  ObjectSyncStatus,
  ReconcileSummary,
  TouchedObjectRecord,
  TrackingSession,
} from '../shared/types.ts';
import { hasMcpTool, invokeReadToolResult, tryReadTarget } from './mcp-reader.ts';
import { mapWithConcurrency, type SessionStore } from './session-store.ts';
import type { ShadowGitRepo } from './shadow-git.ts';
import {
  buildReadCalls,
  detectToolOutputError,
  normalizeNewlines,
  normalizeObjectType,
  parseAdtUrl,
  type ObjectTargetSpec,
} from './tool-registry.ts';

export interface ReconcileOptions {
  checkInactive?: boolean;
  checkDrift?: boolean;
  filePath?: string;
}

export interface ReconcilePatchEntry {
  filePath: string;
  active?: boolean | null;
  syncStatus: ObjectSyncStatus;
}

export interface InactiveParseResult {
  keys: Set<string>;
  untypedNames: Set<string>;
}

const INACTIVE_OBJECT_TYPE_PATTERN =
  'PROG|CLAS|INTF|FUGR|FUNC|INCL|TABL|STRU|DOMA|DTEL|DDLS|BDEF|SRVD|SRVB|VIEW|MSAG|DEVC|ENHO|TTYP|DDLX|DCLS';
const INACTIVE_JSON_PAIR_RE = new RegExp(
  `^(${INACTIVE_OBJECT_TYPE_PATTERN})(?:\\/[A-Z]+)?\\s+([A-Z0-9_/$~-]+)$`,
  'i',
);
const INACTIVE_PLAIN_PAIR_RE = new RegExp(
  `\\b(${INACTIVE_OBJECT_TYPE_PATTERN})(?:\\/[A-Z]+)?\\s+([A-Z0-9_/$~-]{2,})\\b`,
);

function addParsedInactiveItem(
  result: InactiveParseResult,
  typeRaw: unknown,
  nameRaw: unknown,
  urlRaw?: unknown,
): void {
  if (typeof urlRaw === 'string' && urlRaw.trim()) {
    const parsed = parseAdtUrl(urlRaw);
    if (parsed) {
      if (parsed.objectType && parsed.objectType !== 'OBJ') {
        result.keys.add(`${parsed.objectType}:${parsed.objectName}`);
      } else {
        result.untypedNames.add(parsed.objectName);
      }
      return;
    }
  }
  const name = typeof nameRaw === 'string' ? nameRaw.trim().toUpperCase() : '';
  if (!name) return;
  const type = typeof typeRaw === 'string' && typeRaw.trim() ? normalizeObjectType(typeRaw) : '';
  if (type && type !== 'OBJ') {
    result.keys.add(`${type}:${name}`);
  } else {
    result.untypedNames.add(name);
  }
}

export function parseInactiveObjectsOutput(text: string): InactiveParseResult {
  const result: InactiveParseResult = { keys: new Set<string>(), untypedNames: new Set<string>() };
  const trimmed = text.trim();
  if (!trimmed) return result;

  // 1. Try JSON payload first
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object'
          ? ((parsed as Record<string, unknown>).inactiveObjects ??
            (parsed as Record<string, unknown>).inactive_objects ??
            (parsed as Record<string, unknown>).objects ??
            (parsed as Record<string, unknown>).items ??
            (parsed as Record<string, unknown>).results)
          : null;
      if (Array.isArray(list)) {
        for (const item of list) {
          if (typeof item === 'string') {
            const parsedUrl = parseAdtUrl(item);
            if (parsedUrl) {
              if (parsedUrl.objectType && parsedUrl.objectType !== 'OBJ') {
                result.keys.add(`${parsedUrl.objectType}:${parsedUrl.objectName}`);
              } else {
                result.untypedNames.add(parsedUrl.objectName);
              }
            } else {
              const m = INACTIVE_JSON_PAIR_RE.exec(item.trim());
              if (m) {
                addParsedInactiveItem(result, m[1], m[2]);
              } else if (!/\s/.test(item.trim())) {
                addParsedInactiveItem(result, '', item.trim());
              }
            }
          } else if (item && typeof item === 'object') {
            const rec = item as Record<string, unknown>;
            addParsedInactiveItem(
              result,
              rec.object_type ?? rec.objectType ?? rec.type,
              rec.object_name ?? rec.objectName ?? rec.name ?? rec['adtcore:name'],
              rec.object_url ?? rec.objectUrl ?? rec.uri ?? rec.url ?? rec['adtcore:uri'],
            );
          }
        }
        return result;
      }
    } catch {
      // fall through to text line parser
    }
  }

  if (/\bno\s+inactive\s+objects\b|0\s+inactive\b|无未激活对象|没有未激活/i.test(trimmed)) {
    return result;
  }

  // 2. Plain text line-by-line fallback
  for (const rawLine of trimmed.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const urlMatch = /(\/sap\/bc\/adt\/[^\s"',)]+)/i.exec(line);
    if (urlMatch) {
      addParsedInactiveItem(result, '', '', urlMatch[1]);
      continue;
    }

    const pairMatch = INACTIVE_PLAIN_PAIR_RE.exec(line);
    if (pairMatch) {
      addParsedInactiveItem(result, pairMatch[1], pairMatch[2]);
    }
  }
  return result;
}

export async function fetchInactiveObjects(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  serverName: string,
): Promise<{ supported: boolean; parsed: InactiveParseResult; error?: string }> {
  const expertTool = `mcp__${serverName}__GetInactiveObjects`;
  if (hasMcpTool(ctx, expertTool)) {
    const res = await invokeReadToolResult(ctx, serverName, 'GetInactiveObjects', {});
    if (res.output === null) {
      return {
        supported: false,
        parsed: { keys: new Set(), untypedNames: new Set() },
        error: res.error || 'GetInactiveObjects 调用失败或超时',
      };
    }
    const err = detectToolOutputError(undefined, res.output);
    if (err) {
      return {
        supported: false,
        parsed: { keys: new Set(), untypedNames: new Set() },
        error: err,
      };
    }
    return { supported: true, parsed: parseInactiveObjectsOutput(res.output) };
  }

  const hyperTool = `mcp__${serverName}__SAP`;
  if (hasMcpTool(ctx, hyperTool)) {
    const candidates: Array<Record<string, unknown>> = [
      { action: 'analyze', params: { type: 'inactive_objects' } },
      { action: 'system', target: 'INACTIVE_OBJECTS' },
      { action: 'read', target: 'INACTIVE_OBJECTS' },
    ];
    let lastError: string | undefined;
    for (const args of candidates) {
      const res = await invokeReadToolResult(ctx, serverName, 'SAP', args);
      if (res.output === null) {
        if (res.error) lastError = res.error;
        continue;
      }
      if (/\bunknown\b|\bunsupported\b|\binvalid\s+(?:action|target)\b|not\s+supported|no handler found/i.test(res.output)) {
        lastError = res.output;
        continue;
      }
      const err = detectToolOutputError(undefined, res.output);
      if (err) {
        lastError = err;
        continue;
      }
      return { supported: true, parsed: parseInactiveObjectsOutput(res.output) };
    }
    if (lastError) {
      return {
        supported: false,
        parsed: { keys: new Set(), untypedNames: new Set() },
        error: lastError,
      };
    }
  }

  return {
    supported: false,
    parsed: { keys: new Set(), untypedNames: new Set() },
  };
}

function isRecordInInactiveSet(record: TouchedObjectRecord, parsed: InactiveParseResult): boolean {
  const type = normalizeObjectType(record.objectType);
  const name = record.objectName.toUpperCase();
  if (parsed.keys.has(`${type}:${name}`)) return true;
  return parsed.untypedNames.has(name);
}

export function extractParentForRecord(record: TouchedObjectRecord): string | undefined {
  if (record.objectUrl) {
    const parsed = parseAdtUrl(record.objectUrl);
    if (parsed?.parent) return parsed.parent;
  }
  const m = /^[^/]+\/FUGR\/([^/]+)\/[^/]+\.func\.abap$/i.exec(record.filePath);
  if (m) return decodeURIComponent(m[1]);
  return undefined;
}

export function buildTargetSpecForRecord(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  record: TouchedObjectRecord,
): ObjectTargetSpec {
  const preferHyperfocused = Boolean(
    hasMcpTool(ctx, `mcp__${record.serverName}__SAP`) &&
      !hasMcpTool(ctx, `mcp__${record.serverName}__GetSource`),
  );
  const parent = extractParentForRecord(record);
  const reads = buildReadCalls(
    {
      objectType: record.objectType,
      objectName: record.objectName,
      includeType: record.includeType,
      language: record.language,
      parent,
    },
    preferHyperfocused,
  );
  return {
    serverName: record.serverName,
    objectType: record.objectType,
    objectName: record.objectName,
    includeType: record.includeType,
    language: record.language,
    parent,
    objectUrl: record.objectUrl,
    filePath: record.filePath,
    readCall: reads.readCall,
    fallbackReadCalls: reads.fallbackReadCalls,
  };
}

function countLineChanges(beforeText: string, afterText: string): { additions: number; deletions: number } {
  const parts = diffLines(beforeText, afterText);
  let additions = 0;
  let deletions = 0;
  for (const part of parts) {
    const lines = part.value.split('\n');
    if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
    if (part.added) additions += lines.length;
    else if (part.removed) deletions += lines.length;
  }
  return { additions, deletions };
}

export async function checkObjectDrift(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  git: ShadowGitRepo,
  endCommit: string,
  record: TouchedObjectRecord,
): Promise<{
  drifted?: boolean;
  driftAdditions?: number;
  driftDeletions?: number;
  error?: string;
}> {
  const spec = buildTargetSpecForRecord(ctx, record);
  if (!spec.readCall && (!spec.fallbackReadCalls || spec.fallbackReadCalls.length === 0)) {
    return { error: `不支持只读回读 ${record.objectType}` };
  }

  const liveRaw = await tryReadTarget(ctx, spec);
  if (liveRaw === null) {
    return { error: `无法从 ${record.serverName} 读取 ${record.objectType} ${record.objectName}` };
  }
  const err = detectToolOutputError(undefined, liveRaw);
  if (err) {
    return { error: err };
  }

  const sapLiveSource = normalizeNewlines(liveRaw);
  const localEndSource = normalizeNewlines((await git.showAtCommit(endCommit, record.filePath)) ?? '');

  if (sapLiveSource === localEndSource) {
    return { drifted: false, driftAdditions: 0, driftDeletions: 0 };
  }
  const { additions, deletions } = countLineChanges(localEndSource, sapLiveSource);
  return {
    drifted: true,
    driftAdditions: additions,
    driftDeletions: deletions,
  };
}

export async function reconcileSession(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  git: ShadowGitRepo,
  store: SessionStore,
  sessionId: string,
  options: ReconcileOptions = {},
): Promise<{ summary: ReconcileSummary; session: TrackingSession } | null> {
  const checkInactive = options.checkInactive !== false;
  const checkDrift = options.checkDrift !== false;

  const targetSession = await store.getSession(sessionId);
  if (!targetSession) return null;

  const endCommits = await store.getSessionFileEndCommits(sessionId);
  const candidates = targetSession.files.filter(
    (f) => f.changeKind !== 'D' && (!options.filePath || f.filePath === options.filePath),
  );

  const checkedAt = new Date().toISOString();
  const servers = [...new Set(candidates.map((f) => f.serverName))].sort();
  const errors: ReconcileSummary['errors'] = [];

  const inactiveMap = new Map<string, { supported: boolean; parsed: InactiveParseResult }>();
  let inactiveCheckSupported = false;

  if (checkInactive && servers.length > 0) {
    for (const srv of servers) {
      const res = await fetchInactiveObjects(ctx, srv);
      inactiveMap.set(srv, { supported: res.supported, parsed: res.parsed });
      if (res.supported) inactiveCheckSupported = true;
      if (res.error) errors.push({ serverName: srv, message: res.error });
    }
  }

  let activatedUpdated = 0;
  let deactivatedUpdated = 0;
  let driftChecked = 0;
  let driftedCount = 0;

  const patches = await mapWithConcurrency(candidates, 3, async (record): Promise<ReconcilePatchEntry> => {
    const syncStatus: ObjectSyncStatus = {
      ...(record.syncStatus ?? {}),
      checkedAt,
      error: undefined,
    };
    let nextActive: boolean | null | undefined = record.active;

    if (checkInactive) {
      const srvInactive = inactiveMap.get(record.serverName);
      if (srvInactive?.supported) {
        const isInactiveInSap = isRecordInInactiveSet(record, srvInactive.parsed);
        syncStatus.sapActive = !isInactiveInSap;
        if (record.active === false && !isInactiveInSap) {
          nextActive = true;
          activatedUpdated++;
        } else if (record.active === true && isInactiveInSap) {
          nextActive = false;
          deactivatedUpdated++;
        }
      } else {
        syncStatus.sapActive = null;
      }
    }

    if (checkDrift) {
      const endCommit = endCommits.get(record.filePath);
      if (endCommit) {
        const driftRes = await checkObjectDrift(ctx, git, endCommit, record);
        if (driftRes.error) {
          syncStatus.error = driftRes.error;
          errors.push({
            filePath: record.filePath,
            serverName: record.serverName,
            message: driftRes.error,
          });
        } else {
          driftChecked++;
          syncStatus.drifted = driftRes.drifted;
          syncStatus.driftAdditions = driftRes.driftAdditions;
          syncStatus.driftDeletions = driftRes.driftDeletions;
          if (driftRes.drifted) driftedCount++;
        }
      }
    }

    return {
      filePath: record.filePath,
      active: nextActive,
      syncStatus,
    };
  });

  const updatedSession = await store.applyReconcileResults(sessionId, patches);
  return {
    summary: {
      sessionId,
      checkedAt,
      serversChecked: servers,
      inactiveCheckSupported,
      activatedUpdated,
      deactivatedUpdated,
      driftChecked,
      driftedCount,
      errors,
    },
    session: updatedSession ?? targetSession,
  };
}

export async function getLiveDriftDiff(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  git: ShadowGitRepo,
  store: SessionStore,
  sessionId: string,
  filePath: string,
): Promise<DiffDetailResponse | null> {
  const session = await store.getSession(sessionId);
  const record = session?.files.find((f) => f.filePath === filePath);
  const endCommits = await store.getSessionFileEndCommits(sessionId);
  const endCommit = endCommits.get(filePath);
  if (!record || !endCommit) return null;

  const spec = buildTargetSpecForRecord(ctx, record);
  const liveRaw = await tryReadTarget(ctx, spec);
  if (liveRaw === null) {
    throw new Error(`无法从 ${record.serverName} 读取 ${record.objectType} ${record.objectName} 实时源码`);
  }
  const err = detectToolOutputError(undefined, liveRaw);
  if (err) {
    throw new Error(err);
  }

  const localEndSource = normalizeNewlines((await git.showAtCommit(endCommit, filePath)) ?? '');
  const sapLiveSource = normalizeNewlines(liveRaw);
  const { additions, deletions } = countLineChanges(localEndSource, sapLiveSource);
  const unifiedPatch = createTwoFilesPatch(
    `a/${filePath} (${endCommit.slice(0, 7)})`,
    `b/${filePath} (SAP-LIVE)`,
    localEndSource,
    sapLiveSource,
    '',
    '',
    { context: 3 },
  );

  return {
    filePath,
    baseCommit: endCommit,
    headCommit: 'SAP-LIVE',
    changeKind: 'M',
    beforeText: localEndSource,
    afterText: sapLiveSource,
    additions,
    deletions,
    unifiedPatch,
  };
}
