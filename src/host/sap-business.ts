import {
  isWriteExecutionBlocked,
  MAX_BUSINESS_QUERY_ROWS,
  SAFE_TABLE_NAME_RE,
  validateReadOnlySelectSql,
} from '../shared/sap-business-guards.ts';
import { buildJoinSelectSql, type BuiltJoinSqlFieldMeta } from '../shared/sap-table-relations.ts';
import type {
  SapAppLogEntry,
  SapAppLogMessage,
  SapFunctionDescribeResult,
  SapFunctionExecuteResult,
  SapFunctionParamMeta,
  SapJobItem,
  SapJobStep,
  SapJoinClauseInput,
  SapRelatedTableItem,
  SapRelatedTablesResult,
  SapTableColumnMeta,
  SapTableCompareDiffField,
  SapTableCompareResult,
  SapTableCompareRow,
  SapTableFieldMeta,
  SapTableQueryResult,
  SapTableSchema,
} from '../shared/types.ts';
import { hasMcpTool, invokeReadToolResult } from './mcp-reader.ts';
import { parseJsonFlexible } from './sap-explorer.ts';
import type { SessionStore } from './session-store.ts';
import { detectToolOutputError } from './tool-registry.ts';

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

export async function getSapTableSchema(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  query: { serverName: string; tableName: string },
): Promise<SapTableSchema> {
  const serverName = query.serverName.trim();
  const tableName = normalizeTableName(query.tableName);

  const [tabDescRes, fieldsRes] = await Promise.all([
    runSqlRows(
      ctx,
      serverName,
      `SELECT ddtext FROM dd02t WHERE tabname = '${tableName}' AND ddlanguage = @sy-langu AND as4local = 'A'`,
      5,
    ).catch(() => ({ columns: [], rows: [] })),
    runSqlRows(
      ctx,
      serverName,
      `SELECT a~fieldname, a~keyflag, a~rollname, a~datatype, a~leng, a~position, b~ddtext FROM dd03l AS a LEFT JOIN dd04t AS b ON b~rollname = a~rollname AND b~ddlanguage = @sy-langu AND b~as4local = 'A' WHERE a~tabname = '${tableName}' AND a~as4local = 'A' ORDER BY a~position`,
      500,
    ),
  ]);

  const tableDescRaw = tabDescRes.rows[0]?.DDTEXT;
  const description = typeof tableDescRaw === 'string' && tableDescRaw.trim() ? tableDescRaw.trim() : undefined;

  const fields: SapTableFieldMeta[] = [];
  const seen = new Set<string>();
  for (const row of fieldsRes.rows) {
    const fieldName = String(row.FIELDNAME ?? '').trim().toUpperCase();
    if (!fieldName || fieldName.startsWith('.') || seen.has(fieldName)) continue;
    seen.add(fieldName);
    const isKey = String(row.KEYFLAG ?? '').trim().toUpperCase() === 'X';
    const dataElement = String(row.ROLLNAME ?? '').trim().toUpperCase() || undefined;
    const dataType = String(row.DATATYPE ?? '').trim().toUpperCase() || undefined;
    const lenNum = Number(row.LENG);
    const posNum = Number(row.POSITION);
    const ddtext = typeof row.DDTEXT === 'string' && row.DDTEXT.trim() ? row.DDTEXT.trim() : undefined;
    fields.push({
      fieldName,
      isKey,
      ...(dataElement ? { dataElement } : {}),
      ...(dataType ? { dataType } : {}),
      ...(Number.isFinite(lenNum) && lenNum > 0 ? { length: lenNum } : {}),
      ...(ddtext ? { description: ddtext } : {}),
      position: Number.isFinite(posNum) ? posNum : fields.length + 1,
    });
  }

  return {
    serverName,
    tableName,
    ...(description ? { description } : {}),
    fields,
    fetchedAt: new Date().toISOString(),
  };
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
      ...(meta?.dataType && !col.type ? { type: meta.dataType } : {}),
      ...(explicitTable ? { sourceTable: explicitTable } : {}),
    };
  });

  return {
    serverName,
    ...(explicitTable ? { tableName: explicitTable } : {}),
    sql: validated.sql,
    columns: enrichedColumns,
    rows: dataRes.rows,
    rowCount: dataRes.rows.length,
    truncated: dataRes.rows.length >= validated.maxRows,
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
): string {
  const lines: string[] = [];
  const bindings: string[] = [];
  const exportingLines: string[] = [];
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

  if (testRun && !Object.keys(args).some((k) => k.toUpperCase() === 'TESTRUN')) {
    exportingLines.push(`    TESTRUN = 'X'`);
  }

  const callParts = [`CALL FUNCTION '${functionName}'`];
  if (exportingLines.length > 0) {
    callParts.push('  EXPORTING', ...exportingLines);
  }
  if (tableLines.length > 0) {
    callParts.push('  TABLES', ...tableLines);
  }
  callParts.push('  EXCEPTIONS', '    OTHERS = 1.');

  lines.push(...callParts);
  if (commit && !testRun) {
    lines.push("IF sy-subrc = 0. CALL FUNCTION 'BAPI_TRANSACTION_COMMIT' EXPORTING wait = 'X'. ENDIF.");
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
    const meta = await describeSapFunction(ctx, { serverName, functionName }).catch(() => null);
    if (meta) {
      for (const p of meta.params) {
        if (p.structure) paramTypes.set(p.name, p.structure);
      }
    }
    const snippet = buildAbapCallSnippet(
      functionName,
      input.params ?? {},
      input.tables ?? {},
      paramTypes,
      commit,
      testRun,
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
