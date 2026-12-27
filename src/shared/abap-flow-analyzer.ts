export type AbapFlowNodeKind =
  | 'input'
  | 'table_read'
  | 'unit_card'
  | 'entry'
  | 'query'
  | 'loop'
  | 'branch'
  | 'call'
  | 'throw'
  | 'write'
  | 'output'
  | 'table_write'
  | 'bapi_out'
  | 'error_out'
  | 'alv_out';

export type AbapFlowLane = 'left' | 'center' | 'right';

export interface AbapFlowNode {
  id: string;
  lane: AbapFlowLane;
  kind: AbapFlowNodeKind;
  title: string;
  subtitle?: string;
  badge?: string;
  unitId?: string;
  depth?: number;
  startLine: number;
  endLine: number;
  codePreview?: string;
  tables?: string[];
  targetUnitId?: string;
  messageCode?: string;
  riskHint?: string;
  isNoise?: boolean;
  tags?: string[];
}

export interface AbapFlowEdge {
  id: string;
  from: string;
  to: string;
  kind: 'flow' | 'read' | 'write' | 'error' | 'call' | 'branch_false';
  label?: string;
}

export interface AbapFlowUnit {
  id: string;
  name: string;
  kind: 'MAIN' | 'FORM' | 'METHOD' | 'FUNCTION' | 'EVENT';
  comment?: string;
  category: 'business' | 'utility';
  startLine: number;
  endLine: number;
  nodeCount: number;
  coreNodeCount: number;
  readTables: string[];
  writeTables: string[];
  bapiCalls: string[];
  throws: string[];
  callsUnits: string[];
  hasAlv?: boolean;
}

export interface AbapFlowRiskFlag {
  id: string;
  severity: 'warn' | 'err';
  title: string;
  detail: string;
  line: number;
  nodeId?: string;
  unitId?: string;
}

export interface AbapFlowGraph {
  objectName: string;
  objectType: string;
  serverName?: string;
  isDemo?: boolean;
  totalLines: number;
  units: AbapFlowUnit[];
  nodes: AbapFlowNode[];
  edges: AbapFlowEdge[];
  risks: AbapFlowRiskFlag[];
  stats: {
    readTables: number;
    writeTables: number;
    calls: number;
    throws: number;
    branches: number;
    loops: number;
    businessUnits: number;
    utilityUnits: number;
  };
}

export interface AbapFlowLayoutNode extends AbapFlowNode {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AbapFlowLayoutEdge extends AbapFlowEdge {
  path: string;
  labelX: number;
  labelY: number;
}

export interface AbapFlowLayout {
  mode: 'macro' | 'detail';
  width: number;
  height: number;
  lanes: Array<{
    id: AbapFlowLane;
    title: string;
    x: number;
    width: number;
    count: number;
  }>;
  nodes: AbapFlowLayoutNode[];
  edges: AbapFlowLayoutEdge[];
}

const SAP_TABLE_HINTS: Record<string, string> = {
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
  WWWDATA: 'SMW0 模板对象',
};

const SKIP_SQL_KEYWORDS = new Set([
  'SINGLE',
  'DISTINCT',
  'INTO',
  'TABLE',
  'CORRESPONDING',
  'FIELDS',
  'OF',
  'WHERE',
  'CLIENT',
  'SPECIFIED',
  'BYPASSING',
  'BUFFER',
  'UP',
  'TO',
  'ROWS',
  'AS',
  'INNER',
  'LEFT',
  'OUTER',
  'RIGHT',
  'JOIN',
  'ON',
  'FOR',
  'ALL',
  'ENTRIES',
  'IN',
  'PACKAGE',
  'SIZE',
  'GROUP',
  'ORDER',
  'BY',
  'HAVING',
  'ENDSELECT',
  'SCREEN',
  'VALUES',
  'FROM',
  'SET',
  'LINE',
  'INDEX',
  'TRANSPORTING',
]);

const INTERNAL_VAR_PREFIX_RE = /^(?:[LGICEMRXP][TSWV]|WA|FS|ITAB|GTAB|LTAB|MTAB|RTAB|STAB|TAB|STR|ROW|REC|FLD|VAL|OUT|INP|TMP|S|T|W)_/i;

const UI_HELPER_UNIT_RE =
  /^(?:FRM_|F_)?(?:INIT_SCREEN|SET_SCREEN|MODIFY_SCREEN|SET_PF_STATUS|SET_STATUS|PF_STATUS|SET_TITLE|SET_HELP|F4_|APPEND_COL|BUILD_FIELDCAT|SET_FIELDCAT|FIELDCAT|SET_LAYOUT|REFRESH_DISPLAY|REFRESH_ALV|ADD_WARN|ADD_MSG|SET_MSG|ADD_OVF|CLR_X|CLEAR_|CONV_INPUT|FORMAT_|DOWNLOAD_EXCEL|DOWNLOAD_TEMPLATE|GET_FILENAME|SEL_FILE|SHOW_LOG|AT SELECTION-SCREEN)/i;

const UI_HELPER_FM_RE =
  /^(?:CONVERSION_EXIT_|F4IF_|DYNP_|POPUP_|SAPGUI_PROGRESS|GET_GLOBALS_FROM_SLVC|TB_LIMIT_WS_FILENAME|KD_GET_FILENAME|DOWNLOAD_WEB_OBJECT|GUI_DOWNLOAD|GUI_UPLOAD|WS_FILENAME|HELP_VALUES|ICON_CREATE|LVC_FIELDCATALOG|REUSE_ALV_FIELDCATALOG)/i;

interface ParsedStatement {
  text: string;
  startLine: number;
  endLine: number;
  commentHint?: string;
}

function cleanMeaningfulComment(raw: string): string | null {
  const cleaned = raw
    .replace(/^[*"]+\s*/, '')
    .replace(/^&\s*/, '')
    .replace(/^[-=─━*_+~#\s]+/, '')
    .replace(/[-=─━*_+~#\s]+$/, '')
    .trim();
  if (!cleaned) return null;
  if (/^[&*=─━\-_+~#\\/.\s]+$/.test(cleaned)) return null;
  if (/^(?:Form|Method|Function|Report|Include|Class|Text|Definitions?)\s+[A-Za-z0-9_\/~-]+$/i.test(cleaned)) {
    return null;
  }
  if (/^-->|^<--|^->|^<-/.test(cleaned)) return null;
  return cleaned.slice(0, 68);
}

function stripInlineComment(line: string): { code: string; inlineComment?: string } {
  let inSingle = false;
  let inTemplate = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === "'" && !inTemplate) {
      inSingle = !inSingle;
      continue;
    }
    if (ch === '|' && !inSingle) {
      inTemplate = !inTemplate;
      continue;
    }
    if (ch === '"' && !inSingle && !inTemplate) {
      return {
        code: line.slice(0, i),
        inlineComment: cleanMeaningfulComment(line.slice(i + 1)) ?? undefined,
      };
    }
  }
  return { code: line };
}

function splitAbapStatements(source: string): ParsedStatement[] {
  const rawLines = source.split(/\r?\n/);
  const statements: ParsedStatement[] = [];

  let buf = '';
  let stmtStart = 0;
  let pendingComment = '';
  let currentComment = '';

  const flushStmt = (text: string, sLine: number, eLine: number, hint?: string) => {
    const cleaned = text.replace(/\s+/g, ' ').trim();
    if (!cleaned) return;
    statements.push({
      text: cleaned,
      startLine: sLine,
      endLine: eLine,
      ...(hint ? { commentHint: hint } : {}),
    });
  };

  for (let i = 0; i < rawLines.length; i += 1) {
    const lineNo = i + 1;
    const raw = rawLines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      if (!buf.trim()) pendingComment = '';
      continue;
    }

    if (raw.startsWith('*') || trimmed.startsWith('"')) {
      const meaningful = cleanMeaningfulComment(trimmed);
      // Only overwrite pendingComment when comment line carries real prose (never decoration bars like *&---*)
      if (meaningful) {
        pendingComment = meaningful;
      }
      continue;
    }

    const { code, inlineComment } = stripInlineComment(raw);
    if (!code.trim()) {
      if (inlineComment) pendingComment = inlineComment;
      continue;
    }

    let inSingle = false;
    let inTemplate = false;
    let segStart = 0;

    for (let j = 0; j < code.length; j += 1) {
      const ch = code[j];
      if (ch === "'" && !inTemplate) {
        inSingle = !inSingle;
        continue;
      }
      if (ch === '|' && !inSingle) {
        inTemplate = !inTemplate;
        continue;
      }
      if (ch === '.' && !inSingle && !inTemplate) {
        const piece = code.slice(segStart, j);
        if (!buf.trim()) {
          stmtStart = lineNo;
          currentComment = pendingComment || inlineComment || '';
          pendingComment = '';
        }
        buf += ' ' + piece;
        flushStmt(buf, stmtStart, lineNo, currentComment || inlineComment);
        buf = '';
        currentComment = '';
        segStart = j + 1;
      }
    }

    const tail = code.slice(segStart);
    if (tail.trim()) {
      if (!buf.trim()) {
        stmtStart = lineNo;
        currentComment = pendingComment || inlineComment || '';
        pendingComment = '';
      }
      buf += ' ' + tail;
    }
  }

  if (buf.trim()) {
    flushStmt(buf, stmtStart || rawLines.length, rawLines.length, currentComment);
  }

  return statements;
}

function isLikelyInternalVar(name: string): boolean {
  const up = name.toUpperCase();
  if (SKIP_SQL_KEYWORDS.has(up)) return true;
  if (up.startsWith('<') || up.startsWith('@') || up.includes('-') || up.includes('~')) return true;
  if (INTERNAL_VAR_PREFIX_RE.test(up)) return true;
  if (/^(?:SY|SCREEN|ME|SUPER|LO_|LR_|GO_|GR_|IV_|EV_|CV_|PV_|SV_|SO_|PO_)/i.test(up)) return true;
  return false;
}

function extractSelectTables(stmt: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const re = /\b(?:FROM|JOIN)\s+([A-Za-z_\/][A-Za-z0-9_\/]{1,29})\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(stmt)) !== null) {
    const tbl = m[1].toUpperCase();
    if (isLikelyInternalVar(tbl)) continue;
    if (!seen.has(tbl)) {
      seen.add(tbl);
      found.push(tbl);
    }
  }
  return found;
}

function extractWriteTable(stmt: string): { op: string; table: string } | null {
  // Reject obvious internal table / screen operations right away
  if (
    /\b(?:INTO\s+TABLE|INTO\s+DATA|INDEX\b|TRANSPORTING\b|ADJACENT\s+DUPLICATES|MODIFY\s+SCREEN|DELETE\s+SCREEN|INSERT\s+INITIAL\s+LINE|INSERT\s+LINES\s+OF|MODIFY\s+CURRENT\s+LINE|MODIFY\s+LINE)\b/i.test(
      stmt,
    )
  ) {
    return null;
  }
  // OpenSQL DB writes strictly match:
  // INSERT [INTO] <dbtab> VALUES|FROM ...
  // UPDATE <dbtab> SET|FROM ...
  // MODIFY <dbtab> FROM ...
  // DELETE FROM <dbtab> ...  OR  DELETE <dbtab> FROM TABLE ...
  let op = '';
  let candidate = '';

  const mInsert = /^INSERT\s+(?:INTO\s+)?([A-Za-z_\/][A-Za-z0-9_\/]{2,29})\s+(?:FROM|VALUES|CLIENT)\b/i.exec(stmt);
  const mUpdate = /^UPDATE\s+([A-Za-z_\/][A-Za-z0-9_\/]{2,29})\s+(?:SET|FROM|CLIENT)\b/i.exec(stmt);
  const mModify = /^MODIFY\s+([A-Za-z_\/][A-Za-z0-9_\/]{2,29})\s+(?:FROM|CLIENT)\b/i.exec(stmt);
  const mDeleteFrom = /^DELETE\s+FROM\s+([A-Za-z_\/][A-Za-z0-9_\/]{2,29})\b/i.exec(stmt);
  const mDeleteTab = /^DELETE\s+([A-Za-z_\/][A-Za-z0-9_\/]{2,29})\s+FROM\s+(?:TABLE\b|\S+)/i.exec(stmt);

  if (mInsert) {
    op = 'INSERT';
    candidate = mInsert[1].toUpperCase();
  } else if (mUpdate) {
    op = 'UPDATE';
    candidate = mUpdate[1].toUpperCase();
  } else if (mModify) {
    op = 'MODIFY';
    candidate = mModify[1].toUpperCase();
  } else if (mDeleteFrom) {
    op = 'DELETE';
    candidate = mDeleteFrom[1].toUpperCase();
  } else if (mDeleteTab) {
    op = 'DELETE';
    candidate = mDeleteTab[1].toUpperCase();
  } else {
    return null;
  }

  if (isLikelyInternalVar(candidate)) return null;
  if (candidate === 'REPORT' || candidate === 'TEXTPOOL' || candidate === 'MEMORY' || candidate === 'DATASET') {
    return null;
  }
  return { op, table: candidate };
}

function extractErrorThrowInfo(stmt: string): { code: string; detail: string } | null {
  // Only genuine blocking errors (E / A / X) or RAISE EXCEPTION count as error throws.
  // S (Success) / I (Info) / W (Warning) are informational notifications, not error traps.
  const m1 = /\bMESSAGE\s+([EAX])(\d{3})\(([^)]+)\)/i.exec(stmt);
  if (m1) {
    const cls = m1[3].trim().toUpperCase();
    return {
      code: `${cls} ${m1[2]}`,
      detail: `阻断报错 (${m1[1].toUpperCase()}) · ${cls} ${m1[2]}`,
    };
  }
  const m2 =
    /\bMESSAGE\s+ID\s+['"]?([^'"\s]+)['"]?\s+TYPE\s+['"]?([EAX])['"]?\s+NUMBER\s+['"]?(\d{3})['"]?/i.exec(stmt);
  if (m2) {
    const cls = m2[1].trim().toUpperCase();
    return {
      code: `${cls} ${m2[3]}`,
      detail: `阻断报错 (${m2[2].toUpperCase()}) · ${cls} ${m2[3]}`,
    };
  }
  const m3 = /\bMESSAGE\s+'([^']{1,60})'\s+TYPE\s+'([EAX])'/i.exec(stmt);
  if (m3) {
    return {
      code: `ERR(${m3[2].toUpperCase()})`,
      detail: m3[1],
    };
  }
  if (/^RAISE\s+EXCEPTION\b/i.test(stmt)) {
    const cls = /TYPE\s+([A-Za-z0-9_\/]+)/i.exec(stmt)?.[1]?.toUpperCase() ?? 'EXCEPTION';
    return { code: cls, detail: `抛出类异常 ${cls}` };
  }
  return null;
}

function summarizeWhere(stmt: string): string | undefined {
  const m = /\bWHERE\s+(.+?)(?:\bINTO\b|\bGROUP\b|\bORDER\b|\bUP\s+TO\b|$)/i.exec(stmt);
  if (!m) return undefined;
  const cleaned = m[1].replace(/\s+/g, ' ').trim();
  return cleaned.length > 52 ? `${cleaned.slice(0, 50)}…` : cleaned;
}

function humanizeCondition(rawCond: string): string {
  const c = rawCond.replace(/\s+/g, ' ').trim();
  if (/^sy-subrc\s*(<>|NE)\s*0$/i.test(c)) return '查表/调用失败 (sy-subrc <> 0)';
  if (/^sy-subrc\s*(=|EQ)\s*0$/i.test(c)) return '查表/调用成功 (sy-subrc = 0)';
  const mInit = /^([A-Za-z0-9_\->~]+)\s+IS\s+INITIAL$/i.exec(c);
  if (mInit) return `${mInit[1]} 为空`;
  const mNotInit = /^([A-Za-z0-9_\->~]+)\s+IS\s+NOT\s+INITIAL$/i.exec(c);
  if (mNotInit) return `${mNotInit[1]} 非空`;
  return c.length > 54 ? `${c.slice(0, 52)}…` : c;
}

function tableDisplaySubtitle(tbl: string): string {
  if (SAP_TABLE_HINTS[tbl]) return SAP_TABLE_HINTS[tbl];
  if (/^(Z|Y)/i.test(tbl)) return '自定义 Z* 表';
  return 'SAP 数据表';
}

function isUiConditionNoise(cond: string): boolean {
  const c = cond.trim();
  if (/\bscreen-/i.test(c)) return true;
  if (/^p_[a-z0-9_]+\s*=\s*(?:abap_true|'X'|abap_false|''|space)$/i.test(c)) return true;
  if (/^(?:lv_|gv_)?(?:col|row|idx|pos|line|flag|cnt|len|tabix|lines)\b/i.test(c)) return true;
  return false;
}

/**
 * Parses real ABAP source code into a 2-level navigable architecture & logic graph:
 * - Macro level: Unit/Module Architecture Map (ideal for 2,000+ line real programs with 20+ FORMs)
 * - Micro level: Per-unit clean control flow with noise filtering (Core Business vs Full Detail)
 */
export function analyzeAbapLogicFlow(
  sourceText: string,
  meta: {
    objectName: string;
    objectType?: string;
    serverName?: string;
    isDemo?: boolean;
  },
): AbapFlowGraph {
  const rawLines = (sourceText || '').split(/\r?\n/);
  const stmts = splitAbapStatements(sourceText || '');

  const nodes: AbapFlowNode[] = [];
  const edges: AbapFlowEdge[] = [];
  const units: AbapFlowUnit[] = [];
  const risks: AbapFlowRiskFlag[] = [];

  const readTableNodes = new Map<string, AbapFlowNode>();
  const writeTableNodes = new Map<string, AbapFlowNode>();
  const bapiOutNodes = new Map<string, AbapFlowNode>();
  const errorOutNodes = new Map<string, AbapFlowNode>();
  let alvOutNode: AbapFlowNode | null = null;

  const inputParams: Array<{ name: string; kind: 'PARAM' | 'SELOPT' | 'IMPORT'; line: number }> = [];
  const unitNameMap = new Map<string, string>();

  // Pre-scan unit definitions so PERFORM / method calls can link to targetUnitId
  let preUnitIdx = 0;
  for (const st of stmts) {
    const mForm = /^FORM\s+([A-Za-z0-9_\/]+)/i.exec(st.text);
    if (mForm) {
      const uid = `unit-${++preUnitIdx}`;
      unitNameMap.set(mForm[1].toUpperCase(), uid);
      continue;
    }
    const mMeth = /^METHOD\s+([A-Za-z0-9_\/~]+)/i.exec(st.text);
    if (mMeth) {
      const uid = `unit-${++preUnitIdx}`;
      unitNameMap.set(mMeth[1].toUpperCase(), uid);
      const shortName = mMeth[1].includes('~') ? mMeth[1].split('~')[1] : mMeth[1];
      unitNameMap.set(shortName.toUpperCase(), uid);
      continue;
    }
    const mFunc = /^FUNCTION\s+([A-Za-z0-9_\/]+)/i.exec(st.text);
    if (mFunc) {
      const uid = `unit-${++preUnitIdx}`;
      unitNameMap.set(mFunc[1].toUpperCase(), uid);
    }
  }

  let seq = 0;
  const nextId = (prefix: string) => `${prefix}-${++seq}`;

  const activeUnitRef: { current: AbapFlowUnit | null } = { current: null };
  let lastCenterNodeId: string | null = null;
  let lastBranchNodeId: string | null = null;
  let depth = 0;
  let inLoopDepth = 0;

  // Accurate BAdI/User-Exit detection (NEVER matches ABAP `EXIT.` keyword!)
  const isBadiOrExit =
    /(?:BADI|EXIT_SAP|ZCL_.*BADI|^ZX[A-Z0-9_]+)/i.test(meta.objectName) ||
    /\b(?:INTERFACE|METHOD)\s+IF_EX_[A-Z0-9_]+|\bENHANCEMENT\s+\d+\b/i.test(sourceText);

  const ensureMainUnit = (line: number): AbapFlowUnit => {
    if (activeUnitRef.current) return activeUnitRef.current;
    const u: AbapFlowUnit = {
      id: 'unit-main',
      name: meta.objectName || 'MAIN',
      kind: 'MAIN',
      category: 'business',
      startLine: line,
      endLine: line,
      nodeCount: 0,
      coreNodeCount: 0,
      readTables: [],
      writeTables: [],
      bapiCalls: [],
      throws: [],
      callsUnits: [],
    };
    units.push(u);
    activeUnitRef.current = u;
    const entryNode: AbapFlowNode = {
      id: nextId('entry'),
      lane: 'center',
      kind: 'entry',
      title: `主程序入口 ${meta.objectName || 'MAIN'}`,
      badge: meta.objectType || 'PROG',
      unitId: u.id,
      depth: 0,
      startLine: line,
      endLine: line,
    };
    nodes.push(entryNode);
    u.nodeCount += 1;
    u.coreNodeCount += 1;
    lastCenterNodeId = entryNode.id;
    return u;
  };

  const startNewUnit = (
    name: string,
    kind: AbapFlowUnit['kind'],
    startLine: number,
    endLine: number,
    hint?: string,
  ) => {
    const cleanUpper = name.toUpperCase();
    const id = unitNameMap.get(cleanUpper) ?? nextId('unit');
    const u: AbapFlowUnit = {
      id,
      name,
      kind,
      ...(hint ? { comment: hint } : {}),
      category: UI_HELPER_UNIT_RE.test(cleanUpper) ? 'utility' : 'business',
      startLine,
      endLine,
      nodeCount: 0,
      coreNodeCount: 0,
      readTables: [],
      writeTables: [],
      bapiCalls: [],
      throws: [],
      callsUnits: [],
    };
    units.push(u);
    activeUnitRef.current = u;
    depth = 0;
    inLoopDepth = 0;
    lastBranchNodeId = null;

    const entryNode: AbapFlowNode = {
      id: nextId('entry'),
      lane: 'center',
      kind: 'entry',
      title: `${kind === 'EVENT' ? '' : `${kind} `}${name}`.trim(),
      subtitle: hint,
      badge: kind,
      unitId: u.id,
      depth: 0,
      startLine,
      endLine,
    };
    nodes.push(entryNode);
    u.nodeCount += 1;
    u.coreNodeCount += 1;
    lastCenterNodeId = entryNode.id;
  };

  const addUnique = (arr: string[], val: string) => {
    if (val && !arr.includes(val)) arr.push(val);
  };

  const addCenterNode = (
    nodeData: Omit<AbapFlowNode, 'id' | 'lane' | 'unitId' | 'depth'>,
    edgeKind: AbapFlowEdge['kind'] = 'flow',
    edgeLabel?: string,
    fromOverride?: string | null,
  ): AbapFlowNode => {
    const unit = ensureMainUnit(nodeData.startLine);
    const node: AbapFlowNode = {
      id: nextId(nodeData.kind),
      lane: 'center',
      unitId: unit.id,
      depth,
      ...nodeData,
    };
    nodes.push(node);
    unit.nodeCount += 1;
    if (!node.isNoise) unit.coreNodeCount += 1;
    unit.endLine = Math.max(unit.endLine, node.endLine);

    const src = fromOverride !== undefined ? fromOverride : lastCenterNodeId;
    if (src) {
      edges.push({
        id: nextId('edge'),
        from: src,
        to: node.id,
        kind: edgeKind,
        ...(edgeLabel ? { label: edgeLabel } : {}),
      });
    }
    if (node.kind !== 'throw') {
      lastCenterNodeId = node.id;
    }
    return node;
  };

  const ensureReadTable = (tbl: string, line: number): AbapFlowNode => {
    let existing = readTableNodes.get(tbl);
    if (!existing) {
      existing = {
        id: nextId('readtbl'),
        lane: 'left',
        kind: 'table_read',
        title: tbl,
        subtitle: tableDisplaySubtitle(tbl),
        badge: /^(Z|Y)/i.test(tbl) ? 'Z表' : 'READ',
        startLine: line,
        endLine: line,
        tables: [tbl],
      };
      readTableNodes.set(tbl, existing);
      nodes.push(existing);
    }
    return existing;
  };

  const ensureWriteTable = (tbl: string, op: string, line: number): AbapFlowNode => {
    let existing = writeTableNodes.get(tbl);
    if (!existing) {
      existing = {
        id: nextId('writetbl'),
        lane: 'right',
        kind: 'table_write',
        title: tbl,
        subtitle: `${op} · ${tableDisplaySubtitle(tbl)}`,
        badge: op,
        startLine: line,
        endLine: line,
        tables: [tbl],
      };
      writeTableNodes.set(tbl, existing);
      nodes.push(existing);
    }
    return existing;
  };

  const ensureBapiOut = (fnName: string, line: number, badge: string, isNoise?: boolean): AbapFlowNode => {
    let existing = bapiOutNodes.get(fnName);
    if (!existing) {
      existing = {
        id: nextId('bapiout'),
        lane: 'right',
        kind: 'bapi_out',
        title: fnName,
        subtitle: badge === 'BAPI' ? '标准业务接口' : badge === 'Z函数' ? '自定义函数 / 接口' : '外部功能模块',
        badge,
        startLine: line,
        endLine: line,
        ...(isNoise ? { isNoise: true } : {}),
      };
      bapiOutNodes.set(fnName, existing);
      nodes.push(existing);
    }
    return existing;
  };

  const ensureErrorOut = (code: string, detail: string, line: number): AbapFlowNode => {
    let existing = errorOutNodes.get(code);
    if (!existing) {
      existing = {
        id: nextId('errout'),
        lane: 'right',
        kind: 'error_out',
        title: code,
        subtitle: detail,
        badge: '报错拦截',
        messageCode: code,
        startLine: line,
        endLine: line,
      };
      errorOutNodes.set(code, existing);
      nodes.push(existing);
    }
    return existing;
  };

  const stats = {
    readTables: 0,
    writeTables: 0,
    calls: 0,
    throws: 0,
    branches: 0,
    loops: 0,
    businessUnits: 0,
    utilityUnits: 0,
  };

  for (const st of stmts) {
    const t = st.text;

    // 1. Parameters & Selection Screen Inputs
    const mParam = /^PARAMETERS?\s*:?\s*([A-Za-z0-9_\/]+)/i.exec(t);
    if (mParam) {
      inputParams.push({ name: mParam[1].toUpperCase(), kind: 'PARAM', line: st.startLine });
      continue;
    }
    const mSelOpt = /^SELECT-OPTIONS?\s*:?\s*([A-Za-z0-9_\/]+)/i.exec(t);
    if (mSelOpt) {
      inputParams.push({ name: mSelOpt[1].toUpperCase(), kind: 'SELOPT', line: st.startLine });
      continue;
    }

    // 2. Executable Unit Boundaries
    const mStartSel = /^(START-OF-SELECTION|AT\s+SELECTION-SCREEN|INITIALIZATION)\b/i.exec(t);
    if (mStartSel) {
      startNewUnit(mStartSel[1].toUpperCase().replace(/\s+/g, ' '), 'EVENT', st.startLine, st.endLine, st.commentHint);
      continue;
    }
    const mForm = /^FORM\s+([A-Za-z0-9_\/]+)/i.exec(t);
    if (mForm) {
      startNewUnit(mForm[1].toUpperCase(), 'FORM', st.startLine, st.endLine, st.commentHint);
      continue;
    }
    const mMethod = /^METHOD\s+([A-Za-z0-9_\/~]+)/i.exec(t);
    if (mMethod) {
      startNewUnit(mMethod[1].toUpperCase(), 'METHOD', st.startLine, st.endLine, st.commentHint);
      continue;
    }
    const mFunc = /^FUNCTION\s+([A-Za-z0-9_\/]+)/i.exec(t);
    if (mFunc) {
      startNewUnit(mFunc[1].toUpperCase(), 'FUNCTION', st.startLine, st.endLine, st.commentHint);
      continue;
    }
    if (/^(ENDFORM|ENDMETHOD|ENDFUNCTION)\b/i.test(t)) {
      if (activeUnitRef.current) activeUnitRef.current.endLine = st.endLine;
      depth = 0;
      inLoopDepth = 0;
      lastBranchNodeId = null;
      continue;
    }

    // 3. Block Depth Controls
    if (/^(ENDIF|ENDCASE)\b/i.test(t)) {
      depth = Math.max(0, depth - 1);
      lastBranchNodeId = null;
      continue;
    }
    if (/^ENDLOOP\b/i.test(t)) {
      depth = Math.max(0, depth - 1);
      inLoopDepth = Math.max(0, inLoopDepth - 1);
      continue;
    }

    // 4. SELECT Database Queries
    if (/^SELECT\b/i.test(t) && !/^SELECT-OPTIONS\b/i.test(t)) {
      const tables = extractSelectTables(t);
      if (tables.length > 0) {
        const whereTxt = summarizeWhere(t);
        const isSingle = /^SELECT\s+SINGLE\b/i.test(t);
        const inLoopWarn = inLoopDepth > 0;
        const qNode = addCenterNode({
          kind: 'query',
          title: st.commentHint || `查询 ${tables.join(' + ')}`,
          subtitle: whereTxt ? `WHERE ${whereTxt}` : isSingle ? '单条精确查询' : '批量读取内表',
          badge: isSingle ? 'SELECT 1' : 'SELECT',
          startLine: st.startLine,
          endLine: st.endLine,
          codePreview: t.slice(0, 120),
          tables,
          ...(inLoopWarn ? { riskHint: '循环内查库 (SELECT in LOOP)' } : {}),
        });
        for (const tbl of tables) {
          const leftTbl = ensureReadTable(tbl, st.startLine);
          if (activeUnitRef.current) addUnique(activeUnitRef.current.readTables, tbl);
          edges.push({
            id: nextId('edge'),
            from: leftTbl.id,
            to: qNode.id,
            kind: 'read',
          });
        }
        if (inLoopWarn) {
          risks.push({
            id: nextId('risk'),
            severity: 'warn',
            title: `循环内查库：${tables.join(', ')}`,
            detail: `第 ${st.startLine} 行在 LOOP 循环体内执行数据库 SELECT，数据量大时存在性能瓶颈，建议改为 FOR ALL ENTRIES IN 批量预取。`,
            line: st.startLine,
            nodeId: qNode.id,
            unitId: activeUnitRef.current?.id,
          });
        }
      }
      continue;
    }

    // 4b. READ TABLE <itab> ... WITH [TABLE] KEY (key lookup inside loops / validations)
    const mReadTab = /^READ\s+TABLE\s+([A-Za-z0-9_\->~]+)\b.*?\bWITH\s+(?:TABLE\s+)?KEY\s+(.+)$/i.exec(t);
    if (mReadTab) {
      const tabName = mReadTab[1].toUpperCase();
      const isUiTab = /^(?:LT_|GT_)?(?:FCAT|FIELDCAT|SORT|FILTER|EVENTS|EXCL|TOOLBAR|SCREEN)/i.test(tabName);
      const keyClause = mReadTab[2]
        .replace(/\b(?:BINARY\s+SEARCH|TRANSPORTING\b.*|COMPARING\b.*|INTO\b.*|ASSIGNING\b.*)$/i, '')
        .trim();
      addCenterNode({
        kind: 'query',
        title: st.commentHint || `匹配内表 ${tabName}`,
        subtitle: keyClause ? `KEY ${keyClause.slice(0, 50)}` : `READ TABLE ${tabName}`,
        badge: 'READ',
        startLine: st.startLine,
        endLine: st.endLine,
        codePreview: t.slice(0, 120),
        ...(isUiTab ? { isNoise: true } : {}),
      });
      continue;
    }

    // 5. LOOP Statements
    const mLoop = /^LOOP\s+AT\s+([A-Za-z0-9_\->~]+)/i.exec(t);
    if (mLoop) {
      const targetVar = mLoop[1].toUpperCase();
      const isScreenLoop = targetVar === 'SCREEN';
      if (!isScreenLoop) stats.loops += 1;
      addCenterNode({
        kind: 'loop',
        title: st.commentHint || `遍历 ${mLoop[1]}`,
        subtitle: t.length > 68 ? `${t.slice(0, 66)}…` : t,
        badge: 'LOOP',
        startLine: st.startLine,
        endLine: st.endLine,
        codePreview: t.slice(0, 120),
        ...(isScreenLoop ? { isNoise: true } : {}),
      });
      depth = Math.min(3, depth + 1);
      if (!isScreenLoop) inLoopDepth += 1;
      continue;
    }

    // 6. IF / ELSEIF / CASE / CHECK Branches
    const mIf = /^(IF|ELSEIF)\s+(.+)/i.exec(t);
    if (mIf) {
      const isElseIf = mIf[1].toUpperCase() === 'ELSEIF';
      const noisy = isUiConditionNoise(mIf[2]);
      if (!noisy) stats.branches += 1;
      const bNode = addCenterNode(
        {
          kind: 'branch',
          title: st.commentHint || humanizeCondition(mIf[2]),
          subtitle: mIf[2].length > 58 ? `${mIf[2].slice(0, 56)}…` : mIf[2],
          badge: mIf[1].toUpperCase(),
          startLine: st.startLine,
          endLine: st.endLine,
          codePreview: t.slice(0, 120),
          ...(noisy ? { isNoise: true } : {}),
        },
        isElseIf ? 'branch_false' : 'flow',
        isElseIf ? '否则若' : undefined,
      );
      lastBranchNodeId = bNode.id;
      if (!isElseIf) depth = Math.min(3, depth + 1);
      continue;
    }

    const mCase = /^CASE\s+(.+)/i.exec(t);
    if (mCase) {
      const noisy = isUiConditionNoise(mCase[1]);
      if (!noisy) stats.branches += 1;
      const bNode = addCenterNode({
        kind: 'branch',
        title: st.commentHint || `分流判断 ${mCase[1]}`,
        subtitle: `CASE ${mCase[1]}`,
        badge: 'CASE',
        startLine: st.startLine,
        endLine: st.endLine,
        codePreview: t.slice(0, 120),
        ...(noisy ? { isNoise: true } : {}),
      });
      lastBranchNodeId = bNode.id;
      depth = Math.min(3, depth + 1);
      continue;
    }

    const mCheck = /^CHECK\s+(.+)/i.exec(t);
    if (mCheck) {
      const noisy = isUiConditionNoise(mCheck[1]);
      if (!noisy) stats.branches += 1;
      const bNode = addCenterNode({
        kind: 'branch',
        title: st.commentHint || `前置放行：${humanizeCondition(mCheck[1])}`,
        subtitle: `不满足则跳过后续逻辑`,
        badge: 'CHECK',
        startLine: st.startLine,
        endLine: st.endLine,
        codePreview: t.slice(0, 120),
        ...(noisy ? { isNoise: true } : {}),
      });
      lastBranchNodeId = bNode.id;
      continue;
    }

    // 7. Blocking MESSAGE (E/A/X) / RAISE EXCEPTION Throws
    if (/^(MESSAGE|RAISE\s+EXCEPTION)\b/i.test(t)) {
      const msg = extractErrorThrowInfo(t);
      if (msg) {
        stats.throws += 1;
        if (activeUnitRef.current) addUnique(activeUnitRef.current.throws, msg.code);
        const fromId = lastBranchNodeId || lastCenterNodeId;
        const throwNode = addCenterNode(
          {
            kind: 'throw',
            title: st.commentHint || `拦截报错 ${msg.code}`,
            subtitle: msg.detail,
            badge: msg.code,
            messageCode: msg.code,
            startLine: st.startLine,
            endLine: st.endLine,
            codePreview: t.slice(0, 120),
          },
          'error',
          lastBranchNodeId ? '触发异常' : undefined,
          fromId,
        );
        const errOut = ensureErrorOut(msg.code, st.commentHint || msg.detail, st.startLine);
        edges.push({
          id: nextId('edge'),
          from: throwNode.id,
          to: errOut.id,
          kind: 'error',
        });
      }
      continue;
    }

    // 8. CALL FUNCTION / BAPI / RFC
    const mCallFn = /^CALL\s+FUNCTION\s+'([^']+)'/i.exec(t);
    if (mCallFn) {
      const fnName = mCallFn[1].toUpperCase();
      if (/^CONVERSION_EXIT_/.test(fnName) && !st.commentHint) {
        continue;
      }
      const isBapi = fnName.startsWith('BAPI_');
      const isAlv = fnName.includes('ALV_GRID') || fnName.includes('ALV_LIST');
      const isCustom = /^(Z|Y)/.test(fnName);
      const isUiHelperFm = !isBapi && !isAlv && !isCustom && UI_HELPER_FM_RE.test(fnName);
      const badge = isAlv ? 'ALV' : isBapi ? 'BAPI' : isCustom ? 'Z函数' : 'FM';

      if (!isUiHelperFm) stats.calls += 1;

      const cNode = addCenterNode({
        kind: isAlv ? 'output' : 'call',
        title: st.commentHint || `调用 ${fnName}`,
        subtitle: isBapi ? '标准业务 BAPI' : isAlv ? '展示 ALV 报表' : `CALL FUNCTION '${fnName}'`,
        badge,
        startLine: st.startLine,
        endLine: st.endLine,
        codePreview: t.slice(0, 120),
        ...(isUiHelperFm ? { isNoise: true } : {}),
      });

      if (isAlv) {
        if (activeUnitRef.current) activeUnitRef.current.hasAlv = true;
        if (!alvOutNode) {
          alvOutNode = {
            id: nextId('alvout'),
            lane: 'right',
            kind: 'alv_out',
            title: 'ALV 报表输出',
            subtitle: fnName,
            badge: 'OUTPUT',
            startLine: st.startLine,
            endLine: st.endLine,
          };
          nodes.push(alvOutNode);
        }
        edges.push({ id: nextId('edge'), from: cNode.id, to: alvOutNode.id, kind: 'call' });
      } else {
        if (activeUnitRef.current && !isUiHelperFm) {
          addUnique(activeUnitRef.current.bapiCalls, fnName);
        }
        const outNode = ensureBapiOut(fnName, st.startLine, badge, isUiHelperFm);
        edges.push({ id: nextId('edge'), from: cNode.id, to: outNode.id, kind: 'call' });
      }
      continue;
    }

    // 9. PERFORM subroutine calls
    const mPerf = /^PERFORM\s+([A-Za-z0-9_\/]+)/i.exec(t);
    if (mPerf) {
      const formName = mPerf[1].toUpperCase();
      const targetUnitId = unitNameMap.get(formName);
      const noisy = UI_HELPER_UNIT_RE.test(formName);
      if (!noisy) stats.calls += 1;
      if (activeUnitRef.current && targetUnitId && targetUnitId !== activeUnitRef.current.id) {
        addUnique(activeUnitRef.current.callsUnits, targetUnitId);
      }
      addCenterNode({
        kind: 'call',
        title: st.commentHint || `子例程 ${formName}`,
        subtitle: targetUnitId ? '点击进入该 FORM 流程' : `PERFORM ${formName}`,
        badge: 'PERFORM',
        startLine: st.startLine,
        endLine: st.endLine,
        codePreview: t.slice(0, 120),
        ...(targetUnitId ? { targetUnitId } : {}),
        ...(noisy ? { isNoise: true } : {}),
      });
      continue;
    }

    // 10. ALV OO (CL_SALV_TABLE) or internal method calls
    if (/CL_SALV_TABLE\s*=>\s*FACTORY/i.test(t) || /SET_TABLE_FOR_FIRST_DISPLAY/i.test(t)) {
      if (activeUnitRef.current) activeUnitRef.current.hasAlv = true;
      const oNode = addCenterNode({
        kind: 'output',
        title: st.commentHint || '展示 ALV 列表结果',
        subtitle: 'CL_SALV_TABLE / ALV Grid',
        badge: 'ALV',
        startLine: st.startLine,
        endLine: st.endLine,
        codePreview: t.slice(0, 120),
      });
      if (!alvOutNode) {
        alvOutNode = {
          id: nextId('alvout'),
          lane: 'right',
          kind: 'alv_out',
          title: 'ALV 报表输出',
          subtitle: '交互式列表展示',
          badge: 'OUTPUT',
          startLine: st.startLine,
          endLine: st.endLine,
        };
        nodes.push(alvOutNode);
      }
      edges.push({ id: nextId('edge'), from: oNode.id, to: alvOutNode.id, kind: 'call' });
      continue;
    }

    const mIntMeth = /^(?:CALL\s+METHOD\s+)?(?:ME->)?([A-Za-z_][A-Za-z0-9_]*)\s*\(/i.exec(t);
    if (mIntMeth) {
      const mUpper = mIntMeth[1].toUpperCase();
      const targetUnitId = unitNameMap.get(mUpper);
      if (targetUnitId && targetUnitId !== activeUnitRef.current?.id) {
        stats.calls += 1;
        if (activeUnitRef.current) addUnique(activeUnitRef.current.callsUnits, targetUnitId);
        addCenterNode({
          kind: 'call',
          title: st.commentHint || `调用方法 ${mUpper}`,
          subtitle: '点击进入该方法流程',
          badge: 'METHOD',
          startLine: st.startLine,
          endLine: st.endLine,
          codePreview: t.slice(0, 120),
          targetUnitId,
        });
        continue;
      }
    }

    // 11. Genuine Database Writes (INSERT / UPDATE / MODIFY / DELETE)
    if (/^(INSERT|UPDATE|MODIFY|DELETE)\b/i.test(t)) {
      const w = extractWriteTable(t);
      if (w) {
        if (activeUnitRef.current) addUnique(activeUnitRef.current.writeTables, w.table);
        const wNode = addCenterNode({
          kind: 'write',
          title: st.commentHint || `${w.op} 写入 ${w.table}`,
          subtitle: `落库更新表 ${w.table}`,
          badge: w.op,
          startLine: st.startLine,
          endLine: st.endLine,
          codePreview: t.slice(0, 120),
          tables: [w.table],
        });
        const rightTbl = ensureWriteTable(w.table, w.op, st.startLine);
        edges.push({
          id: nextId('edge'),
          from: wNode.id,
          to: rightTbl.id,
          kind: 'write',
        });
      }
      continue;
    }

    // 12. COMMIT WORK / ROLLBACK WORK
    if (/^(COMMIT|ROLLBACK)\s+WORK\b/i.test(t)) {
      const isCommit = /^COMMIT/i.test(t);
      const cNode = addCenterNode({
        kind: isCommit ? 'write' : 'throw',
        title: isCommit ? '提交数据库事务 (COMMIT WORK)' : '回滚数据库事务 (ROLLBACK WORK)',
        subtitle: isCommit ? '持久化前置变更' : '异常回退变更',
        badge: isCommit ? 'COMMIT' : 'ROLLBACK',
        startLine: st.startLine,
        endLine: st.endLine,
        codePreview: t.slice(0, 120),
        ...(isCommit && isBadiOrExit ? { riskHint: '增强/BAdI 中显式 COMMIT WORK' } : {}),
      });
      if (isCommit && isBadiOrExit) {
        risks.push({
          id: nextId('risk'),
          severity: 'err',
          title: '增强中出现显式 COMMIT WORK',
          detail: `第 ${st.startLine} 行在 BAdI/增强对象内执行 COMMIT WORK，极易破坏 SAP 标准 LUW 事务一致性导致数据撕裂。`,
          line: st.startLine,
          nodeId: cNode.id,
          unitId: activeUnitRef.current?.id,
        });
      }
      continue;
    }
  }

  // Refine unit business vs utility classification based on actual behavior:
  // Any unit that reads/writes DB, invokes BAPI/Z-FM, throws E/A/X error, shows ALV, or orchestrates other units is business!
  for (const u of units) {
    const hasCoreWork =
      u.readTables.length > 0 ||
      u.writeTables.length > 0 ||
      u.bapiCalls.length > 0 ||
      u.throws.length > 0 ||
      Boolean(u.hasAlv) ||
      u.callsUnits.length > 0;
    if (UI_HELPER_UNIT_RE.test(u.name) && u.readTables.length === 0 && u.writeTables.length === 0 && u.bapiCalls.length === 0) {
      u.category = 'utility';
    } else if (!hasCoreWork) {
      u.category = 'utility';
    } else {
      u.category = 'business';
    }
  }

  // Add aggregated Input Parameters node on left lane if any selection parameters were found
  if (inputParams.length > 0) {
    const paramNames = inputParams.slice(0, 6).map((p) => p.name).join(', ');
    const inpNode: AbapFlowNode = {
      id: nextId('input'),
      lane: 'left',
      kind: 'input',
      title: `选择屏幕参数 (${inputParams.length})`,
      subtitle: inputParams.length > 6 ? `${paramNames} 等` : paramNames,
      badge: 'INPUT',
      startLine: inputParams[0].line,
      endLine: inputParams[inputParams.length - 1].line,
    };
    nodes.unshift(inpNode);
    const firstEntry = nodes.find((n) => n.lane === 'center' && n.kind === 'entry');
    if (firstEntry) {
      edges.push({
        id: nextId('edge'),
        from: inpNode.id,
        to: firstEntry.id,
        kind: 'read',
      });
    }
  }

  stats.readTables = readTableNodes.size;
  stats.writeTables = writeTableNodes.size;
  stats.businessUnits = units.filter((u) => u.category === 'business').length;
  stats.utilityUnits = units.filter((u) => u.category === 'utility').length;

  return {
    objectName: meta.objectName,
    objectType: meta.objectType || 'PROG',
    ...(meta.serverName ? { serverName: meta.serverName } : {}),
    ...(meta.isDemo ? { isDemo: true } : {}),
    totalLines: rawLines.length,
    units,
    nodes,
    edges,
    risks,
    stats,
  };
}

/**
 * Computes Level-1 Macro Architecture Pulse Map:
 * One sleek module card per FORM / METHOD / EVENT, connected by inter-module calls,
 * DB table reads (left lane), and DB writes / BAPIs / blocking errors (right lane).
 * Turns a 500-node legacy report into a crystal-clear 10~20 card interactive overview!
 */
export function computeAbapMacroLayout(
  graph: AbapFlowGraph,
  opts: { coreOnly?: boolean } = {},
): AbapFlowLayout {
  const coreOnly = opts.coreOnly !== false;
  let visibleUnits = coreOnly
    ? graph.units.filter((u) => u.category === 'business')
    : graph.units;
  if (visibleUnits.length === 0) visibleUnits = graph.units;

  const visibleUnitIdSet = new Set(visibleUnits.map((u) => u.id));
  const unitCardId = (uid: string) => `macro-${uid}`;

  const LEFT_X = 24;
  const LEFT_W = 224;
  const CENTER_X = 304;
  const CENTER_W = 368;
  const RIGHT_X = 736;
  const RIGHT_W = 236;
  const TOP_PAD = 56;
  const BOTTOM_PAD = 36;

  const layoutNodes: AbapFlowLayoutNode[] = [];
  const nodeMap = new Map<string, AbapFlowLayoutNode>();
  const rawEdges: AbapFlowEdge[] = [];
  let eSeq = 0;

  // Collect tables/outputs referenced by visible units
  const usedReadTables = new Set<string>();
  const usedWriteTables = new Set<string>();
  const usedBapis = new Set<string>();
  const usedErrors = new Set<string>();
  let usedAlv = false;

  for (const u of visibleUnits) {
    u.readTables.forEach((t) => usedReadTables.add(t));
    u.writeTables.forEach((t) => usedWriteTables.add(t));
    u.bapiCalls.forEach((b) => usedBapis.add(b));
    u.throws.forEach((e) => usedErrors.add(e));
    if (u.hasAlv) usedAlv = true;
  }

  // Left lane: Input + Read tables referenced by visible units
  const leftSourceNodes = graph.nodes.filter(
    (n) =>
      n.lane === 'left' &&
      (n.kind === 'input' || (n.kind === 'table_read' && usedReadTables.has(n.title))),
  );
  let leftY = TOP_PAD;
  const readTableNodeByName = new Map<string, AbapFlowLayoutNode>();
  let inputLayoutNode: AbapFlowLayoutNode | null = null;
  for (const n of leftSourceNodes) {
    const h = n.subtitle ? 56 : 44;
    const ln: AbapFlowLayoutNode = { ...n, x: LEFT_X, y: leftY, width: LEFT_W, height: h };
    layoutNodes.push(ln);
    nodeMap.set(ln.id, ln);
    if (n.kind === 'table_read') readTableNodeByName.set(n.title, ln);
    if (n.kind === 'input') inputLayoutNode = ln;
    leftY += h + 12;
  }

  // Center lane: One card per unit
  let centerY = TOP_PAD;
  const unitRisks = new Map<string, AbapFlowRiskFlag>();
  for (const rk of graph.risks) {
    if (rk.unitId && !unitRisks.has(rk.unitId)) unitRisks.set(rk.unitId, rk);
  }

  for (const u of visibleUnits) {
    const tags: string[] = [];
    if (u.readTables.length > 0) tags.push(`读表 ${u.readTables.length}`);
    if (u.writeTables.length > 0) tags.push(`写表 ${u.writeTables.length}`);
    if (u.bapiCalls.length > 0) tags.push(`接口 ${u.bapiCalls.length}`);
    if (u.throws.length > 0) tags.push(`报错 ${u.throws.length}`);
    if (u.callsUnits.length > 0) tags.push(`调用 ${u.callsUnits.length}`);

    const summaryParts: string[] = [];
    if (u.comment) summaryParts.push(u.comment);
    else {
      if (u.readTables.length > 0) {
        const topT = u.readTables.slice(0, 3).join(', ');
        summaryParts.push(`读 ${topT}${u.readTables.length > 3 ? ` +${u.readTables.length - 3}` : ''}`);
      }
      if (u.bapiCalls.length > 0) {
        summaryParts.push(`调 ${u.bapiCalls[0]}${u.bapiCalls.length > 1 ? ` +${u.bapiCalls.length - 1}` : ''}`);
      }
      if (u.writeTables.length > 0) {
        summaryParts.push(`写 ${u.writeTables.slice(0, 2).join(', ')}`);
      }
    }

    const rk = unitRisks.get(u.id);
    const h = rk ? 84 : 74;
    const ln: AbapFlowLayoutNode = {
      id: unitCardId(u.id),
      lane: 'center',
      kind: 'unit_card',
      title: u.name,
      subtitle: summaryParts.join(' · ') || `${u.endLine - u.startLine + 1} 行逻辑`,
      badge: u.kind,
      unitId: u.id,
      targetUnitId: u.id,
      startLine: u.startLine,
      endLine: u.endLine,
      tables: [...u.readTables, ...u.writeTables],
      tags,
      ...(rk ? { riskHint: rk.title } : {}),
      x: CENTER_X,
      y: centerY,
      width: CENTER_W,
      height: h,
    };
    layoutNodes.push(ln);
    nodeMap.set(ln.id, ln);
    centerY += h + 16;
  }

  // Right lane: Write tables + BAPIs/FMs + Errors + ALV used by visible units
  const rightSourceNodes = graph.nodes.filter((n) => {
    if (n.lane !== 'right') return false;
    if (coreOnly && n.isNoise) return false;
    if (n.kind === 'table_write') return usedWriteTables.has(n.title);
    if (n.kind === 'bapi_out') return usedBapis.has(n.title);
    if (n.kind === 'error_out') return usedErrors.has(n.title);
    if (n.kind === 'alv_out') return usedAlv;
    return false;
  });
  let rightY = TOP_PAD;
  const writeNodeByName = new Map<string, AbapFlowLayoutNode>();
  const bapiNodeByName = new Map<string, AbapFlowLayoutNode>();
  const errNodeByName = new Map<string, AbapFlowLayoutNode>();
  let alvLayoutNode: AbapFlowLayoutNode | null = null;

  for (const n of rightSourceNodes) {
    const h = n.subtitle ? 58 : 46;
    const ln: AbapFlowLayoutNode = { ...n, x: RIGHT_X, y: rightY, width: RIGHT_W, height: h };
    layoutNodes.push(ln);
    nodeMap.set(ln.id, ln);
    if (n.kind === 'table_write') writeNodeByName.set(n.title, ln);
    if (n.kind === 'bapi_out') bapiNodeByName.set(n.title, ln);
    if (n.kind === 'error_out') errNodeByName.set(n.title, ln);
    if (n.kind === 'alv_out') alvLayoutNode = ln;
    rightY += h + 12;
  }

  // Connect Input -> First visible unit
  if (inputLayoutNode && visibleUnits.length > 0) {
    rawEdges.push({
      id: `me-${++eSeq}`,
      from: inputLayoutNode.id,
      to: unitCardId(visibleUnits[0].id),
      kind: 'read',
    });
  }

  // Connect Read tables -> Unit cards, Unit -> Unit calls, Unit -> Right outputs
  for (const u of visibleUnits) {
    const uNodeId = unitCardId(u.id);
    for (const tbl of u.readTables) {
      const tNode = readTableNodeByName.get(tbl);
      if (tNode) rawEdges.push({ id: `me-${++eSeq}`, from: tNode.id, to: uNodeId, kind: 'read' });
    }
    for (const targetUid of u.callsUnits) {
      if (visibleUnitIdSet.has(targetUid)) {
        rawEdges.push({
          id: `me-${++eSeq}`,
          from: uNodeId,
          to: unitCardId(targetUid),
          kind: 'call',
        });
      }
    }
    for (const wt of u.writeTables) {
      const wNode = writeNodeByName.get(wt);
      if (wNode) rawEdges.push({ id: `me-${++eSeq}`, from: uNodeId, to: wNode.id, kind: 'write' });
    }
    for (const bp of u.bapiCalls) {
      const bNode = bapiNodeByName.get(bp);
      if (bNode) rawEdges.push({ id: `me-${++eSeq}`, from: uNodeId, to: bNode.id, kind: 'call' });
    }
    for (const er of u.throws) {
      const eNode = errNodeByName.get(er);
      if (eNode) rawEdges.push({ id: `me-${++eSeq}`, from: uNodeId, to: eNode.id, kind: 'error' });
    }
    if (u.hasAlv && alvLayoutNode) {
      rawEdges.push({ id: `me-${++eSeq}`, from: uNodeId, to: alvLayoutNode.id, kind: 'call' });
    }
  }

  const layoutEdges = buildLayoutEdges(rawEdges, nodeMap);
  const height = Math.max(360, leftY, centerY, rightY) + BOTTOM_PAD;
  const width = RIGHT_X + RIGHT_W + 28;

  return {
    mode: 'macro',
    width,
    height,
    lanes: [
      { id: 'left', title: '读表与输入', x: LEFT_X, width: LEFT_W, count: leftSourceNodes.length },
      { id: 'center', title: '程序核心模块脉络', x: CENTER_X, width: CENTER_W, count: visibleUnits.length },
      { id: 'right', title: '写库 / BAPI / 阻断报错', x: RIGHT_X, width: RIGHT_W, count: rightSourceNodes.length },
    ],
    nodes: layoutNodes,
    edges: layoutEdges,
  };
}

function buildLayoutEdges(
  rawEdges: AbapFlowEdge[],
  nodeMap: Map<string, AbapFlowLayoutNode>,
): AbapFlowLayoutEdge[] {
  const layoutEdges: AbapFlowLayoutEdge[] = [];
  for (const e of rawEdges) {
    const from = nodeMap.get(e.from);
    const to = nodeMap.get(e.to);
    if (!from || !to) continue;

    let path = '';
    let labelX = 0;
    let labelY = 0;

    if (from.lane === 'left' && to.lane === 'center') {
      const x1 = from.x + from.width;
      const y1 = from.y + from.height / 2;
      const x2 = to.x;
      const y2 = to.y + to.height / 2;
      const dx = Math.max(36, (x2 - x1) * 0.5);
      path = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
      labelX = (x1 + x2) / 2;
      labelY = (y1 + y2) / 2 - 6;
    } else if (from.lane === 'center' && to.lane === 'right') {
      const x1 = from.x + from.width;
      const y1 = from.y + from.height / 2;
      const x2 = to.x;
      const y2 = to.y + to.height / 2;
      const dx = Math.max(36, (x2 - x1) * 0.5);
      path = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
      labelX = (x1 + x2) / 2;
      labelY = (y1 + y2) / 2 - 6;
    } else if (from.kind === 'unit_card' && to.kind === 'unit_card') {
      // Inter-module call arc cleanly curved on the right side of the center lane
      const x1 = from.x + from.width - 14;
      const y1 = from.y + from.height;
      const x2 = to.x + to.width - 14;
      const y2 = to.y;
      const dist = Math.abs(y2 - y1);
      if (dist <= 30 && y2 > y1) {
        path = `M ${from.x + 28} ${y1} L ${to.x + 28} ${y2}`;
      } else {
        const bow = Math.min(44, 18 + dist * 0.08);
        const cx = Math.max(x1, x2) + bow;
        path = `M ${x1} ${from.y + from.height / 2} C ${cx} ${from.y + from.height / 2}, ${cx} ${to.y + to.height / 2}, ${x2} ${to.y + to.height / 2}`;
      }
      labelX = x1 + 12;
      labelY = (y1 + y2) / 2;
    } else {
      const x1 = from.x + 28;
      const y1 = from.y + from.height;
      const x2 = to.x + 28;
      const y2 = to.y;
      const midY = (y1 + y2) / 2;
      path = `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
      labelX = (x1 + x2) / 2 + 12;
      labelY = midY;
    }

    layoutEdges.push({ ...e, path, labelX, labelY });
  }
  return layoutEdges;
}

/**
 * Computes Level-2 Detailed Logic Flow Layout for a chosen unit (or whole small program).
 * Supports `coreOnly` mode which hides UI boilerplate (`LOOP AT SCREEN`, `screen-group1`, etc.)
 * and collapses trivial branches so only business-meaningful steps remain.
 */
export function computeAbapFlowLayout(
  graph: AbapFlowGraph,
  activeUnitId: string = 'ALL',
  opts: { coreOnly?: boolean } = {},
): AbapFlowLayout {
  const coreOnly = opts.coreOnly === true;

  let centerNodes = graph.nodes.filter(
    (n) =>
      n.lane === 'center' &&
      (activeUnitId === 'ALL' || n.unitId === activeUnitId) &&
      (!coreOnly || !n.isNoise),
  );

  // In coreOnly mode, also skip bare IF/CASE nodes that have no children of interest when list is large
  if (coreOnly && centerNodes.length > 35) {
    const importantKinds = new Set<AbapFlowNodeKind>(['entry', 'query', 'call', 'throw', 'write', 'output']);
    const hasImportantChild = new Set<string>();
    for (const e of graph.edges) {
      const target = graph.nodes.find((n) => n.id === e.to);
      if (target && importantKinds.has(target.kind)) {
        hasImportantChild.add(e.from);
      }
    }
    centerNodes = centerNodes.filter(
      (n) => importantKinds.has(n.kind) || n.kind === 'loop' || hasImportantChild.has(n.id),
    );
  }

  const centerIds = new Set(centerNodes.map((n) => n.id));
  const rawRelevantEdges = graph.edges.filter(
    (e) =>
      (centerIds.has(e.from) && centerIds.has(e.to)) ||
      (centerIds.has(e.to) && graph.nodes.some((n) => n.id === e.from && n.lane === 'left')) ||
      (centerIds.has(e.from) && graph.nodes.some((n) => n.id === e.to && n.lane === 'right')),
  );

  // If coreOnly removed intermediate nodes, reconnect consecutive center nodes within the same unit cleanly
  const hasIncomingCenter = new Set<string>();
  for (const e of rawRelevantEdges) {
    if (centerIds.has(e.from) && centerIds.has(e.to)) {
      hasIncomingCenter.add(e.to);
    }
  }
  const stitchedEdges: AbapFlowEdge[] = [...rawRelevantEdges];
  if (coreOnly) {
    let stSeq = 0;
    for (let i = 1; i < centerNodes.length; i += 1) {
      const prev = centerNodes[i - 1];
      const cur = centerNodes[i];
      if (cur.kind !== 'entry' && cur.unitId === prev.unitId && !hasIncomingCenter.has(cur.id)) {
        stitchedEdges.push({
          id: `stitch-${++stSeq}`,
          from: prev.id,
          to: cur.id,
          kind: cur.kind === 'throw' ? 'error' : 'flow',
        });
      }
    }
  }

  const connectedIds = new Set<string>(centerIds);
  for (const e of stitchedEdges) {
    connectedIds.add(e.from);
    connectedIds.add(e.to);
  }

  const leftNodes = graph.nodes.filter(
    (n) =>
      n.lane === 'left' &&
      (activeUnitId === 'ALL' && !coreOnly ? true : connectedIds.has(n.id)),
  );
  const rightNodes = graph.nodes.filter(
    (n) =>
      n.lane === 'right' &&
      (!coreOnly || !n.isNoise) &&
      (activeUnitId === 'ALL' && !coreOnly ? true : connectedIds.has(n.id)),
  );

  const LEFT_X = 24;
  const LEFT_W = 224;
  const CENTER_X = 304;
  const CENTER_W = 356;
  const RIGHT_X = 724;
  const RIGHT_W = 236;
  const TOP_PAD = 56;
  const BOTTOM_PAD = 36;

  const layoutNodes: AbapFlowLayoutNode[] = [];
  const nodeMap = new Map<string, AbapFlowLayoutNode>();

  let leftY = TOP_PAD;
  for (const n of leftNodes) {
    const h = n.subtitle ? 58 : 44;
    const ln: AbapFlowLayoutNode = { ...n, x: LEFT_X, y: leftY, width: LEFT_W, height: h };
    layoutNodes.push(ln);
    nodeMap.set(ln.id, ln);
    leftY += h + 12;
  }

  let centerY = TOP_PAD;
  for (const n of centerNodes) {
    const indent = Math.min(2, n.depth ?? 0) * 16;
    const h = n.riskHint ? 76 : n.subtitle ? 62 : 46;
    const w = CENTER_W - indent;
    const ln: AbapFlowLayoutNode = {
      ...n,
      x: CENTER_X + indent,
      y: centerY,
      width: w,
      height: h,
    };
    layoutNodes.push(ln);
    nodeMap.set(ln.id, ln);
    centerY += h + 16;
  }

  let rightY = TOP_PAD;
  for (const n of rightNodes) {
    const h = n.subtitle ? 60 : 46;
    const ln: AbapFlowLayoutNode = { ...n, x: RIGHT_X, y: rightY, width: RIGHT_W, height: h };
    layoutNodes.push(ln);
    nodeMap.set(ln.id, ln);
    rightY += h + 12;
  }

  const layoutEdges = buildLayoutEdges(stitchedEdges, nodeMap);
  const height = Math.max(360, leftY, centerY, rightY) + BOTTOM_PAD;
  const width = RIGHT_X + RIGHT_W + 28;

  return {
    mode: 'detail',
    width,
    height,
    lanes: [
      { id: 'left', title: '读表与输入', x: LEFT_X, width: LEFT_W, count: leftNodes.length },
      { id: 'center', title: '核心业务逻辑流', x: CENTER_X, width: CENTER_W, count: centerNodes.length },
      { id: 'right', title: '写库 / BAPI / 阻断报错', x: RIGHT_X, width: RIGHT_W, count: rightNodes.length },
    ],
    nodes: layoutNodes,
    edges: layoutEdges,
  };
}

function sanitizeMermaidLabel(txt: string): string {
  return txt.replace(/"/g, "'").replace(/[\r\n]+/g, ' ').trim();
}

export function generateAbapFlowMermaid(
  graph: AbapFlowGraph,
  activeUnitId: string = 'ALL',
  opts: { mode?: 'macro' | 'detail'; coreOnly?: boolean } = {},
): string {
  const layout =
    opts.mode === 'macro'
      ? computeAbapMacroLayout(graph, { coreOnly: opts.coreOnly })
      : computeAbapFlowLayout(graph, activeUnitId, { coreOnly: opts.coreOnly });
  const lines: string[] = [
    'flowchart LR',
    `  %% ${graph.objectType} ${graph.objectName} (${graph.totalLines} lines)`,
  ];

  for (const lane of layout.lanes) {
    const laneNodes = layout.nodes.filter((n) => n.lane === lane.id);
    if (laneNodes.length === 0) continue;
    lines.push(`  subgraph lane_${lane.id}["${lane.title}"]`);
    for (const n of laneNodes) {
      const safeId = n.id.replace(/[^A-Za-z0-9_]/g, '_');
      const label = sanitizeMermaidLabel(n.subtitle ? `${n.title} (${n.subtitle})` : n.title);
      if (n.kind === 'branch') {
        lines.push(`    ${safeId}{"${label}"}`);
      } else if (n.kind === 'table_read' || n.kind === 'table_write') {
        lines.push(`    ${safeId}[("${label}")]`);
      } else {
        lines.push(`    ${safeId}["${label}"]`);
      }
    }
    lines.push('  end');
  }

  for (const e of layout.edges) {
    const f = e.from.replace(/[^A-Za-z0-9_]/g, '_');
    const t = e.to.replace(/[^A-Za-z0-9_]/g, '_');
    const arrow = e.kind === 'error' ? '-.->' : '-->';
    if (e.label) {
      lines.push(`  ${f} ${arrow}|"${sanitizeMermaidLabel(e.label)}"| ${t}`);
    } else {
      lines.push(`  ${f} ${arrow} ${t}`);
    }
  }

  return lines.join('\n');
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function generateAbapFlowSvg(
  graph: AbapFlowGraph,
  activeUnitId: string = 'ALL',
  opts: { mode?: 'macro' | 'detail'; coreOnly?: boolean } = {},
): string {
  const layout =
    opts.mode === 'macro'
      ? computeAbapMacroLayout(graph, { coreOnly: opts.coreOnly })
      : computeAbapFlowLayout(graph, activeUnitId, { coreOnly: opts.coreOnly });
  const edgeColors: Record<AbapFlowEdge['kind'], string> = {
    flow: '#64748b',
    read: '#2563eb',
    write: '#16a34a',
    error: '#dc2626',
    call: '#7c3aed',
    branch_false: '#d97706',
  };
  const nodeAccent: Record<AbapFlowNodeKind, { bg: string; border: string; badge: string }> = {
    input: { bg: '#eff6ff', border: '#93c5fd', badge: '#1d4ed8' },
    table_read: { bg: '#f0f9ff', border: '#7dd3fc', badge: '#0369a1' },
    unit_card: { bg: '#ffffff', border: '#60a5fa', badge: '#1d4ed8' },
    entry: { bg: '#f8fafc', border: '#94a3b8', badge: '#334155' },
    query: { bg: '#eff6ff', border: '#60a5fa', badge: '#1d4ed8' },
    loop: { bg: '#f5f3ff', border: '#a78bfa', badge: '#6d28d9' },
    branch: { bg: '#fffbeb', border: '#fbbf24', badge: '#b45309' },
    call: { bg: '#faf5ff', border: '#c084fc', badge: '#7e22ce' },
    throw: { bg: '#fef2f2', border: '#f87171', badge: '#dc2626' },
    write: { bg: '#f0fdf4', border: '#4ade80', badge: '#15803d' },
    output: { bg: '#ecfeff', border: '#22d3ee', badge: '#0e7490' },
    table_write: { bg: '#f0fdf4', border: '#4ade80', badge: '#15803d' },
    bapi_out: { bg: '#faf5ff', border: '#c084fc', badge: '#7e22ce' },
    error_out: { bg: '#fef2f2', border: '#f87171', badge: '#dc2626' },
    alv_out: { bg: '#ecfeff', border: '#22d3ee', badge: '#0e7490' },
  };

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${layout.width}" height="${layout.height}" viewBox="0 0 ${layout.width} ${layout.height}" font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif">`,
    `<rect width="100%" height="100%" fill="#ffffff"/>`,
    `<defs>`,
    ...Object.entries(edgeColors).map(
      ([k, color]) =>
        `<marker id="arr-${k}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="${color}"/></marker>`,
    ),
    `</defs>`,
  ];

  for (const lane of layout.lanes) {
    parts.push(
      `<rect x="${lane.x - 8}" y="14" width="${lane.width + 16}" height="${layout.height - 28}" rx="10" fill="#f8fafc" stroke="#e2e8f0"/>`,
      `<text x="${lane.x + 2}" y="38" font-size="12" font-weight="700" fill="#334155">${escapeXml(lane.title)} (${lane.count})</text>`,
    );
  }

  for (const e of layout.edges) {
    const color = edgeColors[e.kind] || '#64748b';
    const dash = e.kind === 'error' || e.kind === 'branch_false' ? ' stroke-dasharray="5 3"' : '';
    parts.push(
      `<path d="${e.path}" fill="none" stroke="${color}" stroke-width="1.6"${dash} marker-end="url(#arr-${e.kind})"/>`,
    );
  }

  for (const n of layout.nodes) {
    const style = nodeAccent[n.kind] || nodeAccent.entry;
    const title = n.title.length > 32 ? `${n.title.slice(0, 30)}…` : n.title;
    const sub = n.subtitle && n.subtitle.length > 42 ? `${n.subtitle.slice(0, 40)}…` : n.subtitle;
    parts.push(
      `<rect x="${n.x}" y="${n.y}" width="${n.width}" height="${n.height}" rx="8" fill="${style.bg}" stroke="${style.border}" stroke-width="1.3"/>`,
      `<text x="${n.x + 10}" y="${n.y + 22}" font-size="12" font-weight="600" fill="#0f172a">${escapeXml(title)}</text>`,
    );
    if (sub) {
      parts.push(
        `<text x="${n.x + 10}" y="${n.y + 42}" font-size="10.5" fill="#475569">${escapeXml(sub)}</text>`,
      );
    }
    if (n.badge) {
      parts.push(
        `<text x="${n.x + n.width - 10}" y="${n.y + 18}" text-anchor="end" font-size="9.5" font-weight="700" fill="${style.badge}">${escapeXml(n.badge)}</text>`,
      );
    }
  }

  parts.push('</svg>');
  return parts.join('\n');
}

export function buildAbapFlowAiSpecPrompt(graph: AbapFlowGraph, sourceText: string): string {
  const readTables = graph.nodes.filter((n) => n.kind === 'table_read').map((n) => n.title);
  const writeTables = graph.nodes.filter((n) => n.kind === 'table_write').map((n) => n.title);
  const bapis = graph.nodes
    .filter((n) => n.kind === 'bapi_out' && !n.isNoise)
    .map((n) => n.title);
  const errs = graph.nodes.filter((n) => n.kind === 'error_out').map((n) => `${n.title}(${n.subtitle || ''})`);
  const coreModules = graph.units
    .filter((u) => u.category === 'business')
    .map((u) => `${u.name}${u.comment ? `(${u.comment})` : ''}`);

  const lines = [
    `请根据以下 ABAP 逻辑画布解析结果与源码，用通俗清晰的业务语言输出一份可直接放入 FS/TS 的「程序业务说明书」（含：业务目标、核心模块执行顺序、前置数据校验规则、落库/接口副作用、报错触发条件与排查建议）：`,
    `- 对象：${graph.objectType} ${graph.objectName}${graph.serverName ? `（${graph.serverName}）` : ''}，共 ${graph.totalLines} 行`,
    `- 核心业务模块 (${coreModules.length})：${coreModules.join(' -> ') || '主程序'}`,
    `- 读取表 (${readTables.length})：${readTables.join(', ') || '无'}`,
    `- 写入表 (${writeTables.length})：${writeTables.join(', ') || '无'}`,
    `- 关键 BAPI/接口 (${bapis.length})：${bapis.join(', ') || '无'}`,
    `- 阻断报错点 (${errs.length})：${errs.join(' ; ') || '无'}`,
  ];

  if (graph.risks.length > 0) {
    lines.push(`- 静态风险预警：${graph.risks.map((r) => `L${r.line} ${r.title}`).join(' ; ')}`);
  }

  lines.push('\n【源码片段】\n```abap\n' + sourceText.slice(0, 6000) + '\n```');
  return lines.join('\n');
}
