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

/**
 * Converts user-friendly visual filter rows into a safe ABAP SQL WHERE expression
 * without requiring business users to write SQL syntax or quotes manually.
 */
export function buildWhereFromFilters(
  filters: BizFilterRule[],
  joinOp: 'AND' | 'OR' = 'AND',
): string {
  const clauses: string[] = [];
  for (const item of filters) {
    const field = String(item.field ?? '').trim().toUpperCase();
    if (!field || !SAFE_TABLE_NAME_RE.test(field)) continue;
    const rawVal = String(item.value ?? '').trim();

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
        .map((v) => v.trim())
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
      clauses.push(`${field} ${sym} ${escapeAbapSqlLiteral(rawVal)}`);
    }
  }
  const sep = joinOp === 'OR' ? ' OR ' : ' AND ';
  return clauses.length > 1 && joinOp === 'OR' ? `(${clauses.join(sep)})` : clauses.join(sep);
}
