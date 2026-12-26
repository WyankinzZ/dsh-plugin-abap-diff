import { padSapAlphaValue } from './sap-business-guards.ts';
import type { SapDocPanoramaType, SapFunctionExecuteResult } from './types.ts';

export type BizSandboxScenario = 'po_create' | 'goods_mvt' | 'pr_create' | 'mat_extend' | 'custom';

export interface SandboxPoHeader {
  compCode: string;
  docType: string;
  vendor: string;
  purchOrg: string;
  purGroup: string;
  currency: string;
  docDate: string;
}

export interface SandboxPoItem {
  id: string;
  itemNo: string;
  material: string;
  plant: string;
  stgeLoc: string;
  quantity: string;
  unit: string;
  netPrice: string;
}

export interface SandboxMigoHeader {
  moveType: '101' | '561' | '201' | '311';
  pstngDate: string;
  docDate: string;
  headerTxt: string;
  refPo: string;
  costCenter: string;
}

export interface SandboxMigoItem {
  id: string;
  material: string;
  plant: string;
  stgeLoc: string;
  quantity: string;
  unit: string;
  poItem: string;
  moveStloc: string;
}

export interface SandboxPrHeader {
  docType: string;
  headerNote: string;
}

export interface SandboxPrItem {
  id: string;
  itemNo: string;
  material: string;
  plant: string;
  purGroup: string;
  quantity: string;
  unit: string;
  delivDate: string;
  price: string;
}

export interface SandboxMatForm {
  material: string;
  indSector: string;
  matlType: string;
  description: string;
  baseUom: string;
  matlGroup: string;
  plant: string;
  stgeLoc: string;
  mrpType: string;
  purGroup: string;
}

export interface CompiledSandboxBapiCall {
  functionName: string;
  params: Record<string, unknown>;
  tables: Record<string, Array<Record<string, unknown>>>;
  summary: string;
}

function todaySapDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

function cleanSapDate(raw: string | undefined): string {
  const digits = String(raw ?? '').replace(/[^0-9]/g, '');
  return digits.length === 8 ? digits : todaySapDate();
}

function buildXFlags(obj: Record<string, unknown>, extra: Record<string, unknown> = {}): Record<string, unknown> {
  const out: Record<string, unknown> = { ...extra };
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      out[k] = 'X';
    }
  }
  return out;
}

function padItemNo(raw: string | undefined, idx: number): string {
  const digits = String(raw ?? '').replace(/\D/g, '');
  const n = digits ? Number(digits) : (idx + 1) * 10;
  return String(Number.isFinite(n) && n > 0 ? n : (idx + 1) * 10).padStart(5, '0');
}

export function compilePoCreateBapi(
  header: SandboxPoHeader,
  items: SandboxPoItem[],
): CompiledSandboxBapiCall {
  const poHeader: Record<string, unknown> = {};
  if (header.compCode.trim()) poHeader.COMP_CODE = header.compCode.trim().toUpperCase();
  if (header.docType.trim()) poHeader.DOC_TYPE = header.docType.trim().toUpperCase();
  if (header.vendor.trim()) {
    poHeader.VENDOR = padSapAlphaValue(header.vendor.trim(), { fieldName: 'LIFNR' });
  }
  if (header.purchOrg.trim()) poHeader.PURCH_ORG = header.purchOrg.trim().toUpperCase();
  if (header.purGroup.trim()) poHeader.PUR_GROUP = header.purGroup.trim().toUpperCase();
  if (header.currency.trim()) poHeader.CURRENCY = header.currency.trim().toUpperCase();
  if (header.docDate.trim()) poHeader.DOC_DATE = cleanSapDate(header.docDate);

  const poItems: Array<Record<string, unknown>> = [];
  const poItemXs: Array<Record<string, unknown>> = [];

  items
    .filter((it) => it.material.trim() || it.plant.trim())
    .forEach((it, idx) => {
      const poItem = padItemNo(it.itemNo, idx);
      const row: Record<string, unknown> = { PO_ITEM: poItem };
      if (it.material.trim()) {
        row.MATERIAL = padSapAlphaValue(it.material.trim().toUpperCase(), { fieldName: 'MATNR' });
      }
      if (it.plant.trim()) row.PLANT = it.plant.trim().toUpperCase();
      if (it.stgeLoc.trim()) row.STGE_LOC = it.stgeLoc.trim().toUpperCase();
      if (it.quantity.trim()) row.QUANTITY = Number(it.quantity) || it.quantity.trim();
      if (it.unit.trim()) row.PO_UNIT = it.unit.trim().toUpperCase();
      if (it.netPrice.trim()) row.NET_PRICE = Number(it.netPrice) || it.netPrice.trim();
      poItems.push(row);

      const xRow = buildXFlags(row, { PO_ITEM: poItem, PO_ITEMX: 'X' });
      poItemXs.push(xRow);
    });

  return {
    functionName: 'BAPI_PO_CREATE1',
    params: {
      POHEADER: poHeader,
      POHEADERX: buildXFlags(poHeader),
    },
    tables: {
      POITEM: poItems,
      POITEMX: poItemXs,
    },
    summary: `新建采购订单 (${header.compCode || '-'} / 供应商 ${header.vendor || '-'} / ${poItems.length} 行)`,
  };
}

export function compileGoodsMvtBapi(
  header: SandboxMigoHeader,
  items: SandboxMigoItem[],
): CompiledSandboxBapiCall {
  const gmCodeMap: Record<SandboxMigoHeader['moveType'], string> = {
    '101': '01',
    '561': '05',
    '201': '03',
    '311': '04',
  };
  const gmHeader: Record<string, unknown> = {
    PSTNG_DATE: cleanSapDate(header.pstngDate),
    DOC_DATE: cleanSapDate(header.docDate || header.pstngDate),
    ...(header.headerTxt.trim() ? { HEADER_TXT: header.headerTxt.trim() } : {}),
  };
  const gmCode = { GM_CODE: gmCodeMap[header.moveType] || '01' };

  const gmItems: Array<Record<string, unknown>> = [];
  items
    .filter((it) => it.material.trim() || header.refPo.trim())
    .forEach((it, idx) => {
      const row: Record<string, unknown> = {
        MOVE_TYPE: header.moveType,
      };
      if (it.material.trim()) {
        row.MATERIAL = padSapAlphaValue(it.material.trim().toUpperCase(), { fieldName: 'MATNR' });
      }
      if (it.plant.trim()) row.PLANT = it.plant.trim().toUpperCase();
      if (it.stgeLoc.trim()) row.STGE_LOC = it.stgeLoc.trim().toUpperCase();
      if (it.quantity.trim()) row.ENTRY_QNT = Number(it.quantity) || it.quantity.trim();
      if (it.unit.trim()) row.ENTRY_UOM = it.unit.trim().toUpperCase();

      if (header.moveType === '101' && header.refPo.trim()) {
        row.PO_NUMBER = padSapAlphaValue(header.refPo.trim(), { fieldName: 'EBELN' });
        row.PO_ITEM = padItemNo(it.poItem, idx);
        row.MVT_IND = 'B';
      } else if (header.moveType === '201' && header.costCenter.trim()) {
        row.COSTCENTER = padSapAlphaValue(header.costCenter.trim(), { fieldName: 'KOSTL' });
      } else if (header.moveType === '311' && it.moveStloc.trim()) {
        row.MOVE_STLOC = it.moveStloc.trim().toUpperCase();
      }
      gmItems.push(row);
    });

  return {
    functionName: 'BAPI_GOODSMVT_CREATE',
    params: {
      GOODSMVT_HEADER: gmHeader,
      GOODSMVT_CODE: gmCode,
    },
    tables: {
      GOODSMVT_ITEM: gmItems,
    },
    summary: `物料移动 ${header.moveType} (${gmItems.length} 行${header.refPo ? ` · PO ${header.refPo}` : ''})`,
  };
}

export function compilePrCreateBapi(
  header: SandboxPrHeader,
  items: SandboxPrItem[],
): CompiledSandboxBapiCall {
  const prHeader: Record<string, unknown> = {
    PR_TYPE: (header.docType || 'NB').trim().toUpperCase(),
  };
  const prItems: Array<Record<string, unknown>> = [];
  const prItemXs: Array<Record<string, unknown>> = [];

  items
    .filter((it) => it.material.trim() || it.plant.trim())
    .forEach((it, idx) => {
      const preqItem = padItemNo(it.itemNo, idx);
      const row: Record<string, unknown> = { PREQ_ITEM: preqItem };
      if (it.material.trim()) {
        row.MATERIAL = padSapAlphaValue(it.material.trim().toUpperCase(), { fieldName: 'MATNR' });
      }
      if (it.plant.trim()) row.PLANT = it.plant.trim().toUpperCase();
      if (it.purGroup.trim()) row.PUR_GROUP = it.purGroup.trim().toUpperCase();
      if (it.quantity.trim()) row.QUANTITY = Number(it.quantity) || it.quantity.trim();
      if (it.unit.trim()) row.UNIT = it.unit.trim().toUpperCase();
      if (it.delivDate.trim()) row.DELIV_DATE = cleanSapDate(it.delivDate);
      if (it.price.trim()) row.PREQ_PRICE = Number(it.price) || it.price.trim();
      prItems.push(row);
      prItemXs.push(buildXFlags(row, { PREQ_ITEM: preqItem, PREQ_ITEMX: 'X' }));
    });

  return {
    functionName: 'BAPI_PR_CREATE',
    params: {
      PRHEADER: prHeader,
      PRHEADERX: buildXFlags(prHeader),
    },
    tables: {
      PRITEM: prItems,
      PRITEMX: prItemXs,
    },
    summary: `新建采购申请 (${prHeader.PR_TYPE} / ${prItems.length} 行)`,
  };
}

export function compileMaterialSaveBapi(form: SandboxMatForm): CompiledSandboxBapiCall {
  const matnr = form.material.trim()
    ? padSapAlphaValue(form.material.trim().toUpperCase(), { fieldName: 'MATNR' })
    : '';
  const hasPlant = Boolean(form.plant.trim());
  const hasStloc = Boolean(form.stgeLoc.trim());

  const headData: Record<string, unknown> = {
    MATERIAL: matnr,
    IND_SECTOR: (form.indSector || 'M').trim().toUpperCase(),
    MATL_TYPE: (form.matlType || 'ROH').trim().toUpperCase(),
    BASIC_VIEW: 'X',
    ...(hasPlant ? { PURCHASE_VIEW: 'X', MRP_VIEW: 'X' } : {}),
    ...(hasPlant && hasStloc ? { STORAGE_VIEW: 'X' } : {}),
  };

  const clientData: Record<string, unknown> = {};
  if (form.baseUom.trim()) clientData.BASE_UOM = form.baseUom.trim().toUpperCase();
  if (form.matlGroup.trim()) clientData.MATL_GROUP = form.matlGroup.trim().toUpperCase();

  const plantData: Record<string, unknown> = {};
  if (hasPlant) {
    plantData.PLANT = form.plant.trim().toUpperCase();
    if (form.mrpType.trim()) plantData.MRP_TYPE = form.mrpType.trim().toUpperCase();
    if (form.purGroup.trim()) plantData.PUR_GROUP = form.purGroup.trim().toUpperCase();
  }

  const stlocData: Record<string, unknown> = {};
  if (hasPlant && hasStloc) {
    stlocData.PLANT = form.plant.trim().toUpperCase();
    stlocData.STGE_LOC = form.stgeLoc.trim().toUpperCase();
  }

  const params: Record<string, unknown> = {
    HEADDATA: headData,
    ...(Object.keys(clientData).length > 0
      ? { CLIENTDATA: clientData, CLIENTDATAX: buildXFlags(clientData) }
      : {}),
    ...(hasPlant
      ? { PLANTDATA: plantData, PLANTDATAX: buildXFlags(plantData, { PLANT: plantData.PLANT }) }
      : {}),
    ...(hasPlant && hasStloc
      ? {
          STORAGELOCATIONDATA: stlocData,
          STORAGELOCATIONDATAX: { PLANT: stlocData.PLANT, STGE_LOC: stlocData.STGE_LOC },
        }
      : {}),
  };

  const tables: Record<string, Array<Record<string, unknown>>> = {};
  if (form.description.trim()) {
    tables.MATERIALDESCRIPTION = [
      { LANGU: '1', LANGU_ISO: 'ZH', MATL_DESC: form.description.trim() },
    ];
  }

  return {
    functionName: 'BAPI_MATERIAL_SAVEDATA',
    params,
    tables,
    summary: `维护物料主数据 (${form.material || '新物料'}${hasPlant ? ` · 工厂 ${form.plant}` : ''})`,
  };
}

/**
 * Extracts newly created SAP document number from BAPI execution result so users
 * can click straight into 单据全景 to inspect their newly created test document!
 */
export function extractCreatedDocFromResult(
  res: SapFunctionExecuteResult,
  scenario: BizSandboxScenario,
): { docType: SapDocPanoramaType; docNumber: string } | null {
  const hay = [
    ...res.returnMessages.map((m) => m.message),
    res.rawText,
  ].join('\n');

  const tryMatch = (re: RegExp, docType: SapDocPanoramaType) => {
    const m = re.exec(hay);
    return m?.[1] ? { docType, docNumber: m[1].trim() } : null;
  };

  if (scenario === 'po_create' || res.functionName === 'BAPI_PO_CREATE1') {
    return (
      tryMatch(/"EXPPURCHASEORDER"\s*:\s*"(\d{8,12})"/i, 'PO') ||
      tryMatch(/(?:采购订单|PO|Purchase\s*Order)\s*[:：#]?\s*(\d{8,12})/i, 'PO')
    );
  }
  if (scenario === 'goods_mvt' || res.functionName === 'BAPI_GOODSMVT_CREATE') {
    return (
      tryMatch(/"MATERIALDOCUMENT"\s*:\s*"(\d{8,12})"/i, 'MATDOC') ||
      tryMatch(/(?:物料凭证|Material\s*Document)\s*[:：#]?\s*(\d{8,12})/i, 'MATDOC')
    );
  }
  return null;
}
