import { analyzeInterfacePayloadXray } from '../shared/sap-interface-xray.ts';
import type {
  SapBapiInspectResult,
  SapFunctionExecuteResult,
  SapInterfaceLogRowItem,
  SapInterfaceXrayResult,
} from '../shared/types.ts';

export interface InterfaceXrayDemoScenario {
  id: string;
  label: string;
  functionName: string;
  functionTitle: string;
  logTableName: string;
  inspect: SapBapiInspectResult;
  sourceText: string;
  logRows: SapInterfaceLogRowItem[];
  liveDbByLogId: Record<string, Record<string, Array<Record<string, unknown>>>>;
  simulateReplay: (logId: string, payloadText: string) => SapFunctionExecuteResult;
}

const DEMO_ZFN_BP_MAINTAIN_SOURCE = `FUNCTION zfn_bp_maintain.
*"----------------------------------------------------------------------
*"*"本地接口：
*"  IMPORTING
*"     VALUE(IS_PARTNER) TYPE  ZMDGS_BP_INBOUND
*"  EXPORTING
*"     VALUE(EV_PARTNER) TYPE  BU_PARTNER
*"     VALUE(EV_TYPE) TYPE  BAPI_MTYPE
*"     VALUE(EV_MSG) TYPE  BAPI_MSG
*"----------------------------------------------------------------------
  IF is_partner-idnumber IS INITIAL.
    ev_type = 'E'.
    ev_msg  = '统一社会信用代码不能为空'.
    RETURN.
  ENDIF.

  is_partner-bpheader = |{ is_partner-bpheader ALPHA = IN WIDTH = 10 }|.

  IF is_partner-maintype = '01'.
    gv_command = 'CUST'.
  ELSE.
    gv_command = 'VEND'.
  ENDIF.

  SELECT SINGLE partner FROM but0id
    WHERE type = @is_partner-idtype
      AND idnumber = @is_partner-idnumber
    INTO @DATA(lv_exist_bp).

  CALL FUNCTION 'CVI_EI_INBOUND_MAIN'
    EXPORTING
      i_data   = lt_cvi_data
    IMPORTING
      e_return = lt_return.

  ls_log-partner  = is_partner-bpheader.
  ls_log-idnumber = is_partner-idnumber.
  MODIFY zmdg_if_log FROM ls_log.
ENDFUNCTION.`;

const DEMO_ZFN_BP_MAINTAIN_INSPECT: SapBapiInspectResult = {
  serverName: 'demo',
  functionName: 'ZFN_BP_MAINTAIN',
  description: 'OA/MDG 客商主数据入站同步接口',
  isBapi: false,
  supportsTestRun: true,
  requiresCommit: false,
  exportDocParams: ['EV_PARTNER'],
  xPairs: [],
  params: [
    {
      name: 'IS_PARTNER',
      paramType: 'I',
      structure: 'ZMDGS_BP_INBOUND',
      optional: false,
      description: '客商主数据入参结构',
    },
    {
      name: 'EV_PARTNER',
      paramType: 'E',
      structure: 'BU_PARTNER',
      optional: true,
      description: '返回的业务伙伴号',
    },
  ],
  structFields: {
    ZMDGS_BP_INBOUND: [
      { fieldName: 'BPHEADER', dataType: 'CHAR', length: 10, description: '业务伙伴编号' },
      { fieldName: 'MAINTYPE', dataType: 'CHAR', length: 4, description: '伙伴主类型 (01客户/02供应商)' },
      { fieldName: 'IDTYPE', dataType: 'CHAR', length: 6, description: '证件类型 (如 ZID001)' },
      { fieldName: 'IDNUMBER', dataType: 'CHAR', length: 20, description: '统一社会信用代码' },
      { fieldName: 'NAME_ORG1', dataType: 'CHAR', length: 40, description: '客商组织全称' },
      { fieldName: 'BUKRS', dataType: 'CHAR', length: 4, description: '公司代码' },
      { fieldName: 'AKONT', dataType: 'CHAR', length: 10, description: '统驭科目' },
    ],
  },
  fetchedAt: '2026-12-29T10:00:00Z',
};

const DEMO_ZSD_MES_GI_SOURCE = `FUNCTION zsd_mes_gi_post.
*"----------------------------------------------------------------------
*"*"本地接口：
*"  IMPORTING
*"     VALUE(IS_HEAD) TYPE  ZSDS_MES_GI_HEAD
*"  TABLES
*"      IT_ITEMS STRUCTURE  ZSDS_MES_GI_ITEM
*"      ET_RETURN STRUCTURE  BAPIRET2
*"----------------------------------------------------------------------
  IF is_head-vbeln IS INITIAL.
    APPEND VALUE #( type = 'E' message = '交货单号为空' ) TO et_return.
    RETURN.
  ENDIF.

  " 注意：此处漏写 ALPHA = IN 补零即直接查询 LIKP
  SELECT SINGLE vbeln, wadat_ist FROM likp
    WHERE vbeln = @is_head-vbeln
    INTO @DATA(ls_likp).
  IF sy-subrc <> 0.
    APPEND VALUE #( type = 'E' id = 'VL' number = '302' message = '交货单不存在' ) TO et_return.
    RETURN.
  ENDIF.

  CALL FUNCTION 'BAPI_OUTB_DELIVERY_CONFIRM_DEC'
    EXPORTING
      header_data    = ls_bapi_head
      header_control = ls_bapi_ctrl
      delivery       = is_head-vbeln
    TABLES
      item_data      = lt_bapi_item
      return         = et_return.

  ls_zlog-zbtype = is_head-zbtype.
  ls_zlog-vbeln  = is_head-vbeln.
  MODIFY zsdti005_log FROM ls_zlog.
ENDFUNCTION.`;

const DEMO_ZSD_MES_GI_INSPECT: SapBapiInspectResult = {
  serverName: 'demo',
  functionName: 'ZSD_MES_GI_POST',
  description: 'MES 发货过账回传 SAP 接口',
  isBapi: false,
  supportsTestRun: true,
  requiresCommit: true,
  returnParam: 'ET_RETURN',
  returnParamType: 'T',
  exportDocParams: [],
  xPairs: [],
  params: [
    {
      name: 'IS_HEAD',
      paramType: 'I',
      structure: 'ZSDS_MES_GI_HEAD',
      optional: false,
      description: 'MES 发货抬头',
    },
    {
      name: 'IT_ITEMS',
      paramType: 'T',
      structure: 'ZSDS_MES_GI_ITEM',
      optional: false,
      description: 'MES 发货行明细',
    },
  ],
  structFields: {
    ZSDS_MES_GI_HEAD: [
      { fieldName: 'ZBTYPE', dataType: 'CHAR', length: 6, description: '业务类型' },
      { fieldName: 'VBELN', dataType: 'CHAR', length: 10, description: '交货单号' },
      { fieldName: 'BUDAT', dataType: 'DATS', length: 8, description: '过账日期' },
    ],
    ZSDS_MES_GI_ITEM: [
      { fieldName: 'POSNR', dataType: 'NUMC', length: 6, description: '交货行号' },
      { fieldName: 'MATNR', dataType: 'CHAR', length: 18, description: '物料编号' },
      { fieldName: 'CHARG', dataType: 'CHAR', length: 10, description: '批次号' },
      { fieldName: 'LGORT', dataType: 'CHAR', length: 4, description: '库存地点' },
      { fieldName: 'LFIMG', dataType: 'QUAN', length: 13, description: '实发数量' },
      { fieldName: 'VRKME', dataType: 'UNIT', length: 3, description: '销售单位' },
    ],
  },
  fetchedAt: '2026-12-29T10:00:00Z',
};

export const INTERFACE_XRAY_DEMO_SCENARIOS: InterfaceXrayDemoScenario[] = [
  {
    id: 'mdg-bp-sync',
    label: '演示: ZFN_BP_MAINTAIN (OA 客商同步 JSON)',
    functionName: 'ZFN_BP_MAINTAIN',
    functionTitle: 'OA/MDG 客商主数据入站同步接口',
    logTableName: 'ZMDG_IF_LOG',
    inspect: DEMO_ZFN_BP_MAINTAIN_INSPECT,
    sourceText: DEMO_ZFN_BP_MAINTAIN_SOURCE,
    logRows: [
      {
        id: 'LOG-0912',
        timestamp: '2026-12-29 14:22:08',
        bizType: 'BP_VEND',
        docKey: '810082',
        status: 'W',
        message: '客商已落库，但银行账号未生成且名称显示不全',
        functionName: 'ZFN_BP_MAINTAIN',
        payloadText: JSON.stringify(
          {
            partner: {
              bpNo: '810082',
              partnerType: '02',
              idType: 'ZID001',
              creditCode: '91441300712345678X',
              partnerName: 'CSPC Petrochemicals Co., Ltd. Huizhou Dayawan Phase III Polycarbonate Branch',
              companyCode: 'CN01',
              akont: '0022020100',
              bankAcctNo: '4400168009200158821',
            },
          },
          null,
          2,
        ),
        rawRow: {},
      },
      {
        id: 'LOG-0915',
        timestamp: '2026-12-29 15:04:31',
        bizType: 'BP_CUST',
        docKey: '810099',
        status: 'E',
        message: '公司代码视图更新未生效，实库仍为旧公司代码 CN01',
        functionName: 'ZFN_BP_MAINTAIN',
        payloadText: JSON.stringify(
          {
            partner: {
              bpNo: '0000810099',
              partnerType: '01',
              idType: 'ZID001',
              creditCode: '91440101MA59ABCDEF',
              partnerName: '华南特种聚碳制品有限公司',
              companyCode: 'CN02',
              akont: '0011220100',
            },
          },
          null,
          2,
        ),
        rawRow: {},
      },
      {
        id: 'LOG-0918',
        timestamp: '2026-12-29 16:18:45',
        bizType: 'BP_VEND',
        docKey: '0000810120',
        status: 'S',
        message: '业务伙伴 0000810120 创建并扩展成功',
        functionName: 'ZFN_BP_MAINTAIN',
        payloadText: JSON.stringify(
          {
            partner: {
              bpNo: '810120',
              partnerType: '02',
              idType: 'ZID001',
              creditCode: '91310000607412345N',
              partnerName: '上海精密化工阀门设备有限公司',
              companyCode: 'CN01',
              akont: '0022020100',
            },
          },
          null,
          2,
        ),
        rawRow: {},
      },
    ],
    liveDbByLogId: {
      'LOG-0912': {
        BUT000: [
          {
            PARTNER: '0000810082',
            BU_GROUP: '02',
            NAME_ORG1: 'CSPC Petrochemicals Co., Ltd. Huizhou Da',
          },
        ],
        BUT0ID: [{ PARTNER: '0000810082', TYPE: 'ZID001', IDNUMBER: '91441300712345678X' }],
        KNB1: [{ KUNNR: '0000810082', BUKRS: 'CN01', AKONT: '0022020100' }],
      },
      'LOG-0915': {
        BUT000: [{ PARTNER: '0000810099', BU_GROUP: '01', NAME_ORG1: '华南特种聚碳制品有限公司' }],
        BUT0ID: [{ PARTNER: '0000810099', TYPE: 'ZID001', IDNUMBER: '91440101MA59ABCDEF' }],
        KNB1: [{ KUNNR: '0000810099', BUKRS: 'CN01', AKONT: '0011220100' }],
      },
      'LOG-0918': {
        BUT000: [{ PARTNER: '0000810120', BU_GROUP: '02', NAME_ORG1: '上海精密化工阀门设备有限公司' }],
        BUT0ID: [{ PARTNER: '0000810120', TYPE: 'ZID001', IDNUMBER: '91310000607412345N' }],
        KNB1: [{ KUNNR: '0000810120', BUKRS: 'CN01', AKONT: '0022020100' }],
      },
    },
    simulateReplay: (logId) => ({
      serverName: 'demo',
      functionName: 'ZFN_BP_MAINTAIN',
      mode: 'rfc',
      testRun: true,
      committed: false,
      success: logId !== 'LOG-0915',
      durationMs: 148,
      returnMessages:
        logId === 'LOG-0912'
          ? [
              { type: 'S', id: 'ZMDG', number: '001', message: 'TestRun: 业务伙伴 0000810082 校验通过' },
              {
                type: 'W',
                id: 'ZMDG',
                number: '014',
                message: '提示: NAME_ORG1 超出 40 字符已被截断；外部字段 bankAcctNo 未绑定到 ZMDGS_BP_INBOUND',
              },
            ]
          : logId === 'LOG-0915'
            ? [{ type: 'E', id: 'CVI_API', number: '042', message: '业务伙伴 0000810099 在公司代码 CN02 下缺少统驭科目配置' }]
            : [{ type: 'S', id: 'ZMDG', number: '001', message: 'TestRun: 全部字段映射与 CVI 预检通过' }],
      rawText: 'Demo TestRun completed (no DB commit).',
      executedAt: new Date().toISOString(),
    }),
  },
  {
    id: 'mes-gi-xml',
    label: '演示: ZSD_MES_GI_POST (MES 发货过账 XML)',
    functionName: 'ZSD_MES_GI_POST',
    functionTitle: 'MES 发货过账回传 SAP 接口',
    logTableName: 'ZSDTI005_LOG',
    inspect: DEMO_ZSD_MES_GI_INSPECT,
    sourceText: DEMO_ZSD_MES_GI_SOURCE,
    logRows: [
      {
        id: 'MES-5501',
        timestamp: '2026-12-29 17:05:19',
        bizType: 'GI_OUT',
        docKey: '80014520',
        status: 'E',
        message: 'VL 302: 交货单 80014520 不存在，且库位未写入',
        functionName: 'ZSD_MES_GI_POST',
        payloadText: `<MES_DELIVERY_REQ>
  <IS_HEAD>
    <ZBTYPE>GI_OUT</ZBTYPE>
    <VBELN>80014520</VBELN>
    <BUDAT>20261229</BUDAT>
  </IS_HEAD>
  <IT_ITEMS>
    <ITEM>
      <POSNR>000010</POSNR>
      <MATNR>000000000047012500</MATNR>
      <CHARG>B2612A01</CHARG>
      <WAREHOUSE_ZONE>WH02</WAREHOUSE_ZONE>
      <LFIMG>25.500</LFIMG>
      <VRKME>TO</VRKME>
    </ITEM>
  </IT_ITEMS>
</MES_DELIVERY_REQ>`,
        rawRow: {},
      },
      {
        id: 'MES-5504',
        timestamp: '2026-12-29 17:29:02',
        bizType: 'GI_OUT',
        docKey: '0080014520',
        status: 'S',
        message: '交货单 0080014520 过账成功',
        functionName: 'ZSD_MES_GI_POST',
        payloadText: `<MES_DELIVERY_REQ>
  <IS_HEAD>
    <ZBTYPE>GI_OUT</ZBTYPE>
    <VBELN>0080014520</VBELN>
    <BUDAT>20261229</BUDAT>
  </IS_HEAD>
  <IT_ITEMS>
    <ITEM>
      <POSNR>000010</POSNR>
      <MATNR>000000000047012500</MATNR>
      <CHARG>B2612A01</CHARG>
      <LGORT>2010</LGORT>
      <LFIMG>25.500</LFIMG>
      <VRKME>TO</VRKME>
    </ITEM>
  </IT_ITEMS>
</MES_DELIVERY_REQ>`,
        rawRow: {},
      },
    ],
    liveDbByLogId: {
      'MES-5501': {
        LIKP: [{ VBELN: '0080014520', WADAT_IST: '00000000' }],
        LIPS: [
          {
            VBELN: '0080014520',
            POSNR: '000010',
            MATNR: '000000000047012500',
            CHARG: 'B2612A01',
            LGORT: '2000',
            LFIMG: '30.000',
            VRKME: 'TO',
          },
        ],
      },
      'MES-5504': {
        LIKP: [{ VBELN: '0080014520', WADAT_IST: '20261229' }],
        LIPS: [
          {
            VBELN: '0080014520',
            POSNR: '000010',
            MATNR: '000000000047012500',
            CHARG: 'B2612A01',
            LGORT: '2010',
            LFIMG: '25.500',
            VRKME: 'TO',
          },
        ],
      },
    },
    simulateReplay: (logId) => ({
      serverName: 'demo',
      functionName: 'ZSD_MES_GI_POST',
      mode: 'rfc',
      testRun: true,
      committed: false,
      success: logId === 'MES-5504',
      durationMs: 162,
      returnMessages:
        logId === 'MES-5501'
          ? [
              {
                type: 'E',
                id: 'VL',
                number: '302',
                message: "L19 SELECT LIKP 未做 ALPHA = IN 补零，'80014520' 查无记录（实库主键为 '0080014520'）",
              },
            ]
          : [{ type: 'S', id: 'VL', number: '602', message: 'TestRun: 交货单 0080014520 发货过账模拟通过' }],
      rawText: 'Demo TestRun completed (no DB commit).',
      executedAt: new Date().toISOString(),
    }),
  },
];

export function buildDemoInterfaceXrayResult(
  scenario: InterfaceXrayDemoScenario,
  logId: string,
  payloadOverride?: string,
  serverName = 'demo',
): SapInterfaceXrayResult {
  const row = scenario.logRows.find((r) => r.id === logId) ?? scenario.logRows[0];
  const payloadText = payloadOverride ?? row.payloadText;
  const liveDbRows = scenario.liveDbByLogId[row.id] ?? {};
  return analyzeInterfacePayloadXray({
    serverName,
    functionName: scenario.functionName,
    functionTitle: scenario.functionTitle,
    payloadText,
    inspect: scenario.inspect,
    sourceText: scenario.sourceText,
    liveDbRows,
    isDemo: true,
  });
}
