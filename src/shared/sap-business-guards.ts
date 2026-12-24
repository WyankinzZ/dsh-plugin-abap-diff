import type { SapSystemInfoSnapshot, ServerProfile } from './types.ts';

export const SAFE_TABLE_NAME_RE = /^[A-Z0-9_/$~-]+$/;
export const MAX_BUSINESS_QUERY_ROWS = 500;
export const MAX_LARGE_TABLE_UNFILTERED_ROWS = 50;

export const LARGE_TRANSACTION_TABLES = new Set([
  'ACDOCA',
  'BSEG',
  'BKPF',
  'MSEG',
  'MKPF',
  'MATDOC',
  'VBAK',
  'VBAP',
  'EKKO',
  'EKPO',
  'LIPS',
  'LIKP',
  'VBRK',
  'VBRP',
  'GLPCA',
  'COEP',
  'FMIFIIT',
  'BALDAT',
  'CDHDR',
  'CDPOS',
]);

const FORBIDDEN_SQL_KEYWORD_RE =
  /\b(INSERT|UPDATE|DELETE|MODIFY|UPSERT|DROP|ALTER|CREATE|TRUNCATE|MERGE|COMMIT|ROLLBACK|EXEC|EXECUTE|GRANT|REVOKE|CALL)\b/i;

function stripSingleQuotedLiterals(sql: string): string {
  return sql.replace(/'(?:''|[^'])*'/g, "''");
}

export interface ValidatedReadSql {
  sql: string;
  maxRows: number;
  tableName?: string;
}

/**
 * Validates that user-supplied or UI-generated SQL is strictly a single
 * read-only SELECT statement and enforces row caps on large SAP tables.
 */
export function validateReadOnlySelectSql(
  rawSql: string,
  opts: { tableName?: string; maxRows?: number } = {},
): ValidatedReadSql {
  let trimmed = String(rawSql ?? '').trim();
  if (!trimmed) {
    throw new Error('SQL 查询语句不能为空');
  }
  trimmed = trimmed.replace(/;+\s*$/, '').trim();
  if (!/^SELECT\s+/i.test(trimmed)) {
    throw new Error('业务查询仅允许只读 SELECT 语句');
  }

  const scrubbed = stripSingleQuotedLiterals(trimmed);
  if (scrubbed.includes(';')) {
    throw new Error('禁止执行多条 SQL 语句');
  }
  if (/--|\/\*/.test(scrubbed)) {
    throw new Error('业务查询不支持 SQL 注释符（-- 或 /* */）');
  }
  const forbidden = FORBIDDEN_SQL_KEYWORD_RE.exec(scrubbed);
  if (forbidden) {
    throw new Error(`业务查询检测到非只读关键字：${forbidden[1].toUpperCase()}`);
  }

  const fromMatch = /\bFROM\s+([A-Z0-9_/$~-]+)/i.exec(scrubbed);
  const detectedTable = (opts.tableName || fromMatch?.[1] || '').trim().toUpperCase() || undefined;
  const referencedTables = new Set<string>();
  if (detectedTable) referencedTables.add(detectedTable);
  const tableRefRe = /\b(?:FROM|JOIN)\s+([A-Z0-9_/$~-]+)/gi;
  let tblMatch: RegExpExecArray | null;
  while ((tblMatch = tableRefRe.exec(scrubbed)) !== null) {
    const tbl = tblMatch[1]?.trim().toUpperCase();
    if (tbl) referencedTables.add(tbl);
  }

  const requestedMax =
    typeof opts.maxRows === 'number' && Number.isFinite(opts.maxRows) ? Math.floor(opts.maxRows) : 100;
  const maxRows = Math.min(MAX_BUSINESS_QUERY_ROWS, Math.max(1, requestedMax));

  const hasWhere = /\bWHERE\b/i.test(scrubbed);
  const largeHit = Array.from(referencedTables).find((t) => LARGE_TRANSACTION_TABLES.has(t));
  if (largeHit && !hasWhere && maxRows > MAX_LARGE_TABLE_UNFILTERED_ROWS) {
    throw new Error(
      `大表 ${largeHit} 未设置 WHERE 条件时最多只允许查询 ${MAX_LARGE_TABLE_UNFILTERED_ROWS} 行，请补充过滤条件或调小行数`,
    );
  }

  return {
    sql: trimmed,
    maxRows,
    ...(detectedTable ? { tableName: detectedTable } : {}),
  };
}

/**
 * Checks whether active write operations (such as test-data BAPI/RFC calls)
 * are blocked on the target SAP system due to readOnlyLock or QAS/PRD environment.
 */
export function isWriteExecutionBlocked(
  serverName: string,
  profile?: ServerProfile,
  systemInfo?: SapSystemInfoSnapshot,
): { blocked: boolean; reason?: string } {
  const srv = String(serverName ?? '').trim();
  if (!srv) {
    return { blocked: true, reason: '未指定目标 SAP 系统' };
  }
  if (profile?.readOnlyLock) {
    return {
      blocked: true,
      reason: `系统 ${srv} 已开启「只读保护锁」，禁止执行测试造数或写类接口调用`,
    };
  }
  if (profile?.writePolicy?.allowBusinessExec === false) {
    return {
      blocked: true,
      reason: `系统 ${srv} 权限策略已关闭「业务造数/执行」，禁止执行写类接口调用`,
    };
  }
  if (profile?.envTag === 'qas' || profile?.envTag === 'prd') {
    return {
      blocked: true,
      reason: `系统 ${srv} 标识为 ${profile.envTag.toUpperCase()} 环境，禁止执行写类造数调用`,
    };
  }
  if (/(?:^|[-_])(qas|prd|prod)(?:$|[-_])/i.test(srv)) {
    return {
      blocked: true,
      reason: `系统 ${srv} 属于 QAS/PRD 环境，安全策略禁止执行写类造数调用`,
    };
  }
  if (systemInfo?.sid && /^(Q|P)\d/i.test(systemInfo.sid) && profile?.envTag !== 'dev' && !/(?:^|[-_])dev/i.test(srv)) {
    return {
      blocked: true,
      reason: `系统 SID (${systemInfo.sid}) 疑似测试验收或生产系统，未确认 DEV/测试标识前禁止写操作`,
    };
  }
  return { blocked: false };
}

function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

/**
 * Builds a UTF-8 BOM CSV string so Excel on Windows opens Chinese headers cleanly.
 */
export function rowsToCsvWithBom(
  columns: Array<{ name: string; label?: string }>,
  rows: Array<Record<string, unknown>>,
): string {
  const header = columns
    .map((c) => escapeCsvCell(c.label && c.label !== c.name ? `${c.label} (${c.name})` : c.name))
    .join(',');
  const lines = rows.map((row) => columns.map((c) => escapeCsvCell(row[c.name])).join(','));
  return `\uFEFF${[header, ...lines].join('\r\n')}`;
}

/**
 * Parses tab-separated (Excel paste) or comma-separated lines into row objects
 * matching the supplied column names (or header row if matching).
 */
export function parseTabularPasteText(
  rawText: string,
  expectedCols: string[] = [],
): Array<Record<string, string>> {
  const lines = String(rawText ?? '')
    .split(/\r?\n/)
    .map((l) => l.replace(/\r$/, ''))
    .filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];

  const delimiter = lines[0].includes('\t') ? '\t' : ',';
  const splitRow = (line: string) => line.split(delimiter).map((cell) => cell.trim());

  const firstCells = splitRow(lines[0]);
  const cleanCols = expectedCols.map((c) => c.trim().toUpperCase()).filter(Boolean);
  const firstUpper = firstCells.map((c) => c.toUpperCase());

  const hasHeader =
    firstUpper.length > 0 &&
    firstUpper.every((c) => /^[A-Z0-9_]+$/.test(c)) &&
    (cleanCols.length === 0 || firstUpper.some((c) => cleanCols.includes(c)));

  const headers = hasHeader
    ? firstUpper
    : cleanCols.length > 0
      ? firstCells.map((_, idx) => cleanCols[idx] ?? `COL_${idx + 1}`)
      : firstCells.map((_, idx) => `COL_${idx + 1}`);

  const dataLines = hasHeader ? lines.slice(1) : lines;
  return dataLines.map((line) => {
    const cells = splitRow(line);
    const rec: Record<string, string> = {};
    for (let i = 0; i < headers.length; i++) {
      rec[headers[i]] = cells[i] ?? '';
    }
    return rec;
  });
}

export type BizFilterOp =
  | 'eq'
  | 'ne'
  | 'like'
  | 'ge'
  | 'le'
  | 'gt'
  | 'lt'
  | 'in'
  | 'empty'
  | 'not_empty';

export interface BizFilterRule {
  field: string;
  op: BizFilterOp;
  value: string;
}

const OP_MAP: Record<'eq' | 'ne' | 'ge' | 'le' | 'gt' | 'lt', string> = {
  eq: '=',
  ne: '<>',
  ge: '>=',
  le: '<=',
  gt: '>',
  lt: '<',
};

function escapeAbapSqlLiteral(val: string): string {
  return `'${val.replace(/'/g, "''")}'`;
}

const STANDARD_ALPHA_LENGTHS: Record<string, number> = {
  EBELN: 10,
  MATNR: 18,
  LIFNR: 10,
  LIFRE: 10,
  KUNNR: 10,
  KUNAG: 10,
  KUNRG: 10,
  VBELN: 10,
  VGBEL: 10,
  AUBEL: 10,
  VBELV: 10,
  MBLNR: 10,
  SMBLN: 10,
  BELNR: 10,
  AUFNR: 12,
  BANFN: 10,
  RSNUM: 10,
  KOSTL: 10,
  SAKNR: 10,
  HKONT: 10,
  EBELP: 5,
  POSNR: 6,
  ZEILE: 4,
  BUZEI: 3,
  RSPOS: 4,
};

export interface SapAlphaFieldHint {
  fieldName?: string;
  convExit?: string;
  length?: number;
  dataType?: string;
}

/**
 * Pads purely numeric SAP document/master-data identifiers with leading zeros when
 * the DDIC domain uses conversion exit ALPHA (or matches well-known SAP key fields).
 */
export function padSapAlphaValue(rawVal: string, meta?: SapAlphaFieldHint): string {
  const trimmed = String(rawVal ?? '').trim();
  if (!trimmed || !/^\d+$/.test(trimmed)) return trimmed;
  const baseField = String(meta?.fieldName ?? '')
    .trim()
    .toUpperCase()
    .replace(/^[A-Z0-9_]+~/, '');
  const isAlpha =
    meta?.convExit === 'ALPHA' ||
    meta?.convExit === 'MATN1' ||
    (meta?.dataType === 'NUMC' && (meta.length ?? 0) > 0 && (meta.length ?? 0) <= 20) ||
    baseField in STANDARD_ALPHA_LENGTHS;
  if (!isAlpha) return trimmed;
  const targetLen =
    meta?.length && meta.length > 0 && meta.length <= 20
      ? meta.length
      : STANDARD_ALPHA_LENGTHS[baseField] ?? 0;
  if (!targetLen || trimmed.length >= targetLen) return trimmed;
  return trimmed.padStart(targetLen, '0');
}

/**
 * Adjusts SAP DB currency values when the currency key uses non-2 decimal places in TCURX
 * (e.g., JPY=0 stores 10000 in DB as "100.00"; BHD=3 stores 10.500 in DB as "105.00").
 */
export function formatSapCurrencyValue(
  rawVal: unknown,
  currCode: string | undefined,
  currencyDecimals?: Record<string, number>,
): { display: string; adjusted: boolean; decimals: number } | null {
  const curr = String(currCode ?? '').trim().toUpperCase();
  if (!curr || !currencyDecimals || !(curr in currencyDecimals)) return null;
  const dec = currencyDecimals[curr];
  if (typeof dec !== 'number' || !Number.isFinite(dec) || dec === 2) return null;
  const rawStr = String(rawVal ?? '').trim().replace(/,/g, '');
  if (!rawStr) return null;
  const num = Number(rawStr);
  if (!Number.isFinite(num)) return null;
  const scaled = num * 10 ** (2 - dec);
  return {
    display: `${scaled.toLocaleString('en-US', {
      minimumFractionDigits: Math.max(0, dec),
      maximumFractionDigits: Math.max(0, dec),
    })} ${curr}`,
    adjusted: true,
    decimals: dec,
  };
}

/**
 * Converts user-friendly visual filter rows into a safe ABAP SQL WHERE expression
 * without requiring business users to write SQL syntax or quotes manually.
 */
export function buildWhereFromFilters(
  filters: BizFilterRule[],
  joinOp: 'AND' | 'OR' = 'AND',
  fieldMetaMap?: Record<string, SapAlphaFieldHint>,
): string {
  const clauses: string[] = [];
  for (const item of filters) {
    const field = String(item.field ?? '').trim().toUpperCase();
    if (!field || !SAFE_TABLE_NAME_RE.test(field)) continue;
    const rawVal = String(item.value ?? '').trim();
    const meta = fieldMetaMap?.[field] ?? fieldMetaMap?.[field.replace(/^[A-Z0-9_]+~/, '')] ?? { fieldName: field };

    if (item.op === 'empty') {
      clauses.push(`${field} = ''`);
      continue;
    }
    if (item.op === 'not_empty') {
      clauses.push(`${field} <> ''`);
      continue;
    }
    if (item.op === 'in') {
      const parts = rawVal
        .split(/[,，;\n]+/)
        .map((v) => padSapAlphaValue(v, meta))
        .filter(Boolean);
      if (parts.length === 0) continue;
      clauses.push(`${field} IN (${parts.map(escapeAbapSqlLiteral).join(', ')})`);
      continue;
    }
    if (!rawVal) continue;
    if (item.op === 'like') {
      const pattern = rawVal.replace(/\*/g, '%');
      const finalPat = pattern.includes('%') || pattern.includes('_') ? pattern : `%${pattern}%`;
      clauses.push(`${field} LIKE ${escapeAbapSqlLiteral(finalPat)}`);
      continue;
    }
    const sym = OP_MAP[item.op];
    if (sym) {
      const valToUse = item.op === 'eq' || item.op === 'ne' ? padSapAlphaValue(rawVal, meta) : rawVal;
      clauses.push(`${field} ${sym} ${escapeAbapSqlLiteral(valToUse)}`);
    }
  }
  const sep = joinOp === 'OR' ? ' OR ' : ' AND ';
  return clauses.length > 1 && joinOp === 'OR' ? `(${clauses.join(sep)})` : clauses.join(sep);
}
