import { extractFlowTraceParams, type TraceSqlExecutor } from './abap-flow-tracer.ts';
import { detectMissingDocTargets } from './abap-missing-doc-analyzer.ts';
import { padSapAlphaValue, SAFE_TABLE_NAME_RE, validateReadOnlySelectSql } from './sap-business-guards.ts';
import type {
  AbapFieldValueEvent,
  AbapFieldValueOperand,
  AbapFieldValueTraceResult,
  AbapFieldValueTraceVerdict,
  AbapTraceableFieldCandidate,
} from './types.ts';

interface ParsedStmt {
  text: string;
  startLine: number;
  endLine: number;
}

interface ExecBlock {
  name: string;
  kind: 'MAIN' | 'FORM' | 'FUNCTION' | 'METHOD';
  formalParams: string[];
  changingParams: Set<string>;
  stmts: ParsedStmt[];
  startLine: number;
  endLine: number;
}

interface FieldSymbolBinding {
  tableName: string;
  rowIndex: number;
}

interface ReplayEnv {
  scalars: Record<string, string>;
  constants: Record<string, string>;
  ranges: Record<string, string[]>;
  tables: Record<string, Array<Record<string, unknown>>>;
  structs: Record<string, Record<string, unknown>>;
  fsBindings: Record<string, FieldSymbolBinding>;
  sySubrc: number;
}

interface ControlFrame {
  kind: 'IF' | 'CASE' | 'LOOP';
  parentActive: boolean;
  branchActive: boolean;
  branchTaken: boolean;
  caseValue?: string;
  caseExpr?: string;
  conditionLabel?: string;
  failedConditionLabel?: string;
  loopMeta?: {
    loopHeaderIdx: number;
    tableName: string;
    rows: Array<{ row: Record<string, unknown>; origIdx: number }>;
    currentIter: number;
    waName: string;
    isAssigning: boolean;
  };
}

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

const SKIP_CANDIDATE_TOKENS = new Set([
  'SY',
  'SUBRC',
  'TABIX',
  'DATUM',
  'UZEIT',
  'UNAME',
  'LANGU',
  'INDEX',
  'SCREEN',
  'ACTIVE',
  'INPUT',
  'OUTPUT',
  'INVISIBLE',
  'ABAP_TRUE',
  'ABAP_FALSE',
  'SPACE',
  'MANDT',
  'CLIENT',
]);

const HIGH_VALUE_FIELD_RE =
  /(?:AMT|WRBTR|DMBTR|NETWR|BRTWR|KWERT|KBETR|PREIS|PRICE|TOTAL|SUM|QTY|MENGE|LFIMG|KWMENG|OPEN|REM|BAL|DIFF|RATE|TAX|STAT|STATUS|ZTYPE|MSGTY|TYPE|FLAG|CODE|MSG|MESSAGE|TEXT|MARK|ICON|LIGHT|CMD|COMMAND|REL|ERR|RESULT)/i;

function stripInlineComment(line: string): { code: string; comment?: string } {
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

function splitAbapStatements(source: string): ParsedStmt[] {
  const lines = (source || '').split(/\r?\n/);
  const out: ParsedStmt[] = [];
  let buf = '';
  let startLine = 0;

  const push = (rawText: string, sLine: number, eLine: number) => {
    const cleaned = rawText.replace(/\s+/g, ' ').trim();
    if (cleaned) out.push({ text: cleaned, startLine: sLine, endLine: eLine });
  };

  for (let i = 0; i < lines.length; i += 1) {
    const ln = i + 1;
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed || raw.startsWith('*') || trimmed.startsWith('"')) continue;
    const { code } = stripInlineComment(raw);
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
        push(buf, startLine, ln);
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
  if (buf.trim()) push(buf, startLine || lines.length, lines.length);
  return out;
}

function extractFieldCommentsAndConstants(source: string): {
  comments: Record<string, string>;
  constants: Record<string, string>;
} {
  const comments: Record<string, string> = {};
  const constants: Record<string, string> = {};
  const lines = (source || '').split(/\r?\n/);
  let inConstChain = false;

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed || raw.startsWith('*') || trimmed.startsWith('"')) continue;
    const { code, comment } = stripInlineComment(raw);
    const clean = code.trim();
    if (!clean) continue;

    // Extract inline comments on TYPES / DATA / CONSTANTS / PARAMETERS / SELECT-OPTIONS fields
    if (comment && comment.length <= 36) {
      const cleanComment = comment.replace(/^[:：\-–—\s]+/, '').trim();
      const mDecl =
        /^(?:(?:DATA|TYPES|CONSTANTS|PARAMETERS?|SELECT-OPTIONS?)\s*:?\s*)?([A-Za-z_][A-Za-z0-9_]{1,29})\s+(?:TYPE|LIKE|FOR|AS|VALUE)\b/i.exec(
          clean,
        );
      if (mDecl && cleanComment) {
        const nm = mDecl[1].toUpperCase();
        if (!comments[nm]) comments[nm] = cleanComment;
      }
    }

    // Parse CONSTANTS values
    let work = clean;
    let checkConst = false;
    if (/^CONSTANTS?\s*:/i.test(work)) {
      inConstChain = true;
      work = work.replace(/^CONSTANTS?\s*:\s*/i, '');
      checkConst = true;
    } else if (/^CONSTANTS?\s+/i.test(work)) {
      inConstChain = false;
      work = work.replace(/^CONSTANTS?\s+/i, '');
      checkConst = true;
    } else if (inConstChain) {
      checkConst = true;
    }

    if (checkConst) {
      const ends = work.endsWith('.');
      const parts = work.replace(/[.,]\s*$/, '').split(',');
      for (const p of parts) {
        const mC =
          /^([A-Za-z_][A-Za-z0-9_]{1,29})\b.*?\bVALUE\s+(?:'([^']*)'|(-?\d+(?:\.\d+)?))/i.exec(
            p.trim(),
          );
        if (mC) {
          constants[mC[1].toUpperCase()] = mC[2] !== undefined ? mC[2] : mC[3];
        }
      }
      if (ends) inConstChain = false;
    }
  }

  return { comments, constants };
}

function canonicalFieldKey(expr: string): { key: string; kind: 'field' | 'var' } {
  const clean = expr.trim().replace(/^@/, '').toUpperCase();
  const dashIdx = clean.lastIndexOf('-');
  if (dashIdx > 0 && !clean.startsWith('SY-') && !clean.startsWith('SCREEN-')) {
    return { key: clean.slice(dashIdx + 1), kind: 'field' };
  }
  return { key: clean, kind: 'var' };
}

function matchesWatchTarget(expr: string, targetField: string): boolean {
  const clean = expr.trim().replace(/^@/, '').toUpperCase();
  const target = targetField.trim().toUpperCase();
  if (!clean || !target) return false;
  if (clean.startsWith('SY-') || clean.startsWith('SCREEN-')) {
    return clean === target;
  }
  if (target.includes('-')) {
    return clean === target || clean.endsWith(`-${target.split('-').pop()}`);
  }
  if (clean === target) return true;
  if (clean.endsWith(`-${target}`)) return true;
  return false;
}

/**
 * Scans ABAP source for fields and variables that are assigned, computed, cleared,
 * or fetched from DB so the user can pick any traceable target in one click.
 */
export function detectTraceableValueFields(sourceText: string): AbapTraceableFieldCandidate[] {
  const stmts = splitAbapStatements(sourceText);
  const { comments } = extractFieldCommentsAndConstants(sourceText);
  const stats = new Map<string, AbapTraceableFieldCandidate>();

  const ensure = (key: string, kind: 'field' | 'var', sampleExpr?: string) => {
    const up = key.trim().toUpperCase();
    if (!up || up.length < 2 || SKIP_CANDIDATE_TOKENS.has(up)) return null;
    if (/^(?:[SP]_|C_|CNS_|CO_|GC_|LC_)/i.test(up)) return null;
    let rec = stats.get(up);
    if (!rec) {
      rec = {
        field: up,
        ...(comments[up] ? { label: comments[up] } : {}),
        kind,
        mutationCount: 0,
        readCount: 0,
        ...(sampleExpr ? { sampleExpr } : {}),
      };
      stats.set(up, rec);
    } else if (kind === 'field' && rec.kind === 'var') {
      rec.kind = 'field';
    }
    return rec;
  };

  let inBranchDepth = 0;

  for (const st of stmts) {
    const t = st.text;
    if (/^(?:IF|CASE)\b/i.test(t)) {
      inBranchDepth += 1;
      continue;
    }
    if (/^(?:ENDIF|ENDCASE)\b/i.test(t)) {
      inBranchDepth = Math.max(0, inBranchDepth - 1);
      continue;
    }
    if (/^(?:DATA\s*:|DATA\s+|TYPES|CONSTANTS|TABLES|PARAMETERS?|SELECT-OPTIONS?|FIELD-SYMBOLS|REPORT|INCLUDE|FORM|ENDFORM|FUNCTION|ENDFUNCTION|METHOD|ENDMETHOD|START-OF-SELECTION|END-OF-SELECTION)\b/i.test(t)) {
      continue;
    }

    // Direct assignment / compound assignment / COMPUTE / inline DATA(var) = expr
    const mAssign =
      /^(?:DATA\s*\(\s*([A-Za-z_][A-Za-z0-9_]*)\s*\)|(?:COMPUTE\s+)?([A-Za-z_<][A-Za-z0-9_<>-]*(?:-[A-Za-z0-9_\/]+)?))\s*(\+=|-=|\*=|\/=|=)\s*(.+)$/i.exec(
        t,
      );
    if (mAssign && !/^(?:IF|ELSEIF|WHEN|CHECK|WHERE|LOOP|READ|SELECT|CALL|PERFORM|MODIFY|UPDATE|DELETE|INSERT|MESSAGE)\b/i.test(t)) {
      const lhs = (mAssign[1] || mAssign[2]).toUpperCase();
      const op = mAssign[3];
      const rhs = mAssign[4];
      if (!lhs.startsWith('SY-') && !lhs.startsWith('SCREEN-')) {
        const { key, kind } = canonicalFieldKey(lhs);
        const rec = ensure(key, kind, lhs);
        if (rec) {
          rec.mutationCount += 1;
          if (op !== '=' || /\s[+\-*\/]\s|\b(?:DIV|MOD)\b/i.test(rhs)) rec.hasArithmetic = true;
          if (inBranchDepth > 0) rec.hasConditional = true;
        }
      }
      continue;
    }

    // ADD / SUBTRACT / MULTIPLY / DIVIDE
    const mAddSub = /^(?:ADD|SUBTRACT)\s+.+?\s+(?:TO|FROM)\s+([A-Za-z_<][A-Za-z0-9_<>-]*)$/i.exec(t);
    if (mAddSub) {
      const lhs = mAddSub[1].toUpperCase();
      const { key, kind } = canonicalFieldKey(lhs);
      const rec = ensure(key, kind, lhs);
      if (rec) {
        rec.mutationCount += 1;
        rec.hasArithmetic = true;
        if (inBranchDepth > 0) rec.hasConditional = true;
      }
      continue;
    }

    const mMulDiv = /^(?:MULTIPLY|DIVIDE)\s+([A-Za-z_<][A-Za-z0-9_<>-]*)\s+BY\s+.+$/i.exec(t);
    if (mMulDiv) {
      const lhs = mMulDiv[1].toUpperCase();
      const { key, kind } = canonicalFieldKey(lhs);
      const rec = ensure(key, kind, lhs);
      if (rec) {
        rec.mutationCount += 1;
        rec.hasArithmetic = true;
        if (inBranchDepth > 0) rec.hasConditional = true;
      }
      continue;
    }

    // MOVE a TO b / CONCATENATE ... INTO b
    const mMove = /^(?:MOVE\s+.+?\s+TO|CONCATENATE\s+.+?\s+INTO)\s+([A-Za-z_<][A-Za-z0-9_<>-]*)\b/i.exec(t);
    if (mMove) {
      const lhs = mMove[1].toUpperCase();
      const { key, kind } = canonicalFieldKey(lhs);
      const rec = ensure(key, kind, lhs);
      if (rec) {
        rec.mutationCount += 1;
        if (inBranchDepth > 0) rec.hasConditional = true;
      }
      continue;
    }

    // CLEAR x
    const mClear = /^CLEAR\s*:?\s*(.+)$/i.exec(t);
    if (mClear) {
      const items = mClear[1].split(',').map((s) => s.trim().split(/\s+/)[0]).filter(Boolean);
      for (const item of items) {
        if (!item.includes('-') && /^(?:LT_|GT_|GS_|LS_|WA_|<)/i.test(item)) continue;
        const { key, kind } = canonicalFieldKey(item);
        const rec = ensure(key, kind, item.toUpperCase());
        if (rec) {
          rec.mutationCount += 1;
          rec.hasClear = true;
          if (inBranchDepth > 0) rec.hasConditional = true;
        }
      }
      continue;
    }

    // SELECT columns
    if (/^SELECT\b/i.test(t)) {
      const mCols = /^SELECT\s+(?:SINGLE\s+|DISTINCT\s+)?(.+?)\s+FROM\b/i.exec(t);
      if (mCols && mCols[1].trim() !== '*') {
        const colParts = mCols[1].split(/[,\s]+/).filter(Boolean);
        for (const cp of colParts) {
          const cleanCol = cp.includes('~') ? cp.split('~')[1] : cp;
          if (!/^[A-Za-z_][A-Za-z0-9_]{1,28}$/.test(cleanCol)) continue;
          if (/^(?:AS|SUM|COUNT|MAX|MIN|AVG|INTO|TABLE|CORRESPONDING|FIELDS|OF)$/i.test(cleanCol)) continue;
          const rec = ensure(cleanCol, 'field', cleanCol.toUpperCase());
          if (rec) rec.readCount += 1;
        }
      }
    }
  }

  const list = [...stats.values()];
  list.sort((a, b) => {
    const score = (c: AbapTraceableFieldCandidate) =>
      (c.mutationCount > 0 ? 100 : 0) +
      (c.hasArithmetic ? 35 : 0) +
      (c.hasClear ? 22 : 0) +
      (c.hasConditional ? 18 : 0) +
      (HIGH_VALUE_FIELD_RE.test(c.field) ? 25 : 0) +
      Math.min(20, c.mutationCount * 4) +
      Math.min(10, c.readCount * 2);
    return score(b) - score(a) || a.field.localeCompare(b.field);
  });

  return list.slice(0, 40);
}

function buildExecBlocks(stmts: ParsedStmt[]): {
  entryBlocks: ExecBlock[];
  blockByName: Map<string, ExecBlock>;
} {
  const blocks: ExecBlock[] = [];
  const blockByName = new Map<string, ExecBlock>();
  const mainStmts: ParsedStmt[] = [];
  let inStartOfSel = false;
  let current: ExecBlock | null = null;

  for (const st of stmts) {
    const t = st.text;
    const mForm = /^FORM\s+([A-Za-z0-9_\/]+)(.*)$/i.exec(t);
    if (mForm) {
      const formName = mForm[1].toUpperCase();
      const rest = mForm[2] || '';
      const formalParams: string[] = [];
      const changingParams = new Set<string>();
      let mode: 'NONE' | 'USING' | 'CHANGING' = 'NONE';
      const tokens = rest.split(/\s+/).filter(Boolean);
      for (let i = 0; i < tokens.length; i += 1) {
        const tk = tokens[i].toUpperCase();
        if (tk === 'USING') {
          mode = 'USING';
          continue;
        }
        if (tk === 'CHANGING') {
          mode = 'CHANGING';
          continue;
        }
        if (tk === 'TABLES') {
          mode = 'NONE';
          continue;
        }
        if (tk === 'TYPE' || tk === 'LIKE') {
          i += 1;
          continue;
        }
        if (tk === 'VALUE') continue;
        const clean = tk.replace(/^[()]+|[()]+$/g, '');
        if (mode !== 'NONE' && /^[A-Z_][A-Z0-9_]*$/.test(clean)) {
          formalParams.push(clean);
          if (mode === 'CHANGING') changingParams.add(clean);
        }
      }
      current = {
        name: formName,
        kind: 'FORM',
        formalParams,
        changingParams,
        stmts: [],
        startLine: st.startLine,
        endLine: st.endLine,
      };
      blocks.push(current);
      blockByName.set(formName, current);
      inStartOfSel = false;
      continue;
    }

    if (/^ENDFORM\b/i.test(t)) {
      if (current) current.endLine = st.endLine;
      current = null;
      continue;
    }

    const mFunc = /^FUNCTION\s+([A-Za-z0-9_\/]+)/i.exec(t);
    if (mFunc) {
      current = {
        name: mFunc[1].toUpperCase(),
        kind: 'FUNCTION',
        formalParams: [],
        changingParams: new Set(),
        stmts: [],
        startLine: st.startLine,
        endLine: st.endLine,
      };
      blocks.push(current);
      blockByName.set(current.name, current);
      continue;
    }
    if (/^ENDFUNCTION\b/i.test(t)) {
      if (current) current.endLine = st.endLine;
      current = null;
      continue;
    }

    const mMeth = /^METHOD\s+([A-Za-z0-9_\/~]+)/i.exec(t);
    if (mMeth) {
      current = {
        name: mMeth[1].toUpperCase(),
        kind: 'METHOD',
        formalParams: [],
        changingParams: new Set(),
        stmts: [],
        startLine: st.startLine,
        endLine: st.endLine,
      };
      blocks.push(current);
      blockByName.set(current.name, current);
      continue;
    }
    if (/^ENDMETHOD\b/i.test(t)) {
      if (current) current.endLine = st.endLine;
      current = null;
      continue;
    }

    if (/^START-OF-SELECTION\b/i.test(t)) {
      inStartOfSel = true;
      current = null;
      continue;
    }
    if (/^(?:INITIALIZATION|AT\s+SELECTION-SCREEN|TOP-OF-PAGE|END-OF-PAGE|AT\s+USER-COMMAND)\b/i.test(t)) {
      inStartOfSel = false;
      current = null;
      continue;
    }

    if (current) {
      current.stmts.push(st);
      current.endLine = st.endLine;
    } else if (
      inStartOfSel ||
      !/^(?:REPORT|PROGRAM|INCLUDE|TABLES|TYPES|DATA|CONSTANTS|STATICS|FIELD-SYMBOLS|PARAMETERS?|SELECT-OPTIONS?|SELECTION-SCREEN|CLASS|ENDCLASS|INTERFACE|ENDINTERFACE)\b/i.test(
        t,
      )
    ) {
      mainStmts.push(st);
    }
  }

  const entryBlocks: ExecBlock[] = [];
  if (mainStmts.length > 0) {
    entryBlocks.push({
      name: 'START-OF-SELECTION',
      kind: 'MAIN',
      formalParams: [],
      changingParams: new Set(),
      stmts: mainStmts,
      startLine: mainStmts[0].startLine,
      endLine: mainStmts[mainStmts.length - 1].endLine,
    });
  } else {
    // Standalone FUNCTION / METHOD or include file with only FORMs
    const funcsOrMethods = blocks.filter((b) => b.kind === 'FUNCTION' || b.kind === 'METHOD');
    if (funcsOrMethods.length > 0) {
      entryBlocks.push(funcsOrMethods[0]);
    } else {
      // Standalone *_F01 include: execute all non-UI FORMs in order
      const bizForms = blocks.filter(
        (b) => !/^(?:FRM_SET_SCREEN|FRM_INIT|FRM_PBO|FRM_PAI|FRM_PF_STATUS|FRM_USER_COMMAND)/i.test(b.name),
      );
      entryBlocks.push(...(bizForms.length > 0 ? bizForms : blocks));
    }
  }

  return { entryBlocks, blockByName };
}

function formatNumClean(n: number, preserveDecimals = false): string {
  if (!Number.isFinite(n)) return '0';
  const rounded = Math.round(n * 1e6) / 1e6;
  if (preserveDecimals && Number.isInteger(rounded)) {
    return rounded.toFixed(2);
  }
  if (preserveDecimals) {
    const s = String(rounded);
    const dec = s.split('.')[1] ?? '';
    if (dec.length === 1) return `${s}0`;
    return s;
  }
  return String(rounded);
}

function formatDisplayValue(val: unknown): string {
  if (val === undefined || val === null) return "'' (空)";
  const s = String(val).trim();
  if (s === '') return "'' (空)";
  if (/^-?\d+(?:\.\d+)?$/.test(s)) return s;
  return `'${s}'`;
}

function isInitialVal(val: unknown): boolean {
  if (val === undefined || val === null) return true;
  if (Array.isArray(val)) return val.length === 0;
  if (typeof val === 'object') {
    const vals = Object.values(val as Record<string, unknown>);
    return vals.length === 0 || vals.every((v) => isInitialVal(v));
  }
  const s = String(val).trim();
  return s === '' || s === '0' || s === '0.00' || s === '0.000' || s === '00000000';
}

function padForKey(keyField: string, rawVal: string): string {
  const hint = ALPHA_KEY_LENGTHS[keyField.toUpperCase()];
  if (!hint) return rawVal;
  return padSapAlphaValue(rawVal, hint);
}

function readEnvToken(rawToken: string, env: ReplayEnv): unknown {
  const raw = rawToken.trim().replace(/^@/, '');
  if (!raw) return '';
  if (raw.startsWith("'") && raw.endsWith("'") && raw.length >= 2) {
    return raw.slice(1, -1).replace(/''/g, "'");
  }
  if (/^-?\d+(?:\.\d+)?$/.test(raw)) return raw;

  const up = raw.toUpperCase();
  if (up === 'ABAP_TRUE') return 'X';
  if (up === 'ABAP_FALSE' || up === 'SPACE') return '';
  if (up === 'SY-SUBRC') return String(env.sySubrc);
  if (up === 'SY-DATUM') return new Date().toISOString().slice(0, 10).replace(/-/g, '');
  if (up === 'SY-LANGU') return '1';

  const mField = /^([A-Za-z0-9_<>]+)-([A-Za-z0-9_\/]+)$/.exec(up);
  if (mField) {
    const stName = mField[1];
    const col = mField[2];
    const st = env.structs[stName];
    if (st) {
      if (col in st) return st[col];
      const matched = Object.keys(st).find((k) => k.toUpperCase() === col || k.toUpperCase().endsWith(`~${col}`));
      if (matched) return st[matched];
    }
    return '';
  }

  if (up in env.constants) return env.constants[up];
  if (up in env.scalars) return env.scalars[up];
  if (up in env.tables) return env.tables[up];
  if (up in env.structs) return env.structs[up];
  if (up in env.ranges) return env.ranges[up];
  return '';
}

function writeEnvTarget(lhsRaw: string, value: string, env: ReplayEnv): { before: string; after: string } {
  const up = lhsRaw.trim().replace(/^@/, '').toUpperCase();
  const prevRaw = readEnvToken(up, env);
  const before = typeof prevRaw === 'object' ? '' : String(prevRaw ?? '').trim();

  const mField = /^([A-Za-z0-9_<>]+)-([A-Za-z0-9_\/]+)$/.exec(up);
  if (mField) {
    const stName = mField[1];
    const col = mField[2];
    if (!env.structs[stName]) env.structs[stName] = {};
    env.structs[stName][col] = value;

    // If writing through a LOOP ASSIGNING field-symbol, sync directly back to backing internal table row!
    const fsBind = env.fsBindings[stName];
    if (fsBind && env.tables[fsBind.tableName]?.[fsBind.rowIndex]) {
      env.tables[fsBind.tableName][fsBind.rowIndex][col] = value;
    }
  } else {
    env.scalars[up] = value;
  }

  return { before, after: value };
}

function splitTopLevelLogical(expr: string, kw: 'AND' | 'OR'): string[] {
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
      const slice = expr.slice(i, i + kwLen).toUpperCase();
      const prevCh = i > 0 ? expr[i - 1] : ' ';
      const nextCh = i + kwLen < expr.length ? expr[i + kwLen] : ' ';
      if (slice === kw && /\s/.test(prevCh) && /\s/.test(nextCh)) {
        parts.push(expr.slice(last, i).trim());
        last = i + kwLen;
        i += kwLen - 1;
      }
    }
  }
  const tail = expr.slice(last).trim();
  if (tail) parts.push(tail);
  return parts;
}

function evaluateCondition(exprRaw: string, env: ReplayEnv): { result: boolean; explanation: string } {
  let expr = exprRaw.trim();
  while (expr.startsWith('(') && expr.endsWith(')')) {
    let depth = 0;
    let balanced = true;
    for (let i = 0; i < expr.length; i += 1) {
      if (expr[i] === '(') depth += 1;
      else if (expr[i] === ')') depth -= 1;
      if (depth === 0 && i < expr.length - 1) {
        balanced = false;
        break;
      }
    }
    if (balanced) expr = expr.slice(1, -1).trim();
    else break;
  }

  const orParts = splitTopLevelLogical(expr, 'OR');
  if (orParts.length > 1) {
    const subs = orParts.map((p) => evaluateCondition(p, env));
    const hit = subs.find((s) => s.result);
    return {
      result: Boolean(hit),
      explanation: hit ? hit.explanation : subs.map((s) => s.explanation).join(' OR '),
    };
  }

  const andParts = splitTopLevelLogical(expr, 'AND');
  if (andParts.length > 1) {
    const subs = andParts.map((p) => evaluateCondition(p, env));
    const failed = subs.find((s) => !s.result);
    return {
      result: !failed,
      explanation: failed ? failed.explanation : subs.map((s) => s.explanation).join(' AND '),
    };
  }

  if (/^NOT\s+/i.test(expr)) {
    const inner = evaluateCondition(expr.replace(/^NOT\s+/i, ''), env);
    return { result: !inner.result, explanation: `NOT (${inner.explanation})` };
  }

  // IS [NOT] INITIAL
  const mInit = /^([A-Za-z0-9_<>\-\[\]]+)\s+IS\s+(NOT\s+)?INITIAL$/i.exec(expr);
  if (mInit) {
    const tok = mInit[1].replace(/\[\]$/, '');
    const negate = Boolean(mInit[2]);
    const val = readEnvToken(tok, env);
    const empty = isInitialVal(val);
    const res = negate ? !empty : empty;
    const valDisp = Array.isArray(val) ? `${val.length} 行` : formatDisplayValue(val);
    return {
      result: res,
      explanation: `${tok.toUpperCase()} = ${valDisp} (${empty ? '为空' : '非空'})`,
    };
  }

  // Binary comparison — require whitespace around bare '<' / '>' so FIELD-SYMBOL names like <fs_out> are never split!
  const mBin =
    /^(.+?)(?:\s+(<>|>=|<=|>|<|=|EQ|NE|GT|LT|GE|LE|IN)\s+|\s*(<>|>=|<=|=)\s*)(.+)$/i.exec(expr);
  if (mBin) {
    const lhsExpr = mBin[1].trim();
    const op = (mBin[2] || mBin[3]).toUpperCase();
    const rhsExpr = mBin[4].trim();
    const lhsEval = evaluateAbapExpression(lhsExpr, env);
    const lhsVal = lhsEval.value;

    if (op === 'IN') {
      const rangeKey = rhsExpr.replace(/^@/, '').toUpperCase();
      const rangeVals = env.ranges[rangeKey] ?? [];
      const res =
        rangeVals.length === 0 ||
        rangeVals.some((rv) => rv.toUpperCase() === lhsVal.toUpperCase() || rv.replace(/^0+/, '') === lhsVal.replace(/^0+/, ''));
      return {
        result: res,
        explanation: `${lhsExpr.toUpperCase()} = ${formatDisplayValue(lhsVal)} ${res ? '命中' : '不满足'} ${rangeKey}`,
      };
    }

    const rhsEval = evaluateAbapExpression(rhsExpr, env);
    const rhsVal = rhsEval.value;
    const nL = Number(lhsVal);
    const nR = Number(rhsVal);
    const bothNum = lhsVal !== '' && rhsVal !== '' && Number.isFinite(nL) && Number.isFinite(nR);

    let res = false;
    if (op === '=' || op === 'EQ') {
      res = bothNum ? nL === nR : lhsVal.toUpperCase() === rhsVal.toUpperCase();
    } else if (op === '<>' || op === 'NE') {
      res = bothNum ? nL !== nR : lhsVal.toUpperCase() !== rhsVal.toUpperCase();
    } else if (op === '>' || op === 'GT') {
      res = bothNum ? nL > nR : lhsVal > rhsVal;
    } else if (op === '<' || op === 'LT') {
      res = bothNum ? nL < nR : lhsVal < rhsVal;
    } else if (op === '>=' || op === 'GE') {
      res = bothNum ? nL >= nR : lhsVal >= rhsVal;
    } else if (op === '<=' || op === 'LE') {
      res = bothNum ? nL <= nR : lhsVal <= rhsVal;
    }

    return {
      result: res,
      explanation: `${lhsExpr.toUpperCase()} 实值 ${formatDisplayValue(lhsVal)} ${op} ${formatDisplayValue(rhsVal)}`,
    };
  }

  return { result: false, explanation: expr };
}

interface ExprToken {
  type: 'num' | 'str' | 'ident' | 'op' | 'lparen' | 'rparen';
  text: string;
}

function tokenizeAbapExpr(expr: string): ExprToken[] {
  const tokens: ExprToken[] = [];
  let i = 0;
  const s = expr.trim();

  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === "'") {
      let j = i + 1;
      let val = '';
      while (j < s.length) {
        if (s[j] === "'" && s[j + 1] === "'") {
          val += "'";
          j += 2;
        } else if (s[j] === "'") {
          j += 1;
          break;
        } else {
          val += s[j];
          j += 1;
        }
      }
      tokens.push({ type: 'str', text: val });
      i = j;
      continue;
    }
    if (ch === '|') {
      let j = i + 1;
      while (j < s.length && s[j] !== '|') j += 1;
      tokens.push({ type: 'str', text: s.slice(i, j + 1) });
      i = j + 1;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen', text: '(' });
      i += 1;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen', text: ')' });
      i += 1;
      continue;
    }
    if (ch === '&' && s[i + 1] === '&') {
      tokens.push({ type: 'op', text: '&&' });
      i += 2;
      continue;
    }
    if (ch === '+' || ch === '*' || ch === '/') {
      tokens.push({ type: 'op', text: ch });
      i += 1;
      continue;
    }
    // '-' is a binary/unary operator ONLY when surrounded by space or after '(' or op; otherwise part of struct-field like ls_po-netwr!
    if (ch === '-') {
      const prevTok = tokens[tokens.length - 1];
      const nextCh = s[i + 1] || '';
      const isUnarySign =
        (!prevTok || prevTok.type === 'op' || prevTok.type === 'lparen') && /\d/.test(nextCh);
      if (!isUnarySign) {
        tokens.push({ type: 'op', text: '-' });
        i += 1;
        continue;
      }
    }
    if (/[\d]/.test(ch) || (ch === '-' && /\d/.test(s[i + 1] || ''))) {
      let j = i + (ch === '-' ? 1 : 0);
      while (j < s.length && /[\d.]/.test(s[j])) j += 1;
      tokens.push({ type: 'num', text: s.slice(i, j) });
      i = j;
      continue;
    }
    // Identifier (including <fs_po>-field, ls_po-field, @lv_x)
    if (/[A-Za-z_@<]/.test(ch)) {
      let j = i;
      while (j < s.length && /[A-Za-z0-9_<>@\/]/.test(s[j])) j += 1;
      // Attach -field component when directly glued with no space (e.g. ls_po-netwr)
      if (s[j] === '-' && /[A-Za-z0-9_\/]/.test(s[j + 1] || '')) {
        j += 1;
        while (j < s.length && /[A-Za-z0-9_\/]/.test(s[j])) j += 1;
      }
      const word = s.slice(i, j);
      const up = word.toUpperCase();
      if (up === 'DIV' || up === 'MOD') {
        tokens.push({ type: 'op', text: up });
      } else {
        tokens.push({ type: 'ident', text: word });
      }
      i = j;
      continue;
    }
    i += 1;
  }

  return tokens;
}

function interpolateStringTemplate(rawTpl: string, env: ReplayEnv, operands: AbapFieldValueOperand[]): string {
  const inner = rawTpl.startsWith('|') && rawTpl.endsWith('|') ? rawTpl.slice(1, -1) : rawTpl;
  return inner.replace(/\{([^}]+)\}/g, (_, inside: string) => {
    const cleanExpr = inside.trim().split(/\s+(?:ALPHA|DATE|TIME|CURRENCY|DECIMALS)\s*=/i)[0].trim();
    const ev = evaluateAbapExpression(cleanExpr, env);
    for (const op of ev.operands) {
      if (!operands.some((o) => o.expr === op.expr)) operands.push(op);
    }
    return ev.value;
  });
}

function evaluateAbapExpression(
  rawExpr: string,
  env: ReplayEnv,
): { value: string; formulaDisplay?: string; isArithmetic: boolean; operands: AbapFieldValueOperand[] } {
  const expr = rawExpr.trim();
  const operands: AbapFieldValueOperand[] = [];

  if (!expr) return { value: '', isArithmetic: false, operands };

  // Unwrap CONV <type>( inner )
  const mConv = /^CONV\s+[A-Za-z0-9_#\/]+\s*\((.+)\)$/i.exec(expr);
  if (mConv) {
    return evaluateAbapExpression(mConv[1], env);
  }

  // Handle COND #( WHEN ... THEN ... ELSE ... )
  const mCond = /^COND\s+[A-Za-z0-9_#\/]+\s*\((.+)\)$/i.exec(expr);
  if (mCond) {
    const body = mCond[1].trim();
    const branchRe = /\bWHEN\s+(.+?)\s+THEN\s+(.+?)(?=\s+\b(?:WHEN|ELSE)\b|$)/gi;
    let m: RegExpExecArray | null;
    while ((m = branchRe.exec(body)) !== null) {
      const condRes = evaluateCondition(m[1], env);
      if (condRes.result) {
        const valRes = evaluateAbapExpression(m[2], env);
        return {
          ...valRes,
          formulaDisplay: `COND 命中 (${condRes.explanation}) → ${formatDisplayValue(valRes.value)}`,
        };
      }
    }
    const mElse = /\bELSE\s+(.+)$/i.exec(body);
    if (mElse) {
      const valRes = evaluateAbapExpression(mElse[1], env);
      return {
        ...valRes,
        formulaDisplay: `COND 走 ELSE → ${formatDisplayValue(valRes.value)}`,
      };
    }
    return { value: '', isArithmetic: false, operands };
  }

  // Handle SWITCH #( var WHEN v1 THEN r1 ... ELSE rN )
  const mSwitch = /^SWITCH\s+[A-Za-z0-9_#\/]+\s*\(\s*([A-Za-z0-9_<>\-@]+)\s+(.+)\)$/i.exec(expr);
  if (mSwitch) {
    const swEval = evaluateAbapExpression(mSwitch[1], env);
    const body = mSwitch[2].trim();
    const branchRe = /\bWHEN\s+(.+?)\s+THEN\s+(.+?)(?=\s+\b(?:WHEN|ELSE)\b|$)/gi;
    let m: RegExpExecArray | null;
    while ((m = branchRe.exec(body)) !== null) {
      const cand = evaluateAbapExpression(m[1], env);
      if (cand.value.toUpperCase() === swEval.value.toUpperCase()) {
        const valRes = evaluateAbapExpression(m[2], env);
        return {
          ...valRes,
          operands: [...swEval.operands, ...valRes.operands],
          formulaDisplay: `SWITCH ${mSwitch[1].toUpperCase()} (${formatDisplayValue(swEval.value)}) → ${formatDisplayValue(valRes.value)}`,
        };
      }
    }
    const mElse = /\bELSE\s+(.+)$/i.exec(body);
    if (mElse) {
      const valRes = evaluateAbapExpression(mElse[1], env);
      return {
        ...valRes,
        operands: [...swEval.operands, ...valRes.operands],
        formulaDisplay: `SWITCH ${mSwitch[1].toUpperCase()} (${formatDisplayValue(swEval.value)}) 走 ELSE → ${formatDisplayValue(valRes.value)}`,
      };
    }
    return { value: '', isArithmetic: false, operands: swEval.operands };
  }

  // Built-in functions: ABS(...), LINES(...), STRLEN(...)
  const mFn = /^(ABS|LINES|STRLEN|ROUND)\s*\((.+)\)$/i.exec(expr);
  if (mFn) {
    const fn = mFn[1].toUpperCase();
    const inner = mFn[2].trim();
    if (fn === 'LINES') {
      const tbl = env.tables[inner.toUpperCase()] ?? [];
      return { value: String(tbl.length), formulaDisplay: `LINES(${inner.toUpperCase()}) = ${tbl.length}`, isArithmetic: true, operands };
    }
    if (fn === 'ABS') {
      const ev = evaluateAbapExpression(inner, env);
      const num = Math.abs(Number(ev.value) || 0);
      const out = formatNumClean(num, ev.value.includes('.'));
      return { value: out, formulaDisplay: `ABS(${ev.value}) = ${out}`, isArithmetic: true, operands: ev.operands };
    }
    if (fn === 'STRLEN') {
      const ev = evaluateAbapExpression(inner, env);
      return { value: String(ev.value.length), formulaDisplay: `STRLEN('${ev.value}') = ${ev.value.length}`, isArithmetic: true, operands: ev.operands };
    }
    if (fn === 'ROUND') {
      const mVal = /\bVAL\s*=\s*([^,\s]+(?:\s*[+\-*\/]\s*[^,\s]+)*)/i.exec(inner);
      const mDec = /\bDEC\s*=\s*(\d+)/i.exec(inner);
      const ev = evaluateAbapExpression(mVal ? mVal[1] : inner, env);
      const dec = mDec ? Number(mDec[1]) : 2;
      const num = Number(ev.value) || 0;
      const out = num.toFixed(Math.min(6, dec));
      return { value: out, formulaDisplay: `ROUND(${ev.value}, ${dec}) = ${out}`, isArithmetic: true, operands: ev.operands };
    }
  }

  // ABAP 7.40 table expression: lt_tab[ key = val ]-field
  const mTabExpr = /^([A-Za-z0-9_]+)\[\s*([^\]]+?)\s*\](?:-([A-Za-z0-9_\/]+))?$/i.exec(expr);
  if (mTabExpr) {
    const tName = mTabExpr[1].toUpperCase();
    const condStr = mTabExpr[2].trim();
    const colOut = mTabExpr[3]?.toUpperCase();
    const rows = env.tables[tName] ?? [];
    const kvPairs = [...condStr.matchAll(/([A-Za-z0-9_]+)\s*=\s*([^\s]+)/g)];
    const hit = rows.find((r) =>
      kvPairs.every(([, k, vTok]) => {
        const expected = evaluateAbapExpression(vTok, env).value;
        const actual = String(r[k.toUpperCase()] ?? '').trim();
        return actual.toUpperCase() === expected.toUpperCase();
      }),
    );
    const val = hit && colOut ? String(hit[colOut] ?? '').trim() : '';
    return {
      value: val,
      formulaDisplay: `${tName}[${condStr}]${colOut ? `-${colOut}` : ''} = ${formatDisplayValue(val)}`,
      isArithmetic: false,
      operands,
    };
  }

  // Pure string template |...|
  if (expr.startsWith('|') && expr.endsWith('|') && !expr.includes('&&')) {
    const rendered = interpolateStringTemplate(expr, env, operands);
    return { value: rendered, isArithmetic: false, operands };
  }

  const tokens = tokenizeAbapExpr(expr);
  if (tokens.length === 0) return { value: '', isArithmetic: false, operands };

  // Handle string concatenation with &&
  if (tokens.some((tk) => tk.type === 'op' && tk.text === '&&')) {
    const segs = expr.split('&&').map((s) => evaluateAbapExpression(s, env));
    const merged = segs.map((s) => s.value).join('');
    const allOps: AbapFieldValueOperand[] = [];
    for (const s of segs) {
      for (const o of s.operands) {
        if (!allOps.some((x) => x.expr === o.expr)) allOps.push(o);
      }
    }
    return {
      value: merged,
      formulaDisplay: `${segs.map((s) => formatDisplayValue(s.value)).join(' && ')} = ${formatDisplayValue(merged)}`,
      isArithmetic: false,
      operands: allOps,
    };
  }

  // Single token fast path
  if (tokens.length === 1) {
    const tk = tokens[0];
    if (tk.type === 'str') {
      const v = tk.text.startsWith('|') ? interpolateStringTemplate(tk.text, env, operands) : tk.text;
      return { value: v, isArithmetic: false, operands };
    }
    if (tk.type === 'num') {
      return { value: tk.text, isArithmetic: false, operands };
    }
    if (tk.type === 'ident') {
      const up = tk.text.replace(/^@/, '').toUpperCase();
      const raw = readEnvToken(up, env);
      const val = typeof raw === 'object' ? '' : String(raw ?? '').trim();
      if (!/^(?:ABAP_TRUE|ABAP_FALSE|SPACE|SY-)/i.test(up) && !(up in env.constants)) {
        const { key } = canonicalFieldKey(up);
        operands.push({ expr: up, fieldKey: key, value: val });
      }
      return { value: val, isArithmetic: false, operands };
    }
  }

  // Recursive-descent arithmetic evaluator with full substituted formula trace
  let pos = 0;
  let sawDecimal = false;
  let sawOp = false;

  const parsePrimary = (): { num: number; disp: string } => {
    const tk = tokens[pos];
    if (!tk) return { num: 0, disp: '0' };
    if (tk.type === 'lparen') {
      pos += 1;
      const inner = parseAddSub();
      if (tokens[pos]?.type === 'rparen') pos += 1;
      return { num: inner.num, disp: `(${inner.disp})` };
    }
    if (tk.type === 'op' && (tk.text === '-' || tk.text === '+')) {
      pos += 1;
      const rhs = parsePrimary();
      return tk.text === '-'
        ? { num: -rhs.num, disp: `-${rhs.disp}` }
        : rhs;
    }
    pos += 1;
    if (tk.type === 'num') {
      if (tk.text.includes('.')) sawDecimal = true;
      return { num: Number(tk.text) || 0, disp: tk.text };
    }
    if (tk.type === 'str') {
      const v = tk.text.startsWith('|') ? interpolateStringTemplate(tk.text, env, operands) : tk.text;
      if (v.includes('.')) sawDecimal = true;
      return { num: Number(v) || 0, disp: v || '0' };
    }
    const up = tk.text.replace(/^@/, '').toUpperCase();
    const raw = readEnvToken(up, env);
    const val = typeof raw === 'object' ? '' : String(raw ?? '').trim();
    if (val.includes('.')) sawDecimal = true;
    const num = Number(val) || 0;
    if (!/^(?:ABAP_TRUE|ABAP_FALSE|SPACE|SY-)/i.test(up) && !(up in env.constants)) {
      const { key } = canonicalFieldKey(up);
      if (!operands.some((o) => o.expr === up)) {
        operands.push({ expr: up, fieldKey: key, value: val || '0' });
      }
    }
    return { num, disp: `${val || '0'} (${up})` };
  };

  const parseMulDiv = (): { num: number; disp: string } => {
    let left = parsePrimary();
    while (tokens[pos]?.type === 'op' && ['*', '/', 'DIV', 'MOD'].includes(tokens[pos].text)) {
      const op = tokens[pos].text;
      pos += 1;
      sawOp = true;
      const right = parsePrimary();
      let res = left.num;
      if (op === '*') res = left.num * right.num;
      else if (op === '/') res = right.num !== 0 ? left.num / right.num : 0;
      else if (op === 'DIV') res = right.num !== 0 ? Math.trunc(left.num / right.num) : 0;
      else if (op === 'MOD') res = right.num !== 0 ? left.num % right.num : 0;
      left = { num: res, disp: `${left.disp} ${op} ${right.disp}` };
    }
    return left;
  };

  const parseAddSub = (): { num: number; disp: string } => {
    let left = parseMulDiv();
    while (tokens[pos]?.type === 'op' && (tokens[pos].text === '+' || tokens[pos].text === '-')) {
      const op = tokens[pos].text;
      pos += 1;
      sawOp = true;
      const right = parseMulDiv();
      const res = op === '+' ? left.num + right.num : left.num - right.num;
      left = { num: res, disp: `${left.disp} ${op} ${right.disp}` };
    }
    return left;
  };

  const evalRes = parseAddSub();
  const formatted = formatNumClean(evalRes.num, sawDecimal);
  return {
    value: formatted,
    formulaDisplay: sawOp ? `${evalRes.disp} = ${formatted}` : undefined,
    isArithmetic: sawOp,
    operands,
  };
}

function compileSelectStatement(
  stmtText: string,
  env: ReplayEnv,
  docScope?: { baseTable: string; keyField: string; paddedDoc: string; forceDocOnly?: boolean },
): {
  sql: string;
  tables: string[];
  baseTable: string;
  baseAlias?: string;
  targetVar?: string;
  targetIsTable: boolean;
  appending: boolean;
  sumField?: string;
  emptyDriver?: boolean;
  maxRows: number;
} | null {
  const mFrom = /\bFROM\s+([A-Za-z0-9_\/]+)(?:\s+AS\s+([A-Za-z0-9_]+))?/i.exec(stmtText);
  if (!mFrom) return null;
  const baseTable = mFrom[1].toUpperCase();
  if (!SAFE_TABLE_NAME_RE.test(baseTable)) return null;
  const baseAlias = mFrom[2]?.toUpperCase();
  const tables: string[] = [baseTable];

  // Collect JOINs
  const joinClauses: string[] = [];
  const joinRe =
    /\b((?:INNER|LEFT(?:\s+OUTER)?)\s+JOIN)\s+([A-Za-z0-9_\/]+)(?:\s+AS\s+([A-Za-z0-9_]+))?\s+ON\s+(.+?)(?=\s+\b(?:INNER\s+JOIN|LEFT(?:\s+OUTER)?\s+JOIN|INTO|APPENDING|FOR\s+ALL\s+ENTRIES|WHERE|GROUP\s+BY|ORDER\s+BY|UP\s+TO)\b|$)/gi;
  let jm: RegExpExecArray | null;
  while ((jm = joinRe.exec(stmtText)) !== null) {
    const jTab = jm[2].toUpperCase();
    if (!SAFE_TABLE_NAME_RE.test(jTab)) continue;
    tables.push(jTab);
    const jAlias = jm[3]?.toUpperCase();
    const onClause = jm[4]
      .replace(/@([A-Za-z0-9_<>\-]+)/g, (_, v: string) => {
        const val = String(readEnvToken(v, env) ?? '').trim().replace(/'/g, "''");
        return `'${val}'`;
      })
      .trim();
    joinClauses.push(`${jm[1].toUpperCase()} ${jTab}${jAlias ? ` AS ${jAlias}` : ''} ON ${onClause}`);
  }

  // Detect SELECT SUM( col )
  const mSum = /^SELECT\s+(?:SINGLE\s+)?SUM\(\s*(?:[A-Za-z0-9_]+~)?([A-Za-z0-9_\/]+)\s*\)/i.exec(stmtText);
  const sumField = mSum?.[1]?.toUpperCase();

  // Target variable
  const isSingle = /^SELECT\s+SINGLE\b/i.test(stmtText);
  const appending = /\bAPPENDING\b/i.test(stmtText);
  let targetVar: string | undefined;
  let targetIsTable = false;

  const mIntoTab =
    /\b(?:INTO|APPENDING)\s+(?:CORRESPONDING\s+FIELDS\s+OF\s+)?TABLE\s+(?:@DATA\(([A-Za-z0-9_]+)\)|DATA\(([A-Za-z0-9_]+)\)|@?([A-Za-z0-9_]+))/i.exec(
      stmtText,
    );
  if (mIntoTab) {
    targetVar = (mIntoTab[1] || mIntoTab[2] || mIntoTab[3]).toUpperCase();
    targetIsTable = true;
  } else {
    const mIntoScalar =
      /\bINTO\s+(?:CORRESPONDING\s+FIELDS\s+OF\s+)?(?:\(\s*)?(?:@DATA\(([A-Za-z0-9_]+)\)|DATA\(([A-Za-z0-9_]+)\)|@?([A-Za-z0-9_<>\-]+))/i.exec(
        stmtText,
      );
    if (mIntoScalar) {
      targetVar = (mIntoScalar[1] || mIntoScalar[2] || mIntoScalar[3]).toUpperCase();
      targetIsTable = false;
    }
  }

  // FOR ALL ENTRIES IN
  const mFae = /\bFOR\s+ALL\s+ENTRIES\s+IN\s+@?([A-Za-z0-9_]+)/i.exec(stmtText);
  const faeDriver = mFae?.[1]?.toUpperCase();
  const faeRows = faeDriver ? env.tables[faeDriver] ?? [] : null;
  if (faeDriver && (!faeRows || faeRows.length === 0)) {
    return {
      sql: '',
      tables,
      baseTable,
      baseAlias,
      targetVar,
      targetIsTable,
      appending,
      sumField,
      emptyDriver: true,
      maxRows: 1,
    };
  }

  // Build WHERE clause
  const whereParts: string[] = [];
  const mWhere = /\bWHERE\s+(.+?)(?=\s+\b(?:GROUP\s+BY|ORDER\s+BY|INTO|APPENDING|UP\s+TO)\b|$)/i.exec(stmtText);
  if (mWhere && !docScope?.forceDocOnly) {
    const rawClauses = splitTopLevelLogical(mWhere[1].trim(), 'AND');
    for (const rawCl of rawClauses) {
      // Handle FAE column = @lt_drv-col
      if (faeDriver && faeRows) {
        const mFaePred = new RegExp(
          `^([A-Za-z0-9_~]+)\\s*=\\s*@?${faeDriver}-([A-Za-z0-9_]+)$`,
          'i',
        ).exec(rawCl.trim());
        if (mFaePred) {
          const colExpr = mFaePred[1];
          const drvCol = mFaePred[2].toUpperCase();
          const vals = [
            ...new Set(
              faeRows
                .map((r) => String(r[drvCol] ?? '').trim())
                .filter(Boolean)
                .slice(0, 25),
            ),
          ];
          if (vals.length > 0) {
            whereParts.push(`${colExpr} IN (${vals.map((v) => `'${v.replace(/'/g, "''")}'`).join(', ')})`);
          }
          continue;
        }
      }

      // Handle IN @s_range
      const mIn = /^([A-Za-z0-9_~]+)\s+IN\s+@?([A-Za-z0-9_]+)$/i.exec(rawCl.trim());
      if (mIn) {
        const col = mIn[1];
        const rName = mIn[2].toUpperCase();
        const rVals = env.ranges[rName] ?? [];
        if (rVals.length > 0) {
          const bareCol = (col.includes('~') ? col.split('~')[1] : col).toUpperCase();
          const padded = rVals.map((v) => `'${padForKey(bareCol, v).replace(/'/g, "''")}'`);
          whereParts.push(`${col} IN (${padded.join(', ')})`);
        }
        continue;
      }

      // Handle col OP @var or 'literal' (require spaces around bare < / > so @<fs>-col is preserved)
      const mBin = /^([A-Za-z0-9_~]+)(?:\s+(<>|>=|<=|>|<|=|EQ|NE)\s+|\s*(<>|>=|<=|=)\s*)(.+)$/i.exec(rawCl.trim());
      if (mBin) {
        const col = mBin[1];
        const rawOp = (mBin[2] || mBin[3]).toUpperCase();
        const op = rawOp === 'EQ' ? '=' : rawOp === 'NE' ? '<>' : rawOp;
        const rhsRaw = mBin[4].trim();
        const ev = evaluateAbapExpression(rhsRaw, env);
        const bareCol = (col.includes('~') ? col.split('~')[1] : col).toUpperCase();
        const isLiteral = rhsRaw.startsWith("'") || /^ABAP_(?:TRUE|FALSE)|SPACE$/i.test(rhsRaw);
        const valStr = isLiteral ? ev.value : padForKey(bareCol, ev.value);
        // Skip empty optional param filter when user left it blank
        if (!isLiteral && !valStr && /^[SP]_/i.test(rhsRaw.replace(/^@/, ''))) {
          continue;
        }
        whereParts.push(`${col} ${op} '${valStr.replace(/'/g, "''")}'`);
      }
    }
  }

  // If this SELECT hits the target document's base table (or forceDocOnly fallback), enforce doc key scoping
  if (docScope && baseTable === docScope.baseTable) {
    const keyColExpr = baseAlias ? `${baseAlias}~${docScope.keyField}` : docScope.keyField;
    const hasKeyFilter = whereParts.some((w) => w.toUpperCase().includes(docScope.keyField));
    if (docScope.forceDocOnly) {
      whereParts.length = 0;
      whereParts.push(`${keyColExpr} = '${docScope.paddedDoc.replace(/'/g, "''")}'`);
    } else if (!hasKeyFilter) {
      whereParts.unshift(`${keyColExpr} = '${docScope.paddedDoc.replace(/'/g, "''")}'`);
    }
  }

  const fromSql = `${baseTable}${baseAlias ? ` AS ${baseAlias}` : ''}${joinClauses.length ? ' ' + joinClauses.join(' ') : ''}`;
  const selectList = sumField ? (baseAlias ? `${baseAlias}~${sumField}` : sumField) : '*';
  const whereSql = whereParts.length > 0 ? ` WHERE ${whereParts.join(' AND ')}` : '';
  const maxRows = isSingle && !sumField ? 5 : 35;

  return {
    sql: `SELECT ${selectList} FROM ${fromSql}${whereSql}`,
    tables,
    baseTable,
    baseAlias,
    targetVar,
    targetIsTable,
    appending,
    sumField,
    maxRows,
  };
}

function filterInternalTableByWhere(
  rows: Array<Record<string, unknown>>,
  whereClause: string | undefined,
  env: ReplayEnv,
): Array<{ row: Record<string, unknown>; origIdx: number }> {
  const indexed = rows.map((row, origIdx) => ({ row, origIdx }));
  if (!whereClause || !whereClause.trim()) return indexed;

  const clauses = splitTopLevelLogical(whereClause.trim(), 'AND');
  return indexed.filter(({ row }) => {
    for (const cl of clauses) {
      const m = /^([A-Za-z0-9_]+)(?:\s+(<>|>=|<=|>|<|=|EQ|NE)\s+|\s*(<>|>=|<=|=)\s*)(.+)$/i.exec(cl.trim());
      if (!m) continue;
      const col = m[1].toUpperCase();
      const op = (m[2] || m[3]).toUpperCase();
      const actual = String(row[col] ?? '').trim();
      const expected = evaluateAbapExpression(m[4].trim(), env).value;
      const nA = Number(actual);
      const nE = Number(expected);
      const bothNum = actual !== '' && expected !== '' && Number.isFinite(nA) && Number.isFinite(nE);
      if (op === '=' || op === 'EQ') {
        if (bothNum ? nA !== nE : actual.toUpperCase() !== expected.toUpperCase()) return false;
      } else if (op === '<>' || op === 'NE') {
        if (bothNum ? nA === nE : actual.toUpperCase() === expected.toUpperCase()) return false;
      } else if (op === '>' && !(bothNum ? nA > nE : actual > expected)) return false;
      else if (op === '<' && !(bothNum ? nA < nE : actual < expected)) return false;
      else if (op === '>=' && !(bothNum ? nA >= nE : actual >= expected)) return false;
      else if (op === '<=' && !(bothNum ? nA <= nE : actual <= expected)) return false;
    }
    return true;
  });
}

function extractRowBriefContext(row: Record<string, unknown>): Record<string, string> | undefined {
  const interesting = ['EBELP', 'POSNR', 'BELNR', 'BUZEI', 'VGABE', 'MATNR', 'WERKS', 'BWART', 'SHKZG'];
  const ctx: Record<string, string> = {};
  for (const k of interesting) {
    const v = String(row[k] ?? '').trim();
    if (v) ctx[k] = v;
    if (Object.keys(ctx).length >= 3) break;
  }
  return Object.keys(ctx).length > 0 ? ctx : undefined;
}

/**
 * Live read-only Single-Field Value Replay Engine:
 * Loads real SAP data for a target document, executes the ABAP program's read/compute/branch/clear
 * statements in memory (strictly read-only, zero DB writes), and builds a step-by-step
 * value mutation timeline answering "Why did field X end up with value Y?"
 */
export async function traceAbapFieldValue(
  sourceText: string,
  options: {
    docValue: string;
    targetField: string;
    inputs?: Record<string, string>;
    querySql: TraceSqlExecutor;
    objectName?: string;
    serverName?: string;
    isDemo?: boolean;
    baseTable?: string;
    keyField?: string;
  },
): Promise<AbapFieldValueTraceResult> {
  const startedAt = Date.now();
  const objectName = options.objectName?.trim() || 'PROGRAM';
  const rawDoc = String(options.docValue ?? '').trim().toUpperCase();
  const targetField = String(options.targetField ?? '').trim().toUpperCase();
  if (!rawDoc) throw new Error('请输入要溯源的单号或主键值');
  if (!targetField) throw new Error('请选择要溯源的字段名');
  if (/[';]/.test(rawDoc)) throw new Error('单号中不能包含单引号或分号');

  const candidates = detectMissingDocTargets(sourceText);
  const chosenCand =
    (options.baseTable
      ? candidates.find((c) => c.baseTable === options.baseTable!.trim().toUpperCase())
      : undefined) ?? candidates[0];

  const baseTable = (options.baseTable?.trim() || chosenCand?.baseTable || '').toUpperCase();
  const keyField = (options.keyField?.trim() || chosenCand?.keyField || '').toUpperCase();
  const paddedDoc = keyField ? padForKey(keyField, rawDoc) : rawDoc;

  const { comments, constants } = extractFieldCommentsAndConstants(sourceText);
  const targetFieldLabel = comments[targetField] || undefined;

  // Initialize runtime environment with CONSTANTS + param defaults + user inputs + docValue
  const env: ReplayEnv = {
    scalars: { ...constants },
    constants: { ...constants },
    ranges: {},
    tables: {},
    structs: {},
    fsBindings: {},
    sySubrc: 0,
  };

  const paramSpecs = extractFlowTraceParams(sourceText);
  for (const p of paramSpecs) {
    if (p.defaultValue !== undefined) {
      if (p.kind === 'SELOPT') env.ranges[p.name] = p.defaultValue ? [p.defaultValue] : [];
      else env.scalars[p.name] = p.defaultValue;
    }
  }
  const explicitInputs = options.inputs ?? {};
  for (const [k, v] of Object.entries(explicitInputs)) {
    const ku = k.trim().toUpperCase();
    const sv = String(v ?? '').trim();
    if (ku.startsWith('S_')) {
      env.ranges[ku] = sv ? sv.split(/[,;\s]+/).filter(Boolean) : [];
    } else {
      env.scalars[ku] = sv;
    }
  }
  if (keyField) {
    env.ranges[`S_${keyField}`] = [paddedDoc];
    if (!explicitInputs[`P_${keyField}`]) env.scalars[`P_${keyField}`] = paddedDoc;
  }

  let queriesExecuted = 0;
  const sqlCache = new Map<string, Array<Record<string, unknown>>>();
  const runCachedSql = async (sql: string, maxRows = 35): Promise<Array<Record<string, unknown>>> => {
    const key = `${maxRows}::${sql}`;
    if (sqlCache.has(key)) return sqlCache.get(key)!;
    if (queriesExecuted >= 25) return [];
    validateReadOnlySelectSql(sql, { maxRows });
    queriesExecuted += 1;
    const res = await options.querySql(sql, maxRows);
    const rows = res.rows ?? [];
    sqlCache.set(key, rows);
    return rows;
  };

  const events: AbapFieldValueEvent[] = [];
  const skippedEvents: AbapFieldValueEvent[] = [];
  const allRelatedOperands = new Map<string, AbapFieldValueOperand>();
  let evSeq = 0;
  let skipSeq = 0;

  const recordOperands = (ops: AbapFieldValueOperand[]) => {
    for (const o of ops) {
      if (o.fieldKey === targetField) continue;
      if (SKIP_CANDIDATE_TOKENS.has(o.fieldKey)) continue;
      if (!allRelatedOperands.has(o.fieldKey)) {
        allRelatedOperands.set(o.fieldKey, o);
      }
    }
  };

  // Step 0: Verify document exists in baseTable (if a baseTable & keyField are known)
  let baseRow: Record<string, unknown> | undefined;
  let dbInitialVal: string | undefined;
  if (baseTable && keyField && SAFE_TABLE_NAME_RE.test(baseTable) && SAFE_TABLE_NAME_RE.test(keyField)) {
    const rows = await runCachedSql(
      `SELECT * FROM ${baseTable} WHERE ${keyField} = '${paddedDoc.replace(/'/g, "''")}'`,
      10,
    );
    if (rows.length === 0) {
      return {
        objectName,
        ...(options.serverName ? { serverName: options.serverName } : {}),
        ...(options.isDemo ? { isDemo: true } : {}),
        baseTable,
        keyField,
        docValue: rawDoc,
        paddedDocValue: paddedDoc,
        targetField,
        ...(targetFieldLabel ? { targetFieldLabel } : {}),
        verdict: 'doc_not_found',
        changedCount: 0,
        headline: `主表 ${baseTable} 中未找到 ${keyField} = '${paddedDoc}'，无法代入实值溯源`,
        explanation: `直接查询 ${baseTable} 返回 0 行。请核对单号、核对字段名或当前连接的 SAP 系统。`,
        events: [],
        skippedEvents: [],
        relatedOperands: [],
        queriesExecuted,
        durationMs: Date.now() - startedAt,
        tracedAt: new Date().toISOString(),
      };
    }
    baseRow = rows[0];
    if (targetField in baseRow) {
      dbInitialVal = String(baseRow[targetField] ?? '').trim();
    }
  }

  const stmts = splitAbapStatements(sourceText);
  const { entryBlocks, blockByName } = buildExecBlocks(stmts);
  let lastPopulatedTableRows: Array<Record<string, unknown>> = [];
  let totalSteps = 0;
  let lastTrackedValue: string | undefined = dbInitialVal;

  const currentConditionTrail = (stack: ControlFrame[]): string[] =>
    stack.filter((f) => f.conditionLabel).map((f) => f.conditionLabel!);

  const findFailedConditionLabel = (stack: ControlFrame[]): string | undefined => {
    for (let k = stack.length - 1; k >= 0; k -= 1) {
      if (!stack[k].branchActive && stack[k].failedConditionLabel) {
        return stack[k].failedConditionLabel;
      }
    }
    return undefined;
  };

  const executeBlock = async (block: ExecBlock, depth: number): Promise<void> => {
    if (depth > 6 || totalSteps > 650) return;
    const stack: ControlFrame[] = [];

    const isActive = () => stack.every((f) => f.parentActive && f.branchActive);
    const parentActiveNow = () => stack.every((f) => f.parentActive && f.branchActive);
    const activeRowContext = (): Record<string, string> | undefined => {
      for (let k = stack.length - 1; k >= 0; k -= 1) {
        const lm = stack[k].loopMeta;
        if (lm && lm.rows[lm.currentIter]) {
          return extractRowBriefContext(lm.rows[lm.currentIter].row);
        }
      }
      return undefined;
    };

    for (let idx = 0; idx < block.stmts.length; idx += 1) {
      if (totalSteps > 650) break;
      totalSteps += 1;
      const st = block.stmts[idx];
      const t = st.text;

      // ── Control flow headers ───────────────────────────────────────────────
      if (/^IF\s+/i.test(t)) {
        const pAct = parentActiveNow();
        const condExpr = t.replace(/^IF\s+/i, '').trim();
        if (!pAct) {
          stack.push({ kind: 'IF', parentActive: false, branchActive: false, branchTaken: false });
        } else {
          const ev = evaluateCondition(condExpr, env);
          stack.push({
            kind: 'IF',
            parentActive: true,
            branchActive: ev.result,
            branchTaken: ev.result,
            conditionLabel: ev.result ? `IF ${condExpr} (${ev.explanation})` : undefined,
            failedConditionLabel: !ev.result ? `IF ${condExpr} 未命中 (${ev.explanation})` : undefined,
          });
        }
        continue;
      }

      if (/^ELSEIF\s+/i.test(t)) {
        const top = stack[stack.length - 1];
        if (top && top.kind === 'IF') {
          const condExpr = t.replace(/^ELSEIF\s+/i, '').trim();
          if (!top.parentActive || top.branchTaken) {
            top.branchActive = false;
            top.conditionLabel = undefined;
            top.failedConditionLabel = top.branchTaken ? `ELSEIF ${condExpr} (前序分支已命中)` : undefined;
          } else {
            const ev = evaluateCondition(condExpr, env);
            top.branchActive = ev.result;
            top.branchTaken = ev.result;
            top.conditionLabel = ev.result ? `ELSEIF ${condExpr} (${ev.explanation})` : undefined;
            top.failedConditionLabel = !ev.result ? `ELSEIF ${condExpr} 未命中 (${ev.explanation})` : undefined;
          }
        }
        continue;
      }

      if (/^ELSE\b/i.test(t)) {
        const top = stack[stack.length - 1];
        if (top && top.kind === 'IF') {
          if (!top.parentActive || top.branchTaken) {
            top.branchActive = false;
            top.conditionLabel = undefined;
            top.failedConditionLabel = 'ELSE 分支未进入（前序 IF 已命中）';
          } else {
            top.branchActive = true;
            top.branchTaken = true;
            top.conditionLabel = `ELSE (${top.failedConditionLabel || '前序条件未命中'})`;
            top.failedConditionLabel = undefined;
          }
        }
        continue;
      }

      if (/^ENDIF\b/i.test(t)) {
        if (stack[stack.length - 1]?.kind === 'IF') stack.pop();
        continue;
      }

      if (/^CASE\s+/i.test(t)) {
        const pAct = parentActiveNow();
        const caseExpr = t.replace(/^CASE\s+/i, '').trim();
        const val = pAct ? evaluateAbapExpression(caseExpr, env).value : '';
        stack.push({
          kind: 'CASE',
          parentActive: pAct,
          branchActive: false,
          branchTaken: false,
          caseExpr: caseExpr.toUpperCase(),
          caseValue: val,
        });
        continue;
      }

      if (/^WHEN\s+/i.test(t)) {
        const top = stack[stack.length - 1];
        if (top && top.kind === 'CASE') {
          const whenArg = t.replace(/^WHEN\s+/i, '').trim();
          if (!top.parentActive || top.branchTaken) {
            top.branchActive = false;
            top.conditionLabel = undefined;
            top.failedConditionLabel = `WHEN ${whenArg} (前序 WHEN 已命中)`;
          } else if (/^OTHERS$/i.test(whenArg)) {
            top.branchActive = true;
            top.branchTaken = true;
            top.conditionLabel = `CASE ${top.caseExpr} = ${formatDisplayValue(top.caseValue)} → WHEN OTHERS`;
            top.failedConditionLabel = undefined;
          } else {
            const opts = whenArg.split(/\s+OR\s+/i).map((x) => evaluateAbapExpression(x, env).value.toUpperCase());
            const hit = opts.includes((top.caseValue ?? '').toUpperCase());
            top.branchActive = hit;
            top.branchTaken = hit;
            top.conditionLabel = hit
              ? `CASE ${top.caseExpr} = ${formatDisplayValue(top.caseValue)} 命中 WHEN ${whenArg}`
              : undefined;
            top.failedConditionLabel = !hit
              ? `WHEN ${whenArg} 未命中 (${top.caseExpr} 实值 ${formatDisplayValue(top.caseValue)})`
              : undefined;
          }
        }
        continue;
      }

      if (/^ENDCASE\b/i.test(t)) {
        if (stack[stack.length - 1]?.kind === 'CASE') stack.pop();
        continue;
      }

      // ── LOOP AT / ENDLOOP (multi-iteration for real aggregation!) ─────────
      const mLoop =
        /^LOOP\s+AT\s+([A-Za-z0-9_]+)(?:\s+(INTO|ASSIGNING)\s+(?:DATA\(([A-Za-z0-9_]+)\)|FIELD-SYMBOL\((<[A-Za-z0-9_]+>)\)|([A-Za-z0-9_<>]+)))?(?:\s+WHERE\s+(.+))?$/i.exec(
          t,
        );
      if (mLoop) {
        const tabName = mLoop[1].toUpperCase();
        const pAct = parentActiveNow();
        if (!pAct || tabName === 'SCREEN') {
          stack.push({ kind: 'LOOP', parentActive: false, branchActive: false, branchTaken: false });
          continue;
        }
        const rawRows =
          env.tables[tabName] ??
          (lastPopulatedTableRows.length > 0 && /^(?:GT_|LT_|IT_)/i.test(tabName) ? lastPopulatedTableRows : []);
        const whereClause = mLoop[6];
        let matchedRows = filterInternalTableByWhere(rawRows, whereClause, env);

        // Cap iterations safely (up to 20 rows for aggregation loops, 6 rows for general outer loops)
        matchedRows = matchedRows.slice(0, 20);
        const mode = (mLoop[2] || 'INTO').toUpperCase();
        const waName = (mLoop[3] || mLoop[4] || mLoop[5] || '').toUpperCase();
        const isAssigning = mode === 'ASSIGNING';

        if (matchedRows.length === 0) {
          stack.push({
            kind: 'LOOP',
            parentActive: true,
            branchActive: false,
            branchTaken: false,
            failedConditionLabel: `LOOP AT ${tabName}${whereClause ? ` WHERE ${whereClause}` : ''} 命中 0 行`,
          });
          continue;
        }

        const first = matchedRows[0];
        if (waName) {
          env.structs[waName] = { ...first.row };
          if (isAssigning) {
            env.fsBindings[waName] = { tableName: tabName, rowIndex: first.origIdx };
          } else {
            delete env.fsBindings[waName];
          }
          // Record loop_bind if the watched field sits on this row and hasn't been initialized yet
          if (targetField in first.row) {
            const rowVal = String(first.row[targetField] ?? '').trim();
            if (events.length === 0 || lastTrackedValue !== rowVal) {
              events.push({
                id: `fve-${++evSeq}`,
                seq: evSeq,
                kind: 'loop_bind',
                title: `遍历内表 ${tabName}`,
                targetExpr: `${waName}-${targetField}`,
                line: st.startLine,
                endLine: st.endLine,
                unitName: block.name,
                beforeValue: lastTrackedValue,
                afterValue: rowVal,
                changed: lastTrackedValue !== rowVal,
                summary: `LOOP AT ${tabName} 取第 1/${matchedRows.length} 行装入 ${waName}，${targetField} = ${formatDisplayValue(rowVal)}`,
                codeSnippet: t,
                rowContext: extractRowBriefContext(first.row),
              });
              lastTrackedValue = rowVal;
            }
          }
        }

        stack.push({
          kind: 'LOOP',
          parentActive: true,
          branchActive: true,
          branchTaken: true,
          loopMeta: {
            loopHeaderIdx: idx,
            tableName: tabName,
            rows: matchedRows,
            currentIter: 0,
            waName,
            isAssigning,
          },
        });
        continue;
      }

      if (/^ENDLOOP\b/i.test(t)) {
        const top = stack[stack.length - 1];
        if (top && top.kind === 'LOOP') {
          const lm = top.loopMeta;
          if (lm && lm.currentIter + 1 < lm.rows.length) {
            lm.currentIter += 1;
            const nextItem = lm.rows[lm.currentIter];
            if (lm.waName) {
              env.structs[lm.waName] = { ...nextItem.row };
              if (lm.isAssigning) {
                env.fsBindings[lm.waName] = { tableName: lm.tableName, rowIndex: nextItem.origIdx };
              }
            }
            // Jump back to first statement inside LOOP body
            idx = lm.loopHeaderIdx;
            continue;
          }
          stack.pop();
        }
        continue;
      }

      // ── Record skipped mutations on watched field when branch is FALSE ────
      if (!isActive()) {
        const failReason = findFailedConditionLabel(stack);
        if (failReason) {
          const mSkipAssign =
            /^(?:COMPUTE\s+)?([A-Za-z_<][A-Za-z0-9_<>-]*(?:-[A-Za-z0-9_\/]+)?)\s*(?:\+=|-=|\*=|\/=|=)\s*(.+)$/i.exec(t);
          const mSkipClear = /^CLEAR\s+([A-Za-z_<][A-Za-z0-9_<>-]+)\b/i.exec(t);
          const mSkipAdd = /^(?:ADD|SUBTRACT)\s+.+?\s+(?:TO|FROM)\s+([A-Za-z_<][A-Za-z0-9_<>-]+)$/i.exec(t);
          const skipLhs = (mSkipAssign?.[1] || mSkipClear?.[1] || mSkipAdd?.[1] || '').toUpperCase();
          if (skipLhs && matchesWatchTarget(skipLhs, targetField) && skippedEvents.length < 15) {
            if (!skippedEvents.some((se) => se.line === st.startLine)) {
              skippedEvents.push({
                id: `fvs-${++skipSeq}`,
                seq: skipSeq,
                kind: 'branch_skip',
                title: '分支未命中 · 跳过改写',
                targetExpr: skipLhs,
                line: st.startLine,
                endLine: st.endLine,
                unitName: block.name,
                changed: false,
                skipped: true,
                conditionTrail: [failReason],
                summary: `${failReason}，未执行「${t.slice(0, 80)}」`,
                codeSnippet: t,
              });
            }
          }
        }
        continue;
      }

      // ── Active statements ──────────────────────────────────────────────────

      // CHECK
      if (/^CHECK\s+/i.test(t)) {
        const condExpr = t.replace(/^CHECK\s+/i, '').trim();
        const ev = evaluateCondition(condExpr, env);
        if (!ev.result) {
          // If inside a LOOP, skip to ENDLOOP; else return from FORM
          const insideLoop = stack.some((f) => f.kind === 'LOOP');
          if (insideLoop) {
            let nest = 0;
            while (idx + 1 < block.stmts.length) {
              const nxt = block.stmts[idx + 1].text;
              if (/^LOOP\b/i.test(nxt)) nest += 1;
              else if (/^ENDLOOP\b/i.test(nxt)) {
                if (nest === 0) break;
                nest -= 1;
              }
              idx += 1;
            }
            continue;
          }
          return;
        }
        continue;
      }

      if (/^RETURN\b/i.test(t)) return;

      // SELECT (strictly read-only!)
      if (/^SELECT\b/i.test(t) && !/^SELECT-OPTIONS\b/i.test(t)) {
        const compiled = compileSelectStatement(
          t,
          env,
          baseTable && keyField ? { baseTable, keyField, paddedDoc } : undefined,
        );
        if (compiled) {
          if (compiled.emptyDriver) {
            env.sySubrc = 4;
            if (compiled.targetVar && compiled.targetIsTable && !compiled.appending) {
              env.tables[compiled.targetVar] = [];
            }
            continue;
          }
          let rows = await runCachedSql(compiled.sql, compiled.maxRows);
          let relaxedDefault = false;

          // If main SELECT on baseTable returned 0 rows only because of default filters while baseRow exists,
          // re-query directly by doc key so user can still inspect the field's live calculation!
          if (rows.length === 0 && baseRow && compiled.baseTable === baseTable && keyField) {
            const relaxed = compileSelectStatement(t, env, {
              baseTable,
              keyField,
              paddedDoc,
              forceDocOnly: true,
            });
            if (relaxed && relaxed.sql !== compiled.sql) {
              rows = await runCachedSql(relaxed.sql, relaxed.maxRows);
              if (rows.length > 0) relaxedDefault = true;
            }
          }

          env.sySubrc = rows.length > 0 ? 0 : 4;

          if (compiled.sumField && compiled.targetVar) {
            const total = rows.reduce((acc, r) => acc + (Number(r[compiled.sumField!]) || 0), 0);
            const hasDec = rows.some((r) => String(r[compiled.sumField!] ?? '').includes('.'));
            const sumStr = formatNumClean(total, hasDec);
            const { before, after } = writeEnvTarget(compiled.targetVar, sumStr, env);
            if (matchesWatchTarget(compiled.targetVar, targetField)) {
              events.push({
                id: `fve-${++evSeq}`,
                seq: evSeq,
                kind: 'db_read',
                title: `汇总取数 · ${compiled.tables.join(' + ')}`,
                targetExpr: compiled.targetVar,
                line: st.startLine,
                endLine: st.endLine,
                unitName: block.name,
                tableName: compiled.baseTable,
                beforeValue: before || undefined,
                afterValue: after,
                changed: before !== after,
                formulaDisplay: `SUM(${compiled.baseTable}-${compiled.sumField}) 共 ${rows.length} 行 = ${sumStr}`,
                conditionTrail: currentConditionTrail(stack),
                summary: `从 ${compiled.tables.join(' + ')} 汇总 ${compiled.sumField} (${rows.length} 行) → ${compiled.targetVar} = ${sumStr}`,
                codeSnippet: t,
              });
              lastTrackedValue = after;
            }
            continue;
          }

          if (compiled.targetVar) {
            if (compiled.targetIsTable) {
              env.tables[compiled.targetVar] = compiled.appending
                ? [...(env.tables[compiled.targetVar] ?? []), ...rows]
                : rows;
              if (rows.length > 0 && lastPopulatedTableRows.length === 0) {
                lastPopulatedTableRows = rows;
              }
            } else {
              env.structs[compiled.targetVar] = rows[0] ? { ...rows[0] } : {};
              if (rows[0] && Object.keys(rows[0]).length === 1) {
                const onlyVal = String(Object.values(rows[0])[0] ?? '').trim();
                env.scalars[compiled.targetVar] = onlyVal;
              }
            }
          }

          // Check if fetched rows contain the watched field
          const firstRow = rows[0];
          if (firstRow && targetField in firstRow) {
            const fetchedVal = String(firstRow[targetField] ?? '').trim();
            const exprLabel = compiled.targetVar
              ? compiled.targetIsTable
                ? `${compiled.targetVar}-${targetField}`
                : `${compiled.targetVar}-${targetField}`
              : `${compiled.baseTable}-${targetField}`;
            events.push({
              id: `fve-${++evSeq}`,
              seq: evSeq,
              kind: 'db_read',
              title: `底表取数 · ${compiled.tables.join(' + ')}`,
              targetExpr: exprLabel,
              line: st.startLine,
              endLine: st.endLine,
              unitName: block.name,
              tableName: compiled.baseTable,
              beforeValue: undefined,
              afterValue: fetchedVal,
              changed: true,
              conditionTrail: currentConditionTrail(stack),
              summary: `从 ${compiled.tables.join(' + ')} 命中 ${rows.length} 行，读取实库初始值 ${targetField} = ${formatDisplayValue(fetchedVal)}${relaxedDefault ? '（按单号直查）' : ''}`,
              codeSnippet: t,
              rowContext: extractRowBriefContext(firstRow),
            });
            lastTrackedValue = fetchedVal;
          } else if (compiled.targetVar && matchesWatchTarget(compiled.targetVar, targetField) && firstRow) {
            const firstVal = String(Object.values(firstRow)[0] ?? '').trim();
            events.push({
              id: `fve-${++evSeq}`,
              seq: evSeq,
              kind: 'db_read',
              title: `底表取数 · ${compiled.tables.join(' + ')}`,
              targetExpr: compiled.targetVar,
              line: st.startLine,
              endLine: st.endLine,
              unitName: block.name,
              tableName: compiled.baseTable,
              afterValue: firstVal,
              changed: true,
              conditionTrail: currentConditionTrail(stack),
              summary: `从 ${compiled.tables.join(' + ')} 读取 ${compiled.targetVar} = ${formatDisplayValue(firstVal)}`,
              codeSnippet: t,
            });
            lastTrackedValue = firstVal;
          }
        }
        continue;
      }

      // READ TABLE
      const mRead =
        /^READ\s+TABLE\s+([A-Za-z0-9_]+)\s+(?:(INTO|ASSIGNING)\s+(?:DATA\(([A-Za-z0-9_]+)\)|FIELD-SYMBOL\((<[A-Za-z0-9_]+>)\)|([A-Za-z0-9_<>]+)))?(.*)$/i.exec(
          t,
        );
      if (mRead) {
        const tName = mRead[1].toUpperCase();
        const mode = (mRead[2] || 'INTO').toUpperCase();
        const waName = (mRead[3] || mRead[4] || mRead[5] || '').toUpperCase();
        const rest = mRead[6] || '';
        const rows = env.tables[tName] ?? [];
        let hitIdx = -1;
        const mIdx = /\bINDEX\s+(\d+)/i.exec(rest);
        const mKey = /\bWITH\s+(?:TABLE\s+)?KEY\s+(.+?)(?=\s+\b(?:BINARY\s+SEARCH|TRANSPORTING|COMPARING)\b|$)/i.exec(rest);
        if (mIdx) {
          const i1 = Number(mIdx[1]) - 1;
          if (i1 >= 0 && i1 < rows.length) hitIdx = i1;
        } else if (mKey) {
          const kvPairs = [...mKey[1].matchAll(/([A-Za-z0-9_]+)\s*=\s*([^\s]+)/g)];
          hitIdx = rows.findIndex((r) =>
            kvPairs.every(([, col, vTok]) => {
              const exp = evaluateAbapExpression(vTok, env).value;
              const act = String(r[col.toUpperCase()] ?? '').trim();
              return act.toUpperCase() === exp.toUpperCase();
            }),
          );
        }
        if (hitIdx >= 0) {
          env.sySubrc = 0;
          const hitRow = rows[hitIdx];
          if (waName) {
            env.structs[waName] = { ...hitRow };
            if (mode === 'ASSIGNING') env.fsBindings[waName] = { tableName: tName, rowIndex: hitIdx };
            else delete env.fsBindings[waName];
          }
          if (targetField in hitRow) {
            const val = String(hitRow[targetField] ?? '').trim();
            events.push({
              id: `fve-${++evSeq}`,
              seq: evSeq,
              kind: 'table_lookup',
              title: `内表查找 · ${tName}`,
              targetExpr: waName ? `${waName}-${targetField}` : `${tName}-${targetField}`,
              line: st.startLine,
              endLine: st.endLine,
              unitName: block.name,
              beforeValue: lastTrackedValue,
              afterValue: val,
              changed: lastTrackedValue !== val,
              conditionTrail: currentConditionTrail(stack),
              summary: `READ TABLE ${tName} 命中，读取 ${targetField} = ${formatDisplayValue(val)}`,
              codeSnippet: t,
            });
            lastTrackedValue = val;
          }
        } else {
          env.sySubrc = 4;
          if (waName) env.structs[waName] = {};
        }
        continue;
      }

      // PERFORM subroutine call (with USING + CHANGING write-back!)
      const mPerf = /^PERFORM\s+([A-Za-z0-9_\/]+)(.*)$/i.exec(t);
      if (mPerf) {
        const subName = mPerf[1].toUpperCase();
        const subBlock = blockByName.get(subName);
        if (subBlock) {
          const rest = mPerf[2] || '';
          const mArgs = /\b(?:USING|CHANGING)\s+(.+)$/i.exec(rest);
          const actuals = mArgs
            ? mArgs[1]
                .replace(/\b(?:USING|CHANGING)\b/gi, ' ')
                .trim()
                .split(/\s+/)
                .filter(Boolean)
            : [];
          const saved: Record<string, string | undefined> = {};
          const changingBindings: Array<{ formal: string; actual: string }> = [];
          subBlock.formalParams.forEach((fp, i) => {
            if (actuals[i]) {
              saved[fp] = env.scalars[fp];
              env.scalars[fp] = evaluateAbapExpression(actuals[i], env).value;
              if (subBlock.changingParams.has(fp)) {
                changingBindings.push({ formal: fp, actual: actuals[i] });
              }
            }
          });
          await executeBlock(subBlock, depth + 1);
          for (const cb of changingBindings) {
            const newVal = env.scalars[cb.formal] ?? '';
            const { before, after } = writeEnvTarget(cb.actual, newVal, env);
            if (matchesWatchTarget(cb.actual, targetField) && before !== after) {
              events.push({
                id: `fve-${++evSeq}`,
                seq: evSeq,
                kind: 'assign',
                title: `子例程回写 · ${subName}`,
                targetExpr: cb.actual.toUpperCase(),
                line: st.startLine,
                endLine: st.endLine,
                unitName: block.name,
                beforeValue: before || undefined,
                afterValue: after,
                changed: true,
                conditionTrail: currentConditionTrail(stack),
                summary: `PERFORM ${subName} 通过 CHANGING 回写 ${cb.actual.toUpperCase()}: ${formatDisplayValue(before)} → ${formatDisplayValue(after)}`,
                codeSnippet: t,
              });
              lastTrackedValue = after;
            }
          }
          for (const [fp, prev] of Object.entries(saved)) {
            if (prev === undefined) delete env.scalars[fp];
            else env.scalars[fp] = prev;
          }
        }
        continue;
      }

      // CLEAR
      const mClear = /^CLEAR\s*:?\s*(.+)$/i.exec(t);
      if (mClear) {
        const items = mClear[1].split(',').map((s) => s.trim().split(/\s+/)[0]).filter(Boolean);
        for (const item of items) {
          const up = item.toUpperCase();
          if (up in env.structs && !up.includes('-')) {
            const hadWatched = targetField in env.structs[up];
            const prevVal = hadWatched ? String(env.structs[up][targetField] ?? '').trim() : '';
            env.structs[up] = {};
            if (hadWatched && prevVal) {
              events.push({
                id: `fve-${++evSeq}`,
                seq: evSeq,
                kind: 'clear',
                title: '结构体清空 · CLEAR',
                targetExpr: `${up}-${targetField}`,
                line: st.startLine,
                endLine: st.endLine,
                unitName: block.name,
                beforeValue: prevVal,
                afterValue: '',
                changed: true,
                conditionTrail: currentConditionTrail(stack),
                summary: `CLEAR ${up} 清空整个工作区，导致 ${targetField} 从 ${formatDisplayValue(prevVal)} 变为空`,
                codeSnippet: t,
                rowContext: activeRowContext(),
              });
              lastTrackedValue = '';
            }
            continue;
          }
          const { before, after } = writeEnvTarget(up, '', env);
          if (matchesWatchTarget(up, targetField)) {
            events.push({
              id: `fve-${++evSeq}`,
              seq: evSeq,
              kind: 'clear',
              title: '字段清空 · CLEAR',
              targetExpr: up,
              line: st.startLine,
              endLine: st.endLine,
              unitName: block.name,
              beforeValue: before || undefined,
              afterValue: after,
              changed: before !== after,
              conditionTrail: currentConditionTrail(stack),
              summary: before
                ? `被 CLEAR 语句清空：${formatDisplayValue(before)} → '' (空)`
                : `执行 CLEAR ${up} 初始化为空`,
              codeSnippet: t,
              rowContext: activeRowContext(),
            });
            lastTrackedValue = after;
          }
        }
        continue;
      }

      // MOVE-CORRESPONDING src TO dst
      const mMoveCorr = /^MOVE-CORRESPONDING\s+([A-Za-z0-9_<>]+)\s+TO\s+([A-Za-z0-9_<>]+)/i.exec(t);
      if (mMoveCorr) {
        const srcName = mMoveCorr[1].toUpperCase();
        const dstName = mMoveCorr[2].toUpperCase();
        const srcSt = env.structs[srcName];
        if (srcSt) {
          const prevVal = String(env.structs[dstName]?.[targetField] ?? '').trim();
          env.structs[dstName] = { ...(env.structs[dstName] ?? {}), ...srcSt };
          if (targetField in srcSt) {
            const newVal = String(srcSt[targetField] ?? '').trim();
            events.push({
              id: `fve-${++evSeq}`,
              seq: evSeq,
              kind: 'assign',
              title: '同名字段拷贝',
              targetExpr: `${dstName}-${targetField}`,
              line: st.startLine,
              endLine: st.endLine,
              unitName: block.name,
              beforeValue: prevVal || undefined,
              afterValue: newVal,
              changed: prevVal !== newVal,
              conditionTrail: currentConditionTrail(stack),
              summary: `MOVE-CORRESPONDING ${srcName} → ${dstName}，同步 ${targetField} = ${formatDisplayValue(newVal)}`,
              codeSnippet: t,
              rowContext: activeRowContext(),
            });
            lastTrackedValue = newVal;
          }
        }
        continue;
      }

      // ADD / SUBTRACT / MULTIPLY / DIVIDE
      const mAddSub = /^(ADD|SUBTRACT)\s+(.+?)\s+(TO|FROM)\s+([A-Za-z_<][A-Za-z0-9_<>-]+)$/i.exec(t);
      if (mAddSub) {
        const kw = mAddSub[1].toUpperCase();
        const deltaEv = evaluateAbapExpression(mAddSub[2], env);
        const lhs = mAddSub[4].toUpperCase();
        const curEv = evaluateAbapExpression(lhs, env);
        const hasDec = curEv.value.includes('.') || deltaEv.value.includes('.');
        const resNum =
          kw === 'ADD'
            ? (Number(curEv.value) || 0) + (Number(deltaEv.value) || 0)
            : (Number(curEv.value) || 0) - (Number(deltaEv.value) || 0);
        const resStr = formatNumClean(resNum, hasDec);
        const { before, after } = writeEnvTarget(lhs, resStr, env);
        if (matchesWatchTarget(lhs, targetField)) {
          recordOperands(deltaEv.operands);
          const sym = kw === 'ADD' ? '+' : '-';
          events.push({
            id: `fve-${++evSeq}`,
            seq: evSeq,
            kind: 'compute',
            title: kw === 'ADD' ? '累加计算' : '扣减计算',
            targetExpr: lhs,
            line: st.startLine,
            endLine: st.endLine,
            unitName: block.name,
            beforeValue: before || '0',
            afterValue: after,
            changed: before !== after,
            formulaDisplay: `${before || '0'} ${sym} ${deltaEv.value || '0'} (${mAddSub[2].trim().toUpperCase()}) = ${after}`,
            conditionTrail: currentConditionTrail(stack),
            summary: `${lhs}: ${before || '0'} ${sym} ${deltaEv.value || '0'} = ${after}`,
            codeSnippet: t,
            operands: deltaEv.operands,
            rowContext: activeRowContext(),
          });
          lastTrackedValue = after;
        }
        continue;
      }

      const mMulDiv = /^(MULTIPLY|DIVIDE)\s+([A-Za-z_<][A-Za-z0-9_<>-]+)\s+BY\s+(.+)$/i.exec(t);
      if (mMulDiv) {
        const kw = mMulDiv[1].toUpperCase();
        const lhs = mMulDiv[2].toUpperCase();
        const factorEv = evaluateAbapExpression(mMulDiv[3], env);
        const curEv = evaluateAbapExpression(lhs, env);
        const fNum = Number(factorEv.value) || 0;
        const cNum = Number(curEv.value) || 0;
        const resNum = kw === 'MULTIPLY' ? cNum * fNum : fNum !== 0 ? cNum / fNum : 0;
        const resStr = formatNumClean(resNum, curEv.value.includes('.') || factorEv.value.includes('.'));
        const { before, after } = writeEnvTarget(lhs, resStr, env);
        if (matchesWatchTarget(lhs, targetField)) {
          recordOperands(factorEv.operands);
          const sym = kw === 'MULTIPLY' ? '×' : '÷';
          events.push({
            id: `fve-${++evSeq}`,
            seq: evSeq,
            kind: 'compute',
            title: kw === 'MULTIPLY' ? '乘法计算' : '除法计算',
            targetExpr: lhs,
            line: st.startLine,
            endLine: st.endLine,
            unitName: block.name,
            beforeValue: before || '0',
            afterValue: after,
            changed: before !== after,
            formulaDisplay: `${before || '0'} ${sym} ${factorEv.value} = ${after}`,
            conditionTrail: currentConditionTrail(stack),
            summary: `${lhs}: ${before || '0'} ${sym} ${factorEv.value} = ${after}`,
            codeSnippet: t,
            operands: factorEv.operands,
            rowContext: activeRowContext(),
          });
          lastTrackedValue = after;
        }
        continue;
      }

      // CONCATENATE a b INTO dst [SEPARATED BY sep]
      const mConcat = /^CONCATENATE\s+(.+?)\s+INTO\s+([A-Za-z_<][A-Za-z0-9_<>-]+)(?:\s+SEPARATED\s+BY\s+(.+))?$/i.exec(t);
      if (mConcat) {
        const srcTokens = mConcat[1].trim().split(/\s+/).filter(Boolean);
        const dst = mConcat[2].toUpperCase();
        const sep = mConcat[3] ? evaluateAbapExpression(mConcat[3], env).value : '';
        const evals = srcTokens.map((tk) => evaluateAbapExpression(tk, env));
        const joined = evals.map((e) => e.value).join(sep);
        const { before, after } = writeEnvTarget(dst, joined, env);
        if (matchesWatchTarget(dst, targetField)) {
          const ops = evals.flatMap((e) => e.operands);
          recordOperands(ops);
          events.push({
            id: `fve-${++evSeq}`,
            seq: evSeq,
            kind: 'assign',
            title: '文本拼接',
            targetExpr: dst,
            line: st.startLine,
            endLine: st.endLine,
            unitName: block.name,
            beforeValue: before || undefined,
            afterValue: after,
            changed: before !== after,
            conditionTrail: currentConditionTrail(stack),
            summary: `拼接生成 ${dst} = ${formatDisplayValue(after)}`,
            codeSnippet: t,
            operands: ops,
            rowContext: activeRowContext(),
          });
          lastTrackedValue = after;
        }
        continue;
      }

      // MOVE src TO dst
      const mMove = /^MOVE\s+(.+?)\s+TO\s+([A-Za-z_<][A-Za-z0-9_<>-]+)$/i.exec(t);
      if (mMove) {
        const rhsEv = evaluateAbapExpression(mMove[1], env);
        const dst = mMove[2].toUpperCase();
        const { before, after } = writeEnvTarget(dst, rhsEv.value, env);
        if (matchesWatchTarget(dst, targetField)) {
          recordOperands(rhsEv.operands);
          events.push({
            id: `fve-${++evSeq}`,
            seq: evSeq,
            kind: 'assign',
            title: '字段赋值',
            targetExpr: dst,
            line: st.startLine,
            endLine: st.endLine,
            unitName: block.name,
            beforeValue: before || undefined,
            afterValue: after,
            changed: before !== after,
            conditionTrail: currentConditionTrail(stack),
            summary: `${dst} 赋值：${formatDisplayValue(before)} → ${formatDisplayValue(after)}`,
            codeSnippet: t,
            operands: rhsEv.operands,
            rowContext: activeRowContext(),
          });
          lastTrackedValue = after;
        }
        continue;
      }

      // APPEND <wa> TO <itab> / MODIFY <itab> FROM <wa>
      const mAppend = /^APPEND\s+([A-Za-z0-9_<>]+)\s+TO\s+([A-Za-z0-9_]+)/i.exec(t);
      if (mAppend) {
        const wa = mAppend[1].toUpperCase();
        const tab = mAppend[2].toUpperCase();
        const rowCopy = env.structs[wa] ? { ...env.structs[wa] } : {};
        if (!env.tables[tab]) env.tables[tab] = [];
        env.tables[tab].push(rowCopy);
        if (targetField in rowCopy) {
          const val = String(rowCopy[targetField] ?? '').trim();
          events.push({
            id: `fve-${++evSeq}`,
            seq: evSeq,
            kind: 'output',
            title: `写入结果内表 · ${tab}`,
            targetExpr: `${wa}-${targetField}`,
            line: st.startLine,
            endLine: st.endLine,
            unitName: block.name,
            afterValue: val,
            changed: false,
            conditionTrail: currentConditionTrail(stack),
            summary: `APPEND ${wa} TO ${tab}，带出 ${targetField} = ${formatDisplayValue(val)}`,
            codeSnippet: t,
            rowContext: extractRowBriefContext(rowCopy),
          });
        }
        continue;
      }

      const mModItab = /^MODIFY\s+([A-Za-z0-9_]+)\s+FROM\s+([A-Za-z0-9_<>]+)/i.exec(t);
      if (mModItab) {
        const tab = mModItab[1].toUpperCase();
        const wa = mModItab[2].toUpperCase();
        if (tab in env.tables && env.structs[wa]) {
          // Update current loop row in internal table
          const loopFrame = [...stack].reverse().find((f) => f.kind === 'LOOP' && f.loopMeta?.tableName === tab);
          const rowIdx = loopFrame?.loopMeta ? loopFrame.loopMeta.rows[loopFrame.loopMeta.currentIter]?.origIdx : 0;
          if (rowIdx !== undefined && env.tables[tab][rowIdx]) {
            env.tables[tab][rowIdx] = { ...env.tables[tab][rowIdx], ...env.structs[wa] };
          }
        } else if (env.structs[wa] && targetField in env.structs[wa]) {
          // DB write simulation sink
          const val = String(env.structs[wa][targetField] ?? '').trim();
          events.push({
            id: `fve-${++evSeq}`,
            seq: evSeq,
            kind: 'output',
            title: `拟写库 · ${tab}`,
            targetExpr: `${wa}-${targetField}`,
            line: st.startLine,
            endLine: st.endLine,
            unitName: block.name,
            tableName: tab,
            afterValue: val,
            changed: false,
            conditionTrail: currentConditionTrail(stack),
            summary: `只读模拟触达 MODIFY ${tab}，此时 ${targetField} = ${formatDisplayValue(val)}`,
            codeSnippet: t,
          });
        }
        continue;
      }

      // CALL FUNCTION sink (strictly read-only, never executes writes)
      const mCallFn = /^CALL\s+FUNCTION\s+'([^']+)'(.*)$/i.exec(t);
      if (mCallFn) {
        const fnName = mCallFn[1].toUpperCase();
        const rest = mCallFn[2] || '';
        const mBind = new RegExp(`([A-Za-z0-9_]+)\\s*=\\s*([A-Za-z0-9_<>-]*${targetField}[A-Za-z0-9_<>-]*)`, 'i').exec(rest);
        if (mBind) {
          const boundExpr = mBind[2].toUpperCase();
          const val = evaluateAbapExpression(boundExpr, env).value;
          events.push({
            id: `fve-${++evSeq}`,
            seq: evSeq,
            kind: 'output',
            title: `传出接口 · ${fnName}`,
            targetExpr: boundExpr,
            line: st.startLine,
            endLine: st.endLine,
            unitName: block.name,
            afterValue: val,
            changed: false,
            conditionTrail: currentConditionTrail(stack),
            summary: `调用 ${fnName} 时传入参数 ${mBind[1].toUpperCase()} = ${formatDisplayValue(val)}（只读模拟）`,
            codeSnippet: t.slice(0, 120),
          });
        }
        continue;
      }

      // General assignment: lhs = expr / lhs += expr / COMPUTE lhs = expr / DATA(lv_x) = expr
      const mAssign =
        /^(?:DATA\s*\(\s*([A-Za-z_][A-Za-z0-9_]*)\s*\)|(?:COMPUTE\s+)?([A-Za-z_<][A-Za-z0-9_<>-]*(?:-[A-Za-z0-9_\/]+)?))\s*(\+=|-=|\*=|\/=|=)\s*(.+)$/i.exec(
          t,
        );
      if (
        mAssign &&
        !/^(?:IF|ELSEIF|WHEN|CHECK|WHERE|LOOP|READ|SELECT|CALL|PERFORM|MODIFY|UPDATE|DELETE|INSERT|MESSAGE|DATA\s*:|DATA\s+|TYPES|CONSTANTS|PARAMETERS?|SELECT-OPTIONS?)\b/i.test(
          t,
        )
      ) {
        const lhs = (mAssign[1] || mAssign[2]).toUpperCase();
        const op = mAssign[3];
        const rhsRaw = mAssign[4].trim();
        let rhsEv = evaluateAbapExpression(rhsRaw, env);
        let finalVal = rhsEv.value;
        let formula = rhsEv.formulaDisplay;
        let isArith = rhsEv.isArithmetic;

        if (op !== '=') {
          const curVal = String(readEnvToken(lhs, env) ?? '').trim();
          const cNum = Number(curVal) || 0;
          const rNum = Number(rhsEv.value) || 0;
          const hasDec = curVal.includes('.') || rhsEv.value.includes('.');
          let computed = cNum;
          if (op === '+=') computed = cNum + rNum;
          else if (op === '-=') computed = cNum - rNum;
          else if (op === '*=') computed = cNum * rNum;
          else if (op === '/=') computed = rNum !== 0 ? cNum / rNum : 0;
          finalVal = formatNumClean(computed, hasDec);
          formula = `${curVal || '0'} ${op[0]} ${rhsEv.value || '0'} = ${finalVal}`;
          isArith = true;
        }

        const { before, after } = writeEnvTarget(lhs, finalVal, env);
        if (matchesWatchTarget(lhs, targetField)) {
          recordOperands(rhsEv.operands);
          const trail = currentConditionTrail(stack);
          const isConditionalOverride = trail.length > 0;
          events.push({
            id: `fve-${++evSeq}`,
            seq: evSeq,
            kind: isArith ? 'compute' : 'assign',
            title: isArith ? '公式计算' : isConditionalOverride ? '条件改写' : '直接赋值',
            targetExpr: lhs,
            line: st.startLine,
            endLine: st.endLine,
            unitName: block.name,
            beforeValue: before || undefined,
            afterValue: after,
            changed: before !== after,
            ...(formula ? { formulaDisplay: formula } : {}),
            ...(trail.length > 0 ? { conditionTrail: trail } : {}),
            summary: formula
              ? `${lhs} 经计算更新：${formatDisplayValue(before)} → ${formatDisplayValue(after)}`
              : isConditionalOverride
                ? `命中条件分支后改写 ${lhs}：${formatDisplayValue(before)} → ${formatDisplayValue(after)}`
                : `${lhs} 赋值更新：${formatDisplayValue(before)} → ${formatDisplayValue(after)}`,
            codeSnippet: t,
            ...(rhsEv.operands.length > 0 ? { operands: rhsEv.operands } : {}),
            rowContext: activeRowContext(),
          });
          lastTrackedValue = after;
        }
      }
    }
  };

  for (const eb of entryBlocks) {
    await executeBlock(eb, 0);
  }

  // Synthesize verdict & crisp Chinese headline
  const mutationEvents = events.filter(
    (e) => e.kind === 'compute' || e.kind === 'assign' || e.kind === 'clear',
  );
  const dbReadEvents = events.filter((e) => e.kind === 'db_read' || e.kind === 'table_lookup');
  const lastMutation = mutationEvents[mutationEvents.length - 1];
  const initialValue =
    dbInitialVal !== undefined
      ? dbInitialVal
      : events.find((e) => e.afterValue !== undefined)?.afterValue;
  const finalValue =
    [...events].reverse().find((e) => e.afterValue !== undefined)?.afterValue ?? initialValue;

  let verdict: AbapFieldValueTraceVerdict = 'field_not_hit';
  let headline = '';
  let explanation = '';

  if (events.length === 0) {
    if (dbInitialVal !== undefined) {
      verdict = 'db_untouched';
      headline = `${targetField} = ${formatDisplayValue(dbInitialVal)}（仅来自底表 ${baseTable}，代码未改写）`;
      explanation = `主表 ${baseTable} 中该单字段值为 ${formatDisplayValue(dbInitialVal)}，本次执行路径中未发现对该字段的赋值、计算或清空操作。`;
      events.push({
        id: 'fve-base',
        seq: 1,
        kind: 'db_read',
        title: `底表实值 · ${baseTable}`,
        targetExpr: `${baseTable}-${targetField}`,
        line: chosenCand?.selectLine ?? 1,
        endLine: chosenCand?.selectLine ?? 1,
        tableName: baseTable,
        afterValue: dbInitialVal,
        changed: false,
        summary: `${baseTable} 中当前实库值为 ${formatDisplayValue(dbInitialVal)}`,
        codeSnippet: `SELECT * FROM ${baseTable} WHERE ${keyField} = '${paddedDoc}'`,
      });
    } else {
      verdict = 'field_not_hit';
      headline = `本次执行路径未触达字段 ${targetField}`;
      explanation =
        skippedEvents.length > 0
          ? `发现 ${skippedEvents.length} 处写入 ${targetField} 的代码，但所在条件分支均未命中（可展开下方「跳过分支」查看具体原因）。`
          : `未在实库主表或已执行的代码路径中发现对 ${targetField} 的读取或赋值；请确认单号与所选字段是否正确。`;
    }
  } else if (lastMutation?.kind === 'clear') {
    verdict = 'cleared';
    headline = `最终值 ${targetField} = '' (空) · 第 L${lastMutation.line} 行被 CLEAR 清空`;
    explanation = lastMutation.conditionTrail?.length
      ? `原值 ${formatDisplayValue(lastMutation.beforeValue)}，在命中「${lastMutation.conditionTrail[lastMutation.conditionTrail.length - 1]}」后于第 L${lastMutation.line} 行被清空。`
      : `原值 ${formatDisplayValue(lastMutation.beforeValue)}，在第 L${lastMutation.line} 行被 CLEAR 语句置空。`;
  } else if (mutationEvents.some((e) => e.kind === 'compute') && lastMutation?.kind === 'compute') {
    verdict = 'calculated';
    headline = `最终值 ${targetField} = ${formatDisplayValue(finalValue)} · 经 ${mutationEvents.length} 次运算得出`;
    explanation = lastMutation.formulaDisplay
      ? `第 L${lastMutation.line} 行最终计算：${lastMutation.formulaDisplay}。`
      : `初始值 ${formatDisplayValue(initialValue)}，历经 ${mutationEvents.length} 步运算后得到 ${formatDisplayValue(finalValue)}。`;
  } else if (lastMutation) {
    verdict = 'mutated';
    headline = `最终值 ${targetField} = ${formatDisplayValue(finalValue)} · 第 L${lastMutation.line} 行${lastMutation.title}`;
    explanation = lastMutation.conditionTrail?.length
      ? `底表/前序值 ${formatDisplayValue(lastMutation.beforeValue)}，因命中「${lastMutation.conditionTrail[lastMutation.conditionTrail.length - 1]}」在第 L${lastMutation.line} 行被改写为 ${formatDisplayValue(finalValue)}。`
      : `在第 L${lastMutation.line} 行由 ${formatDisplayValue(lastMutation.beforeValue)} 改写为 ${formatDisplayValue(finalValue)}。`;
  } else if (dbReadEvents.length > 0) {
    verdict = 'db_untouched';
    headline = `最终值 ${targetField} = ${formatDisplayValue(finalValue)} · 直接取自底表未改写`;
    explanation = `该值直接来源于底表 ${dbReadEvents[0].tableName || baseTable}，程序逻辑未对其进行二次计算或条件覆盖。`;
  }

  return {
    objectName,
    ...(options.serverName ? { serverName: options.serverName } : {}),
    ...(options.isDemo ? { isDemo: true } : {}),
    baseTable: baseTable || '-',
    keyField: keyField || '-',
    docValue: rawDoc,
    paddedDocValue: paddedDoc,
    targetField,
    ...(targetFieldLabel ? { targetFieldLabel } : {}),
    verdict,
    ...(initialValue !== undefined ? { initialValue } : {}),
    ...(finalValue !== undefined ? { finalValue } : {}),
    changedCount: mutationEvents.length,
    ...(lastMutation ? { lastMutatedLine: lastMutation.line, lastMutatedEventId: lastMutation.id } : {}),
    headline,
    explanation,
    events,
    skippedEvents,
    relatedOperands: [...allRelatedOperands.values()].slice(0, 8),
    ...(baseRow ? { baseRow } : {}),
    queriesExecuted,
    durationMs: Date.now() - startedAt,
    tracedAt: new Date().toISOString(),
  };
}
