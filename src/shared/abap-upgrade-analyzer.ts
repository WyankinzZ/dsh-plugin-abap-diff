/**
 * Universal ABAP Upgrade & Mapping Assessment Analyzer (module-agnostic, zero-hardcoding).
 *
 * Works on ANY ABAP report, include bundle, function module, or class across FI/MM/SD/PP/WM/Z*:
 * 1. Parses CONSTANTS, TYPES, DATA, PARAMETERS, SELECT-OPTIONS, FIELD-SYMBOLS, SELECT, LOOP,
 *    IF/ELSEIF/ELSE/CASE branches, CALL FUNCTION (BAPI/RFC), DB writes, and struct assignments.
 * 2. Groups populated fields by BAPI/RFC parameter (including multi-pass CLEAR..APPEND line items),
 *    DB write tables, output structures, filter/branch conditions, and standalone constants.
 * 3. Expands constants to real literals, tracks variable provenance back to SAP tables / SY-* /
 *    TEXT-* / POPUP_GET_VALUES / selection screens, and aggregates multi-branch assignments.
 * 4. Evaluates any user-defined mapping rules (value_map, prefix_map, lookup_table, field_watch)
 *    with 3-tier highlighting (hardcode_hit / branch_hit / dynamic_hit) or zero-rule baseline audit.
 */

export type UpgradeRuleMode = 'value_map' | 'prefix_map' | 'lookup_table' | 'field_watch';

export interface UpgradeMappingRule {
  id: string;
  enabled: boolean;
  /** Human-readable business category / rule name, e.g. "凭证类型", "公司代码", "自定义状态" */
  label: string;
  /** Field names, aliases, DDIC data elements, or Chinese keywords */
  fieldAliases: string[];
  mode: UpgradeRuleMode;
  /** Old literal or prefix (for value_map / prefix_map) */
  oldValue?: string;
  /** Target new value or mapping table name (for value_map / prefix_map / lookup_table) */
  newValue?: string;
  /** Optional developer note */
  note?: string;
}

export interface UpgradeMappingProfile {
  id: string;
  name: string;
  description?: string;
  updatedAt: string;
  rules: UpgradeMappingRule[];
}

export type UpgradeHighlightLevel =
  | 'none'
  | 'hardcode_hit'
  | 'branch_hit'
  | 'dynamic_hit'
  | 'hardcode_notice';

export type UpgradeValueSourceKind =
  | 'constant'
  | 'literal'
  | 'sy_field'
  | 'table_field'
  | 'screen_param'
  | 'text_symbol'
  | 'counter'
  | 'popup'
  | 'expression'
  | 'variable';

export interface AbapUpgradeOccurrence {
  line: number;
  endLine: number;
  unitName?: string;
  condition?: string;
  rhsRaw: string;
  resolvedValue: string;
  sourceKind: UpgradeValueSourceKind;
  sourceRef: string;
  constantName?: string;
  constantDefLine?: number;
  literals: string[];
  refTables: string[];
  sourceFields: string[];
}

export interface AbapUpgradeRuleMatch {
  ruleId: string;
  ruleLabel: string;
  mode: UpgradeRuleMode;
  matchKind: 'hardcode' | 'branch' | 'dynamic';
  matchReason: string;
  suggestedChange: string;
}

export interface AbapUpgradeAuditRow {
  id: string;
  groupId: string;
  fieldName: string;
  ddicRef?: string;
  fieldLabel?: string;
  valueDisplay: string;
  sourceDisplay: string;
  line: number;
  endLine: number;
  relatedLines: number[];
  unitName?: string;
  isMultiBranch: boolean;
  isHardcoded: boolean;
  occurrences: AbapUpgradeOccurrence[];
  highlight: UpgradeHighlightLevel;
  matchedRules: AbapUpgradeRuleMatch[];
  suggestedChange: string;
  refTables: string[];
}

export interface AbapUpgradeAuditGroup {
  id: string;
  kind: 'bapi_struct' | 'db_write' | 'output_struct' | 'filter_branch' | 'constants';
  title: string;
  subtitle?: string;
  structVar?: string;
  ddicType?: string;
  targetBapi?: string;
  bapiParamName?: string;
  startLine: number;
  endLine: number;
  rows: AbapUpgradeAuditRow[];
}

export interface AbapUpgradeAuditResult {
  objectName: string;
  groups: AbapUpgradeAuditGroup[];
  referencedTables: string[];
  stats: {
    totalGroups: number;
    totalRows: number;
    hardcodeHits: number;
    branchHits: number;
    dynamicHits: number;
    hardcodeNotices: number;
    highlightedTotal: number;
    constantsCount: number;
  };
}

export interface AbapUpgradeAnalyzeOptions {
  objectName?: string;
  rules?: UpgradeMappingRule[];
  /** Live SAP DD02T table descriptions (tableName -> zh desc) */
  tableLabels?: Record<string, string>;
  /** Live SAP DDIC field labels ("TABLE-FIELD" or "FIELD" -> zh desc) */
  fieldLabels?: Record<string, string>;
  /** Live SAP TEXT-* symbols ("T04" -> "进项税转出") */
  textSymbols?: Record<string, string>;
  /** Live SAP selection screen texts ("P_BUKRS" -> "公司代码") */
  selectionTexts?: Record<string, string>;
  /** Optional common SAP alias expansion when user writes a standard field name (default true) */
  expandCommonAliases?: boolean;
}

/** Optional common SAP cross-BAPI synonym clusters (strictly additive; any custom Z* field always matches verbatim) */
const COMMON_SAP_SYNONYM_CLUSTERS: string[][] = [
  ['BUKRS', 'COMP_CODE', 'COMPANYCODE', 'CO_CODE', 'RBUKRS'],
  ['BLART', 'DOC_TYPE', 'DOCUMENT_TYPE', 'DOC_TYPE_FI'],
  ['BSART', 'DOC_TYPE', 'PO_TYPE', 'PURCH_DOC_TYPE'],
  ['AUART', 'DOC_TYPE', 'ORDER_TYPE', 'SALES_DOC_TYPE'],
  ['HKONT', 'GL_ACCOUNT', 'SAKNR', 'RACCT', 'KOART_ACCT', 'KTOPL_ACCT'],
  ['WERKS', 'PLANT', 'WERKS_D', 'PROD_PLANT'],
  ['LGORT', 'STGE_LOC', 'STORAGE_LOCATION'],
  ['EKORG', 'PURCH_ORG', 'PURCHASING_ORG'],
  ['EKGRP', 'PUR_GROUP', 'PURCHASING_GROUP'],
  ['VKORG', 'SALES_ORG'],
  ['VTWEG', 'DISTR_CHAN'],
  ['SPART', 'DIVISION'],
  ['MWSKZ', 'TAX_CODE', 'TXJCD'],
  ['BWART', 'MOVE_TYPE', 'MOVEMENT_TYPE'],
  ['KOSTL', 'COSTCENTER', 'COST_CENTER'],
  ['PRCTR', 'PROFIT_CTR', 'PROFIT_CENTER'],
  ['WAERS', 'CURRENCY', 'CURRENCY_ISO', 'WAERK'],
  ['LIFNR', 'VENDOR', 'VENDOR_NO'],
  ['KUNNR', 'CUSTOMER', 'KUNAG', 'KUNWE'],
  ['MATNR', 'MATERIAL', 'MATERIAL_LONG'],
  ['MATKL', 'MATL_GROUP'],
  ['MTART', 'MATL_TYPE'],
  ['BUDAT', 'PSTNG_DATE', 'POSTING_DATE'],
  ['BLDAT', 'DOC_DATE', 'DOCUMENT_DATE'],
  ['GJAHR', 'FISC_YEAR', 'FISCAL_YEAR'],
  ['XBLNR', 'REF_DOC_NO', 'REFERENCE'],
  ['BKTXT', 'HEADER_TXT', 'DOC_HDR_TXT'],
  ['SGTXT', 'ITEM_TEXT', 'LINE_TEXT'],
  ['ZUONR', 'ALLOC_NMBR', 'ASSIGNMENT'],
  ['USNAM', 'USERNAME', 'UNAME', 'ERNAM'],
  ['BTYPE', 'ZBTYPE', 'BUS_TYPE', 'BUSINESS_TYPE'],
];

const BUILTIN_FIELD_ZH_FALLBACK: Record<string, string> = {
  USERNAME: '过账用户',
  USNAM: '用户名',
  COMP_CODE: '公司代码',
  BUKRS: '公司代码',
  DOC_DATE: '凭证日期',
  BLDAT: '凭证日期',
  PSTNG_DATE: '过账日期',
  BUDAT: '过账日期',
  FISC_YEAR: '会计年度',
  GJAHR: '会计年度',
  DOC_TYPE: '凭证类型',
  BLART: '凭证类型',
  BSART: '采购凭证类型',
  AUART: '销售凭证类型',
  HEADER_TXT: '抬头文本',
  BKTXT: '抬头文本',
  REF_DOC_NO: '参考凭证号',
  XBLNR: '参考凭证号',
  ITEMNO_ACC: '行项目号',
  GL_ACCOUNT: '总账科目',
  HKONT: '总账科目',
  SAKNR: '总账科目',
  ITEM_TEXT: '行文本',
  SGTXT: '行项目文本',
  ALLOC_NMBR: '分配号',
  ZUONR: '分配号',
  TAX_CODE: '税码',
  MWSKZ: '税码',
  COSTCENTER: '成本中心',
  KOSTL: '成本中心',
  PROFIT_CTR: '利润中心',
  PRCTR: '利润中心',
  CURRENCY: '货币',
  WAERS: '货币',
  AMT_DOCCUR: '凭证货币金额',
  WRBTR: '金额',
  DMBTR: '本位币金额',
  WERKS: '工厂',
  PLANT: '工厂',
  LGORT: '库存地点',
  STGE_LOC: '库存地点',
  MATNR: '物料号',
  MATERIAL: '物料号',
  MATKL: '物料组',
  LIFNR: '供应商',
  VENDOR: '供应商',
  KUNNR: '客户',
  CUSTOMER: '客户',
  EBELN: '采购订单号',
  EBELP: '采购行项目',
  VBELN: '销售/交货凭证',
  POSNR: '行项目号',
  EKORG: '采购组织',
  PURCH_ORG: '采购组织',
  EKGRP: '采购组',
  PUR_GROUP: '采购组',
  VKORG: '销售组织',
  BWART: '移动类型',
  MOVE_TYPE: '移动类型',
  MENGE: '数量',
  MEINS: '单位',
  NETWR: '净价值',
  BTYPE: '业务类型',
  ZBTYPE: '业务类型',
  BUS_ACT: '业务事务',
  OBJ_TYPE: '参考过程',
  PO_REL_CODE: '审批代码',
  REL_CODE: '审批代码',
  STATUS: '状态',
  MESSAGE: '消息文本',
};

const SY_FIELD_DESC: Record<string, string> = {
  'SY-UNAME': '系统当前用户 (SY-UNAME)',
  'SY-DATUM': '系统日期 (SY-DATUM)',
  'SY-UZEIT': '系统时间 (SY-UZEIT)',
  'SY-LANGU': '登录语言 (SY-LANGU)',
  'SY-MANDT': '当前集团 (SY-MANDT)',
  'SY-TCODE': '当前事务码 (SY-TCODE)',
  'SY-REPID': '当前程序名 (SY-REPID)',
  'SY-TABIX': '当前循环行号 (SY-TABIX)',
};

const SY_FIELD_VALUE: Record<string, string> = {
  'SY-UNAME': '当前登录用户',
  'SY-DATUM': '当天',
  'SY-UZEIT': '当前时间',
  'SY-LANGU': '当前语言',
  'SY-MANDT': '当前集团',
  'SY-TCODE': '当前事务码',
  'SY-TABIX': '循环索引',
};

const IDENT_RE_SRC = '[A-Za-z_/<>][A-Za-z0-9_/<>]*';

interface ParsedStatement {
  text: string;
  upper: string;
  startLine: number;
  endLine: number;
  inlineComment?: string;
}

interface ConstDef {
  name: string;
  value: string;
  typeRef?: string;
  line: number;
  comment?: string;
}

interface VarDecl {
  name: string;
  typeRef?: string; // e.g. BAPIACHE09, /BMW/CN_RINV_HDR, TY_PO_ALV, EKKO-BUKRS
  isTable: boolean;
  isParam: boolean;
  isSelOpt: boolean;
  defaultVal?: string;
  line: number;
  comment?: string;
  fromTable?: string; // inferred from SELECT ... FROM <tab> INTO <var>
  isPopupField?: boolean;
  isCounter?: boolean;
}

interface LocalTypeField {
  fieldName: string;
  ddicRef?: string;
  comment?: string;
}

interface BapiBinding {
  bapiName: string;
  paramName: string;
  direction: 'EXPORTING' | 'TABLES' | 'CHANGING' | 'IMPORTING';
  line: number;
  unitName?: string;
}

interface StructPassBucket {
  id: string;
  structVar: string;
  ddicType?: string;
  targetItab?: string;
  targetBapi?: string;
  bapiParamName?: string;
  dbWriteTable?: string;
  unitName?: string;
  loopContext?: string;
  passIndex: number;
  headerComment?: string;
  startLine: number;
  endLine: number;
  fields: Map<string, AbapUpgradeOccurrence[]>;
  fieldOrder: string[];
}

function stripInlineComment(line: string): { code: string; comment?: string } {
  const trimmedStart = line.trimStart();
  if (trimmedStart.startsWith('*')) {
    return { code: '', comment: trimmedStart.replace(/^\*+\s*&?\s*/, '').trim() || undefined };
  }
  let inSingle = false;
  let inTemplate = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === "'" && !inTemplate) {
      inSingle = !inSingle;
    } else if (ch === '|' && !inSingle) {
      inTemplate = !inTemplate;
    } else if (ch === '"' && !inSingle && !inTemplate) {
      return {
        code: line.slice(0, i),
        comment: line.slice(i + 1).trim() || undefined,
      };
    }
  }
  return { code: line };
}

function extractStringLiterals(expr: string): string[] {
  const out: string[] = [];
  const re = /'([^']*)'/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(expr)) !== null) {
    out.push(m[1]);
  }
  return out;
}

/** Splits an ABAP source string into logical statements (preserving chained statements and exact line spans). */
function parseAbapStatements(sourceText: string): {
  statements: ParsedStatement[];
  lineComments: Map<number, string>;
} {
  const rawLines = (sourceText || '').replace(/\r\n/g, '\n').split('\n');
  const statements: ParsedStatement[] = [];
  const lineComments = new Map<number, string>();

  let buf = '';
  let startLine = 0;
  let lastComment: string | undefined;

  for (let i = 0; i < rawLines.length; i += 1) {
    const lineNo = i + 1;
    const { code, comment } = stripInlineComment(rawLines[i]);
    if (comment && !/^[-=_*#~.\s]{4,}$/.test(comment)) {
      lineComments.set(lineNo, comment);
    }
    const trimmed = code.trim();
    if (!trimmed) continue;

    if (!buf) {
      startLine = lineNo;
      lastComment = comment;
    } else if (comment && !lastComment) {
      lastComment = comment;
    }

    // Walk characters to split on statement-terminating '.' outside quotes
    let inSingle = false;
    let inTemplate = false;
    let segStart = 0;
    for (let j = 0; j < trimmed.length; j += 1) {
      const ch = trimmed[j];
      if (ch === "'" && !inTemplate) {
        inSingle = !inSingle;
      } else if (ch === '|' && !inSingle) {
        inTemplate = !inTemplate;
      } else if (ch === '.' && !inSingle && !inTemplate) {
        const prev = trimmed[j - 1] ?? '';
        const next = trimmed[j + 1] ?? '';
        // Don't split decimal numbers like 1.5
        if (/\d/.test(prev) && /\d/.test(next)) continue;
        const piece = trimmed.slice(segStart, j);
        const full = (buf ? `${buf} ${piece}` : piece).replace(/\s+/g, ' ').trim();
        if (full) {
          statements.push({
            text: full,
            upper: full.toUpperCase(),
            startLine: startLine || lineNo,
            endLine: lineNo,
            inlineComment: comment || lastComment,
          });
        }
        buf = '';
        startLine = 0;
        lastComment = undefined;
        segStart = j + 1;
      }
    }

    const rest = trimmed.slice(segStart).trim();
    if (rest) {
      if (!buf) {
        startLine = lineNo;
        lastComment = comment;
      }
      buf = buf ? `${buf} ${rest}` : rest;
    }
  }

  if (buf.trim()) {
    const full = buf.replace(/\s+/g, ' ').trim();
    statements.push({
      text: full,
      upper: full.toUpperCase(),
      startLine: startLine || rawLines.length,
      endLine: rawLines.length,
      inlineComment: lastComment,
    });
  }

  return { statements, lineComments };
}

/** Splits comma-separated items inside an ABAP chained statement while respecting quotes and parens. */
function splitChainedParts(body: string): string[] {
  const parts: string[] = [];
  let cur = '';
  let inSingle = false;
  let depth = 0;
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    if (ch === "'") {
      inSingle = !inSingle;
      cur += ch;
    } else if (!inSingle && ch === '(') {
      depth += 1;
      cur += ch;
    } else if (!inSingle && ch === ')') {
      depth = Math.max(0, depth - 1);
      cur += ch;
    } else if (!inSingle && depth === 0 && ch === ',') {
      if (cur.trim()) parts.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

function normalizeTableToken(raw: string): string | null {
  const clean = raw
    .trim()
    .replace(/^@/, '')
    .replace(/,$/, '')
    .toUpperCase();
  if (!clean) return null;
  // Valid SAP table/structure name (including /NAMESPACE/TAB)
  if (!/^(\/[A-Z0-9_]+\/)?[A-Z][A-Z0-9_]{1,29}$/.test(clean)) return null;
  if (
    /^(STRING|CHAR\d*|NUMC\d*|DEC|CURR|QUAN|INT\d?|I|F|P|N|C|D|T|X|ABAP_BOOL|XFELD|FLAG|DATA|TABLE|STANDARD|SORTED|HASHED|LINE|TYPE|LIKE|REF|TO|VALUE|INITIAL|SPACE|SY|SCREEN)$/.test(
      clean,
    )
  ) {
    return null;
  }
  return clean;
}

function isLikelySapDdicTable(name: string): boolean {
  const u = name.toUpperCase();
  if (!normalizeTableToken(u)) return false;
  // Local custom types usually start with TY_, GTY_, LTY_, TS_, LS_, LT_, GT_, GS_
  if (/^(?:G?L?TY_|G?L?[STV]_|C_|LC_|GC_|CNS_|P_|S_|R_)/.test(u)) return false;
  return true;
}

function findPrecedingComment(lineComments: Map<number, string>, line: number): string | undefined {
  for (let delta = 1; delta <= 3; delta += 1) {
    const c = lineComments.get(line - delta);
    if (c && c.length >= 2 && !/^(?:FORM|ENDFORM|METHOD|ENDMETHOD|REPORT|INCLUDE)\b/i.test(c)) {
      return c;
    }
  }
  return undefined;
}

function stripAlphaLeadingZeros(val: string): string {
  const trimmed = val.trim();
  if (/^\d+$/.test(trimmed)) {
    return trimmed.replace(/^0+(?=\d)/, '');
  }
  return trimmed;
}

function expandFieldAliases(rawAliases: string[], expandCommon: boolean): Set<string> {
  const set = new Set<string>();
  for (const raw of rawAliases) {
    const clean = raw.trim().toUpperCase();
    if (!clean) continue;
    set.add(clean);
    // Strip table prefix if user entered e.g. BKPF-BLART
    if (clean.includes('-')) {
      const fld = clean.split('-').pop()?.trim();
      if (fld) set.add(fld);
    }
    if (expandCommon) {
      for (const cluster of COMMON_SAP_SYNONYM_CLUSTERS) {
        if (cluster.includes(clean)) {
          for (const alias of cluster) set.add(alias);
        }
      }
    }
  }
  return set;
}

function fieldMatchesRuleAliases(
  row: {
    fieldName: string;
    ddicRef?: string;
    fieldLabel?: string;
    sourceFields: string[];
    constantNames: string[];
  },
  expandedAliases: Set<string>,
  rawAliases: string[],
): boolean {
  const fn = row.fieldName.toUpperCase();
  if (expandedAliases.has(fn)) return true;

  // Strip common local variable prefixes (LV_, GV_, IV_, EV_, P_, S_, LC_, GC_)
  const strippedFn = fn.replace(/^(?:LV_|GV_|MV_|IV_|EV_|CV_|P_|S_|R_|LC_|GC_|C_)/, '');
  if (strippedFn && expandedAliases.has(strippedFn)) return true;

  if (row.ddicRef) {
    const uRef = row.ddicRef.toUpperCase();
    if (expandedAliases.has(uRef)) return true;
    const refPart = uRef.split('-').pop()?.trim();
    if (refPart && expandedAliases.has(refPart)) return true;
  }

  for (const sf of row.sourceFields) {
    const u = sf.toUpperCase();
    if (expandedAliases.has(u)) return true;
    const part = u.split('-').pop()?.trim();
    if (part && expandedAliases.has(part)) return true;
    const stripped = (part || u).replace(/^(?:LV_|GV_|MV_|IV_|EV_|CV_|P_|S_|R_|LC_|GC_|C_)/, '');
    if (stripped && expandedAliases.has(stripped)) return true;
  }

  for (const cn of row.constantNames) {
    const u = cn.toUpperCase();
    const stripped = u.replace(/^(?:LC_|GC_|C_|CNS_)/, '');
    for (const alias of expandedAliases) {
      if (alias.length >= 4 && (stripped === alias || stripped.startsWith(`${alias}_`) || stripped.endsWith(`_${alias}`))) {
        return true;
      }
    }
  }

  // Chinese / descriptive keyword matching against DDIC/comment label
  if (row.fieldLabel) {
    const labelLower = row.fieldLabel.toLowerCase();
    for (const raw of rawAliases) {
      const kw = raw.trim().toLowerCase();
      if (kw.length >= 2 && /[\u4e00-\u9fff]/.test(kw) && labelLower.includes(kw)) {
        return true;
      }
    }
  }

  return false;
}

function literalMatchesValue(literal: string, target: string, mode: 'exact' | 'prefix'): boolean {
  const a = literal.trim().toUpperCase();
  const b = target.trim().toUpperCase().replace(/\*+$/, '');
  if (!a || !b) return false;
  if (mode === 'prefix') {
    if (a.startsWith(b)) return true;
    const aNoZero = stripAlphaLeadingZeros(a);
    const bNoZero = stripAlphaLeadingZeros(b);
    return bNoZero.length >= 2 && aNoZero.startsWith(bNoZero);
  }
  if (a === b) return true;
  // ALPHA leading-zero equivalence (e.g. '0021210099' vs '21210099')
  if (/^\d+$/.test(a) && /^\d+$/.test(b)) {
    return stripAlphaLeadingZeros(a) === stripAlphaLeadingZeros(b);
  }
  return false;
}

export function analyzeAbapUpgradeAudit(
  sourceText: string,
  options: AbapUpgradeAnalyzeOptions = {},
): AbapUpgradeAuditResult {
  const objectName = (options.objectName || 'PROGRAM').trim().toUpperCase();
  const enabledRules = (options.rules ?? []).filter((r) => r.enabled);
  const expandCommon = options.expandCommonAliases !== false;
  const fieldLabels = options.fieldLabels ?? {};
  const textSymbols = options.textSymbols ?? {};
  const selectionTexts = options.selectionTexts ?? {};

  const { statements, lineComments } = parseAbapStatements(sourceText);

  const constants = new Map<string, ConstDef>();
  const vars = new Map<string, VarDecl>();
  const localTypes = new Map<string, Map<string, LocalTypeField>>();
  const bapiBindingsByVar = new Map<string, BapiBinding[]>();
  const itabAppendSources = new Map<string, Set<string>>();
  const popupFields = new Set<string>();
  const referencedTables = new Set<string>();

  // ── Pass 1: Declarations, Constants, Local TYPES, SELECT sources, BAPI bindings ──
  let activeTypeName: string | null = null;
  let activeUnit: string | undefined;

  for (const stmt of statements) {
    const u = stmt.upper;
    const t = stmt.text;

    const formM = u.match(/^FORM\s+([A-Z0-9_/-]+)/);
    if (formM) activeUnit = formM[1];
    const methM = u.match(/^METHOD\s+([A-Z0-9_/~-]+)/);
    if (methM) activeUnit = methM[1];
    const funcM = u.match(/^FUNCTION\s+([A-Z0-9_/-]+)/);
    if (funcM) activeUnit = funcM[1];
    if (/^(?:ENDFORM|ENDMETHOD|ENDFUNCTION)\b/.test(u)) activeUnit = undefined;

    // TYPES: BEGIN OF ty_xxx ... END OF ty_xxx
    const beginOfM = u.match(/^TYPES\s*:?\s*BEGIN\s+OF\s+([A-Z0-9_/-]+)/);
    if (beginOfM) {
      activeTypeName = beginOfM[1];
      if (!localTypes.has(activeTypeName)) localTypes.set(activeTypeName, new Map());
      // Handle chained TYPES: BEGIN OF ty, f1 TYPE ..., END OF ty.
      if (t.includes(':')) {
        const afterColon = t.slice(t.indexOf(':') + 1);
        for (const part of splitChainedParts(afterColon)) {
          const pu = part.toUpperCase().trim();
          if (/^BEGIN\s+OF\b/.test(pu)) continue;
          if (/^END\s+OF\b/.test(pu)) {
            activeTypeName = null;
            continue;
          }
          const fm = part.match(/^([A-Za-z0-9_/-]+)\s+(?:TYPE|LIKE)\s+([A-Za-z0-9_/-]+)/i);
          if (fm && activeTypeName) {
            const fieldName = fm[1].toUpperCase();
            const ddicRef = fm[2].toUpperCase();
            localTypes.get(activeTypeName)!.set(fieldName, { fieldName, ddicRef });
            if (ddicRef.includes('-')) {
              const tbl = normalizeTableToken(ddicRef.split('-')[0]);
              if (tbl && isLikelySapDdicTable(tbl)) referencedTables.add(tbl);
            }
          }
        }
      }
      continue;
    }
    if (activeTypeName && /^TYPES\s*:?\s*END\s+OF\b/.test(u)) {
      activeTypeName = null;
      continue;
    }
    if (activeTypeName && /^TYPES\b/.test(u)) {
      const fm = t.match(/^TYPES\s*:?\s*([A-Za-z0-9_/-]+)\s+(?:TYPE|LIKE)\s+([A-Za-z0-9_/-]+)/i);
      if (fm) {
        const fieldName = fm[1].toUpperCase();
        const ddicRef = fm[2].toUpperCase();
        localTypes.get(activeTypeName)!.set(fieldName, {
          fieldName,
          ddicRef,
          comment: stmt.inlineComment,
        });
        if (ddicRef.includes('-')) {
          const tbl = normalizeTableToken(ddicRef.split('-')[0]);
          if (tbl && isLikelySapDdicTable(tbl)) referencedTables.add(tbl);
        }
      }
      continue;
    }

    // CONSTANTS (single or chained)
    if (/^CONSTANTS\b/.test(u)) {
      const body = t.replace(/^CONSTANTS\s*:?/i, '').trim();
      for (const part of splitChainedParts(body)) {
        const cm = part.match(
          /^([A-Za-z0-9_/-]+)(?:\s+(?:TYPE|LIKE)\s+([A-Za-z0-9_/-]+))?(?:\s+LENGTH\s+\d+)?(?:\s+DECIMALS\s+\d+)?\s+VALUE\s+'([^']*)'/i,
        );
        if (cm) {
          const name = cm[1].toUpperCase();
          constants.set(name, {
            name,
            value: cm[3],
            typeRef: cm[2]?.toUpperCase(),
            line: stmt.startLine,
            comment: stmt.inlineComment,
          });
        }
      }
      continue;
    }

    // PARAMETERS / SELECT-OPTIONS
    if (/^PARAMETERS\b/.test(u)) {
      const body = t.replace(/^PARAMETERS\s*:?/i, '').trim();
      for (const part of splitChainedParts(body)) {
        const pm = part.match(/^([A-Za-z0-9_/-]+)\s+(?:TYPE|LIKE)\s+([A-Za-z0-9_/-]+)/i);
        const defM = part.match(/\bDEFAULT\s+'([^']*)'/i);
        if (pm) {
          const name = pm[1].toUpperCase();
          const typeRef = pm[2].toUpperCase();
          vars.set(name, {
            name,
            typeRef,
            isTable: false,
            isParam: true,
            isSelOpt: false,
            defaultVal: defM?.[1],
            line: stmt.startLine,
            comment: stmt.inlineComment,
          });
          if (typeRef.includes('-')) {
            const tbl = normalizeTableToken(typeRef.split('-')[0]);
            if (tbl && isLikelySapDdicTable(tbl)) referencedTables.add(tbl);
          }
        }
      }
      continue;
    }

    if (/^SELECT-OPTIONS\b/.test(u)) {
      const body = t.replace(/^SELECT-OPTIONS\s*:?/i, '').trim();
      for (const part of splitChainedParts(body)) {
        const sm = part.match(/^([A-Za-z0-9_/-]+)\s+FOR\s+([A-Za-z0-9_/-]+)/i);
        if (sm) {
          const name = sm[1].toUpperCase();
          const typeRef = sm[2].toUpperCase();
          vars.set(name, {
            name,
            typeRef,
            isTable: true,
            isParam: false,
            isSelOpt: true,
            line: stmt.startLine,
            comment: stmt.inlineComment,
          });
          if (typeRef.includes('-')) {
            const tbl = normalizeTableToken(typeRef.split('-')[0]);
            if (tbl && isLikelySapDdicTable(tbl)) referencedTables.add(tbl);
          }
        }
      }
      continue;
    }

    // DATA / CLASS-DATA / STATICS
    if (/^(?:DATA|CLASS-DATA|STATICS)\b/.test(u)) {
      const body = t.replace(/^(?:DATA|CLASS-DATA|STATICS)\s*:?/i, '').trim();
      for (const part of splitChainedParts(body)) {
        const dm = part.match(
          /^([A-Za-z0-9_/-]+)\s+(?:TYPE|LIKE)\s+(?:(STANDARD|SORTED|HASHED|ANY)?\s*TABLE\s+OF\s+|LINE\s+OF\s+)?([A-Za-z0-9_/-]+)/i,
        );
        if (dm) {
          const name = dm[1].toUpperCase();
          const isTable = /\bTABLE\s+OF\b/i.test(part);
          const typeRef = dm[3].toUpperCase();
          const valM = part.match(/\bVALUE\s+'([^']*)'/i);
          vars.set(name, {
            name,
            typeRef,
            isTable,
            isParam: false,
            isSelOpt: false,
            defaultVal: valM?.[1],
            line: stmt.startLine,
            comment: stmt.inlineComment,
          });
          const tblCandidate = typeRef.includes('-') ? typeRef.split('-')[0] : typeRef;
          const tbl = normalizeTableToken(tblCandidate);
          if (tbl && isLikelySapDdicTable(tbl)) referencedTables.add(tbl);
        }
      }
      continue;
    }

    // FIELD-SYMBOLS
    if (/^FIELD-SYMBOLS\b/.test(u)) {
      const body = t.replace(/^FIELD-SYMBOLS\s*:?/i, '').trim();
      for (const part of splitChainedParts(body)) {
        const fm = part.match(/^(<[A-Za-z0-9_/-]+>)\s+(?:TYPE|LIKE)\s+([A-Za-z0-9_/-]+)/i);
        if (fm) {
          const name = fm[1].toUpperCase();
          const typeRef = fm[2].toUpperCase();
          vars.set(name, {
            name,
            typeRef,
            isTable: false,
            isParam: false,
            isSelOpt: false,
            line: stmt.startLine,
            comment: stmt.inlineComment,
          });
        }
      }
      continue;
    }

    // TABLES: ekko, ekpo, /bmw/cn_rinv_hdr.
    if (/^TABLES\b/.test(u)) {
      const body = t.replace(/^TABLES\s*:?/i, '').trim();
      for (const part of splitChainedParts(body)) {
        const tbl = normalizeTableToken(part);
        if (tbl && isLikelySapDdicTable(tbl)) {
          referencedTables.add(tbl);
          if (!vars.has(tbl)) {
            vars.set(tbl, {
              name: tbl,
              typeRef: tbl,
              fromTable: tbl,
              isTable: false,
              isParam: false,
              isSelOpt: false,
              line: stmt.startLine,
            });
          }
        }
      }
      continue;
    }

    // SELECT ... FROM <table> ... INTO [TABLE] <var>
    if (/^SELECT\b/.test(u)) {
      const fromM = u.match(/\bFROM\s+([A-Z0-9_/-]+)/);
      const tbl = fromM ? normalizeTableToken(fromM[1]) : null;
      if (tbl && isLikelySapDdicTable(tbl)) {
        referencedTables.add(tbl);
        const intoM = u.match(
          /\bINTO\s+(?:CORRESPONDING\s+FIELDS\s+OF\s+)?(?:(TABLE)\s+)?@?(?:DATA\(([A-Z0-9_/-]+)\)|([A-Z0-9_/-]+))/,
        );
        if (intoM) {
          const varName = (intoM[2] || intoM[3] || '').toUpperCase();
          if (varName) {
            const prev = vars.get(varName);
            vars.set(varName, {
              name: varName,
              typeRef: prev?.typeRef ?? tbl,
              fromTable: tbl,
              isTable: Boolean(intoM[1]) || Boolean(prev?.isTable),
              isParam: false,
              isSelOpt: false,
              line: prev?.line ?? stmt.startLine,
              comment: prev?.comment,
            });
          }
        }
      }
      // Also capture JOIN tables
      const joinRe = /\bJOIN\s+([A-Z0-9_/-]+)/g;
      let jm: RegExpExecArray | null;
      while ((jm = joinRe.exec(u)) !== null) {
        const jt = normalizeTableToken(jm[1]);
        if (jt && isLikelySapDdicTable(jt)) referencedTables.add(jt);
      }
      continue;
    }

    // LOOP AT <itab> INTO [DATA(]<wa>[)] / ASSIGNING [FIELD-SYMBOL(]<fs>[)]
    if (/^LOOP\s+AT\b/.test(u)) {
      const lm = u.match(
        /^LOOP\s+AT\s+([A-Z0-9_/-]+)\s+(?:INTO\s+(?:DATA\(([A-Z0-9_/-]+)\)|([A-Z0-9_/-]+))|ASSIGNING\s+(?:FIELD-SYMBOL\((<[A-Z0-9_/-]+>)\)|(<[A-Z0-9_/-]+>)))/,
      );
      if (lm) {
        const itab = lm[1];
        const wa = (lm[2] || lm[3] || lm[4] || lm[5] || '').toUpperCase();
        const itabInfo = vars.get(itab);
        if (wa && itabInfo && !vars.has(wa)) {
          vars.set(wa, {
            name: wa,
            typeRef: itabInfo.typeRef,
            fromTable: itabInfo.fromTable,
            isTable: false,
            isParam: false,
            isSelOpt: false,
            line: stmt.startLine,
          });
        } else if (wa && itabInfo?.fromTable) {
          const cur = vars.get(wa);
          if (cur && !cur.fromTable) cur.fromTable = itabInfo.fromTable;
        }
      }
    }

    // READ TABLE <itab> INTO <wa>
    if (/^READ\s+TABLE\b/.test(u)) {
      const rm = u.match(
        /^READ\s+TABLE\s+([A-Z0-9_/-]+)\s+(?:INTO\s+(?:DATA\(([A-Z0-9_/-]+)\)|([A-Z0-9_/-]+))|ASSIGNING\s+(?:FIELD-SYMBOL\((<[A-Z0-9_/-]+>)\)|(<[A-Z0-9_/-]+>)))/,
      );
      if (rm) {
        const itab = rm[1];
        const wa = (rm[2] || rm[3] || rm[4] || rm[5] || '').toUpperCase();
        const itabInfo = vars.get(itab);
        if (wa && itabInfo && !vars.has(wa)) {
          vars.set(wa, {
            name: wa,
            typeRef: itabInfo.typeRef,
            fromTable: itabInfo.fromTable,
            isTable: false,
            isParam: false,
            isSelOpt: false,
            line: stmt.startLine,
          });
        }
      }
    }

    // APPEND <wa> TO <itab> / INSERT <wa> INTO TABLE <itab>
    const appM = u.match(/^APPEND\s+([A-Z0-9_/<>-]+)\s+TO\s+([A-Z0-9_/-]+)/);
    if (appM) {
      const wa = appM[1];
      const itab = appM[2];
      if (!itabAppendSources.has(itab)) itabAppendSources.set(itab, new Set());
      itabAppendSources.get(itab)!.add(wa);
    }

    // CALL FUNCTION '<fn>' EXPORTING / TABLES / CHANGING
    if (/^CALL\s+FUNCTION\b/.test(u)) {
      const fnM = t.match(/^CALL\s+FUNCTION\s+'([^']+)'/i);
      if (fnM) {
        const fnName = fnM[1].trim().toUpperCase();
        if (fnName === 'POPUP_GET_VALUES' || fnName.startsWith('POPUP_GET_VALUES')) {
          // Track popup field assignments nearby
          const tblM = u.match(/\bFIELDS\s*=\s*([A-Z0-9_/-]+)/);
          if (tblM) popupFields.add(tblM[1]);
        }
        const sectionRe = /\b(EXPORTING|IMPORTING|TABLES|CHANGING|EXCEPTIONS)\b/gi;
        const markers: Array<{ dir: string; idx: number }> = [];
        let sm: RegExpExecArray | null;
        while ((sm = sectionRe.exec(t)) !== null) {
          markers.push({ dir: sm[1].toUpperCase(), idx: sm.index });
        }
        for (let k = 0; k < markers.length; k += 1) {
          const dir = markers[k].dir;
          if (dir === 'EXCEPTIONS' || dir === 'IMPORTING') continue;
          const segStart = markers[k].idx + dir.length;
          const segEnd = k + 1 < markers.length ? markers[k + 1].idx : t.length;
          const seg = t.slice(segStart, segEnd);
          const pairRe = /([A-Za-z0-9_/-]+)\s*=\s*([A-Za-z0-9_/<>-]+)/g;
          let pm: RegExpExecArray | null;
          while ((pm = pairRe.exec(seg)) !== null) {
            const paramName = pm[1].toUpperCase();
            const argVar = pm[2].toUpperCase();
            if (!bapiBindingsByVar.has(argVar)) bapiBindingsByVar.set(argVar, []);
            bapiBindingsByVar.get(argVar)!.push({
              bapiName: fnName,
              paramName,
              direction: dir as BapiBinding['direction'],
              line: stmt.startLine,
              unitName: activeUnit,
            });
          }
        }
      }
    }
  }

  // Also capture popup-sourced variables like: READ TABLE lt_fields ... lv_budat = ls_field-value (when tabname='BKPF' fieldname='BUDAT')
  const popupTableFieldMap = new Map<string, string>(); // varName -> "BKPF-BUDAT"
  let recentPopupTab: string | undefined;
  let recentPopupFld: string | undefined;
  for (const stmt of statements) {
    const t = stmt.text;
    const tabAssign = t.match(/-TABNAME\s*=\s*'([^']+)'/i);
    if (tabAssign) recentPopupTab = tabAssign[1].toUpperCase();
    const fldAssign = t.match(/-FIELDNAME\s*=\s*'([^']+)'/i);
    if (fldAssign) recentPopupFld = fldAssign[1].toUpperCase();
    if (recentPopupTab && recentPopupFld) {
      const mVal = t.match(/^([A-Za-z0-9_/-]+)\s*=\s*[A-Za-z0-9_/<>-]+-VALUE\b/i);
      if (mVal) {
        popupTableFieldMap.set(mVal[1].toUpperCase(), `${recentPopupTab}-${recentPopupFld}`);
        if (isLikelySapDdicTable(recentPopupTab)) referencedTables.add(recentPopupTab);
      }
    }
  }

  // ── Helper: Resolve RHS expression into human-readable value + provenance ──
  const resolveRhs = (
    rhsRaw: string,
    stmt: ParsedStatement,
    unitName?: string,
    condition?: string,
  ): AbapUpgradeOccurrence => {
    const rhs = rhsRaw.trim();
    const rhsUpper = rhs.toUpperCase();
    const literals = extractStringLiterals(rhs);
    const refTables: string[] = [];
    const sourceFields: string[] = [];

    // 1. Direct string literal: 'KR' or '0021210099'
    const pureLitM = rhs.match(/^'([^']*)'$/);
    if (pureLitM) {
      const val = pureLitM[1];
      return {
        line: stmt.startLine,
        endLine: stmt.endLine,
        unitName,
        condition,
        rhsRaw: rhs,
        resolvedValue: `固定 '${val}'`,
        sourceKind: 'literal',
        sourceRef: `硬编码字面量 '${val}' (L${stmt.startLine})`,
        literals: [val],
        refTables,
        sourceFields,
      };
    }

    // 2. Direct numeric literal: 1, 2, 100
    if (/^\d+(?:\.\d+)?$/.test(rhs)) {
      return {
        line: stmt.startLine,
        endLine: stmt.endLine,
        unitName,
        condition,
        rhsRaw: rhs,
        resolvedValue: rhs,
        sourceKind: 'literal',
        sourceRef: `固定数值 ${rhs} (L${stmt.startLine})`,
        literals: [rhs],
        refTables,
        sourceFields,
      };
    }

    // 3. Direct CONSTANTS reference: lc_kr, lc_hkont_99
    if (constants.has(rhsUpper)) {
      const c = constants.get(rhsUpper)!;
      return {
        line: stmt.startLine,
        endLine: stmt.endLine,
        unitName,
        condition,
        rhsRaw: rhs,
        resolvedValue: `固定 '${c.value}'`,
        sourceKind: 'constant',
        sourceRef: `硬编码常量 ${c.name} (L${c.line})`,
        constantName: c.name,
        constantDefLine: c.line,
        literals: [c.value],
        refTables,
        sourceFields,
      };
    }

    // 4. System field: SY-UNAME, SY-DATUM, SY-DATUM(4)
    const syM = rhsUpper.match(/^(SY-[A-Z0-9_]+)(?:\((\d+)\)|\+(\d+)\((\d+)\))?$/);
    if (syM) {
      const syKey = syM[1];
      const len = syM[2];
      const baseDesc = SY_FIELD_DESC[syKey] || `系统字段 (${syKey})`;
      const baseVal = SY_FIELD_VALUE[syKey] || syKey;
      return {
        line: stmt.startLine,
        endLine: stmt.endLine,
        unitName,
        condition,
        rhsRaw: rhs,
        resolvedValue: len ? `${baseVal}前 ${len} 位` : baseVal,
        sourceKind: 'sy_field',
        sourceRef: len ? `${baseDesc} 前${len}位` : baseDesc,
        literals: [],
        refTables,
        sourceFields: [syKey],
      };
    }

    // 5. TEXT-xxx text symbol
    const textM = rhsUpper.match(/^TEXT-([A-Z0-9_]+)$/);
    if (textM) {
      const sym = textM[1];
      const txt = textSymbols[sym] || textSymbols[`TEXT-${sym}`];
      return {
        line: stmt.startLine,
        endLine: stmt.endLine,
        unitName,
        condition,
        rhsRaw: rhs,
        resolvedValue: txt ? `文本 "${txt}"` : `文本符号 ${rhsUpper}`,
        sourceKind: 'text_symbol',
        sourceRef: txt ? `文本符号 ${rhsUpper} ("${txt}")` : `文本符号 ${rhsUpper}`,
        literals: txt ? [txt] : [],
        refTables,
        sourceFields: [],
      };
    }

    // 6. Substring slice on variable: lv_budat(4), ls_hdr-budat+0(4)
    const sliceM = rhsUpper.match(/^([A-Z0-9_/<>-]+)(?:\+(\d+))?\((\d+)\)$/);
    if (sliceM) {
      const baseExpr = sliceM[1];
      const offset = sliceM[2] ? Number(sliceM[2]) : 0;
      const len = Number(sliceM[3]);
      const popupOrigin = popupTableFieldMap.get(baseExpr);
      const varInfo = vars.get(baseExpr);
      const resolvedSrc = popupOrigin || varInfo?.typeRef || baseExpr;
      sourceFields.push(resolvedSrc);
      const posDesc = offset === 0 ? `前 ${len} 位` : `第 ${offset + 1} 起 ${len} 位`;
      return {
        line: stmt.startLine,
        endLine: stmt.endLine,
        unitName,
        condition,
        rhsRaw: rhs,
        resolvedValue: `${resolvedSrc} ${posDesc}`,
        sourceKind: popupOrigin ? 'popup' : 'expression',
        sourceRef: `${resolvedSrc} ${posDesc} (L${stmt.startLine})`,
        literals,
        refTables,
        sourceFields,
      };
    }

    // 7. Structure field access: ls_hdr-bukrs, <fs_itm>-redid
    const structFldM = rhsUpper.match(/^([A-Z0-9_/<>-]+)-([A-Z0-9_]+)$/);
    if (structFldM) {
      const srcVar = structFldM[1];
      const srcFld = structFldM[2];
      const v = vars.get(srcVar);
      let ddicSource = `${srcVar}-${srcFld}`;
      if (v) {
        const lt = v.typeRef ? localTypes.get(v.typeRef) : undefined;
        const localFld = lt?.get(srcFld);
        if (localFld?.ddicRef && localFld.ddicRef.includes('-')) {
          ddicSource = localFld.ddicRef;
        } else if (v.fromTable) {
          ddicSource = `${v.fromTable}-${srcFld}`;
        } else if (v.typeRef && isLikelySapDdicTable(v.typeRef)) {
          ddicSource = `${v.typeRef}-${srcFld}`;
        }
      }
      const tbl = ddicSource.includes('-') ? normalizeTableToken(ddicSource.split('-')[0]) : null;
      if (tbl && isLikelySapDdicTable(tbl)) {
        refTables.push(tbl);
        referencedTables.add(tbl);
      }
      sourceFields.push(ddicSource, srcFld);
      const zh =
        fieldLabels[ddicSource] ||
        fieldLabels[srcFld] ||
        BUILTIN_FIELD_ZH_FALLBACK[srcFld] ||
        v?.comment;
      return {
        line: stmt.startLine,
        endLine: stmt.endLine,
        unitName,
        condition,
        rhsRaw: rhs,
        resolvedValue: zh ? `${zh} (${srcFld})` : ddicSource,
        sourceKind: 'table_field',
        sourceRef: `${ddicSource} (L${stmt.startLine})`,
        literals,
        refTables,
        sourceFields,
      };
    }

    // 8. Popup-sourced variable or selection screen parameter
    if (popupTableFieldMap.has(rhsUpper)) {
      const ref = popupTableFieldMap.get(rhsUpper)!;
      sourceFields.push(ref, rhsUpper);
      return {
        line: stmt.startLine,
        endLine: stmt.endLine,
        unitName,
        condition,
        rhsRaw: rhs,
        resolvedValue: `弹窗输入 (${rhsUpper})`,
        sourceKind: 'popup',
        sourceRef: `${ref} (POPUP_GET_VALUES, L${stmt.startLine})`,
        literals,
        refTables,
        sourceFields,
      };
    }

    const vInfo = vars.get(rhsUpper);
    if (vInfo?.isParam || vInfo?.isSelOpt) {
      const selTxt = selectionTexts[rhsUpper] || vInfo.comment || vInfo.typeRef || rhsUpper;
      if (vInfo.typeRef) sourceFields.push(vInfo.typeRef);
      sourceFields.push(rhsUpper);
      return {
        line: stmt.startLine,
        endLine: stmt.endLine,
        unitName,
        condition,
        rhsRaw: rhs,
        resolvedValue: vInfo.defaultVal ? `选择屏幕 ${selTxt} (默认 '${vInfo.defaultVal}')` : `选择屏幕 ${selTxt}`,
        sourceKind: 'screen_param',
        sourceRef: `选择屏幕参数 ${rhsUpper}${vInfo.typeRef ? ` (${vInfo.typeRef})` : ''}`,
        literals: vInfo.defaultVal ? [vInfo.defaultVal] : [],
        refTables,
        sourceFields,
      };
    }

    if (vInfo?.isCounter) {
      return {
        line: stmt.startLine,
        endLine: stmt.endLine,
        unitName,
        condition,
        rhsRaw: rhs,
        resolvedValue: `递增计数 (${rhsUpper})`,
        sourceKind: 'counter',
        sourceRef: `程序计数器 (${rhsUpper})`,
        literals: [],
        refTables,
        sourceFields: [],
      };
    }

    // 9. General expression: expand any embedded constants & collect referenced variables/literals
    const usedConsts: ConstDef[] = [];
    const tokens = rhsUpper.match(/\b[A-Z_][A-Z0-9_]*\b/g) ?? [];
    for (const tok of tokens) {
      const c = constants.get(tok);
      if (c && !usedConsts.some((x) => x.name === c.name)) {
        usedConsts.push(c);
        literals.push(c.value);
      }
      if (tok.includes('-') || vars.has(tok)) {
        sourceFields.push(tok);
      }
    }
    // Also grab any struct-field inside expressions
    const exprFldRe = /([A-Z0-9_/<>-]+)-([A-Z0-9_]+)/g;
    let efm: RegExpExecArray | null;
    while ((efm = exprFldRe.exec(rhsUpper)) !== null) {
      sourceFields.push(efm[2], `${efm[1]}-${efm[2]}`);
    }

    const constNote =
      usedConsts.length > 0
        ? `含常量 ${usedConsts.map((c) => `${c.name}='${c.value}'`).join(', ')}`
        : '';

    return {
      line: stmt.startLine,
      endLine: stmt.endLine,
      unitName,
      condition,
      rhsRaw: rhs,
      resolvedValue: constNote ? `${rhs} (${constNote})` : rhs,
      sourceKind: usedConsts.length > 0 ? 'constant' : literals.length > 0 ? 'expression' : 'variable',
      sourceRef: constNote
        ? `${constNote} (L${usedConsts[0].line} → L${stmt.startLine})`
        : vInfo?.typeRef
          ? `变量 ${rhsUpper} (${vInfo.typeRef}, L${stmt.startLine})`
          : `表达式 ${rhs.slice(0, 60)} (L${stmt.startLine})`,
      constantName: usedConsts[0]?.name,
      constantDefLine: usedConsts[0]?.line,
      literals: [...new Set(literals)],
      refTables,
      sourceFields: [...new Set(sourceFields)],
    };
  };

  // ── Pass 2: Walk statements tracking control flow, struct assignment passes, DB writes & filters ──
  const completedPasses: StructPassBucket[] = [];
  const activePasses = new Map<string, StructPassBucket>(); // structVar -> current open pass
  const passCountByVar = new Map<string, number>();

  const filterBranchRows: Array<{
    fieldName: string;
    ddicRef?: string;
    occ: AbapUpgradeOccurrence;
    kindLabel: string;
  }> = [];

  const condStack: Array<{ kind: 'IF' | 'CASE'; cond: string; caseVar?: string }> = [];
  const loopStack: string[] = [];
  activeUnit = undefined;
  let passSeq = 0;

  const getCurrentCondition = (): string | undefined => {
    const parts = condStack.map((c) => c.cond).filter(Boolean);
    return parts.length > 0 ? parts.join(' 且 ') : undefined;
  };

  const ensurePass = (structVar: string, stmt: ParsedStatement): StructPassBucket => {
    const key = structVar.toUpperCase();
    let bucket = activePasses.get(key);
    if (!bucket) {
      const nextIdx = (passCountByVar.get(key) ?? 0) + 1;
      passCountByVar.set(key, nextIdx);
      const v = vars.get(key);
      const ddicType = v?.typeRef && isLikelySapDdicTable(v.typeRef) ? v.typeRef : v?.typeRef;
      const directBapi = bapiBindingsByVar.get(key)?.[0];
      bucket = {
        id: `pass_${++passSeq}_${key}`,
        structVar: key,
        ddicType,
        targetBapi: directBapi?.bapiName,
        bapiParamName: directBapi?.paramName,
        unitName: activeUnit,
        loopContext: loopStack.length > 0 ? loopStack[loopStack.length - 1] : undefined,
        passIndex: nextIdx,
        headerComment: findPrecedingComment(lineComments, stmt.startLine),
        startLine: stmt.startLine,
        endLine: stmt.endLine,
        fields: new Map(),
        fieldOrder: [],
      };
      activePasses.set(key, bucket);
    }
    bucket.endLine = Math.max(bucket.endLine, stmt.endLine);
    return bucket;
  };

  const recordStructField = (
    structVar: string,
    fieldName: string,
    rhsRaw: string,
    stmt: ParsedStatement,
  ) => {
    const sVar = structVar.toUpperCase();
    const fld = fieldName.toUpperCase();
    if (!fld || sVar === 'SY' || sVar === 'SCREEN' || sVar === 'TEXT') return;
    // Skip ALV fieldcat / layout noise structs
    if (/^(?:[LG]S_FCAT|[LG]S_FIELDCAT|[LG]S_LAYOUT|LS_SORT|GS_FCAT|GS_LAYOUT)$/.test(sVar)) return;

    const bucket = ensurePass(sVar, stmt);
    const occ = resolveRhs(rhsRaw, stmt, activeUnit, getCurrentCondition());
    if (!bucket.fields.has(fld)) {
      bucket.fields.set(fld, []);
      bucket.fieldOrder.push(fld);
    }
    bucket.fields.get(fld)!.push(occ);
  };

  const finalizePass = (
    structVar: string,
    extra?: { targetItab?: string; dbWriteTable?: string },
  ) => {
    const key = structVar.toUpperCase();
    const bucket = activePasses.get(key);
    if (!bucket || bucket.fieldOrder.length === 0) return;
    if (extra?.targetItab) {
      bucket.targetItab = extra.targetItab;
      const bapi = bapiBindingsByVar.get(extra.targetItab)?.[0];
      if (bapi) {
        bucket.targetBapi = bapi.bapiName;
        bucket.bapiParamName = bapi.paramName;
      }
      const itabInfo = vars.get(extra.targetItab);
      if (!bucket.ddicType && itabInfo?.typeRef) bucket.ddicType = itabInfo.typeRef;
    }
    if (extra?.dbWriteTable) {
      bucket.dbWriteTable = extra.dbWriteTable;
      if (!bucket.ddicType) bucket.ddicType = extra.dbWriteTable;
    }
    completedPasses.push(bucket);
    activePasses.delete(key);
  };

  for (const stmt of statements) {
    const u = stmt.upper;
    const t = stmt.text;

    // Track module scope
    const formM = u.match(/^FORM\s+([A-Z0-9_/-]+)/);
    if (formM) {
      for (const k of [...activePasses.keys()]) finalizePass(k);
      activeUnit = formM[1];
      condStack.length = 0;
      loopStack.length = 0;
      continue;
    }
    const methM = u.match(/^METHOD\s+([A-Z0-9_/~-]+)/);
    if (methM) {
      for (const k of [...activePasses.keys()]) finalizePass(k);
      activeUnit = methM[1];
      condStack.length = 0;
      loopStack.length = 0;
      continue;
    }
    const funcM = u.match(/^FUNCTION\s+([A-Z0-9_/-]+)/);
    if (funcM) {
      for (const k of [...activePasses.keys()]) finalizePass(k);
      activeUnit = funcM[1];
      condStack.length = 0;
      loopStack.length = 0;
      continue;
    }
    if (/^(?:ENDFORM|ENDMETHOD|ENDFUNCTION)\b/.test(u)) {
      for (const k of [...activePasses.keys()]) finalizePass(k);
      activeUnit = undefined;
      condStack.length = 0;
      loopStack.length = 0;
      continue;
    }

    // Track LOOP
    const loopM = u.match(/^LOOP\s+AT\s+([A-Z0-9_/-]+)/);
    if (loopM) {
      loopStack.push(`LOOP AT ${loopM[1]}`);
      continue;
    }
    if (/^ENDLOOP\b/.test(u)) {
      loopStack.pop();
      continue;
    }

    // Track IF / ELSEIF / ELSE / ENDIF & capture literal/constant condition predicates
    if (/^IF\b/.test(u)) {
      const condExpr = t.replace(/^IF\s+/i, '').trim();
      condStack.push({ kind: 'IF', cond: condExpr });
      extractConditionFilters(condExpr, stmt, 'IF 条件判断');
      continue;
    }
    if (/^ELSEIF\b/.test(u)) {
      const condExpr = t.replace(/^ELSEIF\s+/i, '').trim();
      if (condStack.length > 0 && condStack[condStack.length - 1].kind === 'IF') {
        condStack[condStack.length - 1].cond = condExpr;
      } else {
        condStack.push({ kind: 'IF', cond: condExpr });
      }
      extractConditionFilters(condExpr, stmt, 'ELSEIF 条件判断');
      continue;
    }
    if (/^ELSE\b/.test(u)) {
      if (condStack.length > 0 && condStack[condStack.length - 1].kind === 'IF') {
        const prev = condStack[condStack.length - 1].cond;
        condStack[condStack.length - 1].cond = `ELSE (非 ${prev.slice(0, 32)})`;
      }
      continue;
    }
    if (/^ENDIF\b/.test(u)) {
      for (let idx = condStack.length - 1; idx >= 0; idx -= 1) {
        if (condStack[idx].kind === 'IF') {
          condStack.splice(idx, 1);
          break;
        }
      }
      continue;
    }

    if (/^CASE\b/.test(u)) {
      const caseVar = t.replace(/^CASE\s+/i, '').trim();
      condStack.push({ kind: 'CASE', cond: '', caseVar });
      continue;
    }
    if (/^WHEN\b/.test(u)) {
      const whenVal = t.replace(/^WHEN\s+/i, '').trim();
      for (let idx = condStack.length - 1; idx >= 0; idx -= 1) {
        if (condStack[idx].kind === 'CASE') {
          const cv = condStack[idx].caseVar || 'CASE';
          condStack[idx].cond = whenVal.toUpperCase() === 'OTHERS' ? `${cv} = OTHERS` : `${cv} = ${whenVal}`;
          if (whenVal.toUpperCase() !== 'OTHERS') {
            extractConditionFilters(`${cv} = ${whenVal}`, stmt, 'CASE 分支');
          }
          break;
        }
      }
      continue;
    }
    if (/^ENDCASE\b/.test(u)) {
      for (let idx = condStack.length - 1; idx >= 0; idx -= 1) {
        if (condStack[idx].kind === 'CASE') {
          condStack.splice(idx, 1);
          break;
        }
      }
      continue;
    }

    if (/^CHECK\b/.test(u)) {
      const condExpr = t.replace(/^CHECK\s+/i, '').trim();
      extractConditionFilters(condExpr, stmt, 'CHECK 过滤');
      continue;
    }

    // Track counter increments: ADD 1 TO lv_cnt / lv_cnt = lv_cnt + 1 / lv_cnt += 1
    const addM = u.match(/^ADD\s+\d+\s+TO\s+([A-Z0-9_/-]+)/);
    if (addM) {
      const vn = addM[1];
      const existing = vars.get(vn);
      if (existing) existing.isCounter = true;
      else vars.set(vn, { name: vn, isTable: false, isParam: false, isSelOpt: false, isCounter: true, line: stmt.startLine });
      continue;
    }
    const incM = u.match(/^([A-Z0-9_/-]+)\s*(?:\+=\s*1|=\s*\1\s*\+\s*1)$/);
    if (incM) {
      const vn = incM[1];
      const existing = vars.get(vn);
      if (existing) existing.isCounter = true;
      else vars.set(vn, { name: vn, isTable: false, isParam: false, isSelOpt: false, isCounter: true, line: stmt.startLine });
      continue;
    }

    // Track SELECT WHERE predicates (capture hardcoded & mapped WHERE filters!)
    if (/^SELECT\b/.test(u) && /\bWHERE\b/.test(u)) {
      const whereIdx = u.indexOf('WHERE ');
      if (whereIdx >= 0) {
        const fromM = u.match(/\bFROM\s+([A-Z0-9_/-]+)/);
        const tbl = fromM ? normalizeTableToken(fromM[1]) : null;
        const wherePart = t
          .slice(whereIdx + 6)
          .replace(/\b(?:GROUP\s+BY|ORDER\s+BY|INTO\s+|UP\s+TO|FOR\s+ALL\s+ENTRIES)\b[\s\S]*$/i, '')
          .trim();
        extractWhereFilters(wherePart, tbl ?? undefined, stmt);
      }
      continue;
    }

    // APPEND <wa> TO <itab> -> closes current struct pass for <wa> and links it to <itab> (and BAPI!)
    const appM = u.match(/^APPEND\s+([A-Z0-9_/<>-]+)\s+TO\s+([A-Z0-9_/-]+)/);
    if (appM) {
      finalizePass(appM[1], { targetItab: appM[2] });
      continue;
    }

    // APPEND VALUE #( field = val ... ) TO <itab>
    const appValM = t.match(/^APPEND\s+VALUE\s+#?\s*\(([\s\S]+)\)\s+TO\s+([A-Za-z0-9_/-]+)/i);
    if (appValM) {
      const itab = appValM[2].toUpperCase();
      const syntheticVar = `${itab}_ROW`;
      parseValueConstructorFields(syntheticVar, appValM[1], stmt);
      finalizePass(syntheticVar, { targetItab: itab });
      continue;
    }

    // MODIFY / INSERT / UPDATE <dbtab> FROM <wa|itab>
    const dbWriteM = u.match(/^(?:MODIFY|INSERT|UPDATE)\s+([A-Z0-9_/-]+)\s+FROM\s+(?:TABLE\s+)?@?([A-Z0-9_/<>-]+)/);
    if (dbWriteM) {
      const dbTab = normalizeTableToken(dbWriteM[1]);
      const srcVar = dbWriteM[2];
      if (dbTab && isLikelySapDdicTable(dbTab)) {
        referencedTables.add(dbTab);
        if (activePasses.has(srcVar)) {
          finalizePass(srcVar, { dbWriteTable: dbTab });
        } else {
          // Link any prior completed pass whose targetItab === srcVar
          for (const p of completedPasses) {
            if (p.targetItab === srcVar && !p.dbWriteTable) {
              p.dbWriteTable = dbTab;
            }
          }
        }
      }
      continue;
    }

    // Modern ABAP: ls_hdr = VALUE #( field1 = ... field2 = ... )
    const valAssignM = t.match(
      /^(?:DATA\()?([A-Za-z0-9_/<>-]+)\)?\s*=\s*VALUE\s+(?:#|[A-Za-z0-9_/-]+)\s*\(([\s\S]+)\)$/i,
    );
    if (valAssignM) {
      parseValueConstructorFields(valAssignM[1].toUpperCase(), valAssignM[2], stmt);
      continue;
    }

    // Classic structure field assignment: ls_hdr-doc_type = lc_kr  OR  <fs_gl>-gl_account = '0021210099'
    const fieldAssignM = t.match(
      new RegExp(`^(${IDENT_RE_SRC})-([A-Za-z0-9_]+)\\s*=\\s*([\\s\\S]+)$`),
    );
    if (fieldAssignM) {
      const structVar = fieldAssignM[1];
      const fieldName = fieldAssignM[2];
      const rhs = fieldAssignM[3].trim();
      // Skip boolean comparisons accidentally matched
      if (!/^(?:IF|ELSEIF|CHECK|WHILE|WHERE)\b/i.test(structVar)) {
        recordStructField(structVar, fieldName, rhs, stmt);
      }
      continue;
    }

    // MOVE <rhs> TO <struct>-<field>
    const moveM = t.match(
      new RegExp(`^MOVE\\s+([\\s\\S]+?)\\s+TO\\s+(${IDENT_RE_SRC})-([A-Za-z0-9_]+)$`, 'i'),
    );
    if (moveM) {
      recordStructField(moveM[2], moveM[3], moveM[1], stmt);
      continue;
    }

    // CONCATENATE ... INTO <struct>-<field>
    const concatM = t.match(
      new RegExp(`^CONCATENATE\\s+([\\s\\S]+?)\\s+INTO\\s+(${IDENT_RE_SRC})-([A-Za-z0-9_]+)`, 'i'),
    );
    if (concatM) {
      recordStructField(concatM[2], concatM[3], `CONCATENATE ${concatM[1]}`, stmt);
      continue;
    }

    // CALL FUNCTION closes any open scalar struct passes bound to this BAPI
    if (/^CALL\s+FUNCTION\b/.test(u)) {
      for (const [sVar, bucket] of [...activePasses.entries()]) {
        if (bucket.targetBapi) {
          finalizePass(sVar);
        }
      }
    }
  }

  // Flush any remaining open struct passes
  for (const k of [...activePasses.keys()]) {
    finalizePass(k);
  }

  function parseValueConstructorFields(structVar: string, inner: string, stmt: ParsedStatement) {
    // Parse `field1 = expr1  field2 = expr2` inside VALUE #( ... )
    const pairRe = /\b([A-Za-z_][A-Za-z0-9_]*)\s*=\s*('[^']*'|[A-Za-z0-9_/<>()~+-]+)/g;
    let m: RegExpExecArray | null;
    while ((m = pairRe.exec(inner)) !== null) {
      recordStructField(structVar, m[1], m[2], stmt);
    }
  }

  function extractConditionFilters(condExpr: string, stmt: ParsedStatement, kindLabel: string) {
    // Match `lhs = 'VAL'`, `lhs EQ lc_const`, `lhs(1) = 'J'`, `lhs NE 'X'`, `lhs IN (...)`
    const cmpRe =
      /([A-Za-z0-9_/<>-]+(?:\(\d+\)|\+\d+\(\d+\))?)\s*(=|EQ|<>|NE|CS|CP|CA)\s*('[^']*'|[A-Za-z_][A-Za-z0-9_]*)/gi;
    let m: RegExpExecArray | null;
    while ((m = cmpRe.exec(condExpr)) !== null) {
      const lhsRaw = m[1].toUpperCase();
      const op = m[2].toUpperCase();
      const rhsRaw = m[3].trim();
      const rhsUpper = rhsRaw.toUpperCase();
      // Ignore sy-subrc = 0 and initial checks
      if (lhsRaw === 'SY-SUBRC' || lhsRaw === 'SY-TABIX') continue;
      const isLit = /^'[^']*'$/.test(rhsRaw);
      const isConst = constants.has(rhsUpper);
      if (!isLit && !isConst) continue;

      const cleanLhs = lhsRaw.replace(/(?:\+\d+)?\(\d+\)$/, '');
      const fieldName = cleanLhs.includes('-') ? cleanLhs.split('-').pop()! : cleanLhs;
      if (!fieldName || /^(?:ABAP_TRUE|ABAP_FALSE|SPACE|SY)$/.test(fieldName)) continue;

      const litVal = isLit ? rhsRaw.slice(1, -1) : constants.get(rhsUpper)!.value;
      const cDef = isConst ? constants.get(rhsUpper) : undefined;
      let ddicRef: string | undefined;
      if (cleanLhs.includes('-')) {
        const [vPart, fPart] = cleanLhs.split('-');
        const vInfo = vars.get(vPart);
        if (vInfo?.fromTable) ddicRef = `${vInfo.fromTable}-${fPart}`;
        else if (vInfo?.typeRef && isLikelySapDdicTable(vInfo.typeRef)) ddicRef = `${vInfo.typeRef}-${fPart}`;
      }

      filterBranchRows.push({
        fieldName,
        ddicRef,
        kindLabel,
        occ: {
          line: stmt.startLine,
          endLine: stmt.endLine,
          unitName: activeUnit,
          condition: condExpr,
          rhsRaw: `${lhsRaw} ${op} ${rhsRaw}`,
          resolvedValue: `${op} '${litVal}'`,
          sourceKind: isConst ? 'constant' : 'literal',
          sourceRef: isConst
            ? `${kindLabel} · 常量 ${cDef!.name}='${litVal}' (L${cDef!.line} → L${stmt.startLine})`
            : `${kindLabel} · 硬编码 '${litVal}' (L${stmt.startLine})`,
          constantName: cDef?.name,
          constantDefLine: cDef?.line,
          literals: [litVal],
          refTables: ddicRef ? [ddicRef.split('-')[0]] : [],
          sourceFields: [cleanLhs, fieldName],
        },
      });
    }
  }

  function extractWhereFilters(wherePart: string, tableName: string | undefined, stmt: ParsedStatement) {
    const cmpRe =
      /(?:[A-Za-z0-9_]+~)?([A-Za-z0-9_]+)\s*(=|EQ|<>|NE|IN|LIKE)\s*(\([^)]+\)|'[^']*'|@?[A-Za-z_][A-Za-z0-9_]*)/gi;
    let m: RegExpExecArray | null;
    while ((m = cmpRe.exec(wherePart)) !== null) {
      const fld = m[1].toUpperCase();
      const op = m[2].toUpperCase();
      const rhsRaw = m[3].trim();
      const rhsNoAt = rhsRaw.replace(/^@/, '').toUpperCase();
      const lits = extractStringLiterals(rhsRaw);
      const cDef = constants.get(rhsNoAt);
      if (cDef) lits.push(cDef.value);
      const vInfo = vars.get(rhsNoAt);

      // Keep WHERE predicates that either use a literal/constant OR reference a parameter/variable
      if (lits.length === 0 && !vInfo) continue;

      const ddicRef = tableName ? `${tableName}-${fld}` : undefined;
      filterBranchRows.push({
        fieldName: fld,
        ddicRef,
        kindLabel: `SELECT ${tableName || ''} WHERE`,
        occ: {
          line: stmt.startLine,
          endLine: stmt.endLine,
          unitName: activeUnit,
          rhsRaw: `${fld} ${op} ${rhsRaw}`,
          resolvedValue:
            lits.length > 0
              ? `${op} ${lits.map((x) => `'${x}'`).join(', ')}`
              : `${op} ${rhsNoAt}${vInfo?.defaultVal ? ` (默认 '${vInfo.defaultVal}')` : ''}`,
          sourceKind: cDef ? 'constant' : lits.length > 0 ? 'literal' : vInfo?.isParam || vInfo?.isSelOpt ? 'screen_param' : 'variable',
          sourceRef: tableName
            ? `SELECT ${tableName} WHERE (L${stmt.startLine})${cDef ? ` · 常量 ${cDef.name}` : ''}`
            : `SELECT WHERE (L${stmt.startLine})`,
          constantName: cDef?.name,
          constantDefLine: cDef?.line,
          literals: vInfo?.defaultVal ? [...lits, vInfo.defaultVal] : lits,
          refTables: tableName ? [tableName] : [],
          sourceFields: [ddicRef || fld, fld, rhsNoAt],
        },
      });
    }
  }

  // ── Helper: Resolve Chinese field label from live DDIC / local TYPES / fallback ──
  const resolveFieldLabel = (
    fieldName: string,
    ddicType?: string,
    ddicRef?: string,
  ): string | undefined => {
    const fn = fieldName.toUpperCase();
    if (ddicRef && fieldLabels[ddicRef.toUpperCase()]) return fieldLabels[ddicRef.toUpperCase()];
    if (ddicType && fieldLabels[`${ddicType.toUpperCase()}-${fn}`]) {
      return fieldLabels[`${ddicType.toUpperCase()}-${fn}`];
    }
    if (ddicType && localTypes.get(ddicType.toUpperCase())?.get(fn)?.comment) {
      return localTypes.get(ddicType.toUpperCase())!.get(fn)!.comment;
    }
    if (fieldLabels[fn]) return fieldLabels[fn];
    if (BUILTIN_FIELD_ZH_FALLBACK[fn]) return BUILTIN_FIELD_ZH_FALLBACK[fn];
    return undefined;
  };

  // ── Helper: Evaluate user mapping rules against one row ──
  const evaluateRowAgainstRules = (
    rowBase: Omit<AbapUpgradeAuditRow, 'highlight' | 'matchedRules' | 'suggestedChange'>,
  ): {
    highlight: UpgradeHighlightLevel;
    matchedRules: AbapUpgradeRuleMatch[];
    suggestedChange: string;
  } => {
    const allLiterals = [...new Set(rowBase.occurrences.flatMap((o) => o.literals))];
    const allSourceFields = [...new Set(rowBase.occurrences.flatMap((o) => o.sourceFields))];
    const allConstNames = [
      ...new Set(rowBase.occurrences.map((o) => o.constantName).filter((x): x is string => Boolean(x))),
    ];
    const hasHardcode = rowBase.isHardcoded;

    if (enabledRules.length === 0) {
      // Zero-rule baseline audit: softly mark hardcoded constants/literals worth checking
      return {
        highlight: hasHardcode && allLiterals.some((l) => l.trim().length > 0) ? 'hardcode_notice' : 'none',
        matchedRules: [],
        suggestedChange:
          hasHardcode && allLiterals.some((l) => l.trim().length > 0)
            ? '硬编码值（可在上方配置映射规则或手动标黄）'
            : '',
      };
    }

    const matchedRules: AbapUpgradeRuleMatch[] = [];
    let bestLevel: UpgradeHighlightLevel = 'none';
    const rank: Record<UpgradeHighlightLevel, number> = {
      none: 0,
      hardcode_notice: 1,
      dynamic_hit: 2,
      branch_hit: 3,
      hardcode_hit: 4,
    };

    const promote = (lvl: UpgradeHighlightLevel) => {
      if (rank[lvl] > rank[bestLevel]) bestLevel = lvl;
    };

    for (const rule of enabledRules) {
      const expanded = expandFieldAliases(rule.fieldAliases, expandCommon);
      const fieldHit =
        expanded.size > 0
          ? fieldMatchesRuleAliases(
              {
                fieldName: rowBase.fieldName,
                ddicRef: rowBase.ddicRef,
                fieldLabel: rowBase.fieldLabel,
                sourceFields: allSourceFields,
                constantNames: allConstNames,
              },
              expanded,
              rule.fieldAliases,
            )
          : false;

      if (rule.mode === 'value_map') {
        const oldVal = (rule.oldValue ?? '').trim();
        const newVal = (rule.newValue ?? '').trim();
        const matchedLit = oldVal
          ? allLiterals.find((lit) => literalMatchesValue(lit, oldVal, 'exact'))
          : undefined;

        if (matchedLit !== undefined && (fieldHit || expanded.size === 0 || oldVal.length >= 4)) {
          const isBranch = rowBase.isMultiBranch;
          promote(isBranch ? 'branch_hit' : 'hardcode_hit');
          matchedRules.push({
            ruleId: rule.id,
            ruleLabel: rule.label,
            mode: rule.mode,
            matchKind: isBranch ? 'branch' : 'hardcode',
            matchReason: `硬编码命中 '${matchedLit}'`,
            suggestedChange: newVal
              ? `'${matchedLit}' → '${newVal}'${rule.note ? `（${rule.note}）` : ''}`
              : rule.note || `需改造原值 '${matchedLit}'`,
          });
        } else if (fieldHit) {
          if (rowBase.isMultiBranch) {
            promote('branch_hit');
            matchedRules.push({
              ruleId: rule.id,
              ruleLabel: rule.label,
              mode: rule.mode,
              matchKind: 'branch',
              matchReason: `多分支/拼接逻辑涉及「${rule.label}」`,
              suggestedChange: oldVal && newVal
                ? `核查分支逻辑（映射 ${oldVal} → ${newVal}）`
                : rule.note || `核查「${rule.label}」各分支赋值`,
            });
          } else {
            promote(hasHardcode && !oldVal ? 'hardcode_hit' : 'dynamic_hit');
            matchedRules.push({
              ruleId: rule.id,
              ruleLabel: rule.label,
              mode: rule.mode,
              matchKind: hasHardcode && !oldVal ? 'hardcode' : 'dynamic',
              matchReason: hasHardcode
                ? `字段命中「${rule.label}」（当前硬编码 ${allLiterals.map((x) => `'${x}'`).join('/')}）`
                : `字段语义命中「${rule.label}」（动态来源）`,
              suggestedChange: oldVal && newVal
                ? `核查上游来源或加映射转换（${oldVal} → ${newVal}）`
                : rule.note || `确认「${rule.label}」是否需要映射转换`,
            });
          }
        }
      } else if (rule.mode === 'prefix_map') {
        const oldPref = (rule.oldValue ?? '').trim();
        const newPref = (rule.newValue ?? '').trim();
        const matchedLit = oldPref
          ? allLiterals.find((lit) => literalMatchesValue(lit, oldPref, 'prefix'))
          : undefined;
        if (matchedLit !== undefined && (fieldHit || expanded.size === 0 || oldPref.replace(/\*+$/, '').length >= 4)) {
          const isBranch = rowBase.isMultiBranch;
          promote(isBranch ? 'branch_hit' : 'hardcode_hit');
          matchedRules.push({
            ruleId: rule.id,
            ruleLabel: rule.label,
            mode: rule.mode,
            matchKind: isBranch ? 'branch' : 'hardcode',
            matchReason: `前缀命中 '${matchedLit}'（规则 ${oldPref}）`,
            suggestedChange: newPref
              ? `前缀 ${oldPref} → ${newPref}${rule.note ? `（${rule.note}）` : ''}`
              : rule.note || `核对前缀 ${oldPref} 映射`,
          });
        } else if (fieldHit) {
          promote(rowBase.isMultiBranch ? 'branch_hit' : 'dynamic_hit');
          matchedRules.push({
            ruleId: rule.id,
            ruleLabel: rule.label,
            mode: rule.mode,
            matchKind: rowBase.isMultiBranch ? 'branch' : 'dynamic',
            matchReason: `字段命中「${rule.label}」`,
            suggestedChange:
              oldPref && newPref
                ? `核对编码前缀规则（${oldPref} → ${newPref}）`
                : rule.note || `核对「${rule.label}」前缀映射`,
          });
        }
      } else if (rule.mode === 'lookup_table') {
        if (fieldHit) {
          const targetTbl = (rule.newValue ?? '').trim() || '映射配置表';
          const level: UpgradeHighlightLevel = rowBase.isMultiBranch
            ? 'branch_hit'
            : hasHardcode
              ? 'hardcode_hit'
              : 'dynamic_hit';
          promote(level);
          matchedRules.push({
            ruleId: rule.id,
            ruleLabel: rule.label,
            mode: rule.mode,
            matchKind: level === 'hardcode_hit' ? 'hardcode' : level === 'branch_hit' ? 'branch' : 'dynamic',
            matchReason: `需改查配置/映射表（${rule.label}）`,
            suggestedChange: `改为查表 ${targetTbl}${rule.note ? `（${rule.note}）` : ''}`,
          });
        }
      } else if (rule.mode === 'field_watch') {
        if (fieldHit) {
          const level: UpgradeHighlightLevel = rowBase.isMultiBranch
            ? 'branch_hit'
            : hasHardcode
              ? 'hardcode_hit'
              : 'dynamic_hit';
          promote(level);
          matchedRules.push({
            ruleId: rule.id,
            ruleLabel: rule.label,
            mode: rule.mode,
            matchKind: level === 'hardcode_hit' ? 'hardcode' : level === 'branch_hit' ? 'branch' : 'dynamic',
            matchReason: `重点关注字段「${rule.label}」`,
            suggestedChange: rule.note || `人工确认「${rule.label}」改造方式`,
          });
        }
      }
    }

    const suggestedChange = [...new Set(matchedRules.map((m) => m.suggestedChange))].join('；');
    return { highlight: bestLevel, matchedRules, suggestedChange };
  };

  // ── Pass 3: Build final grouped audit tables ──
  const groups: AbapUpgradeAuditGroup[] = [];
  const usedConstantNames = new Set<string>();

  // Count total passes per targetBapi+bapiParamName so multi-line passes get clean "第 1 类 / 第 2 类" labels
  const bapiParamCounts = new Map<string, number>();
  for (const p of completedPasses) {
    if (p.targetBapi && p.bapiParamName) {
      const key = `${p.targetBapi}::${p.bapiParamName}`;
      bapiParamCounts.set(key, (bapiParamCounts.get(key) ?? 0) + 1);
    }
  }
  const bapiParamSeen = new Map<string, number>();

  for (const p of completedPasses) {
    let kind: AbapUpgradeAuditGroup['kind'] = 'output_struct';
    let title = `结构 ${p.structVar}`;
    const subParts: string[] = [];

    if (p.targetBapi && p.bapiParamName) {
      kind = 'bapi_struct';
      const key = `${p.targetBapi}::${p.bapiParamName}`;
      const totalForParam = bapiParamCounts.get(key) ?? 1;
      const idx = (bapiParamSeen.get(key) ?? 0) + 1;
      bapiParamSeen.set(key, idx);
      const commentHint = p.headerComment ? `：${p.headerComment}` : '';
      title =
        totalForParam > 1
          ? `${p.bapiParamName} · 第 ${idx} 组${commentHint}`
          : `${p.bapiParamName}${commentHint || ` (${p.structVar})`}`;
      subParts.push(`→ ${p.targetBapi}`);
    } else if (p.dbWriteTable) {
      kind = 'db_write';
      const tDesc = options.tableLabels?.[p.dbWriteTable];
      title = `落库表 ${p.dbWriteTable}${tDesc ? ` (${tDesc})` : ''}`;
    } else if (p.targetItab) {
      const commentHint = p.headerComment ? ` · ${p.headerComment}` : '';
      title = `输出内表 ${p.targetItab} (${p.structVar})${commentHint}`;
    } else if (p.ddicType) {
      title = `结构 ${p.structVar} (${p.ddicType})`;
    }

    if (p.loopContext) subParts.push(p.loopContext);
    if (p.unitName) subParts.push(p.unitName);
    subParts.push(`L${p.startLine}-L${p.endLine}`);

    const rows: AbapUpgradeAuditRow[] = [];
    for (const fld of p.fieldOrder) {
      const occs = p.fields.get(fld) ?? [];
      if (occs.length === 0) continue;

      for (const o of occs) {
        if (o.constantName) usedConstantNames.add(o.constantName);
      }

      const ddicRef = p.ddicType && isLikelySapDdicTable(p.ddicType) ? `${p.ddicType}-${fld}` : undefined;
      const fieldLabel = resolveFieldLabel(fld, p.ddicType, ddicRef);
      const isMultiBranch =
        occs.length > 1 ||
        occs.some((o) => Boolean(o.condition) || o.rhsRaw.startsWith('CONCATENATE'));
      const isHardcoded = occs.some((o) => o.sourceKind === 'constant' || o.sourceKind === 'literal');

      let valueDisplay: string;
      let sourceDisplay: string;
      if (occs.length === 1) {
        const o = occs[0];
        valueDisplay = o.condition ? `${o.condition} 时：${o.resolvedValue}` : o.resolvedValue;
        sourceDisplay = o.sourceRef;
      } else {
        valueDisplay = occs
          .slice(0, 4)
          .map((o) => (o.condition ? `${o.condition} → ${o.resolvedValue}` : o.resolvedValue))
          .join('；');
        if (occs.length > 4) valueDisplay += ` …(共${occs.length}分支)`;
        const uniqueSources = [...new Set(occs.map((o) => o.sourceRef))];
        sourceDisplay = uniqueSources.slice(0, 3).join('；');
        if (uniqueSources.length > 3) sourceDisplay += ` …(+${uniqueSources.length - 3})`;
      }

      const relatedLines = [
        ...new Set([
          ...occs.map((o) => o.line),
          ...occs.map((o) => o.constantDefLine).filter((n): n is number => typeof n === 'number'),
        ]),
      ].sort((a, b) => a - b);

      const refTables = [...new Set(occs.flatMap((o) => o.refTables))];
      if (p.ddicType && isLikelySapDdicTable(p.ddicType) && !refTables.includes(p.ddicType)) {
        refTables.unshift(p.ddicType);
      }

      const rowBase = {
        id: `${p.id}::${fld}`,
        groupId: p.id,
        fieldName: fld,
        ddicRef,
        fieldLabel,
        valueDisplay,
        sourceDisplay,
        line: occs[0].line,
        endLine: occs[occs.length - 1].endLine,
        relatedLines,
        unitName: p.unitName,
        isMultiBranch,
        isHardcoded,
        occurrences: occs,
        refTables,
      };
      const evalRes = evaluateRowAgainstRules(rowBase);
      rows.push({ ...rowBase, ...evalRes });
    }

    if (rows.length > 0) {
      groups.push({
        id: p.id,
        kind,
        title,
        subtitle: subParts.join(' · '),
        structVar: p.structVar,
        ddicType: p.ddicType,
        targetBapi: p.targetBapi,
        bapiParamName: p.bapiParamName,
        startLine: p.startLine,
        endLine: p.endLine,
        rows,
      });
    }
  }

  // Filter & Branch Conditions Group (deduped by fieldName + line)
  if (filterBranchRows.length > 0) {
    const groupId = 'grp_filter_branch';
    const byKey = new Map<string, { fieldName: string; ddicRef?: string; occs: AbapUpgradeOccurrence[] }>();
    for (const item of filterBranchRows) {
      const k = `${item.ddicRef || item.fieldName}::${item.occ.line}`;
      const cur = byKey.get(k);
      if (cur) cur.occs.push(item.occ);
      else byKey.set(k, { fieldName: item.fieldName, ddicRef: item.ddicRef, occs: [item.occ] });
    }
    const rows: AbapUpgradeAuditRow[] = [];
    for (const [k, item] of byKey.entries()) {
      for (const o of item.occs) {
        if (o.constantName) usedConstantNames.add(o.constantName);
      }
      const tbl = item.ddicRef?.includes('-') ? item.ddicRef.split('-')[0] : undefined;
      const fieldLabel = resolveFieldLabel(item.fieldName, tbl, item.ddicRef);
      const isHardcoded = item.occs.some((o) => o.sourceKind === 'constant' || o.sourceKind === 'literal');
      const relatedLines = [
        ...new Set([
          ...item.occs.map((o) => o.line),
          ...item.occs.map((o) => o.constantDefLine).filter((n): n is number => typeof n === 'number'),
        ]),
      ].sort((a, b) => a - b);

      const rowBase = {
        id: `${groupId}::${k}`,
        groupId,
        fieldName: item.fieldName,
        ddicRef: item.ddicRef,
        fieldLabel,
        valueDisplay: item.occs.map((o) => o.resolvedValue).join('；'),
        sourceDisplay: item.occs.map((o) => o.sourceRef).join('；'),
        line: item.occs[0].line,
        endLine: item.occs[item.occs.length - 1].endLine,
        relatedLines,
        unitName: item.occs[0].unitName,
        isMultiBranch: false,
        isHardcoded,
        occurrences: item.occs,
        refTables: [...new Set(item.occs.flatMap((o) => o.refTables))],
      };
      const evalRes = evaluateRowAgainstRules(rowBase);
      rows.push({ ...rowBase, ...evalRes });
    }
    if (rows.length > 0) {
      groups.push({
        id: groupId,
        kind: 'filter_branch',
        title: '查询过滤与条件分支中的硬编码 / 参数',
        subtitle: `SELECT WHERE · IF / CASE / CHECK（共 ${rows.length} 处）`,
        startLine: rows[0].line,
        endLine: rows[rows.length - 1].endLine,
        rows,
      });
    }
  }

  // Standalone CONSTANTS Group (all program constants, especially ones not already expanded in struct passes)
  if (constants.size > 0) {
    const groupId = 'grp_constants';
    const rows: AbapUpgradeAuditRow[] = [];
    for (const c of constants.values()) {
      const ddicRef = c.typeRef && c.typeRef.includes('-') ? c.typeRef : undefined;
      const fieldLabel =
        c.comment ||
        resolveFieldLabel(c.typeRef?.split('-').pop() || c.name, ddicRef?.split('-')[0], ddicRef);
      const occ: AbapUpgradeOccurrence = {
        line: c.line,
        endLine: c.line,
        rhsRaw: `'${c.value}'`,
        resolvedValue: `固定 '${c.value}'`,
        sourceKind: 'constant',
        sourceRef: `CONSTANTS ${c.name}${c.typeRef ? ` TYPE ${c.typeRef}` : ''} (L${c.line})${usedConstantNames.has(c.name) ? ' · 已在逻辑中引用' : ''}`,
        constantName: c.name,
        constantDefLine: c.line,
        literals: [c.value],
        refTables: ddicRef ? [ddicRef.split('-')[0]] : [],
        sourceFields: [c.name, ...(c.typeRef ? [c.typeRef] : [])],
      };
      const rowBase = {
        id: `${groupId}::${c.name}`,
        groupId,
        fieldName: c.name,
        ddicRef: c.typeRef,
        fieldLabel,
        valueDisplay: `固定 '${c.value}'`,
        sourceDisplay: occ.sourceRef,
        line: c.line,
        endLine: c.line,
        relatedLines: [c.line],
        isMultiBranch: false,
        isHardcoded: true,
        occurrences: [occ],
        refTables: occ.refTables,
      };
      const evalRes = evaluateRowAgainstRules(rowBase);
      rows.push({ ...rowBase, ...evalRes });
    }
    if (rows.length > 0) {
      groups.push({
        id: groupId,
        kind: 'constants',
        title: '程序常量定义 (CONSTANTS)',
        subtitle: `共 ${rows.length} 个常量（修改常量定义可同步影响所有引用点）`,
        startLine: rows[0].line,
        endLine: rows[rows.length - 1].endLine,
        rows,
      });
    }
  }

  // Sort groups: bapi_struct -> db_write -> output_struct -> filter_branch -> constants
  const groupRank: Record<AbapUpgradeAuditGroup['kind'], number> = {
    bapi_struct: 1,
    db_write: 2,
    output_struct: 3,
    filter_branch: 4,
    constants: 5,
  };
  groups.sort((a, b) => {
    const r = groupRank[a.kind] - groupRank[b.kind];
    if (r !== 0) return r;
    return a.startLine - b.startLine;
  });

  // Compute stats
  let totalRows = 0;
  let hardcodeHits = 0;
  let branchHits = 0;
  let dynamicHits = 0;
  let hardcodeNotices = 0;
  for (const g of groups) {
    for (const r of g.rows) {
      totalRows += 1;
      if (r.highlight === 'hardcode_hit') hardcodeHits += 1;
      else if (r.highlight === 'branch_hit') branchHits += 1;
      else if (r.highlight === 'dynamic_hit') dynamicHits += 1;
      else if (r.highlight === 'hardcode_notice') hardcodeNotices += 1;
    }
  }

  return {
    objectName,
    groups,
    referencedTables: [...referencedTables].slice(0, 12),
    stats: {
      totalGroups: groups.length,
      totalRows,
      hardcodeHits,
      branchHits,
      dynamicHits,
      hardcodeNotices,
      highlightedTotal: hardcodeHits + branchHits + dynamicHits,
      constantsCount: constants.size,
    },
  };
}
