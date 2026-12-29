import type {
  SapBapiInspectResult,
  SapBapiStructField,
  SapFunctionParamMeta,
  SapInterfaceFieldStatus,
  SapInterfaceFieldTraceItem,
  SapInterfaceMissingRequiredItem,
  SapInterfaceXrayResult,
} from './types.ts';

export interface ParsedPayloadLeaf {
  externalPath: string;
  externalKey: string;
  parentKey?: string;
  rowIndex?: number;
  rawValue: string;
}

export interface ParsedExternalPayload {
  format: 'json' | 'xml';
  leaves: ParsedPayloadLeaf[];
}

const ENVELOPE_WRAPPER_TAGS = new Set([
  'envelope',
  'header',
  'body',
  'request',
  'req',
  'data',
  'payload',
  'root',
  'input',
]);

/**
 * Common enterprise JSON / XML field names mapped to canonical SAP DDIC field candidates.
 * Used only to match fields that actually exist on the target RFC's signature.
 */
const INTERFACE_SYNONYM_MAP: Record<string, string[]> = {
  bpno: ['PARTNER', 'BPHEADER', 'BU_PARTNER'],
  bpcode: ['PARTNER', 'BPHEADER', 'BU_PARTNER'],
  partnerno: ['PARTNER', 'BPHEADER', 'BU_PARTNER'],
  partnerid: ['PARTNER', 'BPHEADER', 'BU_PARTNER'],
  partnertype: ['MAINTYPE', 'PARTNER_TYPE', 'BU_TYPE', 'BPKIND', 'RLTYP'],
  bptype: ['MAINTYPE', 'PARTNER_TYPE', 'BU_TYPE', 'BPKIND'],
  maintype: ['MAINTYPE', 'PARTNER_TYPE', 'BU_TYPE'],
  creditcode: ['IDNUMBER', 'STCEG', 'TAXNUM'],
  uscc: ['IDNUMBER', 'STCEG', 'TAXNUM'],
  taxno: ['IDNUMBER', 'STCEG', 'TAXNUM'],
  taxnumber: ['IDNUMBER', 'STCEG', 'TAXNUM'],
  idnumber: ['IDNUMBER', 'STCEG'],
  idtype: ['TYPE', 'IDTYPE', 'TAXTYPE'],
  partnername: ['NAME_ORG1', 'NAME1', 'MC_NAME1', 'PARTNER_NAME'],
  companyname: ['NAME_ORG1', 'NAME1', 'COMP_NAME'],
  custname: ['NAME1', 'NAME_ORG1'],
  vendorname: ['NAME1', 'NAME_ORG1'],
  customerno: ['KUNNR', 'CUSTOMER'],
  custcode: ['KUNNR', 'CUSTOMER'],
  vendorno: ['LIFNR', 'VENDOR'],
  suppliercode: ['LIFNR', 'VENDOR'],
  companycode: ['BUKRS', 'COMP_CODE'],
  orgcode: ['BUKRS', 'EKORG', 'VKORG'],
  purchorg: ['EKORG', 'PURCH_ORG'],
  salesorg: ['VKORG', 'SALES_ORG'],
  plant: ['WERKS', 'PLANT'],
  plantcode: ['WERKS', 'PLANT'],
  storageloc: ['LGORT', 'STGE_LOC'],
  locationcode: ['LGORT', 'STGE_LOC'],
  deliveryno: ['VBELN', 'DELIV_NUMB', 'VBELN_VL', 'DELIV'],
  dnno: ['VBELN', 'DELIV_NUMB'],
  pono: ['EBELN', 'PO_NUMBER', 'PURCHASEORDER'],
  purchaseorder: ['EBELN', 'PO_NUMBER', 'PURCHASEORDER'],
  itemno: ['POSNR', 'DELIV_ITEM', 'EBELP', 'PO_ITEM', 'ITEM_NO'],
  lineno: ['POSNR', 'DELIV_ITEM', 'EBELP', 'PO_ITEM'],
  materialcode: ['MATNR', 'MATERIAL'],
  material: ['MATNR', 'MATERIAL'],
  sku: ['MATNR', 'MATERIAL'],
  batchno: ['CHARG', 'BATCH'],
  batch: ['CHARG', 'BATCH'],
  lotno: ['CHARG', 'BATCH'],
  qty: ['LFIMG', 'DLV_QTY', 'MENGE', 'QUANTITY', 'ERFMG'],
  postqty: ['LFIMG', 'DLV_QTY', 'MENGE', 'ERFMG'],
  quantity: ['LFIMG', 'DLV_QTY', 'MENGE', 'QUANTITY'],
  uom: ['MEINS', 'VRKME', 'DLV_QTY_IMUNIT', 'ENTRY_UOM', 'PO_UNIT'],
  unit: ['MEINS', 'VRKME', 'ENTRY_UOM'],
  postingdate: ['BUDAT', 'PSTNG_DATE', 'WADAT_IST'],
  docdate: ['BLDAT', 'DOC_DATE'],
  extdocno: ['XBLNR', 'REF_DOC_NO', 'EXT_ID', 'MSGID'],
  msgid: ['MSGID', 'ZMSGID', 'EXT_ID'],
  biztype: ['ZBTYPE', 'BTYPE', 'BIZ_TYPE'],
};

const ALPHA_KEY_FIELDS = new Set([
  'PARTNER',
  'BPHEADER',
  'KUNNR',
  'CUSTOMER',
  'LIFNR',
  'VENDOR',
  'VBELN',
  'DELIV_NUMB',
  'EBELN',
  'PO_NUMBER',
  'PURCHASEORDER',
  'MATNR',
  'MATERIAL',
  'BELNR',
  'AUFNR',
  'BANFN',
  'POSNR',
  'DELIV_ITEM',
]);

/**
 * Standard SAP BAPI -> physical DDIC table landing hints when the RFC delegates persistence to standard BAPIs.
 */
const STANDARD_FIELD_TABLE_HINTS: Array<{
  bapiPattern: RegExp;
  fieldMap: Record<string, { table: string; field: string; label?: string }>;
}> = [
  {
    bapiPattern: /(?:BUPA|CVI_EI|PARTNER|BUT0)/i,
    fieldMap: {
      PARTNER: { table: 'BUT000', field: 'PARTNER', label: '业务伙伴编号' },
      BPHEADER: { table: 'BUT000', field: 'PARTNER', label: '业务伙伴编号' },
      NAME_ORG1: { table: 'BUT000', field: 'NAME_ORG1', label: '组织名称 1' },
      NAME1: { table: 'BUT000', field: 'NAME_ORG1', label: '名称 1' },
      BU_GROUP: { table: 'BUT000', field: 'BU_GROUP', label: 'BP 分组' },
      MAINTYPE: { table: 'BUT000', field: 'BU_GROUP', label: '伙伴主类型' },
      IDNUMBER: { table: 'BUT0ID', field: 'IDNUMBER', label: '证件/统一社会信用代码' },
      TYPE: { table: 'BUT0ID', field: 'TYPE', label: '证件类型' },
      IDTYPE: { table: 'BUT0ID', field: 'TYPE', label: '证件类型' },
      KUNNR: { table: 'KNA1', field: 'KUNNR', label: '客户编号' },
      LIFNR: { table: 'LFA1', field: 'LIFNR', label: '供应商编号' },
      BUKRS: { table: 'KNB1', field: 'BUKRS', label: '公司代码' },
      AKONT: { table: 'KNB1', field: 'AKONT', label: '统驭科目' },
    },
  },
  {
    bapiPattern: /(?:OUTB_DELIVERY|INB_DELIVERY|VL02|GOODSMVT|LIKP|LIPS)/i,
    fieldMap: {
      VBELN: { table: 'LIKP', field: 'VBELN', label: '交货单号' },
      DELIV_NUMB: { table: 'LIKP', field: 'VBELN', label: '交货单号' },
      WADAT_IST: { table: 'LIKP', field: 'WADAT_IST', label: '实际货物移动日期' },
      BUDAT: { table: 'MKPF', field: 'BUDAT', label: '过账日期' },
      POSNR: { table: 'LIPS', field: 'POSNR', label: '交货行项目' },
      DELIV_ITEM: { table: 'LIPS', field: 'POSNR', label: '交货行项目' },
      MATNR: { table: 'LIPS', field: 'MATNR', label: '物料编码' },
      MATERIAL: { table: 'LIPS', field: 'MATNR', label: '物料编码' },
      LFIMG: { table: 'LIPS', field: 'LFIMG', label: '实际交货数量' },
      DLV_QTY: { table: 'LIPS', field: 'LFIMG', label: '实际交货数量' },
      VRKME: { table: 'LIPS', field: 'VRKME', label: '销售单位' },
      MEINS: { table: 'LIPS', field: 'MEINS', label: '基本计量单位' },
      WERKS: { table: 'LIPS', field: 'WERKS', label: '工厂' },
      LGORT: { table: 'LIPS', field: 'LGORT', label: '库存地点' },
      CHARG: { table: 'LIPS', field: 'CHARG', label: '批次' },
    },
  },
  {
    bapiPattern: /(?:BAPI_PO_|ME21|ME22|EKKO|EKPO)/i,
    fieldMap: {
      EBELN: { table: 'EKKO', field: 'EBELN', label: '采购订单号' },
      PO_NUMBER: { table: 'EKKO', field: 'EBELN', label: '采购订单号' },
      PURCHASEORDER: { table: 'EKKO', field: 'EBELN', label: '采购订单号' },
      BUKRS: { table: 'EKKO', field: 'BUKRS', label: '公司代码' },
      COMP_CODE: { table: 'EKKO', field: 'BUKRS', label: '公司代码' },
      LIFNR: { table: 'EKKO', field: 'LIFNR', label: '供应商' },
      VENDOR: { table: 'EKKO', field: 'LIFNR', label: '供应商' },
      EKORG: { table: 'EKKO', field: 'EKORG', label: '采购组织' },
      PURCH_ORG: { table: 'EKKO', field: 'EKORG', label: '采购组织' },
      EBELP: { table: 'EKPO', field: 'EBELP', label: '采购行号' },
      PO_ITEM: { table: 'EKPO', field: 'EBELP', label: '采购行号' },
      MATNR: { table: 'EKPO', field: 'MATNR', label: '物料编号' },
      MATERIAL: { table: 'EKPO', field: 'MATNR', label: '物料编号' },
      MENGE: { table: 'EKPO', field: 'MENGE', label: '采购数量' },
      QUANTITY: { table: 'EKPO', field: 'MENGE', label: '采购数量' },
      WERKS: { table: 'EKPO', field: 'WERKS', label: '工厂' },
      PLANT: { table: 'EKPO', field: 'WERKS', label: '工厂' },
      NETPR: { table: 'EKPO', field: 'NETPR', label: '净价' },
    },
  },
];

function normToken(key: string): string {
  return key.replace(/[^A-Za-z0-9]/g, '').toLowerCase();
}

function stripLeadingPrefix(token: string): string {
  return token.replace(/^(?:iv|is|it|ev|es|et|cv|cs|ct|lv|ls|lt|gv|gs|gt|z|y)_?/i, '').replace(/[^A-Za-z0-9]/g, '').toLowerCase();
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function walkJsonNodes(
  node: unknown,
  pathPrefix: string,
  parentKey: string | undefined,
  rowIndex: number | undefined,
  out: ParsedPayloadLeaf[],
): void {
  if (node === null || node === undefined) {
    if (pathPrefix) {
      const key = pathPrefix.split('.').pop()?.replace(/\[\d+\]$/, '') || pathPrefix;
      out.push({ externalPath: pathPrefix, externalKey: key, parentKey, rowIndex, rawValue: '' });
    }
    return;
  }
  if (typeof node === 'string' || typeof node === 'number' || typeof node === 'boolean') {
    const key = pathPrefix.split('.').pop()?.replace(/\[\d+\]$/, '') || 'value';
    out.push({
      externalPath: pathPrefix || key,
      externalKey: key,
      ...(parentKey ? { parentKey } : {}),
      ...(rowIndex !== undefined ? { rowIndex } : {}),
      rawValue: String(node),
    });
    return;
  }
  if (Array.isArray(node)) {
    // Only expand first 5 rows in X-Ray visual trace to stay crisp while keeping full array in compiled tables
    const cap = Math.min(node.length, 5);
    for (let idx = 0; idx < cap; idx += 1) {
      const nextPath = pathPrefix ? `${pathPrefix}[${idx}]` : `[${idx}]`;
      const pKey = pathPrefix.split('.').pop()?.replace(/\[\d+\]$/, '');
      walkJsonNodes(node[idx], nextPath, pKey, idx, out);
    }
    return;
  }
  if (typeof node === 'object') {
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      const nextPath = pathPrefix ? `${pathPrefix}.${k}` : k;
      walkJsonNodes(v, nextPath, pathPrefix.split('.').pop()?.replace(/\[\d+\]$/, ''), rowIndex, out);
    }
  }
}

interface SimpleXmlNode {
  tag: string;
  children: SimpleXmlNode[];
  text: string;
}

function parseSimpleXmlTree(xml: string): SimpleXmlNode[] {
  const cleaned = xml
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, inner: string) =>
      inner.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
    );

  const root: SimpleXmlNode = { tag: '__ROOT__', children: [], text: '' };
  const stack: SimpleXmlNode[] = [root];
  const tagRegex = /<\/?([A-Za-z0-9_.:-]+)(?:\s[^>]*)?\/?>/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(cleaned)) !== null) {
    const full = match[0];
    const rawName = match[1] ?? '';
    const localTag = rawName.includes(':') ? rawName.split(':').pop()! : rawName;
    const textBetween = cleaned.slice(lastIdx, match.index).trim();
    if (textBetween && stack.length > 0) {
      stack[stack.length - 1].text += decodeXmlEntities(textBetween);
    }
    lastIdx = match.index + full.length;

    if (full.startsWith('</')) {
      if (stack.length > 1) stack.pop();
    } else if (full.endsWith('/>')) {
      const leaf: SimpleXmlNode = { tag: localTag, children: [], text: '' };
      stack[stack.length - 1].children.push(leaf);
    } else {
      const node: SimpleXmlNode = { tag: localTag, children: [], text: '' };
      stack[stack.length - 1].children.push(node);
      stack.push(node);
    }
  }
  return root.children;
}

function walkXmlNodes(
  nodes: SimpleXmlNode[],
  pathPrefix: string,
  parentKey: string | undefined,
  rowIndex: number | undefined,
  out: ParsedPayloadLeaf[],
): void {
  const tagCounts = new Map<string, number>();
  for (const n of nodes) {
    tagCounts.set(n.tag, (tagCounts.get(n.tag) ?? 0) + 1);
  }
  const seenIdx = new Map<string, number>();

  for (const n of nodes) {
    const isRepeating = (tagCounts.get(n.tag) ?? 0) > 1 || /^item$/i.test(n.tag);
    const curIdx = seenIdx.get(n.tag) ?? 0;
    seenIdx.set(n.tag, curIdx + 1);
    if (isRepeating && curIdx >= 5) continue;

    const skipEnvelope = !pathPrefix && ENVELOPE_WRAPPER_TAGS.has(n.tag.toLowerCase()) && n.children.length > 0;
    if (skipEnvelope) {
      walkXmlNodes(n.children, '', undefined, rowIndex, out);
      continue;
    }

    const seg = isRepeating ? `${n.tag}[${curIdx}]` : n.tag;
    const nextPath = pathPrefix ? `${pathPrefix}.${seg}` : seg;
    const effectiveRow = isRepeating ? curIdx : rowIndex;

    if (n.children.length === 0) {
      out.push({
        externalPath: nextPath,
        externalKey: n.tag,
        ...(parentKey ? { parentKey } : {}),
        ...(effectiveRow !== undefined ? { rowIndex: effectiveRow } : {}),
        rawValue: n.text.trim(),
      });
    } else {
      walkXmlNodes(n.children, nextPath, n.tag, effectiveRow, out);
    }
  }
}

/**
 * Parses raw external JSON (including string-wrapped JSON from SAP log tables) or XML/SOAP
 * into normalized leaf field entries.
 */
export function parseExternalInterfacePayload(payloadText: string): ParsedExternalPayload {
  let trimmed = payloadText.trim();
  if (!trimmed) {
    throw new Error('请输入或选择一段 JSON / XML 接口报文');
  }

  // Unwrap double-encoded JSON strings often stored inside Z*LOG-ZJSON columns
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      const inner = JSON.parse(trimmed);
      if (typeof inner === 'string') trimmed = inner.trim();
    } catch {
      // keep raw
    }
  }

  if (trimmed.startsWith('<')) {
    const xmlRoots = parseSimpleXmlTree(trimmed);
    const leaves: ParsedPayloadLeaf[] = [];
    walkXmlNodes(xmlRoots, '', undefined, undefined, leaves);
    if (leaves.length === 0) {
      throw new Error('未能从 XML 报文中解析出有效字段节点');
    }
    return { format: 'xml', leaves };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(trimmed);
  } catch (err) {
    throw new Error(`报文 JSON 解析失败：${err instanceof Error ? err.message : String(err)}`);
  }
  const leaves: ParsedPayloadLeaf[] = [];
  walkJsonNodes(parsedJson, '', undefined, undefined, leaves);
  return { format: 'json', leaves };
}

interface CandidateRfcSlot {
  paramName: string;
  paramKind: 'I' | 'T' | 'C' | 'E';
  structName?: string;
  fieldName: string; // equals paramName for scalar parameters
  isScalar: boolean;
  label?: string;
  dataType?: string;
  length?: number;
  optional?: boolean;
}

function buildCandidateRfcSlots(
  inspect?: SapBapiInspectResult | null,
  sourceText?: string,
): CandidateRfcSlot[] {
  const slots: CandidateRfcSlot[] = [];
  const seen = new Set<string>();

  const pushSlot = (s: CandidateRfcSlot) => {
    const key = `${s.paramName}::${s.fieldName}`;
    if (seen.has(key)) return;
    seen.add(key);
    slots.push(s);
  };

  if (inspect) {
    for (const p of inspect.params as SapFunctionParamMeta[]) {
      if (p.paramType !== 'I' && p.paramType !== 'T' && p.paramType !== 'C') continue;
      const pKind = p.paramType as 'I' | 'T' | 'C';
      const paramUpper = p.name.toUpperCase();
      const typeUpper = (p.structure || '').toUpperCase();
      const structFields: SapBapiStructField[] | undefined =
        inspect.structFields?.[typeUpper] ?? inspect.structFields?.[paramUpper];

      if (structFields && structFields.length > 0) {
        for (const sf of structFields) {
          pushSlot({
            paramName: paramUpper,
            paramKind: pKind,
            structName: typeUpper || undefined,
            fieldName: sf.fieldName.toUpperCase(),
            isScalar: false,
            label: sf.description || p.description,
            dataType: sf.dataType,
            length: sf.length,
            optional: p.optional,
          });
        }
      } else {
        pushSlot({
          paramName: paramUpper,
          paramKind: pKind,
          structName: typeUpper || undefined,
          fieldName: paramUpper,
          isScalar: true,
          label: p.description,
          dataType: typeUpper || undefined,
          optional: p.optional,
        });
      }
    }
  }

  // Supplement from ABAP source expressions like `is_partner-bpheader` or `ls_item-matnr` when DDIC metadata is partial
  if (sourceText) {
    const paramPrefixes = new Map<string, 'I' | 'T' | 'C'>();
    if (inspect) {
      for (const p of inspect.params) {
        if (p.paramType === 'I' || p.paramType === 'T' || p.paramType === 'C') {
          paramPrefixes.set(p.name.toUpperCase(), p.paramType);
        }
      }
    }
    const compRe = /\b([iIcCtT][sStTvV]_[A-Za-z0-9_]+)-([A-Za-z0-9_]+)\b/g;
    let m: RegExpExecArray | null;
    while ((m = compRe.exec(sourceText)) !== null) {
      const pName = m[1].toUpperCase();
      const fName = m[2].toUpperCase();
      const kind = paramPrefixes.get(pName) ?? (pName.startsWith('IT_') ? 'T' : 'I');
      pushSlot({
        paramName: pName,
        paramKind: kind,
        fieldName: fName,
        isScalar: false,
      });
    }
  }

  return slots;
}

function matchLeafToRfcSlot(
  leaf: ParsedPayloadLeaf,
  slots: CandidateRfcSlot[],
): { slot?: CandidateRfcSlot; confidence: SapInterfaceFieldTraceItem['matchConfidence'] } {
  if (slots.length === 0) return { confidence: 'unmapped' };

  const keyNorm = normToken(leaf.externalKey);
  const keyStripped = stripLeadingPrefix(leaf.externalKey);
  const parentNorm = leaf.parentKey ? normToken(leaf.parentKey) : '';
  const isArrayLeaf = leaf.rowIndex !== undefined;

  const preferContainerBonus = (s: CandidateRfcSlot): number => {
    let bonus = 0;
    if (isArrayLeaf && s.paramKind === 'T') bonus += 8;
    if (!isArrayLeaf && s.paramKind === 'I') bonus += 4;
    if (parentNorm && (normToken(s.paramName).includes(parentNorm) || stripLeadingPrefix(s.paramName) === stripLeadingPrefix(leaf.parentKey || ''))) {
      bonus += 12;
    }
    return bonus;
  };

  // Tier 1: Exact field name match
  const exactHits = slots.filter((s) => {
    const fNorm = normToken(s.fieldName);
    const fStrip = stripLeadingPrefix(s.fieldName);
    return fNorm === keyNorm || (s.isScalar && fStrip === keyNorm) || (keyStripped.length >= 4 && fNorm === keyStripped);
  });
  if (exactHits.length > 0) {
    exactHits.sort((a, b) => preferContainerBonus(b) - preferContainerBonus(a));
    return { slot: exactHits[0], confidence: 'exact' };
  }

  // Tier 2: SAP Interface Synonym Dictionary match
  const synonymTargets = INTERFACE_SYNONYM_MAP[keyNorm] || INTERFACE_SYNONYM_MAP[keyStripped];
  if (synonymTargets && synonymTargets.length > 0) {
    for (const targetField of synonymTargets) {
      const tNorm = normToken(targetField);
      const synHits = slots.filter((s) => normToken(s.fieldName) === tNorm || stripLeadingPrefix(s.fieldName) === tNorm);
      if (synHits.length > 0) {
        synHits.sort((a, b) => preferContainerBonus(b) - preferContainerBonus(a));
        return { slot: synHits[0], confidence: 'synonym' };
      }
    }
  }

  // Tier 3: Safe suffix/substring match for prefixed custom fields (e.g. `zbtype` <-> `btype`, `delivNo` <-> `deliv`)
  if (keyStripped.length >= 5) {
    const fuzzyHits = slots.filter((s) => {
      const fStrip = stripLeadingPrefix(s.fieldName);
      return fStrip.length >= 4 && (fStrip === keyStripped || (keyStripped.length >= 6 && fStrip.includes(keyStripped)));
    });
    if (fuzzyHits.length > 0) {
      fuzzyHits.sort((a, b) => preferContainerBonus(b) - preferContainerBonus(a));
      return { slot: fuzzyHits[0], confidence: 'fuzzy' };
    }
  }

  return { confidence: 'unmapped' };
}

interface SourceAnalysisHints {
  calledBapis: string[];
  writtenTables: string[];
  fieldUsages: Map<
    string,
    {
      hasAlphaPad?: boolean;
      alphaLine?: number;
      alphaSnippet?: string;
      valueMapLine?: number;
      valueMapSnippet?: string;
      valueMapSummary?: string;
      validationTable?: string;
      validationLine?: number;
      validationSnippet?: string;
      directWriteTable?: string;
      directWriteField?: string;
      directWriteLine?: number;
      firstRefLine?: number;
      firstRefSnippet?: string;
    }
  >;
  requiredChecks: Array<{ fieldKey: string; line: number; snippet: string }>;
}

function analyzeRfcSourceCode(sourceText?: string): SourceAnalysisHints {
  const hints: SourceAnalysisHints = {
    calledBapis: [],
    writtenTables: [],
    fieldUsages: new Map(),
    requiredChecks: [],
  };
  if (!sourceText || !sourceText.trim()) return hints;

  const lines = sourceText.split(/\r?\n/);
  const ensureUsage = (fieldUpper: string) => {
    let u = hints.fieldUsages.get(fieldUpper);
    if (!u) {
      u = {};
      hints.fieldUsages.set(fieldUpper, u);
    }
    return u;
  };

  // Map local structure variables back to custom/standard tables when `MODIFY/INSERT/UPDATE <tab> FROM <var>` appears
  const varToWriteTable = new Map<string, string>();
  for (let idx = 0; idx < lines.length; idx += 1) {
    const raw = lines[idx] ?? '';
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('*') || trimmed.startsWith('"')) continue;

    const callMatch = /CALL\s+FUNCTION\s+'([A-Za-z0-9_/]+)'/i.exec(trimmed);
    if (callMatch) {
      const fn = callMatch[1].toUpperCase();
      if (!hints.calledBapis.includes(fn)) hints.calledBapis.push(fn);
    }

    const writeMatch = /\b(?:MODIFY|INSERT|UPDATE)\s+([A-Za-z0-9_/]+)\s+FROM\s+(?:TABLE\s+)?@?([A-Za-z0-9_]+)/i.exec(trimmed);
    if (writeMatch) {
      const tbl = writeMatch[1].toUpperCase();
      const vName = writeMatch[2].toUpperCase();
      if (!['SCREEN', 'LINES'].includes(tbl)) {
        if (!hints.writtenTables.includes(tbl)) hints.writtenTables.push(tbl);
        varToWriteTable.set(vName, tbl);
      }
    }
  }

  for (let idx = 0; idx < lines.length; idx += 1) {
    const lineNo = idx + 1;
    const raw = lines[idx] ?? '';
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('*') || trimmed.startsWith('"')) continue;

    // 1. Required check: IF is_xxx-fld IS INITIAL
    const reqMatch = /\bIF\s+([A-Za-z0-9_]+(?:-([A-Za-z0-9_]+))?)\s+IS\s+INITIAL\b/i.exec(trimmed);
    if (reqMatch) {
      const nextWindow = lines.slice(idx + 1, Math.min(lines.length, idx + 6)).join(' ');
      if (/\b(?:MESSAGE|RETURN|RAISE|ev_type\s*=\s*'E'|es_return-type\s*=\s*'E')\b/i.test(nextWindow)) {
        const key = (reqMatch[2] || reqMatch[1]).toUpperCase();
        hints.requiredChecks.push({ fieldKey: key, line: lineNo, snippet: trimmed });
      }
    }

    // 2. ALPHA padding: ALPHA = IN or CONVERSION_EXIT_ALPHA_INPUT
    if (/ALPHA\s*=\s*IN|CONVERSION_EXIT_ALPHA_INPUT/i.test(trimmed)) {
      const windowBlock = lines.slice(Math.max(0, idx - 1), Math.min(lines.length, idx + 6)).join(' ');
      const compMatches = windowBlock.matchAll(/\b[A-Za-z0-9_]+-([A-Za-z0-9_]+)\b/g);
      for (const cm of compMatches) {
        const fld = cm[1].toUpperCase();
        const u = ensureUsage(fld);
        u.hasAlphaPad = true;
        u.alphaLine = u.alphaLine ?? lineNo;
        u.alphaSnippet = u.alphaSnippet ?? trimmed;
      }
      const scalarMatches = windowBlock.matchAll(/\b(IV_[A-Za-z0-9_]+)\b/gi);
      for (const sm of scalarMatches) {
        const fld = sm[1].toUpperCase();
        const u = ensureUsage(fld);
        u.hasAlphaPad = true;
        u.alphaLine = u.alphaLine ?? lineNo;
        u.alphaSnippet = u.alphaSnippet ?? trimmed;
      }
    }

    // 3. SELECT validation referencing an input component
    const selMatch = /\bSELECT\s+(?:SINGLE\s+)?[\s\S]*?\bFROM\s+([A-Za-z0-9_/]+)/i.exec(trimmed);
    if (selMatch) {
      const tbl = selMatch[1].toUpperCase();
      const sqlBlock = lines.slice(idx, Math.min(lines.length, idx + 5)).join(' ');
      for (const cm of sqlBlock.matchAll(/@?[A-Za-z0-9_]+-([A-Za-z0-9_]+)/g)) {
        const fld = cm[1].toUpperCase();
        const u = ensureUsage(fld);
        u.validationTable = u.validationTable ?? tbl;
        u.validationLine = u.validationLine ?? lineNo;
        u.validationSnippet = u.validationSnippet ?? trimmed;
      }
    }

    // 4. Branch / IF / CASE or target struct field mapping
    const assignMatch = /^([A-Za-z0-9_]+)-([A-Za-z0-9_]+)\s*=\s*(.+)\.\s*$/i.exec(trimmed);
    if (assignMatch) {
      const lhsVar = assignMatch[1].toUpperCase();
      const lhsField = assignMatch[2].toUpperCase();
      const rhs = assignMatch[3];
      for (const cm of rhs.matchAll(/\b([A-Za-z0-9_]+)-([A-Za-z0-9_]+)\b/g)) {
        const rhsField = cm[2].toUpperCase();
        const u = ensureUsage(rhsField);
        u.firstRefLine = u.firstRefLine ?? lineNo;
        u.firstRefSnippet = u.firstRefSnippet ?? trimmed;
        const mappedTbl = varToWriteTable.get(lhsVar);
        if (mappedTbl) {
          u.directWriteTable = mappedTbl;
          u.directWriteField = lhsField;
          u.directWriteLine = lineNo;
        } else if (lhsField !== rhsField) {
          u.valueMapLine = u.valueMapLine ?? lineNo;
          u.valueMapSnippet = u.valueMapSnippet ?? trimmed;
          u.valueMapSummary = `映射至 ${lhsVar}-${lhsField}`;
        }
      }
    }

    const ifBranchMatch = /\b(?:IF|ELSEIF|WHEN)\b[\s\S]*?\b[A-Za-z0-9_]+-([A-Za-z0-9_]+)\s*(?:=|<>|CA|CS)\s*([^\s.]+)/i.exec(trimmed);
    if (ifBranchMatch) {
      const fld = ifBranchMatch[1].toUpperCase();
      const u = ensureUsage(fld);
      u.valueMapLine = u.valueMapLine ?? lineNo;
      u.valueMapSnippet = u.valueMapSnippet ?? trimmed;
      u.valueMapSummary = u.valueMapSummary ?? `分支判断 (${trimmed.replace(/\.$/, '')})`;
    }

    // Generic first reference fallback
    for (const cm of trimmed.matchAll(/\b(?:IS|IT|IV|CS|CT|LS)_[A-Za-z0-9_]*-([A-Za-z0-9_]+)\b/gi)) {
      const fld = cm[1].toUpperCase();
      const u = ensureUsage(fld);
      u.firstRefLine = u.firstRefLine ?? lineNo;
      u.firstRefSnippet = u.firstRefSnippet ?? trimmed;
    }
  }

  return hints;
}

function padAlphaDigits(raw: string, length: number): string {
  const trimmed = raw.trim();
  if (/^\d+$/.test(trimmed) && trimmed.length < length) {
    return trimmed.padStart(length, '0');
  }
  return trimmed;
}

function resolveDownstreamLanding(
  fieldUpper: string,
  functionNameUpper: string,
  sourceHints: SourceAnalysisHints,
): {
  targetKind?: 'table' | 'bapi' | 'outbound_fm';
  targetTable?: string;
  targetField?: string;
  targetFieldLabel?: string;
  viaBapi?: string;
} {
  const usage = sourceHints.fieldUsages.get(fieldUpper);
  const isLogTableWrite = Boolean(usage?.directWriteTable && /(?:_LOG|LOG$)/i.test(usage.directWriteTable));

  if (usage?.directWriteTable && !isLogTableWrite) {
    return {
      targetKind: 'table',
      targetTable: usage.directWriteTable,
      targetField: usage.directWriteField || fieldUpper,
    };
  }

  const allBapiSignals = [functionNameUpper, ...sourceHints.calledBapis].join(' ');
  for (const group of STANDARD_FIELD_TABLE_HINTS) {
    if (group.bapiPattern.test(allBapiSignals) && group.fieldMap[fieldUpper]) {
      const hit = group.fieldMap[fieldUpper];
      const matchedBapi = sourceHints.calledBapis.find((b) => group.bapiPattern.test(b) || b.startsWith('BAPI_') || b.startsWith('CVI_'));
      return {
        targetKind: matchedBapi ? 'bapi' : 'table',
        targetTable: hit.table,
        targetField: hit.field,
        ...(hit.label ? { targetFieldLabel: hit.label } : {}),
        ...(matchedBapi ? { viaBapi: matchedBapi } : {}),
      };
    }
  }

  if (usage?.directWriteTable) {
    return {
      targetKind: 'table',
      targetTable: usage.directWriteTable,
      targetField: usage.directWriteField || fieldUpper,
    };
  }

  if (usage?.validationTable) {
    return {
      targetKind: 'table',
      targetTable: usage.validationTable,
      targetField: fieldUpper,
    };
  }

  const primaryBapi = sourceHints.calledBapis.find(
    (fn) => !fn.includes('COMMIT') && !fn.includes('ROLLBACK') && !fn.startsWith('CONVERSION_EXIT'),
  );
  if (primaryBapi) {
    return {
      targetKind: primaryBapi.startsWith('BAPI_') ? 'bapi' : 'outbound_fm',
      viaBapi: primaryBapi,
      targetField: fieldUpper,
    };
  }

  if (sourceHints.writtenTables[0]) {
    return {
      targetKind: 'table',
      targetTable: sourceHints.writtenTables[0],
      targetField: fieldUpper,
    };
  }

  return {};
}

/**
 * Runs the full 4-Stage Interface Payload X-Ray:
 * External JSON/XML -> RFC Input Parameter -> ABAP Transformation/Check -> Physical SAP Table & Live DB Verification,
 * plus auto-compiled RFC execution payload for 1-click TestRun replay.
 */
export function analyzeInterfacePayloadXray(opts: {
  serverName: string;
  functionName: string;
  functionTitle?: string;
  payloadText: string;
  inspect?: SapBapiInspectResult | null;
  sourceText?: string;
  liveDbRows?: Record<string, Array<Record<string, unknown>>>;
  isDemo?: boolean;
}): SapInterfaceXrayResult {
  const functionUpper = opts.functionName.trim().toUpperCase();
  const parsed = parseExternalInterfacePayload(opts.payloadText);
  const slots = buildCandidateRfcSlots(opts.inspect, opts.sourceText);
  const sourceHints = analyzeRfcSourceCode(opts.sourceText);

  const compiledParams: Record<string, unknown> = {};
  const compiledTables: Record<string, Array<Record<string, unknown>>> = {};
  const matchedFieldKeys = new Set<string>();
  const probedTables = new Set<string>();

  const items: SapInterfaceFieldTraceItem[] = [];

  for (let i = 0; i < parsed.leaves.length; i += 1) {
    const leaf = parsed.leaves[i];
    const { slot, confidence } = matchLeafToRfcSlot(leaf, slots);

    if (!slot || confidence === 'unmapped') {
      items.push({
        id: `xray-${i + 1}`,
        externalPath: leaf.externalPath,
        externalKey: leaf.externalKey,
        rawValue: leaf.rawValue,
        ...(leaf.rowIndex !== undefined ? { rowIndex: leaf.rowIndex } : {}),
        matchConfidence: 'unmapped',
        status: 'unmapped_drop',
        issueHint: `RFC ${functionUpper} 入参中无匹配字段，该报文值在反序列化/映射时会被静默丢弃`,
      });
      continue;
    }

    matchedFieldKeys.add(slot.fieldName);
    matchedFieldKeys.add(slot.paramName);

    // Populate auto-compiled RFC call arguments
    if (slot.paramKind === 'T') {
      const list = compiledTables[slot.paramName] ?? [];
      const rIdx = leaf.rowIndex ?? 0;
      while (list.length <= rIdx) list.push({});
      list[rIdx][slot.fieldName] = leaf.rawValue;
      compiledTables[slot.paramName] = list;
    } else if (slot.isScalar) {
      compiledParams[slot.paramName] = leaf.rawValue;
    } else {
      const obj = (compiledParams[slot.paramName] as Record<string, unknown> | undefined) ?? {};
      obj[slot.fieldName] = leaf.rawValue;
      compiledParams[slot.paramName] = obj;
    }

    const usage = sourceHints.fieldUsages.get(slot.fieldName) ?? sourceHints.fieldUsages.get(slot.paramName);
    const ddicLen = slot.length && slot.length > 0 ? slot.length : undefined;
    const ddicType = (slot.dataType || '').toUpperCase();
    const isCharLike = !ddicType || ['CHAR', 'C', 'NUMC', 'N', 'UNIT', 'CUKY', 'CLNT', 'LANG'].includes(ddicType);

    let transformKind: SapInterfaceFieldTraceItem['transformKind'] = 'direct';
    let transformSummary = '直传无改写';
    let transformedValue = leaf.rawValue;
    let codeLine = usage?.firstRefLine;
    let codeSnippet = usage?.firstRefSnippet;
    let status: SapInterfaceFieldStatus = 'mapped_ready';
    let issueHint: string | undefined;

    const effectiveAlphaLen = ddicLen ?? (slot.fieldName === 'MATNR' || slot.fieldName === 'MATERIAL' ? 18 : 10);
    const needsAlphaCheck = ALPHA_KEY_FIELDS.has(slot.fieldName) && /^\d+$/.test(leaf.rawValue.trim()) && leaf.rawValue.trim().length < effectiveAlphaLen;

    if (usage?.hasAlphaPad) {
      transformKind = 'alpha_pad';
      transformedValue = padAlphaDigits(leaf.rawValue, effectiveAlphaLen);
      codeLine = usage.alphaLine ?? codeLine;
      codeSnippet = usage.alphaSnippet ?? codeSnippet;
      transformSummary =
        transformedValue !== leaf.rawValue
          ? `ALPHA 前导补零 (${effectiveAlphaLen} 位)`
          : `已配置 ALPHA 补零`;
      if (transformedValue !== leaf.rawValue) {
        status = 'value_transformed';
      }
    } else if (needsAlphaCheck && usage?.validationTable) {
      transformKind = 'validation';
      codeLine = usage.validationLine ?? codeLine;
      codeSnippet = usage.validationSnippet ?? codeSnippet;
      transformSummary = `未做 ALPHA 补零直接查 ${usage.validationTable}`;
      status = 'missing_alpha';
      issueHint = `传入纯数字 '${leaf.rawValue}' 未补足 ${effectiveAlphaLen} 位前导零直接关联 ${usage.validationTable}，会导致查无记录`;
    }

    if (isCharLike && ddicLen && leaf.rawValue.length > ddicLen && ddicType !== 'STRING') {
      transformKind = 'truncate';
      transformedValue = leaf.rawValue.slice(0, ddicLen);
      transformSummary = `长度 ${leaf.rawValue.length} 超出 DDIC 长度 ${ddicLen}，尾部截断`;
      status = 'truncated_risk';
      issueHint = `原值共 ${leaf.rawValue.length} 字符，写入 ${slot.fieldName}(${ddicLen}) 后被截断丢字：「${leaf.rawValue.slice(ddicLen)}」`;
    } else if (usage?.valueMapSummary && status === 'mapped_ready') {
      transformKind = 'value_map';
      codeLine = usage.valueMapLine ?? codeLine;
      codeSnippet = usage.valueMapSnippet ?? codeSnippet;
      transformSummary = usage.valueMapSummary;
    } else if (usage?.validationTable && status === 'mapped_ready') {
      transformKind = 'validation';
      codeLine = usage.validationLine ?? codeLine;
      codeSnippet = usage.validationSnippet ?? codeSnippet;
      transformSummary = `关联校验 ${usage.validationTable}`;
    }

    const landing = resolveDownstreamLanding(slot.fieldName, functionUpper, sourceHints);
    let liveDbValue: string | undefined;

    if (landing.targetTable && opts.liveDbRows?.[landing.targetTable]) {
      probedTables.add(landing.targetTable);
      const rows = opts.liveDbRows[landing.targetTable];
      const targetRow = rows[leaf.rowIndex ?? 0] ?? rows[0];
      if (targetRow && landing.targetField && targetRow[landing.targetField] !== undefined) {
        liveDbValue = String(targetRow[landing.targetField] ?? '').trim();
        const cmpExpected = transformedValue.trim();
        if (status !== 'truncated_risk' && status !== 'missing_alpha') {
          const numericEqual =
            /^-?\d+(?:\.\d+)?$/.test(cmpExpected) &&
            /^-?\d+(?:\.\d+)?$/.test(liveDbValue) &&
            Number(cmpExpected) === Number(liveDbValue);
          if (liveDbValue === cmpExpected || numericEqual) {
            status = transformedValue !== leaf.rawValue ? 'value_transformed' : 'landed_match';
          } else {
            status = 'db_mismatch';
            issueHint = `报文期望写入 '${cmpExpected}'，但 ${landing.targetTable}-${landing.targetField} 实库当前值为 '${liveDbValue || "''"}'`;
          }
        }
      }
    }

    items.push({
      id: `xray-${i + 1}`,
      externalPath: leaf.externalPath,
      externalKey: leaf.externalKey,
      rawValue: leaf.rawValue,
      ...(leaf.rowIndex !== undefined ? { rowIndex: leaf.rowIndex } : {}),
      rfcParam: slot.paramName,
      rfcParamKind: slot.paramKind,
      ...(slot.structName ? { rfcStruct: slot.structName } : {}),
      rfcField: slot.fieldName,
      ...(slot.label ? { rfcFieldLabel: slot.label } : {}),
      ...(slot.dataType ? { ddicType: slot.dataType } : {}),
      ...(ddicLen ? { ddicLength: ddicLen } : {}),
      matchConfidence: confidence,
      transformKind,
      transformSummary,
      ...(codeLine ? { codeLine } : {}),
      ...(codeSnippet ? { codeSnippet } : {}),
      ...(transformedValue !== leaf.rawValue ? { transformedValue } : {}),
      ...landing,
      ...(liveDbValue !== undefined ? { liveDbValue } : {}),
      status,
      ...(issueHint ? { issueHint } : {}),
    });
  }

  // Detect mandatory checks in source code whose field was missing or empty in payload
  const missingRequired: SapInterfaceMissingRequiredItem[] = [];
  for (const chk of sourceHints.requiredChecks) {
    const provided = items.find(
      (it) => (it.rfcField === chk.fieldKey || it.rfcParam === chk.fieldKey) && it.rawValue.trim() !== '',
    );
    if (!provided) {
      const matchedSlot = slots.find((s) => s.fieldName === chk.fieldKey || s.paramName === chk.fieldKey);
      if (matchedSlot) {
        missingRequired.push({
          rfcParam: matchedSlot.paramName,
          rfcField: matchedSlot.fieldName,
          ...(matchedSlot.label ? { label: matchedSlot.label } : {}),
          checkedAtLine: chk.line,
          reason: `L${chk.line} 强制校验 ${chk.fieldKey} IS INITIAL 阻断返回，报文中缺失或为空`,
        });
      }
    }
  }

  const unmappedDropCount = items.filter((i) => i.status === 'unmapped_drop').length;
  const riskItems = items.filter(
    (i) =>
      i.status === 'truncated_risk' ||
      i.status === 'missing_alpha' ||
      i.status === 'validation_blocked' ||
      i.status === 'db_mismatch',
  );
  const transformOrRiskCount =
    riskItems.length + items.filter((i) => i.status === 'value_transformed').length + missingRequired.length;
  const dbVerifiedCount = items.filter((i) => i.liveDbValue !== undefined).length;
  const mappedCount = items.length - unmappedDropCount;

  let verdict: SapInterfaceXrayResult['verdict'] = 'clean';
  if (unmappedDropCount > 0 || missingRequired.length > 0 || riskItems.some((r) => r.status === 'missing_alpha' || r.status === 'validation_blocked')) {
    verdict = 'has_drops_or_blocks';
  } else if (riskItems.length > 0) {
    verdict = 'has_warnings';
  }

  const headlineParts: string[] = [];
  if (unmappedDropCount > 0) headlineParts.push(`${unmappedDropCount} 个报文节点未匹配函数入参`);
  if (missingRequired.length > 0) headlineParts.push(`${missingRequired.length} 个必填项缺失`);
  const truncCnt = items.filter((i) => i.status === 'truncated_risk').length;
  if (truncCnt > 0) headlineParts.push(`${truncCnt} 处长度截断`);
  const alphaCnt = items.filter((i) => i.status === 'missing_alpha').length;
  if (alphaCnt > 0) headlineParts.push(`${alphaCnt} 处未补零查表`);
  const mismatchCnt = items.filter((i) => i.status === 'db_mismatch').length;
  if (mismatchCnt > 0) headlineParts.push(`${mismatchCnt} 处与实库值不一致`);

  const headline =
    headlineParts.length > 0
      ? `发现问题：${headlineParts.join(' · ')}`
      : `全部 ${mappedCount} 个报文节点已匹配函数入参${dbVerifiedCount > 0 ? `（${dbVerifiedCount} 项与实库一致）` : ''}`;

  const summary = `解析 ${parsed.format.toUpperCase()} 报文共 ${items.length} 个节点：成功映射 ${mappedCount} 项，未接住 ${unmappedDropCount} 项，代码转换/风险 ${transformOrRiskCount} 项。`;

  const keyItem = items.find((i) => i.rfcField && ALPHA_KEY_FIELDS.has(i.rfcField) && i.rawValue.trim());
  const detectedKeySummary = keyItem
    ? `${keyItem.rfcField} = ${keyItem.transformedValue || keyItem.rawValue}`
    : undefined;

  return {
    serverName: opts.serverName,
    functionName: functionUpper,
    ...(opts.functionTitle ? { functionTitle: opts.functionTitle } : {}),
    ...(opts.isDemo ? { isDemo: true } : {}),
    payloadFormat: parsed.format,
    verdict,
    headline,
    summary,
    items,
    missingRequired,
    compiledRfcArgs: {
      params: compiledParams,
      tables: compiledTables,
    },
    ...(detectedKeySummary ? { detectedKeySummary } : {}),
    targetTablesProbed: [...probedTables],
    stats: {
      totalExternalFields: items.length,
      mappedCount,
      unmappedDropCount,
      transformOrRiskCount,
      dbVerifiedCount,
    },
    analyzedAt: new Date().toISOString(),
  };
}
