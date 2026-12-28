export interface XrayParsedStatement {
  text: string;
  startLine: number;
  endLine: number;
  commentHint?: string;
}

export interface AbapCallParamBinding {
  direction: 'EXPORTING' | 'IMPORTING' | 'CHANGING' | 'TABLES';
  param: string;
  value: string;
}

export interface AbapCallDetail {
  id: string;
  targetName: string;
  callKind: 'BAPI' | 'CUSTOM_FM' | 'STD_FM' | 'IMPLICIT_READ';
  execMode: 'SYNC' | 'RFC_DEST' | 'BACKGROUND' | 'ASYNC_TASK' | 'UPDATE_TASK';
  destination?: string;
  unitId?: string;
  unitName?: string;
  startLine: number;
  endLine: number;
  commentHint?: string;
  exporting: AbapCallParamBinding[];
  importing: AbapCallParamBinding[];
  changing: AbapCallParamBinding[];
  tables: AbapCallParamBinding[];
  hasErrorCheck: boolean;
  errorHandling: string;
  purposeSummary: string;
  implicitTables?: string[];
}

export interface AbapWriteDetail {
  id: string;
  table: string;
  tableLabel: string;
  op: 'INSERT' | 'UPDATE' | 'MODIFY' | 'DELETE';
  unitId?: string;
  unitName?: string;
  startLine: number;
  endLine: number;
  sourceVar?: string;
  setClause?: string;
  whereClause?: string;
  hasCommitAfter: boolean;
  commentHint?: string;
}

export interface AbapErrorExitDetail {
  id: string;
  code: string;
  kind: 'MESSAGE' | 'EXCEPTION' | 'SOFT_RETURN';
  unitId?: string;
  unitName?: string;
  startLine: number;
  endLine: number;
  triggerCondition?: string;
  messageExpr?: string;
  textSymbolId?: string;
  exitsImmediately: boolean;
  detail: string;
}

export interface AbapConstantDef {
  name: string;
  value: string;
  line: number;
  typeName?: string;
}

export interface AbapHardcodeItem {
  id: string;
  line: number;
  field: string;
  literal: string;
  context: 'WHERE' | 'BRANCH' | 'ASSIGN' | 'CALL';
  snippet: string;
  isOrgCritical: boolean;
}

export interface AbapInterfaceParam {
  name: string;
  direction: 'IMPORTING' | 'EXPORTING' | 'CHANGING' | 'TABLES';
  typeName?: string;
  line: number;
}

export interface AbapExternalPerform {
  formName: string;
  line: number;
  unitId?: string;
  unitName?: string;
}

export interface AbapFieldLineageStep {
  line: number;
  stage: 'source' | 'transform' | 'condition' | 'output' | 'error';
  stageLabel: string;
  unitId?: string;
  unitName?: string;
  nodeId?: string;
  table?: string;
  callTarget?: string;
  summary: string;
}

export interface AbapFieldLineageResult {
  field: string;
  steps: AbapFieldLineageStep[];
  relatedTables: string[];
  relatedCalls: string[];
  matchedNodeIds: string[];
  suggestedNextFields: string[];
}

export interface AbapDeepRiskFlag {
  id: string;
  severity: 'warn' | 'err';
  rule: 'BINARY_SEARCH_NO_SORT' | 'FAE_NO_EMPTY_CHECK' | 'BAPI_COMMIT_NO_CHECK' | 'SELECT_STAR_LARGE_TABLE' | 'HARDCODED_ORG_LITERAL' | 'WRITE_NO_COMMIT';
  title: string;
  detail: string;
  line: number;
  unitId?: string;
}

export const IMPLICIT_READ_FM_HINTS: Record<string, { label: string; tables: string[] }> = {
  READ_TEXT: { label: '读取 SAP 长文本', tables: ['STXH', 'STXL'] },
  STATUS_READ: { label: '读取对象状态', tables: ['JEST', 'TJ02T'] },
  STATUS_TEXT_EDIT: { label: '读取对象状态文本', tables: ['JEST', 'TJ30T'] },
  BAPI_PO_GETDETAIL1: { label: '读取采购订单明细', tables: ['EKKO', 'EKPO'] },
  BAPI_PO_GETDETAIL: { label: '读取采购订单明细', tables: ['EKKO', 'EKPO'] },
  BAPI_PR_GETDETAIL: { label: '读取采购申请明细', tables: ['EBAN'] },
  BAPI_GOODSMVT_GETDETAIL: { label: '读取物料凭证明细', tables: ['MKPF', 'MSEG'] },
  BAPI_MATERIAL_GET_DETAIL: { label: '读取物料主数据', tables: ['MARA', 'MARC'] },
  BAPI_MATERIAL_GET_ALL: { label: '读取物料全视图', tables: ['MARA', 'MARC', 'MBEW'] },
  BAPI_SALESORDER_GETSTATUS: { label: '读取销售订单状态', tables: ['VBAK', 'VBAP'] },
  BAPI_BUPA_CENTRAL_GETDETAIL: { label: '读取业务伙伴通用数据', tables: ['BUT000'] },
  BAPI_BUPA_ADDRESS_GETDETAIL: { label: '读取业务伙伴地址', tables: ['BUT020', 'ADRC'] },
  BAPI_VENDOR_GETDETAIL: { label: '读取供应商明细', tables: ['LFA1', 'LFB1'] },
  BAPI_CUSTOMER_GETDETAIL2: { label: '读取客户明细', tables: ['KNA1', 'KNB1'] },
  NUMBER_GET_NEXT: { label: '获取编号范围流水号', tables: ['NRIV'] },
  DDIF_FIELDINFO_GET: { label: '读取 DDIC 字段元数据', tables: ['DD03L', 'DD04T'] },
  GET_DOMAIN_VALUES: { label: '读取域固定值', tables: ['DD07T'] },
  ME_READ_HISTORY: { label: '读取采购订单历史', tables: ['EKBE'] },
};

const LARGE_SAP_TABLES = new Set([
  'BSEG',
  'ACDOCA',
  'MSEG',
  'MATDOC',
  'BKPF',
  'EKKO',
  'EKPO',
  'EKBE',
  'VBAK',
  'VBAP',
  'LIPS',
  'VBRP',
  'COEP',
  'CDPOS',
  'CDHDR',
  'MARA',
  'MARC',
  'MARD',
  'MBEW',
  'BUT000',
  'BUT0ID',
  'KNA1',
  'LFA1',
]);

const ORG_CRITICAL_FIELDS = new Set([
  'BUKRS',
  'WERKS',
  'EKORG',
  'EKGRP',
  'VKORG',
  'VTWEG',
  'SPART',
  'LGORT',
  'KOKRS',
  'PRCTR',
  'KOSTL',
  'BSART',
  'AUART',
  'BLART',
  'BWART',
  'MTART',
  'MATKL',
  'TYPE',
]);

const TRIVIAL_LITERALS = new Set([
  '',
  ' ',
  'X',
  '0',
  '1',
  '2',
  'E',
  'S',
  'I',
  'W',
  'A',
  'M',
  'U',
  'D',
  'C',
  'Y',
  'N',
  'EQ',
  'NE',
  'BT',
  'CP',
  '*',
  '/',
  '-',
  '_',
  '.',
  ',',
  ':',
]);

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Extracts CONSTANTS and READ-ONLY DATA literals from source text so symbolic names
 * like `@cns_zid001` or `cns_m` can be inline-annotated with their real values.
 */
export function extractConstantsMap(stmts: XrayParsedStatement[]): Record<string, AbapConstantDef> {
  const map: Record<string, AbapConstantDef> = {};

  const recordOne = (chunk: string, line: number) => {
    const m =
      /^([A-Za-z_][A-Za-z0-9_\/]*)(?:\s*\([^)]*\))?(?:\s+TYPE\s+([A-Za-z0-9_\-\/]+))?.*?\bVALUE\s+('[^']*'|\d+(?:\.\d+)?)/i.exec(
        chunk.trim(),
      );
    if (!m) return;
    const name = m[1].toUpperCase();
    const rawVal = m[3].trim();
    const value = rawVal.startsWith("'") && rawVal.endsWith("'") ? rawVal.slice(1, -1) : rawVal;
    map[name] = {
      name,
      value,
      line,
      ...(m[2] ? { typeName: m[2].toUpperCase() } : {}),
    };
  };

  for (const st of stmts) {
    const t = st.text;
    if (/^CONSTANTS\s*:/i.test(t)) {
      const body = t.replace(/^CONSTANTS\s*:\s*/i, '');
      // Split chained CONSTANTS: a VALUE '1', b VALUE '2'
      let cur = '';
      let inStr = false;
      for (let i = 0; i < body.length; i++) {
        const ch = body[i];
        if (ch === "'") inStr = !inStr;
        if (ch === ',' && !inStr) {
          recordOne(cur, st.startLine);
          cur = '';
        } else {
          cur += ch;
        }
      }
      if (cur.trim()) recordOne(cur, st.startLine);
      continue;
    }
    if (/^CONSTANTS\s+/i.test(t)) {
      recordOne(t.replace(/^CONSTANTS\s+/i, ''), st.startLine);
    }
  }

  return map;
}

/**
 * Annotates symbolic constant references inside a WHERE / condition expression
 * with their resolved values, e.g. `@cns_zid001` -> `@cns_zid001 ['ZID001']`.
 */
export function annotateTextWithConstants(
  text: string | undefined,
  constantsMap: Record<string, AbapConstantDef>,
): string | undefined {
  if (!text) return text;
  const keys = Object.keys(constantsMap);
  if (keys.length === 0) return text;

  let out = text;
  const matched = new Set<string>();
  const tokenRe = /@?([A-Za-z_][A-Za-z0-9_\/]{1,35})\b/g;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(text)) !== null) {
    const sym = m[1].toUpperCase();
    if (constantsMap[sym] && !matched.has(sym)) {
      matched.add(sym);
      const val = constantsMap[sym].value;
      const replaceRe = new RegExp(`(@?\\b${escapeRegExp(m[1])}\\b)(?!\\s*\\[)`, 'gi');
      out = out.replace(replaceRe, `$1 ['${val}']`);
    }
  }
  return out;
}

/**
 * Extracts all TEXT-xxx symbols referenced anywhere in ABAP source so live SAP Text Pool
 * can resolve them to real Chinese/English labels.
 */
export function extractReferencedTextSymbols(sourceText: string): string[] {
  const found = new Set<string>();
  const re = /\bTEXT-([A-Za-z0-9]{1,3})\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(sourceText || '')) !== null) {
    found.add(m[1].toUpperCase());
  }
  return [...found];
}

/**
 * Parses `CALL FUNCTION '...'` exporting / importing / changing / tables bindings,
 * RFC/async execution mode, and whether the caller checks for errors afterwards.
 */
export function parseCallFunctionDetail(
  stmts: XrayParsedStatement[],
  stIdx: number,
  meta: { id: string; unitId?: string; unitName?: string },
): AbapCallDetail | null {
  const st = stmts[stIdx];
  const t = st.text;
  const mFm = /^CALL\s+FUNCTION\s+'([^']+)'/i.exec(t);
  if (!mFm) return null;

  const targetName = mFm[1].trim().toUpperCase();
  const isBapi = /^BAPI_/i.test(targetName);
  const implicitInfo = IMPLICIT_READ_FM_HINTS[targetName];
  const isCustom = /^(Z|Y|\/[A-Z0-9]+\/)/i.test(targetName);
  const callKind: AbapCallDetail['callKind'] = implicitInfo
    ? 'IMPLICIT_READ'
    : isBapi
      ? 'BAPI'
      : isCustom
        ? 'CUSTOM_FM'
        : 'STD_FM';

  let execMode: AbapCallDetail['execMode'] = 'SYNC';
  let destination: string | undefined;
  if (/\bIN\s+BACKGROUND\s+TASK\b/i.test(t)) execMode = 'BACKGROUND';
  else if (/\bSTARTING\s+NEW\s+TASK\b/i.test(t)) execMode = 'ASYNC_TASK';
  else if (/\bIN\s+UPDATE\s+TASK\b/i.test(t)) execMode = 'UPDATE_TASK';
  const mDest = /\bDESTINATION\s+('[^']+'|[A-Za-z0-9_\->]+)/i.exec(t);
  if (mDest) {
    destination = mDest[1].replace(/^'|'$/g, '');
    if (execMode === 'SYNC') execMode = 'RFC_DEST';
  }

  // Parse EXPORTING / IMPORTING / CHANGING / TABLES parameter bindings
  const exporting: AbapCallParamBinding[] = [];
  const importing: AbapCallParamBinding[] = [];
  const changing: AbapCallParamBinding[] = [];
  const tables: AbapCallParamBinding[] = [];

  const sectionRe = /\b(EXPORTING|IMPORTING|CHANGING|TABLES|EXCEPTIONS)\b/gi;
  const sections: Array<{ name: string; start: number; end: number }> = [];
  let sm: RegExpExecArray | null;
  while ((sm = sectionRe.exec(t)) !== null) {
    sections.push({ name: sm[1].toUpperCase(), start: sm.index + sm[0].length, end: t.length });
  }
  for (let i = 0; i < sections.length - 1; i++) {
    sections[i].end = sections[i + 1].start - sections[i + 1].name.length;
  }

  for (const sec of sections) {
    if (sec.name === 'EXCEPTIONS') continue;
    const slice = t.slice(sec.start, sec.end).trim();
    const bindRe = /([A-Za-z_][A-Za-z0-9_\/]*)\s*=\s*('[^']*'|[^=\s]+(?:\([^)]*\))?)/g;
    let bm: RegExpExecArray | null;
    while ((bm = bindRe.exec(slice)) !== null) {
      const param = bm[1].trim().toUpperCase();
      const value = bm[2].trim();
      const binding: AbapCallParamBinding = {
        direction: sec.name as AbapCallParamBinding['direction'],
        param,
        value,
      };
      if (sec.name === 'EXPORTING') exporting.push(binding);
      else if (sec.name === 'IMPORTING') importing.push(binding);
      else if (sec.name === 'CHANGING') changing.push(binding);
      else if (sec.name === 'TABLES') tables.push(binding);
    }
  }

  // Check if next 1..6 statements check sy-subrc or returned error parameters
  const returnVars = new Set<string>();
  for (const b of [...importing, ...tables, ...changing]) {
    if (/^(?:RETURN|ET_RETURN|ES_RETURN|LT_RETURN|GT_RETURN|EV_TYPE|E_TYPE|E_SUBRC|EV_MSG|MESSAGE|BAPIRET)/i.test(b.param) || /RET|ERR|MSG|TYPE|SUBRC/i.test(b.value)) {
      const cleanVal = b.value.replace(/^@?DATA\s*\(\s*|\s*\)$/gi, '').replace(/^@/, '').trim().toUpperCase();
      if (cleanVal) returnVars.add(cleanVal);
    }
  }

  let hasErrorCheck = false;
  let errorHandling = '';
  const isCommitOrRollback = /^BAPI_TRANSACTION_(?:COMMIT|ROLLBACK)$/i.test(targetName);
  if (isCommitOrRollback) {
    hasErrorCheck = true;
    errorHandling = targetName.endsWith('COMMIT') ? '事务提交' : '事务回滚';
  } else {
    for (let j = stIdx + 1; j < Math.min(stmts.length, stIdx + 8); j++) {
      const nxt = stmts[j].text;
      if (/^(?:ENDFORM|ENDMETHOD|ENDFUNCTION)\b/i.test(nxt)) break;
      if (/\bsy-subrc\b/i.test(nxt) && /^(?:IF|CHECK|CASE)\b/i.test(nxt)) {
        hasErrorCheck = true;
        errorHandling = `L${stmts[j].startLine} 检查 sy-subrc`;
        break;
      }
      for (const rv of returnVars) {
        if (new RegExp(`\\b${escapeRegExp(rv)}\\b`, 'i').test(nxt) && /^(?:IF|LOOP|READ|CHECK|CASE)\b/i.test(nxt)) {
          hasErrorCheck = true;
          errorHandling = `L${stmts[j].startLine} 检查返回 ${rv}`;
          break;
        }
      }
      if (hasErrorCheck) break;
    }
    if (!hasErrorCheck) {
      errorHandling = isBapi || isCustom ? '未见紧邻返回校验' : '标准调用';
    }
  }

  const inVals = [...exporting, ...tables].slice(0, 3).map((b) => b.value.replace(/^@/, ''));
  const outVals = importing.slice(0, 2).map((b) => b.value.replace(/^@/, ''));
  const parts: string[] = [];
  if (st.commentHint) parts.push(st.commentHint);
  else if (implicitInfo) parts.push(implicitInfo.label);
  if (inVals.length > 0) parts.push(`入 ${inVals.join(', ')}${exporting.length + tables.length > 3 ? '…' : ''}`);
  if (outVals.length > 0) parts.push(`出 ${outVals.join(', ')}`);
  if (destination) parts.push(`RFC:${destination}`);
  const purposeSummary = parts.join(' · ') || (isBapi ? '标准业务 BAPI' : isCustom ? '自定义函数 / 接口' : '函数调用');

  return {
    id: meta.id,
    targetName,
    callKind,
    execMode,
    ...(destination ? { destination } : {}),
    unitId: meta.unitId,
    unitName: meta.unitName,
    startLine: st.startLine,
    endLine: st.endLine,
    ...(st.commentHint ? { commentHint: st.commentHint } : {}),
    exporting,
    importing,
    changing,
    tables,
    hasErrorCheck,
    errorHandling,
    purposeSummary,
    ...(implicitInfo ? { implicitTables: implicitInfo.tables } : {}),
  };
}

/**
 * Parses DB write statements (`INSERT` / `UPDATE` / `MODIFY` / `DELETE`) into structured details.
 */
export function parseDbWriteDetail(
  stmts: XrayParsedStatement[],
  stIdx: number,
  table: string,
  tableLabel: string,
  op: 'INSERT' | 'UPDATE' | 'MODIFY' | 'DELETE',
  meta: { id: string; unitId?: string; unitName?: string; hasProgramCommit: boolean },
): AbapWriteDetail {
  const st = stmts[stIdx];
  const t = st.text;

  const mFrom = /\bFROM\s+(?:TABLE\s+)?@?([A-Za-z0-9_\->\/]+)/i.exec(t);
  const mSet = /\bSET\s+(.+?)(?:\bWHERE\b|$)/i.exec(t);
  const mWhere = /\bWHERE\s+(.+)$/i.exec(t);

  let hasCommitAfter = false;
  for (let j = stIdx + 1; j < Math.min(stmts.length, stIdx + 40); j++) {
    const nt = stmts[j].text;
    if (/^COMMIT\s+WORK\b/i.test(nt) || /CALL\s+FUNCTION\s+'BAPI_TRANSACTION_COMMIT'/i.test(nt)) {
      hasCommitAfter = true;
      break;
    }
  }
  if (!hasCommitAfter && meta.hasProgramCommit) {
    hasCommitAfter = true;
  }

  return {
    id: meta.id,
    table,
    tableLabel,
    op,
    unitId: meta.unitId,
    unitName: meta.unitName,
    startLine: st.startLine,
    endLine: st.endLine,
    ...(mFrom?.[1] ? { sourceVar: mFrom[1].toUpperCase() } : {}),
    ...(mSet?.[1] ? { setClause: mSet[1].replace(/\s+/g, ' ').trim().slice(0, 100) } : {}),
    ...(mWhere?.[1] ? { whereClause: mWhere[1].replace(/\s+/g, ' ').trim().slice(0, 100) } : {}),
    hasCommitAfter,
    ...(st.commentHint ? { commentHint: st.commentHint } : {}),
  };
}

/**
 * Detects interface-style "soft error" exits such as:
 *   ev_msg = TEXT-m02.
 *   ev_type = 'E'.
 *   RETURN.
 * or:
 *   es_return-type = 'E'.
 *   APPEND ls_return TO et_return.
 */
export function detectSoftErrorExit(
  stmts: XrayParsedStatement[],
  stIdx: number,
  enclosingCondition?: string,
): {
  code: string;
  messageExpr?: string;
  textSymbolId?: string;
  triggerCondition?: string;
  exitsImmediately: boolean;
  detail: string;
} | null {
  const st = stmts[stIdx];
  const t = st.text;

  // Match assignments setting error type/status flag to 'E' / 'A' / 'X'
  const mSoft =
    /^([A-Za-z_][A-Za-z0-9_\->]*(?:type|msgty|status|flag|code|subrc|ret_type|err_type|ztype|rtype))\s*=\s*'([EAX])'$/i.exec(
      t,
    );
  if (!mSoft) return null;

  const lhs = mSoft[1].toUpperCase();
  const errType = mSoft[2].toUpperCase();
  // Exclude unrelated status/type fields unless variable name clearly signals output/return/message type
  const looksLikeErrorFlag =
    /(?:^E[SV]?_|^C[SV]?_|RETURN|RET|MSG|ERR|OUT|RESP|LOG|RESULT|STATUS|MSGTY|TYPE$)/i.test(lhs) &&
    !/(?:MAINTYPE|DOC_TYPE|BSART|AUART|MTART|BLART|PARTNER_TYPE|IDTYPE)/i.test(lhs);
  if (!looksLikeErrorFlag) return null;

  // Inspect nearby 2 statements before & after for message assignment and RETURN/EXIT
  let messageExpr: string | undefined;
  let textSymbolId: string | undefined;
  let exitsImmediately = false;

  for (let j = Math.max(0, stIdx - 2); j <= Math.min(stmts.length - 1, stIdx + 3); j++) {
    if (j === stIdx) continue;
    const nt = stmts[j].text;
    if (/^(?:ENDIF|ELSE|ELSEIF|ENDFORM|ENDMETHOD|ENDFUNCTION)\b/i.test(nt)) {
      if (j > stIdx) break;
      continue;
    }
    if (j > stIdx && /^(?:RETURN|EXIT|CONTINUE)\b/i.test(nt)) {
      exitsImmediately = true;
    }
    const mMsg =
      /^[A-Za-z_][A-Za-z0-9_\->]*(?:msg|message|msgtx|text|err|remark|reason|info)[A-Za-z0-9_\->]*\s*=\s*(.+)$/i.exec(
        nt,
      );
    if (mMsg && !messageExpr) {
      messageExpr = mMsg[1].trim().slice(0, 72);
      const mTxtSym = /\bTEXT-([A-Za-z0-9]{1,3})\b/i.exec(messageExpr);
      if (mTxtSym) textSymbolId = mTxtSym[1].toUpperCase();
    }
  }

  const code = textSymbolId
    ? `TEXT-${textSymbolId}`
    : messageExpr && /^'[^']{1,36}'$/.test(messageExpr)
      ? messageExpr.slice(1, -1)
      : `${lhs}='${errType}'`;

  const detailParts: string[] = [`接口返回 ${lhs} = '${errType}'`];
  if (messageExpr) detailParts.push(`消息 ${messageExpr}`);
  if (exitsImmediately) detailParts.push('立即 RETURN');

  return {
    code,
    ...(messageExpr ? { messageExpr } : {}),
    ...(textSymbolId ? { textSymbolId } : {}),
    ...(enclosingCondition ? { triggerCondition: enclosingCondition } : {}),
    exitsImmediately,
    detail: detailParts.join(' · '),
  };
}

/**
 * Extracts Function Module / Method interface parameters (from SE37/ADT `*" IMPORTING` header
 * or `METHODS ... IMPORTING` / inferred `IV_/IS_/IT_/EV_/ES_/ET_` identifiers).
 */
export function extractInterfaceSignature(sourceText: string): AbapInterfaceParam[] {
  const lines = (sourceText || '').split(/\r?\n/);
  const params: AbapInterfaceParam[] = [];
  const seen = new Set<string>();

  // 1. Parse SE37 / ADT standard `*"  IMPORTING / EXPORTING / CHANGING / TABLES` header block
  let curDir: AbapInterfaceParam['direction'] | null = null;
  for (let i = 0; i < Math.min(lines.length, 140); i++) {
    const raw = lines[i];
    if (!raw.startsWith('*"')) {
      if (curDir && !raw.startsWith('*') && raw.trim().length > 0 && !/^FUNCTION\b/i.test(raw.trim())) {
        break;
      }
      continue;
    }
    const body = raw.slice(2).trim();
    const mSec = /^(IMPORTING|EXPORTING|CHANGING|TABLES|EXCEPTIONS)\b/i.exec(body);
    if (mSec) {
      const sec = mSec[1].toUpperCase();
      curDir = sec === 'EXCEPTIONS' ? null : (sec as AbapInterfaceParam['direction']);
      continue;
    }
    if (!curDir) continue;
    const mParam =
      /^(?:VALUE\s*\(\s*([A-Za-z_][A-Za-z0-9_\/]*)\s*\)|REFERENCE\s*\(\s*([A-Za-z_][A-Za-z0-9_\/]*)\s*\)|([A-Za-z_][A-Za-z0-9_\/]*))\s+(?:TYPE|LIKE|STRUCTURE)\s+([A-Za-z0-9_\-\/]+)/i.exec(
        body,
      );
    if (mParam) {
      const name = (mParam[1] || mParam[2] || mParam[3]).toUpperCase();
      if (!seen.has(name)) {
        seen.add(name);
        params.push({
          name,
          direction: curDir,
          typeName: mParam[4].toUpperCase(),
          line: i + 1,
        });
      }
    }
  }

  // 2. Fallback for FUNCTION/METHOD without header comments: infer I*/E*/C* parameters referenced in code
  if (params.length === 0 && /\b(?:FUNCTION|METHOD)\s+/i.test(sourceText)) {
    const re = /\b((?:IV|IS|IT|IM|I|EV|ES|ET|EX|E|CV|CS|CT)_[A-Za-z0-9_]{2,28})\b/gi;
    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i];
      if (raw.startsWith('*') || raw.trim().startsWith('"')) continue;
      let m: RegExpExecArray | null;
      while ((m = re.exec(raw)) !== null) {
        const name = m[1].toUpperCase();
        if (seen.has(name)) continue;
        seen.add(name);
        const dir: AbapInterfaceParam['direction'] =
          name.startsWith('E') ? 'EXPORTING' : name.startsWith('C') ? 'CHANGING' : 'IMPORTING';
        params.push({ name, direction: dir, line: i + 1 });
        if (params.length >= 16) break;
      }
      if (params.length >= 16) break;
    }
  }

  return params;
}

/**
 * Extracts meaningful business hardcoded literals used in WHERE / IF / CASE / assignments,
 * skipping trivial flags ('X', '', 'E', 'S', '0', '1').
 */
export function extractBusinessHardcodes(
  stmts: XrayParsedStatement[],
  constantsMap: Record<string, AbapConstantDef>,
): AbapHardcodeItem[] {
  const items: AbapHardcodeItem[] = [];
  const seen = new Set<string>();
  let seq = 0;

  // Include declared business constants first
  for (const c of Object.values(constantsMap)) {
    const val = c.value.trim();
    if (TRIVIAL_LITERALS.has(val.toUpperCase())) continue;
    const key = `CONST:${c.name}:${val}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({
      id: `hc-${++seq}`,
      line: c.line,
      field: c.name,
      literal: `'${val}'`,
      context: 'ASSIGN',
      snippet: `CONSTANTS ${c.name} = '${val}'`,
      isOrgCritical: ORG_CRITICAL_FIELDS.has(c.name) || /(?:BUKRS|WERKS|VKORG|EKORG|PLANT|COMP)/i.test(c.name),
    });
  }

  const cmpRe =
    /(?:[A-Za-z0-9_]+~)?([A-Za-z_][A-Za-z0-9_\->]{1,28})\s*(?:=|<>|NE|EQ)\s*'([^']{2,30})'/gi;

  for (const st of stmts) {
    const t = st.text;
    if (/^(?:CONSTANTS|DATA|TYPES|MESSAGE|CALL\s+FUNCTION|WRITE)\b/i.test(t)) continue;
    const context: AbapHardcodeItem['context'] = /^SELECT\b/i.test(t)
      ? 'WHERE'
      : /^(?:IF|ELSEIF|WHEN|CHECK)\b/i.test(t)
        ? 'BRANCH'
        : 'ASSIGN';

    let m: RegExpExecArray | null;
    while ((m = cmpRe.exec(t)) !== null) {
      const rawField = m[1];
      const fieldLeaf = (rawField.includes('-') ? rawField.split('-').pop()! : rawField).toUpperCase();
      const lit = m[2].trim();
      if (!lit || TRIVIAL_LITERALS.has(lit.toUpperCase())) continue;
      if (/^(?:SY-|SCREEN-)/i.test(rawField)) continue;
      const key = `${st.startLine}:${fieldLeaf}:${lit}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const isOrgCritical = ORG_CRITICAL_FIELDS.has(fieldLeaf);
      items.push({
        id: `hc-${++seq}`,
        line: st.startLine,
        field: rawField.toUpperCase(),
        literal: `'${lit}'`,
        context,
        snippet: `${rawField} = '${lit}'`,
        isOrgCritical,
      });
      if (items.length >= 40) break;
    }
    if (items.length >= 40) break;
  }

  // Sort org-critical hardcodes first
  items.sort((a, b) => Number(b.isOrgCritical) - Number(a.isOrgCritical) || a.line - b.line);
  return items;
}

/**
 * Runs deep ABAP production risk checks beyond SELECT-in-LOOP:
 * 1. READ TABLE ... BINARY SEARCH without preceding SORT on same table
 * 2. FOR ALL ENTRIES IN without preceding IS NOT INITIAL check
 * 3. BAPI call followed by BAPI_TRANSACTION_COMMIT without checking RETURN errors
 * 4. SELECT * INTO TABLE on large SAP transparent tables (BSEG, ACDOCA, MSEG, EKKO, EKPO...)
 * 5. Hardcoded company code / plant / org literals inside WHERE or IF
 */
export function scanDeepAbapRisks(
  stmts: XrayParsedStatement[],
  stmtUnitIds: Array<string | undefined>,
  calls: AbapCallDetail[],
  writes: AbapWriteDetail[],
  hardcodes: AbapHardcodeItem[],
): AbapDeepRiskFlag[] {
  const risks: AbapDeepRiskFlag[] = [];
  let seq = 0;

  // Track sorted tables and non-empty checked tables per execution order
  const sortedTables = new Set<string>();
  const checkedNotEmptyTables = new Set<string>();

  for (let i = 0; i < stmts.length; i++) {
    const st = stmts[i];
    const t = st.text;
    const unitId = stmtUnitIds[i];

    // Track SORT <itab>
    const mSort = /^SORT\s+([A-Za-z0-9_\->\/]+)/i.exec(t);
    if (mSort) {
      sortedTables.add(mSort[1].toUpperCase());
      continue;
    }

    // Track IF <itab> IS NOT INITIAL / IF NOT <itab>[] IS INITIAL / CHECK <itab> IS NOT INITIAL
    const mNotInit =
      /^(?:IF|ELSEIF|CHECK)\s+(?:NOT\s+)?([A-Za-z0-9_\->\/]+)(?:\[\])?\s+IS\s+NOT\s+INITIAL\b/i.exec(t) ||
      /^(?:IF|ELSEIF|CHECK)\s+NOT\s+([A-Za-z0-9_\->\/]+)(?:\[\])?\s+IS\s+INITIAL\b/i.exec(t) ||
      /^(?:IF|ELSEIF|CHECK)\s+lines\s*\(\s*([A-Za-z0-9_\->\/]+)\s*\)\s*(?:>|GT|<>|NE)\s*0/i.exec(t);
    if (mNotInit) {
      checkedNotEmptyTables.add(mNotInit[1].toUpperCase());
    }

    // 1. READ TABLE ... BINARY SEARCH without prior SORT
    const mBin = /^READ\s+TABLE\s+([A-Za-z0-9_\->\/]+)\b.*\bBINARY\s+SEARCH\b/i.exec(t);
    if (mBin) {
      const tab = mBin[1].toUpperCase();
      if (!sortedTables.has(tab)) {
        risks.push({
          id: `drisk-${++seq}`,
          severity: 'err',
          rule: 'BINARY_SEARCH_NO_SORT',
          title: `BINARY SEARCH 缺少前置 SORT：${tab}`,
          detail: `第 ${st.startLine} 行对内表 ${tab} 使用 BINARY SEARCH 二分查找，但上文未检测到对应键的 SORT 语句，乱序时会导致偶发查不到数据。`,
          line: st.startLine,
          unitId,
        });
      }
    }

    // 2. FOR ALL ENTRIES IN without prior IS NOT INITIAL guard
    if (/^SELECT\b/i.test(t) && /\bFOR\s+ALL\s+ENTRIES\s+IN\b/i.test(t)) {
      const mFae = /\bFOR\s+ALL\s+ENTRIES\s+IN\s+@?([A-Za-z0-9_\->\/]+)/i.exec(t);
      if (mFae) {
        const drv = mFae[1].toUpperCase();
        if (!checkedNotEmptyTables.has(drv)) {
          risks.push({
            id: `drisk-${++seq}`,
            severity: 'err',
            rule: 'FAE_NO_EMPTY_CHECK',
            title: `FOR ALL ENTRIES 未判空：${drv}`,
            detail: `第 ${st.startLine} 行使用 FOR ALL ENTRIES IN ${drv}，但未检测到前置 IF ${drv} IS NOT INITIAL 判断；驱动内表为空时会全表扫描拖死数据库。`,
            line: st.startLine,
            unitId,
          });
        }
      }
    }

    // 3. SELECT * INTO TABLE on large SAP standard table
    if (/^SELECT\s+\*\s+FROM\s+([A-Za-z0-9_\/]+)\b.*\bINTO\s+(?:CORRESPONDING\s+FIELDS\s+OF\s+)?TABLE\b/i.test(t)) {
      const tbl = /^SELECT\s+\*\s+FROM\s+([A-Za-z0-9_\/]+)/i.exec(t)?.[1]?.toUpperCase() || '';
      if (LARGE_SAP_TABLES.has(tbl)) {
        risks.push({
          id: `drisk-${++seq}`,
          severity: 'warn',
          rule: 'SELECT_STAR_LARGE_TABLE',
          title: `大表全字段查询：SELECT * FROM ${tbl}`,
          detail: `第 ${st.startLine} 行对大表 ${tbl} 使用 SELECT * 批量拉取全字段，建议改为按需列出字段以降低内存与网络开销。`,
          line: st.startLine,
          unitId,
        });
      }
    }
  }

  // 4. BAPI call without error check when program also calls BAPI_TRANSACTION_COMMIT
  const hasCommit = calls.some((c) => c.targetName === 'BAPI_TRANSACTION_COMMIT');
  for (const c of calls) {
    if (c.callKind === 'BAPI' && !c.hasErrorCheck && hasCommit && !/^BAPI_TRANSACTION_/i.test(c.targetName)) {
      risks.push({
        id: `drisk-${++seq}`,
        severity: 'warn',
        rule: 'BAPI_COMMIT_NO_CHECK',
        title: `BAPI 未检返回风险：${c.targetName}`,
        detail: `第 ${c.startLine} 行调用 ${c.targetName} 后未检测到紧邻的 sy-subrc 或 RETURN 报错检查，直接 COMMIT 可能造成静默失败或脏数据。`,
        line: c.startLine,
        unitId: c.unitId,
      });
    }
  }

  // 5. DB Write without COMMIT WORK in program
  const firstUncommittedWrite = writes.find((w) => !w.hasCommitAfter);
  if (firstUncommittedWrite) {
    risks.push({
      id: `drisk-${++seq}`,
      severity: 'warn',
      rule: 'WRITE_NO_COMMIT',
      title: `写库未见 COMMIT：${firstUncommittedWrite.op} ${firstUncommittedWrite.table}`,
      detail: `第 ${firstUncommittedWrite.startLine} 行执行 ${firstUncommittedWrite.op} ${firstUncommittedWrite.table}，但在当前代码中未检测到 COMMIT WORK（若由外部调用方统一提交可忽略）。`,
      line: firstUncommittedWrite.startLine,
      unitId: firstUncommittedWrite.unitId,
    });
  }

  // 6. Hardcoded org unit literal in WHERE / BRANCH
  const orgHcs = hardcodes.filter((h) => h.isOrgCritical && (h.context === 'WHERE' || h.context === 'BRANCH'));
  if (orgHcs.length > 0) {
    const sample = orgHcs.slice(0, 2).map((h) => `L${h.line} ${h.snippet}`).join(' ; ');
    risks.push({
      id: `drisk-${++seq}`,
      severity: 'warn',
      rule: 'HARDCODED_ORG_LITERAL',
      title: `硬编码组织/业务值 (${orgHcs.length} 处)`,
      detail: `检测到硬编码条件（${sample}${orgHcs.length > 2 ? ' 等' : ''}），跨公司代码或工厂推广时易漏改，建议改走 TVARVC 或自定义配置表。`,
      line: orgHcs[0].line,
    });
  }

  return risks;
}

/**
 * Traces the end-to-end lifecycle of a single business field or variable name
 * across the entire ABAP program (Source -> Condition/Transform -> Output/Call -> Error).
 */
export function traceAbapFieldLineage(
  sourceText: string,
  graphMeta: {
    units: Array<{ id: string; name: string; startLine: number; endLine: number }>;
    nodes: Array<{ id: string; lane: string; kind: string; title: string; startLine: number; endLine: number; tables?: string[] }>;
    queries: Array<{ startLine: number; endLine: number; table: string; fields: string[]; intoTarget?: string; whereClause?: string }>;
    calls: AbapCallDetail[];
    writes: AbapWriteDetail[];
    errors: AbapErrorExitDetail[];
  },
  rawFieldName: string,
): AbapFieldLineageResult {
  const field = rawFieldName.trim().toUpperCase();
  if (!field) {
    return { field: '', steps: [], relatedTables: [], relatedCalls: [], matchedNodeIds: [], suggestedNextFields: [] };
  }

  const lines = (sourceText || '').split(/\r?\n/);
  const fieldRe = new RegExp(`(?:^|[^A-Za-z0-9_])${escapeRegExp(field)}(?:$|[^A-Za-z0-9_])`, 'i');
  // Also match component form e.g. `ls_partner-idnumber` when user searches `IDNUMBER`
  const compRe = new RegExp(`(?:-|~)${escapeRegExp(field)}\\b`, 'i');

  const steps: AbapFieldLineageStep[] = [];
  const relatedTables = new Set<string>();
  const relatedCalls = new Set<string>();
  const matchedNodeIds = new Set<string>();
  const coOccurring = new Map<string, number>();

  const findUnitForLine = (ln: number) =>
    graphMeta.units.find((u) => ln >= u.startLine && ln <= u.endLine);

  const findNodesForLine = (ln: number) =>
    graphMeta.nodes.filter((n) => n.lane === 'center' && ln >= n.startLine && ln <= n.endLine);

  // 1. Check queries that fetch or filter on this field
  for (const q of graphMeta.queries) {
    const hitsField =
      q.fields.some((f) => f === field) ||
      (q.intoTarget && q.intoTarget.toUpperCase().includes(field)) ||
      (q.whereClause && (fieldRe.test(q.whereClause) || compRe.test(q.whereClause)));
    if (hitsField) {
      relatedTables.add(q.table);
      for (const n of graphMeta.nodes) {
        if (n.kind === 'table_read' && n.title === q.table) matchedNodeIds.add(n.id);
        if (n.lane === 'center' && n.startLine === q.startLine) matchedNodeIds.add(n.id);
      }
      const u = findUnitForLine(q.startLine);
      if (u) matchedNodeIds.add(`macro-${u.id}`);
      const isFetched = q.fields.includes(field) || (q.intoTarget && q.intoTarget.toUpperCase() === field);
      steps.push({
        line: q.startLine,
        stage: isFetched ? 'source' : 'condition',
        stageLabel: isFetched ? '取数来源' : '查表条件',
        unitId: u?.id,
        unitName: u?.name,
        table: q.table,
        summary: isFetched
          ? `从 ${q.table} 读取${q.intoTarget ? ` → ${q.intoTarget}` : ''}`
          : `作为 ${q.table} WHERE 过滤条件`,
      });
    }
  }

  // 2. Check outbound calls passing or receiving this field
  for (const c of graphMeta.calls) {
    const allBindings = [...c.exporting, ...c.importing, ...c.changing, ...c.tables];
    const hitBinding = allBindings.find(
      (b) =>
        b.param === field ||
        fieldRe.test(b.value) ||
        compRe.test(b.value),
    );
    if (hitBinding) {
      relatedCalls.add(c.targetName);
      for (const n of graphMeta.nodes) {
        if (n.kind === 'bapi_out' && n.title === c.targetName) matchedNodeIds.add(n.id);
        if (n.lane === 'center' && n.startLine === c.startLine) matchedNodeIds.add(n.id);
      }
      if (c.unitId) matchedNodeIds.add(`macro-${c.unitId}`);
      const isInbound = hitBinding.direction === 'IMPORTING';
      steps.push({
        line: c.startLine,
        stage: isInbound ? 'source' : 'output',
        stageLabel: isInbound ? '接口回传' : '传出接口',
        unitId: c.unitId,
        unitName: c.unitName,
        callTarget: c.targetName,
        summary: `${c.targetName} (${hitBinding.direction} ${hitBinding.param} = ${hitBinding.value})`,
      });
    }
  }

  // 3. Check DB writes referencing this field
  for (const w of graphMeta.writes) {
    const hit =
      (w.sourceVar && fieldRe.test(w.sourceVar)) ||
      (w.setClause && (fieldRe.test(w.setClause) || compRe.test(w.setClause))) ||
      (w.whereClause && (fieldRe.test(w.whereClause) || compRe.test(w.whereClause)));
    if (hit) {
      relatedTables.add(w.table);
      for (const n of graphMeta.nodes) {
        if (n.kind === 'table_write' && n.title === w.table) matchedNodeIds.add(n.id);
      }
      if (w.unitId) matchedNodeIds.add(`macro-${w.unitId}`);
      steps.push({
        line: w.startLine,
        stage: 'output',
        stageLabel: '写库落盘',
        unitId: w.unitId,
        unitName: w.unitName,
        table: w.table,
        summary: `${w.op} ${w.table}${w.sourceVar ? ` FROM ${w.sourceVar}` : ''}`,
      });
    }
  }

  // 4. Scan raw lines for assignments, IF/CHECK branches, READ TABLE, LOOP, error exits
  const existingLines = new Set(steps.map((s) => s.line));
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (raw.startsWith('*')) continue;
    const code = raw.split('"')[0].trim();
    if (!code) continue;
    if (!fieldRe.test(code) && !compRe.test(code)) continue;

    const lineNo = i + 1;
    // Collect co-occurring field/variable tokens for smart drill suggestions
    const symRe = /\b([A-Za-z][A-Za-z0-9_]{2,28})\b/g;
    let sm: RegExpExecArray | null;
    while ((sm = symRe.exec(code)) !== null) {
      const tok = sm[1].toUpperCase();
      if (tok !== field && /^(?:[LGEIC][SVWT]_|[A-Z]{4,})/.test(tok) && !/^(?:SELECT|SINGLE|FROM|WHERE|INTO|TABLE|DATA|ENDIF|ELSE|LOOP|READ|WITH|BINARY|SEARCH|CALL|FUNCTION|PERFORM|APPEND|CLEAR|CHECK|INITIAL|RETURN|MESSAGE)$/.test(tok)) {
        coOccurring.set(tok, (coOccurring.get(tok) ?? 0) + 1);
      }
    }

    if (existingLines.has(lineNo)) continue;
    if (/^(?:DATA|TYPES|CONSTANTS|FIELD-SYMBOLS|PARAMETERS|SELECT-OPTIONS)\b/i.test(code)) continue;

    const u = findUnitForLine(lineNo);
    if (u) matchedNodeIds.add(`macro-${u.id}`);
    for (const cn of findNodesForLine(lineNo)) matchedNodeIds.add(cn.id);

    let stage: AbapFieldLineageStep['stage'] = 'transform';
    let stageLabel = '赋值/加工';
    if (/^(?:IF|ELSEIF|CASE|WHEN|CHECK)\b/i.test(code)) {
      stage = 'condition';
      stageLabel = '条件判断';
    } else if (/^(?:MESSAGE|RAISE)\b/i.test(code) || /=\s*'[EAX]'/i.test(code)) {
      stage = 'error';
      stageLabel = '异常报错';
      for (const n of graphMeta.nodes) {
        if (n.kind === 'error_out' && Math.abs(n.startLine - lineNo) <= 3) matchedNodeIds.add(n.id);
      }
    } else if (/^(?:LOOP|READ\s+TABLE)\b/i.test(code)) {
      stage = 'condition';
      stageLabel = '内表检索';
    }

    steps.push({
      line: lineNo,
      stage,
      stageLabel,
      unitId: u?.id,
      unitName: u?.name,
      summary: code.length > 74 ? `${code.slice(0, 72)}…` : code,
    });
    if (steps.length >= 40) break;
  }

  steps.sort((a, b) => a.line - b.line);
  const suggestedNextFields = [...coOccurring.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([k]) => k);

  return {
    field,
    steps,
    relatedTables: [...relatedTables],
    relatedCalls: [...relatedCalls],
    matchedNodeIds: [...matchedNodeIds],
    suggestedNextFields,
  };
}
