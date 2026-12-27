import { padSapAlphaValue } from './sap-business-guards.ts';
import type {
  SapBapiDbProof,
  SapBapiExtensionEntry,
  SapBapiExtensionSegment,
  SapBapiFieldDiff,
  SapBapiHydrateSpec,
  SapBapiInspectResult,
  SapBapiPreflightIssue,
  SapBapiSm13Item,
  SapBapiStructField,
  SapBapiTeStructCandidate,
  SapBapiVerifyVerdict,
  SapBapiXPair,
  SapDocPanoramaType,
  SapFunctionParamMeta,
} from './types.ts';

interface VerifyTargetRule {
  pattern: RegExp;
  tableName: string;
  keyField: string;
  docType?: SapDocPanoramaType;
  hint: string;
}

const BAPI_VERIFY_RULES: VerifyTargetRule[] = [
  { pattern: /^BAPI_PO_/i, tableName: 'EKKO', keyField: 'EBELN', docType: 'PO', hint: '采购订单抬头 (EKKO)' },
  { pattern: /^BAPI_GOODSMVT_/i, tableName: 'MKPF', keyField: 'MBLNR', docType: 'MATDOC', hint: '物料凭证抬头 (MKPF)' },
  { pattern: /^BAPI_MATERIAL_SAVE/i, tableName: 'MARA', keyField: 'MATNR', hint: '物料通用主数据 (MARA)' },
  { pattern: /^BAPI_PR_/i, tableName: 'EBAN', keyField: 'BANFN', hint: '采购申请 (EBAN)' },
  { pattern: /^BAPI_SALESORDER_/i, tableName: 'VBAK', keyField: 'VBELN', docType: 'SO', hint: '销售订单抬头 (VBAK)' },
  { pattern: /^BAPI_CUSTOMERORDER_/i, tableName: 'VBAK', keyField: 'VBELN', docType: 'SO', hint: '销售订单抬头 (VBAK)' },
  { pattern: /^BAPI_ACC_DOCUMENT_/i, tableName: 'BKPF', keyField: 'BELNR', docType: 'FI', hint: '会计凭证抬头 (BKPF)' },
  { pattern: /^BAPI_INCOMINGINVOICE_/i, tableName: 'RBKP', keyField: 'BELNR', hint: '发票凭证抬头 (RBKP)' },
  { pattern: /^BAPI_OUTB_DELIVERY_/i, tableName: 'LIKP', keyField: 'VBELN', hint: '交货单抬头 (LIKP)' },
  { pattern: /^BAPI_PRODORD_/i, tableName: 'AFKO', keyField: 'AUFNR', hint: '生产订单抬头 (AFKO)' },
  { pattern: /^BAPI_BUPA_/i, tableName: 'BUT000', keyField: 'PARTNER', hint: '业务伙伴主数据 (BUT000)' },
  { pattern: /^BAPI_COSTCENTER_/i, tableName: 'CSKS', keyField: 'KOSTL', hint: '成本中心主数据 (CSKS)' },
];

const ALPHA_FIELD_HINTS: Record<string, { fieldName: string; length: number }> = {
  VENDOR: { fieldName: 'LIFNR', length: 10 },
  LIFNR: { fieldName: 'LIFNR', length: 10 },
  CUSTOMER: { fieldName: 'KUNNR', length: 10 },
  KUNNR: { fieldName: 'KUNNR', length: 10 },
  MATERIAL: { fieldName: 'MATNR', length: 18 },
  MATNR: { fieldName: 'MATNR', length: 18 },
  PURCHASEORDER: { fieldName: 'EBELN', length: 10 },
  PO_NUMBER: { fieldName: 'EBELN', length: 10 },
  EBELN: { fieldName: 'EBELN', length: 10 },
  COSTCENTER: { fieldName: 'KOSTL', length: 10 },
  KOSTL: { fieldName: 'KOSTL', length: 10 },
  SALESDOCUMENT: { fieldName: 'VBELN', length: 10 },
  VBELN: { fieldName: 'VBELN', length: 10 },
};

const ROW_KEY_CANDIDATES = ['PO_ITEM', 'PREQ_ITEM', 'ITM_NUMBER', 'ITEMNO_ACC', 'PLANT', 'STGE_LOC', 'DELIV_ITEM'];

interface TeStructRule {
  pattern: RegExp;
  candidates: SapBapiTeStructCandidate[];
}

const BAPI_TE_STRUCT_RULES: TeStructRule[] = [
  {
    pattern: /^BAPI_PO_/i,
    candidates: [
      { structure: 'BAPI_TE_MEPOHEADER', xStructure: 'BAPI_TE_MEPOHEADERX', label: 'PO 抬头增强 (CI_EKKODB)', keyFields: ['PO_NUMBER'] },
      { structure: 'BAPI_TE_MEPOITEM', xStructure: 'BAPI_TE_MEPOITEMX', label: 'PO 行项目增强 (CI_EKPODB)', keyFields: ['PO_ITEM'] },
      { structure: 'BAPI_TE_MEPOACCOUNTING', xStructure: 'BAPI_TE_MEPOACCOUNTINGX', label: 'PO 科目分配增强', keyFields: ['PO_ITEM', 'SERIAL_NO'] },
    ],
  },
  {
    pattern: /^BAPI_PR_/i,
    candidates: [
      { structure: 'BAPI_TE_MEREQITEM', xStructure: 'BAPI_TE_MEREQITEMX', label: 'PR 行项目增强 (CI_EBANDB)', keyFields: ['PREQ_ITEM'] },
      { structure: 'BAPI_TE_MEREQACCOUNT', xStructure: 'BAPI_TE_MEREQACCOUNTX', label: 'PR 科目分配增强', keyFields: ['PREQ_ITEM', 'SERIAL_NO'] },
    ],
  },
  {
    pattern: /^BAPI_MATERIAL_SAVE/i,
    candidates: [
      { structure: 'BAPI_TE_MARA', xStructure: 'BAPI_TE_MARAX', label: '物料基本视图增强 (MARA)', keyFields: ['MATERIAL'] },
      { structure: 'BAPI_TE_MARC', xStructure: 'BAPI_TE_MARCX', label: '物料工厂视图增强 (MARC)', keyFields: ['MATERIAL', 'PLANT'] },
      { structure: 'BAPI_TE_MARD', xStructure: 'BAPI_TE_MARDX', label: '物料库存地点增强 (MARD)', keyFields: ['MATERIAL', 'PLANT', 'STGE_LOC'] },
      { structure: 'BAPI_TE_MVKE', xStructure: 'BAPI_TE_MVKEX', label: '物料销售视图增强 (MVKE)', keyFields: ['MATERIAL', 'SALES_ORG', 'DISTR_CHAN'] },
    ],
  },
  {
    pattern: /^BAPI_(?:SALESORDER|CUSTOMERORDER)_/i,
    candidates: [
      { structure: 'BAPI_TE_VBAK', xStructure: 'BAPI_TE_VBAKX', label: '销售订单抬头增强 (VBAK)', keyFields: ['VBELN'] },
      { structure: 'BAPI_TE_VBAP', xStructure: 'BAPI_TE_VBAPX', label: '销售订单行项目增强 (VBAP)', keyFields: ['VBELN', 'POSNR'] },
    ],
  },
  {
    pattern: /^BAPI_GOODSMVT_/i,
    candidates: [
      { structure: 'BAPI_TE_XMKPF', label: '物料凭证抬头增强 (MKPF)', keyFields: [] },
      { structure: 'BAPI_TE_XMSEG', label: '物料凭证行增强 (MSEG)', keyFields: ['MATDOC_ITM'] },
    ],
  },
  {
    pattern: /^BAPI_INCOMINGINVOICE_/i,
    candidates: [
      { structure: 'BAPI_TE_INCOMINGINVOICE', label: '采购发票抬头增强 (RBKP)', keyFields: [] },
    ],
  },
  {
    pattern: /^BAPI_ACC_DOCUMENT_/i,
    candidates: [
      { structure: 'ZEXT_ACC_DOC', label: '会计凭证自定义增强结构', keyFields: ['POSNR'] },
    ],
  },
];

const BAPI_HYDRATE_RULES: Array<{ pattern: RegExp; spec: SapBapiHydrateSpec }> = [
  {
    pattern: /^BAPI_PO_/i,
    spec: { kind: 'PO', label: '参照采购订单', placeholder: '采购订单号', tableName: 'EKKO', keyField: 'EBELN' },
  },
  {
    pattern: /^BAPI_GOODSMVT_/i,
    spec: { kind: 'MATDOC', label: '参照单据', placeholder: '采购订单号 / 物料凭证号', tableName: 'EKKO', keyField: 'EBELN' },
  },
  {
    pattern: /^BAPI_PR_/i,
    spec: { kind: 'PR', label: '参照采购申请', placeholder: '采购申请号', tableName: 'EBAN', keyField: 'BANFN' },
  },
  {
    pattern: /^BAPI_MATERIAL_SAVE/i,
    spec: { kind: 'MAT', label: '参照物料', placeholder: '物料号', tableName: 'MARA', keyField: 'MATNR' },
  },
  {
    pattern: /^BAPI_(?:SALESORDER|CUSTOMERORDER)_/i,
    spec: { kind: 'SO', label: '参照销售订单', placeholder: '销售订单号', tableName: 'VBAK', keyField: 'VBELN' },
  },
  {
    pattern: /^BAPI_ACC_DOCUMENT_/i,
    spec: { kind: 'FI', label: '参照会计凭证', placeholder: '会计凭证号', tableName: 'BKPF', keyField: 'BELNR' },
  },
  {
    pattern: /^BAPI_INCOMINGINVOICE_/i,
    spec: { kind: 'IV', label: '参照单据', placeholder: '发票号 / 采购订单号', tableName: 'RBKP', keyField: 'BELNR' },
  },
];

export function suggestTeStructuresForBapi(functionName: string): SapBapiTeStructCandidate[] {
  const fn = functionName.trim().toUpperCase();
  for (const r of BAPI_TE_STRUCT_RULES) {
    if (r.pattern.test(fn)) return r.candidates;
  }
  return [];
}

export function suggestHydrateSpecForBapi(functionName: string): SapBapiHydrateSpec | undefined {
  const fn = functionName.trim().toUpperCase();
  for (const r of BAPI_HYDRATE_RULES) {
    if (r.pattern.test(fn)) return r.spec;
  }
  return undefined;
}

export function isCustomExtensionField(fieldName: string): boolean {
  const f = fieldName.trim().toUpperCase();
  return /^(ZZ|YY|Z_|Y_|\/[A-Z0-9]+\/)/.test(f);
}

export function suggestVerifyTargetForBapi(
  functionName: string,
): SapBapiInspectResult['suggestedVerify'] | undefined {
  const fn = functionName.trim().toUpperCase();
  for (const r of BAPI_VERIFY_RULES) {
    if (r.pattern.test(fn)) {
      return {
        tableName: r.tableName,
        keyField: r.keyField,
        ...(r.docType ? { docType: r.docType } : {}),
        hint: r.hint,
      };
    }
  }
  return undefined;
}

export function detectBapiXPairs(params: SapFunctionParamMeta[]): SapBapiXPair[] {
  const byName = new Map<string, SapFunctionParamMeta>();
  for (const p of params) {
    byName.set(p.name.trim().toUpperCase(), p);
  }
  const pairs: SapBapiXPair[] = [];
  const seen = new Set<string>();

  for (const p of params) {
    const name = p.name.trim().toUpperCase();
    if (p.paramType !== 'I' && p.paramType !== 'T') continue;
    if (name.endsWith('X')) continue;
    const xCandidate = `${name}X`;
    const match = byName.get(xCandidate);
    if (match && (match.paramType === 'I' || match.paramType === 'T') && !seen.has(name)) {
      seen.add(name);
      pairs.push({
        dataParam: name,
        xParam: xCandidate,
        paramType: p.paramType === 'T' ? 'T' : 'I',
      });
    }
  }
  return pairs;
}

export function analyzeBapiSignatureMeta(
  functionName: string,
  params: SapFunctionParamMeta[],
): Pick<
  SapBapiInspectResult,
  | 'isBapi'
  | 'supportsTestRun'
  | 'requiresCommit'
  | 'supportsExtensionIn'
  | 'returnParam'
  | 'returnParamType'
  | 'exportDocParams'
  | 'xPairs'
  | 'teStructCandidates'
  | 'hydrateSupported'
  | 'suggestedVerify'
> {
  const fn = functionName.trim().toUpperCase();
  const isBapi = fn.startsWith('BAPI_');
  const supportsTestRun = params.some((p) => p.name.toUpperCase() === 'TESTRUN' || p.name.toUpperCase() === 'TEST_RUN');
  const isReadOnlyBapi = /(?:GETDETAIL|GETLIST|GETSTATUS|GETITEMS|GET_DETAIL|CHECK|EXISTENCE|SIMULATE|READ)/i.test(fn);
  const requiresCommit = isBapi && !isReadOnlyBapi && !/^BAPI_TRANSACTION_/i.test(fn);
  const supportsExtensionIn = params.some(
    (p) => p.name.toUpperCase() === 'EXTENSIONIN' || p.name.toUpperCase() === 'EXTENSION2' || (p.structure || '').toUpperCase() === 'BAPIPAREX',
  );

  const retParam =
    params.find((p) => p.name.toUpperCase() === 'RETURN') ||
    params.find((p) => /RETURN/i.test(p.name) && (p.paramType === 'T' || p.paramType === 'E')) ||
    params.find((p) => /BAPIRET/i.test(p.structure || ''));

  const exportDocParams = params
    .filter(
      (p) =>
        p.paramType === 'E' &&
        /(?:ORDER|DOCUMENT|NUMBER|KEY|BELNR|EBELN|MBLNR|VBELN|MATNR|BANFN|PARTNER)/i.test(p.name),
    )
    .map((p) => p.name.toUpperCase());

  const teStructCandidates = supportsExtensionIn ? suggestTeStructuresForBapi(fn) : [];
  const hydrateSupported = suggestHydrateSpecForBapi(fn);

  return {
    isBapi,
    supportsTestRun,
    requiresCommit,
    supportsExtensionIn,
    ...(retParam ? { returnParam: retParam.name.toUpperCase(), returnParamType: retParam.paramType === 'E' ? 'E' : 'T' } : {}),
    exportDocParams,
    xPairs: detectBapiXPairs(params),
    ...(teStructCandidates.length > 0 ? { teStructCandidates } : {}),
    ...(hydrateSupported ? { hydrateSupported } : {}),
    suggestedVerify: suggestVerifyTargetForBapi(fn),
  };
}

/**
 * Auto-populates missing *X update flags on structures and table rows so SAP BAPIs
 * actually apply every populated data field instead of silently ignoring them.
 */
export function autoSyncXFlags(
  params: Record<string, unknown>,
  tables: Record<string, Array<Record<string, unknown>>>,
  xPairs: SapBapiXPair[],
): {
  params: Record<string, unknown>;
  tables: Record<string, Array<Record<string, unknown>>>;
  fixedCount: number;
} {
  const nextParams: Record<string, unknown> = { ...params };
  const nextTables: Record<string, Array<Record<string, unknown>>> = { ...tables };
  let fixedCount = 0;

  for (const pair of xPairs) {
    if (pair.paramType === 'I') {
      const dataVal = nextParams[pair.dataParam];
      if (!dataVal || typeof dataVal !== 'object' || Array.isArray(dataVal)) continue;
      const dataObj = dataVal as Record<string, unknown>;
      const curX =
        nextParams[pair.xParam] && typeof nextParams[pair.xParam] === 'object' && !Array.isArray(nextParams[pair.xParam])
          ? { ...(nextParams[pair.xParam] as Record<string, unknown>) }
          : {};
      for (const [k, v] of Object.entries(dataObj)) {
        if (v === undefined || v === null || String(v).trim() === '') continue;
        const fk = k.toUpperCase();
        if (curX[fk] !== 'X' && curX[k] !== 'X') {
          curX[fk] = 'X';
          fixedCount += 1;
        }
      }
      if (Object.keys(curX).length > 0) {
        nextParams[pair.xParam] = curX;
      }
    } else {
      const rows = nextTables[pair.dataParam];
      if (!Array.isArray(rows) || rows.length === 0) continue;
      const curXRows = Array.isArray(nextTables[pair.xParam]) ? nextTables[pair.xParam] : [];
      const syncedRows = rows.map((row, idx) => {
        const curX = curXRows[idx] ? { ...curXRows[idx] } : {};
        for (const [k, v] of Object.entries(row)) {
          if (v === undefined || v === null || String(v).trim() === '') continue;
          const fk = k.toUpperCase();
          if (ROW_KEY_CANDIDATES.includes(fk)) {
            if (curX[fk] !== v) {
              curX[fk] = v;
              fixedCount += 1;
            }
            const keyFlag = `${fk}X`;
            if (curX[keyFlag] !== 'X' && (fk === 'PO_ITEM' || fk === 'PREQ_ITEM')) {
              curX[keyFlag] = 'X';
              fixedCount += 1;
            }
          } else if (curX[fk] !== 'X' && curX[k] !== 'X') {
            curX[fk] = 'X';
            fixedCount += 1;
          }
        }
        return curX;
      });
      nextTables[pair.xParam] = syncedRows;
    }
  }

  return { params: nextParams, tables: nextTables, fixedCount };
}

/**
 * Pads known SAP ALPHA/MATN1 numeric fields in params & tables cleanly.
 */
export function autoPadBapiAlphaValues(
  params: Record<string, unknown>,
  tables: Record<string, Array<Record<string, unknown>>>,
): {
  params: Record<string, unknown>;
  tables: Record<string, Array<Record<string, unknown>>>;
  fixedCount: number;
} {
  let fixedCount = 0;
  const padField = (key: string, val: unknown): unknown => {
    if (typeof val !== 'string' && typeof val !== 'number') return val;
    const raw = String(val).trim();
    if (!raw || !/^\d+$/.test(raw)) return val;
    const hint = ALPHA_FIELD_HINTS[key.toUpperCase()];
    if (!hint) return val;
    const padded = padSapAlphaValue(raw, { fieldName: hint.fieldName, length: hint.length });
    if (padded !== raw) {
      fixedCount += 1;
      return padded;
    }
    return val;
  };

  const nextParams: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const nextObj: Record<string, unknown> = {};
      for (const [fk, fv] of Object.entries(v as Record<string, unknown>)) {
        nextObj[fk] = padField(fk, fv);
      }
      nextParams[k] = nextObj;
    } else {
      nextParams[k] = padField(k, v);
    }
  }

  const nextTables: Record<string, Array<Record<string, unknown>>> = {};
  for (const [tk, rows] of Object.entries(tables)) {
    nextTables[tk] = rows.map((row) => {
      const nextRow: Record<string, unknown> = {};
      for (const [fk, fv] of Object.entries(row)) {
        nextRow[fk] = padField(fk, fv);
      }
      return nextRow;
    });
  }

  return { params: nextParams, tables: nextTables, fixedCount };
}

/**
 * Static preflight audit catching the classic SAP BAPI "Silent Failure" traps BEFORE/AFTER execution:
 * missing *X flags, missing BAPI_TRANSACTION_COMMIT, stateless RFC sessions, unpadded ALPHA values, etc.
 */
export function runBapiPreflightCheck(input: {
  functionName: string;
  inspect?: Pick<SapBapiInspectResult, 'requiresCommit' | 'supportsTestRun' | 'xPairs' | 'params'> | null;
  params: Record<string, unknown>;
  tables: Record<string, Array<Record<string, unknown>>>;
  mode: 'abap' | 'rfc' | 'debug_rfc';
  testRun: boolean;
  commit: boolean;
}): SapBapiPreflightIssue[] {
  const issues: SapBapiPreflightIssue[] = [];
  const fn = input.functionName.trim().toUpperCase();
  const xPairs = input.inspect?.xPairs ?? [];
  const requiresCommit =
    input.inspect?.requiresCommit ?? (fn.startsWith('BAPI_') && !/(?:GET|READ|CHECK|LIST)/i.test(fn));

  let seq = 0;
  const push = (item: Omit<SapBapiPreflightIssue, 'id'>) => {
    issues.push({ id: `pf-${++seq}`, ...item });
  };

  // 1. Check required non-optional import parameters
  for (const p of input.inspect?.params ?? []) {
    if (p.paramType === 'I' && !p.optional) {
      const pname = p.name.toUpperCase();
      const hasVal = Object.keys(input.params).some(
        (k) => k.toUpperCase() === pname && input.params[k] !== undefined && String(input.params[k]).trim() !== '',
      );
      if (!hasVal) {
        push({
          severity: 'err',
          code: 'MISSING_REQUIRED',
          title: `缺少必传参数 ${pname}`,
          detail: `${fn} 定义了必传输入参数 ${pname}${p.structure ? ` (${p.structure})` : ''}，未传入可能导致调用直接报错。`,
          paramName: pname,
        });
      }
    }
  }

  // 2. Check missing *X update flags on Import structures and Table rows
  for (const pair of xPairs) {
    if (pair.paramType === 'I') {
      const dataVal = input.params[pair.dataParam];
      if (!dataVal || typeof dataVal !== 'object' || Array.isArray(dataVal)) continue;
      const dataObj = dataVal as Record<string, unknown>;
      const xVal = input.params[pair.xParam];
      const xObj =
        xVal && typeof xVal === 'object' && !Array.isArray(xVal)
          ? (xVal as Record<string, unknown>)
          : {};
      const missingFields: string[] = [];
      for (const [k, v] of Object.entries(dataObj)) {
        if (v === undefined || v === null || String(v).trim() === '') continue;
        const fk = k.toUpperCase();
        if (xObj[fk] !== 'X' && xObj[k] !== 'X') {
          missingFields.push(fk);
        }
      }
      if (missingFields.length > 0) {
        push({
          severity: 'err',
          code: 'MISSING_X_FLAG',
          title: `漏传更新标记 ${pair.xParam} (${missingFields.slice(0, 4).join(', ')})`,
          detail: `你传入了 ${pair.dataParam} 的字段 ${missingFields.join('、')}，但配套更新结构 ${pair.xParam} 未置 'X'，SAP BAPI 会返回成功却静默忽略这些修改。`,
          paramName: pair.xParam,
          fieldName: missingFields[0],
          autoFixable: true,
        });
      }
    } else {
      const rows = input.tables[pair.dataParam];
      if (!Array.isArray(rows) || rows.length === 0) continue;
      const xRows = Array.isArray(input.tables[pair.xParam]) ? input.tables[pair.xParam] : [];
      if (xRows.length < rows.length) {
        push({
          severity: 'err',
          code: 'MISSING_X_FLAG',
          title: `表参 ${pair.dataParam} 缺少配套 ${pair.xParam} 标记行`,
          detail: `${pair.dataParam} 有 ${rows.length} 行数据，但 ${pair.xParam} 仅 ${xRows.length} 行，BAPI 将忽略未标记的行项目变更。`,
          paramName: pair.xParam,
          autoFixable: true,
        });
      } else {
        const missingRowFields: string[] = [];
        rows.forEach((row, idx) => {
          const xRow = xRows[idx] ?? {};
          for (const [k, v] of Object.entries(row)) {
            if (v === undefined || v === null || String(v).trim() === '') continue;
            const fk = k.toUpperCase();
            if (ROW_KEY_CANDIDATES.includes(fk)) {
              if ((fk === 'PO_ITEM' || fk === 'PREQ_ITEM') && xRow[`${fk}X`] !== 'X') {
                missingRowFields.push(`${fk}X`);
              }
            } else if (xRow[fk] !== 'X' && xRow[k] !== 'X') {
              missingRowFields.push(fk);
            }
          }
        });
        if (missingRowFields.length > 0) {
          const uniq = [...new Set(missingRowFields)];
          push({
            severity: 'err',
            code: 'MISSING_ROW_KEY_X',
            title: `表参 ${pair.xParam} 漏标字段 (${uniq.slice(0, 4).join(', ')})`,
            detail: `行项目表 ${pair.dataParam} 修改了 ${uniq.join('、')}，但 ${pair.xParam} 中对应标记未置 'X'。`,
            paramName: pair.xParam,
            autoFixable: true,
          });
        }
      }
    }
  }

  // 3. Check commit & stateless RFC traps
  if (input.testRun) {
    push({
      severity: 'warn',
      code: 'TESTRUN_ACTIVE',
      title: '当前处于模拟试跑 (TESTRUN = X)',
      detail: '模拟模式下 BAPI 仅执行业务校验，不会真正写入 SAP 数据库。',
    });
  } else if (requiresCommit && !input.commit) {
    push({
      severity: 'err',
      code: 'MISSING_COMMIT',
      title: '未启用 BAPI_TRANSACTION_COMMIT',
      detail: `${fn} 属于写库 BAPI，未执行 BAPI_TRANSACTION_COMMIT (WAIT = 'X') 会导致执行看似成功但数据库隐式回滚。`,
    });
  } else if (requiresCommit && input.commit && input.mode !== 'abap') {
    push({
      severity: 'warn',
      code: 'STATELESS_RFC_NO_COMMIT',
      title: '无状态 RFC 模式不会在同一事务内执行 COMMIT',
      detail: '独立 RFC 单次调用结束后连接即释放，无法在同一 LUW 内追加 BAPI_TRANSACTION_COMMIT；验证真实落库请使用「同 LUW 事务 (ABAP)」模式。',
    });
  }

  // 4. Check unpadded ALPHA numeric values
  const checkAlphaObj = (container: string, obj: Record<string, unknown>) => {
    for (const [k, v] of Object.entries(obj)) {
      const raw = String(v ?? '').trim();
      if (!raw || !/^\d+$/.test(raw)) continue;
      const hint = ALPHA_FIELD_HINTS[k.toUpperCase()];
      if (hint && raw.length < hint.length) {
        push({
          severity: 'warn',
          code: 'UNPADDED_ALPHA',
          title: `${container}.${k.toUpperCase()} 未补齐 ${hint.length} 位前导零`,
          detail: `当前值 '${raw}' 长度不足 ${hint.length} 位，部分 BAPI 不会自动做 ALPHA 转换，可能导致查无主数据或静默跳过。`,
          paramName: container,
          fieldName: k.toUpperCase(),
          autoFixable: true,
        });
      }
    }
  };

  for (const [k, v] of Object.entries(input.params)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      checkAlphaObj(k, v as Record<string, unknown>);
    } else {
      checkAlphaObj('IMPORT', { [k]: v });
    }
  }
  for (const [tk, rows] of Object.entries(input.tables)) {
    if (rows[0]) checkAlphaObj(tk, rows[0]);
  }

  // 5. Check EXTENSIONIN traps (missing paired BAPI_TE_*X row or VALUEPART > 240 chars)
  const extRows = input.tables.EXTENSIONIN ?? input.tables.EXTENSION2;
  if (Array.isArray(extRows) && extRows.length > 0) {
    const structSet = new Set(
      extRows
        .map((r) => String(r.STRUCTURE ?? '').trim().toUpperCase())
        .filter(Boolean),
    );
    for (const st of structSet) {
      if (st.startsWith('BAPI_TE_') && !st.endsWith('X') && !/^BAPI_TE_(?:XMKPF|XMSEG|INCOMINGINVOICE)$/i.test(st)) {
        const expectedX = `${st}X`;
        if (!structSet.has(expectedX)) {
          push({
            severity: 'err',
            code: 'EXTENSIONIN_MISSING_X',
            title: `EXTENSIONIN 缺少配套 ${expectedX} 标记行`,
            detail: `你传入了自定义增强结构 ${st}，但 EXTENSIONIN 中未包含对应的 ${expectedX}，SAP 会静默忽略所有 Z 字段写入。`,
            paramName: 'EXTENSIONIN',
            fieldName: expectedX,
            autoFixable: true,
          });
        }
      }
    }
    for (const r of extRows) {
      for (const vp of ['VALUEPART1', 'VALUEPART2', 'VALUEPART3', 'VALUEPART4']) {
        const s = String(r[vp] ?? '');
        if (s.length > 240) {
          push({
            severity: 'err',
            code: 'EXTENSIONIN_OVERFLOW',
            title: `EXTENSIONIN.${vp} 超出 240 字符限制 (${s.length})`,
            detail: `SAP BAPIPAREX 每个 VALUEPART 段固定为 240 字符，超长将被截断导致后续自定义字段全部错位。`,
            paramName: 'EXTENSIONIN',
            fieldName: vp,
          });
        }
      }
    }
  }

  return issues;
}

/**
 * Packs a single BAPI_TE_* structured entry into exact DDIC byte-aligned BAPIPAREX rows
 * (VALUEPART1..VALUEPART4, 240 chars each) plus an optional paired BAPI_TE_*X row.
 */
export function packBapiExtensionEntry(
  entry: SapBapiExtensionEntry,
  structFields: SapBapiStructField[],
  xStructFields?: SapBapiStructField[],
  knownKeyFields: string[] = [],
): {
  dataRow: Record<string, string>;
  xRow?: Record<string, string>;
  segments: SapBapiExtensionSegment[];
  totalLength: number;
  overflowFields: string[];
  rawBuffer: string;
} {
  const stUpper = entry.structure.trim().toUpperCase();
  const keySet = new Set(knownKeyFields.map((k) => k.trim().toUpperCase()));
  const fields: SapBapiStructField[] =
    structFields.length > 0
      ? structFields
      : Object.keys(entry.values).map((fn) => ({
          fieldName: fn.trim().toUpperCase(),
          dataType: 'CHAR',
          length: Math.max(10, String(entry.values[fn] ?? '').length),
          isKey: keySet.has(fn.trim().toUpperCase()),
        }));

  const segments: SapBapiExtensionSegment[] = [];
  const overflowFields: string[] = [];
  let offset = 0;
  let rawBuffer = '';

  const formatCell = (val: string, len: number, dataType?: string): { padded: string; truncated: boolean } => {
    const safeLen = Math.max(1, Math.min(240, len || 10));
    const trimmed = val ?? '';
    const truncated = trimmed.length > safeLen;
    if (dataType === 'NUMC' && trimmed && /^\d+$/.test(trimmed)) {
      const clipped = trimmed.slice(-safeLen);
      return { padded: clipped.padStart(safeLen, '0'), truncated };
    }
    const clipped = trimmed.slice(0, safeLen);
    return { padded: clipped.padEnd(safeLen, ' '), truncated };
  };

  for (const f of fields) {
    const fname = f.fieldName.trim().toUpperCase();
    const flen = Math.max(1, Number(f.length) || 1);
    const rawVal = String(entry.values[fname] ?? entry.values[f.fieldName] ?? '');
    const isKey = Boolean(f.isKey || keySet.has(fname));
    const effectiveRaw =
      isKey && rawVal && /^\d+$/.test(rawVal) && ALPHA_FIELD_HINTS[fname]
        ? padSapAlphaValue(rawVal, ALPHA_FIELD_HINTS[fname])
        : rawVal;
    const { padded, truncated } = formatCell(effectiveRaw, flen, f.dataType);
    if (truncated) overflowFields.push(fname);
    segments.push({
      fieldName: fname,
      ...(f.description ? { description: f.description } : {}),
      ...(f.dataType ? { dataType: f.dataType } : {}),
      offset,
      length: flen,
      rawValue: rawVal,
      paddedValue: padded,
      ...(truncated ? { truncated: true } : {}),
      isKey,
      isCustom: isCustomExtensionField(fname),
    });
    rawBuffer += padded;
    offset += flen;
  }

  const splitBufferToRow = (structureName: string, buf: string): Record<string, string> => {
    const trimmedEnd = buf.replace(/\s+$/, '');
    const row: Record<string, string> = {
      STRUCTURE: structureName,
      VALUEPART1: trimmedEnd.slice(0, 240),
    };
    if (trimmedEnd.length > 240) row.VALUEPART2 = trimmedEnd.slice(240, 480);
    if (trimmedEnd.length > 480) row.VALUEPART3 = trimmedEnd.slice(480, 720);
    if (trimmedEnd.length > 720) row.VALUEPART4 = trimmedEnd.slice(720, 960);
    return row;
  };

  const dataRow = splitBufferToRow(stUpper, rawBuffer);

  let xRow: Record<string, string> | undefined;
  const xSt = entry.xStructure?.trim().toUpperCase();
  if (entry.autoX && xSt) {
    const xFields: SapBapiStructField[] =
      xStructFields && xStructFields.length > 0
        ? xStructFields
        : fields.map((f) => {
            const fname = f.fieldName.trim().toUpperCase();
            const isKey = Boolean(f.isKey || keySet.has(fname));
            return {
              fieldName: fname,
              dataType: isKey ? f.dataType : 'CHAR',
              length: isKey ? f.length : 1,
              isKey,
            };
          });

    let xBuf = '';
    for (const xf of xFields) {
      const fname = xf.fieldName.trim().toUpperCase();
      const xlen = Math.max(1, Number(xf.length) || 1);
      const isKey = Boolean(xf.isKey || keySet.has(fname));
      const dataVal = String(entry.values[fname] ?? '').trim();
      if (isKey) {
        const paddedKey =
          dataVal && /^\d+$/.test(dataVal) && ALPHA_FIELD_HINTS[fname]
            ? padSapAlphaValue(dataVal, ALPHA_FIELD_HINTS[fname])
            : dataVal;
        xBuf += formatCell(paddedKey, xlen, xf.dataType).padded;
      } else {
        xBuf += formatCell(dataVal !== '' ? 'X' : '', xlen, 'CHAR').padded;
      }
    }
    xRow = splitBufferToRow(xSt, xBuf);
  }

  return {
    dataRow,
    ...(xRow ? { xRow } : {}),
    segments,
    totalLength: offset,
    overflowFields,
    rawBuffer,
  };
}

/**
 * Compiles all visual EXTENSIONIN entries into clean BAPIPAREX rows ready for tables.EXTENSIONIN.
 */
export function compileBapiExtensionInTable(
  entries: SapBapiExtensionEntry[],
  structFieldsMap: Record<string, SapBapiStructField[]>,
  candidates: SapBapiTeStructCandidate[] = [],
): {
  rows: Array<Record<string, string>>;
  packedByEntry: Record<string, ReturnType<typeof packBapiExtensionEntry>>;
} {
  const rows: Array<Record<string, string>> = [];
  const packedByEntry: Record<string, ReturnType<typeof packBapiExtensionEntry>> = {};

  for (const entry of entries) {
    const st = entry.structure.trim().toUpperCase();
    if (!st) continue;
    const cand = candidates.find((c) => c.structure.toUpperCase() === st);
    const xSt = entry.xStructure?.trim().toUpperCase() || cand?.xStructure;
    const fields = structFieldsMap[st] ?? [];
    const xFields = xSt ? structFieldsMap[xSt] : undefined;
    const packed = packBapiExtensionEntry(
      { ...entry, structure: st, ...(xSt ? { xStructure: xSt } : {}) },
      fields,
      xFields,
      cand?.keyFields ?? [],
    );
    packedByEntry[entry.id] = packed;
    rows.push(packed.dataRow);
    if (packed.xRow) rows.push(packed.xRow);
  }

  return { rows, packedByEntry };
}

/**
 * Maps real SAP document rows fetched from EKKO/EKPO, MKPF/MSEG, EBAN, MARA/MARC/MARD,
 * VBAK/VBAP, BKPF/BSEG or RBKP/RSEG into target BAPI params, tables, *X flags & custom EXTENSIONIN entries.
 */
export function mapHydratedDocToBapiPayload(input: {
  functionName: string;
  sourceKind: SapBapiHydrateSpec['kind'];
  docNumber: string;
  headerRow?: Record<string, unknown>;
  itemRows?: Array<Record<string, unknown>>;
  extraRows?: Record<string, Array<Record<string, unknown>>>;
  teStructFields?: Record<string, SapBapiStructField[]>;
}): {
  summary: string;
  params: Record<string, unknown>;
  tables: Record<string, Array<Record<string, unknown>>>;
  extensionEntries: SapBapiExtensionEntry[];
  verifyTable?: string;
  verifyWhere?: string;
} {
  const fn = input.functionName.trim().toUpperCase();
  const h = input.headerRow ?? {};
  const items = input.itemRows ?? [];
  const str = (v: unknown) => String(v ?? '').trim();
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const extensionEntries: SapBapiExtensionEntry[] = [];

  const extractCustomExt = (
    structure: string,
    xStructure: string | undefined,
    keyMap: Record<string, string>,
    row: Record<string, unknown>,
  ) => {
    const teFields = input.teStructFields?.[structure] ?? [];
    const customVals: Record<string, string> = {};
    for (const [k, v] of Object.entries(row)) {
      const ku = k.trim().toUpperCase();
      const sv = str(v);
      if (!sv || !isCustomExtensionField(ku)) continue;
      if (teFields.length === 0 || teFields.some((f) => f.fieldName.toUpperCase() === ku)) {
        customVals[ku] = sv;
      }
    }
    if (Object.keys(customVals).length > 0) {
      extensionEntries.push({
        id: `ext-hyd-${extensionEntries.length + 1}`,
        structure,
        ...(xStructure ? { xStructure } : {}),
        autoX: Boolean(xStructure),
        values: { ...keyMap, ...customVals },
      });
    }
  };

  // 1. Purchase Order BAPIs (BAPI_PO_CREATE1 / BAPI_PO_CHANGE / BAPI_PO_RELEASE)
  if (fn.startsWith('BAPI_PO_')) {
    const ebeln = padSapAlphaValue(str(h.EBELN) || input.docNumber, { fieldName: 'EBELN' });
    const headerObj: Record<string, string> = {};
    if (str(h.BUKRS)) headerObj.COMP_CODE = str(h.BUKRS);
    if (str(h.BSART)) headerObj.DOC_TYPE = str(h.BSART);
    if (str(h.LIFNR)) headerObj.VENDOR = padSapAlphaValue(str(h.LIFNR), { fieldName: 'LIFNR' });
    if (str(h.EKORG)) headerObj.PURCH_ORG = str(h.EKORG);
    if (str(h.EKGRP)) headerObj.PUR_GROUP = str(h.EKGRP);
    if (str(h.WAERS)) headerObj.CURRENCY = str(h.WAERS);
    if (str(h.ZTERM)) headerObj.PMNTTRMS = str(h.ZTERM);
    if (str(h.UNSEZ)) headerObj.OUR_REF = str(h.UNSEZ);

    const poItems = items.map((r, idx) => {
      const itemNo = padSapAlphaValue(str(r.EBELP) || String((idx + 1) * 10), { fieldName: 'EBELP', length: 5 });
      const row: Record<string, string> = { PO_ITEM: itemNo };
      if (str(r.MATNR)) row.MATERIAL = padSapAlphaValue(str(r.MATNR), { fieldName: 'MATNR' });
      if (str(r.WERKS)) row.PLANT = str(r.WERKS);
      if (str(r.LGORT)) row.STGE_LOC = str(r.LGORT);
      if (str(r.MENGE)) row.QUANTITY = str(r.MENGE);
      if (str(r.MEINS)) row.PO_UNIT = str(r.MEINS);
      if (str(r.NETPR)) row.NET_PRICE = str(r.NETPR);
      return row;
    });

    extractCustomExt('BAPI_TE_MEPOHEADER', 'BAPI_TE_MEPOHEADERX', { PO_NUMBER: fn.includes('CHANGE') ? ebeln : '' }, h);
    items.slice(0, 3).forEach((r, idx) => {
      const itemNo = padSapAlphaValue(str(r.EBELP) || String((idx + 1) * 10), { fieldName: 'EBELP', length: 5 });
      extractCustomExt('BAPI_TE_MEPOITEM', 'BAPI_TE_MEPOITEMX', { PO_ITEM: itemNo }, r);
    });

    if (fn === 'BAPI_PO_RELEASE') {
      return {
        summary: `已参照采购订单 ${ebeln} 填充审批参数`,
        params: { PURCHASEORDER: ebeln, PO_REL_CODE: str(h.FRGCO) || '01' },
        tables: {},
        extensionEntries: [],
        verifyTable: 'EKKO',
        verifyWhere: `EBELN = '${ebeln}'`,
      };
    }

    const isChange = fn.includes('CHANGE');
    const rawParams: Record<string, unknown> = isChange
      ? { PURCHASEORDER: ebeln, POHEADER: headerObj }
      : { POHEADER: headerObj };
    const rawTables: Record<string, Array<Record<string, unknown>>> = poItems.length > 0 ? { POITEM: poItems } : {};
    const synced = autoSyncXFlags(rawParams, rawTables, [
      { dataParam: 'POHEADER', xParam: 'POHEADERX', paramType: 'I' },
      { dataParam: 'POITEM', xParam: 'POITEMX', paramType: 'T' },
    ]);

    return {
      summary: `已参照采购订单 ${ebeln} 填充抬头 ${Object.keys(headerObj).length} 字段、${poItems.length} 行项目${extensionEntries.length > 0 ? `、${extensionEntries.length} 条增强字段` : ''}`,
      params: synced.params,
      tables: synced.tables,
      extensionEntries,
      verifyTable: 'EKKO',
      verifyWhere: isChange ? `EBELN = '${ebeln}'` : '',
    };
  }

  // 2. Goods Movement (BAPI_GOODSMVT_CREATE) from either PO or existing Material Doc
  if (fn.startsWith('BAPI_GOODSMVT_')) {
    const isFromMatDoc = Boolean(str(h.MBLNR));
    if (isFromMatDoc) {
      const mblnr = str(h.MBLNR);
      const gmItems = items.map((r) => ({
        MATERIAL: padSapAlphaValue(str(r.MATNR), { fieldName: 'MATNR' }),
        PLANT: str(r.WERKS),
        STGE_LOC: str(r.LGORT),
        MOVE_TYPE: str(r.BWART) || '101',
        ENTRY_QNT: str(r.ERFMG) || str(r.MENGE) || '1',
        ENTRY_UOM: str(r.ERFME) || str(r.MEINS) || 'EA',
        ...(str(r.EBELN) ? { PO_NUMBER: padSapAlphaValue(str(r.EBELN), { fieldName: 'EBELN' }), MVT_IND: 'B' } : {}),
        ...(str(r.EBELP) ? { PO_ITEM: padSapAlphaValue(str(r.EBELP), { fieldName: 'EBELP', length: 5 }) } : {}),
      }));
      const bwart = gmItems[0]?.MOVE_TYPE || '101';
      const gmCode = bwart.startsWith('1') ? '01' : bwart.startsWith('2') ? '03' : bwart.startsWith('3') ? '04' : '05';
      return {
        summary: `已从物料凭证 ${mblnr} 克隆 ${gmItems.length} 行移动明细 (移动类型 ${bwart})`,
        params: {
          GOODSMVT_HEADER: { PSTNG_DATE: today, DOC_DATE: today, HEADER_TXT: `REF ${mblnr}` },
          GOODSMVT_CODE: { GM_CODE: gmCode },
        },
        tables: { GOODSMVT_ITEM: gmItems },
        extensionEntries,
        verifyTable: 'MKPF',
        verifyWhere: '',
      };
    }
    const ebeln = padSapAlphaValue(str(h.EBELN) || input.docNumber, { fieldName: 'EBELN' });
    const gmItems = items.map((r, idx) => ({
      MATERIAL: padSapAlphaValue(str(r.MATNR), { fieldName: 'MATNR' }),
      PLANT: str(r.WERKS),
      STGE_LOC: str(r.LGORT),
      MOVE_TYPE: '101',
      MVT_IND: 'B',
      PO_NUMBER: ebeln,
      PO_ITEM: padSapAlphaValue(str(r.EBELP) || String((idx + 1) * 10), { fieldName: 'EBELP', length: 5 }),
      ENTRY_QNT: str(r.MENGE) || '1',
      ENTRY_UOM: str(r.MEINS) || 'EA',
    }));
    return {
      summary: `已参照采购订单 ${ebeln} 生成 ${gmItems.length} 行 101 收货入参`,
      params: {
        GOODSMVT_HEADER: { PSTNG_DATE: today, DOC_DATE: today, REF_DOC_NO: ebeln },
        GOODSMVT_CODE: { GM_CODE: '01' },
      },
      tables: { GOODSMVT_ITEM: gmItems },
      extensionEntries,
      verifyTable: 'MKPF',
      verifyWhere: '',
    };
  }

  // 3. Purchase Requisition (BAPI_PR_CREATE / BAPI_PR_CHANGE)
  if (fn.startsWith('BAPI_PR_')) {
    const first = items[0] ?? h;
    const banfn = padSapAlphaValue(str(first.BANFN) || input.docNumber, { fieldName: 'BANFN' });
    const prHeader = { PR_TYPE: str(first.BSART) || 'NB' };
    const prItems = items.map((r, idx) => ({
      PREQ_ITEM: padSapAlphaValue(str(r.BNFPO) || String((idx + 1) * 10), { fieldName: 'BNFPO', length: 5 }),
      MATERIAL: padSapAlphaValue(str(r.MATNR), { fieldName: 'MATNR' }),
      PLANT: str(r.WERKS),
      STORE_LOC: str(r.LGORT),
      PUR_GROUP: str(r.EKGRP),
      QUANTITY: str(r.MENGE) || '1',
      UNIT: str(r.MEINS) || 'EA',
      DELIV_DATE: str(r.LFDAT) || today,
      ...(str(r.PREIS) ? { PREQ_PRICE: str(r.PREIS) } : {}),
    }));
    const isChange = fn.includes('CHANGE');
    const synced = autoSyncXFlags(
      isChange ? { NUMBER: banfn, PRHEADER: prHeader } : { PRHEADER: prHeader },
      { PRITEM: prItems },
      [
        { dataParam: 'PRHEADER', xParam: 'PRHEADERX', paramType: 'I' },
        { dataParam: 'PRITEM', xParam: 'PRITEMX', paramType: 'T' },
      ],
    );
    return {
      summary: `已参照采购申请 ${banfn} 填充 ${prItems.length} 行明细`,
      params: synced.params,
      tables: synced.tables,
      extensionEntries,
      verifyTable: 'EBAN',
      verifyWhere: isChange ? `BANFN = '${banfn}'` : '',
    };
  }

  // 4. Material Master (BAPI_MATERIAL_SAVEDATA)
  if (fn.startsWith('BAPI_MATERIAL_SAVE')) {
    const matnr = padSapAlphaValue(str(h.MATNR) || input.docNumber, { fieldName: 'MATNR' });
    const makt = input.extraRows?.MAKT?.[0] ?? {};
    const marc = input.extraRows?.MARC?.[0] ?? {};
    const mard = input.extraRows?.MARD?.[0] ?? {};
    const headData: Record<string, string> = {
      MATERIAL: matnr,
      IND_SECTOR: str(h.MBRSH) || 'M',
      MATL_TYPE: str(h.MTART) || 'ROH',
      BASIC_VIEW: 'X',
      ...(str(marc.WERKS) ? { PURCHASE_VIEW: 'X', MRP_VIEW: 'X' } : {}),
      ...(str(mard.LGORT) ? { STORAGE_VIEW: 'X' } : {}),
    };
    const clientData: Record<string, string> = {};
    if (str(h.MEINS)) clientData.BASE_UOM = str(h.MEINS);
    if (str(h.MATKL)) clientData.MATL_GROUP = str(h.MATKL);
    const params: Record<string, unknown> = { HEADDATA: headData, CLIENTDATA: clientData };
    const xPairs: SapBapiXPair[] = [{ dataParam: 'CLIENTDATA', xParam: 'CLIENTDATAX', paramType: 'I' }];
    if (str(marc.WERKS)) {
      params.PLANTDATA = {
        PLANT: str(marc.WERKS),
        ...(str(marc.DISMM) ? { MRP_TYPE: str(marc.DISMM) } : {}),
        ...(str(marc.EKGRP) ? { PUR_GROUP: str(marc.EKGRP) } : {}),
      };
      xPairs.push({ dataParam: 'PLANTDATA', xParam: 'PLANTDATAX', paramType: 'I' });
    }
    if (str(mard.WERKS) && str(mard.LGORT)) {
      params.STORAGELOCATIONDATA = { PLANT: str(mard.WERKS), STGE_LOC: str(mard.LGORT) };
      xPairs.push({ dataParam: 'STORAGELOCATIONDATA', xParam: 'STORAGELOCATIONDATAX', paramType: 'I' });
    }
    extractCustomExt('BAPI_TE_MARA', 'BAPI_TE_MARAX', { MATERIAL: matnr }, h);
    const synced = autoSyncXFlags(params, {}, xPairs);
    const tables: Record<string, Array<Record<string, unknown>>> = str(makt.MAKTX)
      ? { MATERIALDESCRIPTION: [{ LANGU: '1', MATL_DESC: str(makt.MAKTX) }] }
      : {};
    return {
      summary: `已参照物料 ${matnr} 填充基本视图${str(marc.WERKS) ? `、工厂 ${str(marc.WERKS)}` : ''}${str(mard.LGORT) ? `、库位 ${str(mard.LGORT)}` : ''}`,
      params: synced.params,
      tables,
      extensionEntries,
      verifyTable: 'MARA',
      verifyWhere: `MATNR = '${matnr}'`,
    };
  }

  // 5. Sales Order (BAPI_SALESORDER_CREATEFROMDAT2 / BAPI_SALESORDER_CHANGE)
  if (/^BAPI_(?:SALESORDER|CUSTOMERORDER)_/i.test(fn)) {
    const vbeln = padSapAlphaValue(str(h.VBELN) || input.docNumber, { fieldName: 'VBELN' });
    const isChange = fn.includes('CHANGE');
    const orderHeader: Record<string, string> = {};
    if (str(h.AUART) && !isChange) orderHeader.DOC_TYPE = str(h.AUART);
    if (str(h.VKORG)) orderHeader.SALES_ORG = str(h.VKORG);
    if (str(h.VTWEG)) orderHeader.DISTR_CHAN = str(h.VTWEG);
    if (str(h.SPART)) orderHeader.DIVISION = str(h.SPART);
    if (str(h.BSTNK)) orderHeader.PURCH_NO_C = str(h.BSTNK);

    const itemKey = isChange ? 'ORDER_ITEM_IN' : 'ORDER_ITEMS_IN';
    const itemXKey = isChange ? 'ORDER_ITEM_INX' : 'ORDER_ITEMS_INX';
    const soItems = items.map((r, idx) => ({
      ITM_NUMBER: padSapAlphaValue(str(r.POSNR) || String((idx + 1) * 10), { fieldName: 'POSNR', length: 6 }),
      MATERIAL: padSapAlphaValue(str(r.MATNR), { fieldName: 'MATNR' }),
      ...(str(r.WERKS) ? { PLANT: str(r.WERKS) } : {}),
      ...(str(r.KWMENG) ? { TARGET_QTY: str(r.KWMENG) } : {}),
    }));

    const params: Record<string, unknown> = isChange
      ? {
          SALESDOCUMENT: vbeln,
          ORDER_HEADER_IN: orderHeader,
          ORDER_HEADER_INX: { UPDATEFLAG: 'U' },
        }
      : {
          ORDER_HEADER_IN: orderHeader,
          ORDER_HEADER_INX: { UPDATEFLAG: 'I' },
        };
    const tables: Record<string, Array<Record<string, unknown>>> = {
      [itemKey]: soItems,
      [itemXKey]: soItems.map((it) => ({
        ITM_NUMBER: it.ITM_NUMBER,
        UPDATEFLAG: isChange ? 'U' : 'I',
        ...(it.MATERIAL ? { MATERIAL: 'X' } : {}),
        ...(it.PLANT ? { PLANT: 'X' } : {}),
        ...(it.TARGET_QTY ? { TARGET_QTY: 'X' } : {}),
      })),
    };
    if (!isChange && str(h.KUNNR)) {
      tables.ORDER_PARTNERS = [
        { PARTN_ROLE: 'AG', PARTN_NUMB: padSapAlphaValue(str(h.KUNNR), { fieldName: 'KUNNR' }) },
      ];
    }
    extractCustomExt('BAPI_TE_VBAK', 'BAPI_TE_VBAKX', { VBELN: isChange ? vbeln : '' }, h);
    const synced = autoSyncXFlags(params, tables, [
      { dataParam: 'ORDER_HEADER_IN', xParam: 'ORDER_HEADER_INX', paramType: 'I' },
    ]);
    return {
      summary: `已参照销售订单 ${vbeln} 填充抬头与 ${soItems.length} 行项目`,
      params: synced.params,
      tables: synced.tables,
      extensionEntries,
      verifyTable: 'VBAK',
      verifyWhere: isChange ? `VBELN = '${vbeln}'` : '',
    };
  }

  // 6. FI Accounting Document (BAPI_ACC_DOCUMENT_POST)
  if (fn.startsWith('BAPI_ACC_DOCUMENT_')) {
    const belnr = padSapAlphaValue(str(h.BELNR) || input.docNumber, { fieldName: 'BELNR' });
    const docHeader: Record<string, string> = {
      BUS_ACT: 'RFBU',
      USERNAME: 'SAP_LENS',
      COMP_CODE: str(h.BUKRS),
      DOC_TYPE: str(h.BLART) || 'SA',
      DOC_DATE: str(h.BLDAT) || today,
      PSTNG_DATE: str(h.BUDAT) || today,
      ...(str(h.XBLNR) ? { REF_DOC_NO: str(h.XBLNR) } : {}),
      ...(str(h.BKTXT) ? { HEADER_TXT: str(h.BKTXT) } : {}),
    };
    const waers = str(h.WAERS) || 'CNY';
    const glItems: Array<Record<string, string>> = [];
    const currItems: Array<Record<string, string>> = [];
    items.forEach((r, idx) => {
      const itemNo = String(idx + 1).padStart(10, '0');
      const amtRaw = Number(str(r.WRBTR).replace(/,/g, '')) || 0;
      const signedAmt = str(r.SHKZG).toUpperCase() === 'H' ? -Math.abs(amtRaw) : Math.abs(amtRaw);
      glItems.push({
        ITEMNO_ACC: itemNo,
        GL_ACCOUNT: padSapAlphaValue(str(r.HKONT), { fieldName: 'HKONT', length: 10 }),
        ...(str(r.KOSTL) ? { COSTCENTER: padSapAlphaValue(str(r.KOSTL), { fieldName: 'KOSTL' }) } : {}),
        ...(str(r.MWSKZ) ? { TAX_CODE: str(r.MWSKZ) } : {}),
        ...(str(r.SGTXT) ? { ITEM_TEXT: str(r.SGTXT) } : {}),
      });
      currItems.push({
        ITEMNO_ACC: itemNo,
        CURRENCY: waers,
        AMT_DOCCUR: signedAmt.toFixed(2),
      });
    });
    return {
      summary: `已参照会计凭证 ${belnr} 填充抬头与 ${glItems.length} 行分录`,
      params: { DOCUMENTHEADER: docHeader },
      tables: { ACCOUNTGL: glItems, CURRENCYAMOUNT: currItems },
      extensionEntries,
      verifyTable: 'BKPF',
      verifyWhere: '',
    };
  }

  // 7. Incoming Invoice (BAPI_INCOMINGINVOICE_CREATE)
  if (fn.startsWith('BAPI_INCOMINGINVOICE_')) {
    const isRbkp = Boolean(str(h.BELNR));
    const docId = str(h.BELNR) || str(h.EBELN) || input.docNumber;
    const itemData = items.map((r, idx) => ({
      INVOICE_DOC_ITEM: String(idx + 1).padStart(6, '0'),
      PO_NUMBER: padSapAlphaValue(str(r.EBELN) || str(h.EBELN), { fieldName: 'EBELN' }),
      PO_ITEM: padSapAlphaValue(str(r.EBELP) || String((idx + 1) * 10), { fieldName: 'EBELP', length: 5 }),
      ITEM_AMOUNT: str(r.WRBTR) || str(r.NETPR) || '100.00',
      QUANTITY: str(r.MENGE) || '1',
      PO_UNIT: str(r.BSTME) || str(r.MEINS) || 'EA',
      ...(str(r.MWSKZ) ? { TAX_CODE: str(r.MWSKZ) } : {}),
    }));
    return {
      summary: `已参照${isRbkp ? '采购发票' : '采购订单'} ${docId} 填充 ${itemData.length} 行明细`,
      params: {
        HEADERDATA: {
          INVOICE_IND: 'X',
          DOC_TYPE: str(h.BLART) || 'RE',
          DOC_DATE: today,
          PSTNG_DATE: today,
          COMP_CODE: str(h.BUKRS),
          CURRENCY: str(h.WAERS) || 'CNY',
          GROSS_AMOUNT: str(h.RMWWR) || itemData[0]?.ITEM_AMOUNT || '100.00',
        },
      },
      tables: { ITEMDATA: itemData },
      extensionEntries,
      verifyTable: 'RBKP',
      verifyWhere: '',
    };
  }

  // 8. Generic fallback
  return {
    summary: `已从单据 ${input.docNumber} 提取 ${Object.keys(h).length} 个字段`,
    params: { ...h },
    tables: items.length > 0 ? { ITEMS: items } : {},
    extensionEntries,
  };
}

/**
 * Compares Before vs After SAP DB query snapshots to prove whether data actually persisted.
 */
export function diffDbSnapshots(
  tableName: string,
  whereClause: string,
  beforeRows: Array<Record<string, unknown>>,
  afterRows: Array<Record<string, unknown>>,
  fieldLabelMap: Record<string, string> = {},
): SapBapiDbProof {
  const beforeCount = beforeRows.length;
  const afterCount = afterRows.length;
  const rowDelta = afterCount - beforeCount;
  const beforeSample = beforeRows[0];
  const afterSample = afterRows[0];
  const fieldDiffs: SapBapiFieldDiff[] = [];

  if (beforeSample && afterSample) {
    const allKeys = new Set([...Object.keys(beforeSample), ...Object.keys(afterSample)]);
    for (const k of allKeys) {
      if (k === 'MANDT' || k === 'CLIENT') continue;
      const bVal = String(beforeSample[k] ?? '').trim();
      const aVal = String(afterSample[k] ?? '').trim();
      if (bVal !== aVal) {
        fieldDiffs.push({
          field: k,
          ...(fieldLabelMap[k] ? { label: fieldLabelMap[k] } : {}),
          before: bVal || '(空)',
          after: aVal || '(空)',
        });
      }
    }
  }

  const changed = rowDelta !== 0 || fieldDiffs.length > 0;
  return {
    tableName,
    whereClause,
    beforeCount,
    afterCount,
    rowDelta,
    fieldDiffs,
    ...(beforeSample ? { beforeSample } : {}),
    ...(afterSample ? { afterSample } : {}),
    changed,
  };
}

/**
 * Synthesizes the final human-readable BAPI Verification Verdict, distinguishing
 * genuine DB-verified writes from classic SAP "Silent Failures" (假成功).
 */
export function synthesizeBapiVerdict(input: {
  functionName: string;
  testRun: boolean;
  commit: boolean;
  mode: 'abap' | 'rfc' | 'debug_rfc';
  returnMessages: Array<{ type: string; id?: string; number?: string; message: string }>;
  preflightIssues: SapBapiPreflightIssue[];
  dbProof?: SapBapiDbProof;
  sm13Failures: SapBapiSm13Item[];
  createdDoc?: { docType: SapDocPanoramaType; docNumber: string };
}): SapBapiVerifyVerdict {
  const errors = input.returnMessages.filter((m) => m.type === 'E' || m.type === 'A' || m.type === 'X');
  const warnings = input.returnMessages.filter((m) => m.type === 'W');
  const noChangeMsg = input.returnMessages.find((m) =>
    /未做任何更改|没有更改|无任何修改|no data changed|no changes made|not changed/i.test(m.message),
  );

  // Case 1: Explicit BAPI Error (E / A / X)
  if (errors.length > 0) {
    const first = errors[0];
    const codeStr = first.id && first.number ? `${first.id} ${first.number} · ` : '';
    return {
      status: 'bapi_error',
      headline: `BAPI 拦截报错：${codeStr}${first.message}`,
      explanation: `共返回 ${errors.length} 条错误消息${warnings.length > 0 ? `、${warnings.length} 条警告` : ''}，事务未提交。`,
      suspectedReasons: errors.slice(0, 3).map((e) => `[${e.type}] ${e.id ? `${e.id} ${e.number ?? ''}: ` : ''}${e.message}`),
      suggestedFix: '查看下方 RETURN 消息明细，可点击报错行一键进入「异常诊断」追查抛错源码或核对必填入参。',
    };
  }

  // Case 2: Simulation TESTRUN passed cleanly
  if (input.testRun) {
    return {
      status: 'testrun_ok',
      headline: `${input.functionName} 模拟校验通过（未写库）`,
      explanation:
        warnings.length > 0
          ? `TESTRUN 模式下无阻断错误，存在 ${warnings.length} 条警告提示，数据库保持不变。`
          : 'TESTRUN 模式下所有业务规则校验通过，数据库保持不变。',
      suspectedReasons: [],
      suggestedFix: '如需验证真实落库，请切换为「正式 + COMMIT」并配置下方落库验真表后执行。',
    };
  }

  // Case 3: SM13 asynchronous update failure caught!
  if (input.sm13Failures.length > 0) {
    const f0 = input.sm13Failures[0];
    return {
      status: 'silent_failure',
      headline: `假成功警报：BAPI 返回正常，但 SM13 异步更新任务失败回滚`,
      explanation: `主调用未报 E/A 错误，但在 VBHDR 捕获到失败更新任务（${f0.vbkey}${f0.program ? ` · ${f0.program}` : ''}），数据实际未落盘。`,
      suspectedReasons: [
        `SM13 更新任务异常：${f0.errText || f0.program || f0.vbkey}`,
        ...(input.dbProof && !input.dbProof.changed ? [`实库核查表 ${input.dbProof.tableName} 无数据变化`] : []),
      ],
      suggestedFix: '在 SAP 事务码 SM13 或 ST22 查看该异步更新任务的详细异常栈（常见原因：自定义更新增强 Dump 或锁表冲突）。',
    };
  }

  // Case 4: Real DB proof confirms data changed!
  if (input.dbProof && !input.dbProof.error && input.dbProof.changed) {
    const diffSummary =
      input.dbProof.rowDelta > 0
        ? `表 ${input.dbProof.tableName} 新增 ${input.dbProof.rowDelta} 条记录`
        : input.dbProof.fieldDiffs.length > 0
          ? `表 ${input.dbProof.tableName} 实测变更 ${input.dbProof.fieldDiffs.length} 个字段（${input.dbProof.fieldDiffs
              .slice(0, 3)
              .map((d) => `${d.field}: ${d.before} → ${d.after}`)
              .join('，')}）`
          : `表 ${input.dbProof.tableName} 记录数变化 ${input.dbProof.beforeCount} → ${input.dbProof.afterCount}`;
    return {
      status: 'verified_write',
      headline: `真成功（已证实落库）：${diffSummary}`,
      explanation: `BAPI 调用无报错且实库 Before/After 核验已抓到真实落盘变更${input.createdDoc ? `（单号 ${input.createdDoc.docNumber}）` : ''}。`,
      suspectedReasons: [],
      suggestedFix: '验证结论可靠，可直接点击「ABAP 代码」复制规范调用模板用于正式开发。',
      ...(input.createdDoc ? { createdDoc: input.createdDoc } : {}),
    };
  }

  // Case 5: SILENT FAILURE — BAPI returned success, yet DB proof shows ZERO change or "No data changed"!
  if ((input.dbProof && !input.dbProof.error && !input.dbProof.changed) || noChangeMsg) {
    const reasons: string[] = [];
    const missingX = input.preflightIssues.filter(
      (i) => i.code === 'MISSING_X_FLAG' || i.code === 'MISSING_ROW_KEY_X',
    );
    const missingCommit = input.preflightIssues.find((i) => i.code === 'MISSING_COMMIT');
    const statelessRfc = input.preflightIssues.find((i) => i.code === 'STATELESS_RFC_NO_COMMIT');
    const unpaddedAlpha = input.preflightIssues.filter((i) => i.code === 'UNPADDED_ALPHA');

    if (missingX.length > 0) {
      reasons.push(...missingX.map((i) => `${i.title}（SAP BAPI 会静默忽略未在 *X 标记的字段）`));
    }
    if (missingCommit) {
      reasons.push('未执行 BAPI_TRANSACTION_COMMIT，SAP 在调用结束后自动回滚了事务');
    }
    if (statelessRfc) {
      reasons.push('当前使用了无状态 RFC 模式，单次调用无法在同一 LUW 内执行 BAPI_TRANSACTION_COMMIT');
    }
    if (unpaddedAlpha.length > 0) {
      reasons.push(...unpaddedAlpha.map((i) => `${i.title}（未补前导零导致未匹配目标记录）`));
    }
    if (noChangeMsg) {
      reasons.push(`BAPI 返回提示：「${noChangeMsg.message}」`);
    }
    if (reasons.length === 0) {
      reasons.push('传入字段值与数据库原值相同，或字段被自定义增强 / 屏幕变式屏蔽，或目标落库表/WHERE 条件与实际写入对象不一致');
    }

    const fixHint =
      missingX.length > 0
        ? '点击上方「一键补齐 *X 标记」补全配套更新标志后重新验真。'
        : missingCommit || statelessRfc
          ? '切换为「同 LUW 事务 (ABAP)」并勾选「自动 COMMIT (WAIT)」后重新验真。'
          : '核对入参字段是否确实不同于原库值，并确认验真表与 WHERE 条件指向正确单据。';

    return {
      status: 'silent_failure',
      headline: input.dbProof
        ? `假成功警报：BAPI 返回正常，但表 ${input.dbProof.tableName} 无任何落库变化`
        : `假成功警报：BAPI 返回正常但提示未产生实际变更`,
      explanation: input.dbProof
        ? `执行前后表 ${input.dbProof.tableName}（${input.dbProof.whereClause}）记录数均为 ${input.dbProof.afterCount} 条且所有字段值完全未变。`
        : 'BAPI 未报 E/A 错误，但数据库未发生预期写入。',
      suspectedReasons: reasons,
      suggestedFix: fixHint,
    };
  }

  // Case 6: Executed cleanly, no DB verification table was configured
  return {
    status: 'executed_unverified',
    headline: `${input.functionName} 执行完成（未配置实库验真表）`,
    explanation: `BAPI 未返回阻断错误${input.createdDoc ? `，识别到返回单号 ${input.createdDoc.docNumber}` : ''}；但尚未进行 Before/After 实库核对。`,
    suspectedReasons: input.preflightIssues.map((i) => i.title),
    suggestedFix: '建议在左侧填写「落库验真表 + WHERE 条件」再执行一次，确认数据真正写入数据库。',
    ...(input.createdDoc ? { createdDoc: input.createdDoc } : {}),
  };
}

/**
 * Generates clean, copy-ready ABAP 7.40+ production calling code for the verified BAPI,
 * including proper structure/table declarations, RETURN error handling, and COMMIT/ROLLBACK.
 */
export function generateProductionAbapBapiCode(input: {
  functionName: string;
  params: Record<string, unknown>;
  tables: Record<string, Array<Record<string, unknown>>>;
  inspect?: Pick<SapBapiInspectResult, 'params' | 'returnParam' | 'returnParamType' | 'requiresCommit'> | null;
  extensionEntries?: SapBapiExtensionEntry[];
  testRun: boolean;
  commit: boolean;
}): string {
  const fn = input.functionName.trim().toUpperCase();
  const typeMap = new Map<string, string>();
  for (const p of input.inspect?.params ?? []) {
    if (p.structure) typeMap.set(p.name.toUpperCase(), p.structure.toLowerCase());
  }

  const declLines: string[] = [
    `*&---------------------------------------------------------------------*`,
    `*& BAPI 验证通过调用模板：${fn}`,
    `*&---------------------------------------------------------------------*`,
  ];
  const exportingArgs: string[] = [];
  const tableArgs: string[] = [];

  for (const [rawKey, val] of Object.entries(input.params)) {
    const pName = rawKey.trim().toUpperCase();
    if (val === undefined || val === null) continue;
    if (typeof val === 'object' && !Array.isArray(val)) {
      const ddType = typeMap.get(pName) || 'bapimepoheader';
      const vName = `ls_${pName.toLowerCase().slice(0, 22)}`;
      const entries = Object.entries(val as Record<string, unknown>).filter(
        ([, fv]) => fv !== undefined && fv !== null && String(fv).trim() !== '',
      );
      if (entries.length === 0) continue;
      declLines.push(`DATA(${vName}) = VALUE ${ddType}(`);
      entries.forEach(([fk, fv], idx) => {
        const suffix = idx === entries.length - 1 ? ' ).' : '';
        const lit = `'${String(fv).replace(/'/g, "''")}'`;
        declLines.push(`  ${fk.toLowerCase().padEnd(18)} = ${lit}${suffix}`);
      });
      exportingArgs.push(`    ${pName.padEnd(20)} = ${vName}`);
    } else if (String(val).trim() !== '') {
      const lit = `'${String(val).replace(/'/g, "''")}'`;
      exportingArgs.push(`    ${pName.padEnd(20)} = ${lit}`);
    }
  }

  if (input.testRun && !Object.keys(input.params).some((k) => k.toUpperCase() === 'TESTRUN')) {
    exportingArgs.push(`    ${'TESTRUN'.padEnd(20)} = 'X'`);
  }

  const hasStructuredExt = Boolean(input.extensionEntries && input.extensionEntries.length > 0);
  if (hasStructuredExt) {
    declLines.push(`DATA lt_extensionin TYPE STANDARD TABLE OF bapiparex.`);
    declLines.push(`DATA ls_extensionin TYPE bapiparex.`);
    input.extensionEntries!.forEach((ext, idx) => {
      const st = ext.structure.trim().toLowerCase();
      const suffix = idx === 0 ? '' : `_${idx + 1}`;
      const teVar = `ls_te${suffix}`;
      const nonEmpty = Object.entries(ext.values).filter(([, v]) => String(v ?? '').trim() !== '');
      if (nonEmpty.length === 0) return;
      declLines.push(`DATA(${teVar}) = VALUE ${st}(`);
      nonEmpty.forEach(([fk, fv], i) => {
        const end = i === nonEmpty.length - 1 ? ' ).' : '';
        declLines.push(`  ${fk.toLowerCase().padEnd(18)} = '${String(fv).replace(/'/g, "''")}'${end}`);
      });
      declLines.push(
        `CLEAR ls_extensionin.`,
        `ls_extensionin-structure = '${ext.structure.trim().toUpperCase()}'.`,
        `cl_abap_container_utilities=>fill_container_c( EXPORTING im_value = ${teVar} IMPORTING ex_container = ls_extensionin+30 ).`,
        `APPEND ls_extensionin TO lt_extensionin.`,
      );
      if (ext.autoX && ext.xStructure) {
        const xVar = `ls_tex${suffix}`;
        declLines.push(`DATA(${xVar}) = VALUE ${ext.xStructure.trim().toLowerCase()}(`);
        nonEmpty.forEach(([fk, fv], i) => {
          const end = i === nonEmpty.length - 1 ? ' ).' : '';
          const isKey = /^(PO_NUMBER|PO_ITEM|PREQ_ITEM|MATERIAL|PLANT|STGE_LOC|VBELN|POSNR|SERIAL_NO)$/i.test(fk);
          const vLit = isKey ? `'${String(fv).replace(/'/g, "''")}'` : `'X'`;
          declLines.push(`  ${fk.toLowerCase().padEnd(18)} = ${vLit}${end}`);
        });
        declLines.push(
          `CLEAR ls_extensionin.`,
          `ls_extensionin-structure = '${ext.xStructure.trim().toUpperCase()}'.`,
          `cl_abap_container_utilities=>fill_container_c( EXPORTING im_value = ${xVar} IMPORTING ex_container = ls_extensionin+30 ).`,
          `APPEND ls_extensionin TO lt_extensionin.`,
        );
      }
    });
    tableArgs.push(`    ${'EXTENSIONIN'.padEnd(20)} = lt_extensionin`);
  }

  for (const [rawKey, rows] of Object.entries(input.tables)) {
    const tName = rawKey.trim().toUpperCase();
    if (hasStructuredExt && (tName === 'EXTENSIONIN' || tName === 'EXTENSION2')) continue;
    if (!Array.isArray(rows) || rows.length === 0) continue;
    const ddType = typeMap.get(tName) || 'bapimepoitem';
    const tVar = `lt_${tName.toLowerCase().slice(0, 22)}`;
    declLines.push(`DATA ${tVar} TYPE STANDARD TABLE OF ${ddType}.`);
    declLines.push(`${tVar} = VALUE #(`);
    for (const r of rows) {
      const entries = Object.entries(r).filter(([, fv]) => fv !== undefined && fv !== null && String(fv).trim() !== '');
      if (entries.length === 0) continue;
      const body = entries
        .map(([fk, fv]) => `${fk.toLowerCase()} = '${String(fv).replace(/'/g, "''")}'`)
        .join(' ');
      declLines.push(`  ( ${body} )`);
    }
    declLines.push(').');
    tableArgs.push(`    ${tName.padEnd(20)} = ${tVar}`);
  }

  const retParam = input.inspect?.returnParam || 'RETURN';
  const retIsExport = input.inspect?.returnParamType === 'E';
  const retVar = retIsExport ? 'ls_return' : 'lt_return';
  if (retIsExport) {
    declLines.push(`DATA ${retVar} TYPE bapiret2.`);
  } else {
    declLines.push(`DATA ${retVar} TYPE STANDARD TABLE OF bapiret2.`);
    if (!tableArgs.some((l) => l.trim().startsWith(`${retParam} `))) {
      tableArgs.push(`    ${retParam.padEnd(20)} = ${retVar}`);
    }
  }

  const callLines: string[] = ['', `CALL FUNCTION '${fn}'`];
  if (exportingArgs.length > 0) {
    callLines.push('  EXPORTING', ...exportingArgs);
  }
  if (retIsExport) {
    callLines.push('  IMPORTING', `    ${retParam.padEnd(20)} = ${retVar}`);
  }
  if (tableArgs.length > 0) {
    callLines.push('  TABLES', ...tableArgs);
  }
  callLines[callLines.length - 1] += '.';

  const commitLines: string[] = [''];
  if (!input.testRun && (input.commit || input.inspect?.requiresCommit)) {
    if (retIsExport) {
      commitLines.push(`IF ${retVar}-type NA 'EAX'.`);
    } else {
      commitLines.push(`IF NOT line_exists( ${retVar}[ type = 'E' ] ) AND NOT line_exists( ${retVar}[ type = 'A' ] ).`);
    }
    commitLines.push(
      `  CALL FUNCTION 'BAPI_TRANSACTION_COMMIT'`,
      `    EXPORTING`,
      `      wait = abap_true.`,
      `ELSE.`,
      `  CALL FUNCTION 'BAPI_TRANSACTION_ROLLBACK'.`,
      `ENDIF.`,
    );
  }

  return [...declLines, ...callLines, ...commitLines].join('\n');
}
