import { evaluateTrPreFlightRadar } from '../shared/sap-tr-radar.ts';
import type { SapTrRadarResult } from '../shared/types.ts';

export interface TrRadarDemoScenario {
  id: string;
  trkorr: string;
  label: string;
  build: (sourceServer: string, targetServer: string) => SapTrRadarResult;
}

const DEMO_ZSDI005_F01_DEV = `*&---------------------------------------------------------------------*
*& Include ZSDI005_F01 — MES 发货过账接口核心处理
*&---------------------------------------------------------------------*
FORM frm_process_mes_delivery.
  DATA: lo_json TYPE REF TO zcl_mes_json_helper,
        ls_log  TYPE zsdti005_log.

  CREATE OBJECT lo_json.
  lo_json->parse_payload( iv_raw = gv_payload ).

  SELECT vbeln, posnr, matnr, lfimg, lgort
    FROM lips
    INTO TABLE @DATA(lt_lips)
    WHERE vbeln = @gs_head-vbeln.

  IF lt_lips IS INITIAL.
    MESSAGE e024(zsd) WITH gs_head-vbeln.
    RETURN.
  ENDIF.

  ls_log-zbtype     = 'GI_OUT'.
  ls_log-vbeln      = gs_head-vbeln.
  ls_log-zbatch_src = gs_head-batch_origin.
  MODIFY zsdti005_log FROM ls_log.

  CALL FUNCTION 'ZFM_MES_CALLBACK_NOTIFY'
    EXPORTING
      iv_vbeln = gs_head-vbeln.
ENDFORM.`;

const DEMO_ZSDI005_F01_QAS = `*&---------------------------------------------------------------------*
*& Include ZSDI005_F01 — MES 发货过账接口核心处理
*&---------------------------------------------------------------------*
FORM frm_process_mes_delivery.
  DATA: ls_log TYPE zsdti005_log.

  " QAS Hotfix 2026-12-22 by LIUY: A050 工厂直发单免检库存地点豁免
  IF gs_head-werks = 'A050' AND gs_head-zbtype = 'DIRECT'.
    PERFORM frm_bypass_gi_check.
    RETURN.
  ENDIF.

  SELECT vbeln, posnr, matnr, lfimg, lgort
    FROM lips
    INTO TABLE @DATA(lt_lips)
    WHERE vbeln = @gs_head-vbeln.

  ls_log-zbtype = 'GI_OUT'.
  ls_log-vbeln  = gs_head-vbeln.
  MODIFY zsdti005_log FROM ls_log.

  CALL FUNCTION 'ZFM_MES_CALLBACK_NOTIFY'
    EXPORTING
      iv_vbeln = gs_head-vbeln.
ENDFORM.`;

const DEMO_ZMMC0019_F01_DEV = `FORM frm_check_and_release.
  DATA: ls_rule TYPE zmm_verify_rule,
        ls_rlog TYPE zmm_release_log.

  SELECT SINGLE * FROM zmm_verify_rule
    WHERE werks = @ls_po-werks
      AND matkl = @ls_po-matkl
      AND active = 'X'
    INTO @ls_rule.
  IF sy-subrc <> 0.
    MESSAGE e012(zmm) WITH ls_po-ebeln.
    RETURN.
  ENDIF.

  ls_rlog-ebeln = ls_po-ebeln.
  ls_rlog-rel_code = ls_rule-rel_code.
  MODIFY zmm_release_log FROM ls_rlog.
ENDFORM.`;

const DEMO_ZMMC0019_F01_QAS = `FORM frm_check_and_release.
  DATA: ls_rule TYPE zmm_verify_rule,
        ls_rlog TYPE zmm_release_log.

  SELECT SINGLE * FROM zmm_verify_rule
    WHERE werks = @ls_po-werks
      AND matkl = @ls_po-matkl
    INTO @ls_rule.
  IF sy-subrc <> 0.
    MESSAGE e012(zmm) WITH ls_po-ebeln.
    RETURN.
  ENDIF.

  ls_rlog-ebeln = ls_po-ebeln.
  MODIFY zmm_release_log FROM ls_rlog.
ENDFORM.`;

export const TR_RADAR_DEMO_SCENARIOS: TrRadarDemoScenario[] = [
  {
    id: 'demo-blocked-tr',
    trkorr: 'DEVK904812',
    label: '演示: DEVK904812 · MES发货接口增强 (3项阻断 + 代码覆盖)',
    build: (sourceServer, targetServer) =>
      evaluateTrPreFlightRadar({
        trDetail: {
          trkorr: 'DEVK904812',
          owner: 'ZHANGW',
          status: 'D',
          statusText: '可修改',
          description: 'SD: MES发货过账接口日志增强与回调优化',
          objects: [
            { pgmid: 'R3TR', objectType: 'PROG', objectName: 'ZSDI005' },
            { pgmid: 'R3TR', objectType: 'INCL', objectName: 'ZSDI005_F01' },
          ],
          tasks: [],
        },
        sourceServer,
        targetServer,
        devSources: [
          {
            objectType: 'INCL',
            objectName: 'ZSDI005_F01',
            sourceText: DEMO_ZSDI005_F01_DEV,
          },
        ],
        targetSources: {
          'INCL:ZSDI005_F01': DEMO_ZSDI005_F01_QAS,
          ZSDI005_F01: DEMO_ZSDI005_F01_QAS,
        },
        devPackages: {
          ZSDI005: 'ZSD_MES',
          ZSDI005_F01: 'ZSD_MES',
          ZCL_MES_JSON_HELPER: '$TMP',
          ZSDTI005_LOG: 'ZSD_MES',
          ZFM_MES_CALLBACK_NOTIFY: 'ZSD_MES',
        },
        devOpenLocks: {
          'ZSDTI005_LOG.ZBATCH_SRC': [{ trkorr: 'DEVK904799', owner: 'WANGM' }],
          ZSDTI005_LOG: [{ trkorr: 'DEVK904799', owner: 'WANGM' }],
          ZSDI005_F01: [{ trkorr: 'DEVK904820', owner: 'LIUY' }],
        },
        targetExists: {
          'TABL:ZSDTI005_LOG': true,
          ZSDTI005_LOG: true,
          'TABL_FIELD:ZSDTI005_LOG.ZBATCH_SRC': false,
          'FUNC:ZFM_MES_CALLBACK_NOTIFY': true,
          ZFM_MES_CALLBACK_NOTIFY: true,
          'MSAG_MSG:ZSD.024': false,
        },
        hotfixNotes: {
          ZSDI005_F01: `${targetServer} 现行版包含 LIUY 紧急修复的 A050 工厂直发单豁免分支 (L7-L11)，当前 DEV 代码未合并该段逻辑，直接传输将冲掉生产热修。`,
        },
        durationMs: 215,
        isDemo: true,
      }),
  },
  {
    id: 'demo-safe-tr',
    trkorr: 'DEVK904835',
    label: '演示: DEVK904835 · 采购核销规则优化 (检查通过)',
    build: (sourceServer, targetServer) =>
      evaluateTrPreFlightRadar({
        trDetail: {
          trkorr: 'DEVK904835',
          owner: 'ZHANGW',
          status: 'D',
          statusText: '可修改',
          description: 'MM: ZMMC0019 采购订单核销规则增加 ACTIVE 标识过滤',
          objects: [{ pgmid: 'R3TR', objectType: 'INCL', objectName: 'ZMMC0019_F01' }],
          tasks: [],
        },
        sourceServer,
        targetServer,
        devSources: [
          {
            objectType: 'INCL',
            objectName: 'ZMMC0019_F01',
            sourceText: DEMO_ZMMC0019_F01_DEV,
          },
        ],
        targetSources: {
          'INCL:ZMMC0019_F01': DEMO_ZMMC0019_F01_QAS,
          ZMMC0019_F01: DEMO_ZMMC0019_F01_QAS,
        },
        devPackages: {
          ZMMC0019_F01: 'ZMM_PUR',
          ZMM_VERIFY_RULE: 'ZMM_PUR',
          ZMM_RELEASE_LOG: 'ZMM_PUR',
        },
        devOpenLocks: {},
        targetExists: {
          'TABL:ZMM_VERIFY_RULE': true,
          ZMM_VERIFY_RULE: true,
          'TABL:ZMM_RELEASE_LOG': true,
          ZMM_RELEASE_LOG: true,
          'MSAG_MSG:ZMM.012': true,
        },
        durationMs: 164,
        isDemo: true,
      }),
  },
];
