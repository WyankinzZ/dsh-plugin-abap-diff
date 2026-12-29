import { traceAbapFieldValue } from '../shared/abap-field-value-tracer.ts';
import { analyzeAbapLogicFlow } from '../shared/abap-flow-analyzer.ts';
import { traceAbapLogicFlow } from '../shared/abap-flow-tracer.ts';
import {
  detectMissingDocTargets,
  diagnoseAbapMissingDoc,
} from '../shared/abap-missing-doc-analyzer.ts';
import {
  analyzeBapiSignatureMeta,
  diffDbSnapshots,
  generateProductionAbapBapiCode,
  mapHydratedDocToBapiPayload,
  runBapiPreflightCheck,
  suggestHydrateSpecForBapi,
  suggestTeStructuresForBapi,
  synthesizeBapiVerdict,
} from '../shared/sap-bapi-verifier.ts';
import {
  isWriteExecutionBlocked,
  MAX_BUSINESS_QUERY_ROWS,
  padSapAlphaValue,
  SAFE_TABLE_NAME_RE,
  validateReadOnlySelectSql,
} from '../shared/sap-business-guards.ts';
import { extractCreatedDocFromResult } from '../shared/sap-sandbox-compiler.ts';
import {
  extractThrowContextFromAbapSource,
  parseSapErrorInput,
} from '../shared/sap-error-detective-helpers.ts';
import { buildJoinSelectSql, type BuiltJoinSqlFieldMeta } from '../shared/sap-table-relations.ts';
import type {
  AbapFieldValueTraceResult,
  AbapFlowTraceResult,
  AbapMissingDocDiagnosisResult,
  SapAppLogEntry,
  SapAppLogMessage,
  SapBapiDbProof,
  SapBapiExtensionEntry,
  SapBapiHydrateResult,
  SapBapiHydrateSpec,
  SapBapiInspectResult,
  SapBapiRecentDocItem,
  SapBapiSm13Item,
  SapBapiStructField,
  SapBapiTeStructResult,
  SapBapiVerifyResult,
  SapBapiVerifyStep,
  SapDiagContextOptions,
  SapDocPanoramaBlocker,
  SapDocPanoramaMetric,
  SapDocPanoramaResult,
  SapDocPanoramaStage,
  SapDocPanoramaType,
  SapErrorCodeHit,
  SapErrorDetectiveResult,
  SapErrorDetectiveStep,
  SapErrorDetectiveVerdict,
  SapFlowEnrichResult,
  SapErrorEvidenceItem,
  SapErrorMessageMatch,
  SapFunctionDescribeResult,
  SapFunctionExecuteResult,
  SapFunctionParamMeta,
  SapJobItem,
  SapJobStep,
  SapJoinClauseInput,
  SapProgramTextPool,
  SapRelatedTableItem,
  SapRelatedTablesResult,
  SapReverseTableHit,
  SapReverseTableSearchResult,
  SapSandboxCloneResult,
  SapSandboxMasterOptions,
  SapTableColumnMeta,
  SapTableCompareDiffField,
  SapTableCompareResult,
  SapTableCompareRow,
  SapTableFieldMeta,
  SapTableQueryResult,
  SapTableSchema,
  SapValueProbeHit,
  SapValueProbeResult,
} from '../shared/types.ts';
import { hasMcpTool, invokeReadToolResult } from './mcp-reader.ts';
import {
  getObjectImpact,
  listSapDumps,
  parseJsonFlexible,
  readSapObjectSource,
} from './sap-explorer.ts';
import type { SessionStore } from './session-store.ts';
import { detectToolOutputError } from './tool-registry.ts';

const SAP_METADATA_TTL_MS = 5 * 60_000;
const SAP_METADATA_MAX_ENTRIES = 250;

interface SapMetadataCacheBucket {
  values: Map<string, { value: unknown; expiresAt: number }>;
  inFlight: Map<string, Promise<unknown>>;
}

const sapMetadataCacheByCtx = new WeakMap<object, SapMetadataCacheBucket>();

function withSapMetadataCache<T>(
  ctx: unknown,
  cacheKey: string,
  loader: () => Promise<T>,
  opts?: { shouldCache?: (val: T) => boolean; forceRefresh?: boolean; ttlMs?: number },
): Promise<T> {
  if (!ctx || typeof ctx !== 'object') {
    return loader();
  }
  let bucket = sapMetadataCacheByCtx.get(ctx);
  if (!bucket) {
    bucket = { values: new Map(), inFlight: new Map() };
    sapMetadataCacheByCtx.set(ctx, bucket);
  }
  const now = Date.now();
  if (!opts?.forceRefresh) {
    const cached = bucket.values.get(cacheKey);
    if (cached) {
      if (cached.expiresAt > now) {
        bucket.values.delete(cacheKey);
        bucket.values.set(cacheKey, cached);
        return Promise.resolve(cached.value as T);
      }
      bucket.values.delete(cacheKey);
    }
    const existing = bucket.inFlight.get(cacheKey);
    if (existing) {
      return existing as Promise<T>;
    }
  }
  const shouldCache = opts?.shouldCache ?? (() => true);
  const ttlMs = opts?.ttlMs ?? SAP_METADATA_TTL_MS;
  const activeBucket = bucket;
  const task = loader()
    .then((val) => {
      if (shouldCache(val)) {
        if (activeBucket.values.size >= SAP_METADATA_MAX_ENTRIES) {
          const oldestKey = activeBucket.values.keys().next().value;
          if (oldestKey !== undefined) activeBucket.values.delete(oldestKey);
        }
        activeBucket.values.set(cacheKey, {
          value: val,
          expiresAt: Date.now() + ttlMs,
        });
      }
      return val;
    })
    .finally(() => {
      if (activeBucket.inFlight.get(cacheKey) === task) {
        activeBucket.inFlight.delete(cacheKey);
      }
    });
  activeBucket.inFlight.set(cacheKey, task);
  return task;
}

function normalizeTableName(raw: string): string {
  const upper = String(raw ?? '').trim().toUpperCase();
  if (!upper || !SAFE_TABLE_NAME_RE.test(upper)) {
    throw new Error('表名或对象名不合法，仅允许字母、数字、下划线或斜杠');
  }
  return upper;
}

function parseSqlJsonPayload(rawText: string): {
  columns: SapTableColumnMeta[];
  rows: Array<Record<string, unknown>>;
} {
  const parsed = parseJsonFlexible(rawText);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`SAP 查询返回了非 JSON 结果：${rawText.slice(0, 220)}`);
  }
  const rec = parsed as Record<string, unknown>;
  const rawCols = Array.isArray(rec.Columns)
    ? rec.Columns
    : Array.isArray(rec.columns)
      ? rec.columns
      : [];
  const rawRows = Array.isArray(rec.Rows)
    ? rec.Rows
    : Array.isArray(rec.rows)
      ? rec.rows
      : Array.isArray(rec.data)
        ? rec.data
        : [];

  const columns: SapTableColumnMeta[] = [];
  for (const col of rawCols) {
    if (!col || typeof col !== 'object') continue;
    const c = col as Record<string, unknown>;
    const name = String(c.Name ?? c.name ?? c.fieldname ?? '').trim().toUpperCase();
    if (!name) continue;
    const desc = String(c.Description ?? c.description ?? c.label ?? '').trim();
    const type = String(c.Type ?? c.type ?? '').trim();
    const isKey = Boolean(c.IsKey ?? c.isKey ?? c.key);
    columns.push({
      name,
      ...(desc && desc.toUpperCase() !== name ? { label: desc } : {}),
      ...(type ? { type } : {}),
      ...(isKey ? { isKey } : {}),
    });
  }

  const rows: Array<Record<string, unknown>> = [];
  for (const r of rawRows) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) continue;
    const norm: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(r as Record<string, unknown>)) {
      norm[k.toUpperCase()] = v;
    }
    rows.push(norm);
  }

  if (columns.length === 0 && rows.length > 0) {
    for (const k of Object.keys(rows[0])) {
      columns.push({ name: k });
    }
  }

  return { columns, rows };
}

export async function runSqlRows(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  serverName: string,
  sqlQuery: string,
  maxRows = 100,
): Promise<{ columns: SapTableColumnMeta[]; rows: Array<Record<string, unknown>> }> {
  const srv = serverName.trim();
  const limit = Math.min(MAX_BUSINESS_QUERY_ROWS, Math.max(1, Math.floor(maxRows)));
  let out: string | null = null;
  let callError: string | undefined;

  if (hasMcpTool(ctx, `mcp__${srv}__RunQuery`)) {
    const res = await invokeReadToolResult(ctx, srv, 'RunQuery', {
      sql_query: sqlQuery,
      max_rows: limit,
    });
    out = res.output;
    callError = res.error;
  } else if (hasMcpTool(ctx, `mcp__${srv}__SAP`)) {
    const res = await invokeReadToolResult(ctx, srv, 'SAP', {
      action: 'query',
      target: 'SQL',
      params: { sql_query: sqlQuery, max_rows: limit },
    });
    out = res.output;
    callError = res.error;
  } else {
    throw new Error(`系统 ${srv} 未挂载 RunQuery 或 SAP 工具`);
  }

  if (out === null) throw new Error(callError || `${srv} SQL 查询失败或超时`);
  const err = detectToolOutputError(undefined, out);
  if (err) throw new Error(err);

  return parseSqlJsonPayload(out);
}

const SKIP_DOMAIN_FIXED_VALUE_LOOKUPS = new Set([
  'MANDT',
  'CHAR1',
  'CHAR2',
  'CHAR4',
  'CHAR10',
  'DATUM',
  'UZEIT',
  'UNAME',
  'SPRAS',
  'LANG',
]);

async function fetchTcurxMap(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  serverName: string,
): Promise<Record<string, number>> {
  const res = await runSqlRows(ctx, serverName, 'SELECT currkey, currdec FROM tcurx', 200).catch(() => ({
    columns: [],
    rows: [],
  }));
  const map: Record<string, number> = {};
  for (const r of res.rows) {
    const key = String(r.CURRKEY ?? '').trim().toUpperCase();
    const dec = Number(r.CURRDEC);
    if (key && Number.isFinite(dec) && dec !== 2) {
      map[key] = dec;
    }
  }
  return map;
}

export async function getSapTableSchema(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  query: { serverName: string; tableName: string; forceRefresh?: boolean },
): Promise<SapTableSchema> {
  const serverName = query.serverName.trim();
  const tableName = normalizeTableName(query.tableName);
  return withSapMetadataCache(
    ctx,
    `schema:${serverName}:${tableName}`,
    async () => {
      const [tabDescRes, fieldsRes, dd03tRes] = await Promise.all([
    runSqlRows(
      ctx,
      serverName,
      `SELECT ddtext, ddlanguage FROM dd02t WHERE tabname = '${tableName}' AND ddlanguage IN ('1', 'E') AND as4local = 'A'`,
      5,
    ).catch(() => ({ columns: [], rows: [] })),
    runSqlRows(
      ctx,
      serverName,
      `SELECT a~fieldname, a~keyflag, a~rollname, a~domname, a~datatype, a~leng, a~position, b~ddlanguage, b~ddtext, b~scrtext_m FROM dd03l AS a LEFT JOIN dd04t AS b ON b~rollname = a~rollname AND b~ddlanguage IN ('1', 'E') AND b~as4local = 'A' WHERE a~tabname = '${tableName}' AND a~as4local = 'A' ORDER BY a~position`,
      600,
    ),
    runSqlRows(
      ctx,
      serverName,
      `SELECT fieldname, ddlanguage, ddtext FROM dd03t WHERE tabname = '${tableName}' AND ddlanguage IN ('1', 'E') AND as4local = 'A'`,
      400,
    ).catch(() => ({ columns: [], rows: [] })),
  ]);

  let description: string | undefined;
  for (const row of tabDescRes.rows) {
    const txt = typeof row.DDTEXT === 'string' && row.DDTEXT.trim() ? row.DDTEXT.trim() : '';
    if (!txt) continue;
    const lang = String(row.DDLANGUAGE ?? '').trim().toUpperCase();
    if (!description || lang === '1' || lang === 'ZH' || /[\u4e00-\u9fff]/.test(txt)) {
      description = txt;
      if (lang === '1' || lang === 'ZH') break;
    }
  }

  // Built-in type custom Z-table field texts stored directly in DD03T (where ROLLNAME is blank)
  const dd03tMap = new Map<string, string>();
  for (const row of dd03tRes.rows) {
    const fn = String(row.FIELDNAME ?? '').trim().toUpperCase();
    const txt = typeof row.DDTEXT === 'string' && row.DDTEXT.trim() ? row.DDTEXT.trim() : '';
    if (!fn || !txt) continue;
    const lang = String(row.DDLANGUAGE ?? '').trim().toUpperCase();
    if (!dd03tMap.has(fn) || lang === '1' || lang === 'ZH' || /[\u4e00-\u9fff]/.test(txt)) {
      dd03tMap.set(fn, txt);
    }
  }

  const uniqueDomains = Array.from(
    new Set(
      fieldsRes.rows
        .map((row) => String(row.DOMNAME ?? '').trim().toUpperCase())
        .filter((d) => d && SAFE_TABLE_NAME_RE.test(d) && !SKIP_DOMAIN_FIXED_VALUE_LOOKUPS.has(d)),
    ),
  ).slice(0, 45);

  const convExitByDomain = new Map<string, string>();
  const fixedValuesByDomain = new Map<string, Record<string, string>>();
  if (uniqueDomains.length > 0) {
    const inClause = uniqueDomains.map((d) => `'${d}'`).join(', ');
    const [dd01Res, dd07Res] = await Promise.all([
      runSqlRows(
        ctx,
        serverName,
        `SELECT domname, convexit FROM dd01l WHERE domname IN (${inClause}) AND as4local = 'A' AND convexit <> ''`,
        100,
      ).catch(() => ({ columns: [], rows: [] })),
      runSqlRows(
        ctx,
        serverName,
        `SELECT domname, domvalue_l, ddtext FROM dd07t WHERE domname IN (${inClause}) AND ddlanguage = @sy-langu AND as4local = 'A' AND domvalue_l <> ''`,
        500,
      ).catch(() => ({ columns: [], rows: [] })),
    ]);

    for (const r of dd01Res.rows) {
      const dom = String(r.DOMNAME ?? '').trim().toUpperCase();
      const conv = String(r.CONVEXIT ?? '').trim().toUpperCase();
      if (dom && conv) convExitByDomain.set(dom, conv);
    }
    for (const r of dd07Res.rows) {
      const dom = String(r.DOMNAME ?? '').trim().toUpperCase();
      const val = String(r.DOMVALUE_L ?? '').trim();
      const txt = typeof r.DDTEXT === 'string' && r.DDTEXT.trim() ? r.DDTEXT.trim() : '';
      if (!dom || !val || !txt) continue;
      const bucket = fixedValuesByDomain.get(dom) ?? {};
      if (Object.keys(bucket).length < 40) {
        bucket[val] = txt;
        fixedValuesByDomain.set(dom, bucket);
      }
    }
  }

  const fields: SapTableFieldMeta[] = [];
  const fieldByName = new Map<string, SapTableFieldMeta>();
  for (const row of fieldsRes.rows) {
    const fieldName = String(row.FIELDNAME ?? '').trim().toUpperCase();
    if (!fieldName || fieldName.startsWith('.')) continue;
    const lang = String(row.DDLANGUAGE ?? '').trim().toUpperCase();
    const rawDesc =
      (typeof row.DDTEXT === 'string' && row.DDTEXT.trim() ? row.DDTEXT.trim() : '') ||
      (typeof row.SCRTEXT_M === 'string' && row.SCRTEXT_M.trim() ? row.SCRTEXT_M.trim() : '') ||
      dd03tMap.get(fieldName) ||
      '';
    const existing = fieldByName.get(fieldName);
    if (existing) {
      if (rawDesc && (!existing.description || lang === '1' || lang === 'ZH' || /[\u4e00-\u9fff]/.test(rawDesc))) {
        existing.description = rawDesc;
      }
      continue;
    }
    const isKey = String(row.KEYFLAG ?? '').trim().toUpperCase() === 'X';
    const dataElement = String(row.ROLLNAME ?? '').trim().toUpperCase() || undefined;
    const domainName = String(row.DOMNAME ?? '').trim().toUpperCase() || undefined;
    const convExit = domainName ? convExitByDomain.get(domainName) : undefined;
    const fixedValues = domainName ? fixedValuesByDomain.get(domainName) : undefined;
    const dataType = String(row.DATATYPE ?? '').trim().toUpperCase() || undefined;
    const lenNum = Number(row.LENG);
    const posNum = Number(row.POSITION);
    const meta: SapTableFieldMeta = {
      fieldName,
      isKey,
      ...(dataElement ? { dataElement } : {}),
      ...(domainName ? { domainName } : {}),
      ...(convExit ? { convExit } : {}),
      ...(fixedValues && Object.keys(fixedValues).length > 0 ? { fixedValues } : {}),
      ...(dataType ? { dataType } : {}),
      ...(Number.isFinite(lenNum) && lenNum > 0 ? { length: lenNum } : {}),
      ...(rawDesc ? { description: rawDesc } : {}),
      position: Number.isFinite(posNum) ? posNum : fields.length + 1,
    };
    fieldByName.set(fieldName, meta);
    fields.push(meta);
  }

  return {
    serverName,
    tableName,
    ...(description ? { description } : {}),
    fields,
    fetchedAt: new Date().toISOString(),
  };
    },
    { shouldCache: (res) => res.fields.length > 0, forceRefresh: query.forceRefresh },
  );
}

const SKIP_SAME_ELEMENT_NAMES = new Set([
  'XFELD',
  'FLAG',
  'CHAR1',
  'CHAR2',
  'CHAR4',
  'CHAR10',
  'DATUM',
  'UZEIT',
  'SYDATUM',
  'UNAME',
  'SYUNAME',
  'SPRAS',
  'LANGU',
  'MANDT',
  'CLIENT',
  'AEDAT',
  'ERDAT',
  'ERNAM',
  'AENAM',
]);

export async function getSapRelatedTables(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  query: { serverName: string; tableName: string; fieldName: string },
): Promise<SapRelatedTablesResult> {
  const serverName = query.serverName.trim();
  const tableName = normalizeTableName(query.tableName);
  const fieldName = normalizeTableName(query.fieldName).replace(/^[A-Z0-9_]+~/, '');
  return withSapMetadataCache(
    ctx,
    `related:${serverName}:${tableName}:${fieldName}`,
    async () => {
      const elemRes = await runSqlRows(
    ctx,
    serverName,
    `SELECT rollname FROM dd03l WHERE tabname = '${tableName}' AND fieldname = '${fieldName}' AND as4local = 'A'`,
    5,
  ).catch(() => ({ columns: [], rows: [] }));

  const dataElement = String(elemRes.rows[0]?.ROLLNAME ?? '').trim().toUpperCase() || undefined;
  const searchByElement = Boolean(dataElement && !SKIP_SAME_ELEMENT_NAMES.has(dataElement));

  const [fkRes, elemTablesRes] = await Promise.all([
    runSqlRows(
      ctx,
      serverName,
      `SELECT a~checktable AS tabname, b~ddtext FROM dd08l AS a LEFT JOIN dd02t AS b ON b~tabname = a~checktable AND b~ddlanguage = @sy-langu AND b~as4local = 'A' WHERE a~tabname = '${tableName}' AND a~fieldname = '${fieldName}' AND a~as4local = 'A'`,
      20,
    ).catch(() => ({ columns: [], rows: [] })),
    searchByElement
      ? runSqlRows(
          ctx,
          serverName,
          `SELECT a~tabname, a~fieldname, a~keyflag, c~ddtext FROM dd03l AS a INNER JOIN dd02l AS b ON b~tabname = a~tabname AND b~as4local = 'A' AND b~tabclass = 'TRANSP' LEFT JOIN dd02t AS c ON c~tabname = a~tabname AND c~ddlanguage = @sy-langu AND c~as4local = 'A' WHERE a~rollname = '${dataElement}' AND a~as4local = 'A' ORDER BY a~keyflag DESC, a~tabname`,
          120,
        ).catch(() => ({ columns: [], rows: [] }))
      : Promise.resolve({ columns: [], rows: [] }),
  ]);

  const seen = new Set<string>();
  const items: SapRelatedTableItem[] = [];

  for (const r of fkRes.rows) {
    const t = String(r.TABNAME ?? '').trim().toUpperCase();
    if (!t || t === tableName || t === '*' || seen.has(t)) continue;
    seen.add(t);
    const desc = typeof r.DDTEXT === 'string' && r.DDTEXT.trim() ? r.DDTEXT.trim() : undefined;
    items.push({
      tableName: t,
      ...(desc ? { description: desc } : {}),
      fieldName,
      isKey: true,
      relation: 'fk',
    });
  }

  for (const r of elemTablesRes.rows) {
    const t = String(r.TABNAME ?? '').trim().toUpperCase();
    if (!t || t === tableName || seen.has(t)) continue;
    seen.add(t);
    const fn = String(r.FIELDNAME ?? '').trim().toUpperCase() || fieldName;
    const desc = typeof r.DDTEXT === 'string' && r.DDTEXT.trim() ? r.DDTEXT.trim() : undefined;
    items.push({
      tableName: t,
      ...(desc ? { description: desc } : {}),
      fieldName: fn,
      isKey: String(r.KEYFLAG ?? '').trim().toUpperCase() === 'X',
      relation: 'same_element',
    });
  }

  const rankTable = (item: SapRelatedTableItem): number => {
    if (item.relation === 'fk') return 0;
    if (/^(Z|Y)/.test(item.tableName)) return 1;
    const isNoisy =
      item.tableName.startsWith('/') ||
      /^(CNV_|ISSR_|RSDHA_|HRFPM_|PPH_)/.test(item.tableName) ||
      /DUMMY$/.test(item.tableName);
    if (!isNoisy) return item.isKey ? 2 : 3;
    return 4;
  };

  items.sort((a, b) => {
    const ra = rankTable(a);
    const rb = rankTable(b);
    if (ra !== rb) return ra - rb;
    if (a.isKey !== b.isKey) return a.isKey ? -1 : 1;
    return a.tableName.localeCompare(b.tableName);
  });

  return {
    serverName,
    tableName,
    fieldName,
    ...(dataElement ? { dataElement } : {}),
    items: items.slice(0, 50),
  };
    },
    { shouldCache: (res) => res.items.length > 0 },
  );
}

export async function querySapTableData(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  query: {
    serverName: string;
    tableName?: string;
    joins?: SapJoinClauseInput[];
    sql?: string;
    whereClause?: string;
    fields?: string[];
    maxRows?: number;
  },
): Promise<SapTableQueryResult> {
  const serverName = query.serverName.trim();
  let rawSql = query.sql?.trim() || '';
  let explicitTable = query.tableName ? normalizeTableName(query.tableName) : undefined;
  const joinList = Array.isArray(query.joins) ? query.joins.filter((j) => j.tableName?.trim()) : [];
  let joinSelectedCols: BuiltJoinSqlFieldMeta[] = [];
  const loadedSchemas = new Map<string, SapTableSchema>();

  if (!rawSql) {
    if (!explicitTable) {
      throw new Error('请提供要查询的表名或 SELECT 语句');
    }
    if (joinList.length > 0) {
      const tableSet = [explicitTable, ...joinList.map((j) => normalizeTableName(j.tableName))];
      const schemas = await Promise.all(
        Array.from(new Set(tableSet)).map((t) =>
          getSapTableSchema(ctx, { serverName, tableName: t }).catch(() => null),
        ),
      );
      for (const s of schemas) {
        if (s) loadedSchemas.set(s.tableName, s);
      }

      const defaultColumnsByAlias: Record<string, string[]> = {};
      const baseSchema = loadedSchemas.get(explicitTable);
      if (baseSchema) {
        defaultColumnsByAlias.T1 = baseSchema.fields
          .filter((f) => f.fieldName !== 'MANDT' && f.fieldName !== 'CLIENT')
          .slice(0, 6)
          .map((f) => f.fieldName);
      }
      for (const j of joinList) {
        const tbl = normalizeTableName(j.tableName);
        const s = loadedSchemas.get(tbl);
        if (s) {
          defaultColumnsByAlias[j.alias.trim().toUpperCase()] = s.fields
            .filter((f) => f.fieldName !== 'MANDT' && f.fieldName !== 'CLIENT')
            .slice(0, 6)
            .map((f) => f.fieldName);
        }
      }

      const built = buildJoinSelectSql({
        baseTable: explicitTable,
        baseAlias: 'T1',
        joins: joinList,
        selectFields: query.fields,
        whereClause: query.whereClause,
        defaultColumnsByAlias,
      });
      rawSql = built.sql;
      joinSelectedCols = built.selectedColumns;
    } else {
      const fieldList = (query.fields ?? [])
        .map((f) => f.trim().toUpperCase())
        .filter((f) => f && SAFE_TABLE_NAME_RE.test(f));
      const selectClause = fieldList.length > 0 ? fieldList.join(', ') : '*';
      const whereRaw = query.whereClause?.trim();
      rawSql = `SELECT ${selectClause} FROM ${explicitTable}${whereRaw ? ` WHERE ${whereRaw}` : ''}`;
    }
  }

  const validated = validateReadOnlySelectSql(rawSql, {
    ...(explicitTable ? { tableName: explicitTable } : {}),
    maxRows: query.maxRows,
  });
  explicitTable = validated.tableName || explicitTable;

  const [dataRes, primarySchema] = await Promise.all([
    runSqlRows(ctx, serverName, validated.sql, validated.maxRows),
    explicitTable && !loadedSchemas.has(explicitTable)
      ? getSapTableSchema(ctx, { serverName, tableName: explicitTable }).catch(() => null)
      : Promise.resolve(loadedSchemas.get(explicitTable ?? '') ?? null),
  ]);

  if (primarySchema) {
    loadedSchemas.set(primarySchema.tableName, primarySchema);
  }

  const fieldMapByTable = new Map<string, Map<string, SapTableFieldMeta>>();
  for (const [tbl, s] of loadedSchemas.entries()) {
    const m = new Map<string, SapTableFieldMeta>();
    for (const f of s.fields) m.set(f.fieldName, f);
    fieldMapByTable.set(tbl, m);
  }
  const joinColByOutput = new Map(joinSelectedCols.map((c) => [c.outputName, c]));

  const enrichedColumns: SapTableColumnMeta[] = dataRes.columns.map((col) => {
    const jMeta = joinColByOutput.get(col.name);
    if (jMeta) {
      const meta = fieldMapByTable.get(jMeta.tableName)?.get(jMeta.fieldName);
      const label = meta?.description || col.label;
      return {
        ...col,
        ...(label ? { label } : {}),
        ...(meta?.isKey ? { isKey: true } : {}),
        ...(meta?.domainName ? { domainName: meta.domainName } : {}),
        ...(meta?.convExit ? { convExit: meta.convExit } : {}),
        ...(meta?.fixedValues ? { fixedValues: meta.fixedValues } : {}),
        ...(meta?.dataType && !col.type ? { type: meta.dataType } : {}),
        sourceTable: jMeta.tableName,
        sourceAlias: jMeta.alias,
        sourceField: jMeta.fieldName,
      };
    }

    const meta = primarySchema ? fieldMapByTable.get(primarySchema.tableName)?.get(col.name) : undefined;
    const label = meta?.description || col.label;
    return {
      ...col,
      ...(label ? { label } : {}),
      ...(meta?.isKey ? { isKey: true } : {}),
      ...(meta?.domainName ? { domainName: meta.domainName } : {}),
      ...(meta?.convExit ? { convExit: meta.convExit } : {}),
      ...(meta?.fixedValues ? { fixedValues: meta.fixedValues } : {}),
      ...(meta?.dataType && !col.type ? { type: meta.dataType } : {}),
      ...(explicitTable ? { sourceTable: explicitTable } : {}),
    };
  });

  const hasCurrField =
    dataRes.rows.length > 0 &&
    enrichedColumns.some(
      (c) =>
        c.type === 'CURR' ||
        /^(WAERS|WAERK|HWAER|NETPR|NETWR|WRBTR|DMBTR|DMBE2|BRTWR)$/i.test(c.sourceField || c.name),
    );
  const currencyDecimals = hasCurrField ? await fetchTcurxMap(ctx, serverName) : undefined;

  return {
    serverName,
    ...(explicitTable ? { tableName: explicitTable } : {}),
    sql: validated.sql,
    columns: enrichedColumns,
    rows: dataRes.rows,
    rowCount: dataRes.rows.length,
    truncated: dataRes.rows.length >= validated.maxRows,
    ...(currencyDecimals && Object.keys(currencyDecimals).length > 0 ? { currencyDecimals } : {}),
    fetchedAt: new Date().toISOString(),
  };
}

export async function compareSapTableData(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  query: {
    serverA: string;
    serverB: string;
    tableName: string;
    whereClause?: string;
    fields?: string[];
    maxRows?: number;
  },
): Promise<SapTableCompareResult> {
  const serverA = query.serverA.trim();
  const serverB = query.serverB.trim();
  const tableName = normalizeTableName(query.tableName);
  const maxRows = Math.min(300, Math.max(1, Math.floor(query.maxRows ?? 150)));

  const schemaA = await getSapTableSchema(ctx, { serverName: serverA, tableName }).catch(() => null);
  const schema =
    schemaA && schemaA.fields.length > 0
      ? schemaA
      : await getSapTableSchema(ctx, { serverName: serverB, tableName }).catch(() => null);

  const selectedCols = (query.fields ?? [])
    .map((f) => f.trim().toUpperCase())
    .filter((f) => f && SAFE_TABLE_NAME_RE.test(f));

  const keyFieldsFromSchema =
    schema?.fields
      .filter((f) => f.isKey && f.fieldName !== 'MANDT' && f.fieldName !== 'CLIENT')
      .map((f) => f.fieldName) ?? [];

  const selectCols =
    selectedCols.length > 0
      ? Array.from(new Set([...keyFieldsFromSchema, ...selectedCols])).join(', ')
      : '*';
  const whereRaw = query.whereClause?.trim();
  const rawSql = `SELECT ${selectCols} FROM ${tableName}${whereRaw ? ` WHERE ${whereRaw}` : ''}`;
  const validated = validateReadOnlySelectSql(rawSql, { tableName, maxRows });

  const [resA, resB] = await Promise.all([
    runSqlRows(ctx, serverA, validated.sql, validated.maxRows),
    runSqlRows(ctx, serverB, validated.sql, validated.maxRows),
  ]);

  const fieldLabelMap = new Map<string, string>();
  const keySet = new Set(keyFieldsFromSchema);
  if (schema) {
    for (const f of schema.fields) {
      if (f.description) fieldLabelMap.set(f.fieldName, f.description);
    }
  }

  const colNamesSet = new Set<string>();
  const columns: SapTableColumnMeta[] = [];
  for (const col of [...resA.columns, ...resB.columns]) {
    if (col.name === 'MANDT' || col.name === 'CLIENT' || colNamesSet.has(col.name)) continue;
    colNamesSet.add(col.name);
    columns.push({
      name: col.name,
      ...(fieldLabelMap.get(col.name) ? { label: fieldLabelMap.get(col.name) } : {}),
      ...(keySet.has(col.name) ? { isKey: true } : {}),
    });
  }

  const keyFields =
    keyFieldsFromSchema.length > 0
      ? keyFieldsFromSchema
      : columns.slice(0, 1).map((c) => c.name);

  const buildRowKey = (row: Record<string, unknown>, idx: number): { keyId: string; keyDisplay: string; keyValues: Record<string, string> } => {
    if (keyFields.length === 0) {
      return { keyId: `#${idx + 1}`, keyDisplay: `#${idx + 1}`, keyValues: {} };
    }
    const keyValues: Record<string, string> = {};
    const parts: string[] = [];
    for (const kf of keyFields) {
      const val = row[kf] === null || row[kf] === undefined ? '' : String(row[kf]).trim();
      keyValues[kf] = val;
      parts.push(`${kf}=${val}`);
    }
    const keyDisplay = parts.join(' · ');
    return { keyId: parts.join('\u0001'), keyDisplay, keyValues };
  };

  const mapA = new Map<string, { row: Record<string, unknown>; keyDisplay: string; keyValues: Record<string, string> }>();
  resA.rows.forEach((row, idx) => {
    const info = buildRowKey(row, idx);
    if (!mapA.has(info.keyId)) {
      mapA.set(info.keyId, { row, keyDisplay: info.keyDisplay, keyValues: info.keyValues });
    }
  });

  const mapB = new Map<string, { row: Record<string, unknown>; keyDisplay: string; keyValues: Record<string, string> }>();
  resB.rows.forEach((row, idx) => {
    const info = buildRowKey(row, idx);
    if (!mapB.has(info.keyId)) {
      mapB.set(info.keyId, { row, keyDisplay: info.keyDisplay, keyValues: info.keyValues });
    }
  });

  const allKeyIds = Array.from(new Set([...mapA.keys(), ...mapB.keys()]));
  const rows: SapTableCompareRow[] = [];
  let onlyA = 0;
  let onlyB = 0;
  let diff = 0;
  let same = 0;

  for (const keyId of allKeyIds) {
    const a = mapA.get(keyId);
    const b = mapB.get(keyId);
    if (a && !b) {
      onlyA += 1;
      rows.push({
        keyDisplay: a.keyDisplay,
        keyValues: a.keyValues,
        status: 'onlyA',
        rowA: a.row,
      });
    } else if (!a && b) {
      onlyB += 1;
      rows.push({
        keyDisplay: b.keyDisplay,
        keyValues: b.keyValues,
        status: 'onlyB',
        rowB: b.row,
      });
    } else if (a && b) {
      const diffs: SapTableCompareDiffField[] = [];
      for (const col of columns) {
        const va = a.row[col.name] === null || a.row[col.name] === undefined ? '' : String(a.row[col.name]).trim();
        const vb = b.row[col.name] === null || b.row[col.name] === undefined ? '' : String(b.row[col.name]).trim();
        if (va !== vb) {
          diffs.push({
            field: col.name,
            ...(col.label ? { label: col.label } : {}),
            valueA: va,
            valueB: vb,
          });
        }
      }
      if (diffs.length > 0) {
        diff += 1;
        rows.push({
          keyDisplay: a.keyDisplay,
          keyValues: a.keyValues,
          status: 'diff',
          rowA: a.row,
          rowB: b.row,
          diffs,
        });
      } else {
        same += 1;
        rows.push({
          keyDisplay: a.keyDisplay,
          keyValues: a.keyValues,
          status: 'same',
          rowA: a.row,
          rowB: b.row,
        });
      }
    }
  }

  return {
    serverA,
    serverB,
    tableName,
    keyFields,
    columns,
    rows,
    summary: {
      onlyA,
      onlyB,
      diff,
      same,
      totalA: resA.rows.length,
      totalB: resB.rows.length,
    },
    fetchedAt: new Date().toISOString(),
  };
}

export async function listSapAppLogs(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  query: {
    serverName: string;
    object?: string;
    subObject?: string;
    program?: string;
    user?: string;
    since?: string;
    maxResults?: number;
  },
): Promise<SapAppLogEntry[]> {
  const srv = query.serverName.trim();
  const maxResults = Math.min(50, Math.max(1, Math.floor(query.maxResults ?? 20)));
  if (!hasMcpTool(ctx, `mcp__${srv}__SAP`)) {
    throw new Error(`系统 ${srv} 未挂载 SAP 工具（application_log 需 hyperfocused SAP 工具）`);
  }
  const params: Record<string, unknown> = {
    type: 'application_log',
    max_results: maxResults,
    messages: true,
    ...(query.object?.trim() ? { object: query.object.trim().toUpperCase() } : {}),
    ...(query.subObject?.trim() ? { subobject: query.subObject.trim().toUpperCase() } : {}),
    ...(query.program?.trim() ? { program: query.program.trim().toUpperCase() } : {}),
    ...(query.user?.trim() ? { user: query.user.trim().toUpperCase() } : {}),
    ...(query.since?.trim() ? { since: query.since.trim() } : {}),
  };

  const res = await invokeReadToolResult(ctx, srv, 'SAP', { action: 'analyze', params });
  if (res.output === null) throw new Error(res.error || `${srv} 读取 SLG1 应用日志失败`);
  const err = detectToolOutputError(undefined, res.output);
  if (err) throw new Error(err);

  const parsed = parseJsonFlexible(res.output);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return [];
  const rawEntries = (parsed as Record<string, unknown>).entries;
  if (!Array.isArray(rawEntries)) return [];

  const entries: SapAppLogEntry[] = [];
  for (const item of rawEntries) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const rawMsgs = Array.isArray(rec.messages) ? rec.messages : [];
    const messages: SapAppLogMessage[] = rawMsgs
      .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
      .map((m) => ({
        ...(typeof m.number === 'string' ? { number: m.number } : {}),
        ...(typeof m.type === 'string' ? { type: m.type } : {}),
        ...(typeof m.id === 'string' ? { id: m.id } : {}),
        ...(typeof m.no === 'string' ? { no: m.no } : {}),
        text: String(m.text ?? m.v1 ?? '').trim(),
        ...(typeof m.timestamp === 'string' ? { timestamp: m.timestamp } : {}),
      }));
    entries.push({
      logNumber: String(rec.logNumber ?? rec.lognumber ?? '').trim(),
      ...(typeof rec.object === 'string' && rec.object.trim() ? { object: rec.object.trim() } : {}),
      ...(typeof rec.subObject === 'string' && rec.subObject.trim() ? { subObject: rec.subObject.trim() } : {}),
      ...(typeof rec.program === 'string' && rec.program.trim() ? { program: rec.program.trim() } : {}),
      ...(typeof rec.user === 'string' && rec.user.trim() ? { user: rec.user.trim() } : {}),
      ...(typeof rec.at === 'string' && rec.at.trim() ? { at: rec.at.trim() } : {}),
      messageCount: typeof rec.messageCount === 'number' ? rec.messageCount : messages.length,
      messages,
    });
  }
  return entries;
}

export async function listSapJobs(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  query: {
    serverName: string;
    program?: string;
    user?: string;
    status?: string;
    since?: string;
    maxResults?: number;
  },
): Promise<SapJobItem[]> {
  const srv = query.serverName.trim();
  const maxResults = Math.min(50, Math.max(1, Math.floor(query.maxResults ?? 20)));
  if (!hasMcpTool(ctx, `mcp__${srv}__SAP`)) {
    throw new Error(`系统 ${srv} 未挂载 SAP 工具（job_list 需 hyperfocused SAP 工具）`);
  }
  const params: Record<string, unknown> = {
    type: 'job_list',
    max_results: maxResults,
    ...(query.program?.trim() ? { program: query.program.trim().toUpperCase() } : {}),
    ...(query.user?.trim() ? { user: query.user.trim().toUpperCase() } : {}),
    ...(query.status?.trim() ? { status: query.status.trim().toUpperCase() } : {}),
    ...(query.since?.trim() ? { since: query.since.trim() } : {}),
  };
  const res = await invokeReadToolResult(ctx, srv, 'SAP', { action: 'analyze', params });
  if (res.output === null) throw new Error(res.error || `${srv} 读取 SM37 后台作业失败`);
  const err = detectToolOutputError(undefined, res.output);
  if (err) throw new Error(err);

  const parsed = parseJsonFlexible(res.output);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return [];
  const rawJobs = (parsed as Record<string, unknown>).jobs;
  if (!Array.isArray(rawJobs)) return [];

  const jobs: SapJobItem[] = [];
  for (const j of rawJobs) {
    if (!j || typeof j !== 'object') continue;
    const rec = j as Record<string, unknown>;
    const rawSteps = Array.isArray(rec.steps) ? rec.steps : [];
    const steps: SapJobStep[] = rawSteps
      .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
      .map((s, idx) => ({
        step: typeof s.step === 'number' ? s.step : idx + 1,
        ...(typeof s.program === 'string' && s.program.trim() ? { program: s.program.trim() } : {}),
        ...(typeof s.variant === 'string' && s.variant.trim() ? { variant: s.variant.trim() } : {}),
        ...(typeof s.user === 'string' && s.user.trim() ? { user: s.user.trim() } : {}),
        ...(typeof s.status === 'string' && s.status.trim() ? { status: s.status.trim() } : {}),
        ...(s.spool !== undefined && s.spool !== null && String(s.spool).trim()
          ? { spoolNumber: String(s.spool).trim() }
          : s.listident !== undefined && s.listident !== null && String(s.listident).trim()
            ? { spoolNumber: String(s.listident).trim() }
            : {}),
      }));
    jobs.push({
      name: String(rec.name ?? '').trim(),
      count: String(rec.count ?? '').trim(),
      status: String(rec.status ?? '').trim(),
      ...(typeof rec.statusText === 'string' && rec.statusText.trim() ? { statusText: rec.statusText.trim() } : {}),
      ...(typeof rec.user === 'string' && rec.user.trim() ? { user: rec.user.trim() } : {}),
      ...(typeof rec.server === 'string' && rec.server.trim() ? { server: rec.server.trim() } : {}),
      ...(typeof rec.started === 'string' && rec.started.trim() ? { started: rec.started.trim() } : {}),
      ...(typeof rec.ended === 'string' && rec.ended.trim() ? { ended: rec.ended.trim() } : {}),
      ...(typeof rec.duration === 'string' && rec.duration.trim() ? { duration: rec.duration.trim() } : {}),
      steps,
    });
  }
  return jobs;
}

export async function readSapSpool(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  query: { serverName: string; spoolNumber: string },
): Promise<{ spoolNumber: string; rawText: string }> {
  const srv = query.serverName.trim();
  const numStr = query.spoolNumber.trim();
  const num = Number.parseInt(numStr, 10);
  if (!Number.isFinite(num) || num <= 0) throw new Error('Spool 编号不合法');
  if (!hasMcpTool(ctx, `mcp__${srv}__SAP`)) {
    throw new Error(`系统 ${srv} 未挂载 SAP 工具（spool_read 需 hyperfocused SAP 工具）`);
  }
  const res = await invokeReadToolResult(ctx, srv, 'SAP', {
    action: 'analyze',
    params: { type: 'spool_read', number: num },
  });
  if (res.output === null) throw new Error(res.error || `${srv} 读取 Spool ${numStr} 失败`);
  const err = detectToolOutputError(undefined, res.output);
  if (err) throw new Error(err);
  return { spoolNumber: numStr, rawText: res.output };
}

export async function describeSapFunction(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  query: { serverName: string; functionName: string },
): Promise<SapFunctionDescribeResult> {
  const serverName = query.serverName.trim();
  const functionName = normalizeTableName(query.functionName);
  return withSapMetadataCache(
    ctx,
    `func:${serverName}:${functionName}`,
    async () => {
      const [titleRes, paramRes] = await Promise.all([
    runSqlRows(
      ctx,
      serverName,
      `SELECT stext FROM tftit WHERE funcname = '${functionName}' AND spras = @sy-langu`,
      5,
    ).catch(() => ({ columns: [], rows: [] })),
    runSqlRows(
      ctx,
      serverName,
      `SELECT parameter, paramtype, structure, defaultval, optional FROM fupararef WHERE funcname = '${functionName}' AND r3state = 'A' ORDER BY paramtype, pposition`,
      200,
    ),
  ]);

  const descriptionRaw = titleRes.rows[0]?.STEXT;
  const description = typeof descriptionRaw === 'string' && descriptionRaw.trim() ? descriptionRaw.trim() : undefined;

  const params: SapFunctionParamMeta[] = [];
  for (const row of paramRes.rows) {
    const name = String(row.PARAMETER ?? '').trim().toUpperCase();
    if (!name) continue;
    const paramType = String(row.PARAMTYPE ?? 'I').trim().toUpperCase();
    const structure = String(row.STRUCTURE ?? '').trim().toUpperCase() || undefined;
    const defaultVal = String(row.DEFAULTVAL ?? '').trim() || undefined;
    const optional = String(row.OPTIONAL ?? '').trim().toUpperCase() === 'X';
    params.push({
      name,
      paramType,
      ...(structure ? { structure } : {}),
      ...(defaultVal ? { defaultVal } : {}),
      optional,
    });
  }

  return {
    serverName,
    functionName,
    ...(description ? { description } : {}),
    params,
    fetchedAt: new Date().toISOString(),
  };
    },
    { shouldCache: (res) => res.params.length > 0 },
  );
}

function extractReturnMessages(payload: unknown): Array<{ type?: string; id?: string; number?: string; message: string }> {
  const out: Array<{ type?: string; id?: string; number?: string; message: string }> = [];
  if (!payload || typeof payload !== 'object') return out;

  const rec = payload as Record<string, unknown>;
  const candidates = rec.RETURN ?? rec.ET_RETURN ?? rec.T_RETURN ?? rec.return ?? (Array.isArray(payload) ? payload : null);
  const list = Array.isArray(candidates) ? candidates : candidates && typeof candidates === 'object' ? [candidates] : [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const msg = String(r.MESSAGE ?? r.message ?? r.TEXT ?? r.text ?? '').trim();
    if (!msg) continue;
    out.push({
      ...(typeof (r.TYPE ?? r.type) === 'string' ? { type: String(r.TYPE ?? r.type).trim().toUpperCase() } : {}),
      ...(typeof (r.ID ?? r.id) === 'string' ? { id: String(r.ID ?? r.id).trim() } : {}),
      ...(typeof (r.NUMBER ?? r.number) === 'string' ? { number: String(r.NUMBER ?? r.number).trim() } : {}),
      message: msg,
    });
  }
  return out;
}

export class ForbiddenBusinessWriteError extends Error {
  readonly statusCode = 403;
}

function toAbapQuotedLiteral(val: unknown): string {
  const s = val === null || val === undefined ? '' : String(val);
  return `'${s.replace(/'/g, "''")}'`;
}

function buildAbapCallSnippet(
  functionName: string,
  args: Record<string, unknown>,
  tables: Record<string, Array<Record<string, unknown>>>,
  paramTypes: Map<string, string>,
  commit: boolean,
  testRun: boolean,
  paramKinds?: Map<string, string>,
): string {
  const lines: string[] = [];
  const bindings: string[] = [];
  const exportingLines: string[] = [];
  const importingLines: string[] = [];
  const tableLines: string[] = [];

  for (const [paramNameRaw, val] of Object.entries(args)) {
    const pName = paramNameRaw.trim().toUpperCase();
    if (!SAFE_TABLE_NAME_RE.test(pName)) continue;
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      const ddType = paramTypes.get(pName) || pName;
      const varName = `ls_${pName.toLowerCase().slice(0, 20)}`;
      lines.push(`DATA ${varName} TYPE ${ddType}.`);
      for (const [kRaw, fv] of Object.entries(val as Record<string, unknown>)) {
        const fk = kRaw.trim().toUpperCase();
        if (!SAFE_TABLE_NAME_RE.test(fk)) continue;
        lines.push(`ASSIGN COMPONENT '${fk}' OF STRUCTURE ${varName} TO FIELD-SYMBOL(<fs_${pName.toLowerCase()}_${fk.toLowerCase()}>).`);
        lines.push(`IF sy-subrc = 0. <fs_${pName.toLowerCase()}_${fk.toLowerCase()}> = ${toAbapQuotedLiteral(fv)}. ENDIF.`);
      }
      exportingLines.push(`    ${pName} = ${varName}`);
    } else if (val !== undefined) {
      exportingLines.push(`    ${pName} = ${toAbapQuotedLiteral(val)}`);
    }
  }

  for (const [tNameRaw, rows] of Object.entries(tables)) {
    const tName = tNameRaw.trim().toUpperCase();
    if (!SAFE_TABLE_NAME_RE.test(tName) || !Array.isArray(rows)) continue;
    const ddType = paramTypes.get(tName) || (tName === 'RETURN' ? 'bapiret2' : tName);
    const tblVar = `lt_${tName.toLowerCase().slice(0, 20)}`;
    const rowVar = `ls_${tName.toLowerCase().slice(0, 20)}`;
    lines.push(`DATA ${tblVar} TYPE STANDARD TABLE OF ${ddType}.`);
    lines.push(`DATA ${rowVar} LIKE LINE OF ${tblVar}.`);
    for (const r of rows) {
      lines.push(`CLEAR ${rowVar}.`);
      for (const [kRaw, fv] of Object.entries(r)) {
        const fk = kRaw.trim().toUpperCase();
        if (!SAFE_TABLE_NAME_RE.test(fk)) continue;
        lines.push(`ASSIGN COMPONENT '${fk}' OF STRUCTURE ${rowVar} TO FIELD-SYMBOL(<ft_${tName.toLowerCase()}_${fk.toLowerCase()}>).`);
        lines.push(`IF sy-subrc = 0. <ft_${tName.toLowerCase()}_${fk.toLowerCase()}> = ${toAbapQuotedLiteral(fv)}. ENDIF.`);
      }
      lines.push(`APPEND ${rowVar} TO ${tblVar}.`);
    }
    tableLines.push(`    ${tName} = ${tblVar}`);
    if (tName === 'RETURN' || bindings.length === 0) {
      bindings.unshift(tblVar);
    }
  }

  const hasKnownMeta = Boolean(paramKinds && paramKinds.size > 0);
  const supportsTestRun = !hasKnownMeta || paramKinds!.has('TESTRUN');
  if (testRun && supportsTestRun && !Object.keys(args).some((k) => k.toUpperCase() === 'TESTRUN')) {
    exportingLines.push(`    TESTRUN = 'X'`);
  }

  // Ensure RETURN parameter is captured using its true direction (IMPORTING struct vs TABLES table)
  const retKind = paramKinds?.get('RETURN');
  const hasReturnParam = retKind === 'E' || retKind === 'T' || (!hasKnownMeta && (paramTypes.has('RETURN') || functionName.startsWith('BAPI_')));
  const alreadyBoundReturn = tableLines.some((l) => l.trim().startsWith('RETURN '));
  if (hasReturnParam && !alreadyBoundReturn) {
    const retType = paramTypes.get('RETURN') || 'bapiret2';
    if (retKind === 'E') {
      lines.push(`DATA ls_return TYPE ${retType}.`);
      importingLines.push('    RETURN = ls_return');
      bindings.unshift('ls_return');
    } else {
      lines.push(`DATA lt_return TYPE STANDARD TABLE OF ${retType}.`);
      tableLines.push('    RETURN = lt_return');
      bindings.unshift('lt_return');
    }
  }

  const callParts = [`CALL FUNCTION '${functionName}'`];
  if (exportingLines.length > 0) {
    callParts.push('  EXPORTING', ...exportingLines);
  }
  if (importingLines.length > 0) {
    callParts.push('  IMPORTING', ...importingLines);
  }
  if (tableLines.length > 0) {
    callParts.push('  TABLES', ...tableLines);
  }
  callParts.push('  EXCEPTIONS', '    OTHERS = 1.');

  lines.push(...callParts);
  if (commit && !testRun) {
    if (bindings[0] === 'ls_return') {
      lines.push(
        "IF sy-subrc = 0 AND ls_return-type NA 'EAX'.",
        "  CALL FUNCTION 'BAPI_TRANSACTION_COMMIT' EXPORTING wait = 'X'.",
        'ELSE.',
        "  CALL FUNCTION 'BAPI_TRANSACTION_ROLLBACK'.",
        'ENDIF.',
      );
    } else if (bindings[0] === 'lt_return') {
      lines.push(
        "IF sy-subrc = 0 AND NOT line_exists( lt_return[ type = 'E' ] ) AND NOT line_exists( lt_return[ type = 'A' ] ).",
        "  CALL FUNCTION 'BAPI_TRANSACTION_COMMIT' EXPORTING wait = 'X'.",
        'ELSE.',
        "  CALL FUNCTION 'BAPI_TRANSACTION_ROLLBACK'.",
        'ENDIF.',
      );
    } else {
      lines.push("IF sy-subrc = 0. CALL FUNCTION 'BAPI_TRANSACTION_COMMIT' EXPORTING wait = 'X'. ENDIF.");
    }
  }
  if (bindings.length > 0) {
    lines.push(`RETURN_VALUE( ${bindings[0]} ).`);
  } else {
    lines.push('RETURN_VALUE( sy-subrc ).');
  }
  return lines.join('\n');
}

export async function executeSapFunction(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  store: SessionStore,
  input: {
    serverName: string;
    functionName: string;
    params?: Record<string, unknown>;
    tables?: Record<string, Array<Record<string, unknown>>>;
    mode?: 'rfc' | 'debug_rfc' | 'abap';
    testRun?: boolean;
    commit?: boolean;
  },
): Promise<SapFunctionExecuteResult> {
  const serverName = input.serverName.trim();
  const functionName = normalizeTableName(input.functionName);
  const mode = input.mode ?? 'rfc';
  const testRun = input.testRun !== false;
  const commit = Boolean(input.commit) && !testRun;

  const summary = await store.getStateSummary();
  const guard = isWriteExecutionBlocked(
    serverName,
    summary.settings?.serverProfiles?.[serverName],
    summary.serverInfos?.[serverName],
  );
  if (guard.blocked) {
    throw new ForbiddenBusinessWriteError(guard.reason || '当前系统禁止执行测试造数调用');
  }

  const argsPayload: Record<string, unknown> = {
    ...(input.params ?? {}),
    ...(input.tables ?? {}),
  };
  if (testRun && argsPayload.TESTRUN === undefined) {
    argsPayload.TESTRUN = 'X';
  }

  const startedAt = Date.now();
  let res: { output: string | null; error?: string };

  if (mode === 'abap') {
    if (!hasMcpTool(ctx, `mcp__${serverName}__SAP`)) {
      throw new Error(`系统 ${serverName} 未挂载 SAP 工具`);
    }
    const paramTypes = new Map<string, string>();
    const paramKinds = new Map<string, string>();
    const meta = await describeSapFunction(ctx, { serverName, functionName }).catch(() => null);
    if (meta) {
      for (const p of meta.params) {
        const pn = p.name.trim().toUpperCase();
        if (p.structure) paramTypes.set(pn, p.structure);
        paramKinds.set(pn, p.paramType);
      }
    }
    const snippet = buildAbapCallSnippet(
      functionName,
      input.params ?? {},
      input.tables ?? {},
      paramTypes,
      commit,
      testRun,
      paramKinds,
    );
    res = await invokeReadToolResult(
      ctx,
      serverName,
      'SAP',
      { action: 'analyze', params: { type: 'execute_abap', code: snippet, timeout: 60 } },
      60_000,
    );
  } else if (mode === 'debug_rfc') {
    if (hasMcpTool(ctx, `mcp__${serverName}__CallRFC`)) {
      res = await invokeReadToolResult(
        ctx,
        serverName,
        'CallRFC',
        { function: functionName, params: JSON.stringify(argsPayload) },
        45_000,
      );
    } else if (hasMcpTool(ctx, `mcp__${serverName}__SAP`)) {
      res = await invokeReadToolResult(
        ctx,
        serverName,
        'SAP',
        { action: 'debug', target: 'CALL_RFC', params: { function: functionName, params: JSON.stringify(argsPayload) } },
        45_000,
      );
    } else {
      throw new Error(`系统 ${serverName} 未挂载 CallRFC / SAP 工具`);
    }
  } else {
    if (hasMcpTool(ctx, `mcp__${serverName}__SAP`)) {
      res = await invokeReadToolResult(
        ctx,
        serverName,
        'SAP',
        { action: 'rfc', target: functionName, params: { op: 'call', args: argsPayload } },
        45_000,
      );
    } else if (hasMcpTool(ctx, `mcp__${serverName}__CallRFC`)) {
      res = await invokeReadToolResult(
        ctx,
        serverName,
        'CallRFC',
        { function: functionName, params: JSON.stringify(argsPayload) },
        45_000,
      );
    } else {
      throw new Error(`系统 ${serverName} 未挂载 SAP / CallRFC 工具`);
    }
  }

  const durationMs = Date.now() - startedAt;
  if (res.output === null) {
    throw new Error(res.error || `${serverName} 执行 ${functionName} 失败`);
  }
  const err = detectToolOutputError(undefined, res.output);
  if (err) {
    throw new Error(err);
  }

  const parsed = parseJsonFlexible(res.output);
  const returnMessages = extractReturnMessages(parsed);
  const hasErrorMsg = returnMessages.some((m) => m.type === 'E' || m.type === 'A' || m.type === 'X');

  return {
    serverName,
    functionName,
    mode,
    testRun,
    committed: commit && !hasErrorMsg,
    success: !hasErrorMsg,
    durationMs,
    ...(parsed !== null ? { result: parsed } : {}),
    returnMessages,
    rawText: res.output,
    executedAt: new Date().toISOString(),
  };
}

function toNum(v: unknown): number {
  const n = Number(String(v ?? '').trim().replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
}

function colsFromNames(names: Array<{ name: string; label?: string; isKey?: boolean; fixedValues?: Record<string, string> }>): SapTableColumnMeta[] {
  return names.map((c) => ({
    name: c.name,
    ...(c.label ? { label: c.label } : {}),
    ...(c.isKey ? { isKey: true } : {}),
    ...(c.fixedValues ? { fixedValues: c.fixedValues } : {}),
  }));
}

const VGABE_LABELS: Record<string, string> = {
  '1': '收货',
  '2': '发票接收',
  '3': '后续借/贷',
  '4': '预付款',
  '6': '发货 (STO)',
  '9': '服务录入',
};

const SHKZG_LABELS: Record<string, string> = {
  S: '借方',
  H: '贷方',
};

export async function getSapDocumentPanorama(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  query: {
    serverName: string;
    docType: SapDocPanoramaType;
    docNumber: string;
    companyCode?: string;
    fiscalYear?: string;
  },
): Promise<SapDocPanoramaResult> {
  const serverName = query.serverName.trim();
  const docType = query.docType;
  const rawDoc = String(query.docNumber ?? '').trim().toUpperCase();
  if (!rawDoc || !SAFE_TABLE_NAME_RE.test(rawDoc)) {
    throw new Error('请输入有效的业务单据号（仅支持字母、数字及常见编号符号）');
  }
  const cleanBukrs = query.companyCode?.trim().toUpperCase();
  const cleanGjahr = query.fiscalYear?.trim();
  if (cleanBukrs && !SAFE_TABLE_NAME_RE.test(cleanBukrs)) {
    throw new Error('公司代码格式不合法');
  }
  if (cleanGjahr && !/^\d{4}$/.test(cleanGjahr)) {
    throw new Error('会计年度必须为 4 位数字');
  }

  const fieldForType =
    docType === 'PO' ? 'EBELN' : docType === 'SO' ? 'VBELN' : docType === 'MATDOC' ? 'MBLNR' : 'BELNR';
  const docNumber = padSapAlphaValue(rawDoc, { fieldName: fieldForType });
  const escDoc = docNumber.replace(/'/g, "''");

  if (docType === 'PO') {
    const [ekkoRes, ekpoRes, ekbeRes, rsegRes, tcurx] = await Promise.all([
      runSqlRows(
        ctx,
        serverName,
        `SELECT a~ebeln, a~bukrs, a~bstyp, a~bsart, a~aedat, a~ernam, a~lifnr, b~name1, a~ekorg, a~ekgrp, a~waers, a~loekz, a~frgke, a~frgrl, a~procstat FROM ekko AS a LEFT JOIN lfa1 AS b ON b~lifnr = a~lifnr WHERE a~ebeln = '${escDoc}'`,
        5,
      ),
      runSqlRows(
        ctx,
        serverName,
        `SELECT ebelp, matnr, txz01, werks, lgort, menge, meins, netpr, netwr, loekz, elikz, erekz, banfn FROM ekpo WHERE ebeln = '${escDoc}' ORDER BY ebelp`,
        200,
      ).catch(() => ({ columns: [], rows: [] })),
      runSqlRows(
        ctx,
        serverName,
        `SELECT ebelp, vgabe, gjahr, belnr, buzei, bwart, budat, menge, wrbtr, waers, shkzg FROM ekbe WHERE ebeln = '${escDoc}' ORDER BY budat, belnr`,
        300,
      ).catch(() => ({ columns: [], rows: [] })),
      runSqlRows(
        ctx,
        serverName,
        `SELECT belnr, gjahr, buzei, ebelp, matnr, menge, wrbtr, waers, shkzg FROM rseg WHERE ebeln = '${escDoc}' ORDER BY gjahr, belnr`,
        200,
      ).catch(() => ({ columns: [], rows: [] })),
      fetchTcurxMap(ctx, serverName),
    ]);

    const head = ekkoRes.rows[0];
    if (!head) {
      throw new Error(`系统 ${serverName} 中未找到采购订单 ${docNumber}`);
    }

    const awkeys = Array.from(
      new Set([
        ...ekbeRes.rows
          .map((r) => `${String(r.BELNR ?? '').trim()}${String(r.GJAHR ?? '').trim()}`)
          .filter((k) => k.length >= 14),
        ...rsegRes.rows
          .map((r) => `${String(r.BELNR ?? '').trim()}${String(r.GJAHR ?? '').trim()}`)
          .filter((k) => k.length >= 14),
      ]),
    ).slice(0, 30);

    const bkpfRes =
      awkeys.length > 0
        ? await runSqlRows(
            ctx,
            serverName,
            `SELECT bukrs, belnr, gjahr, blart, budat, bldat, xblnr, awkey, stblg FROM bkpf WHERE awkey IN (${awkeys.map((k) => `'${k}'`).join(', ')}) ORDER BY budat, belnr`,
            100,
          ).catch(() => ({ columns: [], rows: [] }))
        : { columns: [], rows: [] };

    const activeItems = ekpoRes.rows.filter((r) => String(r.LOEKZ ?? '').trim() === '');
    const deletedItems = ekpoRes.rows.filter((r) => String(r.LOEKZ ?? '').trim() !== '');
    const orderedQty = activeItems.reduce((s, r) => s + toNum(r.MENGE), 0);
    const grQty = ekbeRes.rows
      .filter((r) => String(r.VGABE ?? '').trim() === '1')
      .reduce((s, r) => s + (String(r.SHKZG ?? '').trim() === 'H' ? -toNum(r.MENGE) : toNum(r.MENGE)), 0);
    const irQty = ekbeRes.rows
      .filter((r) => String(r.VGABE ?? '').trim() === '2')
      .reduce((s, r) => s + (String(r.SHKZG ?? '').trim() === 'H' ? -toNum(r.MENGE) : toNum(r.MENGE)), 0);

    const blockers: SapDocPanoramaBlocker[] = [];
    if (String(head.LOEKZ ?? '').trim()) {
      blockers.push({ severity: 'err', title: '采购订单抬头已标记删除/冻结', detail: `EKKO-LOEKZ = ${head.LOEKZ}`, stageTable: 'EKKO' });
    }
    if (String(head.FRGRL ?? '').trim().toUpperCase() === 'X') {
      blockers.push({
        severity: 'err',
        title: '订单仍处于审批冻结/未完全下达状态',
        detail: `EKKO-FRGRL = X（下达指示符 FRGKE = ${head.FRGKE ?? '-'}），将无法收货或发票校验`,
        stageTable: 'EKKO',
      });
    }
    if (deletedItems.length > 0) {
      blockers.push({
        severity: 'warn',
        title: `存在 ${deletedItems.length} 条已删除/冻结行项目`,
        detail: `行号：${deletedItems.map((d) => String(d.EBELP ?? '')).join(', ')}`,
        stageTable: 'EKPO',
      });
    }
    if (activeItems.length > 0 && grQty === 0) {
      blockers.push({ severity: 'warn', title: '尚未发生收货过账', detail: 'EKBE 中暂无 VGABE = 1 的收货记录', stageTable: 'EKBE' });
    }
    if (grQty > irQty) {
      blockers.push({
        severity: 'warn',
        title: '存在已收货尚未完成发票校验（GR/IR 待清）',
        detail: `净收货数量 ${grQty}，已开票数量 ${irQty}，差额 ${Number((grQty - irQty).toFixed(3))}`,
        stageTable: 'EKBE',
      });
    }
    if (irQty > grQty && grQty > 0) {
      blockers.push({
        severity: 'warn',
        title: '开票数量大于收货数量',
        detail: `已开票 ${irQty} > 净收货 ${grQty}，请核对超开或退货记录`,
        stageTable: 'RSEG',
      });
    }
    if (ekbeRes.rows.length > 0 && bkpfRes.rows.length === 0) {
      blockers.push({ severity: 'warn', title: '未在 BKPF 检索到对应财务凭证', detail: '请检查凭证是否为无价值移动或跨公司/年份', stageTable: 'BKPF' });
    }
    if (blockers.length === 0) {
      blockers.push({ severity: 'ok', title: '单据全链路状态健康', detail: '审批、收货、发票校验与财务过账数量闭环一致' });
    }

    const overallStatus: SapDocPanoramaResult['overallStatus'] = blockers.some((b) => b.severity === 'err')
      ? 'err'
      : blockers.some((b) => b.severity === 'warn')
        ? 'warn'
        : 'ok';

    const stages: SapDocPanoramaStage[] = [
      {
        id: 'po-head',
        title: '1. 采购订单抬头 & 供应商',
        tableName: 'EKKO',
        status: String(head.FRGRL ?? '').trim() === 'X' || String(head.LOEKZ ?? '').trim() ? 'err' : 'ok',
        summary: `类型 ${head.BSART ?? '-'} · 供应商 ${head.LIFNR ?? ''} ${head.NAME1 ?? ''}`.trim(),
        columns: colsFromNames([
          { name: 'EBELN', label: '采购订单', isKey: true },
          { name: 'BSART', label: '订单类型' },
          { name: 'BUKRS', label: '公司代码' },
          { name: 'LIFNR', label: '供应商' },
          { name: 'NAME1', label: '供应商名称' },
          { name: 'AEDAT', label: '创建日期' },
          { name: 'FRGRL', label: '审批未下达' },
          { name: 'LOEKZ', label: '删除标识' },
        ]),
        rows: [head],
        whereHint: `ebeln = '${escDoc}'`,
      },
      {
        id: 'po-items',
        title: '2. 订单行项目明细',
        tableName: 'EKPO',
        status: ekpoRes.rows.length === 0 ? 'empty' : deletedItems.length > 0 ? 'warn' : 'ok',
        summary: `共 ${ekpoRes.rows.length} 行（有效 ${activeItems.length} 行），合计订购 ${orderedQty}`,
        columns: colsFromNames([
          { name: 'EBELP', label: '行号', isKey: true },
          { name: 'MATNR', label: '物料' },
          { name: 'TXZ01', label: '短文本' },
          { name: 'WERKS', label: '工厂' },
          { name: 'MENGE', label: '订购数量' },
          { name: 'MEINS', label: '单位' },
          { name: 'NETWR', label: '净值' },
          { name: 'ELIKZ', label: '交货完成' },
          { name: 'EREKZ', label: '最终发票' },
          { name: 'LOEKZ', label: '删除' },
        ]),
        rows: ekpoRes.rows,
        whereHint: `ebeln = '${escDoc}'`,
      },
      {
        id: 'po-history',
        title: '3. 收货 / 发票历史',
        tableName: 'EKBE',
        status: ekbeRes.rows.length === 0 ? 'empty' : grQty !== irQty ? 'warn' : 'ok',
        summary: `${ekbeRes.rows.length} 条历史记录 · 净收货 ${grQty} / 净发票 ${irQty}`,
        columns: colsFromNames([
          { name: 'VGABE', label: '交易类型', fixedValues: VGABE_LABELS },
          { name: 'BELNR', label: '凭证编号', isKey: true },
          { name: 'GJAHR', label: '年度', isKey: true },
          { name: 'EBELP', label: '行号' },
          { name: 'BWART', label: '移动类型' },
          { name: 'BUDAT', label: '过账日期' },
          { name: 'MENGE', label: '数量' },
          { name: 'WRBTR', label: '金额' },
          { name: 'WAERS', label: '币别' },
          { name: 'SHKZG', label: '借/贷', fixedValues: SHKZG_LABELS },
        ]),
        rows: ekbeRes.rows,
        whereHint: `ebeln = '${escDoc}'`,
      },
      {
        id: 'po-invoice',
        title: '4. 后勤发票行',
        tableName: 'RSEG',
        status: rsegRes.rows.length === 0 ? 'empty' : 'ok',
        summary: `${rsegRes.rows.length} 条 MIRO 发票行`,
        columns: colsFromNames([
          { name: 'BELNR', label: '发票号', isKey: true },
          { name: 'GJAHR', label: '年度', isKey: true },
          { name: 'BUZEI', label: '行号', isKey: true },
          { name: 'EBELP', label: '采购行' },
          { name: 'MATNR', label: '物料' },
          { name: 'MENGE', label: '开票数量' },
          { name: 'WRBTR', label: '金额' },
          { name: 'WAERS', label: '币别' },
          { name: 'SHKZG', label: '借/贷', fixedValues: SHKZG_LABELS },
        ]),
        rows: rsegRes.rows,
        whereHint: `ebeln = '${escDoc}'`,
      },
      {
        id: 'po-fi',
        title: '5. 会计凭证抬头',
        tableName: 'BKPF',
        status: bkpfRes.rows.length === 0 ? 'empty' : 'ok',
        summary: `${bkpfRes.rows.length} 张关联财务会计凭证`,
        columns: colsFromNames([
          { name: 'BUKRS', label: '公司代码', isKey: true },
          { name: 'BELNR', label: '会计凭证号', isKey: true },
          { name: 'GJAHR', label: '年度', isKey: true },
          { name: 'BLART', label: '凭证类型' },
          { name: 'BUDAT', label: '过账日期' },
          { name: 'AWKEY', label: '参考对象键值' },
          { name: 'STBLG', label: '冲销凭证' },
        ]),
        rows: bkpfRes.rows,
        whereHint:
          awkeys.length > 0 ? `awkey IN (${awkeys.map((k) => `'${k}'`).join(', ')})` : undefined,
      },
    ];

    return {
      serverName,
      docType,
      docNumber,
      title: `采购订单 ${docNumber}`,
      subtitle: `${head.BUKRS ?? ''} · ${head.LIFNR ?? ''} ${head.NAME1 ?? ''}`.trim(),
      overallStatus,
      metrics: [
        { label: '订单行数', value: `${activeItems.length} 有效 / ${ekpoRes.rows.length} 总` },
        { label: '订购总数', value: String(Number(orderedQty.toFixed(3))) },
        { label: '净收货量', value: String(Number(grQty.toFixed(3))), tone: grQty > 0 ? 'ok' : 'warn' },
        {
          label: '已开票量',
          value: String(Number(irQty.toFixed(3))),
          tone: irQty === grQty && grQty > 0 ? 'ok' : grQty > irQty ? 'warn' : 'neutral',
        },
        { label: '财务凭证', value: `${bkpfRes.rows.length} 张`, tone: bkpfRes.rows.length > 0 ? 'ok' : 'neutral' },
      ],
      blockers,
      stages,
      ...(Object.keys(tcurx).length > 0 ? { currencyDecimals: tcurx } : {}),
      fetchedAt: new Date().toISOString(),
    };
  }

  if (docType === 'SO') {
    const [vbakRes, vbapRes, vbfaRes, tcurx] = await Promise.all([
      runSqlRows(
        ctx,
        serverName,
        `SELECT a~vbeln, a~auart, a~vkorg, a~vtweg, a~kunnr, b~name1, a~audat, a~netwr, a~waerk, a~lifsk, a~faksk FROM vbak AS a LEFT JOIN kna1 AS b ON b~kunnr = a~kunnr WHERE a~vbeln = '${escDoc}'`,
        5,
      ),
      runSqlRows(
        ctx,
        serverName,
        `SELECT posnr, matnr, arktx, werks, kwmeng, vrkme, netwr, waerk, abgru FROM vbap WHERE vbeln = '${escDoc}' ORDER BY posnr`,
        200,
      ).catch(() => ({ columns: [], rows: [] })),
      runSqlRows(
        ctx,
        serverName,
        `SELECT posnv, vbeln, posnn, vbtyp_n, rfmng, meins, erdat FROM vbfa WHERE vbelv = '${escDoc}' ORDER BY erdat, vbeln`,
        200,
      ).catch(() => ({ columns: [], rows: [] })),
      fetchTcurxMap(ctx, serverName),
    ]);

    const head = vbakRes.rows[0];
    if (!head) {
      throw new Error(`系统 ${serverName} 中未找到销售订单 ${docNumber}`);
    }

    const deliveryIds = Array.from(
      new Set(
        vbfaRes.rows
          .filter((r) => String(r.VBTYP_N ?? '').trim() === 'J')
          .map((r) => String(r.VBELN ?? '').trim())
          .filter(Boolean),
      ),
    ).slice(0, 25);
    const billingIds = Array.from(
      new Set(
        vbfaRes.rows
          .filter((r) => ['M', 'N', 'O', 'P'].includes(String(r.VBTYP_N ?? '').trim()))
          .map((r) => String(r.VBELN ?? '').trim())
          .filter(Boolean),
      ),
    ).slice(0, 25);

    const [likpRes, vbrkRes] = await Promise.all([
      deliveryIds.length > 0
        ? runSqlRows(
            ctx,
            serverName,
            `SELECT vbeln, lfart, vstel, wadat_ist, wbstk FROM likp WHERE vbeln IN (${deliveryIds.map((d) => `'${d}'`).join(', ')})`,
            50,
          ).catch(() => ({ columns: [], rows: [] }))
        : Promise.resolve({ columns: [], rows: [] }),
      billingIds.length > 0
        ? runSqlRows(
            ctx,
            serverName,
            `SELECT vbeln, fkart, fkdat, netwr, waerk, rfbsk, belnr, gjahr FROM vbrk WHERE vbeln IN (${billingIds.map((d) => `'${d}'`).join(', ')})`,
            50,
          ).catch(() => ({ columns: [], rows: [] }))
        : Promise.resolve({ columns: [], rows: [] }),
    ]);

    const orderQty = vbapRes.rows.filter((r) => !String(r.ABGRU ?? '').trim()).reduce((s, r) => s + toNum(r.KWMENG), 0);
    const blockers: SapDocPanoramaBlocker[] = [];
    if (String(head.LIFSK ?? '').trim()) {
      blockers.push({ severity: 'err', title: '销售订单已设置交货冻结', detail: `VBAK-LIFSK = ${head.LIFSK}`, stageTable: 'VBAK' });
    }
    if (String(head.FAKSK ?? '').trim()) {
      blockers.push({ severity: 'err', title: '销售订单已设置开票冻结', detail: `VBAK-FAKSK = ${head.FAKSK}`, stageTable: 'VBAK' });
    }
    const rejectedCount = vbapRes.rows.filter((r) => String(r.ABGRU ?? '').trim()).length;
    if (rejectedCount > 0) {
      blockers.push({ severity: 'warn', title: `有 ${rejectedCount} 条行项目已设拒绝原因 (ABGRU)`, detail: '已拒绝行不参与交货与开票', stageTable: 'VBAP' });
    }
    const unpostedBills = vbrkRes.rows.filter((r) => {
      const st = String(r.RFBSK ?? '').trim();
      return st && st !== 'C';
    });
    if (unpostedBills.length > 0) {
      blockers.push({
        severity: 'err',
        title: `有 ${unpostedBills.length} 张销售发票未过账到财务 (VFX3)`,
        detail: `发票号：${unpostedBills.map((u) => `${u.VBELN}(${u.RFBSK})`).join(', ')}`,
        stageTable: 'VBRK',
      });
    }
    if (blockers.length === 0) {
      blockers.push({ severity: 'ok', title: '未检测到冻结或过账卡点', detail: '销售抬头、单据流与发票状态正常' });
    }

    return {
      serverName,
      docType,
      docNumber,
      title: `销售订单 ${docNumber}`,
      subtitle: `${head.VKORG ?? ''} · ${head.KUNNR ?? ''} ${head.NAME1 ?? ''}`.trim(),
      overallStatus: blockers.some((b) => b.severity === 'err') ? 'err' : blockers.some((b) => b.severity === 'warn') ? 'warn' : 'ok',
      metrics: [
        { label: '订单行数', value: String(vbapRes.rows.length) },
        { label: '有效订购数', value: String(Number(orderQty.toFixed(3))) },
        { label: '交货单', value: `${likpRes.rows.length} 张` },
        { label: '开票发票', value: `${vbrkRes.rows.length} 张`, tone: unpostedBills.length > 0 ? 'err' : 'ok' },
      ],
      blockers,
      stages: [
        {
          id: 'so-head',
          title: '1. 销售订单抬头 & 客户',
          tableName: 'VBAK',
          status: head.LIFSK || head.FAKSK ? 'err' : 'ok',
          summary: `${head.AUART ?? ''} · ${head.KUNNR ?? ''} ${head.NAME1 ?? ''}`.trim(),
          columns: colsFromNames([
            { name: 'VBELN', label: '销售订单', isKey: true },
            { name: 'AUART', label: '单据类型' },
            { name: 'VKORG', label: '销售组织' },
            { name: 'KUNNR', label: '售达方' },
            { name: 'NAME1', label: '客户名称' },
            { name: 'NETWR', label: '净值' },
            { name: 'WAERK', label: '币别' },
            { name: 'LIFSK', label: '交货冻结' },
            { name: 'FAKSK', label: '开票冻结' },
          ]),
          rows: [head],
          whereHint: `vbeln = '${escDoc}'`,
        },
        {
          id: 'so-items',
          title: '2. 销售订单行项目',
          tableName: 'VBAP',
          status: vbapRes.rows.length === 0 ? 'empty' : rejectedCount > 0 ? 'warn' : 'ok',
          summary: `${vbapRes.rows.length} 行 · 有效数量 ${orderQty}`,
          columns: colsFromNames([
            { name: 'POSNR', label: '行号', isKey: true },
            { name: 'MATNR', label: '物料' },
            { name: 'ARKTX', label: '描述' },
            { name: 'WERKS', label: '工厂' },
            { name: 'KWMENG', label: '数量' },
            { name: 'VRKME', label: '单位' },
            { name: 'NETWR', label: '净值' },
            { name: 'ABGRU', label: '拒绝原因' },
          ]),
          rows: vbapRes.rows,
          whereHint: `vbeln = '${escDoc}'`,
        },
        {
          id: 'so-deliv',
          title: '3. 下游交货单',
          tableName: 'LIKP',
          status: likpRes.rows.length === 0 ? 'empty' : 'ok',
          summary: `${likpRes.rows.length} 张关联交货单`,
          columns: colsFromNames([
            { name: 'VBELN', label: '交货单号', isKey: true },
            { name: 'LFART', label: '交货类型' },
            { name: 'VSTEL', label: '装运点' },
            { name: 'WADAT_IST', label: '实际发货日' },
          ]),
          rows: likpRes.rows,
          whereHint: deliveryIds.length > 0 ? `vbeln IN (${deliveryIds.map((d) => `'${d}'`).join(', ')})` : undefined,
        },
        {
          id: 'so-bill',
          title: '4. 销售开票 & 过账状态',
          tableName: 'VBRK',
          status: vbrkRes.rows.length === 0 ? 'empty' : unpostedBills.length > 0 ? 'err' : 'ok',
          summary: `${vbrkRes.rows.length} 张开票凭证`,
          columns: colsFromNames([
            { name: 'VBELN', label: '发票号', isKey: true },
            { name: 'FKART', label: '开票类型' },
            { name: 'FKDAT', label: '开票日期' },
            { name: 'NETWR', label: '金额' },
            { name: 'WAERK', label: '币别' },
            { name: 'RFBSK', label: '过账状态' },
            { name: 'BELNR', label: '会计凭证' },
          ]),
          rows: vbrkRes.rows,
          whereHint: billingIds.length > 0 ? `vbeln IN (${billingIds.map((d) => `'${d}'`).join(', ')})` : undefined,
        },
      ],
      ...(Object.keys(tcurx).length > 0 ? { currencyDecimals: tcurx } : {}),
      fetchedAt: new Date().toISOString(),
    };
  }

  if (docType === 'MATDOC') {
    const yearClause = cleanGjahr ? ` AND mjahr = '${cleanGjahr}'` : '';
    const [mkpfRes, msegRes, tcurx] = await Promise.all([
      runSqlRows(
        ctx,
        serverName,
        `SELECT mblnr, mjahr, blart, budat, bldat, xblnr, usnam, tcode2 FROM mkpf WHERE mblnr = '${escDoc}'${yearClause} ORDER BY mjahr DESCENDING`,
        10,
      ),
      runSqlRows(
        ctx,
        serverName,
        `SELECT zeile, bwart, matnr, werks, lgort, charg, menge, meins, dmbtr, waers, shkzg, ebeln, ebelp, aufnr, smbln FROM mseg WHERE mblnr = '${escDoc}'${yearClause} ORDER BY mjahr DESCENDING, zeile`,
        200,
      ).catch(() => ({ columns: [], rows: [] })),
      fetchTcurxMap(ctx, serverName),
    ]);

    const head = mkpfRes.rows[0];
    if (!head) {
      throw new Error(`系统 ${serverName} 中未找到物料凭证 ${docNumber}`);
    }
    const mjahr = String(head.MJAHR ?? cleanGjahr ?? '').trim();
    const awkey = mjahr ? `${docNumber}${mjahr}` : '';
    const bkpfRes = awkey
      ? await runSqlRows(
          ctx,
          serverName,
          `SELECT bukrs, belnr, gjahr, blart, budat, awkey, stblg FROM bkpf WHERE awkey = '${awkey}'`,
          20,
        ).catch(() => ({ columns: [], rows: [] }))
      : { columns: [], rows: [] };

    const reversedRows = msegRes.rows.filter((r) => String(r.SMBLN ?? '').trim() !== '');
    const blockers: SapDocPanoramaBlocker[] = [];
    if (reversedRows.length > 0) {
      blockers.push({ severity: 'warn', title: `包含 ${reversedRows.length} 条冲销关联移动行`, detail: 'MBLNR 中 SMBLN 非空', stageTable: 'MSEG' });
    }
    if (bkpfRes.rows.length === 0) {
      blockers.push({ severity: 'warn', title: '未关联到会计凭证 (BKPF)', detail: '可能是不影响总账的库内转储/非评估移动', stageTable: 'BKPF' });
    } else {
      blockers.push({ severity: 'ok', title: '物料移动与财务凭证已对应', detail: `BKPF 共命中 ${bkpfRes.rows.length} 张凭证` });
    }

    return {
      serverName,
      docType,
      docNumber,
      title: `物料凭证 ${docNumber}${mjahr ? ` / ${mjahr}` : ''}`,
      subtitle: `记账日期 ${head.BUDAT ?? '-'} · 制单 ${head.USNAM ?? '-'} (${head.TCODE2 ?? ''})`,
      overallStatus: blockers.some((b) => b.severity === 'warn') ? 'warn' : 'ok',
      metrics: [
        { label: '移动行数', value: String(msegRes.rows.length) },
        { label: '过账日期', value: String(head.BUDAT ?? '-') },
        { label: '关联会计凭证', value: `${bkpfRes.rows.length} 张`, tone: bkpfRes.rows.length > 0 ? 'ok' : 'neutral' },
      ],
      blockers,
      stages: [
        {
          id: 'md-head',
          title: '1. 物料凭证抬头',
          tableName: 'MKPF',
          status: 'ok',
          summary: `${head.MBLNR} (${head.MJAHR}) · 过账 ${head.BUDAT ?? '-'}`,
          columns: colsFromNames([
            { name: 'MBLNR', label: '物料凭证', isKey: true },
            { name: 'MJAHR', label: '年度', isKey: true },
            { name: 'BUDAT', label: '过账日期' },
            { name: 'BLART', label: '凭证类型' },
            { name: 'XBLNR', label: '参考单号' },
            { name: 'USNAM', label: '用户名' },
            { name: 'TCODE2', label: '事务代码' },
          ]),
          rows: mkpfRes.rows,
          whereHint: `mblnr = '${escDoc}'${yearClause}`,
        },
        {
          id: 'md-items',
          title: '2. 物料移动行项目',
          tableName: 'MSEG',
          status: msegRes.rows.length === 0 ? 'empty' : 'ok',
          summary: `${msegRes.rows.length} 条库存移动明细`,
          columns: colsFromNames([
            { name: 'ZEILE', label: '行号', isKey: true },
            { name: 'BWART', label: '移动类型' },
            { name: 'MATNR', label: '物料' },
            { name: 'WERKS', label: '工厂' },
            { name: 'LGORT', label: '库位' },
            { name: 'MENGE', label: '数量' },
            { name: 'MEINS', label: '单位' },
            { name: 'DMBTR', label: '本币金额' },
            { name: 'WAERS', label: '币别' },
            { name: 'SHKZG', label: '借/贷', fixedValues: SHKZG_LABELS },
            { name: 'EBELN', label: '采购订单' },
            { name: 'AUFNR', label: '生产订单' },
          ]),
          rows: msegRes.rows,
          whereHint: `mblnr = '${escDoc}'${yearClause}`,
        },
        {
          id: 'md-fi',
          title: '3. 对应会计凭证',
          tableName: 'BKPF',
          status: bkpfRes.rows.length === 0 ? 'empty' : 'ok',
          summary: `${bkpfRes.rows.length} 张关联财务凭证 (AWKEY = ${awkey || '-'})`,
          columns: colsFromNames([
            { name: 'BUKRS', label: '公司代码', isKey: true },
            { name: 'BELNR', label: '会计凭证号', isKey: true },
            { name: 'GJAHR', label: '年度', isKey: true },
            { name: 'BLART', label: '凭证类型' },
            { name: 'BUDAT', label: '过账日期' },
            { name: 'AWKEY', label: '参考对象键值' },
            { name: 'STBLG', label: '冲销凭证' },
          ]),
          rows: bkpfRes.rows,
          whereHint: awkey ? `awkey = '${awkey}'` : undefined,
        },
      ],
      ...(Object.keys(tcurx).length > 0 ? { currencyDecimals: tcurx } : {}),
      fetchedAt: new Date().toISOString(),
    };
  }

  // FI Accounting Document (BKPF + BSEG)
  const bukrsClause = cleanBukrs ? ` AND bukrs = '${cleanBukrs.replace(/'/g, "''")}'` : '';
  const gjahrClause = cleanGjahr ? ` AND gjahr = '${cleanGjahr}'` : '';
  const [bkpfRes, tcurx] = await Promise.all([
    runSqlRows(
      ctx,
      serverName,
      `SELECT bukrs, belnr, gjahr, blart, budat, bldat, waers, usnam, tcode, awtyp, awkey, stblg, xblnr FROM bkpf WHERE belnr = '${escDoc}'${bukrsClause}${gjahrClause} ORDER BY gjahr DESCENDING, bukrs`,
      10,
    ),
    fetchTcurxMap(ctx, serverName),
  ]);

  const head = bkpfRes.rows[0];
  if (!head) {
    throw new Error(`系统 ${serverName} 中未找到会计凭证 ${docNumber}`);
  }
  const hitBukrs = String(head.BUKRS ?? cleanBukrs ?? '').trim();
  const hitGjahr = String(head.GJAHR ?? cleanGjahr ?? '').trim();
  const bsegRes = await runSqlRows(
    ctx,
    serverName,
    `SELECT buzei, bschl, koart, shkzg, hkont, lifnr, kunnr, wrbtr, dmbtr, sgtxt, ebeln, ebelp, aufnr FROM bseg WHERE bukrs = '${hitBukrs}' AND belnr = '${escDoc}' AND gjahr = '${hitGjahr}' ORDER BY buzei`,
    200,
  ).catch(() => ({ columns: [], rows: [] }));

  const blockers: SapDocPanoramaBlocker[] = [];
  if (String(head.STBLG ?? '').trim()) {
    blockers.push({
      severity: 'warn',
      title: `该凭证已被冲销（冲销凭证 ${head.STBLG}）`,
      detail: `BKPF-STBLG = ${head.STBLG}`,
      stageTable: 'BKPF',
    });
  } else {
    blockers.push({ severity: 'ok', title: '财务凭证已正常过账', detail: `来源对象 ${head.AWTYP ?? '-'} · AWKEY = ${head.AWKEY ?? '-'}` });
  }

  return {
    serverName,
    docType,
    docNumber,
    title: `会计凭证 ${docNumber} (${hitBukrs}/${hitGjahr})`,
    subtitle: `类型 ${head.BLART ?? '-'} · 过账 ${head.BUDAT ?? '-'} · 事务码 ${head.TCODE ?? '-'}`,
    overallStatus: blockers.some((b) => b.severity === 'warn') ? 'warn' : 'ok',
    metrics: [
      { label: '公司/年度', value: `${hitBukrs} / ${hitGjahr}` },
      { label: '分录行数', value: String(bsegRes.rows.length) },
      { label: '币别', value: String(head.WAERS ?? '-') },
      { label: '冲销状态', value: head.STBLG ? `已冲销 (${head.STBLG})` : '正常', tone: head.STBLG ? 'warn' : 'ok' },
    ],
    blockers,
    stages: [
      {
        id: 'fi-head',
        title: '1. 会计凭证抬头',
        tableName: 'BKPF',
        status: head.STBLG ? 'warn' : 'ok',
        summary: `${head.BLART ?? ''} · 来源 ${head.AWTYP ?? '-'} (${head.AWKEY ?? '-'})`,
        columns: colsFromNames([
          { name: 'BUKRS', label: '公司代码', isKey: true },
          { name: 'BELNR', label: '会计凭证号', isKey: true },
          { name: 'GJAHR', label: '年度', isKey: true },
          { name: 'BLART', label: '凭证类型' },
          { name: 'BUDAT', label: '过账日期' },
          { name: 'WAERS', label: '币别' },
          { name: 'AWTYP', label: '参考事务' },
          { name: 'AWKEY', label: '参考键值' },
          { name: 'STBLG', label: '冲销凭证' },
        ]),
        rows: bkpfRes.rows,
        whereHint: `bukrs = '${hitBukrs}' AND belnr = '${escDoc}' AND gjahr = '${hitGjahr}'`,
      },
      {
        id: 'fi-lines',
        title: '2. 凭证借贷分录',
        tableName: 'BSEG',
        status: bsegRes.rows.length === 0 ? 'empty' : 'ok',
        summary: `${bsegRes.rows.length} 条分录行`,
        columns: colsFromNames([
          { name: 'BUZEI', label: '行号', isKey: true },
          { name: 'BSCHL', label: '记账码' },
          { name: 'SHKZG', label: '借/贷', fixedValues: SHKZG_LABELS },
          { name: 'HKONT', label: '总账科目' },
          { name: 'LIFNR', label: '供应商' },
          { name: 'KUNNR', label: '客户' },
          { name: 'WRBTR', label: '凭证金额' },
          { name: 'DMBTR', label: '本币金额' },
          { name: 'SGTXT', label: '摘要' },
          { name: 'EBELN', label: '采购订单' },
        ]),
        rows: bsegRes.rows,
        whereHint: `bukrs = '${hitBukrs}' AND belnr = '${escDoc}' AND gjahr = '${hitGjahr}'`,
      },
    ],
      ...(Object.keys(tcurx).length > 0 ? { currencyDecimals: tcurx } : {}),
    fetchedAt: new Date().toISOString(),
  };
}

const DEFAULT_VALUE_PROBE_TABLES = [
  'EKKO',
  'EKPO',
  'EKBE',
  'MKPF',
  'MSEG',
  'RSEG',
  'VBAK',
  'VBAP',
  'LIKP',
  'VBRK',
  'BKPF',
  'BSEG',
  'MARA',
  'LFA1',
  'KNA1',
  'AUFK',
];

const PROBE_PREFERRED_FIELDS = [
  'EBELN',
  'VBELN',
  'MBLNR',
  'BELNR',
  'MATNR',
  'LIFNR',
  'KUNNR',
  'AUFNR',
  'BANFN',
  'RSNUM',
  'AWKEY',
  'XBLNR',
  'VGBEL',
  'AUBEL',
  'BUKRS',
  'WERKS',
];

/**
 * Searches SAP DDIC transparent tables by Chinese/English table or field description text.
 */
export async function searchSapTablesByFieldText(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  query: { serverName: string; keyword: string; tablePrefix?: string; limit?: number },
): Promise<SapReverseTableSearchResult> {
  const serverName = query.serverName.trim();
  const keyword = String(query.keyword ?? '').trim();
  if (keyword.length < 2) {
    throw new Error('请输入至少 2 个字符的中文或英文关键字');
  }
  const escKw = keyword.replace(/'/g, "''").replace(/\*/g, '%');
  const likeKw = escKw.includes('%') ? escKw : `%${escKw}%`;
  const limit = Math.min(60, Math.max(5, Math.floor(query.limit ?? 35)));

  let tabFilter = '';
  const rawPrefix = String(query.tablePrefix ?? '')
    .trim()
    .toUpperCase()
    .replace(/\*/g, '%');
  if (rawPrefix) {
    if (!/^[A-Z0-9_/$%~-]+$/.test(rawPrefix)) {
      throw new Error('表名前缀仅支持字母、数字、下划线、斜杠或通配符 *');
    }
    const likePrefix = rawPrefix.includes('%') ? rawPrefix : `${rawPrefix}%`;
    tabFilter = ` AND l~tabname LIKE '${likePrefix}'`;
  }

  const [tabHitsRes, fieldHitsRes] = await Promise.all([
    runSqlRows(
      ctx,
      serverName,
      `SELECT l~tabname, t~ddtext AS tabdesc FROM dd02l AS l INNER JOIN dd02t AS t ON t~tabname = l~tabname AND t~ddlanguage = @sy-langu AND t~as4local = 'A' WHERE l~as4local = 'A' AND l~tabclass = 'TRANSP' AND t~ddtext LIKE '${likeKw}'${tabFilter}`,
      limit,
    ).catch(() => ({ columns: [], rows: [] })),
    runSqlRows(
      ctx,
      serverName,
      `SELECT a~tabname, a~fieldname, a~keyflag, a~rollname, b~ddtext AS fielddesc, t~ddtext AS tabdesc FROM dd04t AS b INNER JOIN dd03l AS a ON a~rollname = b~rollname AND a~as4local = 'A' INNER JOIN dd02l AS l ON l~tabname = a~tabname AND l~as4local = 'A' AND l~tabclass = 'TRANSP' LEFT JOIN dd02t AS t ON t~tabname = a~tabname AND t~ddlanguage = @sy-langu AND t~as4local = 'A' WHERE b~ddlanguage = @sy-langu AND b~as4local = 'A' AND b~ddtext LIKE '${likeKw}'${tabFilter} ORDER BY a~keyflag DESCENDING, a~tabname`,
      limit * 2,
    ).catch(() => ({ columns: [], rows: [] })),
  ]);

  const seen = new Set<string>();
  const items: SapReverseTableHit[] = [];

  for (const r of tabHitsRes.rows) {
    const tbl = String(r.TABNAME ?? '').trim().toUpperCase();
    if (!tbl || seen.has(`T:${tbl}`)) continue;
    seen.add(`T:${tbl}`);
    const desc = typeof r.TABDESC === 'string' && r.TABDESC.trim() ? r.TABDESC.trim() : undefined;
    items.push({
      tableName: tbl,
      ...(desc ? { tableDesc: desc } : {}),
      matchKind: 'table',
    });
  }

  for (const r of fieldHitsRes.rows) {
    const tbl = String(r.TABNAME ?? '').trim().toUpperCase();
    const fld = String(r.FIELDNAME ?? '').trim().toUpperCase();
    if (!tbl || !fld || fld === 'MANDT' || fld === 'CLIENT' || seen.has(`F:${tbl}:${fld}`)) continue;
    seen.add(`F:${tbl}:${fld}`);
    const tDesc = typeof r.TABDESC === 'string' && r.TABDESC.trim() ? r.TABDESC.trim() : undefined;
    const fDesc = typeof r.FIELDDESC === 'string' && r.FIELDDESC.trim() ? r.FIELDDESC.trim() : undefined;
    const roll = String(r.ROLLNAME ?? '').trim().toUpperCase() || undefined;
    items.push({
      tableName: tbl,
      ...(tDesc ? { tableDesc: tDesc } : {}),
      fieldName: fld,
      ...(fDesc ? { fieldDesc: fDesc } : {}),
      ...(roll ? { dataElement: roll } : {}),
      isKey: String(r.KEYFLAG ?? '').trim().toUpperCase() === 'X',
      matchKind: 'field',
    });
  }

  const rankHit = (h: SapReverseTableHit): number => {
    const noisy =
      h.tableName.startsWith('/') ||
      /^(CNV_|ISSR_|RSDHA_|HRFPM_|PPH_)/.test(h.tableName) ||
      /DUMMY$/.test(h.tableName);
    if (h.matchKind === 'table' && !noisy) return /^(Z|Y)/.test(h.tableName) ? 0 : 1;
    if (/^(Z|Y)/.test(h.tableName)) return h.isKey ? 2 : 3;
    if (!noisy) return h.isKey ? 4 : 5;
    return 6;
  };

  items.sort((a, b) => rankHit(a) - rankHit(b) || a.tableName.localeCompare(b.tableName));

  return {
    serverName,
    keyword,
    items: items.slice(0, limit),
  };
}

function selectProbeFieldsForTable(schema: SapTableSchema, rawValue: string): Array<{ field: SapTableFieldMeta; probeVal: string }> {
  const valLen = rawValue.length;
  const isPureNumeric = /^\d+$/.test(rawValue);
  const candidates = schema.fields.filter((f) => {
    if (!f.fieldName || f.fieldName === 'MANDT' || f.fieldName === 'CLIENT') return false;
    if (f.dataType === 'DATS' || f.dataType === 'TIMS' || f.dataType === 'CURR' || f.dataType === 'QUAN') {
      return false;
    }
    if (f.length && f.length < valLen) return false;
    if (!isPureNumeric && f.dataType === 'NUMC') return false;
    return f.isKey || PROBE_PREFERRED_FIELDS.includes(f.fieldName);
  });

  candidates.sort((a, b) => {
    const pa = PROBE_PREFERRED_FIELDS.indexOf(a.fieldName);
    const pb = PROBE_PREFERRED_FIELDS.indexOf(b.fieldName);
    const sa = (pa >= 0 ? 100 - pa : 0) + (a.isKey ? 20 : 0);
    const sb = (pb >= 0 ? 100 - pb : 0) + (b.isKey ? 20 : 0);
    return sb - sa || a.position - b.position;
  });

  return candidates.slice(0, 3).map((field) => ({
    field,
    probeVal: padSapAlphaValue(rawValue, {
      fieldName: field.fieldName,
      convExit: field.convExit,
      length: field.length,
      dataType: field.dataType,
    }),
  }));
}

/**
 * Probes a single business identifier across a bounded set of SAP transparent tables
 * to quickly discover which tables hold matching rows.
 */
export async function probeSapValueAcrossTables(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  query: { serverName: string; value: string; tables?: string[] },
): Promise<SapValueProbeResult> {
  const serverName = query.serverName.trim();
  const rawValue = String(query.value ?? '').trim().toUpperCase();
  if (!rawValue) {
    throw new Error('请输入要探测的单号或关键字');
  }
  if (/[';]/.test(rawValue)) {
    throw new Error('探测值中不能包含单引号或分号');
  }

  const requestedTables = (query.tables ?? [])
    .map((t) => String(t ?? '').trim().toUpperCase())
    .filter((t) => t && SAFE_TABLE_NAME_RE.test(t));
  const targetTables = Array.from(
    new Set(requestedTables.length > 0 ? requestedTables : DEFAULT_VALUE_PROBE_TABLES),
  ).slice(0, 18);

  const hits: SapValueProbeHit[] = [];
  let idx = 0;
  const concurrency = Math.min(4, targetTables.length || 1);

  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (idx < targetTables.length) {
        const tableName = targetTables[idx];
        idx += 1;
        try {
          const schema = await getSapTableSchema(ctx, { serverName, tableName });
          const pairs = selectProbeFieldsForTable(schema, rawValue);
          if (pairs.length === 0) continue;

          const whereClause = pairs
            .map((p) => `${p.field.fieldName.toLowerCase()} = '${p.probeVal.replace(/'/g, "''")}'`)
            .join(' OR ');
          const sql = `SELECT * FROM ${tableName} WHERE ${whereClause}`;
          const res = await runSqlRows(ctx, serverName, sql, 5);
          if (res.rows.length === 0) continue;

          const matchedFields = pairs
            .filter((p) =>
              res.rows.some(
                (r) => String(r[p.field.fieldName] ?? '').trim().toUpperCase() === p.probeVal,
              ),
            )
            .map((p) => p.field.fieldName);

          hits.push({
            tableName,
            ...(schema.description ? { tableDesc: schema.description } : {}),
            matchedFields: matchedFields.length > 0 ? matchedFields : pairs.map((p) => p.field.fieldName),
            rowCount: res.rows.length,
            truncated: res.rows.length >= 5,
            whereClause,
            sampleRow: res.rows[0],
          });
        } catch {
          // Ignore tables missing on this SAP release or lacking authorization
        }
      }
    }),
  );

  hits.sort((a, b) => targetTables.indexOf(a.tableName) - targetTables.indexOf(b.tableName));

  return {
    serverName,
    value: rawValue,
    scannedCount: targetTables.length,
    hits,
    fetchedAt: new Date().toISOString(),
  };
}

/**
 * 4-track read-only root-cause investigation for any SAP error message / code:
 * Track 1: T100 message class & text lookup
 * Track 2: ADT Where-Used + ABAP source throw-line & referenced-table extraction
 * Track 3: Live database verification (posting periods MARV/T001B, referenced Z* config tables, doc/master flags)
 * Track 4: ST22 Dump & SM37 failed job correlation
 */
export async function investigateSapError(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  query: {
    serverName: string;
    messageInput: string;
    docNumber?: string;
    companyCode?: string;
    plant?: string;
  },
): Promise<SapErrorDetectiveResult> {
  const serverName = query.serverName.trim();
  const messageInput = String(query.messageInput ?? '').trim();
  if (!messageInput) {
    throw new Error('请输入报错消息号或报错原文');
  }

  const parsed = parseSapErrorInput(messageInput);
  const docNumber = (query.docNumber?.trim() || parsed.inferredDoc || '').toUpperCase();
  const companyCode = (query.companyCode?.trim() || parsed.inferredCompany || '').toUpperCase();
  const plant = (query.plant?.trim() || '').toUpperCase();

  const stepsLog: SapErrorDetectiveStep[] = [];
  const t100Matches: SapErrorMessageMatch[] = [];
  const codeHits: SapErrorCodeHit[] = [];
  const evidences: SapErrorEvidenceItem[] = [];

  // ── Track 1: T100 Message Lookup ─────────────────────────────────────────
  const t1Start = Date.now();
  let resolvedArbgb = parsed.arbgb;
  let resolvedMsgnr = parsed.msgnr;
  try {
    if (parsed.arbgb && parsed.msgnr) {
      const escCls = parsed.arbgb.replace(/'/g, "''");
      const escNum = parsed.msgnr.replace(/'/g, "''");
      const res = await runSqlRows(
        ctx,
        serverName,
        `SELECT sprsl, arbgb, msgnr, text FROM t100 WHERE arbgb = '${escCls}' AND msgnr = '${escNum}'`,
        10,
      );
      const sorted = [...res.rows].sort((a, b) => {
        const la = String(a.SPRSL ?? '').trim().toUpperCase();
        const lb = String(b.SPRSL ?? '').trim().toUpperCase();
        const rank = (l: string) => (l === '1' || l === 'ZH' ? 0 : l === 'E' || l === 'EN' ? 1 : 2);
        return rank(la) - rank(lb);
      });
      for (const r of sorted.slice(0, 4)) {
        t100Matches.push({
          arbgb: String(r.ARBGB ?? parsed.arbgb).trim(),
          msgnr: String(r.MSGNR ?? parsed.msgnr).trim(),
          text: String(r.TEXT ?? '').trim(),
          language: String(r.SPRSL ?? '').trim(),
        });
      }
    } else if (parsed.keyword) {
      const escKw = parsed.keyword.slice(0, 40).replace(/'/g, "''").replace(/[%_]/g, '');
      if (escKw) {
        const res = await runSqlRows(
          ctx,
          serverName,
          `SELECT sprsl, arbgb, msgnr, text FROM t100 WHERE text LIKE '%${escKw}%'`,
          15,
        );
        const sorted = [...res.rows].sort((a, b) => {
          const za = /^(Z|Y)/i.test(String(a.ARBGB ?? '')) ? 0 : 1;
          const zb = /^(Z|Y)/i.test(String(b.ARBGB ?? '')) ? 0 : 1;
          return za - zb;
        });
        for (const r of sorted.slice(0, 6)) {
          t100Matches.push({
            arbgb: String(r.ARBGB ?? '').trim(),
            msgnr: String(r.MSGNR ?? '').trim(),
            text: String(r.TEXT ?? '').trim(),
            language: String(r.SPRSL ?? '').trim(),
          });
        }
        if (t100Matches.length > 0 && !resolvedArbgb) {
          resolvedArbgb = t100Matches[0].arbgb;
          resolvedMsgnr = t100Matches[0].msgnr;
        }
      }
    }
    stepsLog.push({
      step: 'T100 消息库',
      status: t100Matches.length > 0 ? 'ok' : 'empty',
      summary: t100Matches.length > 0 ? `命中 ${t100Matches.length} 条消息定义` : '未在 T100 命中',
      durationMs: Date.now() - t1Start,
    });
  } catch {
    stepsLog.push({
      step: 'T100 消息库',
      status: 'warn',
      summary: 'T100 查询跳过',
      durationMs: Date.now() - t1Start,
    });
  }

  if (t100Matches.length > 0) {
    evidences.push({
      id: 'ev-t100',
      kind: 't100',
      status: 'info',
      title: `T100 消息定义 (${t100Matches[0].arbgb} ${t100Matches[0].msgnr})`,
      detail: t100Matches[0].text,
      tableName: 'T100',
      whereHint: `arbgb = '${t100Matches[0].arbgb}' AND msgnr = '${t100Matches[0].msgnr}'`,
      columns: [
        { name: 'ARBGB', label: '消息类', isKey: true },
        { name: 'MSGNR', label: '消息号', isKey: true },
        { name: 'SPRSL', label: '语言' },
        { name: 'TEXT', label: '消息文本' },
      ],
      rows: t100Matches.map((m) => ({ ARBGB: m.arbgb, MSGNR: m.msgnr, SPRSL: m.language ?? '', TEXT: m.text })),
    });
  }

  // ── Track 2: ADT Where-Used + Source Throw-Line Extraction ───────────────
  const t2Start = Date.now();
  const referencedTables = new Set<string>();
  if (resolvedArbgb) {
    try {
      const impact = await getObjectImpact(ctx, {
        serverName,
        objectType: 'MSAG',
        objectName: resolvedArbgb,
      });
      // Prioritize Z*/Y* custom objects first
      const refs = [...(impact.references ?? [])].sort((a, b) => {
        const za = /^(Z|Y)/i.test(a.objectName) ? 0 : 1;
        const zb = /^(Z|Y)/i.test(b.objectName) ? 0 : 1;
        return za - zb;
      });

      for (const ref of refs.slice(0, 3)) {
        try {
          const srcRes = await readSapObjectSource(ctx, {
            serverName,
            objectType: ref.objectType || 'PROG',
            objectName: ref.objectName,
            ...(ref.objectUrl ? { objectUrl: ref.objectUrl } : {}),
          });
          const throwCtx = extractThrowContextFromAbapSource(
            srcRes.sourceText,
            resolvedArbgb,
            resolvedMsgnr,
          );
          if (throwCtx) {
            for (const t of throwCtx.referencedTables) referencedTables.add(t);
            codeHits.push({
              objectName: ref.objectName,
              objectType: ref.objectType || 'PROG',
              ...(ref.objectUrl ? { uri: ref.objectUrl } : {}),
              highlightLine: throwCtx.highlightLine,
              startLine: throwCtx.startLine,
              snippet: throwCtx.snippet,
              ...(throwCtx.conditionSummary ? { conditionSummary: throwCtx.conditionSummary } : {}),
              referencedTables: throwCtx.referencedTables,
            });
          }
        } catch {
          // Ignore single source read failures
        }
      }
      stepsLog.push({
        step: 'ABAP 源码定位',
        status: codeHits.length > 0 ? 'ok' : refs.length > 0 ? 'warn' : 'empty',
        summary:
          codeHits.length > 0
            ? `精准定位 ${codeHits.length} 处抛错源码`
            : refs.length > 0
              ? `找到 ${refs.length} 个引用对象`
              : '未命中自定义抛错源码',
        durationMs: Date.now() - t2Start,
      });
    } catch {
      stepsLog.push({
        step: 'ABAP 源码定位',
        status: 'empty',
        summary: '消息类引用查询未返回对象',
        durationMs: Date.now() - t2Start,
      });
    }
  } else {
    stepsLog.push({
      step: 'ABAP 源码定位',
      status: 'empty',
      summary: '缺少消息类，跳过代码引用定位',
      durationMs: Date.now() - t2Start,
    });
  }

  // ── Track 3: Live Database Verification (Periods + Referenced Tables + Doc) ──
  const t3Start = Date.now();
  const fullContextText = `${messageInput} ${t100Matches.map((m) => m.text).join(' ')}`;
  const isPeriodError =
    (resolvedArbgb === 'M7' && (resolvedMsgnr === '053' || resolvedMsgnr === '021')) ||
    (resolvedArbgb === 'F5' && (resolvedMsgnr === '201' || resolvedMsgnr === '286')) ||
    /期间|账期|period|记账期间|过账期间/i.test(fullContextText);

  let periodFinding: string | null = null;
  if (isPeriodError) {
    try {
      const bukrsFilter = companyCode ? ` WHERE bukrs = '${companyCode.replace(/'/g, "''")}'` : '';
      const [marvRes, t001bRes] = await Promise.all([
        runSqlRows(ctx, serverName, `SELECT bukrs, lfgja, lfmon, vmgja, vmmon FROM marv${bukrsFilter}`, 10).catch(() => ({ columns: [], rows: [] })),
        runSqlRows(ctx, serverName, `SELECT bukrs, mkoar, frpe1, frye1, tope1, toye1 FROM t001b${bukrsFilter}`, 15).catch(() => ({ columns: [], rows: [] })),
      ]);
      if (marvRes.rows.length > 0) {
        const m0 = marvRes.rows[0];
        const mmPeriod = `${m0.LFGJA}/${String(m0.LFMON ?? '').padStart(2, '0')}`;
        periodFinding = `公司 ${m0.BUKRS} 当前 MM 物料账期为 ${mmPeriod}（上一期 ${m0.VMGJA}/${String(m0.VMMON ?? '').padStart(2, '0')}）`;
        evidences.push({
          id: 'ev-marv',
          kind: 'period',
          status: 'err',
          title: `MM 物料账期 (MARV) · 当前 ${mmPeriod}`,
          detail: periodFinding,
          tableName: 'MARV',
          whereHint: companyCode ? `bukrs = '${companyCode}'` : undefined,
          columns: [
            { name: 'BUKRS', label: '公司代码', isKey: true },
            { name: 'LFGJA', label: '当前年度' },
            { name: 'LFMON', label: '当前期间' },
            { name: 'VMGJA', label: '上期年度' },
            { name: 'VMMON', label: '上期期间' },
          ],
          rows: marvRes.rows,
        });
      }
      if (t001bRes.rows.length > 0) {
        evidences.push({
          id: 'ev-t001b',
          kind: 'period',
          status: 'info',
          title: `FI 财务账期 (T001B) · ${t001bRes.rows.length} 条科目组配置`,
          detail: '核对 FI 过账期间范围（+ 表示全部科目类型）',
          tableName: 'T001B',
          whereHint: companyCode ? `bukrs = '${companyCode}'` : undefined,
          columns: [
            { name: 'BUKRS', label: '公司代码', isKey: true },
            { name: 'MKOAR', label: '科目类型', isKey: true },
            { name: 'FRYE1', label: '起始年' },
            { name: 'FRPE1', label: '起始期' },
            { name: 'TOYE1', label: '截止年' },
            { name: 'TOPE1', label: '截止期' },
          ],
          rows: t001bRes.rows.slice(0, 8),
        });
      }
    } catch {
      // Ignore period lookup failure
    }
  }

  // Inspect tables referenced right before the MESSAGE throw (up to 2 tables)
  const refTableList = Array.from(referencedTables)
    .filter((t) => SAFE_TABLE_NAME_RE.test(t) && t !== 'T100')
    .slice(0, 2);
  let missingConfigTable: string | undefined;

  for (const tbl of refTableList) {
    try {
      const schema = await getSapTableSchema(ctx, { serverName, tableName: tbl }).catch(() => null);
      const fieldSet = new Set((schema?.fields ?? []).map((f) => f.fieldName.toUpperCase()));
      const conds: string[] = [];
      if (plant && fieldSet.has('WERKS')) conds.push(`werks = '${plant.replace(/'/g, "''")}'`);
      if (companyCode && fieldSet.has('BUKRS')) conds.push(`bukrs = '${companyCode.replace(/'/g, "''")}'`);
      if (docNumber) {
        if (fieldSet.has('EBELN')) conds.push(`ebeln = '${padSapAlphaValue(docNumber, { fieldName: 'EBELN' })}'`);
        else if (fieldSet.has('MATNR')) conds.push(`matnr = '${padSapAlphaValue(docNumber, { fieldName: 'MATNR' })}'`);
        else if (fieldSet.has('LIFNR')) conds.push(`lifnr = '${padSapAlphaValue(docNumber, { fieldName: 'LIFNR' })}'`);
      }
      const wherePart = conds.length > 0 ? conds.join(' AND ') : '';
      const sql = `SELECT * FROM ${tbl}${wherePart ? ` WHERE ${wherePart}` : ''}`;
      const res = await runSqlRows(ctx, serverName, sql, 8);
      if (res.rows.length === 0 && !missingConfigTable) missingConfigTable = tbl;
      evidences.push({
        id: `ev-tab-${tbl}`,
        kind: 'table',
        status: res.rows.length === 0 ? 'err' : 'info',
        title: `关联表 ${tbl}${schema?.description ? ` (${schema.description})` : ''} · ${res.rows.length} 条`,
        detail:
          res.rows.length === 0
            ? `按条件 ${wherePart || '(全表)'} 未查到匹配记录，疑似缺失配置或主数据`
            : `源码抛错前读取了该表，已列出前 ${res.rows.length} 条实库记录`,
        tableName: tbl,
        whereHint: wherePart || undefined,
        columns: res.columns.slice(0, 8),
        rows: res.rows.slice(0, 8),
      });
    } catch {
      // Ignore unauthorized or view tables
    }
  }

  stepsLog.push({
    step: '实库核查',
    status: evidences.some((e) => e.kind === 'table' || e.kind === 'period') ? 'ok' : 'empty',
    summary: `已核验 ${evidences.filter((e) => e.kind === 'table' || e.kind === 'period').length} 项数据证据`,
    durationMs: Date.now() - t3Start,
  });

  // ── Track 4: ST22 Dump & SM37 Failed Job Correlation ─────────────────────
  const t4Start = Date.now();
  try {
    const [dumpsRes, jobsRes] = await Promise.all([
      listSapDumps(ctx, { serverName, limit: 8 }).catch(() => []),
      listSapJobs(ctx, { serverName, status: 'A', maxResults: 6 }).catch(() => []),
    ]);
    const hitPrograms = new Set(codeHits.map((c) => c.objectName.toUpperCase()));
    const relatedDumps = dumpsRes.filter((d) => {
      const prog = String(d.program ?? '').toUpperCase();
      return (prog && hitPrograms.has(prog)) || (resolvedArbgb && prog.includes(resolvedArbgb));
    });
    if (relatedDumps.length > 0) {
      evidences.push({
        id: 'ev-st22',
        kind: 'dump',
        status: 'err',
        title: `关联 ST22 Dump (${relatedDumps.length} 条)`,
        detail: `${relatedDumps[0].exceptionType || 'Runtime Error'} · 程序 ${relatedDumps[0].program || '-'}`,
        columns: [
          { name: 'DATE', label: '日期' },
          { name: 'TIME', label: '时间' },
          { name: 'ERROR', label: '运行时错误' },
          { name: 'PROGRAM', label: '程序' },
          { name: 'USER', label: '用户' },
        ],
        rows: relatedDumps.slice(0, 5).map((d) => ({
          DATE: d.date ?? '',
          TIME: d.time ?? '',
          ERROR: d.exceptionType ?? '',
          PROGRAM: d.program ?? '',
          USER: d.user ?? '',
        })),
      });
    }
    if (jobsRes.length > 0) {
      const relatedJobs = jobsRes.filter((j) => {
        const hay = `${j.name} ${j.steps.map((s) => s.program ?? '').join(' ')}`.toUpperCase();
        return (
          (resolvedArbgb && hay.includes(resolvedArbgb)) ||
          (isPeriodError && /MMPV|PERIOD|CLOSE|FI|MM/i.test(hay))
        );
      });
      if (relatedJobs.length > 0) {
        evidences.push({
          id: 'ev-sm37',
          kind: 'job',
          status: 'warn',
          title: `异常取消的后台作业 SM37 (${relatedJobs.length} 条)`,
          detail: `作业 ${relatedJobs[0].name} 状态为已取消 (A)`,
          columns: [
            { name: 'JOBNAME', label: '作业名' },
            { name: 'STATUS', label: '状态' },
            { name: 'USER', label: '执行用户' },
            { name: 'START', label: '开始时间' },
          ],
          rows: relatedJobs.slice(0, 5).map((j) => ({
            JOBNAME: j.name,
            STATUS: j.statusText || j.status,
            USER: j.user ?? '',
            START: j.started ?? '',
          })),
        });
      }
    }
    stepsLog.push({
      step: 'Dump / 作业',
      status: evidences.some((e) => e.kind === 'dump' || e.kind === 'job') ? 'warn' : 'ok',
      summary: evidences.some((e) => e.kind === 'dump' || e.kind === 'job')
        ? '发现关联异常作业或 Dump'
        : '无关联 ST22 崩溃',
      durationMs: Date.now() - t4Start,
    });
  } catch {
    stepsLog.push({
      step: 'Dump / 作业',
      status: 'empty',
      summary: '运行日志检查跳过',
      durationMs: Date.now() - t4Start,
    });
  }

  // ── Synthesize Final Verdict ─────────────────────────────────────────────
  const primaryCode = codeHits[0];
  const primaryT100 = t100Matches[0];
  let verdict: SapErrorDetectiveVerdict;

  if (periodFinding) {
    verdict = {
      severity: 'err',
      confidence: 'high',
      headline: `过账期间拦截：${periodFinding}`,
      rootCause: primaryT100
        ? `命中消息 ${primaryT100.arbgb} ${primaryT100.msgnr}（${primaryT100.text}）。经核查 MARV/T001B，当前过账日期落在已关闭或未推进的期间内。`
        : `经实库核查 MARV/T001B，当前公司代码账期未覆盖过账日期。`,
      suggestedFix: '请在 MM 端执行 MMPV 推进物料账期，或在 FI 端执行 OB52 确认对应科目类型期间范围。',
      actionTable: 'MARV',
      actionWhere: companyCode ? `bukrs = '${companyCode}'` : undefined,
    };
  } else if (primaryCode && missingConfigTable) {
    verdict = {
      severity: 'err',
      confidence: 'high',
      headline: `代码校验拦截：${primaryCode.objectName} 第 ${primaryCode.highlightLine} 行读取 ${missingConfigTable} 未命中`,
      rootCause: `抛错位于 ${primaryCode.objectName}（第 ${primaryCode.highlightLine} 行，条件 ${primaryCode.conditionSummary || '校验失败'}）。实库核查表 ${missingConfigTable} 无匹配记录。`,
      suggestedFix: `检查并在 SM30 / 主数据视图补录 ${missingConfigTable} 对应记录，然后重新提交单据。`,
      actionTable: missingConfigTable,
      ...(docNumber ? { actionDocType: 'PO' as SapDocPanoramaType, actionDocNumber: docNumber } : {}),
    };
  } else if (primaryCode) {
    verdict = {
      severity: 'warn',
      confidence: 'high',
      headline: `已定位抛错源码：${primaryCode.objectName} 第 ${primaryCode.highlightLine} 行`,
      rootCause: `消息 ${resolvedArbgb ?? ''} ${resolvedMsgnr ?? ''} 由 ${primaryCode.objectName} 触发${primaryCode.conditionSummary ? `（前置判断：${primaryCode.conditionSummary}）` : ''}。`,
      suggestedFix:
        primaryCode.referencedTables && primaryCode.referencedTables.length > 0
          ? `核对前置查询表 ${primaryCode.referencedTables.join(' / ')} 的条件值，或点击下方复制 AI 深度分析指令进一步排查。`
          : '查看左侧高亮源码上下文核对业务校验条件，或复制 AI 深度分析指令定位根因。',
      ...(primaryCode.referencedTables?.[0] ? { actionTable: primaryCode.referencedTables[0] } : {}),
      ...(docNumber ? { actionDocType: 'PO' as SapDocPanoramaType, actionDocNumber: docNumber } : {}),
    };
  } else if (primaryT100) {
    verdict = {
      severity: 'warn',
      confidence: 'medium',
      headline: `命中消息 ${primaryT100.arbgb} ${primaryT100.msgnr}：${primaryT100.text}`,
      rootCause: `已在 T100 查到完整消息文本，未命中 Z*/Y* 自定义抛错程序（可能为 SAP 标准校验触发）。`,
      suggestedFix: '结合单号进入「单据全景」核对状态冻结/主数据缺口，或复制 AI 深度排查指令分析标准报错原因。',
      actionTable: 'T100',
      actionWhere: `arbgb = '${primaryT100.arbgb}' AND msgnr = '${primaryT100.msgnr}'`,
      ...(docNumber ? { actionDocType: 'PO' as SapDocPanoramaType, actionDocNumber: docNumber } : {}),
    };
  } else {
    verdict = {
      severity: 'warn',
      confidence: 'low',
      headline: `暂未自动定位「${messageInput}」的直接抛错点`,
      rootCause: '未在 T100 匹配到精确消息定义，建议补充完整消息类+消息号（如 ZMM 012 或 M7 053）以及单号/公司代码重试。',
      suggestedFix: '可尝试在「数据查询 -> 反向搜表」探测单号落表，或复制 AI 深度分析指令结合完整报错排查。',
    };
  }

  return {
    serverName,
    input: {
      messageInput,
      ...(docNumber ? { docNumber } : {}),
      ...(companyCode ? { companyCode } : {}),
      ...(plant ? { plant } : {}),
    },
    parsedMessage: {
      ...(resolvedArbgb ? { arbgb: resolvedArbgb } : {}),
      ...(resolvedMsgnr ? { msgnr: resolvedMsgnr } : {}),
      ...(parsed.keyword ? { keyword: parsed.keyword } : {}),
    },
    verdict,
    t100Matches,
    codeHits,
    evidences,
    stepsLog,
    fetchedAt: new Date().toISOString(),
  };
}

/**
 * Fetches live SAP picklist metadata for the 异常诊断 workbench in parallel:
 * T001 company codes, T001W plants, recent ST22 dumps, recent cancelled SM37 jobs,
 * and custom Z* T100 messages so users can select rather than type.
 */
export async function getSapDiagContextOptions(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  query: { serverName: string },
): Promise<SapDiagContextOptions> {
  const serverName = query.serverName.trim();
  const [t001Res, t001wRes, dumpsRes, jobsRes, zMsgZhRes] = await Promise.all([
    runSqlRows(ctx, serverName, 'SELECT bukrs, butxt FROM t001', 80).catch(() => ({ columns: [], rows: [] })),
    runSqlRows(ctx, serverName, 'SELECT werks, name1 FROM t001w', 120).catch(() => ({ columns: [], rows: [] })),
    listSapDumps(ctx, { serverName, limit: 8 }).catch(() => []),
    listSapJobs(ctx, { serverName, status: 'A', maxResults: 8 }).catch(() => []),
    runSqlRows(
      ctx,
      serverName,
      "SELECT arbgb, msgnr, text FROM t100 WHERE sprsl = '1' AND arbgb LIKE 'Z%'",
      40,
    ).catch(() => ({ columns: [], rows: [] })),
  ]);

  let zMsgRows = zMsgZhRes.rows;
  if (zMsgRows.length === 0) {
    const zMsgEn = await runSqlRows(
      ctx,
      serverName,
      "SELECT arbgb, msgnr, text FROM t100 WHERE sprsl = 'E' AND arbgb LIKE 'Z%'",
      40,
    ).catch(() => ({ columns: [], rows: [] }));
    zMsgRows = zMsgEn.rows;
  }

  const companies = t001Res.rows
    .map((r) => ({
      code: String(r.BUKRS ?? '').trim(),
      name: String(r.BUTXT ?? '').trim(),
    }))
    .filter((c) => c.code);

  const plants = t001wRes.rows
    .map((r) => ({
      code: String(r.WERKS ?? '').trim(),
      name: String(r.NAME1 ?? '').trim(),
    }))
    .filter((p) => p.code);

  const recentDumps = dumpsRes.slice(0, 8).map((d) => ({
    id: d.dumpId,
    error: d.exceptionType || d.summary || 'Runtime Error',
    ...(d.program ? { program: d.program } : {}),
    ...(d.user ? { user: d.user } : {}),
    ...(d.date ? { date: d.date } : {}),
    ...(d.time ? { time: d.time } : {}),
  }));

  const recentFailedJobs = jobsRes.slice(0, 8).map((j) => ({
    name: j.name,
    count: j.count,
    ...(j.steps?.[0]?.program ? { program: j.steps[0].program } : {}),
    ...(j.user ? { user: j.user } : {}),
    ...(j.started ? { started: j.started } : {}),
  }));

  const seenMsg = new Set<string>();
  const customMessages: Array<{ arbgb: string; msgnr: string; text: string }> = [];
  for (const r of zMsgRows) {
    const arbgb = String(r.ARBGB ?? '').trim().toUpperCase();
    const msgnr = String(r.MSGNR ?? '').trim();
    const text = String(r.TEXT ?? '').trim();
    if (!arbgb || !msgnr) continue;
    const key = `${arbgb}:${msgnr}`;
    if (seenMsg.has(key)) continue;
    seenMsg.add(key);
    customMessages.push({ arbgb, msgnr, text });
  }

  return {
    serverName,
    companies,
    plants,
    recentDumps,
    recentFailedJobs,
    customMessages,
    fetchedAt: new Date().toISOString(),
  };
}

function cleanSapTextValue(raw: unknown): string {
  return String(raw ?? '')
    .replace(/^[\s\u3000]+|[\s\u3000]+$/g, '')
    .trim();
}

function isSapDictionaryRefMarker(raw: string): boolean {
  const trimmed = raw.trim();
  return /^D\s*\.?$/.test(trimmed) || /^D\s{4,}/.test(raw);
}

function parseProgramTextPoolPayload(rawText: string): {
  language?: string;
  selections: Record<string, string>;
  symbols: Record<string, string>;
  headings: Record<string, string>;
  dictRefKeys: string[];
} {
  const selections: Record<string, string> = {};
  const symbols: Record<string, string> = {};
  const headings: Record<string, string> = {};
  const dictRefKeys: string[] = [];
  let language: string | undefined;

  const parsed = parseJsonFlexible(rawText);
  if (!parsed || typeof parsed !== 'object') {
    return { selections, symbols, headings, dictRefKeys };
  }
  const rec = parsed as Record<string, unknown>;
  if (typeof rec.language === 'string' && rec.language.trim()) {
    language = rec.language.trim();
  }

  // Format A (vsp hyperfocused i18n texts_get): { count, language, entries: [{ id: 'I'|'S'|'H'|'R', key, text }] }
  if (Array.isArray(rec.entries)) {
    for (const item of rec.entries) {
      if (!item || typeof item !== 'object') continue;
      const e = item as Record<string, unknown>;
      const id = String(e.id ?? '').trim().toUpperCase();
      const key = String(e.key ?? '').trim().toUpperCase();
      const rawVal = String(e.text ?? '');
      const val = cleanSapTextValue(rawVal);
      if (!key) continue;
      if (id === 'S') {
        if (!val || isSapDictionaryRefMarker(rawVal)) {
          dictRefKeys.push(key);
        } else {
          selections[key] = val;
        }
      } else if (id === 'I') {
        if (val) symbols[key] = val;
      } else if (id === 'H' || id === 'R' || id === 'T') {
        if (val) headings[key] = val;
      }
    }
  }

  // Format B (structured map): { selections: {}, symbols: {}, headings: {} }
  const mergeMap = (src: unknown, dest: Record<string, string>, checkDictRef = false) => {
    if (!src || typeof src !== 'object' || Array.isArray(src)) return;
    for (const [k, v] of Object.entries(src as Record<string, unknown>)) {
      const up = k.trim().toUpperCase();
      const rawVal = String(v ?? '');
      const val = cleanSapTextValue(rawVal);
      if (!up) continue;
      if (checkDictRef && (!val || isSapDictionaryRefMarker(rawVal))) {
        dictRefKeys.push(up);
      } else if (val && !dest[up]) {
        dest[up] = val;
      }
    }
  };
  mergeMap(rec.selections, selections, true);
  mergeMap(rec.symbols, symbols, false);
  mergeMap(rec.headings, headings, false);

  return { language, selections, symbols, headings, dictRefKeys };
}

/**
 * Reads an ABAP program's real SAP Text Pool (SE38 Selection Texts + Text Symbols) via MCP `i18n/texts_get`
 * (with automatic master-program resolution via D010INC / include suffix stripping for *_SEL includes),
 * plus optional DDIC field label lookup (DD03L + DD04T) for dictionary-referenced parameters.
 */
export async function getSapProgramTexts(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  query: {
    serverName: string;
    programName: string;
    masterProgram?: string;
    fieldRefs?: string[];
  },
): Promise<SapProgramTextPool> {
  const serverName = query.serverName.trim();
  const reqProg = query.programName.trim().toUpperCase();
  const explicitMaster = query.masterProgram?.trim().toUpperCase();
  const sortedRefs = [...new Set((query.fieldRefs ?? []).map((r) => String(r ?? '').trim().toUpperCase()).filter(Boolean))].sort();
  return withSapMetadataCache(
    ctx,
    `progtexts:${serverName}:${reqProg}:${explicitMaster ?? ''}:${sortedRefs.join(',')}`,
    async () => {
      const tryFetchTextPool = async (prog: string) => {
    const clean = prog.trim().toUpperCase();
    if (!clean) return null;
    if (hasMcpTool(ctx, `mcp__${serverName}__SAP`)) {
      const r = await invokeReadToolResult(ctx, serverName, 'SAP', {
        action: 'i18n',
        params: { op: 'texts_get', program_name: clean },
      }).catch(() => null);
      if (r?.output && !detectToolOutputError(undefined, r.output)) {
        const parsed = parseProgramTextPoolPayload(r.output);
        if (
          Object.keys(parsed.selections).length > 0 ||
          Object.keys(parsed.symbols).length > 0 ||
          Object.keys(parsed.headings).length > 0
        ) {
          return { prog: clean, ...parsed };
        }
      }
    }
    if (hasMcpTool(ctx, `mcp__${serverName}__GetTextElements`)) {
      const r = await invokeReadToolResult(ctx, serverName, 'GetTextElements', {
        program_name: clean,
      }).catch(() => null);
      if (r?.output && !detectToolOutputError(undefined, r.output)) {
        const parsed = parseProgramTextPoolPayload(r.output);
        if (
          Object.keys(parsed.selections).length > 0 ||
          Object.keys(parsed.symbols).length > 0 ||
          Object.keys(parsed.headings).length > 0
        ) {
          return { prog: clean, ...parsed };
        }
      }
    }
    return null;
  };

  // Build ordered candidate programs (master program first when viewing *_SEL include!)
  const candidates: string[] = [];
  const pushCand = (name?: string) => {
    const c = name?.trim().toUpperCase();
    if (c && !candidates.includes(c)) candidates.push(c);
  };
  pushCand(explicitMaster);
  pushCand(reqProg);

  const stripped = reqProg.replace(/(?:_SEL|_S0\d|_SCR|_TOP|_F0\d|_FRM|_O0\d|_I0\d)$/i, '');
  if (stripped && stripped !== reqProg) pushCand(stripped);

  let hit = null;
  for (const cand of candidates) {
    hit = await tryFetchTextPool(cand);
    if (hit) break;
  }

  // If still empty and looks like an include, query SAP D010INC include -> master program index
  if (!hit && reqProg) {
    try {
      const safeInc = reqProg.replace(/'/g, "''");
      const incRows = await runSqlRows(
        ctx,
        serverName,
        `SELECT master FROM d010inc WHERE include = '${safeInc}'`,
        5,
      );
      for (const r of incRows.rows) {
        const master = String(r.MASTER ?? '').trim().toUpperCase();
        if (master && !candidates.includes(master)) {
          hit = await tryFetchTextPool(master);
          if (hit) break;
        }
      }
    } catch {
      // ignore D010INC authorization errors
    }
  }

  // Optional DDIC fallback labels for referenced TABLE-FIELD pairs (e.g. MARA-MATNR, ZSDTI005_LOG-ZBTYPE)
  // and standalone Data Elements / Roll names (e.g. WERKS_D, VBELN_VA, MATNR)
  const ddicLabels: Record<string, string> = {};
  const normalizedRefs = [...new Set((query.fieldRefs ?? []).map((r) => r.trim().toUpperCase()))].filter(Boolean).slice(0, 45);
  const tableFieldRefs = normalizedRefs.filter((r) => /^[A-Z0-9_\/]+-[A-Z0-9_\/]+$/.test(r));
  const standaloneRollRefs = new Set<string>(
    normalizedRefs.filter((r) => !r.includes('-') && SAFE_TABLE_NAME_RE.test(r)),
  );

  if (tableFieldRefs.length > 0) {
    const byTable = new Map<string, Set<string>>();
    for (const ref of tableFieldRefs) {
      const [tbl, fld] = ref.split('-');
      if (!SAFE_TABLE_NAME_RE.test(tbl) || !SAFE_TABLE_NAME_RE.test(fld)) continue;
      if (!byTable.has(tbl)) byTable.set(tbl, new Set());
      byTable.get(tbl)!.add(fld);
    }
    const tableQueries = [...byTable.entries()].slice(0, 8);
    await Promise.all(
      tableQueries.map(async ([tbl, fldSet]) => {
        const fldIn = [...fldSet].map((f) => `'${f.replace(/'/g, "''")}'`).join(', ');
        const [dd04Res, dd03tRes] = await Promise.all([
          runSqlRows(
            ctx,
            serverName,
            `SELECT a~fieldname, b~ddlanguage, b~scrtext_m, b~scrtext_l, b~ddtext FROM dd03l AS a INNER JOIN dd04t AS b ON a~rollname = b~rollname WHERE a~tabname = '${tbl}' AND a~as4local = 'A' AND a~fieldname IN (${fldIn}) AND b~ddlanguage IN ('1', 'E') AND b~as4local = 'A'`,
            60,
          ).catch(() => ({ columns: [], rows: [] })),
          runSqlRows(
            ctx,
            serverName,
            `SELECT fieldname, ddlanguage, ddtext FROM dd03t WHERE tabname = '${tbl}' AND as4local = 'A' AND fieldname IN (${fldIn}) AND ddlanguage IN ('1', 'E')`,
            40,
          ).catch(() => ({ columns: [], rows: [] })),
        ]);
        for (const r of dd04Res.rows) {
          const fn = String(r.FIELDNAME ?? '').trim().toUpperCase();
          const lang = String(r.DDLANGUAGE ?? '').trim().toUpperCase();
          const txt = cleanSapTextValue(r.SCRTEXT_M || r.SCRTEXT_L || r.DDTEXT || '');
          const key = `${tbl}-${fn}`;
          if (fn && txt && (!ddicLabels[key] || lang === '1' || lang === 'ZH' || /[\u4e00-\u9fff]/.test(txt))) {
            ddicLabels[key] = txt;
          }
        }
        // Fallback to DD03T for built-in type Z* table fields without a data element
        for (const r of dd03tRes.rows) {
          const fn = String(r.FIELDNAME ?? '').trim().toUpperCase();
          const lang = String(r.DDLANGUAGE ?? '').trim().toUpperCase();
          const txt = cleanSapTextValue(r.DDTEXT || '');
          const key = `${tbl}-${fn}`;
          if (fn && txt && (!ddicLabels[key] || ((lang === '1' || lang === 'ZH' || /[\u4e00-\u9fff]/.test(txt)) && !/[\u4e00-\u9fff]/.test(ddicLabels[key])))) {
            ddicLabels[key] = txt;
          }
        }
      }),
    );

    // If a TABLE-FIELD ref didn't resolve (e.g. local struct WA_OUT-VBELN), try its field name as a DD04T rollname
    for (const ref of tableFieldRefs) {
      if (!ddicLabels[ref]) {
        const fld = ref.split('-')[1];
        if (fld && SAFE_TABLE_NAME_RE.test(fld)) standaloneRollRefs.add(fld);
      }
    }
  }

  if (standaloneRollRefs.size > 0) {
    const rollList = [...standaloneRollRefs].slice(0, 30);
    const rollIn = rollList.map((r) => `'${r.replace(/'/g, "''")}'`).join(', ');
    const rollRes = await runSqlRows(
      ctx,
      serverName,
      `SELECT rollname, ddlanguage, scrtext_m, scrtext_l, ddtext FROM dd04t WHERE rollname IN (${rollIn}) AND ddlanguage IN ('1', 'E') AND as4local = 'A'`,
      80,
    ).catch(() => ({ columns: [], rows: [] }));
    for (const r of rollRes.rows) {
      const rn = String(r.ROLLNAME ?? '').trim().toUpperCase();
      const lang = String(r.DDLANGUAGE ?? '').trim().toUpperCase();
      const txt = cleanSapTextValue(r.SCRTEXT_M || r.SCRTEXT_L || r.DDTEXT || '');
      if (rn && txt && (!ddicLabels[rn] || lang === '1' || lang === 'ZH' || /[\u4e00-\u9fff]/.test(txt))) {
        ddicLabels[rn] = txt;
      }
    }
    // Backfill unresolved TABLE-FIELD keys from resolved rollname fallback
    for (const ref of tableFieldRefs) {
      if (!ddicLabels[ref]) {
        const fld = ref.split('-')[1];
        if (fld && ddicLabels[fld]) ddicLabels[ref] = ddicLabels[fld];
      }
    }
  }

  return {
    serverName,
    programName: reqProg,
    ...(hit && hit.prog !== reqProg ? { resolvedFrom: hit.prog } : {}),
    ...(hit?.language ? { language: hit.language } : {}),
    selections: hit?.selections ?? {},
    symbols: hit?.symbols ?? {},
    headings: hit?.headings ?? {},
    ...(Object.keys(ddicLabels).length > 0 ? { ddicLabels } : {}),
    fetchedAt: new Date().toISOString(),
  };
    },
    {
      shouldCache: (res) =>
        Object.keys(res.selections).length > 0 ||
        Object.keys(res.symbols).length > 0 ||
        Object.keys(res.headings).length > 0 ||
        Object.keys(res.ddicLabels ?? {}).length > 0,
    },
  );
}

/**
 * Loads live SAP master-data picklists for the business-friendly 造数沙盒 form:
 * T001 companies, T001W plants, T024E purch orgs, T024 purch groups, T001L storage locs,
 * LFA1 sample vendors, MARA+MAKT sample materials, and recent EKKO POs for 1-click cloning.
 */
export async function getSapSandboxOptions(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  query: { serverName: string },
): Promise<SapSandboxMasterOptions> {
  const serverName = query.serverName.trim();
  const empty = { columns: [], rows: [] as Array<Record<string, unknown>> };

  const [t001, t001w, t024e, t024, t001l, lfa1, mara, ekko] = await Promise.all([
    runSqlRows(ctx, serverName, 'SELECT bukrs, butxt FROM t001', 60).catch(() => empty),
    runSqlRows(ctx, serverName, 'SELECT werks, name1 FROM t001w', 80).catch(() => empty),
    runSqlRows(ctx, serverName, 'SELECT ekorg, ekotx FROM t024e', 60).catch(() => empty),
    runSqlRows(ctx, serverName, 'SELECT ekgrp, eknam FROM t024', 80).catch(() => empty),
    runSqlRows(ctx, serverName, 'SELECT werks, lgort, lgobe FROM t001l', 120).catch(() => empty),
    runSqlRows(ctx, serverName, "SELECT lifnr, name1 FROM lfa1 WHERE loevm = ''", 40).catch(() => empty),
    runSqlRows(
      ctx,
      serverName,
      "SELECT a~matnr, a~meins, a~matkl, a~mtart, b~maktx FROM mara AS a LEFT OUTER JOIN makt AS b ON a~matnr = b~matnr AND b~spras = '1' WHERE a~lvorm = ''",
      40,
    ).catch(() => empty),
    runSqlRows(
      ctx,
      serverName,
      "SELECT ebeln, bukrs, lifnr, bsart FROM ekko WHERE loekz = '' ORDER BY aedat DESCENDING",
      15,
    ).catch(() => empty),
  ]);

  const stripLeadingZeros = (v: unknown) => {
    const s = String(v ?? '').trim();
    return /^\d+$/.test(s) ? s.replace(/^0+(?=\d)/, '') : s;
  };

  return {
    serverName,
    companies: t001.rows
      .map((r) => ({ code: String(r.BUKRS ?? '').trim(), name: String(r.BUTXT ?? '').trim() }))
      .filter((x) => x.code),
    plants: t001w.rows
      .map((r) => ({ code: String(r.WERKS ?? '').trim(), name: String(r.NAME1 ?? '').trim() }))
      .filter((x) => x.code),
    purchOrgs: t024e.rows
      .map((r) => ({ code: String(r.EKORG ?? '').trim(), name: String(r.EKOTX ?? '').trim() }))
      .filter((x) => x.code),
    purchGroups: t024.rows
      .map((r) => ({ code: String(r.EKGRP ?? '').trim(), name: String(r.EKNAM ?? '').trim() }))
      .filter((x) => x.code),
    storageLocs: t001l.rows
      .map((r) => ({
        plant: String(r.WERKS ?? '').trim(),
        code: String(r.LGORT ?? '').trim(),
        name: String(r.LGOBE ?? '').trim(),
      }))
      .filter((x) => x.plant && x.code),
    vendors: lfa1.rows
      .map((r) => ({ code: stripLeadingZeros(r.LIFNR), name: String(r.NAME1 ?? '').trim() }))
      .filter((x) => x.code),
    materials: mara.rows
      .map((r) => ({
        code: stripLeadingZeros(r.MATNR),
        name: String(r.MAKTX ?? '').trim(),
        unit: String(r.MEINS ?? '').trim(),
        matGroup: String(r.MATKL ?? '').trim(),
        matType: String(r.MTART ?? '').trim(),
      }))
      .filter((x) => x.code),
    recentPos: ekko.rows
      .map((r) => ({
        docNumber: String(r.EBELN ?? '').trim(),
        compCode: String(r.BUKRS ?? '').trim(),
        vendor: stripLeadingZeros(r.LIFNR),
        docType: String(r.BSART ?? '').trim(),
      }))
      .filter((x) => x.docNumber),
    fetchedAt: new Date().toISOString(),
  };
}

/**
 * Clones an existing valid SAP PO / Material / PR directly into clean form header + items
 * so business users can create test data by tweaking 1~2 fields instead of filling 15 codes from scratch.
 */
export async function cloneSapDocForSandbox(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  query: { serverName: string; kind: 'PO' | 'MAT' | 'PR'; docNumber: string },
): Promise<SapSandboxCloneResult> {
  const serverName = query.serverName.trim();
  const kind = query.kind;
  const rawDoc = query.docNumber.trim().toUpperCase();
  if (!rawDoc) throw new Error('请输入要参照的源单号或物料号');

  const stripZeros = (v: unknown) => {
    const s = String(v ?? '').trim();
    return /^\d+$/.test(s) ? s.replace(/^0+(?=\d)/, '') : s;
  };

  if (kind === 'PO') {
    const padded = padSapAlphaValue(rawDoc, { fieldName: 'EBELN' }).replace(/'/g, "''");
    const [headRes, itemRes] = await Promise.all([
      runSqlRows(
        ctx,
        serverName,
        `SELECT ebeln, bukrs, bsart, lifnr, ekorg, ekgrp, waers FROM ekko WHERE ebeln = '${padded}'`,
        1,
      ),
      runSqlRows(
        ctx,
        serverName,
        `SELECT ebelp, matnr, werks, lgort, menge, meins, netpr FROM ekpo WHERE ebeln = '${padded}' AND loekz = ''`,
        20,
      ),
    ]);
    const h = headRes.rows[0];
    if (!h) throw new Error(`未在系统 ${serverName} 找到采购订单 ${rawDoc}`);
    return {
      serverName,
      kind,
      docNumber: rawDoc,
      header: {
        compCode: String(h.BUKRS ?? '').trim(),
        docType: String(h.BSART ?? '').trim() || 'NB',
        vendor: stripZeros(h.LIFNR),
        purchOrg: String(h.EKORG ?? '').trim(),
        purGroup: String(h.EKGRP ?? '').trim(),
        currency: String(h.WAERS ?? '').trim() || 'CNY',
        refPo: String(h.EBELN ?? rawDoc).trim(),
      },
      items: itemRes.rows.map((r) => ({
        itemNo: String(r.EBELP ?? '').trim(),
        material: stripZeros(r.MATNR),
        plant: String(r.WERKS ?? '').trim(),
        stgeLoc: String(r.LGORT ?? '').trim(),
        quantity: String(r.MENGE ?? '1').trim(),
        unit: String(r.MEINS ?? '').trim(),
        netPrice: String(r.NETPR ?? '').trim(),
      })),
      fetchedAt: new Date().toISOString(),
    };
  }

  if (kind === 'PR') {
    const padded = padSapAlphaValue(rawDoc, { fieldName: 'BANFN' }).replace(/'/g, "''");
    const res = await runSqlRows(
      ctx,
      serverName,
      `SELECT banfn, bnfpo, bsart, matnr, werks, ekgrp, menge, meins, lfdat, preis FROM eban WHERE banfn = '${padded}' AND loekz = ''`,
      20,
    );
    if (res.rows.length === 0) throw new Error(`未在系统 ${serverName} 找到采购申请 ${rawDoc}`);
    const first = res.rows[0];
    return {
      serverName,
      kind,
      docNumber: rawDoc,
      header: {
        docType: String(first.BSART ?? '').trim() || 'NB',
      },
      items: res.rows.map((r) => ({
        itemNo: String(r.BNFPO ?? '').trim(),
        material: stripZeros(r.MATNR),
        plant: String(r.WERKS ?? '').trim(),
        purGroup: String(r.EKGRP ?? '').trim(),
        quantity: String(r.MENGE ?? '1').trim(),
        unit: String(r.MEINS ?? '').trim(),
        delivDate: String(r.LFDAT ?? '').trim(),
        price: String(r.PREIS ?? '').trim(),
      })),
      fetchedAt: new Date().toISOString(),
    };
  }

  // kind === 'MAT'
  const paddedMat = padSapAlphaValue(rawDoc, { fieldName: 'MATNR' }).replace(/'/g, "''");
  const [maraRes, maktRes, marcRes, mardRes] = await Promise.all([
    runSqlRows(ctx, serverName, `SELECT matnr, mbrsh, mtart, meins, matkl FROM mara WHERE matnr = '${paddedMat}'`, 1),
    runSqlRows(ctx, serverName, `SELECT maktx FROM makt WHERE matnr = '${paddedMat}' AND spras IN ('1', 'E')`, 2).catch(
      () => ({ columns: [], rows: [] }),
    ),
    runSqlRows(ctx, serverName, `SELECT werks, dismm, ekgrp FROM marc WHERE matnr = '${paddedMat}'`, 1).catch(() => ({
      columns: [],
      rows: [],
    })),
    runSqlRows(ctx, serverName, `SELECT werks, lgort FROM mard WHERE matnr = '${paddedMat}'`, 1).catch(() => ({
      columns: [],
      rows: [],
    })),
  ]);
  const m = maraRes.rows[0];
  if (!m) throw new Error(`未在系统 ${serverName} 找到物料 ${rawDoc}`);
  const mc = marcRes.rows[0];
  const md = mardRes.rows[0];
  return {
    serverName,
    kind,
    docNumber: rawDoc,
    header: {
      material: stripZeros(m.MATNR),
      indSector: String(m.MBRSH ?? 'M').trim(),
      matlType: String(m.MTART ?? 'ROH').trim(),
      baseUom: String(m.MEINS ?? 'EA').trim(),
      matlGroup: String(m.MATKL ?? '').trim(),
      description: String(maktRes.rows[0]?.MAKTX ?? '').trim(),
      plant: String(mc?.WERKS ?? md?.WERKS ?? '').trim(),
      stgeLoc: String(md?.LGORT ?? '').trim(),
      mrpType: String(mc?.DISMM ?? 'PD').trim(),
      purGroup: String(mc?.EKGRP ?? '').trim(),
    },
    items: [],
    fetchedAt: new Date().toISOString(),
  };
}

async function fetchDdicStructFields(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  serverName: string,
  stName: string,
): Promise<SapBapiStructField[]> {
  const clean = stName.trim().toUpperCase();
  if (!clean || !SAFE_TABLE_NAME_RE.test(clean)) return [];
  const sql = `SELECT a~fieldname, a~keyflag, a~datatype, a~leng, a~position, b~ddtext FROM dd03l AS a LEFT OUTER JOIN dd04t AS b ON a~rollname = b~rollname AND b~ddlanguage IN ('1', 'E') AND b~as4local = 'A' WHERE a~tabname = '${clean}' AND a~as4local = 'A' ORDER BY a~position ASCENDING`;
  const res = await runSqlRows(ctx, serverName, sql, 180);
  const byField = new Map<string, SapBapiStructField>();
  for (const r of res.rows) {
    const fn = String(r.FIELDNAME ?? '').trim().toUpperCase();
    if (!fn || fn.startsWith('.') || fn === 'MANDT' || fn === 'CLIENT') continue;
    const desc = String(r.DDTEXT ?? '').trim();
    const prev = byField.get(fn);
    if (!prev || (/[\u4e00-\u9fff]/.test(desc) && !/[\u4e00-\u9fff]/.test(prev.description || ''))) {
      byField.set(fn, {
        fieldName: fn,
        dataType: String(r.DATATYPE ?? '').trim() || undefined,
        length: Number(r.LENG) || undefined,
        description: desc || prev?.description || undefined,
        isKey: String(r.KEYFLAG ?? '').trim().toUpperCase() === 'X',
      });
    }
  }
  return [...byField.values()];
}

async function fetchRecentDocsForHydrate(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  serverName: string,
  spec: SapBapiHydrateSpec,
): Promise<SapBapiRecentDocItem[]> {
  try {
    const stripZ = (v: unknown) => {
      const s = String(v ?? '').trim();
      return /^\d+$/.test(s) ? s.replace(/^0+(?=\d)/, '') : s;
    };
    if (spec.kind === 'PO' || spec.kind === 'MATDOC') {
      const res = await runSqlRows(ctx, serverName, 'SELECT ebeln, bsart, bukrs, lifnr FROM ekko ORDER BY ebeln DESCENDING', 8);
      return res.rows
        .map((r) => ({
          docNumber: String(r.EBELN ?? '').trim(),
          subtitle: `${String(r.BSART ?? '').trim()} · ${String(r.BUKRS ?? '').trim()} · ${stripZ(r.LIFNR)}`.replace(/^ · | · $/g, ''),
        }))
        .filter((x) => x.docNumber);
    }
    if (spec.kind === 'PR') {
      const res = await runSqlRows(ctx, serverName, 'SELECT banfn, bsart, werks FROM eban ORDER BY banfn DESCENDING', 8);
      const seen = new Set<string>();
      const out: SapBapiRecentDocItem[] = [];
      for (const r of res.rows) {
        const doc = String(r.BANFN ?? '').trim();
        if (!doc || seen.has(doc)) continue;
        seen.add(doc);
        out.push({ docNumber: doc, subtitle: `${String(r.BSART ?? '').trim()} · ${String(r.WERKS ?? '').trim()}` });
      }
      return out;
    }
    if (spec.kind === 'MAT') {
      const res = await runSqlRows(ctx, serverName, 'SELECT matnr, mtart, matkl FROM mara', 8);
      return res.rows
        .map((r) => ({
          docNumber: stripZ(r.MATNR),
          subtitle: `${String(r.MTART ?? '').trim()} · ${String(r.MATKL ?? '').trim()}`,
        }))
        .filter((x) => x.docNumber);
    }
    if (spec.kind === 'SO') {
      const res = await runSqlRows(ctx, serverName, 'SELECT vbeln, auart, vkorg, kunnr FROM vbak ORDER BY vbeln DESCENDING', 8);
      return res.rows
        .map((r) => ({
          docNumber: String(r.VBELN ?? '').trim(),
          subtitle: `${String(r.AUART ?? '').trim()} · ${String(r.VKORG ?? '').trim()} · ${stripZ(r.KUNNR)}`,
        }))
        .filter((x) => x.docNumber);
    }
    if (spec.kind === 'FI') {
      const res = await runSqlRows(ctx, serverName, 'SELECT belnr, bukrs, gjahr, blart FROM bkpf ORDER BY budat DESCENDING', 8);
      return res.rows
        .map((r) => ({
          docNumber: String(r.BELNR ?? '').trim(),
          subtitle: `${String(r.BUKRS ?? '').trim()} / ${String(r.GJAHR ?? '').trim()} · ${String(r.BLART ?? '').trim()}`,
        }))
        .filter((x) => x.docNumber);
    }
    if (spec.kind === 'IV') {
      const res = await runSqlRows(ctx, serverName, 'SELECT belnr, bukrs, gjahr, blart FROM rbkp ORDER BY belnr DESCENDING', 8);
      return res.rows
        .map((r) => ({
          docNumber: String(r.BELNR ?? '').trim(),
          subtitle: `${String(r.BUKRS ?? '').trim()} / ${String(r.GJAHR ?? '').trim()}`,
        }))
        .filter((x) => x.docNumber);
    }
  } catch {
    // Non-fatal: user can still type any document number manually
  }
  return [];
}

/**
 * Deeply inspects any SAP BAPI / RFC function module:
 * - Reads FUPARAREF/TFTIT parameters via describeSapFunction
 * - Auto-detects TESTRUN support, COMMIT requirement, *X update-flag pairs, EXTENSIONIN/BAPI_TE_* structures,
 *   RETURN parameter, hydrate capability & suggested verify table
 * - Queries DD03L + DD04T for top key Import/Table + BAPI_TE_* DDIC structures in parallel.
 */
export async function inspectSapBapi(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  query: { serverName: string; functionName: string },
): Promise<SapBapiInspectResult> {
  const serverName = query.serverName.trim();
  const functionName = normalizeTableName(query.functionName);
  const meta = await describeSapFunction(ctx, { serverName, functionName });
  const dna = analyzeBapiSignatureMeta(functionName, meta.params);

  // Pick up to 8 key Import / Table structures (excluding *X and BAPIRET*) to inspect their DDIC fields in parallel
  const structCandidates = meta.params
    .filter((p) => {
      if (p.paramType !== 'I' && p.paramType !== 'T') return false;
      const st = (p.structure || '').trim().toUpperCase();
      if (!st || !SAFE_TABLE_NAME_RE.test(st)) return false;
      if (p.name.toUpperCase().endsWith('X') || /BAPIRET/i.test(st) || p.name.toUpperCase() === 'RETURN') {
        return false;
      }
      return true;
    })
    .slice(0, 8);

  const teStructsToPreload: string[] = [];
  if (dna.supportsExtensionIn && dna.teStructCandidates?.length) {
    for (const cand of dna.teStructCandidates.slice(0, 2)) {
      teStructsToPreload.push(cand.structure);
      if (cand.xStructure) teStructsToPreload.push(cand.xStructure);
    }
  }

  const uniqueStructs = [
    ...new Set([
      ...structCandidates.map((p) => p.structure!.trim().toUpperCase()),
      ...teStructsToPreload,
    ]),
  ];
  const structFields: Record<string, SapBapiStructField[]> = {};

  const [, recentDocs] = await Promise.all([
    Promise.all(
      uniqueStructs.map(async (stName) => {
        try {
          const fields = await fetchDdicStructFields(ctx, serverName, stName);
          if (fields.length > 0) structFields[stName] = fields;
        } catch {
          // Ignore single structure lookup errors (e.g. elementary data elements)
        }
      }),
    ),
    dna.hydrateSupported
      ? fetchRecentDocsForHydrate(ctx, serverName, dna.hydrateSupported)
      : Promise.resolve<SapBapiRecentDocItem[]>([]),
  ]);

  return {
    serverName,
    functionName,
    ...(meta.description ? { description: meta.description } : {}),
    ...dna,
    ...(recentDocs.length > 0 ? { recentDocs } : {}),
    params: meta.params,
    structFields,
    fetchedAt: new Date().toISOString(),
  };
}

/**
 * Loads exact ordered DDIC fields (DD03L + DD04T) for any BAPI_TE_* or custom Z* EXTENSIONIN structure
 * plus its paired *X structure if one exists in SAP DDIC.
 */
export async function getSapBapiTeStructure(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  query: { serverName: string; structureName: string },
): Promise<SapBapiTeStructResult> {
  const serverName = query.serverName.trim();
  const structure = normalizeTableName(query.structureName);
  const candidateX = structure.endsWith('X') ? undefined : `${structure}X`;

  const [fields, xFields] = await Promise.all([
    fetchDdicStructFields(ctx, serverName, structure),
    candidateX ? fetchDdicStructFields(ctx, serverName, candidateX).catch(() => []) : Promise.resolve([]),
  ]);

  if (fields.length === 0) {
    throw new Error(`未在系统 ${serverName} DDIC 中找到结构 ${structure} 的激活字段定义`);
  }

  return {
    serverName,
    structure,
    ...(candidateX && xFields.length > 0 ? { xStructure: candidateX } : {}),
    fields,
    xFields,
    fetchedAt: new Date().toISOString(),
  };
}

/**
 * Reverse-hydrates a live SAP document (PO / Material Doc / PR / Material / SO / FI Doc / Invoice)
 * directly into ready-to-verify BAPI params, tables, *X flags & custom EXTENSIONIN entries.
 */
export async function hydrateSapBapiFromDoc(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  input: {
    serverName: string;
    functionName: string;
    docNumber: string;
    sourceKind?: SapBapiHydrateSpec['kind'];
  },
): Promise<SapBapiHydrateResult> {
  const serverName = input.serverName.trim();
  const functionName = normalizeTableName(input.functionName);
  const rawDoc = String(input.docNumber ?? '').trim().toUpperCase();
  if (!rawDoc) throw new Error('请输入要参照克隆的真实单号或物料号');
  if (/[';]/.test(rawDoc)) throw new Error('单号中不能包含单引号或分号');

  const spec = suggestHydrateSpecForBapi(functionName);
  const sourceKind = input.sourceKind ?? spec?.kind ?? 'GENERIC';

  // Load any primary BAPI_TE_* struct fields so custom Z* columns on live tables auto-hydrate into EXTENSIONIN
  const teCands = suggestTeStructuresForBapi(functionName).slice(0, 2);
  const teStructFields: Record<string, SapBapiStructField[]> = {};
  await Promise.all(
    teCands.map(async (c) => {
      try {
        const f = await fetchDdicStructFields(ctx, serverName, c.structure);
        if (f.length > 0) teStructFields[c.structure] = f;
      } catch {
        // Optional
      }
    }),
  );

  let headerRow: Record<string, unknown> | undefined;
  let itemRows: Array<Record<string, unknown>> = [];
  const extraRows: Record<string, Array<Record<string, unknown>>> = {};

  if (sourceKind === 'PO') {
    const padded = padSapAlphaValue(rawDoc, { fieldName: 'EBELN' }).replace(/'/g, "''");
    const [hRes, iRes] = await Promise.all([
      runSqlRows(ctx, serverName, `SELECT * FROM ekko WHERE ebeln = '${padded}'`, 1),
      runSqlRows(ctx, serverName, `SELECT * FROM ekpo WHERE ebeln = '${padded}' AND loekz = ''`, 15),
    ]);
    headerRow = hRes.rows[0];
    itemRows = iRes.rows;
    if (!headerRow) throw new Error(`未在系统 ${serverName} 的 EKKO 表中找到采购订单 ${rawDoc}`);
  } else if (sourceKind === 'MATDOC') {
    const paddedPo = padSapAlphaValue(rawDoc, { fieldName: 'EBELN' }).replace(/'/g, "''");
    const [poHead, poItems] = await Promise.all([
      runSqlRows(ctx, serverName, `SELECT * FROM ekko WHERE ebeln = '${paddedPo}'`, 1).catch(() => ({ columns: [], rows: [] })),
      runSqlRows(ctx, serverName, `SELECT * FROM ekpo WHERE ebeln = '${paddedPo}' AND loekz = ''`, 15).catch(() => ({ columns: [], rows: [] })),
    ]);
    if (poHead.rows[0]) {
      headerRow = poHead.rows[0];
      itemRows = poItems.rows;
    } else {
      const paddedDoc = padSapAlphaValue(rawDoc, { fieldName: 'MBLNR' }).replace(/'/g, "''");
      const [mkRes, msRes] = await Promise.all([
        runSqlRows(ctx, serverName, `SELECT * FROM mkpf WHERE mblnr = '${paddedDoc}' ORDER BY mjahr DESCENDING`, 1),
        runSqlRows(ctx, serverName, `SELECT * FROM mseg WHERE mblnr = '${paddedDoc}' ORDER BY mjahr DESCENDING`, 15),
      ]);
      headerRow = mkRes.rows[0];
      itemRows = msRes.rows;
      if (!headerRow) throw new Error(`未在系统 ${serverName} 找到采购订单或物料凭证 ${rawDoc}`);
    }
  } else if (sourceKind === 'PR') {
    const padded = padSapAlphaValue(rawDoc, { fieldName: 'BANFN' }).replace(/'/g, "''");
    const res = await runSqlRows(ctx, serverName, `SELECT * FROM eban WHERE banfn = '${padded}' AND loekz = ''`, 15);
    if (res.rows.length === 0) throw new Error(`未在系统 ${serverName} 的 EBAN 表中找到采购申请 ${rawDoc}`);
    headerRow = res.rows[0];
    itemRows = res.rows;
  } else if (sourceKind === 'MAT') {
    const padded = padSapAlphaValue(rawDoc, { fieldName: 'MATNR' }).replace(/'/g, "''");
    const [maraRes, maktRes, marcRes, mardRes] = await Promise.all([
      runSqlRows(ctx, serverName, `SELECT * FROM mara WHERE matnr = '${padded}'`, 1),
      runSqlRows(ctx, serverName, `SELECT maktx FROM makt WHERE matnr = '${padded}' AND spras IN ('1', 'E')`, 2).catch(() => ({ columns: [], rows: [] })),
      runSqlRows(ctx, serverName, `SELECT * FROM marc WHERE matnr = '${padded}'`, 1).catch(() => ({ columns: [], rows: [] })),
      runSqlRows(ctx, serverName, `SELECT * FROM mard WHERE matnr = '${padded}'`, 1).catch(() => ({ columns: [], rows: [] })),
    ]);
    headerRow = maraRes.rows[0];
    if (!headerRow) throw new Error(`未在系统 ${serverName} 的 MARA 表中找到物料 ${rawDoc}`);
    extraRows.MAKT = maktRes.rows;
    extraRows.MARC = marcRes.rows;
    extraRows.MARD = mardRes.rows;
  } else if (sourceKind === 'SO') {
    const padded = padSapAlphaValue(rawDoc, { fieldName: 'VBELN' }).replace(/'/g, "''");
    const [hRes, iRes] = await Promise.all([
      runSqlRows(ctx, serverName, `SELECT * FROM vbak WHERE vbeln = '${padded}'`, 1),
      runSqlRows(ctx, serverName, `SELECT * FROM vbap WHERE vbeln = '${padded}'`, 15),
    ]);
    headerRow = hRes.rows[0];
    itemRows = iRes.rows;
    if (!headerRow) throw new Error(`未在系统 ${serverName} 的 VBAK 表中找到销售订单 ${rawDoc}`);
  } else if (sourceKind === 'FI') {
    const padded = padSapAlphaValue(rawDoc, { fieldName: 'BELNR' }).replace(/'/g, "''");
    const [hRes, iRes] = await Promise.all([
      runSqlRows(ctx, serverName, `SELECT * FROM bkpf WHERE belnr = '${padded}' ORDER BY gjahr DESCENDING`, 1),
      runSqlRows(ctx, serverName, `SELECT * FROM bseg WHERE belnr = '${padded}' ORDER BY gjahr DESCENDING`, 20),
    ]);
    headerRow = hRes.rows[0];
    itemRows = iRes.rows;
    if (!headerRow) throw new Error(`未在系统 ${serverName} 的 BKPF 表中找到会计凭证 ${rawDoc}`);
  } else if (sourceKind === 'IV') {
    const paddedDoc = padSapAlphaValue(rawDoc, { fieldName: 'BELNR' }).replace(/'/g, "''");
    const [rbRes, rsRes] = await Promise.all([
      runSqlRows(ctx, serverName, `SELECT * FROM rbkp WHERE belnr = '${paddedDoc}' ORDER BY gjahr DESCENDING`, 1).catch(() => ({ columns: [], rows: [] })),
      runSqlRows(ctx, serverName, `SELECT * FROM rseg WHERE belnr = '${paddedDoc}' ORDER BY gjahr DESCENDING`, 15).catch(() => ({ columns: [], rows: [] })),
    ]);
    if (rbRes.rows[0]) {
      headerRow = rbRes.rows[0];
      itemRows = rsRes.rows;
    } else {
      const paddedPo = padSapAlphaValue(rawDoc, { fieldName: 'EBELN' }).replace(/'/g, "''");
      const [hRes, iRes] = await Promise.all([
        runSqlRows(ctx, serverName, `SELECT * FROM ekko WHERE ebeln = '${paddedPo}'`, 1),
        runSqlRows(ctx, serverName, `SELECT * FROM ekpo WHERE ebeln = '${paddedPo}' AND loekz = ''`, 15),
      ]);
      headerRow = hRes.rows[0];
      itemRows = iRes.rows;
      if (!headerRow) throw new Error(`未在系统 ${serverName} 找到发票或采购订单 ${rawDoc}`);
    }
  } else {
    throw new Error(`当前 BAPI (${functionName}) 暂无预置单据灌装映射，可在参数向导中手动配置`);
  }

  const mapped = mapHydratedDocToBapiPayload({
    functionName,
    sourceKind,
    docNumber: rawDoc,
    headerRow,
    itemRows,
    extraRows,
    teStructFields,
  });

  return {
    serverName,
    functionName,
    sourceKind,
    docNumber: rawDoc,
    ...mapped,
    fetchedAt: new Date().toISOString(),
  };
}

/**
 * End-to-end 5-step BAPI Verification & Silent-Failure Detective:
 * 1. Static preflight audit (*X flags, COMMIT, stateless RFC, ALPHA zeros)
 * 2. Before-execution DB snapshot on target table
 * 3. Controlled BAPI execution (enforcing QAS/PRD & readOnlyLock guard)
 * 4. After-execution DB snapshot + Before/After field diff + SM13 (VBHDR) async update check
 * 5. Verdict synthesis (真成功 / 假成功警报 / 模拟通过 / BAPI报错) + production ABAP snippet.
 */
export async function verifySapBapi(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  store: SessionStore,
  input: {
    serverName: string;
    functionName: string;
    params?: Record<string, unknown>;
    tables?: Record<string, Array<Record<string, unknown>>>;
    mode?: 'abap' | 'rfc' | 'debug_rfc';
    testRun?: boolean;
    commit?: boolean;
    verifyTable?: string;
    verifyWhere?: string;
    extensionEntries?: SapBapiExtensionEntry[];
  },
): Promise<SapBapiVerifyResult> {
  const totalStart = Date.now();
  const serverName = input.serverName.trim();
  const functionName = normalizeTableName(input.functionName);
  const mode = input.mode ?? 'abap';
  const testRun = input.testRun === true;
  const commit = !testRun && input.commit !== false;
  const params = input.params ?? {};
  const tables = input.tables ?? {};
  const stepsLog: SapBapiVerifyStep[] = [];

  // Enforce write guard before touching SAP execution
  const summary = await store.getStateSummary();
  const guard = isWriteExecutionBlocked(
    serverName,
    summary.settings?.serverProfiles?.[serverName],
    summary.serverInfos?.[serverName],
  );
  if (guard.blocked) {
    throw new ForbiddenBusinessWriteError(guard.reason || '当前系统禁止执行 BAPI 验证写调用');
  }

  // Step 1: Signature & Static Preflight Audit
  const s1 = Date.now();
  const meta = await describeSapFunction(ctx, { serverName, functionName }).catch(() => null);
  const inspectLite = meta
    ? {
        ...analyzeBapiSignatureMeta(functionName, meta.params),
        params: meta.params,
      }
    : null;
  const preflightIssues = runBapiPreflightCheck({
    functionName,
    inspect: inspectLite,
    params,
    tables,
    mode,
    testRun,
    commit,
  });
  stepsLog.push({
    step: '入参预检',
    status: preflightIssues.some((i) => i.severity === 'err')
      ? 'err'
      : preflightIssues.length > 0
        ? 'warn'
        : 'ok',
    summary:
      preflightIssues.length === 0
        ? '未发现 *X / COMMIT / 前导零隐患'
        : `发现 ${preflightIssues.length} 项风险提示`,
    durationMs: Date.now() - s1,
  });

  // Step 2: Before-Execution DB Snapshot (when verifyTable + verifyWhere specified) + baseline SM13 keys
  const cleanVerifyTable = input.verifyTable?.trim().toUpperCase() || '';
  const initialWhere = input.verifyWhere?.trim() || '';
  let beforeRows: Array<Record<string, unknown>> = [];
  let verifyFieldLabels: Record<string, string> = {};
  let beforeError: string | undefined;
  const beforeVbKeys = new Set<string>();
  const todayYmd = new Date().toISOString().slice(0, 10).replace(/-/g, '');

  const s2 = Date.now();
  if (!testRun) {
    try {
      const vbBase = await runSqlRows(
        ctx,
        serverName,
        `SELECT vbkey FROM vbhdr WHERE vbdate = '${todayYmd}' AND vbstate <> 0`,
        25,
      );
      for (const r of vbBase.rows) {
        const k = String(r.VBKEY ?? '').trim();
        if (k) beforeVbKeys.add(k);
      }
    } catch {
      // Ignore VBHDR auth restrictions cleanly
    }
  }
  if (cleanVerifyTable && SAFE_TABLE_NAME_RE.test(cleanVerifyTable)) {
    const schema = await getSapTableSchema(ctx, { serverName, tableName: cleanVerifyTable }).catch(() => null);
    if (schema) {
      for (const f of schema.fields) {
        if (f.description) verifyFieldLabels[f.fieldName.toUpperCase()] = f.description;
      }
    }
    if (initialWhere) {
      try {
        const sql = `SELECT * FROM ${cleanVerifyTable} WHERE ${initialWhere}`;
        validateReadOnlySelectSql(sql, { maxRows: 10 });
        const snap = await runSqlRows(ctx, serverName, sql, 10);
        beforeRows = snap.rows;
        stepsLog.push({
          step: '执行前快照',
          status: 'ok',
          summary: `${cleanVerifyTable} 命中 ${beforeRows.length} 行`,
          durationMs: Date.now() - s2,
        });
      } catch (err) {
        beforeError = err instanceof Error ? err.message : String(err);
        stepsLog.push({
          step: '执行前快照',
          status: 'warn',
          summary: `查询失败：${beforeError.slice(0, 60)}`,
          durationMs: Date.now() - s2,
        });
      }
    } else {
      stepsLog.push({
        step: '执行前快照',
        status: 'skip',
        summary: `待 BAPI 返回单号后核验 ${cleanVerifyTable}`,
        durationMs: Date.now() - s2,
      });
    }
  } else {
    stepsLog.push({
      step: '执行前快照',
      status: 'skip',
      summary: '未配置落库验真表',
      durationMs: Date.now() - s2,
    });
  }

  // Step 3: Execute BAPI
  const s3 = Date.now();
  const execRes = await executeSapFunction(ctx, store, {
    serverName,
    functionName,
    params,
    tables,
    mode,
    testRun,
    commit,
  });
  const hasBapiErr = execRes.returnMessages.some((m) => m.type === 'E' || m.type === 'A' || m.type === 'X');
  stepsLog.push({
    step: '执行 BAPI',
    status: hasBapiErr ? 'err' : 'ok',
    summary: hasBapiErr
      ? `返回 ${execRes.returnMessages.filter((m) => m.type === 'E' || m.type === 'A' || m.type === 'X').length} 条报错`
      : `执行完成 (${execRes.durationMs}ms)`,
    durationMs: Date.now() - s3,
  });

  // Extract created doc number if any
  const createdDoc =
    extractCreatedDocFromResult(execRes, 'custom') ??
    (() => {
      if (!inspectLite?.suggestedVerify?.docType) return undefined;
      const m = /\b(\d{8,12})\b/.exec(execRes.returnMessages.map((x) => x.message).join(' '));
      return m?.[1]
        ? { docType: inspectLite.suggestedVerify.docType, docNumber: m[1] }
        : undefined;
    })() ??
    undefined;

  // Step 4: After-Execution DB Verification + SM13 Async Update Failure Check
  const s4 = Date.now();
  let dbProof: SapBapiDbProof | undefined;
  const sm13Failures: SapBapiSm13Item[] = [];

  let effectiveWhere = initialWhere;
  if (!effectiveWhere && cleanVerifyTable && createdDoc?.docNumber && inspectLite?.suggestedVerify?.keyField) {
    const kf = inspectLite.suggestedVerify.keyField;
    const padded = padSapAlphaValue(createdDoc.docNumber, { fieldName: kf }).replace(/'/g, "''");
    effectiveWhere = `${kf} = '${padded}'`;
  }

  if (cleanVerifyTable && SAFE_TABLE_NAME_RE.test(cleanVerifyTable) && effectiveWhere) {
    try {
      const sql = `SELECT * FROM ${cleanVerifyTable} WHERE ${effectiveWhere}`;
      validateReadOnlySelectSql(sql, { maxRows: 10 });
      const afterSnap = await runSqlRows(ctx, serverName, sql, 10);
      dbProof = diffDbSnapshots(
        cleanVerifyTable,
        effectiveWhere,
        beforeRows,
        afterSnap.rows,
        verifyFieldLabels,
      );
    } catch (err) {
      dbProof = {
        tableName: cleanVerifyTable,
        whereClause: effectiveWhere,
        beforeCount: beforeRows.length,
        afterCount: beforeRows.length,
        rowDelta: 0,
        fieldDiffs: [],
        changed: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  } else if (beforeError && cleanVerifyTable) {
    dbProof = {
      tableName: cleanVerifyTable,
      whereClause: initialWhere,
      beforeCount: 0,
      afterCount: 0,
      rowDelta: 0,
      fieldDiffs: [],
      changed: false,
      error: beforeError,
    };
  }

  // Check SM13 (VBHDR) for NEW async update terminations created during this verification run
  if (!testRun) {
    try {
      const vbRes = await runSqlRows(
        ctx,
        serverName,
        `SELECT vbkey, vbprog, vbtcode, vbusr, vbdate, vbtime FROM vbhdr WHERE vbdate = '${todayYmd}' AND vbstate <> 0 ORDER BY vbtime DESCENDING`,
        10,
      );
      for (const r of vbRes.rows) {
        const vbkey = String(r.VBKEY ?? '').trim();
        if (!vbkey || beforeVbKeys.has(vbkey)) continue;
        sm13Failures.push({
          vbkey,
          program: String(r.VBPROG ?? '').trim() || undefined,
          tcode: String(r.VBTCODE ?? '').trim() || undefined,
          user: String(r.VBUSR ?? '').trim() || undefined,
          date: String(r.VBDATE ?? '').trim() || undefined,
          time: String(r.VBTIME ?? '').trim() || undefined,
        });
      }
    } catch {
      // Ignore VBHDR auth restrictions cleanly
    }
  }

  stepsLog.push({
    step: '落库与 SM13 核验',
    status:
      sm13Failures.length > 0
        ? 'err'
        : dbProof?.changed
          ? 'ok'
          : dbProof && !dbProof.error
            ? 'warn'
            : 'skip',
    summary:
      sm13Failures.length > 0
        ? `捕获 ${sm13Failures.length} 条 SM13 更新失败`
        : dbProof?.changed
          ? `${dbProof.tableName} 已证实落库变更`
          : dbProof && !dbProof.error
            ? `${dbProof.tableName} 无数据变化`
            : '未执行落库对比',
    durationMs: Date.now() - s4,
  });

  // Step 5: Verdict + Production ABAP Snippet
  const normalizedReturnMessages = execRes.returnMessages.map((m) => ({
    ...m,
    type: String(m.type || 'I').trim().toUpperCase() || 'I',
  }));
  const verdict = synthesizeBapiVerdict({
    functionName,
    testRun,
    commit,
    mode,
    returnMessages: normalizedReturnMessages,
    preflightIssues,
    dbProof,
    sm13Failures,
    createdDoc,
  });

  const abapSnippet = generateProductionAbapBapiCode({
    functionName,
    params,
    tables,
    inspect: inspectLite,
    ...(input.extensionEntries?.length ? { extensionEntries: input.extensionEntries } : {}),
    testRun,
    commit,
  });

  return {
    serverName,
    functionName,
    mode,
    testRun,
    commit,
    verdict,
    preflightIssues,
    returnMessages: normalizedReturnMessages,
    ...(dbProof ? { dbProof } : {}),
    sm13Failures,
    stepsLog,
    abapSnippet,
    durationMs: Date.now() - totalStart,
    rawText: execRes.rawText,
    executedAt: new Date().toISOString(),
  };
}

/**
 * Runs the read-only data-driven ABAP path tracer against live SAP database tables:
 * executes bounded SELECT queries via runSqlRows (strictly guarded by validateReadOnlySelectSql)
 * and evaluates ABAP branch/loop/PERFORM paths without modifying code or writing to SAP.
 */
export async function traceSapAbapFlow(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  input: {
    serverName: string;
    objectName: string;
    objectType?: string;
    sourceText: string;
    inputs?: Record<string, string>;
    entryUnitId?: string;
  },
): Promise<AbapFlowTraceResult> {
  const serverName = input.serverName.trim();
  const sourceText = String(input.sourceText ?? '');
  if (!sourceText.trim()) {
    throw new Error('缺少 ABAP 源码，无法执行带数推演');
  }

  const graph = analyzeAbapLogicFlow(sourceText, {
    objectName: input.objectName.trim() || 'PROGRAM',
    objectType: input.objectType?.trim() || 'PROG',
    serverName,
  });

  return traceAbapLogicFlow(sourceText, graph, {
    inputs: input.inputs ?? {},
    entryUnitId: input.entryUnitId,
    serverName,
    querySql: async (sql, maxRows) => {
      try {
        const cap = Math.min(50, Math.max(1, maxRows));
        validateReadOnlySelectSql(sql, { maxRows: cap });
        const res = await runSqlRows(ctx, serverName, sql, cap);
        return { rows: res.rows };
      } catch (err) {
        return { rows: [], error: err instanceof Error ? err.message : String(err) };
      }
    },
  });
}

/**
 * Runs Funnel Elimination Diagnostics ("Why wasn't this document returned by the report?")
 * against live SAP tables in strictly read-only mode.
 */
export async function diagnoseSapMissingDoc(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  input: {
    serverName: string;
    objectName?: string;
    sourceText: string;
    docValue: string;
    inputs?: Record<string, string>;
    baseTable?: string;
    keyField?: string;
  },
): Promise<AbapMissingDocDiagnosisResult> {
  const serverName = input.serverName.trim();
  const sourceText = String(input.sourceText ?? '');
  if (!sourceText.trim()) {
    throw new Error('缺少 ABAP 源码，无法执行漏单排查');
  }

  // If no explicit keyField was provided and the table is custom (Z*/Y*/*) or has no inferred key,
  // auto-detect its true primary key from DD03L.
  let resolvedBaseTable = input.baseTable?.trim().toUpperCase();
  let resolvedKeyField = input.keyField?.trim().toUpperCase();
  if (!resolvedKeyField) {
    const candidates = detectMissingDocTargets(sourceText);
    const primary = resolvedBaseTable
      ? candidates.find((c) => c.baseTable === resolvedBaseTable)
      : candidates[0];
    if (primary) {
      resolvedBaseTable = primary.baseTable;
      if (!primary.keyField || /^(Z|Y|\/)/i.test(primary.baseTable)) {
        try {
          const schema = await getSapTableSchema(ctx, { serverName, tableName: primary.baseTable });
          const firstKey = schema.fields.find(
            (f) => f.isKey && f.fieldName !== 'MANDT' && f.fieldName !== 'CLIENT',
          );
          if (firstKey) resolvedKeyField = firstKey.fieldName.toUpperCase();
        } catch {
          // fallback to inferred keyField from WHERE clause
        }
      }
    }
  }

  return diagnoseAbapMissingDoc(sourceText, {
    docValue: input.docValue,
    inputs: input.inputs ?? {},
    objectName: input.objectName,
    serverName,
    ...(resolvedBaseTable ? { baseTable: resolvedBaseTable } : {}),
    ...(resolvedKeyField ? { keyField: resolvedKeyField } : {}),
    querySql: async (sql, maxRows) => {
      const cap = Math.min(25, Math.max(1, maxRows));
      validateReadOnlySelectSql(sql, { maxRows: cap });
      const res = await runSqlRows(ctx, serverName, sql, cap);
      return { rows: res.rows };
    },
  });
}

/**
 * Live read-only enrichment for ABAP Logic Canvas (Layer 1 — Zero-Token SAP Dictionary):
 * 1. DD02T Chinese/English table descriptions for custom Z* / uncommon tables.
 * 2. TRDIRT + TSTC/TSTCT program Chinese title and linked transaction codes.
 * 3. TFTIT Chinese/English short descriptions for called Z* / standard Function Modules.
 * 4. T100 Chinese/English message texts for MESSAGE e012(zmm) error exits.
 * 5. TEXT-xxx text pool symbols (supporting both PROG and FUGR -> SAPL<fugr>).
 */
export async function enrichSapAbapFlowMetadata(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  input: {
    serverName: string;
    tables?: string[];
    functions?: string[];
    messages?: Array<{ msgClass: string; msgNo: string }>;
    programName?: string;
    functionGroup?: string;
    textSymbols?: string[];
  },
): Promise<SapFlowEnrichResult> {
  const serverName = input.serverName.trim();

  const safeTables = [...new Set((input.tables ?? []).map((t) => String(t ?? '').trim().toUpperCase()))]
    .filter((t) => t && SAFE_TABLE_NAME_RE.test(t))
    .slice(0, 25);

  const safeFunctions = [...new Set((input.functions ?? []).map((f) => String(f ?? '').trim().toUpperCase()))]
    .filter((f) => f && SAFE_TABLE_NAME_RE.test(f))
    .slice(0, 25);

  const safeMessages = (input.messages ?? [])
    .map((m) => ({
      msgClass: String(m?.msgClass ?? '').trim().toUpperCase(),
      msgNo: String(m?.msgNo ?? '').trim().padStart(3, '0'),
    }))
    .filter((m) => m.msgClass && SAFE_TABLE_NAME_RE.test(m.msgClass) && /^\d{3}$/.test(m.msgNo))
    .slice(0, 25);

  const enrichCacheKey = [
    'flowenrich',
    serverName,
    String(input.programName ?? '').trim().toUpperCase(),
    String(input.functionGroup ?? '').trim().toUpperCase(),
    [...safeTables].sort().join(','),
    [...safeFunctions].sort().join(','),
    safeMessages.map((m) => `${m.msgClass}:${m.msgNo}`).sort().join(','),
    [...new Set((input.textSymbols ?? []).map((s) => String(s ?? '').trim().toUpperCase()).filter(Boolean))].sort().join(','),
  ].join('|');

  return withSapMetadataCache(
    ctx,
    enrichCacheKey,
    async () => {
      const tableLabels: Record<string, string> = {};
      const fmLabels: Record<string, string> = {};
      const messageTexts: Record<string, string> = {};
      const textSymbols: Record<string, string> = {};
      let programTitle: string | undefined;
      const tcodes: Array<{ tcode: string; text?: string }> = [];
      const tasks: Promise<void>[] = [];

  // 1. DD02T table descriptions (Chinese-first)
  if (safeTables.length > 0) {
    tasks.push(
      (async () => {
        try {
          const inList = safeTables.map((t) => `'${t.replace(/'/g, "''")}'`).join(', ');
          const sql = `SELECT tabname, ddlanguage, ddtext FROM dd02t WHERE tabname IN (${inList}) AND ddlanguage IN ('1', 'E')`;
          validateReadOnlySelectSql(sql, { maxRows: 60 });
          const res = await runSqlRows(ctx, serverName, sql, 60);
          const enFallback: Record<string, string> = {};
          for (const row of res.rows) {
            const tab = String(row.TABNAME ?? row.tabname ?? '').trim().toUpperCase();
            const lang = String(row.DDLANGUAGE ?? row.ddlanguage ?? '').trim().toUpperCase();
            const txt = String(row.DDTEXT ?? row.ddtext ?? '').trim();
            if (!tab || !txt) continue;
            if (lang === '1' || lang === 'ZH' || lang === 'ZH-CN') {
              tableLabels[tab] = txt;
            } else if (!enFallback[tab]) {
              enFallback[tab] = txt;
            }
          }
          for (const [tab, txt] of Object.entries(enFallback)) {
            if (!tableLabels[tab]) tableLabels[tab] = txt;
          }
        } catch {
          // Non-fatal
        }
      })(),
    );
  }

  // 2. TFTIT called Function Module descriptions (Chinese-first)
  if (safeFunctions.length > 0) {
    tasks.push(
      (async () => {
        try {
          const inList = safeFunctions.map((f) => `'${f.replace(/'/g, "''")}'`).join(', ');
          const sql = `SELECT funcname, spras, stext FROM tftit WHERE funcname IN (${inList}) AND spras IN ('1', 'E')`;
          validateReadOnlySelectSql(sql, { maxRows: 60 });
          const res = await runSqlRows(ctx, serverName, sql, 60);
          const enFallback: Record<string, string> = {};
          for (const row of res.rows) {
            const fn = String(row.FUNCNAME ?? row.funcname ?? '').trim().toUpperCase();
            const lang = String(row.SPRAS ?? row.spras ?? '').trim().toUpperCase();
            const txt = String(row.STEXT ?? row.stext ?? '').trim();
            if (!fn || !txt) continue;
            if (lang === '1' || lang === 'ZH' || lang === 'ZH-CN') {
              fmLabels[fn] = txt;
            } else if (!enFallback[fn]) {
              enFallback[fn] = txt;
            }
          }
          for (const [fn, txt] of Object.entries(enFallback)) {
            if (!fmLabels[fn]) fmLabels[fn] = txt;
          }
        } catch {
          // Non-fatal
        }
      })(),
    );
  }

  // 3. T100 error message texts (Chinese-first)
  if (safeMessages.length > 0) {
    tasks.push(
      (async () => {
        try {
          const wantedKeys = new Set(safeMessages.map((m) => `${m.msgClass}:${m.msgNo}`));
          const clsIn = [...new Set(safeMessages.map((m) => `'${m.msgClass.replace(/'/g, "''")}'`))].join(', ');
          const noIn = [...new Set(safeMessages.map((m) => `'${m.msgNo}'`))].join(', ');
          const sql = `SELECT arbgb, msgnr, sprsl, text FROM t100 WHERE arbgb IN (${clsIn}) AND msgnr IN (${noIn}) AND sprsl IN ('1', 'E')`;
          validateReadOnlySelectSql(sql, { maxRows: 80 });
          const res = await runSqlRows(ctx, serverName, sql, 80);
          const enFallback: Record<string, string> = {};
          for (const row of res.rows) {
            const cls = String(row.ARBGB ?? row.arbgb ?? '').trim().toUpperCase();
            const no = String(row.MSGNR ?? row.msgnr ?? '').trim().padStart(3, '0');
            const key = `${cls}:${no}`;
            if (!wantedKeys.has(key)) continue;
            const lang = String(row.SPRSL ?? row.sprsl ?? '').trim().toUpperCase();
            const txt = String(row.TEXT ?? row.text ?? '').trim();
            if (!txt) continue;
            if (lang === '1' || lang === 'ZH' || lang === 'ZH-CN') {
              messageTexts[key] = txt;
            } else if (!enFallback[key]) {
              enFallback[key] = txt;
            }
          }
          for (const [k, txt] of Object.entries(enFallback)) {
            if (!messageTexts[k]) messageTexts[k] = txt;
          }
        } catch {
          // Non-fatal
        }
      })(),
    );
  }

  const progClean = input.programName?.trim().toUpperCase() || '';
  const textPoolProg = input.functionGroup?.trim()
    ? `SAPL${input.functionGroup.trim().toUpperCase()}`
    : progClean;

  // 4. TRDIRT program title + TSTC/TSTCT linked transaction codes
  if (progClean && SAFE_TABLE_NAME_RE.test(progClean)) {
    tasks.push(
      (async () => {
        try {
          const safeProg = progClean.replace(/'/g, "''");
          // If viewing an include like ZSDI005_F01, also check its base program name ZSDI005
          const stripped = progClean.replace(/(?:_SEL|_S0\d|_SCR|_TOP|_F0\d|_FRM|_O0\d|_I0\d)$/i, '');
          const progList = stripped && stripped !== progClean ? `'${safeProg}', '${stripped}'` : `'${safeProg}'`;
          const titleSql = `SELECT name, sprsl, text FROM trdirt WHERE name IN (${progList}) AND sprsl IN ('1', 'E')`;
          validateReadOnlySelectSql(titleSql, { maxRows: 10 });
          const titleRes = await runSqlRows(ctx, serverName, titleSql, 10);
          let enTitle: string | undefined;
          for (const row of titleRes.rows) {
            const lang = String(row.SPRSL ?? row.sprsl ?? '').trim().toUpperCase();
            const txt = String(row.TEXT ?? row.text ?? '').trim();
            if (!txt) continue;
            if (lang === '1' || lang === 'ZH' || lang === 'ZH-CN') {
              programTitle = txt;
              break;
            } else if (!enTitle) {
              enTitle = txt;
            }
          }
          if (!programTitle && enTitle) programTitle = enTitle;
        } catch {
          // Non-fatal
        }
      })(),
      (async () => {
        try {
          const targetProg = progClean.replace(/(?:_SEL|_S0\d|_SCR|_TOP|_F0\d|_FRM|_O0\d|_I0\d)$/i, '') || progClean;
          const safeP = targetProg.replace(/'/g, "''");
          const tcSql = `SELECT a~tcode, b~sprsl, b~ttext FROM tstc AS a LEFT JOIN tstct AS b ON a~tcode = b~tcode AND b~sprsl IN ('1', 'E') WHERE a~pgmna = '${safeP}'`;
          validateReadOnlySelectSql(tcSql, { maxRows: 16 });
          const tcRes = await runSqlRows(ctx, serverName, tcSql, 16);
          const tcMap = new Map<string, string | undefined>();
          for (const row of tcRes.rows) {
            const tc = String(row.TCODE ?? row.tcode ?? '').trim().toUpperCase();
            if (!tc) continue;
            const lang = String(row.SPRSL ?? row.sprsl ?? '').trim().toUpperCase();
            const txt = String(row.TTEXT ?? row.ttext ?? '').trim() || undefined;
            if (!tcMap.has(tc) || lang === '1' || lang === 'ZH' || (txt && /[\u4e00-\u9fff]/.test(txt))) {
              tcMap.set(tc, txt);
            }
          }
          for (const [tcode, text] of tcMap.entries()) {
            tcodes.push({ tcode, ...(text ? { text } : {}) });
          }
        } catch {
          // Non-fatal
        }
      })(),
    );
  }

  // 5. TEXT-* symbols from SAP text pool
  const wantedSyms = [...new Set((input.textSymbols ?? []).map((s) => String(s ?? '').trim().toUpperCase()))]
    .filter((s) => /^[A-Z0-9]{1,3}$/.test(s))
    .slice(0, 20);

  if (wantedSyms.length > 0 && textPoolProg) {
    tasks.push(
      (async () => {
        try {
          const pool = await getSapProgramTexts(ctx, {
            serverName,
            programName: textPoolProg,
          });
          for (const sym of wantedSyms) {
            const found = pool.symbols?.[sym];
            if (found) textSymbols[sym] = found;
          }
        } catch {
          // Non-fatal: keep symbolic TEXT-xxx
        }
      })(),
    );
  }

  await Promise.all(tasks);
  return {
    serverName,
    ...(programTitle ? { programTitle } : {}),
    ...(tcodes.length > 0 ? { tcodes } : {}),
    tableLabels,
    ...(Object.keys(fmLabels).length > 0 ? { fmLabels } : {}),
    ...(Object.keys(messageTexts).length > 0 ? { messageTexts } : {}),
    textSymbols,
  };
    },
    {
      shouldCache: (res) =>
        Boolean(res.programTitle) ||
        Object.keys(res.tableLabels).length > 0 ||
        Object.keys(res.fmLabels ?? {}).length > 0 ||
        Object.keys(res.messageTexts ?? {}).length > 0 ||
        Object.keys(res.textSymbols).length > 0,
    },
  );
}

/**
 * Live read-only Single-Field Value Replay against real SAP tables:
 * Loads real document data (auto-resolving Z* primary keys from DD03L when omitted)
 * and replays ABAP read/compute/branch/clear statements in memory with zero DB writes.
 */
export async function traceSapFieldValue(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  input: {
    serverName: string;
    objectName?: string;
    sourceText: string;
    docValue: string;
    targetField: string;
    inputs?: Record<string, string>;
    baseTable?: string;
    keyField?: string;
  },
): Promise<AbapFieldValueTraceResult> {
  const serverName = input.serverName.trim();
  const sourceText = String(input.sourceText ?? '');
  if (!sourceText.trim()) {
    throw new Error('缺少 ABAP 源码，无法执行字段实值溯源');
  }

  let resolvedBaseTable = input.baseTable?.trim().toUpperCase();
  let resolvedKeyField = input.keyField?.trim().toUpperCase();
  if (!resolvedKeyField) {
    const candidates = detectMissingDocTargets(sourceText);
    const primary = resolvedBaseTable
      ? candidates.find((c) => c.baseTable === resolvedBaseTable)
      : candidates[0];
    if (primary) {
      resolvedBaseTable = primary.baseTable;
      if (!primary.keyField || /^(Z|Y|\/)/i.test(primary.baseTable)) {
        try {
          const schema = await getSapTableSchema(ctx, { serverName, tableName: primary.baseTable });
          const firstKey = schema.fields.find(
            (f) => f.isKey && f.fieldName !== 'MANDT' && f.fieldName !== 'CLIENT',
          );
          if (firstKey) resolvedKeyField = firstKey.fieldName.toUpperCase();
        } catch {
          // fallback to inferred keyField from WHERE clause
        }
      }
    }
  }

  return traceAbapFieldValue(sourceText, {
    docValue: input.docValue,
    targetField: input.targetField,
    inputs: input.inputs ?? {},
    objectName: input.objectName,
    serverName,
    ...(resolvedBaseTable ? { baseTable: resolvedBaseTable } : {}),
    ...(resolvedKeyField ? { keyField: resolvedKeyField } : {}),
    querySql: async (sql, maxRows) => {
      try {
        const cap = Math.min(50, Math.max(1, maxRows));
        validateReadOnlySelectSql(sql, { maxRows: cap });
        const res = await runSqlRows(ctx, serverName, sql, cap);
        return { rows: res.rows };
      } catch (err) {
        return { rows: [], error: err instanceof Error ? err.message : String(err) };
      }
    },
  });
}
