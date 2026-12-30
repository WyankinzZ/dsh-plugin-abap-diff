import type { TraceSqlExecutor } from '../shared/abap-flow-tracer.ts';

export interface AbapFlowDemoSample {
  id: string;
  label: string;
  objectType: 'PROG' | 'FUGR' | 'CLAS' | 'FUNC';
  objectName: string;
  description: string;
  sourceText: string;
  /** Optional program include files (for PROG bundle demo like ZMMC0019 + TOP/SEL/F01) */
  includes?: Array<{ name: string; source: string }>;
  /** Optional function group members (for FUGR demo like ZFG_FI_MES) */
  fugrMembers?: {
    functions: Array<{ name: string; description: string; source: string }>;
    includes: Array<{ name: string; source: string }>;
  };
}

export const ABAP_FLOW_DEMO_SAMPLES: AbapFlowDemoSample[] = [
  {
    id: 'zmmc0019-bundle',
    label: 'ZMMC0019 程序族',
    objectType: 'PROG',
    objectName: 'ZMMC0019',
    description: '模拟典型主程序+包含程序结构，支持合并逻辑与单文件切换',
    sourceText: `*&---------------------------------------------------------------------*
*& Report ZMMC0019
*& 物料主数据批量扩充与采购核销审批
*&---------------------------------------------------------------------*
REPORT zmmc0019.

INCLUDE zmmc0019_top.
INCLUDE zmmc0019_sel.
INCLUDE zmmc0019_f01.

START-OF-SELECTION.
  " 入口编排：拉取订单 -> 校验规则 -> 批量审批与展示
  PERFORM frm_get_po_data.
  PERFORM frm_check_and_release.
  PERFORM frm_display_alv.
`,
    includes: [
      {
        name: 'ZMMC0019_TOP',
        source: `*&---------------------------------------------------------------------*
*& Include ZMMC0019_TOP
*& 全局变量与内表定义
*&---------------------------------------------------------------------*
TABLES: ekko, ekpo, mara, marc, lfa1, sscrfields.

" ALV 输出与校验结果结构
TYPES: BEGIN OF ty_po_alv,
         ebeln   TYPE ekko-ebeln,    " 采购订单号
         ebelp   TYPE ekpo-ebelp,    " 行项目号
         bukrs   TYPE ekko-bukrs,    " 公司代码
         lifnr   TYPE ekko-lifnr,    " 供应商编号
         name1   TYPE lfa1-name1,    " 供应商名称
         matnr   TYPE mara-matnr,    " 物料编号
         werks   TYPE marc-werks,    " 工厂
         matkl   TYPE ekpo-matkl,    " 物料组
         netwr   TYPE ekpo-netwr,    " 净价值
         status  TYPE char1,         " 审批状态灯
         message TYPE char100,       " 反馈消息
       END OF ty_po_alv.

TYPES: BEGIN OF ty_rule_cache,
         werks    TYPE marc-werks,   " 工厂
         matkl    TYPE ekpo-matkl,   " 物料组
         rel_code TYPE frgco,        " 审批代码
         active   TYPE abap_bool,    " 启用标记
       END OF ty_rule_cache.

CONSTANTS: c_status_ok  TYPE char1 VALUE 'S', " 成功
           c_status_err TYPE char1 VALUE 'E', " 失败
           c_rel_auto   TYPE frgco VALUE '01'. " 自动审批码

DATA: gt_po     TYPE STANDARD TABLE OF ty_po_alv,     " 待审批采购订单内表
      gs_po     TYPE ty_po_alv,                       " 采购订单工作区
      gt_rules  TYPE HASHED TABLE OF ty_rule_cache,   " 核销规则缓存表
      gt_result TYPE STANDARD TABLE OF zmm_release_log, " 审批日志回写表
      gs_log    TYPE zmm_release_log,                 " 单条日志工作区
      go_alv    TYPE REF TO cl_salv_table,            " ALV 展示对象
      gv_count  TYPE i.                               " 处理条数

FIELD-SYMBOLS: <fs_po> TYPE ty_po_alv. " 行项目遍历指针
`,
      },
      {
        name: 'ZMMC0019_SEL',
        source: `*&---------------------------------------------------------------------*
*& Include ZMMC0019_SEL
*& 选择屏幕定义
*&---------------------------------------------------------------------*
" 运行模式
SELECTION-SCREEN BEGIN OF BLOCK b0 WITH FRAME TITLE text-000.
  PARAMETERS: p_r1 RADIOBUTTON GROUP grp1 USER-COMMAND uc_mode DEFAULT 'X', " 批量审批模式
              p_r2 RADIOBUTTON GROUP grp1.                                  " Excel 模板导入模式
SELECTION-SCREEN END OF BLOCK b0.

" 采购订单筛选条件
SELECTION-SCREEN BEGIN OF BLOCK b1 WITH FRAME TITLE text-001.
  SELECT-OPTIONS: s_ebeln FOR ekko-ebeln MODIF ID md1,                      " 采购订单号
                  s_lifnr FOR ekko-lifnr MODIF ID md1,                      " 供应商
                  s_matnr FOR mara-matnr MODIF ID md1 NO-EXTENSION.         " 物料编号
  PARAMETERS:     p_bukrs TYPE ekko-bukrs DEFAULT 'CN01' OBLIGATORY MODIF ID md1, " 公司代码
                  p_werks TYPE ekpo-werks DEFAULT 'A050' MODIF ID md1,      " 工厂
                  p_test  AS CHECKBOX DEFAULT 'X' MODIF ID md1.             " 仅模拟校验不提交
SELECTION-SCREEN END OF BLOCK b1.

" 本地导入文件设置
SELECTION-SCREEN BEGIN OF BLOCK b2 WITH FRAME TITLE text-002.
  PARAMETERS: p_file TYPE rlgrap-filename MODIF ID md2.                     " Excel 文件路径
SELECTION-SCREEN END OF BLOCK b2.
`,
      },
      {
        name: 'ZMMC0019_F01',
        source: `*&---------------------------------------------------------------------*
*& Include ZMMC0019_F01
*& 核心业务处理子例程
*&---------------------------------------------------------------------*

*&---------------------------------------------------------------------*
*& 屏幕字段显隐控制（UI 辅助模块，核心业务模式下自动折叠）
*&---------------------------------------------------------------------*
FORM frm_set_screen.
  LOOP AT SCREEN.
    IF p_test = abap_true AND screen-group1 = 'MD2'.
      screen-active = '0'.
      MODIFY SCREEN.
    ENDIF.
  ENDLOOP.
ENDFORM.

*&---------------------------------------------------------------------*
*& 拉取待审批采购订单抬头与行项目
*&---------------------------------------------------------------------*
FORM frm_get_po_data.
  " 联查 EKKO 与 EKPO 获取未删除采购订单
  SELECT a~ebeln, a~bukrs, a~lifnr, b~ebelp, b~matnr, b~werks, b~matkl
    FROM ekko AS a
    INNER JOIN ekpo AS b ON a~ebeln = b~ebeln
    INTO TABLE @DATA(lt_po)
    WHERE a~ebeln IN @s_ebeln
      AND a~bukrs = @p_bukrs
      AND b~werks = @p_werks.

  IF lt_po IS INITIAL.
    " 无符合条件的待审批采购订单
    MESSAGE e001(zmm) WITH p_bukrs p_werks.
  ENDIF.
ENDFORM.

*&---------------------------------------------------------------------*
*& 核销规则校验并调用 BAPI 自动审批下达
*&---------------------------------------------------------------------*
FORM frm_check_and_release.
  LOOP AT gt_po INTO DATA(ls_po).
    " 查询工厂+物料组核销规则表
    SELECT SINGLE *
      FROM zmm_verify_rule
      INTO @DATA(ls_rule)
      WHERE werks = @ls_po-werks
        AND matkl = @ls_po-matkl
        AND active = 'X'.

    IF sy-subrc <> 0.
      " 缺失核销规则，拦截报错
      MESSAGE e012(zmm) WITH ls_po-werks ls_po-matkl.
    ENDIF.

    " 校验供应商主数据财务视图
    PERFORM frm_check_vendor USING ls_po-lifnr p_bukrs.

    IF p_test IS INITIAL.
      " 调用标准 BAPI 审批采购订单
      CALL FUNCTION 'BAPI_PO_RELEASE'
        EXPORTING
          purchaseorder = ls_po-ebeln
          po_rel_code   = ls_rule-rel_code
        TABLES
          return        = lt_return.

      IF sy-subrc = 0.
        CALL FUNCTION 'BAPI_TRANSACTION_COMMIT'
          EXPORTING
            wait = 'X'.
        " 写入批审批审计表
        MODIFY zmm_release_log FROM gs_log.
      ELSE.
        ROLLBACK WORK.
      ENDIF.
    ENDIF.
  ENDLOOP.
ENDFORM.

*&---------------------------------------------------------------------*
*& 校验供应商 LFA1/LFB1 财务视图完整性
*&---------------------------------------------------------------------*
FORM frm_check_vendor USING iv_lifnr TYPE lifnr iv_bukrs TYPE bukrs.
  " 联查供应商通用视图与公司代码视图
  SELECT SINGLE a~lifnr, a~sperr, b~akont, b~loevm
    FROM lfa1 AS a
    LEFT OUTER JOIN lfb1 AS b
      ON a~lifnr = b~lifnr AND b~bukrs = @iv_bukrs
    INTO @DATA(ls_vendor)
    WHERE a~lifnr = @iv_lifnr.

  IF sy-subrc <> 0 OR ls_vendor-akont IS INITIAL.
    " 供应商未扩充财务视图
    MESSAGE e088(zfi) WITH iv_lifnr iv_bukrs.
  ENDIF.
ENDFORM.

*&---------------------------------------------------------------------*
*& 展示批审批结果 ALV
*&---------------------------------------------------------------------*
FORM frm_display_alv.
  cl_salv_table=>factory(
    IMPORTING
      r_salv_table = lo_alv
    CHANGING
      t_table      = gt_result ).
  lo_alv->display( ).
ENDFORM.
`,
      },
    ],
  },
  {
    id: 'zfg-fi-mes',
    label: 'ZFG_FI_MES 函数组',
    objectType: 'FUGR',
    objectName: 'ZFG_FI_MES',
    description: '模拟接口函数组：自动展开组内 2 个 FM 及公用 F01 包含',
    sourceText: '',
    fugrMembers: {
      functions: [
        {
          name: 'Z_FI_MES_POST_INVOICE',
          description: 'MES 发票自动校验与财务过账接口',
          source: `FUNCTION z_fi_mes_post_invoice.
  " 校验物料账期与供应商财务视图
  PERFORM frm_check_period_and_vendor USING iv_bukrs iv_lifnr iv_budat.

  " 调用标准财务过账 BAPI 生成会计凭证
  CALL FUNCTION 'BAPI_ACC_DOCUMENT_POST'
    EXPORTING
      documentheader = ls_header
    TABLES
      accountgl      = lt_gl
      accountpayable = lt_ap
      currencyamount = lt_curr
      return         = lt_return.

  IF line_exists( lt_return[ type = 'E' ] ).
    " 过账失败：回滚事务并回传失败回执
    CALL FUNCTION 'BAPI_TRANSACTION_ROLLBACK'.
    CALL FUNCTION 'Z_MES_CALLBACK_STATUS'
      EXPORTING
        iv_status = 'E'.
    MODIFY zif_mes_log FROM ls_err_log.
  ELSE.
    " 过账成功：提交并记录接口日志
    CALL FUNCTION 'BAPI_TRANSACTION_COMMIT'
      EXPORTING
        wait = 'X'.
    INSERT zif_mes_log FROM ls_ok_log.
  ENDIF.
ENDFUNCTION.
`,
        },
        {
          name: 'Z_FI_MES_REVERSE_DOC',
          description: 'MES 会计凭证自动冲销接口',
          source: `FUNCTION z_fi_mes_reverse_doc.
  " 查询原会计凭证抬头
  SELECT SINGLE bukrs, belnr, gjahr, stblg
    FROM bkpf
    INTO @DATA(ls_bkpf)
    WHERE bukrs = @iv_bukrs
      AND belnr = @iv_belnr
      AND gjahr = @iv_gjahr.

  IF sy-subrc <> 0.
    " 原凭证不存在
    MESSAGE e091(zfi) WITH iv_belnr.
  ENDIF.

  IF ls_bkpf-stblg IS NOT INITIAL.
    " 凭证已冲销，防重复操作
    MESSAGE e092(zfi) WITH iv_belnr ls_bkpf-stblg.
  ENDIF.

  " 调用标准冲销 BAPI
  CALL FUNCTION 'BAPI_ACC_DOCUMENT_REV_POST'
    EXPORTING
      reversal = ls_rev
    TABLES
      return   = lt_return.

  CALL FUNCTION 'BAPI_TRANSACTION_COMMIT'
    EXPORTING
      wait = 'X'.
  UPDATE zif_mes_log SET status = 'R' WHERE belnr = @iv_belnr.
ENDFUNCTION.
`,
        },
      ],
      includes: [
        {
          name: 'LZFG_FI_MESF01',
          source: `*&---------------------------------------------------------------------*
*& Include LZFG_FI_MESF01
*& 函数组公用校验子例程（账期 + 供应商）
*&---------------------------------------------------------------------*
FORM frm_check_period_and_vendor USING iv_bukrs TYPE bukrs
                                       iv_lifnr TYPE lifnr
                                       iv_budat TYPE budat.
  " 校验物料账期 MARV
  SELECT SINGLE lfgja, lfmon
    FROM marv
    INTO @DATA(ls_marv)
    WHERE bukrs = @iv_bukrs.

  IF sy-subrc <> 0 OR iv_budat+4(2) <> ls_marv-lfmon.
    " 过账期间未打开
    MESSAGE e053(m7) WITH iv_bukrs ls_marv-lfmon.
  ENDIF.

  " 校验供应商财务视图 LFB1
  SELECT SINGLE lifnr, akont, loevm
    FROM lfb1
    INTO @DATA(ls_lfb1)
    WHERE lifnr = @iv_lifnr
      AND bukrs = @iv_bukrs.

  IF sy-subrc <> 0 OR ls_lfb1-loevm = 'X'.
    " 供应商缺少公司代码视图
    MESSAGE e088(zfi) WITH iv_lifnr iv_bukrs.
  ENDIF.
ENDFORM.
`,
        },
      ],
    },
  },
  {
    id: 'zcl-mm-po-badi',
    label: 'ZCL_MM_PO_BADI 增强',
    objectType: 'CLAS',
    objectName: 'ZCL_MM_PO_BADI_CHECK',
    description: '多方法 BAdI 校验类（核销规则与年度预算拦截）',
    sourceText: `CLASS zcl_mm_po_badi_check IMPLEMENTATION.

  METHOD if_ex_me_process_po_cust~check.
    DATA: ls_header TYPE mepoheader,
          ls_item   TYPE mepoitem.

    ls_header = im_header->get_data( ).
    " 非标准采购订单跳过增强校验
    CHECK ls_header-bsart = 'NB' OR ls_header-bsart = 'ZNB'.

    " 遍历有效采购订单行项目
    LOOP AT lt_items INTO DATA(lo_item).
      ls_item = lo_item->get_data( ).
      CHECK ls_item-loekz IS INITIAL.

      " 校验工厂与物料组核销策略
      me->validate_verify_rule(
        iv_werks = ls_item-werks
        iv_matkl = ls_item-matkl ).

      " 校验年度预算额度
      me->check_budget_limit(
        iv_bukrs = ls_header-bukrs
        iv_netwr = ls_item-netwr ).
    ENDLOOP.

    " 写入增强校验日志表
    INSERT zmm_audit_log FROM ls_audit.
  ENDMETHOD.

  METHOD validate_verify_rule.
    " 查询核销规则配置表
    SELECT SINGLE *
      FROM zmm_verify_rule
      INTO @DATA(ls_rule)
      WHERE werks = @iv_werks
        AND matkl = @iv_matkl
        AND active = 'X'.

    IF sy-subrc <> 0.
      " 缺失核销规则，拦截保存
      MESSAGE e012(zmm) WITH iv_werks iv_matkl.
    ENDIF.
  ENDMETHOD.

  METHOD check_budget_limit.
    " 查询年度预算控制表
    SELECT SINGLE budget_amt, used_amt
      FROM zfi_budget_ctrl
      INTO @DATA(ls_budget)
      WHERE bukrs = @iv_bukrs
        AND gjahr = @sy-datum(4).

    IF sy-subrc <> 0.
      " 年度预算未初始化
      MESSAGE e019(zmm) WITH iv_bukrs.
    ENDIF.

    IF ls_budget-used_amt + iv_netwr > ls_budget-budget_amt.
      " 采购金额超预算
      MESSAGE e020(zmm) WITH iv_bukrs.
    ENDIF.
  ENDMETHOD.

ENDCLASS.
`,
  },
  {
    id: 'zmm-batch-fae',
    label: 'ZMM_PO_BATCH_FAE (FAE+READ)',
    objectType: 'PROG',
    objectName: 'ZMM_PO_BATCH_FAE',
    description: '典型批量预取报表：FOR ALL ENTRIES 预取规则表与供应商 + LOOP 内 READ TABLE 匹配',
    sourceText: `*&---------------------------------------------------------------------*
*& Report ZMM_PO_BATCH_FAE
*& 批量采购订单合规校验（FOR ALL ENTRIES + READ TABLE 规范写法）
*&---------------------------------------------------------------------*
REPORT zmm_po_batch_fae.

SELECT-OPTIONS: s_ebeln FOR ekko-ebeln. " 采购订单号
PARAMETERS:     p_bukrs TYPE ekko-bukrs DEFAULT 'CN01', " 公司代码
                p_werks TYPE ekpo-werks DEFAULT 'A050', " 工厂
                p_test  AS CHECKBOX DEFAULT ''.         " 仅模拟校验

START-OF-SELECTION.
  " 1. 批量拉取订单行项目
  SELECT a~ebeln, a~bukrs, a~lifnr, b~ebelp, b~matnr, b~werks, b~matkl
    FROM ekko AS a
    INNER JOIN ekpo AS b ON a~ebeln = b~ebeln
    INTO TABLE @DATA(lt_po)
    WHERE a~ebeln IN @s_ebeln
      AND a~bukrs = @p_bukrs
      AND b~werks = @p_werks.

  IF lt_po IS INITIAL.
    " 无符合条件的采购订单
    MESSAGE e001(zmm) WITH p_bukrs p_werks.
  ENDIF.

  " 2. FOR ALL ENTRIES 批量预取核销规则表
  SELECT werks, matkl, rel_code, active
    FROM zmm_verify_rule
    INTO TABLE @DATA(lt_rules)
    FOR ALL ENTRIES IN @lt_po
    WHERE werks = @lt_po-werks
      AND matkl = @lt_po-matkl
      AND active = 'X'.

  " 3. FOR ALL ENTRIES 批量预取供应商公司代码视图
  SELECT lifnr, bukrs, akont, loevm
    FROM lfb1
    INTO TABLE @DATA(lt_lfb1)
    FOR ALL ENTRIES IN @lt_po
    WHERE lifnr = @lt_po-lifnr
      AND bukrs = @p_bukrs.

  " 4. 遍历每行并从内存表快速匹配校验
  LOOP AT lt_po INTO DATA(ls_po).
    " 匹配工厂与物料组核销规则
    READ TABLE lt_rules INTO DATA(ls_rule)
      WITH KEY werks = ls_po-werks matkl = ls_po-matkl BINARY SEARCH.
    IF sy-subrc <> 0.
      " 缺失核销规则，拦截当前行
      MESSAGE e012(zmm) WITH ls_po-werks ls_po-matkl.
    ENDIF.

    " 匹配供应商财务统驭科目
    READ TABLE lt_lfb1 INTO DATA(ls_lfb1)
      WITH KEY lifnr = ls_po-lifnr BINARY SEARCH.
    IF sy-subrc <> 0 OR ls_lfb1-akont IS INITIAL.
      " 供应商未维护公司代码财务视图
      MESSAGE e088(zfi) WITH ls_po-lifnr p_bukrs.
    ENDIF.

    IF p_test IS INITIAL.
      " 调用标准 BAPI 审批采购订单
      CALL FUNCTION 'BAPI_PO_RELEASE'
        EXPORTING
          purchaseorder = ls_po-ebeln
          po_rel_code   = ls_rule-rel_code
        TABLES
          return        = lt_return.
      MODIFY zmm_release_log FROM gs_log.
    ENDIF.
  ENDLOOP.
`,
  },
  {
    id: 'zmm-open-po-calc',
    label: 'ZMM_OPEN_PO_CALC 未清核算',
    objectType: 'PROG',
    objectName: 'ZMM_OPEN_PO_CALC',
    description: '演示单字段实值溯源：EKPO 取数 -> EKBE 收货累加扣减 -> 交货完成清零 / 缺科目改状态 E',
    sourceText: `*&---------------------------------------------------------------------*
*& Report ZMM_OPEN_PO_CALC
*& 采购订单未清数量、未清金额与审批状态核算
*&---------------------------------------------------------------------*
REPORT zmm_open_po_calc.

TYPES: BEGIN OF ty_out,
         ebeln    TYPE ekko-ebeln,    " 采购订单号
         ebelp    TYPE ekpo-ebelp,    " 行项目
         lifnr    TYPE ekko-lifnr,    " 供应商
         bukrs    TYPE ekko-bukrs,    " 公司代码
         werks    TYPE ekpo-werks,    " 工厂
         menge    TYPE ekpo-menge,    " 订单数量
         netwr    TYPE ekpo-netwr,    " 净价值
         elikz    TYPE ekpo-elikz,    " 交货已完成标记
         gr_qty   TYPE ekbe-menge,    " 已收货数量
         open_qty TYPE ekpo-menge,    " 未清数量
         open_amt TYPE ekpo-netwr,    " 未清金额
         status   TYPE char1,         " 核算状态
         msg      TYPE char80,        " 状态说明
       END OF ty_out.

CONSTANTS: c_ok  TYPE char1 VALUE 'S',
           c_err TYPE char1 VALUE 'E'.

SELECT-OPTIONS: s_ebeln FOR ekko-ebeln. " 采购订单号
PARAMETERS:     p_bukrs TYPE ekko-bukrs DEFAULT 'CN01'. " 公司代码

DATA: gt_out TYPE STANDARD TABLE OF ty_out,
      gs_out TYPE ty_out.

START-OF-SELECTION.
  PERFORM frm_fetch_po_and_gr.
  PERFORM frm_calc_open_values.
  PERFORM frm_display_result.

FORM frm_fetch_po_and_gr.
  " 1. 读取采购订单抬头与行项目
  SELECT a~ebeln, a~bukrs, a~lifnr, b~ebelp, b~werks, b~menge, b~netwr, b~elikz
    FROM ekko AS a
    INNER JOIN ekpo AS b ON a~ebeln = b~ebeln
    INTO CORRESPONDING FIELDS OF TABLE @gt_out
    WHERE a~ebeln IN @s_ebeln
      AND a~bukrs = @p_bukrs.

  " 2. 批量拉取订单收货历史 EKBE
  IF gt_out IS NOT INITIAL.
    SELECT ebeln, ebelp, vgabe, menge, dmbtr
      FROM ekbe
      INTO TABLE @DATA(lt_ekbe)
      FOR ALL ENTRIES IN @gt_out
      WHERE ebeln = @gt_out-ebeln
        AND vgabe = '1'.
  ENDIF.
ENDFORM.

FORM frm_calc_open_values.
  DATA: lv_gr_qty TYPE ekbe-menge, " 累计收货数量
        lv_gr_amt TYPE ekbe-dmbtr. " 累计收货金额

  LOOP AT gt_out ASSIGNING FIELD-SYMBOL(<fs_out>).
    CLEAR: lv_gr_qty, lv_gr_amt.
    <fs_out>-status = c_ok.

    " 累加该行历史收货数量与金额
    LOOP AT lt_ekbe INTO DATA(ls_ekbe) WHERE ebeln = <fs_out>-ebeln AND ebelp = <fs_out>-ebelp.
      lv_gr_qty = lv_gr_qty + ls_ekbe-menge.
      lv_gr_amt = lv_gr_amt + ls_ekbe-dmbtr.
    ENDLOOP.

    <fs_out>-gr_qty   = lv_gr_qty.
    <fs_out>-open_qty = <fs_out>-menge - lv_gr_qty.
    <fs_out>-open_amt = <fs_out>-netwr - lv_gr_amt.

    " 交货已完成标记置位时，强制将未清数量与未清金额清零
    IF <fs_out>-elikz = 'X'.
      <fs_out>-open_qty = 0.
      <fs_out>-open_amt = 0.
      <fs_out>-msg = '交货已完成，未清项已清零'.
    ENDIF.

    " 核对供应商公司代码统驭科目
    SELECT SINGLE lifnr, akont
      FROM lfb1
      INTO @DATA(ls_lfb1)
      WHERE lifnr = @<fs_out>-lifnr
        AND bukrs = @<fs_out>-bukrs.

    IF sy-subrc <> 0 OR ls_lfb1-akont IS INITIAL.
      <fs_out>-status = c_err.
      <fs_out>-msg = '供应商缺少财务统驭科目'.
      CLEAR <fs_out>-open_amt.
    ENDIF.
  ENDLOOP.
ENDFORM.

FORM frm_display_result.
  cl_salv_table=>factory(
    IMPORTING r_salv_table = DATA(lo_alv)
    CHANGING  t_table      = gt_out ).
  lo_alv->display( ).
ENDFORM.
`,
  },
  {
    id: 'zfi-rinv-upgrade',
    label: 'ZFIC_RINV_POST 凭证过账(改造评估)',
    objectType: 'PROG',
    objectName: 'ZFIC_RINV_POST',
    description: 'BAPI_ACC_DOCUMENT_POST 凭证过账示例，展示硬编码常量、表来源、弹窗输入与多分支科目拼接的改造标黄',
    sourceText: `*&---------------------------------------------------------------------*
*& Report ZFIC_RINV_POST
*& 红字发票进项税转出凭证自动过账（改造评估演示）
*&---------------------------------------------------------------------*
REPORT zfic_rinv_post.

TABLES: /bmw/cn_rinv_hdr, /bmw/cn_rinv_itm, bkpf.

CONSTANTS: lc_kr        TYPE bkpf-blart VALUE 'KR',          " 红通凭证类型
           lc_hkont_99  TYPE hkont      VALUE '0021210099',  " 进项税转出固定科目
           lc_hkont     TYPE hkont      VALUE '0021210010',  " 默认税科目
           lc_hkont_07  TYPE hkont      VALUE '0021210007',  " J类税码专用科目
           lc_btype_04  TYPE char2      VALUE '04'.          " 特殊业务类型

DATA: ct_header_alv TYPE STANDARD TABLE OF /bmw/cn_rinv_hdr,
      gt_item_alv   TYPE STANDARD TABLE OF /bmw/cn_rinv_itm,
      ls_header     TYPE bapiache09,
      lt_accountgl  TYPE STANDARD TABLE OF bapiacgl09,
      ls_accountgl  TYPE bapiacgl09,
      lt_return     TYPE STANDARD TABLE OF bapiret2,
      lt_fields     TYPE STANDARD TABLE OF sval,
      ls_field      TYPE sval,
      lv_budat      TYPE bkpf-budat,
      lv_itemno     TYPE posnr_acc.

START-OF-SELECTION.
  PERFORM frm_read_rinv_data.
  PERFORM frm_post_document.

FORM frm_read_rinv_data.
  SELECT * FROM /bmw/cn_rinv_hdr
    INTO TABLE @ct_header_alv
    WHERE bukrs = '1000'
      AND blart = @lc_kr.

  SELECT * FROM /bmw/cn_rinv_itm
    INTO TABLE @gt_item_alv
    FOR ALL ENTRIES IN @ct_header_alv
    WHERE redid = @ct_header_alv-redid.
ENDFORM.

FORM frm_post_document.
  ls_field-tabname   = 'BKPF'.
  ls_field-fieldname = 'BUDAT'.
  ls_field-value     = sy-datum.
  APPEND ls_field TO lt_fields.

  CALL FUNCTION 'POPUP_GET_VALUES'
    EXPORTING popup_title = '输入过账日期'
    TABLES    fields      = lt_fields.

  READ TABLE lt_fields INTO ls_field INDEX 1.
  lv_budat = ls_field-value.

  LOOP AT ct_header_alv INTO DATA(ls_rinv_hdr).
    CLEAR: ls_header, lt_accountgl, lv_itemno.

    " 表头 DOCUMENTHEADER（每张红通单一个凭证）
    ls_header-username   = sy-uname.
    ls_header-comp_code  = ls_rinv_hdr-bukrs.
    ls_header-doc_date   = sy-datum.
    ls_header-pstng_date = lv_budat.
    ls_header-fisc_year  = lv_budat(4).
    ls_header-doc_type   = lc_kr.
    IF ls_rinv_hdr-btype = lc_btype_04.
      ls_header-header_txt = text-t01.
    ELSE.
      ls_header-header_txt = text-t02.
    ENDIF.
    ls_header-ref_doc_no = lv_budat.

    READ TABLE gt_item_alv INTO DATA(ls_rinv_itm) WITH KEY redid = ls_rinv_hdr-redid.

    " 第 1 类：进项税转出科目行（1 行，科目固定）
    CLEAR ls_accountgl.
    ADD 1 TO lv_itemno.
    ls_accountgl-itemno_acc = lv_itemno.
    ls_accountgl-gl_account = lc_hkont_99.
    IF ls_rinv_hdr-btype = lc_btype_04.
      ls_accountgl-item_text = text-t04.
    ELSE.
      ls_accountgl-item_text = text-t05.
    ENDIF.
    ls_accountgl-alloc_nmbr = ls_rinv_itm-redid.
    APPEND ls_accountgl TO lt_accountgl.

    " 第 2 类：税科目行（科目判定随 BTYPE 与税码分支）
    CLEAR ls_accountgl.
    ADD 1 TO lv_itemno.
    ls_accountgl-itemno_acc = lv_itemno.
    IF ls_rinv_hdr-btype = lc_btype_04 AND ls_rinv_itm-mwskz(1) = 'J'.
      ls_accountgl-gl_account = lc_hkont_07.
    ELSE.
      ls_accountgl-gl_account = lc_hkont.
    ENDIF.
    ls_accountgl-tax_code = ls_rinv_itm-mwskz.
    ls_accountgl-plant    = ls_rinv_itm-werks.
    APPEND ls_accountgl TO lt_accountgl.

    CALL FUNCTION 'BAPI_ACC_DOCUMENT_POST'
      EXPORTING
        documentheader = ls_header
      TABLES
        accountgl      = lt_accountgl
        return         = lt_return.
  ENDLOOP.
ENDFORM.
`,
  },
];

export interface AbapFlowTraceDemoScenario {
  id: string;
  sampleId: string;
  label: string;
  inputs: Record<string, string>;
}

export const ABAP_FLOW_TRACE_DEMO_SCENARIOS: AbapFlowTraceDemoScenario[] = [
  {
    id: 'zmm-mixed',
    sampleId: 'zmmc0019-bundle',
    label: '4500155756 多行(第2行阻断)',
    inputs: { S_EBELN: '4500155756', P_BUKRS: 'CN01', P_WERKS: 'A050', P_TEST: '' },
  },
  {
    id: 'zmm-ok',
    sampleId: 'zmmc0019-bundle',
    label: '4500155753 正常通过',
    inputs: { S_EBELN: '4500155753', P_BUKRS: 'CN01', P_WERKS: 'A050', P_TEST: '' },
  },
  {
    id: 'zmm-no-fi',
    sampleId: 'zmmc0019-bundle',
    label: '4500155755 缺财务视图',
    inputs: { S_EBELN: '4500155755', P_BUKRS: 'CN01', P_WERKS: 'A050', P_TEST: '' },
  },
  {
    id: 'zmm-empty',
    sampleId: 'zmmc0019-bundle',
    label: '工厂 B999 查空',
    inputs: { S_EBELN: '', P_BUKRS: 'CN01', P_WERKS: 'B999', P_TEST: '' },
  },
  {
    id: 'fae-mixed',
    sampleId: 'zmm-batch-fae',
    label: '4500155756 多行(第2行阻断)',
    inputs: { S_EBELN: '4500155756', P_BUKRS: 'CN01', P_WERKS: 'A050', P_TEST: '' },
  },
  {
    id: 'fae-all',
    sampleId: 'zmm-batch-fae',
    label: '全厂 A050 多单扫描',
    inputs: { S_EBELN: '', P_BUKRS: 'CN01', P_WERKS: 'A050', P_TEST: '' },
  },
  {
    id: 'zfg-ok',
    sampleId: 'zfg-fi-mes',
    label: 'CN01 正常过账',
    inputs: { IV_BUKRS: 'CN01', IV_LIFNR: '0000810082', IV_BUDAT: '20261227' },
  },
  {
    id: 'zfg-vendor-err',
    sampleId: 'zfg-fi-mes',
    label: '供应商缺财务视图',
    inputs: { IV_BUKRS: 'CN01', IV_LIFNR: '0000810099', IV_BUDAT: '20261227' },
  },
];

export interface AbapMissingDocDemoCase {
  docValue: string;
  tag: string;
}

export const ABAP_MISSING_DOC_DEMO_CASES: AbapMissingDocDemoCase[] = [
  { docValue: '4500155757', tag: 'WHERE 过滤' },
  { docValue: '4500155758', tag: 'JOIN 无明细' },
  { docValue: '4500155754', tag: '后置拦截' },
  { docValue: '4500155753', tag: '正常通过' },
];

export interface AbapFieldValueDemoCase {
  docValue: string;
  targetField: string;
  tag: string;
}

export const ABAP_FIELD_VALUE_DEMO_CASES: AbapFieldValueDemoCase[] = [
  { docValue: '4500155753', targetField: 'OPEN_QTY', tag: '收货累加扣减' },
  { docValue: '4500155754', targetField: 'OPEN_AMT', tag: '交货完成清零' },
  { docValue: '4500155755', targetField: 'STATUS', tag: '缺科目改 E' },
  { docValue: '4500155755', targetField: 'OPEN_AMT', tag: 'CLEAR 清空' },
];

/**
 * In-memory SAP demo tables powering offline live path tracing, missing-doc funnel, and field value replay.
 */
export function createDemoFlowSqlExecutor(): TraceSqlExecutor {
  const poRows = [
    { EBELN: '4500155753', BUKRS: 'CN01', LIFNR: '0000810082', EBELP: '00010', MATNR: '000000000047010903', WERKS: 'A050', MATKL: 'CH01', MENGE: '100', NETWR: '2000.00', ELIKZ: '' },
    { EBELN: '4500155753', BUKRS: 'CN01', LIFNR: '0000810082', EBELP: '00020', MATNR: '000000000047011208', WERKS: 'A050', MATKL: 'CH01', MENGE: '200', NETWR: '4800.00', ELIKZ: '' },
    { EBELN: '4500155754', BUKRS: 'CN01', LIFNR: '0000810082', EBELP: '00010', MATNR: '000000000047012500', WERKS: 'A050', MATKL: 'CH99', MENGE: '50', NETWR: '1500.00', ELIKZ: 'X' },
    { EBELN: '4500155755', BUKRS: 'CN01', LIFNR: '0000810099', EBELP: '00010', MATNR: '000000000047010903', WERKS: 'A050', MATKL: 'CH01', MENGE: '80', NETWR: '3200.00', ELIKZ: '' },
    { EBELN: '4500155756', BUKRS: 'CN01', LIFNR: '0000810082', EBELP: '00010', MATNR: '000000000047010903', WERKS: 'A050', MATKL: 'CH01', MENGE: '60', NETWR: '1800.00', ELIKZ: '' },
    { EBELN: '4500155756', BUKRS: 'CN01', LIFNR: '0000810082', EBELP: '00020', MATNR: '000000000047012500', WERKS: 'A050', MATKL: 'CH99', MENGE: '90', NETWR: '2400.00', ELIKZ: '' },
    { EBELN: '4500155756', BUKRS: 'CN01', LIFNR: '0000810082', EBELP: '00030', MATNR: '000000000047011208', WERKS: 'A050', MATKL: 'CH02', MENGE: '120', NETWR: '3100.00', ELIKZ: '' },
    // 4500155757: Plant is B020 (fails WHERE b~werks = 'A050') AND MATKL is CH99 (also triggers post-filter preview!)
    { EBELN: '4500155757', BUKRS: 'CN01', LIFNR: '0000810082', EBELP: '00010', MATNR: '000000000047012500', WERKS: 'B020', MATKL: 'CH99', MENGE: '65', NETWR: '1950.00', ELIKZ: '' },
  ];

  // Standalone EKKO headers (includes 4500155758 which has header in EKKO but 0 items in EKPO!)
  const ekkoHeaders = [
    { EBELN: '4500155753', BUKRS: 'CN01', BSART: 'NB', LIFNR: '0000810082', EKORG: 'P001', EKGRP: '001', FRGKE: 'R' },
    { EBELN: '4500155754', BUKRS: 'CN01', BSART: 'NB', LIFNR: '0000810082', EKORG: 'P001', EKGRP: '001', FRGKE: 'R' },
    { EBELN: '4500155755', BUKRS: 'CN01', BSART: 'NB', LIFNR: '0000810099', EKORG: 'P001', EKGRP: '001', FRGKE: 'R' },
    { EBELN: '4500155756', BUKRS: 'CN01', BSART: 'NB', LIFNR: '0000810082', EKORG: 'P001', EKGRP: '001', FRGKE: 'R' },
    { EBELN: '4500155757', BUKRS: 'CN01', BSART: 'NB', LIFNR: '0000810082', EKORG: 'P001', EKGRP: '002', FRGKE: 'B' },
    { EBELN: '4500155758', BUKRS: 'CN01', BSART: 'NB', LIFNR: '0000810082', EKORG: 'P001', EKGRP: '001', FRGKE: 'B' },
  ];

  const ekpoItems = poRows.map((r) => ({
    EBELN: r.EBELN,
    EBELP: r.EBELP,
    MATNR: r.MATNR,
    WERKS: r.WERKS,
    MATKL: r.MATKL,
    MENGE: r.MENGE,
    NETWR: r.NETWR,
    ELIKZ: r.ELIKZ,
    LOEKZ: '',
  }));
  const ekbeRows = [
    { EBELN: '4500155753', EBELP: '00010', BELNR: '5000011001', VGABE: '1', MENGE: '35', DMBTR: '700.00' },
    { EBELN: '4500155753', EBELP: '00010', BELNR: '5000011008', VGABE: '1', MENGE: '25', DMBTR: '500.00' },
    { EBELN: '4500155753', EBELP: '00020', BELNR: '5000011009', VGABE: '1', MENGE: '80', DMBTR: '1920.00' },
    { EBELN: '4500155754', EBELP: '00010', BELNR: '5000011015', VGABE: '1', MENGE: '20', DMBTR: '600.00' },
    { EBELN: '4500155755', EBELP: '00010', BELNR: '5000011022', VGABE: '1', MENGE: '30', DMBTR: '1200.00' },
  ];
  const ruleRows = [
    { WERKS: 'A050', MATKL: 'CH01', REL_CODE: '01', ACTIVE: 'X', REMARK: '化工原料自动审批' },
    { WERKS: 'A050', MATKL: 'CH02', REL_CODE: '02', ACTIVE: 'X', REMARK: '辅材二级审批' },
  ];
  const vendorRows = [
    { LIFNR: '0000810082', BUKRS: 'CN01', SPERR: '', AKONT: '0022020100', LOEVM: '', NAME1: 'CSPC 化工材料供应商' },
    { LIFNR: '0000810099', BUKRS: 'CN01', SPERR: '', AKONT: '', LOEVM: '', NAME1: '新准入供应商(未扩财务视图)' },
  ];
  const marvRows = [
    { BUKRS: 'CN01', LFGJA: '2026', LFMON: '12', VMGJA: '2026', VMMON: '11' },
  ];

  const matchWhere = (rows: Array<Record<string, unknown>>, sql: string) => {
    const mWhere = /\bWHERE\s+(.+)$/i.exec(sql);
    if (!mWhere) return rows;
    const eqMatches = [...mWhere[1].matchAll(/([A-Za-z0-9_~]+)\s*=\s*'([^']*)'/g)];
    const inMatches = [...mWhere[1].matchAll(/([A-Za-z0-9_~]+)\s+IN\s*\(([^)]+)\)/gi)];
    return rows.filter((r) => {
      for (const [, rawCol, val] of eqMatches) {
        const col = (rawCol.includes('~') ? rawCol.split('~')[1] : rawCol).toUpperCase();
        if (!(col in r)) continue;
        if (String(r[col] ?? '').trim().toUpperCase() !== val.trim().toUpperCase()) return false;
      }
      for (const [, rawCol, rawList] of inMatches) {
        const col = (rawCol.includes('~') ? rawCol.split('~')[1] : rawCol).toUpperCase();
        if (!(col in r)) continue;
        const vals = [...rawList.matchAll(/'([^']*)'/g)].map((m) => m[1].trim().toUpperCase());
        if (vals.length > 0 && !vals.includes(String(r[col] ?? '').trim().toUpperCase())) return false;
      }
      return true;
    });
  };

  return async (sql, maxRows) => {
    const up = sql.toUpperCase();
    let src: Array<Record<string, unknown>> = [];
    if (up.includes('FROM EKKO') && up.includes('JOIN EKPO')) src = poRows;
    else if (up.includes('FROM EKKO')) src = ekkoHeaders;
    else if (up.includes('FROM EKPO')) src = ekpoItems;
    else if (up.includes('FROM EKBE')) src = ekbeRows;
    else if (up.includes('FROM ZMM_VERIFY_RULE')) src = ruleRows;
    else if (up.includes('FROM LFA1') || up.includes('FROM LFB1')) src = vendorRows;
    else if (up.includes('FROM MARV')) src = marvRows;
    const filtered = matchWhere(src, sql).slice(0, maxRows);
    return { rows: filtered };
  };
}
