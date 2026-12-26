import type { SapProgramTextPool } from './types.ts';

export interface AbapSelItem {
  id: string;
  kind: 'parameter' | 'select_option' | 'radio' | 'checkbox' | 'listbox' | 'comment' | 'button' | 'uline' | 'skip';
  name: string;
  label: string;
  labelRef?: string;
  hasInlineComment?: boolean;
  typeRef?: string;
  defaultVal?: string;
  obligatory?: boolean;
  noDisplay?: boolean;
  noIntervals?: boolean;
  noExtension?: boolean;
  radioGroup?: string;
  modifId?: string;
  userCommand?: string;
  inlineRowId?: string;
  startLine: number;
  endLine: number;
}

export interface AbapSelBlock {
  id: string;
  title: string;
  titleRef?: string;
  framed: boolean;
  startLine: number;
  endLine: number;
  items: AbapSelItem[];
}

export interface AbapSelectionScreenModel {
  blocks: AbapSelBlock[];
  totalControls: number;
  radioGroups: string[];
  modifIds: string[];
}

export interface AbapDataField {
  name: string;
  typeRef: string;
  comment?: string;
  line: number;
}

export interface AbapTypeStruct {
  id: string;
  name: string;
  comment?: string;
  startLine: number;
  endLine: number;
  fields: AbapDataField[];
  referencedTables: string[];
  includedTypes: string[];
}

export interface AbapGlobalVar {
  id: string;
  name: string;
  kind: 'itab' | 'struct' | 'object' | 'scalar' | 'range' | 'fs';
  typeRef: string;
  linkedTypeName?: string;
  linkedTable?: string;
  comment?: string;
  line: number;
}

export interface AbapConstantItem {
  id: string;
  name: string;
  typeRef?: string;
  value?: string;
  comment?: string;
  line: number;
}

export interface AbapDataModel {
  tables: Array<{ name: string; subtitle: string; line: number; refCount: number }>;
  classes: Array<{ name: string; line: number }>;
  types: AbapTypeStruct[];
  globals: AbapGlobalVar[];
  constants: AbapConstantItem[];
  totalItems: number;
}

const KNOWN_TABLE_HINTS: Record<string, string> = {
  EKKO: '采购订单抬头',
  EKPO: '采购订单行项目',
  EKBE: '采购订单历史',
  EBAN: '采购申请',
  MSEG: '物料凭证行项目',
  MKPF: '物料凭证抬头',
  MATDOC: 'S/4 物料凭证',
  RBKP: '发票凭证抬头',
  RSEG: '发票凭证行项目',
  BKPF: '会计凭证抬头',
  BSEG: '会计凭证行项目',
  ACDOCA: '通用日记账',
  VBAK: '销售订单抬头',
  VBAP: '销售订单行项目',
  LIKP: '交货单抬头',
  LIPS: '交货单行项目',
  VBRK: '开票凭证抬头',
  VBRP: '开票凭证行项目',
  MARA: '物料通用主数据',
  MARC: '物料工厂视图',
  MARD: '物料库存视图',
  MAKT: '物料短文本',
  MARM: '物料计量单位',
  MBEW: '物料评估视图',
  MVKE: '物料销售视图',
  MLAN: '物料税务分类',
  QMAT: '物料检验设置',
  MDMA: '物料 MRP 范围',
  MARV: '物料账期控制',
  LFA1: '供应商通用主数据',
  LFB1: '供应商公司代码视图',
  KNA1: '客户通用主数据',
  KNB1: '客户公司代码视图',
  T001: '公司代码',
  T001B: '财务过账期间',
  T001W: '工厂主数据',
  T100: '系统消息表',
  SSCRFIELDS: '选择屏幕功能键',
};

const BUILTIN_ABAP_TYPES = new Set([
  'C',
  'N',
  'I',
  'P',
  'F',
  'D',
  'T',
  'X',
  'STRING',
  'XSTRING',
  'INT1',
  'INT2',
  'INT4',
  'INT8',
  'DECFLOAT16',
  'DECFLOAT34',
  'ABAP_BOOL',
  'CHAR1',
  'CHAR2',
  'CHAR4',
  'CHAR10',
  'CHAR20',
  'CHAR30',
  'CHAR40',
  'CHAR50',
  'CHAR100',
  'CHAR255',
  'FLAG',
  'XFELD',
  'SY-DATUM',
  'SY-UZEIT',
  'SY-UNAME',
  'SY-LANGU',
  'SY-MANDT',
  'SY-SUBRC',
  'SY-TCODE',
  'SY-REPID',
  'RLGRAP-FILENAME',
  'LOCALFILE',
  'IBIPPARMS-PATH',
]);

interface RawDeclStmt {
  text: string;
  startLine: number;
  endLine: number;
  comment?: string;
}

function cleanCommentText(raw?: string): string | undefined {
  if (!raw) return undefined;
  const c = raw
    .replace(/^[*"]+\s*/, '')
    .replace(/^&\s*/, '')
    .replace(/^[-=─━*_+~#\s]+/, '')
    .replace(/[-=─━*_+~#\s]+$/, '')
    .trim();
  if (!c || /^[&*=─━\-_+~#\\/.\s]+$/.test(c)) return undefined;
  if (/^(?:Include|Report|Form|Types?|Data|Selection-Screen)\s+[A-Za-z0-9_\/-]+$/i.test(c)) {
    return undefined;
  }
  return c.slice(0, 64);
}

function splitCodeAndComment(line: string): { code: string; comment?: string } {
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
      return {
        code: line.slice(0, i),
        comment: cleanCommentText(line.slice(i + 1)),
      };
    }
  }
  return { code: line };
}

/**
 * Splits ABAP source into statements, expanding colon-chained declarations
 * like `PARAMETERS: p1 TYPE ..., p2 AS CHECKBOX.` into individual statements
 * while keeping accurate per-item line numbers and inline comments!
 */
function parseDeclarativeStatements(source: string): RawDeclStmt[] {
  const lines = (source || '').split(/\r?\n/);
  const result: RawDeclStmt[] = [];

  let chainHead = '';
  let buf = '';
  let stmtStart = 0;
  let pendingComment: string | undefined;
  let stmtComment: string | undefined;

  const pushPiece = (rawText: string, sLine: number, eLine: number, hint?: string) => {
    const cleaned = rawText.replace(/\s+/g, ' ').trim();
    if (!cleaned) return;
    const full = chainHead ? `${chainHead} ${cleaned}` : cleaned;
    result.push({
      text: full.replace(/\s+/g, ' ').trim(),
      startLine: sLine,
      endLine: eLine,
      ...(hint ? { comment: hint } : {}),
    });
  };

  for (let i = 0; i < lines.length; i += 1) {
    const lineNo = i + 1;
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      if (!buf.trim() && !chainHead) pendingComment = undefined;
      continue;
    }
    if (raw.startsWith('*') || trimmed.startsWith('"')) {
      const c = cleanCommentText(trimmed);
      if (c) pendingComment = c;
      continue;
    }

    const { code, comment } = splitCodeAndComment(raw);
    if (!code.trim()) {
      if (comment) pendingComment = comment;
      continue;
    }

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
      if (!inSingle && !inTpl && ch === ':' && !chainHead) {
        const headPart = (buf + ' ' + code.slice(segStart, j)).replace(/\s+/g, ' ').trim();
        chainHead = headPart;
        buf = '';
        stmtStart = lineNo;
        stmtComment = comment || pendingComment;
        pendingComment = undefined;
        segStart = j + 1;
        continue;
      }
      if (!inSingle && !inTpl && ch === ',' && chainHead) {
        const piece = code.slice(segStart, j);
        if (!buf.trim()) {
          stmtStart = lineNo;
          stmtComment = comment || pendingComment;
          pendingComment = undefined;
        }
        buf += ' ' + piece;
        pushPiece(buf, stmtStart, lineNo, comment || stmtComment);
        buf = '';
        stmtComment = undefined;
        segStart = j + 1;
        continue;
      }
      if (!inSingle && !inTpl && ch === '.') {
        const piece = code.slice(segStart, j);
        if (!buf.trim()) {
          stmtStart = lineNo;
          stmtComment = comment || pendingComment;
          pendingComment = undefined;
        }
        buf += ' ' + piece;
        pushPiece(buf, stmtStart, lineNo, comment || stmtComment);
        buf = '';
        chainHead = '';
        stmtComment = undefined;
        segStart = j + 1;
      }
    }

    const tail = code.slice(segStart);
    if (tail.trim()) {
      if (!buf.trim()) {
        stmtStart = lineNo;
        stmtComment = comment || pendingComment;
        pendingComment = undefined;
      } else if (comment && !stmtComment) {
        stmtComment = comment;
      }
      buf += ' ' + tail;
    }
  }

  if (buf.trim()) {
    pushPiece(buf, stmtStart || lines.length, lines.length, stmtComment);
  }
  return result;
}

function extractQuotedDefault(stmt: string): string | undefined {
  const m = /\bDEFAULT\s+(?:'([^']*)'|([A-Za-z0-9_\-]+))/i.exec(stmt);
  if (!m) return undefined;
  const val = m[1] !== undefined ? m[1] : m[2];
  if (val.toUpperCase() === 'ABAP_TRUE') return 'X';
  if (val.toUpperCase() === 'ABAP_FALSE' || val.toUpperCase() === 'SPACE') return '';
  return val;
}

function extractTableNameFromTypeRef(typeRef: string): string | undefined {
  const clean = typeRef.trim().toUpperCase().replace(/^REF\s+TO\s+/, '');
  if (!clean || BUILTIN_ABAP_TYPES.has(clean)) return undefined;
  if (clean.includes('-')) {
    const tbl = clean.split('-')[0].trim();
    if (tbl && tbl !== 'SY' && tbl !== 'SYST' && tbl !== 'ABAP' && !tbl.startsWith('TY_') && !tbl.startsWith('G_')) {
      return tbl;
    }
  }
  return undefined;
}

/**
 * Parses SAP Selection-Screen declarations (`SELECTION-SCREEN`, `PARAMETERS`, `SELECT-OPTIONS`)
 * into a structured interactive UI model that can be rendered as a live SAP GUI selection screen.
 */
export function analyzeAbapSelectionScreen(sourceText: string): AbapSelectionScreenModel {
  const stmts = parseDeclarativeStatements(sourceText);
  const blocks: AbapSelBlock[] = [];
  const radioGroups = new Set<string>();
  const modifIds = new Set<string>();

  let currentBlock: AbapSelBlock | null = null;
  let currentLineRowId: string | undefined;
  let seq = 0;

  const ensureDefaultBlock = (line: number): AbapSelBlock => {
    if (currentBlock) return currentBlock;
    const b: AbapSelBlock = {
      id: `blk-${++seq}`,
      title: '选择条件',
      framed: true,
      startLine: line,
      endLine: line,
      items: [],
    };
    blocks.push(b);
    currentBlock = b;
    return b;
  };

  for (const st of stmts) {
    const t = st.text;

    // SELECTION-SCREEN BEGIN OF BLOCK
    const mBlkStart = /^SELECTION-SCREEN\s+BEGIN\s+OF\s+BLOCK\s+([A-Za-z0-9_]+)/i.exec(t);
    if (mBlkStart) {
      const blkId = mBlkStart[1].toUpperCase();
      const titleRef = /\bTITLE\s+([A-Za-z0-9_\-]+)/i.exec(t)?.[1]?.toUpperCase();
      const framed = /\bWITH\s+FRAME\b/i.test(t);
      const b: AbapSelBlock = {
        id: `blk-${++seq}`,
        title: st.comment || (titleRef ? `${blkId} (${titleRef})` : `区块 ${blkId}`),
        ...(titleRef ? { titleRef } : {}),
        framed,
        startLine: st.startLine,
        endLine: st.endLine,
        items: [],
      };
      blocks.push(b);
      currentBlock = b;
      continue;
    }

    if (/^SELECTION-SCREEN\s+END\s+OF\s+BLOCK\b/i.test(t)) {
      if (currentBlock) currentBlock.endLine = st.endLine;
      currentBlock = null;
      continue;
    }

    if (/^SELECTION-SCREEN\s+BEGIN\s+OF\s+LINE\b/i.test(t)) {
      currentLineRowId = `row-${++seq}`;
      continue;
    }

    if (/^SELECTION-SCREEN\s+END\s+OF\s+LINE\b/i.test(t)) {
      currentLineRowId = undefined;
      continue;
    }

    if (/^SELECTION-SCREEN\s+ULINE\b/i.test(t)) {
      const blk = ensureDefaultBlock(st.startLine);
      blk.endLine = st.endLine;
      blk.items.push({
        id: `sel-${++seq}`,
        kind: 'uline',
        name: 'ULINE',
        label: '',
        startLine: st.startLine,
        endLine: st.endLine,
      });
      continue;
    }

    if (/^SELECTION-SCREEN\s+SKIP\b/i.test(t)) {
      const blk = ensureDefaultBlock(st.startLine);
      blk.endLine = st.endLine;
      blk.items.push({
        id: `sel-${++seq}`,
        kind: 'skip',
        name: 'SKIP',
        label: '',
        startLine: st.startLine,
        endLine: st.endLine,
      });
      continue;
    }

    const mBtn = /^SELECTION-SCREEN\s+PUSHBUTTON\s+[^\s]+\s+([A-Za-z0-9_\-]+)\s+USER-COMMAND\s+([A-Za-z0-9_]+)/i.exec(t);
    if (mBtn) {
      const blk = ensureDefaultBlock(st.startLine);
      blk.endLine = st.endLine;
      const modif = /\bMODIF\s+ID\s+([A-Za-z0-9_]+)/i.exec(t)?.[1]?.toUpperCase();
      if (modif) modifIds.add(modif);
      blk.items.push({
        id: `sel-${++seq}`,
        kind: 'button',
        name: mBtn[2].toUpperCase(),
        label: st.comment || mBtn[1].toUpperCase(),
        labelRef: mBtn[1].toUpperCase(),
        hasInlineComment: Boolean(st.comment),
        userCommand: mBtn[2].toUpperCase(),
        ...(modif ? { modifId: modif } : {}),
        ...(currentLineRowId ? { inlineRowId: currentLineRowId } : {}),
        startLine: st.startLine,
        endLine: st.endLine,
      });
      continue;
    }

    const mComm = /^SELECTION-SCREEN\s+COMMENT\s+[^\s]+\s+([A-Za-z0-9_\-]+)/i.exec(t);
    if (mComm) {
      const blk = ensureDefaultBlock(st.startLine);
      blk.endLine = st.endLine;
      const modif = /\bMODIF\s+ID\s+([A-Za-z0-9_]+)/i.exec(t)?.[1]?.toUpperCase();
      if (modif) modifIds.add(modif);
      blk.items.push({
        id: `sel-${++seq}`,
        kind: 'comment',
        name: mComm[1].toUpperCase(),
        label: st.comment || mComm[1].toUpperCase(),
        labelRef: mComm[1].toUpperCase(),
        hasInlineComment: Boolean(st.comment),
        ...(modif ? { modifId: modif } : {}),
        ...(currentLineRowId ? { inlineRowId: currentLineRowId } : {}),
        startLine: st.startLine,
        endLine: st.endLine,
      });
      continue;
    }

    // PARAMETERS
    const mParam = /^PARAMETERS?\s+([A-Za-z0-9_\/]+)\b/i.exec(t);
    if (mParam) {
      const blk = ensureDefaultBlock(st.startLine);
      blk.endLine = st.endLine;
      const name = mParam[1].toUpperCase();
      const radioGroup = /\bRADIOBUTTON\s+GROUP\s+([A-Za-z0-9_]+)/i.exec(t)?.[1]?.toUpperCase();
      const isCheckbox = /\bAS\s+CHECKBOX\b/i.test(t);
      const isListbox = /\bAS\s+LISTBOX\b/i.test(t);
      const typeRef = /\b(?:TYPE|LIKE)\s+([A-Za-z0-9_\-\/]+)/i.exec(t)?.[1]?.toUpperCase();
      const modifId = /\bMODIF\s+ID\s+([A-Za-z0-9_]+)/i.exec(t)?.[1]?.toUpperCase();
      const userCommand = /\bUSER-COMMAND\s+([A-Za-z0-9_]+)/i.exec(t)?.[1]?.toUpperCase();
      const defaultVal = extractQuotedDefault(t);
      if (radioGroup) radioGroups.add(radioGroup);
      if (modifId) modifIds.add(modifId);

      blk.items.push({
        id: `sel-${++seq}`,
        kind: radioGroup ? 'radio' : isCheckbox ? 'checkbox' : isListbox ? 'listbox' : 'parameter',
        name,
        label: st.comment || name,
        hasInlineComment: Boolean(st.comment),
        ...(typeRef ? { typeRef } : {}),
        ...(defaultVal !== undefined ? { defaultVal } : {}),
        obligatory: /\bOBLIGATORY\b/i.test(t),
        noDisplay: /\bNO-DISPLAY\b/i.test(t),
        ...(radioGroup ? { radioGroup } : {}),
        ...(modifId ? { modifId } : {}),
        ...(userCommand ? { userCommand } : {}),
        ...(currentLineRowId ? { inlineRowId: currentLineRowId } : {}),
        startLine: st.startLine,
        endLine: st.endLine,
      });
      continue;
    }

    // SELECT-OPTIONS
    const mSel = /^SELECT-OPTIONS?\s+([A-Za-z0-9_\/]+)\s+FOR\s+([A-Za-z0-9_\-\/]+)/i.exec(t);
    if (mSel) {
      const blk = ensureDefaultBlock(st.startLine);
      blk.endLine = st.endLine;
      const name = mSel[1].toUpperCase();
      const typeRef = mSel[2].toUpperCase();
      const modifId = /\bMODIF\s+ID\s+([A-Za-z0-9_]+)/i.exec(t)?.[1]?.toUpperCase();
      const defaultVal = extractQuotedDefault(t);
      if (modifId) modifIds.add(modifId);

      blk.items.push({
        id: `sel-${++seq}`,
        kind: 'select_option',
        name,
        label: st.comment || name,
        hasInlineComment: Boolean(st.comment),
        typeRef,
        ...(defaultVal !== undefined ? { defaultVal } : {}),
        obligatory: /\bOBLIGATORY\b/i.test(t),
        noDisplay: /\bNO-DISPLAY\b/i.test(t),
        noIntervals: /\bNO\s+INTERVALS\b/i.test(t),
        noExtension: /\bNO-EXTENSION\b/i.test(t),
        ...(modifId ? { modifId } : {}),
        ...(currentLineRowId ? { inlineRowId: currentLineRowId } : {}),
        startLine: st.startLine,
        endLine: st.endLine,
      });
      continue;
    }
  }

  const nonEmptyBlocks = blocks.filter((b) => b.items.length > 0);
  const totalControls = nonEmptyBlocks.reduce(
    (sum, b) => sum + b.items.filter((it) => it.kind !== 'uline' && it.kind !== 'skip').length,
    0,
  );

  return {
    blocks: nonEmptyBlocks,
    totalControls,
    radioGroups: [...radioGroups],
    modifIds: [...modifIds],
  };
}

function resolveTextSymbol(ref: string | undefined, symbols: Record<string, string>): string | undefined {
  if (!ref) return undefined;
  const up = ref.trim().toUpperCase();
  const key = up.startsWith('TEXT-') ? up.slice(5) : up;
  const val = symbols[key];
  return val && val.trim() ? val.trim() : undefined;
}

/**
 * Overlays real SAP Program Text Pool (SE38 Selection Texts + Text Symbols) and DDIC field labels
 * onto a parsed Selection-Screen model so labels match what SAP GUI F8 actually displays.
 */
export function applyProgramTextPoolToSelectionScreen(
  model: AbapSelectionScreenModel,
  pool: SapProgramTextPool | null | undefined,
): AbapSelectionScreenModel {
  if (!pool) return model;
  const selections = pool.selections ?? {};
  const symbols = pool.symbols ?? {};
  const ddicLabels = pool.ddicLabels ?? {};

  return {
    ...model,
    blocks: model.blocks.map((blk) => {
      const resolvedTitle = resolveTextSymbol(blk.titleRef, symbols);
      return {
        ...blk,
        title: resolvedTitle || blk.title,
        items: blk.items.map((it) => {
          if (it.kind === 'uline' || it.kind === 'skip') return it;
          if (it.kind === 'button' || it.kind === 'comment') {
            const symTxt = resolveTextSymbol(it.labelRef || it.name, symbols);
            return symTxt ? { ...it, label: symTxt } : it;
          }
          const selTxt = selections[it.name.toUpperCase()];
          if (selTxt && selTxt.trim()) {
            return { ...it, label: selTxt.trim() };
          }
          if (it.typeRef) {
            const ddicTxt = ddicLabels[it.typeRef.toUpperCase()];
            if (ddicTxt && ddicTxt.trim()) {
              return { ...it, label: ddicTxt.trim() };
            }
          }
          return it;
        }),
      };
    }),
  };
}

/**
 * Parses declarative ABAP `*_TOP` definitions (`TABLES`, `TYPES: BEGIN OF`, `DATA`, `CONSTANTS`,
 * `FIELD-SYMBOLS`, `RANGES`) into a structured 3-column Data Architecture & Type-Lineage model.
 */
export function analyzeAbapDataModel(sourceText: string): AbapDataModel {
  const stmts = parseDeclarativeStatements(sourceText);

  const tableMap = new Map<string, { name: string; subtitle: string; line: number; refCount: number }>();
  const classMap = new Map<string, { name: string; line: number }>();
  const types: AbapTypeStruct[] = [];
  const globals: AbapGlobalVar[] = [];
  const constants: AbapConstantItem[] = [];

  const registerTable = (tbl: string, line: number) => {
    const clean = tbl.trim().toUpperCase();
    if (!clean || clean.length < 2 || BUILTIN_ABAP_TYPES.has(clean)) return;
    if (/^(?:TY_|LT_|GT_|LS_|GS_|LV_|GV_|C_|CNS_|IV_|EV_|IS_|ES_)/i.test(clean)) return;
    const prev = tableMap.get(clean);
    if (prev) {
      prev.refCount += 1;
    } else {
      tableMap.set(clean, {
        name: clean,
        subtitle: KNOWN_TABLE_HINTS[clean] || (/^(?:Z|Y)/i.test(clean) ? '自定义 Z* 表' : 'SAP 表 / 结构'),
        line,
        refCount: 1,
      });
    }
  };

  let activeStruct: AbapTypeStruct | null = null;
  let seq = 0;

  for (const st of stmts) {
    const t = st.text;

    // TABLES: ekko, ekpo.
    const mTables = /^TABLES\s+([A-Za-z0-9_\/]+)/i.exec(t);
    if (mTables) {
      registerTable(mTables[1], st.startLine);
      continue;
    }

    // TYPES BEGIN OF <name>
    const mBeginType = /^TYPES?\s+BEGIN\s+OF\s+([A-Za-z0-9_\/]+)/i.exec(t);
    if (mBeginType) {
      activeStruct = {
        id: `ty-${++seq}`,
        name: mBeginType[1].toUpperCase(),
        ...(st.comment ? { comment: st.comment } : {}),
        startLine: st.startLine,
        endLine: st.endLine,
        fields: [],
        referencedTables: [],
        includedTypes: [],
      };
      types.push(activeStruct);
      continue;
    }

    // TYPES END OF <name>
    if (/^TYPES?\s+END\s+OF\b/i.test(t)) {
      if (activeStruct) activeStruct.endLine = st.endLine;
      activeStruct = null;
      continue;
    }

    // Inside TYPES: BEGIN OF ... END OF
    if (activeStruct) {
      const mInc = /^TYPES?\s+INCLUDE\s+(?:TYPE|STRUCTURE)\s+([A-Za-z0-9_\/]+)/i.exec(t);
      if (mInc) {
        const incName = mInc[1].toUpperCase();
        if (!activeStruct.includedTypes.includes(incName)) activeStruct.includedTypes.push(incName);
        if (!incName.startsWith('TY_')) {
          registerTable(incName, st.startLine);
          if (!activeStruct.referencedTables.includes(incName)) activeStruct.referencedTables.push(incName);
        }
        activeStruct.fields.push({
          name: `INCLUDE ${incName}`,
          typeRef: incName,
          ...(st.comment ? { comment: st.comment } : {}),
          line: st.startLine,
        });
        activeStruct.endLine = st.endLine;
        continue;
      }

      const mFld = /^TYPES?\s+([A-Za-z0-9_\/]+)(?:\(\d+\))?\s+(?:TYPE|LIKE)\s+(.+)/i.exec(t);
      if (mFld) {
        const fname = mFld[1].toUpperCase();
        const typeRef = mFld[2].replace(/\s+(?:LENGTH|DECIMALS|VALUE)\b.*$/i, '').trim().toUpperCase();
        const refTbl = extractTableNameFromTypeRef(typeRef);
        if (refTbl) {
          registerTable(refTbl, st.startLine);
          if (!activeStruct.referencedTables.includes(refTbl)) activeStruct.referencedTables.push(refTbl);
        }
        activeStruct.fields.push({
          name: fname,
          typeRef,
          ...(st.comment ? { comment: st.comment } : {}),
          line: st.startLine,
        });
        activeStruct.endLine = st.endLine;
      }
      continue;
    }

    // CONSTANTS
    const mConst = /^CONSTANTS?\s+([A-Za-z0-9_\/]+)(?:\(\d+\))?\s*(?:(?:TYPE|LIKE)\s+([A-Za-z0-9_\-\/]+))?.*?\bVALUE\s+('[^']*'|[A-Za-z0-9_\-]+)/i.exec(t);
    if (mConst) {
      constants.push({
        id: `cns-${++seq}`,
        name: mConst[1].toUpperCase(),
        ...(mConst[2] ? { typeRef: mConst[2].toUpperCase() } : {}),
        value: mConst[3],
        ...(st.comment ? { comment: st.comment } : {}),
        line: st.startLine,
      });
      continue;
    }

    // FIELD-SYMBOLS
    const mFs = /^FIELD-SYMBOLS?\s+(<[A-Za-z0-9_\/]+>)\s+(?:TYPE|LIKE)\s+(.+)/i.exec(t);
    if (mFs) {
      const typeRef = mFs[2].trim().toUpperCase();
      globals.push({
        id: `gv-${++seq}`,
        name: mFs[1].toUpperCase(),
        kind: 'fs',
        typeRef,
        ...(st.comment ? { comment: st.comment } : {}),
        line: st.startLine,
      });
      continue;
    }

    // RANGES
    const mRng = /^RANGES?\s+([A-Za-z0-9_\/]+)\s+FOR\s+([A-Za-z0-9_\-\/]+)/i.exec(t);
    if (mRng) {
      const refTbl = extractTableNameFromTypeRef(mRng[2]);
      if (refTbl) registerTable(refTbl, st.startLine);
      globals.push({
        id: `gv-${++seq}`,
        name: mRng[1].toUpperCase(),
        kind: 'range',
        typeRef: `RANGE OF ${mRng[2].toUpperCase()}`,
        ...(refTbl ? { linkedTable: refTbl } : {}),
        ...(st.comment ? { comment: st.comment } : {}),
        line: st.startLine,
      });
      continue;
    }

    // DATA (handles TABLE OF, STANDARD/SORTED/HASHED TABLE OF, RANGE OF, REF TO, plain TYPE/LIKE)
    const mData = /^DATA\s+([A-Za-z0-9_\/]+)(?:\(\d+\))?\s+(?:TYPE|LIKE)\s+(.+)/i.exec(t);
    if (mData) {
      const name = mData[1].toUpperCase();
      const rawType = mData[2]
        .replace(/\s+(?:WITH\s+HEADER\s+LINE|WITH\s+DEFAULT\s+KEY|WITH\s+NON-UNIQUE.*|WITH\s+UNIQUE.*|INITIAL\s+SIZE.*|VALUE\s+.*)$/i, '')
        .trim()
        .toUpperCase();

      let kind: AbapGlobalVar['kind'] = 'scalar';
      let baseType = rawType;

      const mTab = /^(?:(?:STANDARD|SORTED|HASHED)\s+)?TABLE\s+OF\s+(?:REF\s+TO\s+)?([A-Za-z0-9_\-\/]+)/i.exec(rawType);
      const mRangeOf = /^RANGE\s+OF\s+([A-Za-z0-9_\-\/]+)/i.exec(rawType);
      const mRefTo = /^REF\s+TO\s+([A-Za-z0-9_\/]+)/i.exec(rawType);

      if (mTab) {
        kind = 'itab';
        baseType = mTab[1].toUpperCase();
      } else if (mRangeOf) {
        kind = 'range';
        baseType = mRangeOf[1].toUpperCase();
      } else if (mRefTo) {
        kind = 'object';
        baseType = mRefTo[1].toUpperCase();
        if (!classMap.has(baseType)) classMap.set(baseType, { name: baseType, line: st.startLine });
      } else {
        baseType = rawType.split(/\s+/)[0].toUpperCase();
        if (/^(?:GS_|LS_|WA_|CS_|IS_|ES_)/i.test(name) || /^TY_/i.test(baseType)) {
          kind = 'struct';
        }
      }

      const refTbl =
        extractTableNameFromTypeRef(baseType) ||
        (!baseType.startsWith('TY_') &&
        !BUILTIN_ABAP_TYPES.has(baseType) &&
        (kind === 'itab' || kind === 'struct') &&
        !baseType.startsWith('CL_') &&
        !baseType.startsWith('IF_')
          ? baseType
          : undefined);
      if (refTbl) registerTable(refTbl, st.startLine);

      globals.push({
        id: `gv-${++seq}`,
        name,
        kind,
        typeRef: rawType,
        ...(refTbl ? { linkedTable: refTbl } : {}),
        ...(st.comment ? { comment: st.comment } : {}),
        line: st.startLine,
      });
    }
  }

  // Link global variables back to defined custom TYPES structs
  const typeNames = new Set(types.map((t) => t.name));
  for (const g of globals) {
    const cleanBase = g.typeRef
      .replace(/^(?:(?:STANDARD|SORTED|HASHED)\s+)?TABLE\s+OF\s+/i, '')
      .replace(/^RANGE\s+OF\s+/i, '')
      .replace(/^REF\s+TO\s+/i, '')
      .split(/\s+/)[0]
      .toUpperCase();
    if (typeNames.has(cleanBase)) {
      g.linkedTypeName = cleanBase;
      if (g.kind === 'scalar') g.kind = 'struct';
    }
  }

  const tables = [...tableMap.values()].sort((a, b) => b.refCount - a.refCount || a.name.localeCompare(b.name));
  const classes = [...classMap.values()];
  const totalItems = tables.length + classes.length + types.length + globals.length + constants.length;

  return {
    tables,
    classes,
    types,
    globals,
    constants,
    totalItems,
  };
}

export function generateSelectionScreenMarkdown(model: AbapSelectionScreenModel, objectName: string): string {
  const lines = [
    `### ${objectName} 选择屏幕字段清单`,
    '',
    '| 区块 | 参数名 | 控件类型 | 参考字段 / 类型 | 必输 | 默认值 | MODIF ID | 说明 |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
  ];
  const kindLabel: Record<AbapSelItem['kind'], string> = {
    select_option: '范围选择 (S)',
    parameter: '单值输入 (P)',
    radio: '单选框',
    checkbox: '复选框',
    listbox: '下拉框',
    button: '按钮',
    comment: '文本',
    uline: '分隔线',
    skip: '空行',
  };
  for (const blk of model.blocks) {
    for (const it of blk.items) {
      if (it.kind === 'uline' || it.kind === 'skip') continue;
      lines.push(
        `| ${blk.title} | \`${it.name}\` | ${kindLabel[it.kind]} | \`${it.typeRef || '-'}\` | ${it.obligatory ? '是' : '-'} | ${it.defaultVal ?? '-'} | ${it.modifId || '-'} | ${it.label} |`,
      );
    }
  }
  return lines.join('\n');
}

export function generateDataModelMarkdown(model: AbapDataModel, objectName: string): string {
  const lines = [`### ${objectName} 数据定义与内存模型`, ''];
  if (model.tables.length > 0) {
    lines.push(`- **引用 SAP 表 (${model.tables.length})**：${model.tables.map((t) => `\`${t.name}\`(${t.subtitle})`).join('、')}`);
  }
  if (model.types.length > 0) {
    lines.push('', '#### 自定义结构 (TYPES)');
    for (const ty of model.types) {
      lines.push(`- **\`${ty.name}\`**${ty.comment ? ` — ${ty.comment}` : ''}（${ty.fields.length} 字段，L${ty.startLine}-L${ty.endLine}）`);
    }
  }
  if (model.globals.length > 0) {
    lines.push('', '#### 全局数据对象 (DATA)', '| 名称 | 类别 | 类型定义 | 说明 |', '| --- | --- | --- | --- |');
    for (const g of model.globals) {
      lines.push(`| \`${g.name}\` | ${g.kind} | \`${g.typeRef}\` | ${g.comment || '-'} |`);
    }
  }
  return lines.join('\n');
}
