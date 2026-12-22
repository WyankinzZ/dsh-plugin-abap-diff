import { SAFE_TABLE_NAME_RE } from './sap-business-guards.ts';
import type { SapJoinClauseInput, SapJoinPair, SapTableColumnMeta, SapTableSchema } from './types.ts';

const SAFE_ALIAS_RE = /^T[1-9]\d?$/i;

const LOOKUP_TABLE_EXACT = new Set([
  'LFA1',
  'LFB1',
  'LFM1',
  'KNA1',
  'KNB1',
  'KNVV',
  'MARA',
  'MAKT',
  'MARC',
  'MARD',
  'MBEW',
  'CSKS',
  'CSKT',
  'SKA1',
  'SKAT',
  'SKB1',
  'CEPC',
  'CEPCT',
  'BUT000',
  'ADRC',
  'USR21',
  'USR02',
  'EKKO',
  'MKPF',
  'RBKP',
  'VBAK',
  'LIKP',
  'VBRK',
  'BKPF',
  'AUFK',
  'T001',
  'T001W',
  'T001L',
  'T001K',
  'T005',
  'T005T',
  'T005U',
  'T023',
  'T023T',
  'T024',
  'T024E',
  'T134',
  'T134T',
  'T156',
  'T156T',
  'T161',
  'T161T',
  'TVKO',
  'TVKOT',
  'TVTW',
  'TVTWT',
  'TSPA',
  'TSPAT',
  'TVST',
  'TVSTT',
]);

const DETAIL_TABLE_EXACT = new Set([
  'EKPO',
  'EKBE',
  'EKKN',
  'EKET',
  'MSEG',
  'RSEG',
  'VBAP',
  'VBFA',
  'VBEP',
  'LIPS',
  'VBRP',
  'BSEG',
  'ACDOCA',
  'AFKO',
  'AFPO',
  'RESB',
  'AFRU',
  'EBAN',
  'MATDOC',
]);

const PREFERRED_PREVIEW_FIELDS = [
  'NAME1',
  'NAME2',
  'MAKTX',
  'TXZ01',
  'ARKTX',
  'BUTXT',
  'LANDX',
  'LANDX50',
  'NATIO',
  'KTEXT',
  'LTEXT',
  'MCTXT',
  'BEZEI',
  'WGBEZ',
  'TXT50',
  'TXT20',
  'ORT01',
  'STRAS',
  'EBELP',
  'POSNR',
  'ZEILE',
  'BUZEI',
  'RSPOS',
  'MATNR',
  'WERKS',
  'LGORT',
  'BWART',
  'MENGE',
  'MEINS',
  'KWMENG',
  'BDMNG',
  'ENMNG',
  'NETPR',
  'NETWR',
  'DMBTR',
  'WRBTR',
  'WAERS',
  'BUDAT',
  'BLDAT',
  'BSART',
  'AUART',
  'BLART',
  'LIFNR',
  'KUNNR',
  'BUKRS',
  'EBELN',
  'VBELN',
  'MBLNR',
  'BELNR',
  'AUFNR',
  'RSNUM',
  'GJAHR',
  'MJAHR',
  'KOSTL',
  'PRCTR',
  'HKONT',
  'SAKNR',
  'SHKZG',
  'BWTAR',
  'BKLAS',
  'STPRS',
  'VERPR',
  'LABST',
  'MTART',
  'MATKL',
  'ERNAM',
  'ERDAT',
];

const PREFERRED_PREVIEW_RANK = new Map(PREFERRED_PREVIEW_FIELDS.map((f, idx) => [f, idx]));

/**
 * Classifies whether joining `targetTable` is primarily a 1:1 attribute lookup (LEFT JOIN)
 * or a 1:N transactional detail expansion (INNER JOIN).
 */
export function classifyRelationKind(sourceTable: string | undefined, targetTable: string): 'lookup' | 'detail' {
  const src = normId(sourceTable ?? '');
  const tgt = normId(targetTable);
  if (!tgt) return 'lookup';
  if (DETAIL_TABLE_EXACT.has(tgt)) return 'detail';
  if (LOOKUP_TABLE_EXACT.has(tgt)) {
    // Navigating from a master table (e.g. LFA1 -> EKKO, KNA1 -> VBAK) is 1:N detail
    if (
      (src === 'LFA1' || src === 'LFB1' || src === 'KNA1' || src === 'KNB1' || src === 'MARA' || src === 'MARC') &&
      (tgt === 'EKKO' || tgt === 'VBAK' || tgt === 'AUFK' || tgt === 'BKPF' || tgt === 'MKPF')
    ) {
      return 'detail';
    }
    return 'lookup';
  }
  if (/^T\d{3}[A-Z0-9_]*$/.test(tgt) || /^TV[A-Z0-9_]+$/.test(tgt) || /^TC[A-Z0-9_]+$/.test(tgt)) {
    return 'lookup';
  }
  if (tgt.endsWith('T') && tgt.length <= 6 && src && tgt.startsWith(src.slice(0, 3))) {
    return 'lookup';
  }
  return 'lookup';
}

/**
 * Infers the safest default SQL JOIN type for a newly added table.
 * Master/lookup/text tables default to LEFT JOIN so primary rows are never dropped;
 * transactional line-item tables default to INNER JOIN.
 */
export function inferDefaultJoinType(targetTable: string, sourceTable?: string): 'INNER' | 'LEFT' {
  return classifyRelationKind(sourceTable, targetTable) === 'detail' ? 'INNER' : 'LEFT';
}

/**
 * Picks up to `limit` high-signal columns from a table schema (excluding MANDT/CLIENT
 * and optionally redundant join keys) so newly joined tables immediately show meaningful data.
 */
export function pickSmartPreviewFields(
  schema: SapTableSchema | null | undefined,
  options: { excludeFields?: Iterable<string>; limit?: number } = {},
): string[] {
  if (!schema || schema.fields.length === 0) return [];
  const limit = Math.max(1, options.limit ?? 4);
  const excluded = new Set<string>(['MANDT', 'CLIENT', 'RCLNT']);
  if (options.excludeFields) {
    for (const f of options.excludeFields) {
      const clean = normId(f).replace(/^[A-Z0-9_]+~/, '');
      if (clean) excluded.add(clean);
    }
  }

  const eligible = schema.fields.filter((f) => !excluded.has(f.fieldName));
  if (eligible.length === 0) {
    return schema.fields
      .filter((f) => f.fieldName !== 'MANDT' && f.fieldName !== 'CLIENT' && f.fieldName !== 'RCLNT')
      .slice(0, limit)
      .map((f) => f.fieldName);
  }

  const scored = eligible.map((f, idx) => {
    const prefRank = PREFERRED_PREVIEW_RANK.get(f.fieldName);
    let score = 0;
    if (prefRank !== undefined) {
      score = 1000 - prefRank;
    } else if (!f.isKey && f.description) {
      score = 300 - idx * 0.5;
    } else if (!f.isKey) {
      score = 200 - idx * 0.5;
    } else {
      score = 100 - idx * 0.5;
    }
    return { fieldName: f.fieldName, score, pos: f.position };
  });

  scored.sort((a, b) => b.score - a.score || a.pos - b.pos);
  return scored.slice(0, limit).map((s) => s.fieldName);
}

const IGNORED_JOIN_FIELDS = new Set([
  'MANDT',
  'CLIENT',
  'RCLNT',
  'AEDAT',
  'ERDAT',
  'LAEDA',
  'ERNAM',
  'AENAM',
  'AEZET',
  'ERZET',
  'SPRAS',
  'LANGU',
  'LOEKZ',
  'STATU',
]);

const GENERIC_DATA_ELEMENTS = new Set([
  'XFELD',
  'FLAG',
  'CHAR1',
  'CHAR2',
  'CHAR4',
  'CHAR10',
  'DATUM',
  'UZEIT',
  'SYDATUM',
  'UNAME',
  'SYUNAME',
  'SPRAS',
  'LANGU',
  'MANDT',
  'AEDAT',
  'ERDAT',
  'ERNAM',
  'AENAM',
]);

export interface BuiltJoinSqlFieldMeta {
  outputName: string;
  alias: string;
  tableName: string;
  fieldName: string;
}

export interface BuiltJoinSqlResult {
  sql: string;
  aliasTables: Record<string, string>;
  selectedColumns: BuiltJoinSqlFieldMeta[];
}

function normId(raw: string): string {
  return String(raw ?? '').trim().toUpperCase();
}

function assertSafeIdent(raw: string, label: string): string {
  const upper = normId(raw);
  if (!upper || !SAFE_TABLE_NAME_RE.test(upper)) {
    throw new Error(`${label} "${raw}" 不合法`);
  }
  return upper;
}

/**
 * Suggests up to 2 high-confidence ON join field pairs between already-added tables
 * (`existingTables`) and a newly added right table (`rightSchema`).
 */
export function suggestJoinPairs(
  existingTables: Array<{ alias: string; schema: SapTableSchema | null }>,
  rightSchema: SapTableSchema | null,
): SapJoinPair[] {
  if (!rightSchema || rightSchema.fields.length === 0) return [];

  const candidates: Array<{ score: number; pair: SapJoinPair }> = [];
  const rightFields = rightSchema.fields.filter((f) => !IGNORED_JOIN_FIELDS.has(f.fieldName));

  for (const existing of existingTables) {
    if (!existing.schema) continue;
    const leftFields = existing.schema.fields.filter((f) => !IGNORED_JOIN_FIELDS.has(f.fieldName));
    const rightByName = new Map(rightFields.map((f) => [f.fieldName, f]));
    const rightByElem = new Map<string, typeof rightFields>();
    for (const rf of rightFields) {
      if (rf.dataElement && !GENERIC_DATA_ELEMENTS.has(rf.dataElement)) {
        const list = rightByElem.get(rf.dataElement) ?? [];
        list.push(rf);
        rightByElem.set(rf.dataElement, list);
      }
    }

    const usedPairs = new Set<string>();
    for (const lf of leftFields) {
      const sameName = rightByName.get(lf.fieldName);
      if (sameName) {
        const key = `${existing.alias}.${lf.fieldName}->${sameName.fieldName}`;
        usedPairs.add(key);
        const score =
          (lf.isKey && sameName.isKey ? 100 : lf.isKey || sameName.isKey ? 70 : 40) +
          (lf.dataElement && lf.dataElement === sameName.dataElement ? 20 : 0);
        candidates.push({
          score,
          pair: { leftAlias: existing.alias, leftField: lf.fieldName, rightField: sameName.fieldName },
        });
        continue;
      }

      if (lf.dataElement && !GENERIC_DATA_ELEMENTS.has(lf.dataElement)) {
        const elemMatches = rightByElem.get(lf.dataElement) ?? [];
        for (const rf of elemMatches) {
          if (!lf.isKey && !rf.isKey) continue;
          const key = `${existing.alias}.${lf.fieldName}->${rf.fieldName}`;
          if (usedPairs.has(key)) continue;
          usedPairs.add(key);
          const score = (lf.isKey && rf.isKey ? 65 : 45) - rf.position * 0.01;
          candidates.push({
            score,
            pair: { leftAlias: existing.alias, leftField: lf.fieldName, rightField: rf.fieldName },
          });
        }
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const picked: SapJoinPair[] = [];
  const usedRight = new Set<string>();
  for (const item of candidates) {
    if (usedRight.has(item.pair.rightField)) continue;
    picked.push(item.pair);
    usedRight.add(item.pair.rightField);
    if (picked.length >= 2) break;
  }
  return picked;
}

/**
 * Builds a validated SAP OpenSQL SELECT ... JOIN ... statement from structured join specs,
 * automatically aliasing colliding column names (e.g. `T2~AEDAT AS T2_AEDAT`).
 */
export function buildJoinSelectSql(params: {
  baseTable: string;
  baseAlias?: string;
  joins: SapJoinClauseInput[];
  selectFields?: string[];
  whereClause?: string;
  defaultColumnsByAlias?: Record<string, string[]>;
}): BuiltJoinSqlResult {
  const baseTable = assertSafeIdent(params.baseTable, '主表表名');
  const baseAlias = normId(params.baseAlias ?? 'T1');
  if (!SAFE_ALIAS_RE.test(baseAlias)) {
    throw new Error(`主表别名 "${baseAlias}" 不合法`);
  }

  const aliasTables: Record<string, string> = { [baseAlias]: baseTable };
  const joinSqlParts: string[] = [];

  for (const j of params.joins) {
    const alias = normId(j.alias);
    if (!SAFE_ALIAS_RE.test(alias) || aliasTables[alias]) {
      throw new Error(`关联表别名 "${j.alias}" 重复或不合法`);
    }
    const tbl = assertSafeIdent(j.tableName, '关联表表名');
    const joinKw = j.joinType === 'LEFT' ? 'LEFT JOIN' : 'INNER JOIN';

    const cleanPairs = (j.onPairs ?? []).filter(
      (p) => p.leftAlias?.trim() && p.leftField?.trim() && p.rightField?.trim(),
    );
    if (cleanPairs.length === 0) {
      throw new Error(`关联表 ${tbl} (${alias}) 至少需要配置一组 ON 关联字段`);
    }

    const onExpr = cleanPairs
      .map((p) => {
        const lAlias = normId(p.leftAlias);
        if (!aliasTables[lAlias]) {
          throw new Error(`关联条件引用了尚未引入的别名 "${lAlias}"`);
        }
        const lField = assertSafeIdent(p.leftField, '左表关联字段').replace(/^[A-Z0-9_]+~/, '');
        const rField = assertSafeIdent(p.rightField, '右表关联字段').replace(/^[A-Z0-9_]+~/, '');
        return `${lAlias}~${lField} = ${alias}~${rField}`;
      })
      .join(' AND ');

    aliasTables[alias] = tbl;
    joinSqlParts.push(`${joinKw} ${tbl} AS ${alias} ON ${onExpr}`);
  }

  const rawRequested = (params.selectFields ?? [])
    .map((f) => normId(f))
    .filter((f) => f && SAFE_TABLE_NAME_RE.test(f));

  const resolvedItems: BuiltJoinSqlFieldMeta[] = [];
  const usedOutputNames = new Set<string>();
  const seenSourceKeys = new Set<string>();

  const pushSelectItem = (alias: string, fieldName: string) => {
    const cleanField = fieldName.replace(/^[A-Z0-9_]+~/, '');
    if (!cleanField || cleanField === '*' || !aliasTables[alias]) return;
    const srcKey = `${alias}~${cleanField}`;
    if (seenSourceKeys.has(srcKey)) return;
    seenSourceKeys.add(srcKey);

    let outputName = cleanField;
    if (usedOutputNames.has(outputName)) {
      outputName = `${alias}_${cleanField}`;
    }
    let suffix = 2;
    while (usedOutputNames.has(outputName)) {
      outputName = `${alias}_${cleanField}_${suffix}`;
      suffix += 1;
    }
    usedOutputNames.add(outputName);
    resolvedItems.push({
      outputName,
      alias,
      tableName: aliasTables[alias],
      fieldName: cleanField,
    });
  };

  if (rawRequested.length > 0) {
    for (const item of rawRequested) {
      if (item.includes('~')) {
        const [a, f] = item.split('~', 2);
        pushSelectItem(a, f);
      } else {
        pushSelectItem(baseAlias, item);
      }
    }
  } else if (params.defaultColumnsByAlias) {
    for (const alias of Object.keys(aliasTables)) {
      for (const col of params.defaultColumnsByAlias[alias] ?? []) {
        pushSelectItem(alias, col);
      }
    }
  }

  const selectClause =
    resolvedItems.length > 0
      ? resolvedItems
          .map((it) =>
            it.outputName === it.fieldName
              ? `${it.alias}~${it.fieldName}`
              : `${it.alias}~${it.fieldName} AS ${it.outputName}`,
          )
          .join(', ')
      : `${baseAlias}~*`;

  const whereRaw = params.whereClause?.trim();
  const sql = `SELECT ${selectClause} FROM ${baseTable} AS ${baseAlias}${
    joinSqlParts.length > 0 ? ` ${joinSqlParts.join(' ')}` : ''
  }${whereRaw ? ` WHERE ${whereRaw}` : ''}`;

  return { sql, aliasTables, selectedColumns: resolvedItems };
}

export interface DrillValueCandidate {
  label: string;
  value: string;
  fieldHint?: string;
  extraTableHint?: string;
}

/**
 * Extracts clickable drilldown values from a table cell, including SAP compound key splits
 * such as BKPF-AWKEY (`<docno><year>`) and CO/PM/PS OBJNR (`OR<aufnr>`, `VB<vbeln><posnr>`).
 */
export function extractDrillCandidates(fieldName: string, rawValue: unknown): DrillValueCandidate[] {
  const f = normId(fieldName);
  const val = String(rawValue ?? '').trim();
  if (!val) return [];

  const list: DrillValueCandidate[] = [{ label: `${f} 原值`, value: val }];

  if (f === 'AWKEY' && val.length >= 14 && /^(19|20)\d{2}$/.test(val.slice(-4))) {
    const doc = val.slice(0, val.length - 4).trim();
    const year = val.slice(-4);
    if (doc) {
      list.push({ label: `拆解凭证号 (${doc})`, value: doc, fieldHint: 'MBLNR' });
      list.push({ label: `拆解会计/发票号 (${doc})`, value: doc, fieldHint: 'BELNR' });
      list.push({ label: `拆解年度 (${year})`, value: year, fieldHint: 'GJAHR' });
    }
  } else if (f === 'OBJNR' && val.length >= 6) {
    const prefix = val.slice(0, 2).toUpperCase();
    const rest = val.slice(2);
    if (prefix === 'OR' && rest) {
      list.push({ label: `拆解订单号 (${rest})`, value: rest, fieldHint: 'AUFNR', extraTableHint: 'AUFK' });
    } else if (prefix === 'VB' && rest.length >= 10) {
      const vbeln = rest.slice(0, 10);
      list.push({ label: `拆解销售订单 (${vbeln})`, value: vbeln, fieldHint: 'VBELN', extraTableHint: 'VBAK' });
    }
  } else if (f === 'VGBEL' || f === 'AUBEL' || f === 'VBELV') {
    list.push({ label: `作为单据号 VBELN (${val})`, value: val, fieldHint: 'VBELN' });
  } else if (f === 'SMBLN') {
    list.push({ label: `原物料凭证号 MBLNR (${val})`, value: val, fieldHint: 'MBLNR', extraTableHint: 'MSEG' });
  }

  return list;
}

export interface NextHopSuggestion {
  tableName: string;
  title: string;
  targetField: string;
  reason: string;
}

const TABLE_FLOW_RULES: Record<string, NextHopSuggestion[]> = {
  EBAN: [
    { tableName: 'EKPO', title: '采购订单行项目', targetField: 'BANFN', reason: '按请购单查已转采购订单' },
    { tableName: 'MARA', title: '物料基本数据', targetField: 'MATNR', reason: '查看请购物料主数据' },
  ],
  EKKO: [
    { tableName: 'EKPO', title: '采购订单行项目', targetField: 'EBELN', reason: '展开订单明细行' },
    { tableName: 'EKBE', title: '采购凭证历史', targetField: 'EBELN', reason: '查收货/发票历史记录' },
    { tableName: 'LFA1', title: '供应商主数据', targetField: 'LIFNR', reason: '核对供应商基本信息' },
    { tableName: 'EKKN', title: '采购科目分配', targetField: 'EBELN', reason: '查成本中心/WBS/资产分配' },
  ],
  EKPO: [
    { tableName: 'EKBE', title: '采购凭证历史', targetField: 'EBELN', reason: '追收货 (101) 与发票记录' },
    { tableName: 'MSEG', title: '物料凭证行项目', targetField: 'EBELN', reason: '查关联入库/退货物料凭证' },
    { tableName: 'RSEG', title: '发票凭证行项目', targetField: 'EBELN', reason: '查 MIRO 预制/过账发票' },
    { tableName: 'EKKN', title: '采购科目分配', targetField: 'EBELN', reason: '查总账科目/成本对象' },
    { tableName: 'EKKO', title: '采购订单抬头', targetField: 'EBELN', reason: '回查供应商/订单类型' },
    { tableName: 'MARA', title: '物料基本数据', targetField: 'MATNR', reason: '查看物料主数据' },
  ],
  EKBE: [
    { tableName: 'MSEG', title: '物料凭证行项目', targetField: 'MBLNR', reason: '下钻到库存移动明细' },
    { tableName: 'RSEG', title: '发票行项目', targetField: 'BELNR', reason: '下钻到发票校验明细' },
    { tableName: 'BKPF', title: '会计凭证抬头', targetField: 'AWKEY', reason: '溯源财务凭证（按凭证+年度）' },
    { tableName: 'EKPO', title: '采购订单行项目', targetField: 'EBELN', reason: '回看订单价格/工厂' },
  ],
  MKPF: [
    { tableName: 'MSEG', title: '物料凭证行项目', targetField: 'MBLNR', reason: '展开移动类型/物料/数量明细' },
    { tableName: 'BKPF', title: '会计凭证抬头', targetField: 'AWKEY', reason: '查对应财务凭证' },
  ],
  MSEG: [
    { tableName: 'MKPF', title: '物料凭证抬头', targetField: 'MBLNR', reason: '查看记账日期/用户名' },
    { tableName: 'EKBE', title: '采购凭证历史', targetField: 'EBELN', reason: '对比订单收货历史' },
    { tableName: 'EKPO', title: '采购订单行项目', targetField: 'EBELN', reason: '回查采购订单行' },
    { tableName: 'AUFK', title: '生产/内部订单', targetField: 'AUFNR', reason: '追生产投料/收货工单' },
    { tableName: 'BKPF', title: '会计凭证抬头', targetField: 'XBLNR', reason: '按参考凭证溯源财务' },
  ],
  RBKP: [
    { tableName: 'RSEG', title: '发票行项目', targetField: 'BELNR', reason: '展开发票关联订单行' },
    { tableName: 'BKPF', title: '会计凭证抬头', targetField: 'AWKEY', reason: '查生成的财务记账凭证' },
  ],
  RSEG: [
    { tableName: 'RBKP', title: '发票抬头', targetField: 'BELNR', reason: '查发票状态/过账日期' },
    { tableName: 'EKPO', title: '采购订单行', targetField: 'EBELN', reason: '核对订单单价与数量' },
    { tableName: 'BKPF', title: '会计凭证抬头', targetField: 'AWKEY', reason: '溯源财务会计凭证' },
  ],
  VBAK: [
    { tableName: 'VBAP', title: '销售订单行项目', targetField: 'VBELN', reason: '展开物料/数量/定价条件' },
    { tableName: 'VBFA', title: '销售单据流', targetField: 'VBELV', reason: '追踪交货单与开票单据流' },
    { tableName: 'KNA1', title: '客户主数据', targetField: 'KUNNR', reason: '核对售达方客户信息' },
  ],
  VBAP: [
    { tableName: 'VBFA', title: '销售单据流', targetField: 'VBELV', reason: '追踪后续交货/发票单据' },
    { tableName: 'LIPS', title: '交货单行项目', targetField: 'VGBEL', reason: '直查参考该订单的交货单' },
    { tableName: 'VBRP', title: '发票行项目', targetField: 'AUBEL', reason: '直查关联开票明细' },
    { tableName: 'MARC', title: '物料工厂视图', targetField: 'MATNR', reason: '查 MRP/装运属性' },
  ],
  VBFA: [
    { tableName: 'LIKP', title: '交货单抬头', targetField: 'VBELN', reason: '查实际发货过账状态' },
    { tableName: 'LIPS', title: '交货单行项目', targetField: 'VBELN', reason: '查交货批次与库位' },
    { tableName: 'VBRK', title: '开票抬头', targetField: 'VBELN', reason: '查开票日期与净值' },
    { tableName: 'VBAK', title: '销售订单抬头', targetField: 'VBELN', reason: '回溯上游销售订单' },
  ],
  LIKP: [
    { tableName: 'LIPS', title: '交货单行项目', targetField: 'VBELN', reason: '展开交货物料与批次' },
    { tableName: 'VBFA', title: '销售单据流', targetField: 'VBELV', reason: '查后续发票/拣配凭证' },
  ],
  LIPS: [
    { tableName: 'VBRP', title: '发票行项目', targetField: 'VGBEL', reason: '追交货开票行项目' },
    { tableName: 'VBAK', title: '上游销售订单', targetField: 'VBELN', reason: '按参考单据回看 SO' },
    { tableName: 'MSEG', title: '发货物料凭证', targetField: 'MATNR', reason: '查发货库存移动' },
  ],
  VBRK: [
    { tableName: 'VBRP', title: '开票行项目', targetField: 'VBELN', reason: '展开发票明细与金额' },
    { tableName: 'BKPF', title: '会计凭证抬头', targetField: 'AWKEY', reason: '溯源财务应收会计凭证' },
    { tableName: 'ACDOCA', title: '通用日记账分录', targetField: 'AWREF', reason: '在 ACDOCA 查应收/收入分录' },
  ],
  VBRP: [
    { tableName: 'VBRK', title: '开票抬头', targetField: 'VBELN', reason: '查发票抬头状态' },
    { tableName: 'LIPS', title: '参考交货单行', targetField: 'VBELN', reason: '按 VGBEL 回查交货单' },
    { tableName: 'VBAP', title: '参考销售订单行', targetField: 'VBELN', reason: '按 AUBEL 回查销售订单' },
  ],
  BKPF: [
    { tableName: 'BSEG', title: '会计凭证行项目', targetField: 'BELNR', reason: '展开借贷分录明细' },
    { tableName: 'ACDOCA', title: '通用日记账分录', targetField: 'BELNR', reason: '查 S/4HANA 利润中心/CO维度' },
    { tableName: 'MKPF', title: '源物料凭证', targetField: 'MBLNR', reason: '按 AWKEY 溯源物流收发货' },
    { tableName: 'RBKP', title: '源采购发票', targetField: 'BELNR', reason: '按 AWKEY 溯源 MIRO 发票' },
  ],
  BSEG: [
    { tableName: 'BKPF', title: '会计凭证抬头', targetField: 'BELNR', reason: '回查凭证类型与过账日期' },
    { tableName: 'ACDOCA', title: '通用日记账', targetField: 'BELNR', reason: '对比新总账合并行' },
    { tableName: 'LFA1', title: '供应商主数据', targetField: 'LIFNR', reason: '查往来供应商' },
    { tableName: 'KNA1', title: '客户主数据', targetField: 'KUNNR', reason: '查往来客户' },
  ],
  ACDOCA: [
    { tableName: 'BKPF', title: '会计凭证抬头', targetField: 'BELNR', reason: '回查凭证头与制单人' },
    { tableName: 'EKKO', title: '关联采购订单', targetField: 'EBELN', reason: '溯源采购订单头' },
    { tableName: 'VBAK', title: '关联销售订单', targetField: 'KDAUF', reason: '溯源销售订单头' },
  ],
  AUFK: [
    { tableName: 'AFKO', title: '工单抬头数据', targetField: 'AUFNR', reason: '查计划/实际日期与预留号 RSNUM' },
    { tableName: 'AFPO', title: '工单物料项目', targetField: 'AUFNR', reason: '查工单成品物料与收货数量' },
    { tableName: 'RESB', title: '工单组件预留', targetField: 'AUFNR', reason: '查 BOM 需求与已领料数' },
    { tableName: 'MSEG', title: '工单物料移动', targetField: 'AUFNR', reason: '查 261 发料 / 101 收货记录' },
  ],
  AFKO: [
    { tableName: 'RESB', title: '组件预留明细', targetField: 'RSNUM', reason: '按预留号查齐套/欠料情况' },
    { tableName: 'AFPO', title: '工单成品项目', targetField: 'AUFNR', reason: '查产成品信息' },
    { tableName: 'AFRU', title: '工单报工确认', targetField: 'RUECK', reason: '查工序工时确认记录' },
  ],
  MARA: [
    { tableName: 'MAKT', title: '物料短文本描述', targetField: 'MATNR', reason: '查各语言物料名称' },
    { tableName: 'MARC', title: '物料工厂视图', targetField: 'MATNR', reason: '查工厂下采购/MRP配置' },
    { tableName: 'MARD', title: '库存地点视图', targetField: 'MATNR', reason: '查实时非限制库存数量' },
    { tableName: 'MBEW', title: '物料评估/标准价', targetField: 'MATNR', reason: '查价格控制与评估类' },
  ],
  MARC: [
    { tableName: 'MARD', title: '库存地点视图', targetField: 'MATNR', reason: '下钻查各库位实时库存' },
    { tableName: 'MBEW', title: '物料评估视图', targetField: 'MATNR', reason: '查成本单价' },
    { tableName: 'EKPO', title: '采购订单行项目', targetField: 'MATNR', reason: '查该物料历史采购订单' },
    { tableName: 'T001W', title: '工厂主数据', targetField: 'WERKS', reason: '补充工厂名称与地区' },
  ],
  T001: [
    { tableName: 'T001W', title: '工厂主数据', targetField: 'LAND1', reason: '按国家查看工厂' },
    { tableName: 'T005T', title: '国家/地区名称', targetField: 'LAND1', reason: '补充国家中文名称' },
    { tableName: 'EKKO', title: '采购订单抬头', targetField: 'BUKRS', reason: '查看该公司代码采购订单' },
    { tableName: 'BKPF', title: '会计凭证抬头', targetField: 'BUKRS', reason: '查看该公司代码财务凭证' },
  ],
  T005: [
    { tableName: 'T005T', title: '国家/地区名称', targetField: 'LAND1', reason: '补充国家中文名称与国籍' },
    { tableName: 'T005U', title: '地区/省份描述', targetField: 'LAND1', reason: '查看该国家下属省州清单' },
    { tableName: 'T001', title: '公司代码', targetField: 'LAND1', reason: '查看归属该国家的公司代码' },
    { tableName: 'LFA1', title: '供应商主数据', targetField: 'LAND1', reason: '查看该国家/地区供应商' },
    { tableName: 'KNA1', title: '客户主数据', targetField: 'LAND1', reason: '查看该国家/地区客户' },
  ],
  LFA1: [
    { tableName: 'LFB1', title: '供应商公司视图', targetField: 'LIFNR', reason: '查统驭科目与付款条件' },
    { tableName: 'LFM1', title: '供应商采购组织', targetField: 'LIFNR', reason: '查采购货币与订单条款' },
    { tableName: 'EKKO', title: '采购订单抬头', targetField: 'LIFNR', reason: '查该供应商历史采购订单' },
    { tableName: 'T005T', title: '国家/地区名称', targetField: 'LAND1', reason: '补充国家中文名' },
  ],
  KNA1: [
    { tableName: 'KNB1', title: '客户公司视图', targetField: 'KUNNR', reason: '查客户统驭科目与收款条件' },
    { tableName: 'KNVV', title: '客户销售视图', targetField: 'KUNNR', reason: '查销售区域与装运条件' },
    { tableName: 'VBAK', title: '销售订单抬头', targetField: 'KUNNR', reason: '查该客户历史销售订单' },
    { tableName: 'T005T', title: '国家/地区名称', targetField: 'LAND1', reason: '补充国家中文名' },
  ],
};

const FIELD_FLOW_RULES: Record<string, NextHopSuggestion[]> = {
  EBELN: [
    { tableName: 'EKKO', title: '采购订单抬头', targetField: 'EBELN', reason: '按采购单号查抬头' },
    { tableName: 'EKPO', title: '采购订单行项目', targetField: 'EBELN', reason: '按采购单号查明细' },
    { tableName: 'EKBE', title: '采购历史', targetField: 'EBELN', reason: '按采购单号查收发历史' },
  ],
  MATNR: [
    { tableName: 'MAKT', title: '物料短文本描述', targetField: 'MATNR', reason: '补充物料中文名称' },
    { tableName: 'MARA', title: '物料基本数据', targetField: 'MATNR', reason: '查物料主数据' },
    { tableName: 'MARC', title: '物料工厂视图', targetField: 'MATNR', reason: '查工厂参数' },
    { tableName: 'MARD', title: '物料库存视图', targetField: 'MATNR', reason: '查库位库存' },
  ],
  LIFNR: [
    { tableName: 'LFA1', title: '供应商一般数据', targetField: 'LIFNR', reason: '补充供应商名称与地址' },
    { tableName: 'LFB1', title: '供应商公司视图', targetField: 'LIFNR', reason: '查统驭科目/付款条件' },
    { tableName: 'EKKO', title: '采购订单抬头', targetField: 'LIFNR', reason: '查该供应商订单' },
  ],
  KUNNR: [
    { tableName: 'KNA1', title: '客户一般数据', targetField: 'KUNNR', reason: '补充客户名称与地址' },
    { tableName: 'KNB1', title: '客户公司视图', targetField: 'KUNNR', reason: '查客户统驭科目' },
    { tableName: 'VBAK', title: '销售订单抬头', targetField: 'KUNNR', reason: '查该客户销售订单' },
  ],
  VBELN: [
    { tableName: 'VBAK', title: '销售订单抬头', targetField: 'VBELN', reason: '按单号查销售订单' },
    { tableName: 'LIKP', title: '交货单抬头', targetField: 'VBELN', reason: '按单号查交货单' },
    { tableName: 'VBRK', title: '开票抬头', targetField: 'VBELN', reason: '按单号查销售发票' },
    { tableName: 'VBFA', title: '单据流', targetField: 'VBELV', reason: '追上下游单据流' },
  ],
  MBLNR: [
    { tableName: 'MKPF', title: '物料凭证抬头', targetField: 'MBLNR', reason: '查凭证记账抬头' },
    { tableName: 'MSEG', title: '物料凭证行项目', targetField: 'MBLNR', reason: '查物料移动行明细' },
  ],
  BELNR: [
    { tableName: 'BKPF', title: '会计凭证抬头', targetField: 'BELNR', reason: '查财务凭证抬头' },
    { tableName: 'BSEG', title: '会计凭证行项目', targetField: 'BELNR', reason: '查借贷分录' },
    { tableName: 'RBKP', title: '采购发票抬头', targetField: 'BELNR', reason: '查后勤发票头' },
  ],
  AUFNR: [
    { tableName: 'AUFK', title: '订单主数据', targetField: 'AUFNR', reason: '查订单头信息' },
    { tableName: 'AFKO', title: '生产工单头', targetField: 'AUFNR', reason: '查计划日期与预留号' },
    { tableName: 'RESB', title: '组件预留', targetField: 'AUFNR', reason: '查工单 BOM 组件' },
  ],
  BANFN: [
    { tableName: 'EBAN', title: '采购申请', targetField: 'BANFN', reason: '查请购单明细' },
    { tableName: 'EKPO', title: '已转采购订单行', targetField: 'BANFN', reason: '查已转 PO 行' },
  ],
  BUKRS: [
    { tableName: 'T001', title: '公司代码主数据', targetField: 'BUKRS', reason: '补充公司名称与本位币' },
  ],
  WERKS: [
    { tableName: 'T001W', title: '工厂主数据', targetField: 'WERKS', reason: '补充工厂名称与国家' },
  ],
  LAND1: [
    { tableName: 'T005T', title: '国家/地区名称', targetField: 'LAND1', reason: '补充国家中文名称' },
    { tableName: 'T005', title: '国家/地区配置', targetField: 'LAND1', reason: '查国家邮编与语言规则' },
  ],
  KOSTL: [
    { tableName: 'CSKS', title: '成本中心主数据', targetField: 'KOSTL', reason: '查成本中心与负责人' },
    { tableName: 'CSKT', title: '成本中心描述', targetField: 'KOSTL', reason: '补充成本中心名称' },
  ],
  HKONT: [{ tableName: 'SKAT', title: '总账科目描述', targetField: 'SAKNR', reason: '补充总账科目中文名称' }],
  SAKNR: [{ tableName: 'SKAT', title: '总账科目描述', targetField: 'SAKNR', reason: '补充总账科目中文名称' }],
  RSNUM: [{ tableName: 'RESB', title: '预留明细', targetField: 'RSNUM', reason: '按预留号查需求行' }],
  BWART: [
    { tableName: 'T156T', title: '移动类型文本', targetField: 'BWART', reason: '查移动类型中文说明' },
    { tableName: 'T156', title: '移动类型配置', targetField: 'BWART', reason: '查移动类型借贷控制' },
  ],
  LGORT: [{ tableName: 'T001L', title: '库存地点主数据', targetField: 'LGORT', reason: '查库位名称' }],
  EKORG: [{ tableName: 'T024E', title: '采购组织配置', targetField: 'EKORG', reason: '查采购组织名称' }],
  EKGRP: [{ tableName: 'T024', title: '采购组配置', targetField: 'EKGRP', reason: '查采购组名称与电话' }],
};

/**
 * Recommends probable next-hop SAP tables for drilldown based on current table + clicked field.
 */
export function suggestNextHops(currentTable: string | undefined, fieldName: string): NextHopSuggestion[] {
  const cur = normId(currentTable ?? '');
  const f = normId(fieldName);
  const seen = new Set<string>();
  const out: NextHopSuggestion[] = [];

  const addAll = (items: NextHopSuggestion[]) => {
    for (const item of items) {
      if (item.tableName === cur || seen.has(item.tableName)) continue;
      seen.add(item.tableName);
      out.push(item);
    }
  };

  const tblRules = TABLE_FLOW_RULES[cur] ?? [];
  // Prefer rules matching the clicked field first
  addAll(tblRules.filter((r) => r.targetField === f || (f === 'AWKEY' && r.targetField === 'AWKEY')));
  addAll(FIELD_FLOW_RULES[f] ?? []);
  // Handle common alias fields (e.g. VGBEL -> LIKP/VBAK, LIFRE -> LFA1, KUNRG -> KNA1)
  if (f === 'VGBEL' || f === 'AUBEL') {
    addAll(FIELD_FLOW_RULES.VBELN ?? []);
  } else if (f === 'LIFRE') {
    addAll(FIELD_FLOW_RULES.LIFNR ?? []);
  } else if (f === 'KUNRG' || f === 'KUNAG') {
    addAll(FIELD_FLOW_RULES.KUNNR ?? []);
  }

  return out.slice(0, 6);
}

export interface SmartJoinCandidate {
  tableName: string;
  title: string;
  reason: string;
  sourceAlias: string;
  sourceTable: string;
  leftField: string;
  rightField: string;
  recommendedJoinType: 'INNER' | 'LEFT';
  kind: 'lookup' | 'detail';
}

/**
 * Recommends ready-to-connect tables for the current join pipeline based on both
 * curated SAP business flow rules and fields present in already-loaded schemas.
 */
export function suggestSmartJoinTargets(
  existingTables: Array<{ alias: string; tableName: string; schema: SapTableSchema | null }>,
): SmartJoinCandidate[] {
  const presentTables = new Set(existingTables.map((t) => normId(t.tableName)).filter(Boolean));
  const seenTargets = new Set<string>();
  const out: SmartJoinCandidate[] = [];

  const pushCandidate = (cand: SmartJoinCandidate) => {
    if (!cand.tableName || presentTables.has(cand.tableName) || seenTargets.has(cand.tableName)) return;
    seenTargets.add(cand.tableName);
    out.push(cand);
  };

  // 1. Curated table-to-table flow rules (highest priority)
  for (const entry of existingTables) {
    const srcTbl = normId(entry.tableName);
    if (!srcTbl) continue;
    const schemaFields = new Set((entry.schema?.fields ?? []).map((f) => f.fieldName));
    const rules = TABLE_FLOW_RULES[srcTbl] ?? [];
    for (const rule of rules) {
      let leftField = rule.targetField;
      if (schemaFields.size > 0 && !schemaFields.has(leftField)) {
        // Try common alternate source field names
        if (rule.targetField === 'VBELV' && schemaFields.has('VBELN')) leftField = 'VBELN';
        else if (rule.targetField === 'VGBEL' && schemaFields.has('VBELN')) leftField = 'VBELN';
        else if (rule.targetField === 'AUBEL' && schemaFields.has('VBELN')) leftField = 'VBELN';
        else if (rule.targetField === 'KDAUF' && schemaFields.has('VBELN')) leftField = 'VBELN';
        else if (rule.targetField === 'SAKNR' && schemaFields.has('HKONT')) leftField = 'HKONT';
        else if (rule.targetField === 'AWKEY' && schemaFields.has('MBLNR')) leftField = 'MBLNR';
        else if (rule.targetField === 'AWKEY' && schemaFields.has('BELNR')) leftField = 'BELNR';
        else if (rule.targetField === 'AWREF' && schemaFields.has('VBELN')) leftField = 'VBELN';
      }
      const kind = classifyRelationKind(srcTbl, rule.tableName);
      pushCandidate({
        tableName: rule.tableName,
        title: rule.title,
        reason: rule.reason,
        sourceAlias: entry.alias,
        sourceTable: srcTbl,
        leftField,
        rightField: rule.targetField,
        recommendedJoinType: kind === 'detail' ? 'INNER' : 'LEFT',
        kind,
      });
    }
  }

  // 2. Field-level lookup inference for ANY table (including custom Z* tables!)
  for (const entry of existingTables) {
    const srcTbl = normId(entry.tableName);
    if (!srcTbl || !entry.schema) continue;
    for (const f of entry.schema.fields) {
      const fRules = FIELD_FLOW_RULES[f.fieldName];
      if (!fRules) continue;
      for (const rule of fRules) {
        const kind = classifyRelationKind(srcTbl, rule.tableName);
        pushCandidate({
          tableName: rule.tableName,
          title: rule.title,
          reason: rule.reason,
          sourceAlias: entry.alias,
          sourceTable: srcTbl,
          leftField: f.fieldName,
          rightField: rule.targetField,
          recommendedJoinType: kind === 'detail' ? 'INNER' : 'LEFT',
          kind,
        });
      }
    }
  }

  return out.slice(0, 12);
}

export interface PeekTabSpec {
  id: string;
  tableName: string;
  title: string;
  reason: string;
  sourceAlias: string;
  sourceTable: string;
  sourceField: string;
  targetField: string;
  matchValue: string;
  kind: 'lookup' | 'detail';
}

/**
 * Generates Master-Detail Peek tabs for a single result row so users can inspect
 * 1:N child tables (e.g. EKKO -> EKPO / EKBE) or 1:1 master records without flattening.
 */
export function suggestPeekTabsForRow(
  primaryTable: string | undefined,
  row: Record<string, unknown>,
  columns: SapTableColumnMeta[],
): PeekTabSpec[] {
  const baseTbl = normId(primaryTable ?? '');
  const out: PeekTabSpec[] = [];
  const seen = new Set<string>();

  const colEntries = columns.map((c) => {
    const rawVal = row[c.name];
    const value = rawVal === null || rawVal === undefined ? '' : String(rawVal).trim();
    return {
      colName: c.name,
      sourceTable: normId(c.sourceTable || baseTbl),
      sourceAlias: c.sourceAlias || 'T1',
      sourceField: normId(c.sourceField || c.name),
      value,
    };
  });

  const nonEmptyCols = colEntries.filter((c) => c.value.length > 0 && c.sourceField !== 'MANDT' && c.sourceField !== 'CLIENT');

  const tryAdd = (
    targetTable: string,
    title: string,
    reason: string,
    sourceAlias: string,
    sourceTable: string,
    sourceField: string,
    targetField: string,
    matchValue: string,
  ) => {
    const tgt = normId(targetTable);
    if (!tgt || !matchValue || tgt === sourceTable || seen.has(tgt)) return;
    seen.add(tgt);
    out.push({
      id: `${tgt}:${targetField}:${matchValue}`,
      tableName: tgt,
      title,
      reason,
      sourceAlias,
      sourceTable,
      sourceField,
      targetField: normId(targetField),
      matchValue,
      kind: classifyRelationKind(sourceTable, tgt),
    });
  };

  // 1. Curated rules for the primary table first (matches actual non-empty row fields)
  const bySourceField = new Map<string, (typeof nonEmptyCols)[number]>();
  for (const col of nonEmptyCols) {
    if (!bySourceField.has(col.sourceField)) {
      bySourceField.set(col.sourceField, col);
    }
  }

  for (const rule of TABLE_FLOW_RULES[baseTbl] ?? []) {
    let matchedCol = bySourceField.get(rule.targetField);
    let matchVal = matchedCol?.value ?? '';
    let effTargetField = rule.targetField;

    if (!matchedCol && rule.targetField === 'VBELV') matchedCol = bySourceField.get('VBELN');
    if (!matchedCol && (rule.targetField === 'VGBEL' || rule.targetField === 'AUBEL')) {
      matchedCol = bySourceField.get('VBELN');
    }
    if (!matchedCol && rule.targetField === 'KDAUF') matchedCol = bySourceField.get('VBELN');
    if (!matchedCol && rule.targetField === 'AWREF') matchedCol = bySourceField.get('VBELN');
    if (matchedCol) matchVal = matchedCol.value;

    // Handle BKPF AWKEY compound key decomposition
    if (!matchedCol && (rule.tableName === 'MKPF' || rule.tableName === 'RBKP') && bySourceField.has('AWKEY')) {
      const awCol = bySourceField.get('AWKEY')!;
      const cands = extractDrillCandidates('AWKEY', awCol.value);
      const docCand = cands.find((c) => c.fieldHint === rule.targetField);
      if (docCand) {
        matchedCol = awCol;
        matchVal = docCand.value;
      }
    }

    if (matchedCol && matchVal) {
      tryAdd(
        rule.tableName,
        rule.title,
        rule.reason,
        matchedCol.sourceAlias,
        matchedCol.sourceTable || baseTbl,
        matchedCol.sourceField,
        effTargetField,
        matchVal,
      );
    }
  }

  // 2. Field-level fallback rules (works for joined tables & custom Z* tables)
  for (const col of nonEmptyCols) {
    const cands = extractDrillCandidates(col.sourceField, col.value);
    for (const cand of cands) {
      const fKey = cand.fieldHint ?? col.sourceField;
      if (cand.extraTableHint) {
        tryAdd(
          cand.extraTableHint,
          `${cand.extraTableHint} 关联单据`,
          cand.label,
          col.sourceAlias,
          col.sourceTable || baseTbl,
          col.sourceField,
          fKey,
          cand.value,
        );
      }
      for (const rule of FIELD_FLOW_RULES[fKey] ?? []) {
        tryAdd(
          rule.tableName,
          rule.title,
          rule.reason,
          col.sourceAlias,
          col.sourceTable || baseTbl,
          col.sourceField,
          rule.targetField,
          cand.value,
        );
      }
    }
  }

  // Sort detail (1:N) tabs first for Peek drawer since Peek excels at 1:N inspection
  out.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'detail' ? -1 : 1;
    return 0;
  });

  return out.slice(0, 6);
}

export interface CrossTableJoinTemplate {
  id: string;
  module: 'MM' | 'SD' | 'PP' | 'FI' | 'Z';
  label: string;
  baseTable: string;
  joins: SapJoinClauseInput[];
  selectFields: string[];
  description: string;
  isCustom?: boolean;
}

export const CROSS_TABLE_TEMPLATES: CrossTableJoinTemplate[] = [
  {
    id: 'tpl-po-chain',
    module: 'MM',
    label: '采购订单全链路',
    baseTable: 'EKKO',
    joins: [
      {
        alias: 'T2',
        tableName: 'EKPO',
        joinType: 'INNER',
        onPairs: [{ leftAlias: 'T1', leftField: 'EBELN', rightField: 'EBELN' }],
      },
      {
        alias: 'T3',
        tableName: 'LFA1',
        joinType: 'LEFT',
        onPairs: [{ leftAlias: 'T1', leftField: 'LIFNR', rightField: 'LIFNR' }],
      },
    ],
    selectFields: [
      'T1~EBELN',
      'T1~BSART',
      'T1~LIFNR',
      'T3~NAME1',
      'T2~EBELP',
      'T2~MATNR',
      'T2~TXZ01',
      'T2~WERKS',
      'T2~MENGE',
      'T2~NETPR',
    ],
    description: '订单抬头 + 行项目 + 供应商名称三表联查',
  },
  {
    id: 'tpl-matdoc-chain',
    module: 'MM',
    label: '物料收发联查',
    baseTable: 'MKPF',
    joins: [
      {
        alias: 'T2',
        tableName: 'MSEG',
        joinType: 'INNER',
        onPairs: [
          { leftAlias: 'T1', leftField: 'MBLNR', rightField: 'MBLNR' },
          { leftAlias: 'T1', leftField: 'MJAHR', rightField: 'MJAHR' },
        ],
      },
      {
        alias: 'T3',
        tableName: 'EKKO',
        joinType: 'LEFT',
        onPairs: [{ leftAlias: 'T2', leftField: 'EBELN', rightField: 'EBELN' }],
      },
    ],
    selectFields: [
      'T1~MBLNR',
      'T1~MJAHR',
      'T1~BUDAT',
      'T2~ZEILE',
      'T2~BWART',
      'T2~MATNR',
      'T2~WERKS',
      'T2~MENGE',
      'T2~EBELN',
      'T3~LIFNR',
    ],
    description: '凭证抬头 + 移动行 + 关联采购订单联查',
  },
  {
    id: 'tpl-so-flow',
    module: 'SD',
    label: '销售订单跟踪',
    baseTable: 'VBAK',
    joins: [
      {
        alias: 'T2',
        tableName: 'VBAP',
        joinType: 'INNER',
        onPairs: [{ leftAlias: 'T1', leftField: 'VBELN', rightField: 'VBELN' }],
      },
      {
        alias: 'T3',
        tableName: 'KNA1',
        joinType: 'LEFT',
        onPairs: [{ leftAlias: 'T1', leftField: 'KUNNR', rightField: 'KUNNR' }],
      },
    ],
    selectFields: [
      'T1~VBELN',
      'T1~AUART',
      'T1~KUNNR',
      'T3~NAME1',
      'T2~POSNR',
      'T2~MATNR',
      'T2~ARKTX',
      'T2~WERKS',
      'T2~KWMENG',
    ],
    description: '销售单头 + 行项目 + 客户名称联查',
  },
  {
    id: 'tpl-pp-resb',
    module: 'PP',
    label: '工单用料明细',
    baseTable: 'AUFK',
    joins: [
      {
        alias: 'T2',
        tableName: 'AFKO',
        joinType: 'INNER',
        onPairs: [{ leftAlias: 'T1', leftField: 'AUFNR', rightField: 'AUFNR' }],
      },
      {
        alias: 'T3',
        tableName: 'RESB',
        joinType: 'INNER',
        onPairs: [{ leftAlias: 'T2', leftField: 'RSNUM', rightField: 'RSNUM' }],
      },
    ],
    selectFields: [
      'T1~AUFNR',
      'T1~AUART',
      'T1~WERKS',
      'T2~RSNUM',
      'T2~GSTRP',
      'T3~RSPOS',
      'T3~MATNR',
      'T3~BDMNG',
      'T3~ENMNG',
    ],
    description: '工单主数据 + 排程抬头 + 组件预留联查',
  },
  {
    id: 'tpl-fi-doc',
    module: 'FI',
    label: '会计凭证分录',
    baseTable: 'BKPF',
    joins: [
      {
        alias: 'T2',
        tableName: 'BSEG',
        joinType: 'INNER',
        onPairs: [
          { leftAlias: 'T1', leftField: 'BUKRS', rightField: 'BUKRS' },
          { leftAlias: 'T1', leftField: 'BELNR', rightField: 'BELNR' },
          { leftAlias: 'T1', leftField: 'GJAHR', rightField: 'GJAHR' },
        ],
      },
    ],
    selectFields: [
      'T1~BUKRS',
      'T1~BELNR',
      'T1~GJAHR',
      'T1~BLART',
      'T1~BUDAT',
      'T2~BUZEI',
      'T2~SHKZG',
      'T2~HKONT',
      'T2~DMBTR',
      'T2~LIFNR',
      'T2~KUNNR',
    ],
    description: '会计凭证抬头 + 借贷分录行项目联查',
  },
];
