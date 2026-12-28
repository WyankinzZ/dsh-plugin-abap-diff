import type { AbapFlowGraph, AbapFlowNode } from './abap-flow-analyzer.ts';
import { padSapAlphaValue, SAFE_TABLE_NAME_RE, validateReadOnlySelectSql } from './sap-business-guards.ts';
import type {
  AbapFlowLoopIterationSnapshot,
  AbapFlowTraceNodeResult,
  AbapFlowTraceNodeStatus,
  AbapFlowTraceParamSpec,
  AbapFlowTraceResult,
  AbapFlowTraceStep,
} from './types.ts';

interface TraceStmt {
  text: string;
  startLine: number;
  endLine: number;
}

interface TraceRuntimeEnv {
  scalars: Record<string, string>;
  ranges: Record<string, string[]>;
  tables: Record<string, Array<Record<string, unknown>>>;
  structs: Record<string, Record<string, unknown>>;
  sySubrc: number;
}

export interface TraceSqlQueryResult {
  rows: Array<Record<string, unknown>>;
  error?: string;
}

export type TraceSqlExecutor = (sql: string, maxRows: number) => Promise<TraceSqlQueryResult>;

const ALPHA_COLUMN_HINTS: Record<string, { fieldName: string; length?: number }> = {
  EBELN: { fieldName: 'EBELN', length: 10 },
  LIFNR: { fieldName: 'LIFNR', length: 10 },
  KUNNR: { fieldName: 'KUNNR', length: 10 },
  MATNR: { fieldName: 'MATNR', length: 18 },
  VBELN: { fieldName: 'VBELN', length: 10 },
  BELNR: { fieldName: 'BELNR', length: 10 },
  BANFN: { fieldName: 'BANFN', length: 10 },
  AUFNR: { fieldName: 'AUFNR', length: 12 },
  KOSTL: { fieldName: 'KOSTL', length: 10 },
  HKONT: { fieldName: 'HKONT', length: 10 },
};

function stripInlineAbapComment(line: string): { code: string; comment?: string } {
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
    if (ch === '"' && !inSingle && !inTpl) {
      return { code: line.slice(0, i), comment: line.slice(i + 1).trim() || undefined };
    }
  }
  return { code: line };
}

function splitTraceStatements(source: string): TraceStmt[] {
  const lines = (source || '').split(/\r?\n/);
  const out: TraceStmt[] = [];
  let buf = '';
  let startLine = 0;

  const push = (rawText: string, sLine: number, eLine: number) => {
    const cleaned = rawText.replace(/\s+/g, ' ').trim();
    if (!cleaned) return;
    out.push({ text: cleaned, startLine: sLine, endLine: eLine });
  };

  for (let i = 0; i < lines.length; i += 1) {
    const lineNo = i + 1;
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed || raw.startsWith('*') || trimmed.startsWith('"')) continue;
    const { code } = stripInlineAbapComment(raw);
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
        if (!buf.trim()) startLine = lineNo;
        buf += ' ' + piece;
        push(buf, startLine, lineNo);
        buf = '';
        segStart = j + 1;
      }
    }
    const tail = code.slice(segStart);
    if (tail.trim()) {
      if (!buf.trim()) startLine = lineNo;
      buf += ' ' + tail;
    }
  }
  if (buf.trim()) push(buf, startLine || lines.length, lines.length);
  return out;
}

/**
 * Extracts runnable input parameters from main ABAP source plus optional *_SEL includes
 * so the trace bar can render clean pre-filled parameter inputs automatically.
 */
export function extractFlowTraceParams(
  sourceText: string,
  extraSources: string[] = [],
): AbapFlowTraceParamSpec[] {
  const allSources = [...extraSources, sourceText].filter(Boolean);
  const byName = new Map<string, AbapFlowTraceParamSpec>();

  // Build local variable -> DDIC type map (e.g. DATA: gs_log TYPE zsdti005_log, gv_vbeln TYPE vbak-vbeln)
  // so SELECT-OPTIONS s_vbeln FOR gs_log-vbeln resolves to ZSDTI005_LOG-VBELN for live DDIC text lookup.
  const localTypeMap = new Map<string, string>();
  for (const src of allSources) {
    const lines = src.split(/\r?\n/);
    let inDataChain = false;
    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed || rawLine.startsWith('*') || trimmed.startsWith('"')) continue;
      const { code } = stripInlineAbapComment(rawLine);
      const clean = code.trim();
      if (!clean) continue;

      let work = clean;
      let processLine = false;
      if (/^(?:DATA|STATICS)\s*:/i.test(work)) {
        inDataChain = true;
        work = work.replace(/^(?:DATA|STATICS)\s*:\s*/i, '');
        processLine = true;
      } else if (/^(?:DATA|STATICS)\s+/i.test(work)) {
        inDataChain = false;
        work = work.replace(/^(?:DATA|STATICS)\s+/i, '');
        processLine = true;
      } else if (inDataChain) {
        processLine = true;
      }

      if (processLine) {
        const endsChain = work.endsWith('.');
        const clauses = work.replace(/[.,]\s*$/, '').split(',');
        for (const cl of clauses) {
          const mDecl =
            /^([A-Za-z_][A-Za-z0-9_]{1,29})\s+(?:TYPE|LIKE)\s+(?:(?:STANDARD|SORTED|HASHED)\s+)?(?:(?:TABLE|LINE)\s+OF\s+)?([A-Za-z0-9_\/]+(?:-[A-Za-z0-9_\/]+)?)\b/i.exec(
              cl.trim(),
            );
          if (mDecl) {
            const varName = mDecl[1].toUpperCase();
            const typeTarget = mDecl[2].toUpperCase();
            if (!localTypeMap.has(varName) && !/^(C|N|I|P|F|D|T|STRING|XSTRING|CHAR\d*|NUMC\d*|INT\d*)$/i.test(typeTarget)) {
              localTypeMap.set(varName, typeTarget);
            }
          }
        }
        if (endsChain) inDataChain = false;
      }
    }
  }

  const resolveFieldRef = (rawRef?: string): string | undefined => {
    if (!rawRef) return undefined;
    const up = rawRef.toUpperCase();
    const dashIdx = up.indexOf('-');
    if (dashIdx > 0) {
      const prefix = up.slice(0, dashIdx);
      const col = up.slice(dashIdx + 1);
      const mapped = localTypeMap.get(prefix);
      if (mapped && !mapped.includes('-')) {
        return `${mapped}-${col}`;
      }
      return up;
    }
    const mapped = localTypeMap.get(up);
    return mapped || up;
  };

  for (const src of allSources) {
    const lines = src.split(/\r?\n/);
    let chainMode: 'PARAM' | 'SELOPT' | null = null;
    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed || rawLine.startsWith('*') || trimmed.startsWith('"')) continue;
      const { code, comment } = stripInlineAbapComment(rawLine);
      const clean = code.trim();
      if (!clean) continue;

      let work = clean;
      if (/^PARAMETERS?\s*:/i.test(work)) {
        chainMode = 'PARAM';
        work = work.replace(/^PARAMETERS?\s*:\s*/i, '');
      } else if (/^PARAMETERS?\s+/i.test(work)) {
        chainMode = null;
        work = work.replace(/^PARAMETERS?\s+/i, '');
        const spec = parseSingleParamClause(work, 'PARAM', comment);
        if (spec && !byName.has(spec.name)) {
          const resolved = resolveFieldRef(spec.fieldRef);
          byName.set(spec.name, resolved ? { ...spec, fieldRef: resolved } : spec);
        }
        continue;
      } else if (/^SELECT-OPTIONS?\s*:/i.test(work)) {
        chainMode = 'SELOPT';
        work = work.replace(/^SELECT-OPTIONS?\s*:\s*/i, '');
      } else if (/^SELECT-OPTIONS?\s+/i.test(work)) {
        chainMode = null;
        work = work.replace(/^SELECT-OPTIONS?\s+/i, '');
        const spec = parseSingleParamClause(work, 'SELOPT', comment);
        if (spec && !byName.has(spec.name)) {
          const resolved = resolveFieldRef(spec.fieldRef);
          byName.set(spec.name, resolved ? { ...spec, fieldRef: resolved } : spec);
        }
        continue;
      }

      if (chainMode) {
        const endsChain = work.endsWith('.');
        const parts = work.replace(/[.,]\s*$/, '').split(',');
        for (const p of parts) {
          const spec = parseSingleParamClause(p.trim(), chainMode, comment);
          if (spec && !byName.has(spec.name)) {
            const resolved = resolveFieldRef(spec.fieldRef);
            byName.set(spec.name, resolved ? { ...spec, fieldRef: resolved } : spec);
          }
        }
        if (endsChain) chainMode = null;
      }
    }
  }

  // Collect FORM formal parameters (USING/CHANGING) so subroutine-local IV_* params
  // are never mistaken for top-level program selection-screen inputs.
  const combined = allSources.join('\n');
  const formFormalParams = new Set<string>();
  const formMatches = combined.matchAll(/\bFORM\s+[A-Za-z0-9_\/]+\s+[^\n.]*?\b(?:USING|CHANGING)\s+([^\n.]+)/gi);
  for (const fm of formMatches) {
    const tokens = fm[1].split(/\s+/);
    for (let i = 0; i < tokens.length; i += 1) {
      const tk = tokens[i].toUpperCase();
      if (tk === 'USING' || tk === 'CHANGING' || tk === 'TABLES' || tk === 'VALUE') continue;
      if (tk === 'TYPE' || tk === 'LIKE') {
        i += 1;
        continue;
      }
      const cleanName = tk.replace(/^[()]+|[()]+$/g, '');
      if (/^[A-Z_][A-Z0-9_]*$/.test(cleanName)) formFormalParams.add(cleanName);
    }
  }

  const isStandaloneFunction = /\bFUNCTION\s+[A-Za-z0-9_\/]+\s*\./i.test(sourceText);

  // Also scan WHERE clauses & FUNCTION IMPORTING references if not already declared
  const varMatches = combined.matchAll(/(?:=|IN)\s+@?(p_[a-z0-9_]+|s_[a-z0-9_]+|iv_[a-z0-9_]+)\b/gi);
  for (const m of varMatches) {
    const vn = m[1].toUpperCase();
    if (byName.has(vn)) continue;
    if (vn.startsWith('IV_') && !isStandaloneFunction && formFormalParams.has(vn)) continue;
    byName.set(vn, {
      name: vn,
      kind: vn.startsWith('S_') ? 'SELOPT' : vn.startsWith('IV_') ? 'IMPORT' : 'PARAM',
    });
  }

  // Also detect IF p_xxx IS INITIAL / = abap_true flags
  const flagMatches = combined.matchAll(/\bIF\s+(p_[a-z0-9_]+|iv_[a-z0-9_]+)\s+(?:IS\s+(?:NOT\s+)?INITIAL|=\s*(?:abap_true|abap_false|'X'|''))/gi);
  for (const m of flagMatches) {
    const vn = m[1].toUpperCase();
    if (byName.has(vn)) continue;
    if (vn.startsWith('IV_') && !isStandaloneFunction && formFormalParams.has(vn)) continue;
    byName.set(vn, {
      name: vn,
      kind: /TEST|SIM|FLAG|CHK/i.test(vn) ? 'CHECKBOX' : 'PARAM',
    });
  }

  // Filter out pure radio buttons that have no data relevance unless there are few params
  const all = [...byName.values()];
  const filtered = all.filter((p) => !/^P_R\d+$/i.test(p.name) && p.name !== 'P_FILE');
  return (filtered.length > 0 ? filtered : all).slice(0, 10);
}

function parseSingleParamClause(
  clause: string,
  mode: 'PARAM' | 'SELOPT',
  comment?: string,
): AbapFlowTraceParamSpec | null {
  if (!clause) return null;
  const mName = /^([A-Za-z_][A-Za-z0-9_]{1,29})\b/.exec(clause);
  if (!mName) return null;
  const name = mName[1].toUpperCase();
  if (/^(RADIOBUTTON|BEGIN|END|COMMENT|SKIP|ULINE|SELECTION)$/i.test(name)) return null;
  if (/\bRADIOBUTTON\s+GROUP\b/i.test(clause)) return null;

  const isCheckbox = mode === 'PARAM' && /\bAS\s+CHECKBOX\b/i.test(clause);
  const mDef = /\bDEFAULT\s+'([^']*)'/i.exec(clause);
  const mRef = /\b(?:TYPE|LIKE|FOR)\s+([A-Za-z0-9_\/]+-[A-Za-z0-9_\/]+|[A-Za-z0-9_\/]+)/i.exec(clause);

  return {
    name,
    kind: isCheckbox ? 'CHECKBOX' : mode,
    ...(comment ? { label: comment.slice(0, 28) } : {}),
    ...(mRef?.[1] ? { fieldRef: mRef[1].toUpperCase() } : {}),
    ...(mDef ? { defaultValue: mDef[1] } : {}),
  };
}

function resolveEnvValue(token: string, env: TraceRuntimeEnv): unknown {
  const raw = token.trim().replace(/^@/, '');
  if (!raw) return '';
  if (raw.startsWith("'") && raw.endsWith("'") && raw.length >= 2) {
    return raw.slice(1, -1).replace(/''/g, "'");
  }
  if (/^-?\d+(?:\.\d+)?$/.test(raw)) {
    return raw;
  }
  const up = raw.toUpperCase();
  if (up === 'ABAP_TRUE') return 'X';
  if (up === 'ABAP_FALSE' || up === 'SPACE') return '';
  if (up === 'SY-SUBRC') return String(env.sySubrc);
  if (up === 'SY-DATUM') return new Date().toISOString().slice(0, 10).replace(/-/g, '');
  if (up === 'SY-LANGU') return '1';

  // Struct field: ls_po-werks or <fs_po>-werks
  const mField = /^([A-Za-z0-9_<>]+)-([A-Za-z0-9_\/]+)$/.exec(up);
  if (mField) {
    const stName = mField[1];
    const fieldName = mField[2];
    const st = env.structs[stName];
    if (st && fieldName in st) return st[fieldName];
    // Fallback: look up matching field in most recent populated struct if variable name differs slightly
    if (st) {
      const k = Object.keys(st).find((kk) => kk.toUpperCase() === fieldName);
      if (k) return st[k];
    }
    return '';
  }

  if (up in env.tables) return env.tables[up];
  if (up in env.structs) return env.structs[up];
  if (up in env.ranges) return env.ranges[up];
  if (up in env.scalars) return env.scalars[up];
  return '';
}

function isValueInitial(val: unknown): boolean {
  if (val === undefined || val === null) return true;
  if (Array.isArray(val)) return val.length === 0;
  if (typeof val === 'object') {
    const entries = Object.values(val as Record<string, unknown>);
    return entries.length === 0 || entries.every((v) => isValueInitial(v));
  }
  const s = String(val).trim();
  return s === '' || s === '0' || s === '0.00' || s === '00000000';
}

function splitTopLevelLogical(expr: string, keyword: 'OR' | 'AND'): string[] {
  const parts: string[] = [];
  let depth = 0;
  let inSingle = false;
  let lastIdx = 0;
  const kwLen = keyword.length;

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
      const slice = expr.slice(i, i + kwLen).toUpperCase();
      const prevCh = i === 0 ? ' ' : expr[i - 1];
      const nextCh = i + kwLen >= expr.length ? ' ' : expr[i + kwLen];
      if (slice === keyword && /\s/.test(prevCh) && /\s/.test(nextCh)) {
        parts.push(expr.slice(lastIdx, i).trim());
        lastIdx = i + kwLen;
        i += kwLen - 1;
      }
    }
  }
  parts.push(expr.slice(lastIdx).trim());
  return parts.filter(Boolean);
}

/**
 * Evaluates ABAP boolean conditions against the live trace runtime environment.
 */
export function evaluateAbapCondition(
  rawExpr: string,
  env: TraceRuntimeEnv,
): { result: boolean; explanation: string } {
  const expr = rawExpr.replace(/\s+/g, ' ').trim();
  if (!expr) return { result: true, explanation: '空条件默认通过' };

  // Strip redundant outer parentheses
  if (expr.startsWith('(') && expr.endsWith(')')) {
    let depth = 0;
    let wrapsAll = true;
    for (let i = 0; i < expr.length - 1; i += 1) {
      if (expr[i] === '(') depth += 1;
      else if (expr[i] === ')') depth -= 1;
      if (depth === 0) {
        wrapsAll = false;
        break;
      }
    }
    if (wrapsAll) return evaluateAbapCondition(expr.slice(1, -1), env);
  }

  // Logical OR (lowest precedence)
  const orParts = splitTopLevelLogical(expr, 'OR');
  if (orParts.length > 1) {
    const subs = orParts.map((p) => evaluateAbapCondition(p, env));
    const hit = subs.find((s) => s.result);
    return {
      result: Boolean(hit),
      explanation: hit ? hit.explanation : subs.map((s) => s.explanation).join('；且 '),
    };
  }

  // Logical AND
  const andParts = splitTopLevelLogical(expr, 'AND');
  if (andParts.length > 1) {
    const subs = andParts.map((p) => evaluateAbapCondition(p, env));
    const failed = subs.find((s) => !s.result);
    return {
      result: !failed,
      explanation: failed ? failed.explanation : subs.map((s) => s.explanation).join('；且 '),
    };
  }

  // Unary NOT
  if (/^NOT\s+/i.test(expr)) {
    const inner = evaluateAbapCondition(expr.replace(/^NOT\s+/i, ''), env);
    return {
      result: !inner.result,
      explanation: `取反(${inner.explanation}) → ${!inner.result ? '成立' : '不成立'}`,
    };
  }

  // line_exists( lt_return[ type = 'E' ] )
  const mLineExists = /^LINE_EXISTS\s*\(\s*([A-Za-z0-9_]+)\s*\[\s*([A-Za-z0-9_]+)\s*=\s*'([^']*)'\s*\]\s*\)$/i.exec(expr);
  if (mLineExists) {
    const tbl = env.tables[mLineExists[1].toUpperCase()] ?? [];
    const col = mLineExists[2].toUpperCase();
    const expected = mLineExists[3].toUpperCase();
    const found = tbl.some((r) => String(r[col] ?? '').trim().toUpperCase() === expected);
    return {
      result: found,
      explanation: `${mLineExists[1]}[${col}='${expected}'] → ${found ? '存在匹配行' : '无匹配行'}`,
    };
  }

  // IS NOT INITIAL / IS INITIAL
  const mNotInit = /^([A-Za-z0-9_\-<>]+)\s+IS\s+NOT\s+INITIAL$/i.exec(expr);
  if (mNotInit) {
    const v = resolveEnvValue(mNotInit[1], env);
    const res = !isValueInitial(v);
    const desc = Array.isArray(v) ? `${v.length} 行` : `'${String(v ?? '')}'`;
    return {
      result: res,
      explanation: `${mNotInit[1]} = ${desc} → ${res ? '非空(成立)' : '为空(不成立)'}`,
    };
  }
  const mInit = /^([A-Za-z0-9_\-<>]+)\s+IS\s+INITIAL$/i.exec(expr);
  if (mInit) {
    const v = resolveEnvValue(mInit[1], env);
    const res = isValueInitial(v);
    const desc = Array.isArray(v) ? `${v.length} 行` : `'${String(v ?? '')}'`;
    return {
      result: res,
      explanation: `${mInit[1]} = ${desc} → ${res ? '为空(成立)' : '非空(不成立)'}`,
    };
  }

  // Binary comparison: =, EQ, <>, NE, >, GT, <, LT, >=, GE, <=, LE, CS, IN
  const mCmp = /^([A-Za-z0-9_\-<>@']+)\s*(=|<>|>=|<=|>|<|\bEQ\b|\bNE\b|\bGT\b|\bLT\b|\bGE\b|\bLE\b|\bCS\b|\bIN\b)\s*(.+)$/i.exec(
    expr,
  );
  if (mCmp) {
    const leftExpr = mCmp[1].trim();
    const op = mCmp[2].toUpperCase();
    const rightExpr = mCmp[3].trim();
    const lv = resolveEnvValue(leftExpr, env);
    const rv = resolveEnvValue(rightExpr, env);
    const ls = String(lv ?? '').trim();
    const rs = String(rv ?? '').trim();

    let result = false;
    if (op === '=' || op === 'EQ') {
      result = ls.toUpperCase() === rs.toUpperCase() || (Number.isFinite(Number(ls)) && Number.isFinite(Number(rs)) && ls !== '' && rs !== '' && Number(ls) === Number(rs));
    } else if (op === '<>' || op === 'NE') {
      result = !(ls.toUpperCase() === rs.toUpperCase() || (Number.isFinite(Number(ls)) && Number.isFinite(Number(rs)) && ls !== '' && rs !== '' && Number(ls) === Number(rs)));
    } else if (op === '>' || op === 'GT') {
      result = Number(ls) > Number(rs);
    } else if (op === '<' || op === 'LT') {
      result = Number(ls) < Number(rs);
    } else if (op === '>=' || op === 'GE') {
      result = Number(ls) >= Number(rs);
    } else if (op === '<=' || op === 'LE') {
      result = Number(ls) <= Number(rs);
    } else if (op === 'CS') {
      result = ls.toUpperCase().includes(rs.toUpperCase());
    } else if (op === 'IN') {
      const rangeArr = Array.isArray(rv) ? rv.map((x) => String(x).trim().toUpperCase()) : [];
      result = rangeArr.length === 0 || rangeArr.includes(ls.toUpperCase());
    }
    return {
      result,
      explanation: `${leftExpr}(${ls || '空'}) ${op} ${rightExpr}(${rs || '空'}) → ${result ? '成立' : '不成立'}`,
    };
  }

  return { result: false, explanation: `未能静态求值条件 ${expr}，按不成立跳过` };
}

export interface CompiledTraceSelect {
  sql: string;
  tables: string[];
  isSingle: boolean;
  targetVar?: string;
  targetIsTable: boolean;
  faeDriver?: string;
  emptyDriver?: boolean;
  recommendedMaxRows: number;
}

function resolveTableRowsInEnv(
  tabNameRaw: string,
  env: TraceRuntimeEnv,
  fallbackRows: Array<Record<string, unknown>> = [],
): Array<Record<string, unknown>> {
  const tabName = tabNameRaw.trim().toUpperCase();
  const direct = env.tables[tabName];
  if (direct && direct.length > 0) return direct;
  if (/^(GT_|LT_)/i.test(tabName)) {
    const alt = tabName.startsWith('GT_') ? `LT_${tabName.slice(3)}` : `GT_${tabName.slice(3)}`;
    if ((env.tables[alt]?.length ?? 0) > 0) return env.tables[alt];
  }
  if (direct) return direct;
  return fallbackRows;
}

function formatRowBriefLabel(row: Record<string, unknown>, rowIndex: number): string {
  const prefKeys = ['EBELP', 'POSNR', 'MATNR', 'MATKL', 'EBELN', 'VBELN', 'BELNR', 'LIFNR', 'WERKS', 'BUKRS'];
  const picked: string[] = [];
  for (const k of prefKeys) {
    const foundKey = Object.keys(row).find((rk) => rk.toUpperCase() === k);
    if (!foundKey) continue;
    let val = String(row[foundKey] ?? '').trim();
    if (!val) continue;
    if (/^\d{10,}$/.test(val)) val = val.replace(/^0+(?=\d)/, '');
    if (!picked.includes(val)) picked.push(val);
    if (picked.length >= 2) break;
  }
  return picked.length > 0 ? `行${rowIndex + 1} · ${picked.join(' / ')}` : `第 ${rowIndex + 1} 行`;
}

function normalizeSapScalarCompare(v: unknown): string {
  const s = String(v ?? '').trim().toUpperCase();
  if (/^0+\d+$/.test(s)) return s.replace(/^0+(?=\d)/, '');
  return s;
}

function normalizeSelectFieldList(rawFields: string): string {
  const trimmed = rawFields.trim();
  if (trimmed === '*' || trimmed.includes(',')) {
    return trimmed.replace(/\s*,\s*/g, ', ');
  }
  // Classic ABAP allows space-separated columns (e.g. "SELECT matnr maktx FROM makt").
  // Convert plain column lists to OpenSQL comma-separated syntax safely (skipping AS aliases).
  if (/\bAS\b|\(/i.test(trimmed)) return trimmed;
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length > 1 && parts.every((p) => /^[A-Za-z0-9_~*]+$/.test(p))) {
    return parts.join(', ');
  }
  return trimmed;
}

/**
 * Compiles an ABAP OpenSQL SELECT statement (including FOR ALL ENTRIES IN <itab>)
 * into a safe, read-only executable SELECT by binding @host variables, work-area fields,
 * driver-table key lists & SELECT-OPTIONS from the runtime environment.
 */
export function compileAbapSelectToOpenSql(
  stmt: string,
  env: TraceRuntimeEnv,
): CompiledTraceSelect | null {
  const clean = stmt.replace(/\s+/g, ' ').trim();
  if (!/^SELECT\b/i.test(clean) || /^SELECT-OPTIONS\b/i.test(clean)) return null;

  const isSingle = /^SELECT\s+SINGLE\b/i.test(clean);

  // Extract INTO target variable name
  let targetVar: string | undefined;
  let targetIsTable = !isSingle;
  const mIntoTable = /\bINTO\s+(?:CORRESPONDING\s+FIELDS\s+OF\s+)?TABLE\s+(?:@DATA\(([A-Za-z0-9_]+)\)|@?([A-Za-z0-9_]+))/i.exec(
    clean,
  );
  const mIntoSingle = /\bINTO\s+(?:CORRESPONDING\s+FIELDS\s+OF\s+)?(?:@DATA\(([A-Za-z0-9_]+)\)|@?([A-Za-z0-9_]+))/i.exec(
    clean,
  );
  if (mIntoTable) {
    targetVar = (mIntoTable[1] || mIntoTable[2] || '').toUpperCase();
    targetIsTable = true;
  } else if (mIntoSingle) {
    targetVar = (mIntoSingle[1] || mIntoSingle[2] || '').toUpperCase();
    targetIsTable = false;
  }

  // Detect FOR ALL ENTRIES IN @?<driverTab>
  const mFae = /\bFOR\s+ALL\s+ENTRIES\s+IN\s+@?([A-Za-z0-9_]+)\b/i.exec(clean);
  const faeDriver = mFae?.[1]?.toUpperCase();
  const faeDriverRows = faeDriver ? resolveTableRowsInEnv(faeDriver, env) : [];

  // Extract FROM ... [JOIN ...] clause up to INTO / WHERE / ORDER / GROUP / UP TO / FOR ALL ENTRIES
  const mFrom = /\bFROM\s+(.+?)(?=\s+(?:INTO|WHERE|GROUP\s+BY|ORDER\s+BY|UP\s+TO|FOR\s+ALL\s+ENTRIES)\b|$)/i.exec(clean);
  if (!mFrom) return null;
  let fromClause = mFrom[1].trim();

  // Extract SELECT field list (between SELECT [SINGLE|DISTINCT] and FROM)
  const mFields = /^SELECT\s+(?:SINGLE\s+|DISTINCT\s+)?(.+?)\s+FROM\b/i.exec(clean);
  const rawFields = (mFields?.[1] ?? '*').trim();

  // Collect tables referenced
  const tables: string[] = [];
  const tRe = /\b(?:FROM|JOIN)\s+([A-Za-z_\/][A-Za-z0-9_\/]{1,29})\b/gi;
  let tm: RegExpExecArray | null;
  while ((tm = tRe.exec(`FROM ${fromClause}`)) !== null) {
    const tbl = tm[1].toUpperCase();
    if (SAFE_TABLE_NAME_RE.test(tbl) && !tables.includes(tbl)) tables.push(tbl);
  }
  if (tables.length === 0) return null;

  // Guard: FOR ALL ENTRIES IN an empty driver table must NEVER trigger a full-table scan!
  if (faeDriver && faeDriverRows.length === 0) {
    return {
      sql: `/* FOR ALL ENTRIES IN ${faeDriver} (驱动表为空，已跳过查询) */`,
      tables,
      isSingle,
      targetVar,
      targetIsTable,
      faeDriver,
      emptyDriver: true,
      recommendedMaxRows: 0,
    };
  }

  // Bind host variables inside JOIN ON clauses (e.g. b~bukrs = @iv_bukrs)
  const escapeLit = (s: string) => `'${s.replace(/'/g, "''")}'`;
  const padForCol = (colToken: string, rawVal: string): string => {
    const colName = colToken.includes('~') ? colToken.split('~')[1].toUpperCase() : colToken.toUpperCase();
    const hint = ALPHA_COLUMN_HINTS[colName];
    if (hint && /^\d+$/.test(rawVal)) {
      return padSapAlphaValue(rawVal, hint);
    }
    return rawVal;
  };

  fromClause = fromClause.replace(
    /([A-Za-z0-9_~]+)\s*=\s*@([A-Za-z0-9_\-]+)/gi,
    (_m, colTok: string, varName: string) => {
      const val = String(resolveEnvValue(varName, env) ?? '').trim();
      return `${colTok} = ${escapeLit(padForCol(colTok, val))}`;
    },
  );

  // Extract WHERE clause (strip INTO ... if INTO appeared after WHERE)
  const mWhere = /\bWHERE\s+(.+?)(?=\s+(?:INTO\b|GROUP\s+BY\b|ORDER\s+BY\b|UP\s+TO\b)|$)/i.exec(clean);
  let boundWhere = '';
  if (mWhere) {
    const rawWhere = mWhere[1].trim();
    const clauses = splitTopLevelLogical(rawWhere, 'AND');
    const kept: string[] = [];

    for (const cl of clauses) {
      const trimmedCl = cl.trim();
      // Case A: col IN @s_ebeln (SELECT-OPTIONS range)
      const mIn = /^([A-Za-z0-9_~]+)\s+IN\s+@?([A-Za-z0-9_\-]+)$/i.exec(trimmedCl);
      if (mIn) {
        const colTok = mIn[1];
        const varName = mIn[2].toUpperCase();
        const rangeVals = env.ranges[varName] ?? (env.scalars[varName] ? [env.scalars[varName]] : []);
        const cleanVals = rangeVals.map((v) => v.trim()).filter(Boolean);
        if (cleanVals.length === 1) {
          kept.push(`${colTok} = ${escapeLit(padForCol(colTok, cleanVals[0]))}`);
        } else if (cleanVals.length > 1) {
          const list = cleanVals.map((v) => escapeLit(padForCol(colTok, v))).join(', ');
          kept.push(`${colTok} IN ( ${list} )`);
        }
        continue;
      }

      // Case B: FOR ALL ENTRIES driver binding: col = @lt_po-werks / col = gt_po-matnr
      const mBin = /^([A-Za-z0-9_~]+)\s*(=|<>|>=|<=|>|<)\s*(.+)$/i.exec(trimmedCl);
      if (mBin) {
        const colTok = mBin[1];
        const op = mBin[2];
        const rhs = mBin[3].trim();
        const mFaeRef = /^@?([A-Za-z0-9_]+)-([A-Za-z0-9_\/]+)$/.exec(rhs);
        if (faeDriver && mFaeRef && op === '=') {
          const refTab = mFaeRef[1].toUpperCase();
          const refField = mFaeRef[2].toUpperCase();
          if (refTab === faeDriver || refTab.replace(/^[GL]T_/, '') === faeDriver.replace(/^[GL]T_/, '')) {
            const distinctVals = new Set<string>();
            for (const row of faeDriverRows.slice(0, 12)) {
              const fk = Object.keys(row).find((k) => k.toUpperCase() === refField);
              if (!fk) continue;
              const v = String(row[fk] ?? '').trim();
              if (v !== '') distinctVals.add(padForCol(colTok, v));
            }
            const vals = [...distinctVals];
            if (vals.length === 1) {
              kept.push(`${colTok} = ${escapeLit(vals[0])}`);
            } else if (vals.length > 1) {
              kept.push(`${colTok} IN ( ${vals.map((v) => escapeLit(v)).join(', ')} )`);
            }
            continue;
          }
        }

        if (rhs.startsWith("'") && rhs.endsWith("'")) {
          kept.push(`${colTok} ${op} ${rhs}`);
        } else if (/^@?[A-Za-z][A-Za-z0-9_\-]*$/.test(rhs)) {
          const val = String(resolveEnvValue(rhs, env) ?? '').trim();
          kept.push(`${colTok} ${op} ${escapeLit(padForCol(colTok, val))}`);
        } else {
          kept.push(trimmedCl);
        }
        continue;
      }

      kept.push(trimmedCl);
    }
    boundWhere = kept.join(' AND ');
  }

  const cleanFields = normalizeSelectFieldList(rawFields);
  const sql = `SELECT ${cleanFields} FROM ${fromClause}${boundWhere ? ` WHERE ${boundWhere}` : ''}`;
  const recommendedMaxRows = isSingle ? 1 : faeDriver ? 50 : 12;

  try {
    validateReadOnlySelectSql(sql, { maxRows: recommendedMaxRows });
  } catch {
    return null;
  }

  return {
    sql,
    tables,
    isSingle,
    targetVar,
    targetIsTable,
    ...(faeDriver ? { faeDriver } : {}),
    recommendedMaxRows,
  };
}

export interface ExecutedReadTableResult {
  tableName: string;
  targetVar?: string;
  hit: boolean;
  matchedRow?: Record<string, unknown>;
  keySummary: string;
  tableRowCount: number;
}

/**
 * Executes an in-memory ABAP `READ TABLE <itab> ... WITH [TABLE] KEY ...` or `INDEX n`
 * (or ABAP 7.40 table expression `ls = lt[ k = v ]`) against the runtime environment.
 */
export function executeAbapReadTable(
  stmt: string,
  env: TraceRuntimeEnv,
): ExecutedReadTableResult | null {
  const clean = stmt.replace(/\s+/g, ' ').trim();

  // Variant 1: Classic READ TABLE <itab> ...
  const mRead = /^READ\s+TABLE\s+([A-Za-z0-9_]+)\s+(.+)$/i.exec(clean);
  if (mRead) {
    const tableName = mRead[1].toUpperCase();
    const rest = mRead[2];
    const rows = resolveTableRowsInEnv(tableName, env);

    let targetVar: string | undefined;
    const mInto = /\b(?:INTO|ASSIGNING)\s+(?:DATA\(([A-Za-z0-9_]+)\)|FIELD-SYMBOL\((<[A-Za-z0-9_]+>)\)|([A-Za-z0-9_<>]+))/i.exec(rest);
    if (mInto && !/\bTRANSPORTING\s+NO\s+FIELDS\b/i.test(rest)) {
      targetVar = (mInto[1] || mInto[2] || mInto[3] || '').toUpperCase();
    }

    // INDEX n lookup
    const mIdx = /\bINDEX\s+([A-Za-z0-9_\-']+)/i.exec(rest);
    if (mIdx) {
      const idxNum = Number(resolveEnvValue(mIdx[1], env)) || 1;
      const hitRow = idxNum >= 1 ? rows[idxNum - 1] : undefined;
      env.sySubrc = hitRow ? 0 : 4;
      if (targetVar) env.structs[targetVar] = hitRow ? { ...hitRow } : {};
      return {
        tableName,
        targetVar,
        hit: Boolean(hitRow),
        matchedRow: hitRow,
        keySummary: `INDEX ${idxNum}`,
        tableRowCount: rows.length,
      };
    }

    // WITH [TABLE] KEY k1 = v1 k2 = v2 ...
    const mKey = /\bWITH\s+(?:TABLE\s+)?KEY\s+(.+)$/i.exec(rest);
    if (mKey) {
      const keyBody = mKey[1]
        .replace(/\b(?:BINARY\s+SEARCH|TRANSPORTING\b.*|COMPARING\b.*|INTO\b.*|ASSIGNING\b.*)$/i, '')
        .trim();
      const pairs = [...keyBody.matchAll(/([A-Za-z0-9_\/]+)\s*=\s*('[^']*'|[A-Za-z0-9_\-<>@]+)/g)];
      const criteria = pairs.map((p) => ({
        field: p[1].toUpperCase(),
        expected: String(resolveEnvValue(p[2], env) ?? '').trim(),
      }));
      const matchedRow =
        criteria.length > 0
          ? rows.find((r) =>
              criteria.every((c) => {
                const fk = Object.keys(r).find((k) => k.toUpperCase() === c.field);
                if (!fk) return false;
                return normalizeSapScalarCompare(r[fk]) === normalizeSapScalarCompare(c.expected);
              }),
            )
          : rows[0];
      env.sySubrc = matchedRow ? 0 : 4;
      if (targetVar) env.structs[targetVar] = matchedRow ? { ...matchedRow } : {};
      return {
        tableName,
        targetVar,
        hit: Boolean(matchedRow),
        matchedRow,
        keySummary: criteria.map((c) => `${c.field}=${c.expected || '空'}`).join(', ') || 'KEY',
        tableRowCount: rows.length,
      };
    }
    return null;
  }

  // Variant 2: Modern ABAP 7.40 table expression: DATA(ls_x) = VALUE #( lt_tab[ k = v ] OPTIONAL )
  const mExpr =
    /^(?:DATA\(([A-Za-z0-9_]+)\)|([A-Za-z0-9_<>]+))\s*=\s*(?:VALUE\s+#\(\s*)?([A-Za-z0-9_]+)\s*\[\s*([^\]]+)\s*\](?:\s+OPTIONAL\s*\))?$/i.exec(
      clean,
    );
  if (mExpr) {
    const targetVar = (mExpr[1] || mExpr[2] || '').toUpperCase();
    const tableName = mExpr[3].toUpperCase();
    const keyBody = mExpr[4].trim();
    const rows = resolveTableRowsInEnv(tableName, env);
    const pairs = [...keyBody.matchAll(/([A-Za-z0-9_\/]+)\s*=\s*('[^']*'|[A-Za-z0-9_\-<>@]+)/g)];
    if (pairs.length === 0) return null;
    const criteria = pairs.map((p) => ({
      field: p[1].toUpperCase(),
      expected: String(resolveEnvValue(p[2], env) ?? '').trim(),
    }));
    const matchedRow = rows.find((r) =>
      criteria.every((c) => {
        const fk = Object.keys(r).find((k) => k.toUpperCase() === c.field);
        if (!fk) return false;
        return normalizeSapScalarCompare(r[fk]) === normalizeSapScalarCompare(c.expected);
      }),
    );
    env.sySubrc = matchedRow ? 0 : 4;
    env.structs[targetVar] = matchedRow ? { ...matchedRow } : {};
    return {
      tableName,
      targetVar,
      hit: Boolean(matchedRow),
      matchedRow,
      keySummary: criteria.map((c) => `${c.field}=${c.expected || '空'}`).join(', '),
      tableRowCount: rows.length,
    };
  }

  return null;
}

interface ParsedUnitBlock {
  unitId: string;
  name: string;
  kind: 'MAIN' | 'FORM' | 'METHOD' | 'FUNCTION' | 'EVENT';
  formalParams: string[];
  stmts: TraceStmt[];
}

function parseProgramUnits(sourceText: string, graph: AbapFlowGraph): ParsedUnitBlock[] {
  const stmts = splitTraceStatements(sourceText);
  const unitByName = new Map<string, { id: string; kind: ParsedUnitBlock['kind'] }>();
  for (const u of graph.units) {
    unitByName.set(u.name.toUpperCase(), { id: u.id, kind: u.kind });
  }

  const blocks: ParsedUnitBlock[] = [];
  let cur: ParsedUnitBlock | null = null;

  const ensureMain = () => {
    if (cur) return cur;
    const mainU = graph.units.find((u) => u.kind === 'MAIN') ?? graph.units[0];
    cur = {
      unitId: mainU?.id ?? 'unit-main',
      name: mainU?.name ?? graph.objectName,
      kind: mainU?.kind ?? 'MAIN',
      formalParams: [],
      stmts: [],
    };
    blocks.push(cur);
    return cur;
  };

  for (const st of stmts) {
    const t = st.text;
    const mStart = /^(START-OF-SELECTION|AT\s+SELECTION-SCREEN|INITIALIZATION)\b/i.exec(t);
    if (mStart) {
      const nm = mStart[1].toUpperCase().replace(/\s+/g, ' ');
      const found = unitByName.get(nm);
      cur = {
        unitId: found?.id ?? `unit-${nm}`,
        name: nm,
        kind: 'EVENT',
        formalParams: [],
        stmts: [],
      };
      blocks.push(cur);
      continue;
    }

    const mForm = /^FORM\s+([A-Za-z0-9_\/]+)(.*)$/i.exec(t);
    if (mForm) {
      const nm = mForm[1].toUpperCase();
      const found = unitByName.get(nm);
      const rest = mForm[2] || '';
      const formalParams: string[] = [];
      const mUsing = /\b(?:USING|CHANGING)\s+(.+)$/i.exec(rest);
      if (mUsing) {
        const tokens = mUsing[1].split(/\s+/);
        for (let i = 0; i < tokens.length; i += 1) {
          const tk = tokens[i].toUpperCase();
          if (tk === 'USING' || tk === 'CHANGING' || tk === 'TABLES' || tk === 'VALUE') continue;
          if (tk === 'TYPE' || tk === 'LIKE') {
            i += 1; // skip type name
            continue;
          }
          const cleanName = tk.replace(/^[()]+|[()]+$/g, '');
          if (/^[A-Z_][A-Z0-9_]*$/.test(cleanName)) {
            formalParams.push(cleanName);
          }
        }
      }
      cur = {
        unitId: found?.id ?? `unit-${nm}`,
        name: nm,
        kind: 'FORM',
        formalParams,
        stmts: [],
      };
      blocks.push(cur);
      continue;
    }

    const mFunc = /^FUNCTION\s+([A-Za-z0-9_\/]+)/i.exec(t);
    if (mFunc) {
      const nm = mFunc[1].toUpperCase();
      const found = unitByName.get(nm);
      cur = {
        unitId: found?.id ?? `unit-${nm}`,
        name: nm,
        kind: 'FUNCTION',
        formalParams: [],
        stmts: [],
      };
      blocks.push(cur);
      continue;
    }

    const mMeth = /^METHOD\s+([A-Za-z0-9_\/~]+)/i.exec(t);
    if (mMeth) {
      const nm = mMeth[1].toUpperCase();
      const found = unitByName.get(nm);
      cur = {
        unitId: found?.id ?? `unit-${nm}`,
        name: nm,
        kind: 'METHOD',
        formalParams: [],
        stmts: [],
      };
      blocks.push(cur);
      continue;
    }

    if (/^(ENDFORM|ENDMETHOD|ENDFUNCTION)\b/i.test(t)) {
      cur = null;
      continue;
    }

    if (/^(REPORT|INCLUDE|TABLES|TYPES|DATA|CONSTANTS|PARAMETERS|SELECT-OPTIONS|SELECTION-SCREEN|FIELD-SYMBOLS)\b/i.test(t)) {
      continue;
    }

    ensureMain().stmts.push(st);
  }

  return blocks;
}

function findGraphNodeForLine(
  graph: AbapFlowGraph,
  unitId: string,
  line: number,
  preferredKind?: AbapFlowNode['kind'],
): AbapFlowNode | undefined {
  const candidates = graph.nodes.filter(
    (n) => n.lane === 'center' && n.unitId === unitId && line >= n.startLine && line <= n.endLine,
  );
  if (preferredKind) {
    const exact = candidates.find((n) => n.kind === preferredKind);
    if (exact) return exact;
  }
  return candidates[0];
}

function resolveMessageWithVars(stmt: string, env: TraceRuntimeEnv): string {
  const mWith = /\bWITH\s+(.+)$/i.exec(stmt);
  const codeMatch =
    /\bMESSAGE\s+([EAX])(\d{3})\(([^)]+)\)/i.exec(stmt) ||
    /\bMESSAGE\s+ID\s+'?([^'\s]+)'?\s+TYPE\s+'?([EAX])'?\s+NUMBER\s+'?(\d{3})'?/i.exec(stmt);
  let base = '阻断报错';
  if (codeMatch) {
    if (stmt.toUpperCase().includes(' ID ')) {
      base = `${codeMatch[1].toUpperCase()} ${codeMatch[3]}`;
    } else {
      base = `${codeMatch[3].toUpperCase()} ${codeMatch[2]}`;
    }
  } else {
    const mLit = /\bMESSAGE\s+'([^']+)'/i.exec(stmt);
    if (mLit) base = mLit[1];
  }
  if (!mWith) return base;
  const args = mWith[1]
    .split(/\s+/)
    .slice(0, 4)
    .map((tok) => {
      const v = resolveEnvValue(tok, env);
      return String(v ?? '').trim() || tok;
    });
  return `${base} (${args.join(' / ')})`;
}

/**
 * Data-Driven ABAP Path Tracer:
 * Executes read-only SELECT statements against live SAP (or demo) tables using user-provided inputs,
 * evaluates IF/ELSEIF/CASE/CHECK branches & LOOP/PERFORM control flow, and lights up the exact
 * executed path on the AbapFlowStudio canvas without modifying code or writing to the database.
 */
export async function traceAbapLogicFlow(
  sourceText: string,
  graph: AbapFlowGraph,
  options: {
    inputs: Record<string, string>;
    querySql: TraceSqlExecutor;
    entryUnitId?: string;
    serverName?: string;
    isDemo?: boolean;
    maxQueries?: number;
    maxSteps?: number;
    maxLoopRows?: number;
  },
): Promise<AbapFlowTraceResult> {
  const startedAt = Date.now();
  const maxQueries = options.maxQueries ?? 20;
  const maxSteps = options.maxSteps ?? 90;
  const maxLoopRows = Math.min(8, Math.max(1, options.maxLoopRows ?? 6));

  const cleanInputs: Record<string, string> = {};
  for (const [k, v] of Object.entries(options.inputs ?? {})) {
    cleanInputs[k.trim().toUpperCase()] = String(v ?? '').trim();
  }

  const unitBlocks = parseProgramUnits(sourceText, graph);
  const blockByName = new Map<string, ParsedUnitBlock>();
  const blockById = new Map<string, ParsedUnitBlock>();
  for (const b of unitBlocks) {
    blockByName.set(b.name.toUpperCase(), b);
    blockById.set(b.unitId, b);
  }

  const startBlock =
    (options.entryUnitId && options.entryUnitId !== 'ALL' ? blockById.get(options.entryUnitId) : undefined) ||
    unitBlocks.find((b) => b.name === 'START-OF-SELECTION') ||
    unitBlocks.find((b) => b.kind === 'FUNCTION' || b.kind === 'METHOD' || b.kind === 'MAIN') ||
    unitBlocks[0];

  // Shared per-trace SQL cache so multi-row loop replays never issue duplicate SAP queries
  const sqlCache = new Map<string, TraceSqlQueryResult>();
  let totalDistinctQueries = 0;

  const cachedQuerySql = async (sql: string, maxRows: number): Promise<TraceSqlQueryResult> => {
    const key = `${maxRows}::${sql}`;
    const hit = sqlCache.get(key);
    if (hit) return hit;
    if (totalDistinctQueries >= maxQueries) {
      return { rows: [], error: `已达单次查询上限 (${maxQueries})` };
    }
    totalDistinctQueries += 1;
    try {
      const qr = await options.querySql(sql, maxRows);
      sqlCache.set(key, qr);
      return qr;
    } catch (err) {
      const res = { rows: [], error: err instanceof Error ? err.message : String(err) };
      sqlCache.set(key, res);
      return res;
    }
  };

  interface SinglePassOutcome {
    nodeResults: Record<string, AbapFlowTraceNodeResult>;
    unitStatuses: Record<string, AbapFlowTraceNodeStatus>;
    hitTableNames: string[];
    hitOutputNames: string[];
    steps: AbapFlowTraceStep[];
    blocked: boolean;
    blockedLine?: number;
    blockedMessage?: string;
    blockedNodeId?: string;
    blockedUnitId?: string;
    primaryLoop?: { tableName: string; rows: Array<Record<string, unknown>> };
  }

  const runSinglePass = async (targetLoopRowIndex: number): Promise<SinglePassOutcome> => {
    const env: TraceRuntimeEnv = {
      scalars: {},
      ranges: {},
      tables: {},
      structs: {},
      sySubrc: 0,
    };

    for (const [ku, sv] of Object.entries(cleanInputs)) {
      if (ku.startsWith('S_')) {
        env.ranges[ku] = sv
          ? sv
              .split(/[,;\s]+/)
              .map((x) => x.trim())
              .filter(Boolean)
          : [];
        env.scalars[ku] = env.ranges[ku][0] ?? '';
      } else {
        env.scalars[ku] = sv;
      }
    }

    const nodeResults: Record<string, AbapFlowTraceNodeResult> = {};
    const unitStatuses: Record<string, AbapFlowTraceNodeStatus> = {};
    const hitTableSet = new Set<string>();
    const hitOutputSet = new Set<string>();
    const steps: AbapFlowTraceStep[] = [];

    let stepCount = 0;
    let blocked = false;
    let blockedLine: number | undefined;
    let blockedMessage: string | undefined;
    let blockedNodeId: string | undefined;
    let blockedUnitId: string | undefined;
    let lastPopulatedTableRows: Array<Record<string, unknown>> = [];
    let primaryLoop: { tableName: string; rows: Array<Record<string, unknown>> } | undefined;

    const markNode = (res: AbapFlowTraceNodeResult) => {
      const prev = nodeResults[res.nodeId];
      if (prev && prev.status === 'blocked') return;
      nodeResults[res.nodeId] = res;
    };

    const snapshotScalars = (): Record<string, string> => {
      const snap: Record<string, string> = { 'SY-SUBRC': String(env.sySubrc) };
      for (const [k, v] of Object.entries(env.scalars)) {
        if (v) snap[k] = v;
      }
      for (const [stName, stVal] of Object.entries(env.structs)) {
        for (const [fk, fv] of Object.entries(stVal).slice(0, 6)) {
          const s = String(fv ?? '').trim();
          if (s) snap[`${stName}-${fk}`] = s;
        }
      }
      return snap;
    };

    const executeUnit = async (block: ParsedUnitBlock, callDepth: number): Promise<void> => {
      if (callDepth > 6 || blocked || stepCount >= maxSteps) return;
      if (!unitStatuses[block.unitId]) {
        unitStatuses[block.unitId] = 'hit';
      }
      const entryNode = graph.nodes.find((n) => n.unitId === block.unitId && n.kind === 'entry');
      if (entryNode) {
        markNode({ nodeId: entryNode.id, status: 'hit', badgeText: '已进入' });
      }

      interface BlockFrame {
        kind: 'IF' | 'LOOP' | 'CASE';
        parentActive: boolean;
        branchActive: boolean;
        branchTaken: boolean;
        caseVal?: string;
      }
      const stack: BlockFrame[] = [];
      const isActive = () => !blocked && (stack.length === 0 || stack[stack.length - 1].branchActive);

      for (const st of block.stmts) {
        if (stepCount >= maxSteps) break;
        const t = st.text;

        if (/^ENDIF\b/i.test(t)) {
          if (stack.length > 0 && stack[stack.length - 1].kind === 'IF') stack.pop();
          continue;
        }
        if (/^ENDLOOP\b/i.test(t)) {
          if (stack.length > 0 && stack[stack.length - 1].kind === 'LOOP') stack.pop();
          continue;
        }
        if (/^ENDCASE\b/i.test(t)) {
          if (stack.length > 0 && stack[stack.length - 1].kind === 'CASE') stack.pop();
          continue;
        }

        if (/^ELSEIF\s+(.+)/i.test(t)) {
          const top = stack[stack.length - 1];
          const expr = t.replace(/^ELSEIF\s+/i, '').trim();
          const bNode = findGraphNodeForLine(graph, block.unitId, st.startLine, 'branch');
          if (top && top.kind === 'IF') {
            if (!top.parentActive || top.branchTaken || blocked) {
              top.branchActive = false;
              if (bNode) markNode({ nodeId: bNode.id, status: 'skipped', badgeText: '跳过' });
            } else {
              const ev = evaluateAbapCondition(expr, env);
              top.branchActive = ev.result;
              if (ev.result) top.branchTaken = true;
              if (bNode) {
                markNode({
                  nodeId: bNode.id,
                  status: ev.result ? 'hit' : 'skipped',
                  badgeText: ev.result ? '成立' : '不成立',
                  detail: ev.explanation,
                  conditionResult: ev.result,
                });
              }
              steps.push({
                seq: ++stepCount,
                nodeId: bNode?.id,
                unitId: block.unitId,
                unitName: block.name,
                line: st.startLine,
                kind: 'branch',
                status: ev.result ? 'hit' : 'skipped',
                title: `ELSEIF ${expr.slice(0, 36)}`,
                detail: ev.explanation,
              });
            }
          }
          continue;
        }

        if (/^ELSE\b/i.test(t)) {
          const top = stack[stack.length - 1];
          if (top && top.kind === 'IF') {
            top.branchActive = top.parentActive && !top.branchTaken && !blocked;
            if (top.branchActive) top.branchTaken = true;
          }
          continue;
        }

        if (/^WHEN\s+(.+)/i.test(t)) {
          const top = stack[stack.length - 1];
          const whenTarget = t.replace(/^WHEN\s+/i, '').trim();
          if (top && top.kind === 'CASE') {
            if (!top.parentActive || top.branchTaken || blocked) {
              top.branchActive = false;
            } else if (/^OTHERS$/i.test(whenTarget)) {
              top.branchActive = true;
              top.branchTaken = true;
            } else {
              const expected = String(resolveEnvValue(whenTarget, env) ?? '').trim().toUpperCase();
              const matched = expected === (top.caseVal ?? '').toUpperCase();
              top.branchActive = matched;
              if (matched) top.branchTaken = true;
            }
          }
          continue;
        }

        if (!isActive()) {
          const skippedNode = findGraphNodeForLine(graph, block.unitId, st.startLine);
          if (skippedNode && !nodeResults[skippedNode.id]) {
            markNode({ nodeId: skippedNode.id, status: 'skipped', badgeText: '未走到' });
          }
          if (/^IF\s+/i.test(t)) {
            stack.push({ kind: 'IF', parentActive: false, branchActive: false, branchTaken: true });
          } else if (/^LOOP\s+/i.test(t)) {
            stack.push({ kind: 'LOOP', parentActive: false, branchActive: false, branchTaken: true });
          } else if (/^CASE\s+/i.test(t)) {
            stack.push({ kind: 'CASE', parentActive: false, branchActive: false, branchTaken: true });
          }
          continue;
        }

        // 1. IF statement
        if (/^IF\s+(.+)/i.test(t)) {
          const expr = t.replace(/^IF\s+/i, '').trim();
          const ev = evaluateAbapCondition(expr, env);
          const bNode = findGraphNodeForLine(graph, block.unitId, st.startLine, 'branch');
          stack.push({
            kind: 'IF',
            parentActive: true,
            branchActive: ev.result,
            branchTaken: ev.result,
          });
          if (bNode) {
            markNode({
              nodeId: bNode.id,
              status: 'hit',
              badgeText: ev.result ? '成立' : '不成立',
              detail: ev.explanation,
              conditionResult: ev.result,
              variablesSnapshot: snapshotScalars(),
            });
          }
          steps.push({
            seq: ++stepCount,
            nodeId: bNode?.id,
            unitId: block.unitId,
            unitName: block.name,
            line: st.startLine,
            kind: 'branch',
            status: 'hit',
            title: `判断 ${expr.slice(0, 38)}`,
            detail: ev.explanation,
          });
          continue;
        }

        // 2. CASE statement
        if (/^CASE\s+(.+)/i.test(t)) {
          const expr = t.replace(/^CASE\s+/i, '').trim();
          const val = String(resolveEnvValue(expr, env) ?? '').trim();
          const bNode = findGraphNodeForLine(graph, block.unitId, st.startLine, 'branch');
          stack.push({
            kind: 'CASE',
            parentActive: true,
            branchActive: false,
            branchTaken: false,
            caseVal: val,
          });
          if (bNode) {
            markNode({
              nodeId: bNode.id,
              status: 'hit',
              badgeText: val ? `值 = ${val}` : '空值',
              detail: `${expr} 当前值 = '${val}'`,
            });
          }
          continue;
        }

        // 3. CHECK statement
        if (/^CHECK\s+(.+)/i.test(t)) {
          const expr = t.replace(/^CHECK\s+/i, '').trim();
          const ev = evaluateAbapCondition(expr, env);
          const bNode = findGraphNodeForLine(graph, block.unitId, st.startLine, 'branch');
          if (bNode) {
            markNode({
              nodeId: bNode.id,
              status: ev.result ? 'hit' : 'skipped',
              badgeText: ev.result ? '放行' : '拦截跳过',
              detail: ev.explanation,
              conditionResult: ev.result,
            });
          }
          steps.push({
            seq: ++stepCount,
            nodeId: bNode?.id,
            unitId: block.unitId,
            unitName: block.name,
            line: st.startLine,
            kind: 'branch',
            status: ev.result ? 'hit' : 'skipped',
            title: `CHECK ${expr.slice(0, 34)}`,
            detail: ev.explanation,
          });
          if (!ev.result) return;
          continue;
        }

        // 4. SELECT database query (including FOR ALL ENTRIES IN <itab>)
        if (/^SELECT\b/i.test(t) && !/^SELECT-OPTIONS\b/i.test(t)) {
          const compiled = compileAbapSelectToOpenSql(t, env);
          const qNode = findGraphNodeForLine(graph, block.unitId, st.startLine, 'query');
          if (compiled) {
            compiled.tables.forEach((tb) => hitTableSet.add(tb));
            if (compiled.emptyDriver) {
              env.sySubrc = 4;
              if (compiled.targetVar && compiled.targetIsTable) env.tables[compiled.targetVar] = [];
              if (qNode) {
                markNode({
                  nodeId: qNode.id,
                  status: 'hit',
                  badgeText: '驱动表为空',
                  detail: `FOR ALL ENTRIES IN ${compiled.faeDriver} 驱动表为空，已安全阻止全表扫描 (sy-subrc = 4)`,
                  rowCount: 0,
                });
              }
              steps.push({
                seq: ++stepCount,
                nodeId: qNode?.id,
                unitId: block.unitId,
                unitName: block.name,
                line: st.startLine,
                kind: 'query',
                status: 'hit',
                title: `FAE 读 ${compiled.tables.join(' + ')} (驱动表为空)`,
                detail: `跳过无条件全表查询`,
              });
              continue;
            }

            const qr = await cachedQuerySql(compiled.sql, compiled.recommendedMaxRows);
            const rows = qr.rows ?? [];
            const queryErr = qr.error;

            env.sySubrc = rows.length > 0 ? 0 : 4;
            if (compiled.targetVar) {
              if (compiled.targetIsTable) {
                env.tables[compiled.targetVar] = rows;
                if (rows.length > 0 && lastPopulatedTableRows.length === 0) {
                  lastPopulatedTableRows = rows;
                }
              } else {
                env.structs[compiled.targetVar] = rows[0] ? { ...rows[0] } : {};
              }
            }

            const badge = queryErr
              ? '查询受限'
              : rows.length > 0
                ? `命中 ${rows.length} 行`
                : '查空 0 行';
            const prefix = compiled.faeDriver ? `FAE(${compiled.faeDriver}) ` : '';
            if (qNode) {
              markNode({
                nodeId: qNode.id,
                status: 'hit',
                badgeText: badge,
                detail: queryErr
                  ? `查询出错: ${queryErr}`
                  : rows.length > 0
                    ? `${prefix}查表 ${compiled.tables.join(' + ')} 命中 ${rows.length} 行 (sy-subrc = 0)`
                    : `${prefix}查表 ${compiled.tables.join(' + ')} 无记录 (sy-subrc = 4)`,
                sql: compiled.sql,
                rowCount: rows.length,
                sampleRows: rows.slice(0, 6),
              });
            }
            steps.push({
              seq: ++stepCount,
              nodeId: qNode?.id,
              unitId: block.unitId,
              unitName: block.name,
              line: st.startLine,
              kind: 'query',
              status: 'hit',
              title: `${prefix}读 ${compiled.tables.join(' + ')} (${badge})`,
              detail: compiled.sql,
            });
          }
          continue;
        }

        // 4b. READ TABLE <itab> ... WITH [TABLE] KEY / INDEX
        if (/^READ\s+TABLE\b/i.test(t)) {
          const rt = executeAbapReadTable(t, env);
          if (rt) {
            const rNode = findGraphNodeForLine(graph, block.unitId, st.startLine, 'query');
            const badge = rt.hit ? '内表命中' : '未命中 (subrc=4)';
            if (rNode) {
              markNode({
                nodeId: rNode.id,
                status: 'hit',
                badgeText: badge,
                detail: rt.hit
                  ? `READ TABLE ${rt.tableName} (${rt.keySummary}) 命中 (sy-subrc = 0)`
                  : `READ TABLE ${rt.tableName} (${rt.keySummary}) 在 ${rt.tableRowCount} 行中未找到匹配 (sy-subrc = 4)`,
                rowCount: rt.hit ? 1 : 0,
                ...(rt.matchedRow ? { sampleRows: [rt.matchedRow] } : {}),
                variablesSnapshot: snapshotScalars(),
              });
            }
            steps.push({
              seq: ++stepCount,
              nodeId: rNode?.id,
              unitId: block.unitId,
              unitName: block.name,
              line: st.startLine,
              kind: 'query',
              status: 'hit',
              title: `读内表 ${rt.tableName} (${rt.hit ? '命中' : '未命中'})`,
              detail: `${rt.keySummary} → sy-subrc = ${env.sySubrc}`,
            });
          }
          continue;
        }

        // 5. LOOP AT internal table (supports multi-row selection via targetLoopRowIndex!)
        const mLoop = /^LOOP\s+AT\s+([A-Za-z0-9_]+)(?:\s+(?:INTO|ASSIGNING)\s+(?:DATA\(([A-Za-z0-9_]+)\)|FIELD-SYMBOL\((<[A-Za-z0-9_]+>)\)|([A-Za-z0-9_<>]+)))?/i.exec(
          t,
        );
        if (mLoop) {
          const tabName = mLoop[1].toUpperCase();
          if (tabName === 'SCREEN') {
            stack.push({ kind: 'LOOP', parentActive: true, branchActive: false, branchTaken: true });
            continue;
          }
          const rows = resolveTableRowsInEnv(tabName, env, lastPopulatedTableRows);
          if (!primaryLoop && rows.length > 1) {
            primaryLoop = { tableName: tabName, rows };
          }
          const pickIdx = primaryLoop && primaryLoop.tableName === tabName
            ? Math.min(targetLoopRowIndex, Math.max(0, rows.length - 1))
            : 0;

          const waName = (mLoop[2] || mLoop[3] || mLoop[4] || '').toUpperCase();
          const lNode = findGraphNodeForLine(graph, block.unitId, st.startLine, 'loop');
          const entered = rows.length > 0;
          const activeRow = entered ? rows[pickIdx] : undefined;
          if (activeRow && waName) {
            env.structs[waName] = { ...activeRow };
          }
          stack.push({
            kind: 'LOOP',
            parentActive: true,
            branchActive: entered,
            branchTaken: entered,
          });
          if (lNode) {
            markNode({
              nodeId: lNode.id,
              status: entered ? 'hit' : 'skipped',
              badgeText: entered ? `第 ${pickIdx + 1}/${rows.length} 行` : '空表 0 行',
              detail: activeRow
                ? `代入 ${tabName} 第 ${pickIdx + 1} 行 (${formatRowBriefLabel(activeRow, pickIdx)}) 装入 ${waName || '工作区'}`
                : `${tabName} 为空表，循环体不会执行`,
              rowCount: rows.length,
              sampleRows: activeRow ? [activeRow] : undefined,
            });
          }
          steps.push({
            seq: ++stepCount,
            nodeId: lNode?.id,
            unitId: block.unitId,
            unitName: block.name,
            line: st.startLine,
            kind: 'loop',
            status: entered ? 'hit' : 'skipped',
            title: `LOOP ${tabName} (${pickIdx + 1}/${rows.length})`,
            detail: activeRow ? formatRowBriefLabel(activeRow, pickIdx) : '内表为空，跳过循环体',
          });
          continue;
        }

        // 6. Blocking MESSAGE (E/A/X) / RAISE EXCEPTION
        if (/^(MESSAGE|RAISE\s+EXCEPTION)\b/i.test(t)) {
          const isBlocking =
            /\bMESSAGE\s+[EAX]\d{3}\(/i.test(t) ||
            /\bMESSAGE\s+ID\s+\S+\s+TYPE\s+'?[EAX]'?/i.test(t) ||
            /\bMESSAGE\s+'[^']+'\s+TYPE\s+'[EAX]'/i.test(t) ||
            /^RAISE\s+EXCEPTION\b/i.test(t);
          if (isBlocking) {
            const resolvedMsg = resolveMessageWithVars(t, env);
            const errNode = findGraphNodeForLine(graph, block.unitId, st.startLine, 'throw');
            blocked = true;
            blockedLine = st.startLine;
            blockedMessage = resolvedMsg;
            blockedNodeId = errNode?.id;
            blockedUnitId = block.unitId;
            unitStatuses[block.unitId] = 'blocked';
            if (errNode?.messageCode) hitOutputSet.add(errNode.messageCode);
            if (errNode) {
              markNode({
                nodeId: errNode.id,
                status: 'blocked',
                badgeText: '阻断停在此处',
                detail: resolvedMsg,
                resolvedMessage: resolvedMsg,
                variablesSnapshot: snapshotScalars(),
              });
            }
            steps.push({
              seq: ++stepCount,
              nodeId: errNode?.id,
              unitId: block.unitId,
              unitName: block.name,
              line: st.startLine,
              kind: 'throw',
              status: 'blocked',
              title: `触发报错 ${resolvedMsg}`,
              detail: `第 ${st.startLine} 行阻断执行`,
            });
            return;
          }
          continue;
        }

        // 7. PERFORM subroutine call
        const mPerf = /^PERFORM\s+([A-Za-z0-9_\/]+)(.*)$/i.exec(t);
        if (mPerf) {
          const targetName = mPerf[1].toUpperCase();
          const rest = mPerf[2] || '';
          const targetBlock = blockByName.get(targetName);
          const cNode = findGraphNodeForLine(graph, block.unitId, st.startLine, 'call');
          if (cNode) {
            markNode({
              nodeId: cNode.id,
              status: 'hit',
              badgeText: targetBlock ? '已跟进' : '已触达',
              detail: `执行子例程 ${targetName}`,
            });
          }
          if (targetBlock) {
            const mUsing = /\b(?:USING|CHANGING)\s+(.+)$/i.exec(rest);
            const savedScalars: Record<string, string | undefined> = {};
            if (mUsing && targetBlock.formalParams.length > 0) {
              const actuals = mUsing[1]
                .replace(/\bCHANGING\b/gi, ' ')
                .trim()
                .split(/\s+/)
                .filter(Boolean);
              targetBlock.formalParams.forEach((fp, idx) => {
                if (actuals[idx]) {
                  savedScalars[fp] = env.scalars[fp];
                  env.scalars[fp] = String(resolveEnvValue(actuals[idx], env) ?? '').trim();
                }
              });
            }
            await executeUnit(targetBlock, callDepth + 1);
            for (const [fp, prev] of Object.entries(savedScalars)) {
              if (prev === undefined) delete env.scalars[fp];
              else env.scalars[fp] = prev;
            }
            if (blocked) {
              if (cNode) {
                markNode({
                  nodeId: cNode.id,
                  status: 'blocked',
                  badgeText: '内部阻断',
                  detail: `${targetName} 内触发 ${blockedMessage}`,
                });
              }
              return;
            }
          }
          continue;
        }

        // 8. CALL FUNCTION / BAPI (Safe read-only simulation)
        const mCallFn = /^CALL\s+FUNCTION\s+'([^']+)'/i.exec(t);
        if (mCallFn) {
          const fnName = mCallFn[1].toUpperCase();
          const cNode = findGraphNodeForLine(graph, block.unitId, st.startLine);
          hitOutputSet.add(fnName);
          env.sySubrc = 0;
          if (cNode) {
            markNode({
              nodeId: cNode.id,
              status: 'simulated',
              badgeText: '触达(不写库)',
              detail: `模拟触达 ${fnName}，只读模式已跳过实际写入`,
              variablesSnapshot: snapshotScalars(),
            });
          }
          steps.push({
            seq: ++stepCount,
            nodeId: cNode?.id,
            unitId: block.unitId,
            unitName: block.name,
            line: st.startLine,
            kind: 'call',
            status: 'simulated',
            title: `拟调用 ${fnName}`,
            detail: '只读模式，跳过真实接口调用与写库',
          });
          continue;
        }

        // 9. Database Write -> safe simulated hit
        if (/^(?:INSERT|UPDATE|MODIFY|DELETE)\b/i.test(t)) {
          const wNode = findGraphNodeForLine(graph, block.unitId, st.startLine, 'write');
          if (wNode) {
            wNode.tables?.forEach((tb) => hitOutputSet.add(tb));
            markNode({
              nodeId: wNode.id,
              status: 'simulated',
              badgeText: '触达(不写库)',
              detail: `模拟触达写库语句，只读模式未实际落盘`,
              variablesSnapshot: snapshotScalars(),
            });
            steps.push({
              seq: ++stepCount,
              nodeId: wNode.id,
              unitId: block.unitId,
              unitName: block.name,
              line: st.startLine,
              kind: 'write',
              status: 'simulated',
              title: wNode.title,
              detail: '只读模式，不执行写库',
            });
          }
          continue;
        }

        // 10. ALV display / output
        if (/cl_salv_table=>factory|->display\s*\(/i.test(t)) {
          const oNode = findGraphNodeForLine(graph, block.unitId, st.startLine, 'output');
          hitOutputSet.add('ALV 报表输出');
          if (oNode) {
            markNode({
              nodeId: oNode.id,
              status: 'hit',
              badgeText: '触达输出',
              detail: '流程到达 ALV 报表展示',
            });
          }
          continue;
        }

        // 11. ABAP 7.40 table expression lookup or simple scalar/table assignment
        if (/\[[^\]]+=[^\]]+\]/.test(t)) {
          const exprRes = executeAbapReadTable(t, env);
          if (exprRes) {
            steps.push({
              seq: ++stepCount,
              unitId: block.unitId,
              unitName: block.name,
              line: st.startLine,
              kind: 'query',
              status: 'hit',
              title: `查内表 ${exprRes.tableName} (${exprRes.hit ? '命中' : '未命中'})`,
              detail: `${exprRes.keySummary} → sy-subrc = ${env.sySubrc}`,
            });
            continue;
          }
        }

        const mAssign = /^([A-Za-z0-9_\-]+)\s*=\s*([^.]+)$/.exec(t);
        if (mAssign && !/\b(?:SELECT|IF|LOOP|CASE|CALL)\b/i.test(mAssign[1])) {
          const lhs = mAssign[1].toUpperCase();
          const rhsVal = resolveEnvValue(mAssign[2].trim(), env);
          if (Array.isArray(rhsVal)) {
            env.tables[lhs] = rhsVal;
          } else if (!lhs.includes('-')) {
            env.scalars[lhs] = String(rhsVal ?? '').trim();
          }
        }
      }
    };

    if (startBlock) {
      await executeUnit(startBlock, 0);
    }

    for (const u of graph.units) {
      if (!unitStatuses[u.id]) unitStatuses[u.id] = 'skipped';
    }
    for (const n of graph.nodes) {
      if (n.lane === 'center' && !nodeResults[n.id]) {
        nodeResults[n.id] = { nodeId: n.id, status: 'skipped', badgeText: '未走到' };
      }
    }

    return {
      nodeResults,
      unitStatuses,
      hitTableNames: [...hitTableSet],
      hitOutputNames: [...hitOutputSet],
      steps,
      blocked,
      blockedLine,
      blockedMessage,
      blockedNodeId,
      blockedUnitId,
      primaryLoop,
    };
  };

  // Run pass 0 first to discover whether a multi-row business LOOP exists
  const pass0 = await runSinglePass(0);

  let loopIterations: AbapFlowLoopIterationSnapshot[] | undefined;
  let loopTotalRows: number | undefined;
  let activePass = pass0;
  let activeIterationIndex = 0;

  if (pass0.primaryLoop && pass0.primaryLoop.rows.length > 1) {
    const loopTab = pass0.primaryLoop.tableName;
    const allLoopRows = pass0.primaryLoop.rows;
    loopTotalRows = allLoopRows.length;
    const scanCount = Math.min(allLoopRows.length, maxLoopRows);
    const passes: SinglePassOutcome[] = [pass0];

    for (let idx = 1; idx < scanCount; idx += 1) {
      passes.push(await runSinglePass(idx));
    }

    loopIterations = passes.map((p, idx) => {
      const rowData = allLoopRows[idx] ?? {};
      const label = formatRowBriefLabel(rowData, idx);
      const iterHeadline = p.blocked
        ? `${label} 停在第 ${p.blockedLine} 行：${p.blockedMessage}`
        : `${label} 全程通过 (${p.steps.length} 步)`;
      return {
        rowIndex: idx,
        tableName: loopTab,
        label,
        outcome: p.blocked ? 'blocked' : 'completed',
        headline: iterHeadline,
        rowData,
        ...(p.blockedLine !== undefined ? { blockedLine: p.blockedLine } : {}),
        ...(p.blockedMessage ? { blockedMessage: p.blockedMessage } : {}),
        ...(p.blockedNodeId ? { blockedNodeId: p.blockedNodeId } : {}),
        ...(p.blockedUnitId ? { blockedUnitId: p.blockedUnitId } : {}),
        nodeResults: p.nodeResults,
        unitStatuses: p.unitStatuses,
        hitTableNames: p.hitTableNames,
        hitOutputNames: p.hitOutputNames,
        steps: p.steps,
      };
    });

    // Smart default focus: if row 1 passed but a later row blocked, spotlight the first blocked row!
    const firstBlockedIdx = passes.findIndex((p) => p.blocked);
    activeIterationIndex = firstBlockedIdx >= 0 ? firstBlockedIdx : 0;
    activePass = passes[activeIterationIndex];
  }

  const outcome: AbapFlowTraceResult['outcome'] = activePass.blocked
    ? 'blocked'
    : activePass.steps.length > 0
      ? 'completed'
      : 'partial';

  let headline: string;
  if (loopIterations && loopIterations.length > 1) {
    const blockedCount = loopIterations.filter((it) => it.outcome === 'blocked').length;
    const okCount = loopIterations.length - blockedCount;
    headline =
      blockedCount > 0
        ? `共检查 ${loopIterations.length}/${loopTotalRows} 行：${okCount} 行通过，${blockedCount} 行阻断（当前第 ${activeIterationIndex + 1} 行：${activePass.blockedMessage}）`
        : `共检查 ${loopIterations.length}/${loopTotalRows} 行：全部通过（只读采样 ${totalDistinctQueries} 次查询）`;
  } else {
    headline = activePass.blocked
      ? `停在第 ${activePass.blockedLine} 行：${activePass.blockedMessage}`
      : totalDistinctQueries > 0
        ? `全程通过 · 共执行 ${activePass.steps.length} 步、只读采样 ${totalDistinctQueries} 次查询`
        : `已完成模拟运行 · 共命中 ${activePass.steps.length} 步`;
  }

  return {
    objectName: graph.objectName,
    ...(options.serverName ? { serverName: options.serverName } : {}),
    ...(options.isDemo ? { isDemo: true } : {}),
    outcome,
    headline,
    inputsUsed: cleanInputs,
    queriesExecuted: totalDistinctQueries,
    ...(activePass.blockedLine !== undefined ? { blockedLine: activePass.blockedLine } : {}),
    ...(activePass.blockedMessage ? { blockedMessage: activePass.blockedMessage } : {}),
    ...(activePass.blockedNodeId ? { blockedNodeId: activePass.blockedNodeId } : {}),
    ...(activePass.blockedUnitId ? { blockedUnitId: activePass.blockedUnitId } : {}),
    nodeResults: activePass.nodeResults,
    unitStatuses: activePass.unitStatuses,
    hitTableNames: activePass.hitTableNames,
    hitOutputNames: activePass.hitOutputNames,
    steps: activePass.steps,
    ...(loopTotalRows !== undefined ? { loopTotalRows } : {}),
    ...(loopIterations ? { activeIterationIndex, loopIterations } : {}),
    durationMs: Date.now() - startedAt,
    tracedAt: new Date().toISOString(),
  };
}
