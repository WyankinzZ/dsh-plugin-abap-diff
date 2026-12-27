import {
  compileBapiExtensionInTable,
  diffDbSnapshots,
  generateProductionAbapBapiCode,
  mapHydratedDocToBapiPayload,
  runBapiPreflightCheck,
  synthesizeBapiVerdict,
} from '../shared/sap-bapi-verifier.ts';
import type {
  SapBapiExtensionEntry,
  SapBapiHydrateResult,
  SapBapiInspectResult,
  SapBapiVerifyResult,
} from '../shared/types.ts';

export interface CommonBapiCatalogItem {
  name: string;
  title: string;
  module: 'MM' | 'FI' | 'SD' | 'PP' | 'MD';
  verifyTable: string;
}

export const COMMON_BAPI_CATALOG: CommonBapiCatalogItem[] = [
  { name: 'BAPI_PO_CHANGE', title: '修改采购订单', module: 'MM', verifyTable: 'EKKO' },
  { name: 'BAPI_PO_CREATE1', title: '创建采购订单', module: 'MM', verifyTable: 'EKKO' },
  { name: 'BAPI_PO_RELEASE', title: '审批采购订单', module: 'MM', verifyTable: 'EKKO' },
  { name: 'BAPI_GOODSMVT_CREATE', title: '物料移动过账 (MIGO)', module: 'MM', verifyTable: 'MKPF' },
  { name: 'BAPI_PR_CREATE', title: '创建采购申请', module: 'MM', verifyTable: 'EBAN' },
  { name: 'BAPI_PR_CHANGE', title: '修改采购申请', module: 'MM', verifyTable: 'EBAN' },
  { name: 'BAPI_MATERIAL_SAVEDATA', title: '创建/修改物料主数据', module: 'MD', verifyTable: 'MARA' },
  { name: 'BAPI_ACC_DOCUMENT_POST', title: '财务会计凭证过账', module: 'FI', verifyTable: 'BKPF' },
  { name: 'BAPI_INCOMINGINVOICE_CREATE', title: '采购发票校验 (MIRO)', module: 'MM', verifyTable: 'RBKP' },
  { name: 'BAPI_SALESORDER_CREATEFROMDAT2', title: '创建销售订单', module: 'SD', verifyTable: 'VBAK' },
  { name: 'BAPI_SALESORDER_CHANGE', title: '修改销售订单', module: 'SD', verifyTable: 'VBAK' },
  { name: 'BAPI_OUTB_DELIVERY_CREATE_SLS', title: '创建外向交货单', module: 'SD', verifyTable: 'LIKP' },
];

const DEMO_PO_CHANGE_INSPECT = (serverName: string): SapBapiInspectResult => ({
  serverName: serverName || 'abap-adt-cspc',
  functionName: 'BAPI_PO_CHANGE',
  description: '修改采购订单 (Change Purchase Order)',
  isBapi: true,
  supportsTestRun: true,
  requiresCommit: true,
  supportsExtensionIn: true,
  returnParam: 'RETURN',
  returnParamType: 'T',
  exportDocParams: ['EXPHEADER'],
  xPairs: [
    { dataParam: 'POHEADER', xParam: 'POHEADERX', paramType: 'I' },
    { dataParam: 'POITEM', xParam: 'POITEMX', paramType: 'T' },
  ],
  teStructCandidates: [
    { structure: 'BAPI_TE_MEPOHEADER', xStructure: 'BAPI_TE_MEPOHEADERX', label: 'PO 抬头增强 (CI_EKKODB)', keyFields: ['PO_NUMBER'] },
    { structure: 'BAPI_TE_MEPOITEM', xStructure: 'BAPI_TE_MEPOITEMX', label: 'PO 行项目增强 (CI_EKPODB)', keyFields: ['PO_ITEM'] },
  ],
  hydrateSupported: {
    kind: 'PO',
    label: '参照采购订单',
    placeholder: '采购订单号',
    tableName: 'EKKO',
    keyField: 'EBELN',
  },
  recentDocs: [
    { docNumber: '4500155753', subtitle: 'NB · CN01 · 810082' },
    { docNumber: '4500155754', subtitle: 'NB · CN01 · 810095' },
    { docNumber: '4500155802', subtitle: 'ZNB · CN01 · 810120' },
  ],
  params: [
    { name: 'PURCHASEORDER', paramType: 'I', structure: 'BAPIMEPOHEADER-PO_NUMBER', optional: false, description: '采购凭证号' },
    { name: 'POHEADER', paramType: 'I', structure: 'BAPIMEPOHEADER', optional: true, description: '采购订单抬头数据' },
    { name: 'POHEADERX', paramType: 'I', structure: 'BAPIMEPOHEADERX', optional: true, description: '抬头更新标记 (*X)' },
    { name: 'TESTRUN', paramType: 'I', structure: 'BAPIFLAG-BAPIFLAG', optional: true, description: '模拟运行标记' },
    { name: 'POITEM', paramType: 'T', structure: 'BAPIMEPOITEM', optional: true, description: '采购订单行项目' },
    { name: 'POITEMX', paramType: 'T', structure: 'BAPIMEPOITEMX', optional: true, description: '行项目更新标记 (*X)' },
    { name: 'EXTENSIONIN', paramType: 'T', structure: 'BAPIPAREX', optional: true, description: '客户自定义增强字段' },
    { name: 'RETURN', paramType: 'T', structure: 'BAPIRET2', optional: true, description: '返回消息表' },
  ],
  structFields: {
    BAPIMEPOHEADER: [
      { fieldName: 'COMP_CODE', dataType: 'CHAR', length: 4, description: '公司代码' },
      { fieldName: 'DOC_TYPE', dataType: 'CHAR', length: 4, description: '采购凭证类型' },
      { fieldName: 'VENDOR', dataType: 'CHAR', length: 10, description: '供应商编号' },
      { fieldName: 'PURCH_ORG', dataType: 'CHAR', length: 4, description: '采购组织' },
      { fieldName: 'PUR_GROUP', dataType: 'CHAR', length: 3, description: '采购组' },
      { fieldName: 'CURRENCY', dataType: 'CUKY', length: 5, description: '货币码' },
      { fieldName: 'PMNTTRMS', dataType: 'CHAR', length: 4, description: '付款条件代码' },
      { fieldName: 'OUR_REF', dataType: 'CHAR', length: 12, description: '我方参考号' },
    ],
    BAPIMEPOITEM: [
      { fieldName: 'PO_ITEM', dataType: 'NUMC', length: 5, description: '行项目号', isKey: true },
      { fieldName: 'MATERIAL', dataType: 'CHAR', length: 18, description: '物料号' },
      { fieldName: 'PLANT', dataType: 'CHAR', length: 4, description: '工厂' },
      { fieldName: 'STGE_LOC', dataType: 'CHAR', length: 4, description: '库存地点' },
      { fieldName: 'QUANTITY', dataType: 'QUAN', length: 13, description: '采购订单数量' },
      { fieldName: 'NET_PRICE', dataType: 'CURR', length: 11, description: '净价' },
      { fieldName: 'DELETE_IND', dataType: 'CHAR', length: 1, description: '删除标记' },
    ],
    BAPI_TE_MEPOHEADER: [
      { fieldName: 'PO_NUMBER', dataType: 'CHAR', length: 10, description: '采购凭证号', isKey: true },
      { fieldName: 'ZZ_CONTRACT', dataType: 'CHAR', length: 20, description: '外部框架合同号' },
      { fieldName: 'ZZ_PROJ_CODE', dataType: 'CHAR', length: 12, description: '项目核算代码' },
      { fieldName: 'ZZ_URGENT', dataType: 'CHAR', length: 1, description: '加急标识' },
    ],
    BAPI_TE_MEPOHEADERX: [
      { fieldName: 'PO_NUMBER', dataType: 'CHAR', length: 10, description: '采购凭证号', isKey: true },
      { fieldName: 'ZZ_CONTRACT', dataType: 'CHAR', length: 1, description: '更新标记' },
      { fieldName: 'ZZ_PROJ_CODE', dataType: 'CHAR', length: 1, description: '更新标记' },
      { fieldName: 'ZZ_URGENT', dataType: 'CHAR', length: 1, description: '更新标记' },
    ],
    BAPI_TE_MEPOITEM: [
      { fieldName: 'PO_ITEM', dataType: 'NUMC', length: 5, description: '行项目号', isKey: true },
      { fieldName: 'ZZ_BATCH_NOTE', dataType: 'CHAR', length: 24, description: '质检批次备注' },
      { fieldName: 'ZZ_SPEC_FLAG', dataType: 'CHAR', length: 1, description: '特殊放行标记' },
    ],
    BAPI_TE_MEPOITEMX: [
      { fieldName: 'PO_ITEM', dataType: 'NUMC', length: 5, description: '行项目号', isKey: true },
      { fieldName: 'ZZ_BATCH_NOTE', dataType: 'CHAR', length: 1, description: '更新标记' },
      { fieldName: 'ZZ_SPEC_FLAG', dataType: 'CHAR', length: 1, description: '更新标记' },
    ],
  },
  suggestedVerify: {
    tableName: 'EKKO',
    keyField: 'EBELN',
    docType: 'PO',
    hint: '采购订单抬头 (EKKO)',
  },
  fetchedAt: new Date().toISOString(),
  isDemo: true,
});

const DEMO_PO_CREATE_INSPECT = (serverName: string): SapBapiInspectResult => {
  const base = DEMO_PO_CHANGE_INSPECT(serverName);
  return {
    ...base,
    functionName: 'BAPI_PO_CREATE1',
    description: '创建采购订单 (Create Purchase Order)',
    exportDocParams: ['EXPPURCHASEORDER'],
    params: [
      { name: 'POHEADER', paramType: 'I', structure: 'BAPIMEPOHEADER', optional: false, description: '采购订单抬头数据' },
      { name: 'POHEADERX', paramType: 'I', structure: 'BAPIMEPOHEADERX', optional: true, description: '抬头更新标记 (*X)' },
      { name: 'TESTRUN', paramType: 'I', structure: 'BAPIFLAG-BAPIFLAG', optional: true, description: '模拟运行标记' },
      { name: 'EXPPURCHASEORDER', paramType: 'E', structure: 'BAPIMEPOHEADER-PO_NUMBER', optional: true, description: '生成的采购订单号' },
      { name: 'POITEM', paramType: 'T', structure: 'BAPIMEPOITEM', optional: true, description: '采购订单行项目' },
      { name: 'POITEMX', paramType: 'T', structure: 'BAPIMEPOITEMX', optional: true, description: '行项目更新标记 (*X)' },
      { name: 'EXTENSIONIN', paramType: 'T', structure: 'BAPIPAREX', optional: true, description: '客户自定义增强字段' },
      { name: 'RETURN', paramType: 'T', structure: 'BAPIRET2', optional: true, description: '返回消息表' },
    ],
  };
};

export function buildDemoHydratedDoc(
  serverName: string,
  functionName: string,
  docNumber: string,
): SapBapiHydrateResult {
  const cleanDoc = docNumber.trim().toUpperCase() || '4500155753';
  const demoCatalog: Record<string, { header: Record<string, unknown>; items: Array<Record<string, unknown>> }> = {
    '4500155753': {
      header: {
        EBELN: '4500155753',
        BUKRS: 'CN01',
        BSART: 'NB',
        LIFNR: '0000810082',
        EKORG: 'P001',
        EKGRP: '001',
        WAERS: 'CNY',
        ZTERM: 'NT30',
        UNSEZ: 'REQ-2026-01',
        ZZ_CONTRACT: 'CT-2026-889',
        ZZ_PROJ_CODE: 'PJ-C3PC',
        ZZ_URGENT: 'X',
      },
      items: [
        { EBELP: '00010', MATNR: '000000000047010903', WERKS: 'A050', LGORT: '0001', MENGE: '10', MEINS: 'EA', NETPR: '200.00' },
        { EBELP: '00020', MATNR: '000000000047011208', WERKS: 'A050', LGORT: '0001', MENGE: '5', MEINS: 'EA', NETPR: '480.00' },
      ],
    },
    '4500155754': {
      header: {
        EBELN: '4500155754',
        BUKRS: 'CN01',
        BSART: 'NB',
        LIFNR: '0000810095',
        EKORG: 'P001',
        EKGRP: '002',
        WAERS: 'CNY',
        ZTERM: 'NT60',
        UNSEZ: 'BATCH-Q4',
        ZZ_CONTRACT: 'CT-2026-905',
      },
      items: [
        { EBELP: '00010', MATNR: '000000000047010903', WERKS: 'A050', LGORT: '0002', MENGE: '25', MEINS: 'EA', NETPR: '195.00' },
      ],
    },
  };
  const hit = demoCatalog[cleanDoc] ?? {
    header: { ...demoCatalog['4500155753'].header, EBELN: cleanDoc },
    items: demoCatalog['4500155753'].items,
  };
  const inspect = DEMO_PO_CHANGE_INSPECT(serverName);
  const mapped = mapHydratedDocToBapiPayload({
    functionName,
    sourceKind: 'PO',
    docNumber: cleanDoc,
    headerRow: hit.header,
    itemRows: hit.items,
    teStructFields: inspect.structFields,
  });
  return {
    serverName: serverName || 'abap-adt-cspc',
    functionName: functionName.toUpperCase(),
    sourceKind: 'PO',
    docNumber: cleanDoc,
    ...mapped,
    fetchedAt: new Date().toISOString(),
  };
}

export interface BapiVerifierDemoCase {
  id: string;
  label: string;
  build: (serverName: string) => {
    inspect: SapBapiInspectResult;
    params: Record<string, unknown>;
    tables: Record<string, Array<Record<string, unknown>>>;
    extensionEntries?: SapBapiExtensionEntry[];
    defaultInputMode?: 'wizard' | 'ext' | 'json';
    mode: 'abap' | 'rfc' | 'debug_rfc';
    testRun: boolean;
    commit: boolean;
    autoSyncX: boolean;
    verifyTable: string;
    verifyWhere: string;
    result: SapBapiVerifyResult;
  };
}

export const BAPI_VERIFIER_DEMO_CASES: BapiVerifierDemoCase[] = [
  {
    id: 'silent-missing-x',
    label: '漏传 *X',
    build: (serverName) => {
      const srv = serverName || 'abap-adt-cspc';
      const inspect = DEMO_PO_CHANGE_INSPECT(srv);
      const params = {
        PURCHASEORDER: '4500155753',
        POHEADER: {
          PUR_GROUP: '002',
          OUR_REF: 'REF-2026-01',
        },
        POHEADERX: {},
      };
      const tables = {};
      const preflightIssues = runBapiPreflightCheck({
        functionName: 'BAPI_PO_CHANGE',
        inspect,
        params,
        tables,
        mode: 'abap',
        testRun: false,
        commit: true,
      });
      const beforeRow = { EBELN: '4500155753', BUKRS: 'CN01', EKGRP: '001', WAERS: 'CNY', UNSEZ: '' };
      const afterRow = { ...beforeRow }; // Unchanged because POHEADERX was empty!
      const dbProof = diffDbSnapshots(
        'EKKO',
        "EBELN = '4500155753'",
        [beforeRow],
        [afterRow],
        { EBELN: '采购订单', BUKRS: '公司代码', EKGRP: '采购组', WAERS: '币别', UNSEZ: '我方参考号' },
      );
      const returnMessages = [
        { type: 'S', id: '06', number: '022', message: '未做任何更改 (No data changed)' },
      ];
      const verdict = synthesizeBapiVerdict({
        functionName: 'BAPI_PO_CHANGE',
        testRun: false,
        commit: true,
        mode: 'abap',
        returnMessages,
        preflightIssues,
        dbProof,
        sm13Failures: [],
      });
      return {
        inspect,
        params,
        tables,
        mode: 'abap',
        testRun: false,
        commit: true,
        autoSyncX: false,
        verifyTable: 'EKKO',
        verifyWhere: "EBELN = '4500155753'",
        result: {
          serverName: srv,
          functionName: 'BAPI_PO_CHANGE',
          mode: 'abap',
          testRun: false,
          commit: true,
          verdict,
          preflightIssues,
          returnMessages,
          dbProof,
          sm13Failures: [],
          stepsLog: [
            { step: '入参预检', status: 'err', summary: '发现 1 项风险提示（漏传 POHEADERX）', durationMs: 4 },
            { step: '执行前快照', status: 'ok', summary: 'EKKO 命中 1 行 (EKGRP=001)', durationMs: 62 },
            { step: '执行 BAPI', status: 'ok', summary: '返回 S 消息 (0 报错)', durationMs: 214 },
            { step: '落库与 SM13 核验', status: 'warn', summary: 'EKKO 无任何字段变化', durationMs: 71 },
          ],
          abapSnippet: generateProductionAbapBapiCode({
            functionName: 'BAPI_PO_CHANGE',
            params,
            tables,
            inspect,
            testRun: false,
            commit: true,
          }),
          durationMs: 351,
          executedAt: new Date().toISOString(),
          isDemo: true,
        },
      };
    },
  },
  {
    id: 'silent-no-commit',
    label: '漏调 COMMIT',
    build: (serverName) => {
      const srv = serverName || 'abap-adt-cspc';
      const inspect = DEMO_PO_CREATE_INSPECT(srv);
      const params = {
        POHEADER: {
          COMP_CODE: 'CN01',
          DOC_TYPE: 'NB',
          VENDOR: '0000810082',
          PURCH_ORG: 'P001',
          PUR_GROUP: '001',
          CURRENCY: 'CNY',
        },
        POHEADERX: {
          COMP_CODE: 'X',
          DOC_TYPE: 'X',
          VENDOR: 'X',
          PURCH_ORG: 'X',
          PUR_GROUP: 'X',
          CURRENCY: 'X',
        },
      };
      const tables = {
        POITEM: [{ PO_ITEM: '00010', MATERIAL: '000000000047010903', PLANT: 'A050', QUANTITY: '10', NET_PRICE: '200' }],
        POITEMX: [{ PO_ITEM: '00010', PO_ITEMX: 'X', MATERIAL: 'X', PLANT: 'X', QUANTITY: 'X', NET_PRICE: 'X' }],
      };
      const preflightIssues = runBapiPreflightCheck({
        functionName: 'BAPI_PO_CREATE1',
        inspect,
        params,
        tables,
        mode: 'rfc',
        testRun: false,
        commit: false,
      });
      const dbProof = diffDbSnapshots('EKKO', "EBELN = '4500155901'", [], []);
      const returnMessages = [
        { type: 'S', id: '06', number: '017', message: '标准采购订单在编号 4500155901 下被创建' },
      ];
      const verdict = synthesizeBapiVerdict({
        functionName: 'BAPI_PO_CREATE1',
        testRun: false,
        commit: false,
        mode: 'rfc',
        returnMessages,
        preflightIssues,
        dbProof,
        sm13Failures: [],
      });
      return {
        inspect,
        params,
        tables,
        mode: 'rfc',
        testRun: false,
        commit: false,
        autoSyncX: true,
        verifyTable: 'EKKO',
        verifyWhere: "EBELN = '4500155901'",
        result: {
          serverName: srv,
          functionName: 'BAPI_PO_CREATE1',
          mode: 'rfc',
          testRun: false,
          commit: false,
          verdict,
          preflightIssues,
          returnMessages,
          dbProof,
          sm13Failures: [],
          stepsLog: [
            { step: '入参预检', status: 'err', summary: '未启用 BAPI_TRANSACTION_COMMIT', durationMs: 3 },
            { step: '执行前快照', status: 'ok', summary: 'EKKO 命中 0 行', durationMs: 48 },
            { step: '执行 BAPI', status: 'ok', summary: '返回单号 4500155901', durationMs: 318 },
            { step: '落库与 SM13 核验', status: 'warn', summary: 'EKKO 查无 4500155901（已隐式回滚）', durationMs: 56 },
          ],
          abapSnippet: generateProductionAbapBapiCode({
            functionName: 'BAPI_PO_CREATE1',
            params,
            tables,
            inspect,
            testRun: false,
            commit: true,
          }),
          durationMs: 425,
          executedAt: new Date().toISOString(),
          isDemo: true,
        },
      };
    },
  },
  {
    id: 'verified-write',
    label: '正常落库',
    build: (serverName) => {
      const srv = serverName || 'abap-adt-cspc';
      const inspect = DEMO_PO_CHANGE_INSPECT(srv);
      const params = {
        PURCHASEORDER: '4500155753',
        POHEADER: {
          PUR_GROUP: '002',
          OUR_REF: 'REF-2026-01',
        },
        POHEADERX: {
          PUR_GROUP: 'X',
          OUR_REF: 'X',
        },
      };
      const tables = {};
      const preflightIssues = runBapiPreflightCheck({
        functionName: 'BAPI_PO_CHANGE',
        inspect,
        params,
        tables,
        mode: 'abap',
        testRun: false,
        commit: true,
      });
      const beforeRow = { EBELN: '4500155753', BUKRS: 'CN01', EKGRP: '001', WAERS: 'CNY', UNSEZ: '' };
      const afterRow = { EBELN: '4500155753', BUKRS: 'CN01', EKGRP: '002', WAERS: 'CNY', UNSEZ: 'REF-2026-01' };
      const dbProof = diffDbSnapshots(
        'EKKO',
        "EBELN = '4500155753'",
        [beforeRow],
        [afterRow],
        { EBELN: '采购订单', BUKRS: '公司代码', EKGRP: '采购组', WAERS: '币别', UNSEZ: '我方参考号' },
      );
      const returnMessages = [
        { type: 'S', id: '06', number: '023', message: '标准采购订单 4500155753 已更改' },
      ];
      const verdict = synthesizeBapiVerdict({
        functionName: 'BAPI_PO_CHANGE',
        testRun: false,
        commit: true,
        mode: 'abap',
        returnMessages,
        preflightIssues,
        dbProof,
        sm13Failures: [],
        createdDoc: { docType: 'PO', docNumber: '4500155753' },
      });
      return {
        inspect,
        params,
        tables,
        mode: 'abap',
        testRun: false,
        commit: true,
        autoSyncX: true,
        verifyTable: 'EKKO',
        verifyWhere: "EBELN = '4500155753'",
        result: {
          serverName: srv,
          functionName: 'BAPI_PO_CHANGE',
          mode: 'abap',
          testRun: false,
          commit: true,
          verdict,
          preflightIssues,
          returnMessages,
          dbProof,
          sm13Failures: [],
          stepsLog: [
            { step: '入参预检', status: 'ok', summary: '无 *X / COMMIT / 前导零隐患', durationMs: 3 },
            { step: '执行前快照', status: 'ok', summary: 'EKKO 命中 1 行 (EKGRP=001)', durationMs: 55 },
            { step: '执行 BAPI', status: 'ok', summary: '同 LUW 提交完成 (238ms)', durationMs: 238 },
            { step: '落库与 SM13 核验', status: 'ok', summary: 'EKKO 已证实落库变更 (2 字段)', durationMs: 64 },
          ],
          abapSnippet: generateProductionAbapBapiCode({
            functionName: 'BAPI_PO_CHANGE',
            params,
            tables,
            inspect,
            testRun: false,
            commit: true,
          }),
          durationMs: 360,
          executedAt: new Date().toISOString(),
          isDemo: true,
        },
      };
    },
  },
  {
    id: 'extensionin-zfield',
    label: '增强字段',
    build: (serverName) => {
      const srv = serverName || 'abap-adt-cspc';
      const inspect = DEMO_PO_CHANGE_INSPECT(srv);
      const extensionEntries: SapBapiExtensionEntry[] = [
        {
          id: 'ext-demo-1',
          structure: 'BAPI_TE_MEPOHEADER',
          xStructure: 'BAPI_TE_MEPOHEADERX',
          autoX: true,
          values: {
            PO_NUMBER: '4500155753',
            ZZ_CONTRACT: 'CT-2026-889',
            ZZ_PROJ_CODE: 'PJ-C3PC',
            ZZ_URGENT: 'X',
          },
        },
      ];
      const compiled = compileBapiExtensionInTable(
        extensionEntries,
        inspect.structFields,
        inspect.teStructCandidates ?? [],
      );
      const params = {
        PURCHASEORDER: '4500155753',
      };
      const tables = {
        EXTENSIONIN: compiled.rows,
      };
      const preflightIssues = runBapiPreflightCheck({
        functionName: 'BAPI_PO_CHANGE',
        inspect,
        params,
        tables,
        mode: 'abap',
        testRun: false,
        commit: true,
      });
      const beforeRow = {
        EBELN: '4500155753',
        BUKRS: 'CN01',
        ZZ_CONTRACT: '',
        ZZ_PROJ_CODE: '',
        ZZ_URGENT: '',
      };
      const afterRow = {
        EBELN: '4500155753',
        BUKRS: 'CN01',
        ZZ_CONTRACT: 'CT-2026-889',
        ZZ_PROJ_CODE: 'PJ-C3PC',
        ZZ_URGENT: 'X',
      };
      const dbProof = diffDbSnapshots(
        'EKKO',
        "EBELN = '4500155753'",
        [beforeRow],
        [afterRow],
        {
          EBELN: '采购订单',
          BUKRS: '公司代码',
          ZZ_CONTRACT: '外部框架合同号',
          ZZ_PROJ_CODE: '项目核算代码',
          ZZ_URGENT: '加急标识',
        },
      );
      const returnMessages = [
        { type: 'S', id: '06', number: '023', message: '标准采购订单 4500155753 已更改（CI_EKKODB 增强已写入）' },
      ];
      const verdict = synthesizeBapiVerdict({
        functionName: 'BAPI_PO_CHANGE',
        testRun: false,
        commit: true,
        mode: 'abap',
        returnMessages,
        preflightIssues,
        dbProof,
        sm13Failures: [],
        createdDoc: { docType: 'PO', docNumber: '4500155753' },
      });
      return {
        inspect,
        params,
        tables,
        extensionEntries,
        defaultInputMode: 'ext',
        mode: 'abap',
        testRun: false,
        commit: true,
        autoSyncX: true,
        verifyTable: 'EKKO',
        verifyWhere: "EBELN = '4500155753'",
        result: {
          serverName: srv,
          functionName: 'BAPI_PO_CHANGE',
          mode: 'abap',
          testRun: false,
          commit: true,
          verdict,
          preflightIssues,
          returnMessages,
          dbProof,
          sm13Failures: [],
          stepsLog: [
            { step: '入参预检', status: 'ok', summary: 'EXTENSIONIN 字节对齐 + *X 配套正常', durationMs: 3 },
            { step: '执行前快照', status: 'ok', summary: 'EKKO 命中 1 行 (ZZ_CONTRACT 为空)', durationMs: 52 },
            { step: '执行 BAPI', status: 'ok', summary: '同 LUW 提交完成 (260ms)', durationMs: 260 },
            { step: '落库与 SM13 核验', status: 'ok', summary: 'EKKO 3 个 Z 字段实测落盘', durationMs: 59 },
          ],
          abapSnippet: generateProductionAbapBapiCode({
            functionName: 'BAPI_PO_CHANGE',
            params,
            tables,
            inspect,
            extensionEntries,
            testRun: false,
            commit: true,
          }),
          durationMs: 374,
          executedAt: new Date().toISOString(),
          isDemo: true,
        },
      };
    },
  },
];
