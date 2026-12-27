import type { TraceSqlExecutor } from './abap-flow-tracer.ts';
import { padSapAlphaValue, SAFE_TABLE_NAME_RE, validateReadOnlySelectSql } from './sap-business-guards.ts';
import type {
  AbapMissingDocDiagnosisResult,
  AbapMissingDocPredicateAudit,
  AbapMissingDocStage,
  AbapMissingDocTargetCandidate,
} from './types.ts';

interface RawStmt {
  text: string;
  startLine: number;
  endLine: number;
}

interface ParsedJoinSpec {
  joinType: 'INNER' | 'LEFT';
  table: string;
  alias?: string;
  onClause: string;
}

interface ParsedDriverSelect {
  stmt: RawStmt;
  baseTable: string;
  baseAlias?: string;
  joins: ParsedJoinSpec[];
  whereClause?: string;
  targetVar?: string;
  inferredKeyField: string;
  suggestedFields: string[];
  priority: number;
}

const KNOWN_TABLE_DOC_KEYS: Record<string, { keyField: string; label: string; rank: number }> = {
  EKKO: { keyField: 'EBELN', label: '采购订单号', rank: 100 },
  EKPO: { keyField: 'EBELN', label: '采购订单号', rank: 95 },
  EKBE: { keyField: 'EBELN', label: '采购订单号', rank: 90 },
  EBAN: { keyField: 'BANFN', label: '采购申请号', rank: 98 },
  VBAK: { keyField: 'VBELN', label: '销售订单号', rank: 100 },
  VBAP: { keyField: 'VBELN', label: '销售订单号', rank: 95 },
  LIKP: { keyField: 'VBELN', label: '交货单号', rank: 98 },
  LIPS: { keyField: 'VBELN', label: '交货单号', rank: 94 },
  VBRK: { keyField: 'VBELN', label: '开票凭证号', rank: 98 },
  VBRP: { keyField: 'VBELN', label: '开票凭证号', rank: 94 },
  MKPF: { keyField: 'MBLNR', label: '物料凭证号', rank: 98 },
  MSEG: { keyField: 'MBLNR', label: '物料凭证号', rank: 95 },
  MATDOC: { keyField: 'MBLNR', label: '物料凭证号', rank: 98 },
  BKPF: { keyField: 'BELNR', label: '会计凭证号', rank: 100 },
  BSEG: { keyField: 'BELNR', label: '会计凭证号', rank: 95 },
  ACDOCA: { keyField: 'BELNR', label: '会计凭证号', rank: 98 },
  RBKP: { keyField: 'BELNR', label: '发票凭证号', rank: 98 },
  RSEG: { keyField: 'BELNR', label: '发票凭证号', rank: 94 },
  AUFK: { keyField: 'AUFNR', label: '订单号', rank: 96 },
  AFKO: { keyField: 'AUFNR', label: '生产订单号', rank: 96 },
  MARA: { keyField: 'MATNR', label: '物料号', rank: 92 },
  MARC: { keyField: 'MATNR', label: '物料号', rank: 90 },
  MARD: { keyField: 'MATNR', label: '物料号', rank: 88 },
  LFA1: { keyField: 'LIFNR', label: '供应商编号', rank: 88 },
  LFB1: { keyField: 'LIFNR', label: '供应商编号', rank: 86 },
  KNA1: { keyField: 'KUNNR', label: '客户编号', rank: 88 },
  KNB1: { keyField: 'KUNNR', label: '客户编号', rank: 86 },
};

const CONFIG_OR_TEXT_TABLE_RE = /^(?:T\d{3}[A-Z0-9]*|DD\d{2}[A-Z0-9]*|MAKT|T100|TCUR[A-Z]*|USR\d+|AGR_[A-Z0-9_]+|WWWDATA|TRDIR)$/i;

const ALPHA_KEY_LENGTHS: Record<string, { fieldName: string; length?: number }> = {
  EBELN: { fieldName: 'EBELN', length: 10 },
  BANFN: { fieldName: 'BANFN', length: 10 },
  VBELN: { fieldName: 'VBELN', length: 10 },
  MBLNR: { fieldName: 'MBLNR', length: 10 },
  BELNR: { fieldName: 'BELNR', length: 10 },
  AUFNR: { fieldName: 'AUFNR', length: 12 },
  MATNR: { fieldName: 'MATNR', length: 18 },
  LIFNR: { fieldName: 'LIFNR', length: 10 },
  KUNNR: { fieldName: 'KUNNR', length: 10 },
  KOSTL: { fieldName: 'KOSTL', length: 10 },
  HKONT: { fieldName: 'HKONT', length: 10 },
};

function stripComment(line: string): string {
  let inSingle = false;
  let inTpl = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === "'" && !inTpl) {
      inSingle = !inSingle;
      continue;
    }
    if (ch === '|' && !inSingle) {
      inTpl = !inTpl;
      continue;
    }
    if (ch === '"' && !inSingle && !inTpl) return line.slice(0, i);
  }
  return line;
}

function splitStatements(sourceText: string): RawStmt[] {
  const lines = (sourceText || '').split(/\r?\n/);
  const out: RawStmt[] = [];
  let buf = '';
  let startLine = 0;

  const flush = (txt: string, s: number, e: number) => {
    const cleaned = txt.replace(/\s+/g, ' ').trim();
    if (cleaned) out.push({ text: cleaned, startLine: s, endLine: e });
  };

  for (let i = 0; i < lines.length; i += 1) {
    const ln = i + 1;
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed || raw.startsWith('*') || trimmed.startsWith('"')) continue;
    const code = stripComment(raw);
    if (!code.trim()) continue;

    let inSingle = false;
    let inTpl = false;
    let segStart = 0;
    for (let j = 0; j < code.length; j += 1) {
      const ch = code[j];
      if (ch === "'" && !inTpl) {
        inSingle = !inSingle;
        continue;
      }
      if (ch === '|' && !inSingle) {
        inTpl = !inTpl;
        continue;
      }
      if (ch === '.' && !inSingle && !inTpl) {
        const piece = code.slice(segStart, j);
        if (!buf.trim()) startLine = ln;
        buf += ' ' + piece;
        flush(buf, startLine, ln);
        buf = '';
        segStart = j + 1;
      }
    }
    const tail = code.slice(segStart);
    if (tail.trim()) {
      if (!buf.trim()) startLine = ln;
      buf += ' ' + tail;
    }
  }
  if (buf.trim()) flush(buf, startLine || lines.length, lines.length);
  return out;
}

function splitLogicalTopLevel(expr: string, kw: 'AND' | 'OR'): string[] {
  const parts: string[] = [];
  let depth = 0;
  let inSingle = false;
  let last = 0;
  const kwLen = kw.length;

  for (let i = 0; i < expr.length; i += 1) {
    const ch = expr[i];
    if (ch === "'") {
      inSingle = !inSingle;
      continue;
    }
    if (inSingle) continue;
    if (ch === '(') {
      depth += 1;
      continue;
    }
    if (ch === ')') {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth === 0) {
      const sub = expr.slice(i, i + kwLen).toUpperCase();
      const prev = i === 0 ? ' ' : expr[i - 1];
      const next = i + kwLen >= expr.length ? ' ' : expr[i + kwLen];
      if (sub === kw && /\s/.test(prev) && /\s/.test(next)) {
        parts.push(expr.slice(last, i).trim());
        last = i + kwLen;
        i += kwLen - 1;
      }
    }
  }
  parts.push(expr.slice(last).trim());
  return parts.filter(Boolean);
}

function padForKey(fieldName: string, rawVal: string): string {
  const trimmed = rawVal.trim();
  const hint = ALPHA_KEY_LENGTHS[fieldName.toUpperCase()];
  if (hint && /^\d+$/.test(trimmed)) {
    return padSapAlphaValue(trimmed, hint);
  }
  return trimmed;
}

function normalizeCompareVal(v: unknown): string {
  const s = String(v ?? '').trim().toUpperCase();
  if (/^0+\d+$/.test(s)) return s.replace(/^0+(?=\d)/, '');
  return s;
}

function parseDriverSelect(st: RawStmt): ParsedDriverSelect | null {
  const clean = st.text;
  if (!/^SELECT\b/i.test(clean) || /^SELECT-OPTIONS\b/i.test(clean)) return null;

  const isSingle = /^SELECT\s+SINGLE\b/i.test(clean);
  const hasFae = /\bFOR\s+ALL\s+ENTRIES\s+IN\b/i.test(clean);

  const mFrom = /\bFROM\s+(.+?)(?=\s+(?:INTO|WHERE|GROUP\s+BY|ORDER\s+BY|UP\s+TO|FOR\s+ALL\s+ENTRIES)\b|$)/i.exec(clean);
  if (!mFrom) return null;
  const fromChunk = mFrom[1].trim();

  const mBase = /^([A-Za-z_\/][A-Za-z0-9_\/]{1,29})(?:\s+AS\s+([A-Za-z0-9_]+))?/i.exec(fromChunk);
  if (!mBase) return null;
  const baseTable = mBase[1].toUpperCase();
  if (!SAFE_TABLE_NAME_RE.test(baseTable)) return null;
  const baseAlias = mBase[2]?.toUpperCase();

  // Parse INNER / LEFT OUTER JOINs in order
  const joins: ParsedJoinSpec[] = [];
  const joinRegex =
    /\b(INNER|LEFT(?:\s+OUTER)?)\s+JOIN\s+([A-Za-z_\/][A-Za-z0-9_\/]{1,29})(?:\s+AS\s+([A-Za-z0-9_]+))?\s+ON\s+(.+?)(?=\s+(?:INNER|LEFT(?:\s+OUTER)?)\s+JOIN\b|$)/gi;
  let jm: RegExpExecArray | null;
  while ((jm = joinRegex.exec(fromChunk)) !== null) {
    const jt = jm[1].toUpperCase().startsWith('LEFT') ? 'LEFT' : 'INNER';
    const jTable = jm[2].toUpperCase();
    const jAlias = jm[3]?.toUpperCase();
    if (SAFE_TABLE_NAME_RE.test(jTable)) {
      joins.push({
        joinType: jt,
        table: jTable,
        ...(jAlias ? { alias: jAlias } : {}),
        onClause: jm[4].trim(),
      });
    }
  }

  const mWhere = /\bWHERE\s+(.+?)(?=\s+(?:INTO\b|GROUP\s+BY\b|ORDER\s+BY\b|UP\s+TO\b)|$)/i.exec(clean);
  const whereClause = mWhere?.[1]?.trim();

  const mInto = /\bINTO\s+(?:CORRESPONDING\s+FIELDS\s+OF\s+)?(?:TABLE\s+)?(?:@DATA\(([A-Za-z0-9_]+)\)|@?([A-Za-z0-9_]+))/i.exec(
    clean,
  );
  const targetVar = (mInto?.[1] || mInto?.[2] || '').toUpperCase() || undefined;

  // Infer best document key field & collect candidate fields belonging to baseTable (never hardcode EBELN!)
  const suggestedFields: string[] = [];
  const pushSuggested = (f: string) => {
    const fu = f.trim().toUpperCase();
    if (fu && SAFE_TABLE_NAME_RE.test(fu) && !suggestedFields.includes(fu)) {
      suggestedFields.push(fu);
    }
  };

  let inferredKeyField = KNOWN_TABLE_DOC_KEYS[baseTable]?.keyField || '';
  if (inferredKeyField) pushSuggested(inferredKeyField);

  if (whereClause) {
    const atomic = splitLogicalTopLevel(whereClause, 'AND');
    for (const cl of atomic) {
      const mCol = /^([A-Za-z0-9_~]+)\s*(?:=|<>|>=|<=|>|<|\bEQ\b|\bNE\b|\bIN\b|\bIS\b)/i.exec(cl.trim());
      if (!mCol) continue;
      const colTok = mCol[1].toUpperCase();
      if (colTok.includes('~')) {
        const [al, fld] = colTok.split('~');
        if (!baseAlias || al === baseAlias || al === baseTable) {
          pushSuggested(fld);
        }
      } else {
        pushSuggested(colTok);
      }
    }
    if (!inferredKeyField) {
      const mSelOpt = /([A-Za-z0-9_~]+)\s+IN\s+@?s_[a-z0-9_]+/i.exec(whereClause);
      if (mSelOpt) {
        const tok = mSelOpt[1].toUpperCase();
        const [al, fld] = tok.includes('~') ? tok.split('~') : ['', tok];
        if (!al || !baseAlias || al === baseAlias || al === baseTable) {
          inferredKeyField = fld;
          pushSuggested(fld);
        }
      }
    }
    if (!inferredKeyField && suggestedFields.length > 0) {
      inferredKeyField = suggestedFields[0];
    }
  }

  let priority = KNOWN_TABLE_DOC_KEYS[baseTable]?.rank ?? (/^(Z|Y)/i.test(baseTable) ? 85 : 50);
  if (!isSingle) priority += 30;
  if (!hasFae) priority += 20;
  if (CONFIG_OR_TEXT_TABLE_RE.test(baseTable)) priority -= 70;

  return {
    stmt: st,
    baseTable,
    ...(baseAlias ? { baseAlias } : {}),
    joins,
    ...(whereClause ? { whereClause } : {}),
    ...(targetVar ? { targetVar } : {}),
    inferredKeyField,
    suggestedFields,
    priority,
  };
}

/**
 * Synchronously extracts candidate primary tables & lookup fields from ABAP source
 * so the Missing-Document Funnel UI can populate its target selector immediately.
 */
export function detectMissingDocTargets(sourceText: string): AbapMissingDocTargetCandidate[] {
  const stmts = splitStatements(sourceText);
  const parsed: ParsedDriverSelect[] = [];
  for (const st of stmts) {
    const p = parseDriverSelect(st);
    if (p) parsed.push(p);
  }
  parsed.sort((a, b) => b.priority - a.priority || a.stmt.startLine - b.stmt.startLine);

  const seen = new Set<string>();
  const out: AbapMissingDocTargetCandidate[] = [];
  for (const p of parsed) {
    if (seen.has(p.baseTable)) continue;
    seen.add(p.baseTable);
    const knownLabel = KNOWN_TABLE_DOC_KEYS[p.baseTable]?.label;
    out.push({
      baseTable: p.baseTable,
      keyField: p.inferredKeyField,
      label: knownLabel ? `${p.baseTable} (${knownLabel})` : p.baseTable,
      selectLine: p.stmt.startLine,
      ...(p.suggestedFields.length > 0 ? { suggestedFields: p.suggestedFields } : {}),
    });
    if (out.length >= 6) break;
  }
  return out;
}

function getFieldFromCombinedRow(row: Record<string, unknown>, colExpr: string): unknown {
  const clean = colExpr.trim().toUpperCase();
  if (clean in row) return row[clean];
  const bare = clean.includes('~')
    ? clean.split('~')[1]
    : clean.includes('-')
      ? clean.split('-')[1]
      : clean;
  if (bare in row) return row[bare];
  const matchedKey = Object.keys(row).find((k) => k.toUpperCase() === bare || k.toUpperCase().endsWith(`~${bare}`));
  return matchedKey ? row[matchedKey] : '';
}

function resolveExpectedRhs(
  rhsRaw: string,
  inputs: Record<string, string>,
  ranges: Record<string, string[]>,
  sampleRow?: Record<string, unknown>,
): { kind: 'literal' | 'param' | 'range' | 'field'; value: string; rangeValues?: string[]; display: string } {
  const rhs = rhsRaw.trim();
  if (rhs.startsWith("'") && rhs.endsWith("'")) {
    const v = rhs.slice(1, -1).replace(/''/g, "'");
    return { kind: 'literal', value: v, display: v === '' ? "'' (空)" : `'${v}'` };
  }
  const cleanVar = rhs.replace(/^@/, '').toUpperCase();
  if (cleanVar === 'ABAP_TRUE') return { kind: 'literal', value: 'X', display: "'X'" };
  if (cleanVar === 'ABAP_FALSE' || cleanVar === 'SPACE') return { kind: 'literal', value: '', display: "'' (空)" };
  if (cleanVar === 'SY-DATUM') {
    const d = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    return { kind: 'literal', value: d, display: `'${d}' (sy-datum)` };
  }
  if (cleanVar in ranges) {
    const rv = ranges[cleanVar];
    return {
      kind: 'range',
      value: rv[0] ?? '',
      rangeValues: rv,
      display: rv.length === 0 ? `${cleanVar} (未限制)` : `${cleanVar} [${rv.join(', ')}]`,
    };
  }
  if (cleanVar in inputs) {
    const iv = inputs[cleanVar];
    return {
      kind: 'param',
      value: iv,
      display: `${cleanVar} = '${iv}'`,
    };
  }
  if (sampleRow && (cleanVar.includes('-') || cleanVar.includes('~'))) {
    const fv = String(getFieldFromCombinedRow(sampleRow, cleanVar) ?? '').trim();
    return { kind: 'field', value: fv, display: `${cleanVar} ('${fv}')` };
  }
  if (/^-?\d+(?:\.\d+)?$/.test(rhs)) {
    return { kind: 'literal', value: rhs, display: rhs };
  }
  return { kind: 'param', value: '', display: `${cleanVar} (未传值)` };
}

function evaluateRowAgainstAtomicClause(
  clause: string,
  row: Record<string, unknown>,
  inputs: Record<string, string>,
  ranges: Record<string, string[]>,
): { matched: boolean; columnExpr: string; operator: string; expectedDisplay: string; actualVal: string; note?: string } {
  const c = clause.trim().replace(/^\(+|\)+$/g, '').trim();

  // OR compound inside parentheses: e.g. ( bsart = 'NB' OR bsart = 'ZNB' )
  const orSubs = splitLogicalTopLevel(c, 'OR');
  if (orSubs.length > 1) {
    const evals = orSubs.map((s) => evaluateRowAgainstAtomicClause(s, row, inputs, ranges));
    const hit = evals.find((e) => e.matched);
    return {
      matched: Boolean(hit),
      columnExpr: evals[0].columnExpr,
      operator: 'OR',
      expectedDisplay: orSubs.join(' OR '),
      actualVal: evals[0].actualVal,
    };
  }

  // IS NOT INITIAL / IS INITIAL
  const mNotInit = /^([A-Za-z0-9_~\-]+)\s+IS\s+NOT\s+INITIAL$/i.exec(c);
  if (mNotInit) {
    const actual = String(getFieldFromCombinedRow(row, mNotInit[1]) ?? '').trim();
    const ok = actual !== '' && actual !== '0' && actual !== '00000000';
    return {
      matched: ok,
      columnExpr: mNotInit[1],
      operator: 'IS NOT INITIAL',
      expectedDisplay: '非空',
      actualVal: actual === '' ? "'' (空)" : `'${actual}'`,
    };
  }
  const mInit = /^([A-Za-z0-9_~\-]+)\s+IS\s+INITIAL$/i.exec(c);
  if (mInit) {
    const actual = String(getFieldFromCombinedRow(row, mInit[1]) ?? '').trim();
    const ok = actual === '' || actual === '0' || actual === '00000000';
    return {
      matched: ok,
      columnExpr: mInit[1],
      operator: 'IS INITIAL',
      expectedDisplay: '为空',
      actualVal: actual === '' ? "'' (空)" : `'${actual}'`,
    };
  }

  // col [NOT] IN @s_opt / col IN ( 'A', 'B' )
  const mInList = /^([A-Za-z0-9_~\-]+)\s+(NOT\s+)?IN\s*\(([^)]+)\)$/i.exec(c);
  if (mInList) {
    const col = mInList[1];
    const isNot = Boolean(mInList[2]);
    const listVals = [...mInList[3].matchAll(/'([^']*)'/g)].map((m) => m[1]);
    const actual = String(getFieldFromCombinedRow(row, col) ?? '').trim();
    const inSet = listVals.some((lv) => normalizeCompareVal(lv) === normalizeCompareVal(actual));
    const matched = isNot ? !inSet : inSet;
    return {
      matched,
      columnExpr: col,
      operator: isNot ? 'NOT IN' : 'IN',
      expectedDisplay: `(${listVals.map((v) => `'${v}'`).join(', ')})`,
      actualVal: actual === '' ? "'' (空)" : `'${actual}'`,
    };
  }

  const mInRange = /^([A-Za-z0-9_~\-]+)\s+IN\s+@?([A-Za-z0-9_]+)$/i.exec(c);
  if (mInRange) {
    const col = mInRange[1];
    const rangeName = mInRange[2].toUpperCase();
    const rVals = ranges[rangeName] ?? (inputs[rangeName] ? [inputs[rangeName]] : []);
    const cleanVals = rVals.map((v) => v.trim()).filter(Boolean);
    const actual = String(getFieldFromCombinedRow(row, col) ?? '').trim();
    if (cleanVals.length === 0) {
      return {
        matched: true,
        columnExpr: col,
        operator: 'IN',
        expectedDisplay: `${rangeName} (空=不限制)`,
        actualVal: actual === '' ? "'' (空)" : `'${actual}'`,
      };
    }
    const matched = cleanVals.some((v) => normalizeCompareVal(v) === normalizeCompareVal(actual));
    return {
      matched,
      columnExpr: col,
      operator: 'IN',
      expectedDisplay: `${rangeName} [${cleanVals.join(', ')}]`,
      actualVal: actual === '' ? "'' (空)" : `'${actual}'`,
    };
  }

  // Binary comparison: col = / <> / > / < / >= / <= / EQ / NE rhs
  const mBin = /^([A-Za-z0-9_~\-]+)\s*(=|<>|>=|<=|>|<|\bEQ\b|\bNE\b|\bGT\b|\bLT\b|\bGE\b|\bLE\b)\s*(.+)$/i.exec(c);
  if (mBin) {
    const col = mBin[1];
    const op = mBin[2].toUpperCase();
    const rhsInfo = resolveExpectedRhs(mBin[3], inputs, ranges, row);
    const actual = String(getFieldFromCombinedRow(row, col) ?? '').trim();
    const normA = normalizeCompareVal(actual);
    const normE = normalizeCompareVal(rhsInfo.value);

    let matched = true;
    if (op === '=' || op === 'EQ') matched = normA === normE;
    else if (op === '<>' || op === 'NE') matched = normA !== normE;
    else if (op === '>' || op === 'GT') matched = Number(actual) > Number(rhsInfo.value);
    else if (op === '<' || op === 'LT') matched = Number(actual) < Number(rhsInfo.value);
    else if (op === '>=' || op === 'GE') matched = Number(actual) >= Number(rhsInfo.value);
    else if (op === '<=' || op === 'LE') matched = Number(actual) <= Number(rhsInfo.value);

    return {
      matched,
      columnExpr: col,
      operator: op,
      expectedDisplay: rhsInfo.display,
      actualVal: actual === '' ? "'' (空)" : `'${actual}'`,
    };
  }

  return {
    matched: true,
    columnExpr: c.slice(0, 28),
    operator: 'EXPR',
    expectedDisplay: c,
    actualVal: '-',
    note: '复杂表达式未拦截',
  };
}

function mergeRowWithAlias(
  target: Record<string, unknown>,
  src: Record<string, unknown>,
  alias?: string,
  overwriteBare = false,
): Record<string, unknown> {
  const next = { ...target };
  for (const [k, v] of Object.entries(src)) {
    const ku = k.toUpperCase();
    if (alias) next[`${alias.toUpperCase()}~${ku}`] = v;
    if (overwriteBare || !(ku in next)) next[ku] = v;
  }
  return next;
}

function cleanSampleRow(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (k.includes('~') || k === 'MANDT' || k === 'CLIENT') continue;
    out[k] = v;
    if (Object.keys(out).length >= 10) break;
  }
  return out;
}

/**
 * Funnel Elimination Diagnostics ("Why wasn't this document returned by the report?"):
 * Tests a specific document number stage-by-stage against the ABAP program's base table,
 * INNER/LEFT JOINs, individual WHERE predicates, and post-SELECT DELETE/CHECK/rule-lookup filters.
 */
export async function diagnoseAbapMissingDoc(
  sourceText: string,
  options: {
    docValue: string;
    inputs?: Record<string, string>;
    querySql: TraceSqlExecutor;
    objectName?: string;
    serverName?: string;
    isDemo?: boolean;
    baseTable?: string;
    keyField?: string;
  },
): Promise<AbapMissingDocDiagnosisResult> {
  const startedAt = Date.now();
  const objectName = options.objectName?.trim() || 'PROGRAM';
  const rawDoc = String(options.docValue ?? '').trim().toUpperCase();
  if (!rawDoc) {
    throw new Error('请输入要排查的单号或主键值');
  }
  if (/[';]/.test(rawDoc)) {
    throw new Error('单号中不能包含单引号或分号');
  }

  const stmts = splitStatements(sourceText);
  const allDriverSelects = stmts.map(parseDriverSelect).filter((x): x is ParsedDriverSelect => x !== null);
  allDriverSelects.sort((a, b) => b.priority - a.priority || a.stmt.startLine - b.stmt.startLine);

  const candidates = detectMissingDocTargets(sourceText);

  if (allDriverSelects.length === 0) {
    return {
      objectName,
      ...(options.serverName ? { serverName: options.serverName } : {}),
      ...(options.isDemo ? { isDemo: true } : {}),
      docValue: rawDoc,
      paddedDocValue: rawDoc,
      baseTable: options.baseTable || '-',
      keyField: options.keyField || '-',
      verdict: 'no_select_found',
      headline: '当前源码中未检测到可排查的 SELECT 数据查询语句',
      explanation: '若当前查看的是 TOP/SEL 定义文件，请先切换到「合并逻辑」或包含查询的 F01 文件。',
      candidates: [],
      stages: [],
      queriesExecuted: 0,
      durationMs: Date.now() - startedAt,
      diagnosedAt: new Date().toISOString(),
    };
  }

  const chosenDriver =
    (options.baseTable
      ? allDriverSelects.find((d) => d.baseTable === options.baseTable!.trim().toUpperCase())
      : undefined) ?? allDriverSelects[0];

  const baseTable = (options.baseTable?.trim() || chosenDriver.baseTable).toUpperCase();
  const keyField = (options.keyField?.trim() || chosenDriver.inferredKeyField).toUpperCase();
  if (!keyField || !SAFE_TABLE_NAME_RE.test(keyField)) {
    throw new Error(`未能自动推断主表 ${baseTable} 的核对字段，请在「字段」框中填入要排查的字段名`);
  }
  const paddedDoc = padForKey(keyField, rawDoc);

  // Normalize screen inputs & SELECT-OPTIONS ranges
  const cleanInputs: Record<string, string> = {};
  const ranges: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(options.inputs ?? {})) {
    const ku = k.trim().toUpperCase();
    const sv = String(v ?? '').trim();
    cleanInputs[ku] = sv;
    if (ku.startsWith('S_')) {
      ranges[ku] = sv
        ? sv
            .split(/[,;\s]+/)
            .map((x) => x.trim())
            .filter(Boolean)
        : [];
    }
  }

  let queriesExecuted = 0;
  const runReadSql = async (sql: string, maxRows = 10) => {
    validateReadOnlySelectSql(sql, { maxRows });
    queriesExecuted += 1;
    return options.querySql(sql, maxRows);
  };

  const stages: AbapMissingDocStage[] = [];
  let seq = 0;
  let eliminatedStageId: string | undefined;
  let eliminatedLine: number | undefined;
  let eliminationHeadline = '';
  let eliminationExplanation = '';

  // ── Stage 1: Base Table Existence Check ───────────────────────────────────
  const escDoc = paddedDoc.replace(/'/g, "''");
  const baseWhere = `${keyField} = '${escDoc}'`;
  const baseRes = await runReadSql(`SELECT * FROM ${baseTable} WHERE ${baseWhere}`, 10);
  const baseRows = baseRes.rows ?? [];

  const stage1Id = `stage-${++seq}`;
  if (baseRows.length === 0) {
    eliminatedStageId = stage1Id;
    eliminatedLine = chosenDriver.stmt.startLine;
    eliminationHeadline = `在第 1 关淘汰：主表 ${baseTable} 中不存在 ${keyField} = '${paddedDoc}'`;
    eliminationExplanation = `直接查询主表 ${baseTable} 返回 0 行。请确认单号拼写、当前连接系统 (${options.serverName || '当前环境'}) 或 Client 是否正确。`;
    stages.push({
      id: stage1Id,
      seq,
      kind: 'base_table',
      title: `主表存在性核对 · ${baseTable}`,
      tableName: baseTable,
      whereHint: baseWhere,
      startLine: chosenDriver.stmt.startLine,
      endLine: chosenDriver.stmt.endLine,
      status: 'eliminated',
      survivingCount: 0,
      summary: `${baseTable} 中查无 ${keyField} = '${paddedDoc}' (0 行)`,
    });
    return {
      objectName,
      ...(options.serverName ? { serverName: options.serverName } : {}),
      ...(options.isDemo ? { isDemo: true } : {}),
      docValue: rawDoc,
      paddedDocValue: paddedDoc,
      baseTable,
      keyField,
      verdict: 'eliminated',
      headline: eliminationHeadline,
      explanation: eliminationExplanation,
      eliminatedStageId,
      eliminatedLine,
      candidates,
      stages,
      queriesExecuted,
      durationMs: Date.now() - startedAt,
      diagnosedAt: new Date().toISOString(),
    };
  }

  stages.push({
    id: stage1Id,
    seq,
    kind: 'base_table',
    title: `主表存在性核对 · ${baseTable}`,
    tableName: baseTable,
    whereHint: baseWhere,
    startLine: chosenDriver.stmt.startLine,
    endLine: chosenDriver.stmt.endLine,
    status: 'pass',
    survivingCount: baseRows.length,
    summary: `主表存在记录，命中 ${baseRows.length} 行 (${keyField} = '${paddedDoc}')`,
    sampleRow: cleanSampleRow(baseRows[0]),
  });

  // Initialize combined rows with base alias
  let combinedRows: Array<Record<string, unknown>> = baseRows.map((r) =>
    mergeRowWithAlias({}, r, chosenDriver.baseAlias, true),
  );

  // ── Stage 2: JOIN Table Connectivity Check ────────────────────────────────
  for (const j of chosenDriver.joins) {
    const jStageId = `stage-${++seq}`;
    const onClauses = splitLogicalTopLevel(j.onClause, 'AND');
    const boundWh: string[] = [];

    for (const oc of onClauses) {
      const mEq = /^([A-Za-z0-9_~]+)\s*=\s*([A-Za-z0-9_~@']+)$/i.exec(oc.trim());
      if (!mEq) continue;
      const lhs = mEq[1];
      const rhs = mEq[2];
      const jPrefix = j.alias ? `${j.alias.toUpperCase()}~` : `${j.table}~`;
      const lhsIsJoin = lhs.toUpperCase().startsWith(jPrefix) || (!lhs.includes('~') && rhs.includes('~'));
      const rhsIsJoin = rhs.toUpperCase().startsWith(jPrefix);

      if (lhsIsJoin && !rhsIsJoin) {
        const jCol = lhs.includes('~') ? lhs.split('~')[1] : lhs;
        const val = rhs.startsWith("'")
          ? rhs.slice(1, -1)
          : rhs.startsWith('@')
            ? cleanInputs[rhs.slice(1).toUpperCase()] ?? ''
            : String(getFieldFromCombinedRow(combinedRows[0], rhs) ?? '').trim();
        boundWh.push(`${jCol} = '${padForKey(jCol, val).replace(/'/g, "''")}'`);
      } else if (rhsIsJoin && !lhsIsJoin) {
        const jCol = rhs.includes('~') ? rhs.split('~')[1] : rhs;
        const val = lhs.startsWith("'")
          ? lhs.slice(1, -1)
          : lhs.startsWith('@')
            ? cleanInputs[lhs.slice(1).toUpperCase()] ?? ''
            : String(getFieldFromCombinedRow(combinedRows[0], lhs) ?? '').trim();
        boundWh.push(`${jCol} = '${padForKey(jCol, val).replace(/'/g, "''")}'`);
      }
    }

    const jWhere = boundWh.length > 0 ? boundWh.join(' AND ') : baseWhere;
    const jRes = await runReadSql(`SELECT * FROM ${j.table} WHERE ${jWhere}`, 15);
    const jRows = jRes.rows ?? [];

    if (jRows.length === 0 && j.joinType === 'INNER') {
      if (!eliminatedStageId) {
        eliminatedStageId = jStageId;
        eliminatedLine = chosenDriver.stmt.startLine;
        eliminationHeadline = `在第 ${seq} 关淘汰：INNER JOIN ${j.table} 无匹配关联记录`;
        eliminationExplanation = `主表 ${baseTable} 存在该单据，但关联表 ${j.table} 按条件 (${jWhere}) 查出 0 行，INNER JOIN 导致整单被丢弃。`;
      }
      stages.push({
        id: jStageId,
        seq,
        kind: 'join_table',
        title: `关联表连接 · INNER JOIN ${j.table}`,
        tableName: j.table,
        whereHint: jWhere,
        startLine: chosenDriver.stmt.startLine,
        endLine: chosenDriver.stmt.endLine,
        status: 'eliminated',
        survivingCount: 0,
        summary: `关联表 ${j.table} (${jWhere}) 无记录，INNER JOIN 在此断开`,
      });
    } else if (jRows.length === 0 && j.joinType === 'LEFT') {
      stages.push({
        id: jStageId,
        seq,
        kind: 'join_table',
        title: `关联表连接 · LEFT JOIN ${j.table}`,
        tableName: j.table,
        whereHint: jWhere,
        startLine: chosenDriver.stmt.startLine,
        endLine: chosenDriver.stmt.endLine,
        status: 'pass',
        survivingCount: combinedRows.length,
        summary: `${j.table} 无关联行（LEFT JOIN 保留主表行，右表字段置空）`,
      });
    } else {
      // Cross-merge base row(s) with matched join rows
      const expanded: Array<Record<string, unknown>> = [];
      for (const baseR of combinedRows.slice(0, 3)) {
        for (const jr of jRows) {
          expanded.push(mergeRowWithAlias(baseR, jr, j.alias, false));
        }
      }
      combinedRows = expanded;
      stages.push({
        id: jStageId,
        seq,
        kind: 'join_table',
        title: `关联表连接 · ${j.joinType} JOIN ${j.table}`,
        tableName: j.table,
        whereHint: jWhere,
        startLine: chosenDriver.stmt.startLine,
        endLine: chosenDriver.stmt.endLine,
        status: 'pass',
        survivingCount: jRows.length,
        summary: `${j.table} 命中 ${jRows.length} 行关联记录`,
        sampleRow: cleanSampleRow(jRows[0]),
      });
    }
  }

  // ── Stage 3: Predicate-by-Predicate WHERE Clause Audit ────────────────────
  let survivingAfterWhere = combinedRows;
  if (chosenDriver.whereClause) {
    const wStageId = `stage-${++seq}`;
    if (eliminatedStageId) {
      stages.push({
        id: wStageId,
        seq,
        kind: 'where_audit',
        title: `SELECT WHERE 条件逐项核对`,
        startLine: chosenDriver.stmt.startLine,
        endLine: chosenDriver.stmt.endLine,
        status: 'skipped',
        summary: '前序关联表已无记录，跳过 WHERE 核对',
      });
    } else {
      const atomicClauses = splitLogicalTopLevel(chosenDriver.whereClause, 'AND');
      const predicates: AbapMissingDocPredicateAudit[] = [];

      for (const cl of atomicClauses) {
        const rowEvals = combinedRows.map((r) => evaluateRowAgainstAtomicClause(cl, r, cleanInputs, ranges));
        const anyMatched = rowEvals.some((e) => e.matched);
        const distinctActuals = [...new Set(rowEvals.map((e) => e.actualVal))];
        predicates.push({
          rawClause: cl,
          columnExpr: rowEvals[0].columnExpr,
          operator: rowEvals[0].operator,
          expectedDisplay: rowEvals[0].expectedDisplay,
          actualDisplay: distinctActuals.slice(0, 3).join(' / '),
          matched: anyMatched,
          ...(rowEvals[0].note ? { note: rowEvals[0].note } : {}),
        });
      }

      // Also compute rows that satisfy ALL predicates simultaneously!
      survivingAfterWhere = combinedRows.filter((r) =>
        atomicClauses.every((cl) => evaluateRowAgainstAtomicClause(cl, r, cleanInputs, ranges).matched),
      );

      const failedPreds = predicates.filter((p) => !p.matched);
      if (failedPreds.length > 0 || survivingAfterWhere.length === 0) {
        eliminatedStageId = wStageId;
        eliminatedLine = chosenDriver.stmt.startLine;
        if (failedPreds.length > 0) {
          const firstF = failedPreds[0];
          eliminationHeadline = `在第 ${seq} 关（L${chosenDriver.stmt.startLine} SELECT WHERE）被过滤：${firstF.columnExpr} 实库值为 ${firstF.actualDisplay}，不满足 ${firstF.operator} ${firstF.expectedDisplay}`;
          eliminationExplanation =
            failedPreds.length > 1
              ? `共发现 ${failedPreds.length} 个 WHERE 条件不匹配：${failedPreds.map((f) => `${f.columnExpr} (实库 ${f.actualDisplay} vs 要求 ${f.expectedDisplay})`).join('；')}。`
              : `条件「${firstF.rawClause}」要求 ${firstF.expectedDisplay}，但该单实库当前值为 ${firstF.actualDisplay}。`;
        } else {
          eliminationHeadline = `在第 ${seq} 关（L${chosenDriver.stmt.startLine} SELECT WHERE）被过滤：多行明细无同一行同时满足全部条件`;
          eliminationExplanation = `单独看每个条件虽有部分行满足，但没有任何同一条明细行同时满足全部 ${atomicClauses.length} 个 WHERE 条件。`;
        }

        stages.push({
          id: wStageId,
          seq,
          kind: 'where_audit',
          title: `SELECT WHERE 条件逐项核对`,
          startLine: chosenDriver.stmt.startLine,
          endLine: chosenDriver.stmt.endLine,
          status: 'eliminated',
          survivingCount: 0,
          summary:
            failedPreds.length > 0
              ? `${failedPreds.length} 项条件不匹配（${failedPreds.map((f) => f.columnExpr).join(', ')}）`
              : '没有任何单行同时满足全部组合条件',
          predicates,
        });
      } else {
        stages.push({
          id: wStageId,
          seq,
          kind: 'where_audit',
          title: `SELECT WHERE 条件逐项核对`,
          startLine: chosenDriver.stmt.startLine,
          endLine: chosenDriver.stmt.endLine,
          status: 'pass',
          survivingCount: survivingAfterWhere.length,
          summary: `全部 ${predicates.length} 项 WHERE 条件均匹配，存活 ${survivingAfterWhere.length} 行`,
          predicates,
        });
      }
    }
  }

  // ── Stage 4: Post-SELECT Code Filters (DELETE WHERE / CHECK / Dependent Table Checks / Auth) ──
  const probeRows = survivingAfterWhere.length > 0 ? survivingAfterWhere : combinedRows;
  if (probeRows.length > 0) {
    // Map subroutine formal parameters (e.g. PERFORM frm_check_vendor USING ls_po-lifnr p_bukrs)
    // to actual document fields so checks inside FORMs evaluate against real DB columns!
    const formParamBindings = new Map<string, string>();
    const formDefs = new Map<string, string[]>();
    for (const st of stmts) {
      const mForm = /^FORM\s+([A-Za-z0-9_\/]+)\s+(.+)$/i.exec(st.text);
      if (mForm) {
        const mUsing = /\b(?:USING|CHANGING)\s+(.+)$/i.exec(mForm[2]);
        if (mUsing) {
          const toks = mUsing[1].split(/\s+/);
          const fParams: string[] = [];
          for (let i = 0; i < toks.length; i += 1) {
            const tk = toks[i].toUpperCase();
            if (tk === 'USING' || tk === 'CHANGING' || tk === 'VALUE') continue;
            if (tk === 'TYPE' || tk === 'LIKE') {
              i += 1;
              continue;
            }
            const clean = tk.replace(/^[()]+|[()]+$/g, '');
            if (/^[A-Z_][A-Z0-9_]*$/.test(clean)) fParams.push(clean);
          }
          formDefs.set(mForm[1].toUpperCase(), fParams);
        }
      }
    }
    for (const st of stmts) {
      const mPerf = /^PERFORM\s+([A-Za-z0-9_\/]+)\s+(.+)$/i.exec(st.text);
      if (mPerf) {
        const fParams = formDefs.get(mPerf[1].toUpperCase());
        const mUsing = /\b(?:USING|CHANGING)\s+(.+)$/i.exec(mPerf[2]);
        if (fParams && mUsing) {
          const actuals = mUsing[1].replace(/\bCHANGING\b/gi, ' ').trim().split(/\s+/).filter(Boolean);
          fParams.forEach((fp, idx) => {
            if (actuals[idx]) formParamBindings.set(fp, actuals[idx]);
          });
        }
      }
    }

    for (let idx = 0; idx < stmts.length; idx += 1) {
      const st = stmts[idx];
      if (st.startLine === chosenDriver.stmt.startLine) continue;
      const t = st.text;

      // 4A. DELETE <itab> WHERE <cond> (excludes internal screen/UI tables)
      const mDelWhere = /^DELETE\s+([A-Za-z0-9_]+)\s+WHERE\s+(.+)$/i.exec(t);
      if (mDelWhere && !/^FROM$/i.test(mDelWhere[1]) && !/SCREEN|FCAT|FIELDCAT/i.test(mDelWhere[1])) {
        const delCond = mDelWhere[2].trim();
        const delClauses = splitLogicalTopLevel(delCond, 'AND');
        const keptRows = probeRows.filter(
          (r) => !delClauses.every((cl) => evaluateRowAgainstAtomicClause(cl, r, cleanInputs, ranges).matched),
        );
        const allDeleted = keptRows.length === 0;
        const pStageId = `stage-${++seq}`;
        const status: AbapMissingDocStage['status'] = allDeleted
          ? eliminatedStageId
            ? 'post_warning'
            : 'eliminated'
          : 'pass';
        if (allDeleted && !eliminatedStageId) {
          eliminatedStageId = pStageId;
          eliminatedLine = st.startLine;
          eliminationHeadline = `在第 ${seq} 关（L${st.startLine} DELETE WHERE）被剔除：满足删除条件「${delCond}」`;
          eliminationExplanation = `单据虽然能被 SELECT 查出，但在第 ${st.startLine} 行被语句「${t}」从结果内表中删除。`;
        }
        stages.push({
          id: pStageId,
          seq,
          kind: 'post_filter',
          title: `内表清理 · DELETE ${mDelWhere[1].toUpperCase()} WHERE`,
          startLine: st.startLine,
          endLine: st.endLine,
          status,
          survivingCount: keptRows.length,
          summary: allDeleted
            ? `命中删除条件 (${delCond})，记录在此被剔除`
            : `未命中删除条件 (${delCond})，保留 ${keptRows.length} 行`,
        });
        continue;
      }

      // 4B. CHECK <cond> inside business logic (skipping screen/UI checks)
      const mCheck = /^CHECK\s+(.+)$/i.exec(t);
      if (mCheck && !/\bscreen-|p_r\d\b/i.test(mCheck[1])) {
        const chkCond = mCheck[1].trim();
        const chkClauses = splitLogicalTopLevel(chkCond, 'AND');
        const predicates = chkClauses.map((cl) => {
          const ev = evaluateRowAgainstAtomicClause(cl, probeRows[0], cleanInputs, ranges);
          return {
            rawClause: cl,
            columnExpr: ev.columnExpr,
            operator: ev.operator,
            expectedDisplay: ev.expectedDisplay,
            actualDisplay: ev.actualVal,
            matched: ev.matched,
          };
        });
        const passed = predicates.every((p) => p.matched);
        const pStageId = `stage-${++seq}`;
        const status: AbapMissingDocStage['status'] = !passed
          ? eliminatedStageId
            ? 'post_warning'
            : 'eliminated'
          : 'pass';
        if (!passed && !eliminatedStageId) {
          const f0 = predicates.find((p) => !p.matched)!;
          eliminatedStageId = pStageId;
          eliminatedLine = st.startLine;
          eliminationHeadline = `在第 ${seq} 关（L${st.startLine} CHECK）被跳过：${f0.columnExpr} 实库值为 ${f0.actualDisplay}，不满足 ${f0.expectedDisplay}`;
          eliminationExplanation = `单据通过了主查询，但在第 ${st.startLine} 行「CHECK ${chkCond}」不满足被直接跳过。`;
        }
        stages.push({
          id: pStageId,
          seq,
          kind: 'post_filter',
          title: `后置放行条件 · CHECK`,
          startLine: st.startLine,
          endLine: st.endLine,
          status,
          survivingCount: passed ? probeRows.length : 0,
          summary: passed ? `满足 CHECK (${chkCond})` : `不满足 CHECK (${chkCond})，记录被跳过`,
          predicates,
        });
        continue;
      }

      // 4C. Secondary validation SELECT (e.g. ZMM_VERIFY_RULE / LFA1+LFB1) followed by sy-subrc <> 0 rejection
      if (/^SELECT\b/i.test(t) && !/^SELECT-OPTIONS\b/i.test(t)) {
        const nextStmt = stmts[idx + 1]?.text ?? '';
        const nextNextStmt = stmts[idx + 2]?.text ?? '';
        const isRejectionGuard =
          /^IF\s+sy-subrc\s*(?:<>|NE)\s*0\b/i.test(nextStmt) &&
          /\b(?:MESSAGE\s+[EAX]\d{3}|MESSAGE\b.*\bTYPE\s+'?[EAX]'?|RAISE\s+EXCEPTION|(?:CONTINUE|DELETE|EXIT|RETURN)\b)/i.test(
            `${nextStmt} ${nextNextStmt}`,
          );
        const subParsed = parseDriverSelect(st);
        if (isRejectionGuard && subParsed && queriesExecuted < 12) {
          // Bind sub-SELECT WHERE & ON clauses using probeRows[0] + formParamBindings + cleanInputs
          const resolveSubToken = (rawTok: string): string => {
            const clean = rawTok.trim().replace(/^@/, '');
            if (clean.startsWith("'") && clean.endsWith("'")) return clean.slice(1, -1);
            const up = clean.toUpperCase();
            if (up in cleanInputs) return cleanInputs[up];
            const mappedActual = formParamBindings.get(up);
            if (mappedActual) {
              const mUp = mappedActual.toUpperCase();
              if (mUp in cleanInputs) return cleanInputs[mUp];
              return String(getFieldFromCombinedRow(probeRows[0], mappedActual) ?? '').trim();
            }
            return String(getFieldFromCombinedRow(probeRows[0], clean) ?? '').trim();
          };

          const mFromSub = /\bFROM\s+(.+?)(?=\s+(?:INTO|WHERE|GROUP\s+BY|ORDER\s+BY|UP\s+TO|FOR\s+ALL\s+ENTRIES)\b|$)/i.exec(t);
          if (mFromSub && subParsed.whereClause) {
            const boundFrom = mFromSub[1].replace(
              /([A-Za-z0-9_~]+)\s*=\s*@?([A-Za-z0-9_\-]+)/gi,
              (full, lhs: string, rhs: string) => {
                if (rhs.includes('~')) return full; // table join condition like a~lifnr = b~lifnr
                const col = lhs.includes('~') ? lhs.split('~')[1] : lhs;
                const v = padForKey(col, resolveSubToken(rhs)).replace(/'/g, "''");
                return `${lhs} = '${v}'`;
              },
            );
            const subWhParts = splitLogicalTopLevel(subParsed.whereClause, 'AND').map((cl) => {
              const mEq = /^([A-Za-z0-9_~]+)\s*=\s*(.+)$/.exec(cl.trim());
              if (!mEq) return cl.trim();
              const lhs = mEq[1];
              const col = lhs.includes('~') ? lhs.split('~')[1] : lhs;
              const v = padForKey(col, resolveSubToken(mEq[2])).replace(/'/g, "''");
              return `${lhs} = '${v}'`;
            });
            const subWhereSql = subWhParts.join(' AND ');
            const subSql = `SELECT * FROM ${boundFrom} WHERE ${subWhereSql}`;
            try {
              const subRes = await runReadSql(subSql, 3);
              const subRows = subRes.rows ?? [];
              // Also check if IF condition checks an extra empty field like "OR ls_vendor-akont IS INITIAL"
              const mExtraInit = /\bOR\s+[A-Za-z0-9_]+-([A-Za-z0-9_]+)\s+IS\s+INITIAL\b/i.exec(nextStmt);
              const extraField = mExtraInit?.[1]?.toUpperCase();
              const extraEmpty =
                subRows.length > 0 &&
                Boolean(extraField && String(getFieldFromCombinedRow(subRows[0], extraField) ?? '').trim() === '');

              const failedSub = subRows.length === 0 || extraEmpty;
              const pStageId = `stage-${++seq}`;
              const status: AbapMissingDocStage['status'] = failedSub
                ? eliminatedStageId
                  ? 'post_warning'
                  : 'eliminated'
                : 'pass';

              const failDetail =
                subRows.length === 0
                  ? `关联核对表 ${subParsed.baseTable} (${subWhereSql}) 查无记录 (0 行)`
                  : `关联表 ${subParsed.baseTable} 虽有记录，但关键字段 ${extraField} 为空`;

              if (failedSub && !eliminatedStageId) {
                eliminatedStageId = pStageId;
                eliminatedLine = stmts[idx + 1]?.startLine ?? st.startLine;
                eliminationHeadline = `在第 ${seq} 关（L${eliminatedLine} 关联校验 ${subParsed.baseTable}）被拦截：${failDetail}`;
                eliminationExplanation = `单据已通过主查询进入后续处理，但在校验表 ${subParsed.baseTable} 时不满足条件（${nextNextStmt}）。`;
              }

              stages.push({
                id: pStageId,
                seq,
                kind: 'post_filter',
                title: `后置关联表校验 · ${subParsed.baseTable}`,
                tableName: subParsed.baseTable,
                whereHint: subWhereSql,
                startLine: st.startLine,
                endLine: stmts[idx + 2]?.endLine ?? st.endLine,
                status,
                survivingCount: failedSub ? 0 : probeRows.length,
                summary: failedSub ? failDetail : `关联校验表 ${subParsed.baseTable} 核对通过`,
                ...(subRows[0] ? { sampleRow: cleanSampleRow(subRows[0]) } : {}),
              });
            } catch {
              // Ignore non-executable dynamic sub-selects cleanly
            }
          }
        }
      }

      // 4D. AUTHORITY-CHECK hint stage
      const mAuth = /^AUTHORITY-CHECK\s+OBJECT\s+'([^']+)'(.*)$/i.exec(t);
      if (mAuth) {
        const authObj = mAuth[1].toUpperCase();
        const idPairs = [...(mAuth[2] || '').matchAll(/\bID\s+'([^']+)'\s+FIELD\s+([A-Za-z0-9_\-'@]+)/gi)].map((m) => {
          const idName = m[1].toUpperCase();
          const fTok = m[2];
          const val = fTok.startsWith("'")
            ? fTok.slice(1, -1)
            : cleanInputs[fTok.toUpperCase()] || String(getFieldFromCombinedRow(probeRows[0], fTok) ?? '').trim() || fTok;
          return `${idName}='${val}'`;
        });
        stages.push({
          id: `stage-${++seq}`,
          seq,
          kind: 'auth_hint',
          title: `权限对象检查 · ${authObj}`,
          startLine: st.startLine,
          endLine: st.endLine,
          status: 'hint',
          summary: `若仅特定用户看不到该单，请用 SU53 核对权限对象 ${authObj} (${idPairs.join(', ') || '组织权限'})`,
        });
      }
    }
  }

  if (eliminatedStageId) {
    const postWarnings = stages.filter((s) => s.status === 'post_warning');
    const extraWarnNote =
      postWarnings.length > 0
        ? `（另注：穿透预判发现后续还有 ${postWarnings.length} 处关卡也会拦截该单：${postWarnings.map((w) => w.title).join('、')}）`
        : '';
    return {
      objectName,
      ...(options.serverName ? { serverName: options.serverName } : {}),
      ...(options.isDemo ? { isDemo: true } : {}),
      docValue: rawDoc,
      paddedDocValue: paddedDoc,
      baseTable,
      keyField,
      verdict: 'eliminated',
      headline: eliminationHeadline,
      explanation: `${eliminationExplanation}${extraWarnNote}`,
      eliminatedStageId,
      eliminatedLine,
      candidates,
      stages,
      queriesExecuted,
      durationMs: Date.now() - startedAt,
      diagnosedAt: new Date().toISOString(),
    };
  }

  return {
    objectName,
    ...(options.serverName ? { serverName: options.serverName } : {}),
    ...(options.isDemo ? { isDemo: true } : {}),
    docValue: rawDoc,
    paddedDocValue: paddedDoc,
    baseTable,
    keyField,
    verdict: 'passed_all',
    headline: `单据 ${paddedDoc} 通过全部 ${stages.filter((s) => s.status === 'pass').length} 道数据过滤关卡`,
    explanation: `实库核验表明该单在主表、关联表、SELECT WHERE 及后续代码过滤中均未被剔除。若界面仍未看见，请检查 ALV 布局默认过滤器或特定账号权限。`,
    candidates,
    stages,
    queriesExecuted,
    durationMs: Date.now() - startedAt,
    diagnosedAt: new Date().toISOString(),
  };
}
