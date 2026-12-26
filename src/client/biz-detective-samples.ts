import type { SapErrorDetectiveResult } from '../shared/types.ts';

export interface CommonSapErrorPreset {
  code: string;
  title: string;
  module: 'MM' | 'FI' | 'SD' | 'CO';
  messageText: string;
}

export const COMMON_SAP_ERROR_PRESETS: CommonSapErrorPreset[] = [
  { code: 'M7 053', title: '物料过账期间未开放', module: 'MM', messageText: 'M7 053 仅在公司代码中允许过账期间' },
  { code: 'F5 201', title: '财务记账期间未开放', module: 'FI', messageText: 'F5 201 过账期间未打开' },
  { code: 'M7 021', title: '非限制使用库存不足', module: 'MM', messageText: 'M7 021 欠缺非限制使用库存' },
  { code: 'ME 083', title: '采购订单数量或交货容差超限', module: 'MM', messageText: 'ME 083 输入采购订单字段或容差检查' },
  { code: 'M8 082', title: '发票数量大于已收货数量', module: 'MM', messageText: 'M8 082 发票数量大于收货数量' },
  { code: '06 076', title: '采购申请数量已全部转订单', module: 'MM', messageText: '06 076 采购申请的材料已全部订购' },
  { code: 'ME 045', title: '采购订单未审批或冻结', module: 'MM', messageText: 'ME 045 采购凭证尚未下达审批' },
  { code: 'F5 102', title: '供应商未维护公司代码视图', module: 'FI', messageText: 'F5 102 供应商在公司代码中未定义' },
  { code: 'CK 168', title: '物料标准成本估算未发布', module: 'CO', messageText: 'CK 168 物料缺少当前期间标准价格' },
  { code: 'KI 235', title: '科目需要指定成本对象', module: 'CO', messageText: 'KI 235 科目需要一个成本会计分配' },
  { code: 'V1 302', title: '客户信用冻结无法交货', module: 'SD', messageText: 'V1 302 凭证因信贷检查被冻结' },
  { code: 'VL 018', title: '交货单尚未完成拣配', module: 'SD', messageText: 'VL 018 交货单未完全拣配无法过账' },
];

export interface DetectiveDemoCase {
  id: string;
  label: string;
  build: (serverName: string) => SapErrorDetectiveResult;
}

export const DETECTIVE_DEMO_CASES: DetectiveDemoCase[] = [
  {
    id: 'zmm-012',
    label: 'ZMM 012 增强拦单',
    build: (serverName) => ({
      serverName: serverName || 'abap-adt-cspc-100',
      isDemo: true,
      fetchedAt: new Date().toISOString(),
      input: {
        messageInput: 'ZMM 012 采购订单核销规则未维护，请检查工厂物料组配置',
        docNumber: '4500155753',
        companyCode: 'CN01',
        plant: 'A050',
      },
      parsedMessage: {
        arbgb: 'ZMM',
        msgnr: '012',
        keyword: '采购订单核销规则未维护，请检查工厂物料组配置',
      },
      verdict: {
        severity: 'err',
        confidence: 'high',
        headline: 'ZCL_MM_PO_BADI_CHECK 第 142 行触发 ZMM 012：配置表 ZMM_VERIFY_RULE 缺少工厂 A050 + 物料组 CH01 的生效规则',
        rootCause:
          '增强类 ZCL_MM_PO_BADI_CHECK 在校验采购订单 4500155753 行项目 00010（物料 47010903 / 工厂 A050 / 物料组 CH01）时，查表 ZMM_VERIFY_RULE 返回 sy-subrc = 4；当前表中仅维护了 A050+CH02 与 A060+CH01，缺少 A050+CH01。',
        suggestedFix:
          '通过 SM30 维护视图 ZVMM_VERIFY_RULE，补录 WERKS = A050、MATKL = CH01、ACTIVE = X 的核销规则后重新保存采购订单 4500155753。',
        actionTable: 'ZMM_VERIFY_RULE',
        actionWhere: "WERKS = 'A050'",
        actionDocType: 'PO',
        actionDocNumber: '4500155753',
      },
      t100Matches: [
        {
          arbgb: 'ZMM',
          msgnr: '012',
          language: '1',
          text: '采购订单核销规则未维护（工厂 &1 / 物料组 &2），禁止过账',
        },
      ],
      codeHits: [
        {
          objectName: 'ZCL_MM_PO_BADI_CHECK',
          objectType: 'CLAS/OC',
          uri: '/sap/bc/adt/oo/classes/zcl_mm_po_badi_check/source/main',
          startLine: 127,
          highlightLine: 142,
          conditionSummary: 'IF sy-subrc <> 0 OR ls_rule-active <> abap_true.',
          referencedTables: ['ZMM_VERIFY_RULE', 'EKPO'],
          snippet: [
            'METHOD if_ex_me_process_po_cust~check.',
            '  DATA: ls_rule TYPE zmm_verify_rule,',
            '        ls_item TYPE mepoitem.',
            '',
            '  LOOP AT lt_items INTO DATA(lo_item).',
            '    ls_item = lo_item->get_data( ).',
            '    CHECK ls_item-loekz IS INITIAL.',
            '',
            '    SELECT SINGLE *',
            '      FROM zmm_verify_rule',
            '      INTO @ls_rule',
            '      WHERE werks = @ls_item-werks',
            '        AND matkl = @ls_item-matkl',
            '        AND active = @abap_true.',
            '    IF sy-subrc <> 0 OR ls_rule-active <> abap_true.',
            '      MESSAGE e012(zmm) WITH ls_item-werks ls_item-matkl.',
            '    ENDIF.',
            '  ENDLOOP.',
            'ENDMETHOD.',
          ].join('\n'),
        },
        {
          objectName: 'ZMM_PO_BATCH_RELEASE',
          objectType: 'PROG/P',
          uri: '/sap/bc/adt/programs/programs/zmm_po_batch_release/source/main',
          startLine: 82,
          highlightLine: 91,
          conditionSummary: 'IF lt_rule IS INITIAL.',
          referencedTables: ['ZMM_VERIFY_RULE'],
          snippet: [
            'FORM check_verify_rule USING is_ekpo TYPE ekpo.',
            '  SELECT * FROM zmm_verify_rule',
            '    INTO TABLE @DATA(lt_rule)',
            '    WHERE werks = @is_ekpo-werks',
            '      AND matkl = @is_ekpo-matkl.',
            '  IF lt_rule IS INITIAL.',
            '    MESSAGE e012(zmm) WITH is_ekpo-werks is_ekpo-matkl.',
            '  ENDIF.',
            'ENDFORM.',
          ].join('\n'),
        },
      ],
      evidences: [
        {
          id: 'ev-t100',
          kind: 't100',
          status: 'info',
          title: 'T100 消息定义：ZMM 012',
          detail: '采购订单核销规则未维护（工厂 &1 / 物料组 &2），禁止过账',
          tableName: 'T100',
          whereHint: "ARBGB = 'ZMM' AND MSGNR = '012'",
        },
        {
          id: 'ev-ekpo',
          kind: 'table',
          status: 'info',
          title: '涉事单据行项目（EKPO · 4500155753）',
          detail: '行项目 00010 对应工厂 A050、物料组 CH01，触发了增强校验',
          tableName: 'EKPO',
          whereHint: "EBELN = '4500155753'",
          columns: [
            { name: 'EBELN', label: '采购订单' },
            { name: 'EBELP', label: '行号' },
            { name: 'MATNR', label: '物料' },
            { name: 'WERKS', label: '工厂' },
            { name: 'MATKL', label: '物料组' },
          ],
          rows: [
            { EBELN: '4500155753', EBELP: '00010', MATNR: '47010903', WERKS: 'A050', MATKL: 'CH01' },
          ],
        },
        {
          id: 'ev-rule',
          kind: 'table',
          status: 'err',
          title: '配置表 ZMM_VERIFY_RULE 实库核验：缺失 A050 + CH01',
          detail: '表中现有 3 条记录，无 WERKS = A050 且 MATKL = CH01 且 ACTIVE = X 的命中行',
          tableName: 'ZMM_VERIFY_RULE',
          whereHint: "WERKS = 'A050'",
          columns: [
            { name: 'WERKS', label: '工厂' },
            { name: 'MATKL', label: '物料组' },
            { name: 'RULE_TYPE', label: '核销策略' },
            { name: 'ACTIVE', label: '启用' },
            { name: 'CHANGED_BY', label: '维护人' },
          ],
          rows: [
            { WERKS: 'A050', MATKL: 'CH02', RULE_TYPE: 'STD_3WAY', ACTIVE: 'X', CHANGED_BY: 'MM_CONFIG' },
            { WERKS: 'A050', MATKL: 'CH01', RULE_TYPE: 'STD_3WAY', ACTIVE: '', CHANGED_BY: 'MM_CONFIG' },
            { WERKS: 'A060', MATKL: 'CH01', RULE_TYPE: 'STD_3WAY', ACTIVE: 'X', CHANGED_BY: 'MM_CONFIG' },
          ],
        },
      ],
      stepsLog: [
        { step: 'T100 消息检索', status: 'ok', summary: '命中 ZMM 012', durationMs: 42 },
        { step: 'Where-Used 源码定位', status: 'ok', summary: '命中 2 处抛错源码', durationMs: 286 },
        { step: '实库证据校验', status: 'ok', summary: '核验 EKPO / ZMM_VERIFY_RULE', durationMs: 118 },
        { step: 'ST22 / SM37 关联', status: 'empty', summary: '无近期关联 Dump 或异常作业', durationMs: 64 },
      ],
    }),
  },
  {
    id: 'm7-053',
    label: 'M7 053 账期未开',
    build: (serverName) => ({
      serverName: serverName || 'abap-adt-cspc-100',
      isDemo: true,
      fetchedAt: new Date().toISOString(),
      input: {
        messageInput: 'M7 053 仅在公司代码 CN01 中允许过账期间 2026/11 和 2026/10',
        docNumber: '5001886757',
        companyCode: 'CN01',
        plant: 'A050',
      },
      parsedMessage: {
        arbgb: 'M7',
        msgnr: '053',
        keyword: '仅在公司代码 CN01 中允许过账期间 2026/11 和 2026/10',
      },
      verdict: {
        severity: 'err',
        confidence: 'high',
        headline: '公司代码 CN01 物料账期（MARV）仍停留在 2026/11，与财务账期（T001B 2026/12）不同步',
        rootCause:
          '财务记账期间表 T001B 已开放至 2026/12，但物料管理账期表 MARV 仍停在 2026/11（前期间 2026/10）；关联查到昨晚定时结账作业 ZMM_AUTO_MMPV 异常中止（Status = A），导致新月未能自动切换。',
        suggestedFix:
          '由 MM 关键用户或运维排查作业 ZMM_AUTO_MMPV 的 Spool 日志，并执行事务码 MMPV 将公司代码 CN01 物料账期结转至 2026/12 后重试 MIGO 过账。',
        actionTable: 'MARV',
        actionWhere: "BUKRS = 'CN01'",
        actionDocType: 'MATDOC',
        actionDocNumber: '5001886757',
      },
      t100Matches: [
        {
          arbgb: 'M7',
          msgnr: '053',
          language: '1',
          text: '仅在公司代码 &1 中允许过账期间 &2 和 &3',
        },
      ],
      codeHits: [
        {
          objectName: 'LMIGOKL1',
          objectType: 'PROG/I',
          startLine: 412,
          highlightLine: 421,
          conditionSummary: 'IF sy-subrc <> 0 (FM MARV_SINGLE_READ / CKML_PERIOD_CHECK).',
          referencedTables: ['MARV', 'T001B'],
          snippet: [
            '  CALL FUNCTION \'MARV_SINGLE_READ\'',
            '    EXPORTING',
            '      bukrs  = ls_gohead-bukrs',
            '    IMPORTING',
            '      wmarv  = ls_marv',
            '    EXCEPTIONS',
            '      OTHERS = 1.',
            '  IF lv_budat_period <> ls_marv-lfmon AND lv_budat_period <> ls_marv-vmmon.',
            '    MESSAGE e053(m7) WITH ls_gohead-bukrs lv_curr_per lv_prev_per.',
            '  ENDIF.',
          ].join('\n'),
        },
      ],
      evidences: [
        {
          id: 'ev-marv',
          kind: 'period',
          status: 'err',
          title: 'MARV 物料账期（CN01）：当前 2026/11',
          detail: '当期 LFGJA/LFMON = 2026/11，前期 VMGJA/VMMON = 2026/10，尚未结转至 2026/12',
          tableName: 'MARV',
          whereHint: "BUKRS = 'CN01'",
          columns: [
            { name: 'BUKRS', label: '公司代码' },
            { name: 'LFGJA', label: '当前年度' },
            { name: 'LFMON', label: '当前期间' },
            { name: 'VMGJA', label: '前期间年度' },
            { name: 'VMMON', label: '前期间' },
          ],
          rows: [
            { BUKRS: 'CN01', LFGJA: '2026', LFMON: '11', VMGJA: '2026', VMMON: '10' },
          ],
        },
        {
          id: 'ev-t001b',
          kind: 'period',
          status: 'ok',
          title: 'T001B 财务账期（变式 CN01）：已开放至 2026/12',
          detail: '财务侧期间范围 2026/11 ~ 2026/12 正常，确认仅 MM 侧未结账',
          tableName: 'T001B',
          whereHint: "BUKRS = 'CN01'",
          columns: [
            { name: 'BUKRS', label: '变式' },
            { name: 'MKOAR', label: '科目类型' },
            { name: 'FRYE1', label: '起始年' },
            { name: 'FRPE1', label: '起始期' },
            { name: 'TOYE1', label: '截止年' },
            { name: 'TOPE1', label: '截止期' },
          ],
          rows: [
            { BUKRS: 'CN01', MKOAR: '+', FRYE1: '2026', FRPE1: '11', TOYE1: '2026', TOPE1: '12' },
            { BUKRS: 'CN01', MKOAR: 'M', FRYE1: '2026', FRPE1: '11', TOYE1: '2026', TOPE1: '12' },
          ],
        },
        {
          id: 'ev-job',
          kind: 'job',
          status: 'warn',
          title: 'SM37 异常作业：ZMM_AUTO_MMPV（已取消）',
          detail: '2026-12-01 00:05:12 由 BTCHBC 执行异常中止，步骤 RMMMPERI 报错锁定冲突',
          columns: [
            { name: 'JOBNAME', label: '作业名' },
            { name: 'JOBCOUNT', label: '作业号' },
            { name: 'STATUS', label: '状态' },
            { name: 'SDLSTRTDT', label: '日期' },
            { name: 'SDLSTRTTM', label: '时间' },
          ],
          rows: [
            { JOBNAME: 'ZMM_AUTO_MMPV', JOBCOUNT: '00051200', STATUS: 'A (取消)', SDLSTRTDT: '20261201', SDLSTRTTM: '000512' },
          ],
        },
      ],
      stepsLog: [
        { step: 'T100 消息检索', status: 'ok', summary: '命中 M7 053', durationMs: 38 },
        { step: 'Where-Used 源码定位', status: 'ok', summary: '命中标准过账期间校验', durationMs: 194 },
        { step: '实库证据校验', status: 'ok', summary: '比对 MARV 与 T001B', durationMs: 96 },
        { step: 'ST22 / SM37 关联', status: 'warn', summary: '关联到 1 条中止作业 ZMM_AUTO_MMPV', durationMs: 85 },
      ],
    }),
  },
  {
    id: 'zfi-088',
    label: 'ZFI 088 主数据缺失',
    build: (serverName) => ({
      serverName: serverName || 'abap-adt-cspc-100',
      isDemo: true,
      fetchedAt: new Date().toISOString(),
      input: {
        messageInput: 'ZFI 088 供应商 0000810082 在公司代码 CN01 未扩充财务视图',
        docNumber: '0000810082',
        companyCode: 'CN01',
      },
      parsedMessage: {
        arbgb: 'ZFI',
        msgnr: '088',
        keyword: '供应商 0000810082 在公司代码 CN01 未扩充财务视图',
      },
      verdict: {
        severity: 'err',
        confidence: 'high',
        headline: '接口函数 Z_FI_MES_POST_INVOICE 第 89 行触发 ZFI 088：供应商 0000810082 仅维护通用视图 LFA1，缺失公司代码 CN01 的 LFB1 视图',
        rootCause:
          '供应商 0000810082 在总视图 LFA1 中存在，但在公司代码视图 LFB1（BUKRS = CN01）中查无记录；导致 MES 发票过账接口 Z_FI_MES_POST_INVOICE 预校验拦截并触发后台同步作业 Z_MES_FI_SYNC 失败。',
        suggestedFix:
          '在 BP（角色 FLVN00 公司代码视图）中将供应商 0000810082 扩充至公司代码 CN01 并维护统驭科目（AKONT），随后重跑作业 Z_MES_FI_SYNC。',
        actionTable: 'LFB1',
        actionWhere: "LIFNR = '0000810082'",
      },
      t100Matches: [
        {
          arbgb: 'ZFI',
          msgnr: '088',
          language: '1',
          text: '供应商 &1 在公司代码 &2 未维护财务视图（LFB1）',
        },
      ],
      codeHits: [
        {
          objectName: 'Z_FI_MES_POST_INVOICE',
          objectType: 'FUNC/FF',
          uri: '/sap/bc/adt/functions/groups/zfg_fi_mes/fmodules/z_fi_mes_post_invoice/source/main',
          startLine: 77,
          highlightLine: 89,
          conditionSummary: 'IF sy-subrc <> 0 OR ls_lfb1-loevm = abap_true.',
          referencedTables: ['LFB1', 'LFA1'],
          snippet: [
            '  CALL FUNCTION \'CONVERSION_EXIT_ALPHA_INPUT\'',
            '    EXPORTING input  = iv_lifnr',
            '    IMPORTING output = lv_lifnr.',
            '',
            '  SELECT SINGLE lifnr, bukrs, akont, loevm',
            '    FROM lfb1',
            '    INTO @DATA(ls_lfb1)',
            '    WHERE lifnr = @lv_lifnr',
            '      AND bukrs = @iv_bukrs.',
            '  IF sy-subrc <> 0 OR ls_lfb1-loevm = abap_true.',
            '    MESSAGE e088(zfi) WITH lv_lifnr iv_bukrs INTO lv_msg.',
            '    es_return-type = \'E\'.',
            '    es_return-message = lv_msg.',
            '    RETURN.',
            '  ENDIF.',
          ].join('\n'),
        },
      ],
      evidences: [
        {
          id: 'ev-lfa1',
          kind: 'master',
          status: 'ok',
          title: 'LFA1 通用视图存在：0000810082',
          detail: '供应商主数据基础视图已创建且未打删除标记',
          tableName: 'LFA1',
          whereHint: "LIFNR = '0000810082'",
          columns: [
            { name: 'LIFNR', label: '供应商' },
            { name: 'NAME1', label: '名称' },
            { name: 'LAND1', label: '国家' },
            { name: 'LOEVM', label: '删除标记' },
          ],
          rows: [
            { LIFNR: '0000810082', NAME1: 'CSPC PETROCHEMICAL SUPPLIER', LAND1: 'CN', LOEVM: '' },
          ],
        },
        {
          id: 'ev-lfb1',
          kind: 'master',
          status: 'err',
          title: 'LFB1 公司代码视图（CN01）：0 条记录',
          detail: '仅查到公司代码 CN02 的视图，缺少目标公司代码 CN01 的财务视图与统驭科目',
          tableName: 'LFB1',
          whereHint: "LIFNR = '0000810082'",
          columns: [
            { name: 'LIFNR', label: '供应商' },
            { name: 'BUKRS', label: '公司代码' },
            { name: 'AKONT', label: '统驭科目' },
            { name: 'ZTERM', label: '付款条件' },
          ],
          rows: [
            { LIFNR: '0000810082', BUKRS: 'CN02', AKONT: '2202010100', ZTERM: 'Z030' },
          ],
        },
        {
          id: 'ev-job-fi',
          kind: 'job',
          status: 'warn',
          title: 'SM37 异常作业：Z_MES_FI_SYNC（已取消）',
          detail: '接口轮询作业在 14:30:05 中止，抛出消息 ZFI 088',
          columns: [
            { name: 'JOBNAME', label: '作业名' },
            { name: 'JOBCOUNT', label: '作业号' },
            { name: 'STATUS', label: '状态' },
            { name: 'SDLSTRTDT', label: '日期' },
          ],
          rows: [
            { JOBNAME: 'Z_MES_FI_SYNC', JOBCOUNT: '14300501', STATUS: 'A (取消)', SDLSTRTDT: '20261224' },
          ],
        },
      ],
      stepsLog: [
        { step: 'T100 消息检索', status: 'ok', summary: '命中 ZFI 088', durationMs: 35 },
        { step: 'Where-Used 源码定位', status: 'ok', summary: '命中 Z_FI_MES_POST_INVOICE', durationMs: 215 },
        { step: '实库证据校验', status: 'ok', summary: '核验 LFA1 / LFB1', durationMs: 92 },
        { step: 'ST22 / SM37 关联', status: 'warn', summary: '关联 1 条中止作业', durationMs: 74 },
      ],
    }),
  },
];

export function buildDetectiveAiPrompt(result: SapErrorDetectiveResult): string {
  const lines: string[] = [
    `请作为 SAP 资深开发与业务顾问，基于以下「异常诊断」自动收集的证据，给出进一步根因复核、影响评估与修复步骤：`,
    `- 目标系统：${result.serverName}${result.isDemo ? '（演示样本）' : ''}`,
    `- 原始报错：${result.input.messageInput}`,
  ];
  if (result.input.docNumber) lines.push(`- 关联单号：${result.input.docNumber}`);
  if (result.input.companyCode) lines.push(`- 公司代码：${result.input.companyCode}`);
  if (result.input.plant) lines.push(`- 工厂：${result.input.plant}`);
  lines.push(`- 初步结论：${result.verdict.headline}`);
  lines.push(`- 根因判断：${result.verdict.rootCause}`);
  lines.push(`- 建议修复：${result.verdict.suggestedFix}`);

  if (result.t100Matches.length > 0) {
    lines.push(
      `- T100 匹配：${result.t100Matches
        .slice(0, 3)
        .map((m) => `${m.arbgb} ${m.msgnr}: ${m.text}`)
        .join(' | ')}`,
    );
  }

  const primaryHit = result.codeHits[0];
  if (primaryHit) {
    lines.push(
      `\n【抛错源码位置】${primaryHit.objectName} (${primaryHit.objectType})${primaryHit.highlightLine ? ` 第 ${primaryHit.highlightLine} 行` : ''}`,
    );
    if (primaryHit.conditionSummary) {
      lines.push(`触发条件：${primaryHit.conditionSummary}`);
    }
    if (primaryHit.snippet) {
      lines.push('```abap');
      lines.push(primaryHit.snippet);
      lines.push('```');
    }
  }

  if (result.evidences.length > 0) {
    lines.push('\n【实库证据摘要】');
    for (const ev of result.evidences.slice(0, 6)) {
      lines.push(`- [${ev.status.toUpperCase()}] ${ev.title}：${ev.detail}`);
    }
  }

  return lines.join('\n');
}
