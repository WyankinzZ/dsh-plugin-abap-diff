import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  buildDemoInterfaceXrayResult,
  INTERFACE_XRAY_DEMO_SCENARIOS,
} from '../client/biz-interface-samples.ts';
import { formatCompactCopilotContext } from '../client/copilot-bridge.ts';
import { ABAP_FLOW_DEMO_SAMPLES } from '../client/abap-flow-samples.ts';
import { TR_RADAR_DEMO_SCENARIOS } from '../client/tr-radar-samples.ts';
import {
  buildHighlightedExcelHtml,
  createStarterMappingProfiles,
  parseMappingRulesFromPaste,
} from '../client/upgrade-rules-store.ts';
import { getSapTableSchema } from '../host/sap-business.ts';
import { analyzeAbapUpgradeAudit } from '../shared/abap-upgrade-analyzer.ts';
import { parseExternalInterfacePayload } from '../shared/sap-interface-xray.ts';
import { extractAbapCustomDependencies } from '../shared/sap-tr-radar.ts';
import {
  createAntigravityMcpAppHandler,
  SAP_LENS_UI_MIME_TYPE,
  SAP_LENS_UI_RESOURCE_URI,
} from './mcp-app-server.ts';

test('Antigravity MCP App: initialize, resources, entrypoints, KV, reverse-control focus_sap_lens, and in-memory sap_lens_rpc', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sap-lens-agy-'));
  const htmlFile = path.join(tmpDir, 'app.html');
  const dataDir = path.join(tmpDir, 'data');
  const serversFile = path.join(dataDir, 'servers.json');
  await fs.mkdir(dataDir, { recursive: true });
  await fs.writeFile(htmlFile, '<!DOCTYPE html><html><body>SAP Lens Test</body></html>', 'utf8');
  await fs.writeFile(serversFile, JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), servers: [] }), 'utf8');

  const app = createAntigravityMcpAppHandler({
    dataDir,
    htmlPath: htmlFile,
    configPath: serversFile,
  });

  try {
    // 1. Initialize handshake
    const initRes = (await app.handleRequest({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-03-26' },
    })) as { result: { protocolVersion: string; capabilities: Record<string, unknown>; serverInfo: { name: string } } };
    assert.equal(initRes.result.protocolVersion, '2025-03-26');
    assert.equal(initRes.result.serverInfo.name, 'sap-lens');
    assert.ok(initRes.result.capabilities.tools);
    assert.ok(initRes.result.capabilities.resources);

    // 2. Resources list & read
    const resList = (await app.handleRequest({
      jsonrpc: '2.0',
      id: 2,
      method: 'resources/list',
    })) as { result: { resources: Array<{ uri: string; mimeType: string }> } };
    assert.equal(resList.result.resources.length, 1);
    assert.equal(resList.result.resources[0].uri, SAP_LENS_UI_RESOURCE_URI);
    assert.equal(resList.result.resources[0].mimeType, SAP_LENS_UI_MIME_TYPE);

    const resRead = (await app.handleRequest({
      jsonrpc: '2.0',
      id: 3,
      method: 'resources/read',
      params: { uri: SAP_LENS_UI_RESOURCE_URI },
    })) as { result: { contents: Array<{ uri: string; mimeType: string; text: string }> } };
    assert.ok(resRead.result.contents[0].text.includes('SAP Lens Test'));

    // 3. Tools list includes open_sap_lens, focus_sap_lens, sap_lens_interface_xray, sap_lens_tr_radar
    const toolsRes = (await app.handleRequest({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/list',
    })) as {
      result: {
        tools: Array<{
          name: string;
          _meta?: {
            ui?: { resourceUri?: string; visibility?: string[] };
            'com.google.antigravity/ui'?: { entrypoints?: Array<{ type: string; title: string }> };
          };
        }>;
      };
    };
    const toolNames = toolsRes.result.tools.map((t) => t.name);
    assert.ok(toolNames.includes('open_sap_lens'));
    assert.ok(toolNames.includes('focus_sap_lens'));
    assert.ok(toolNames.includes('sap_lens_interface_xray'));
    assert.ok(toolNames.includes('sap_lens_tr_radar'));

    const openTool = toolsRes.result.tools.find((t) => t.name === 'open_sap_lens')!;
    const epTypes = (openTool._meta?.['com.google.antigravity/ui']?.entrypoints ?? []).map((e) => e.type);
    assert.deepEqual(epTypes, ['aux_pane', 'global']);

    // 4. Reverse control: focus_sap_lens -> sap_lens_poll_cmd
    const focusRes = (await app.handleRequest({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: {
        name: 'focus_sap_lens',
        arguments: {
          tab: 'explorer',
          explorerSubView: 'tr_radar',
          trkorr: 'devk904812',
          serverName: 'abap-adt-cspc',
          targetServerName: 'abap-adt-cspc-qas',
        },
      },
    })) as { result: { structuredContent: { seq: number; trkorr: string; explorerSubView: string } } };
    assert.equal(focusRes.result.structuredContent.seq, 1);
    assert.equal(focusRes.result.structuredContent.trkorr, 'DEVK904812');
    assert.equal(focusRes.result.structuredContent.explorerSubView, 'tr_radar');

    const pollRes = (await app.handleRequest({
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: { name: 'sap_lens_poll_cmd', arguments: { afterSeq: 0 } },
    })) as { result: { structuredContent: { cmd: { seq: number; trkorr: string } | null } } };
    assert.equal(pollRes.result.structuredContent.cmd?.seq, 1);
    assert.equal(pollRes.result.structuredContent.cmd?.trkorr, 'DEVK904812');

    const pollCaughtUp = (await app.handleRequest({
      jsonrpc: '2.0',
      id: 7,
      method: 'tools/call',
      params: { name: 'sap_lens_poll_cmd', arguments: { afterSeq: 1 } },
    })) as { result: { structuredContent: { cmd: unknown } } };
    assert.equal(pollCaughtUp.result.structuredContent.cmd, null);

    // 5. KV persistence & in-memory sap_lens_rpc
    await app.handleRequest({
      jsonrpc: '2.0',
      id: 8,
      method: 'tools/call',
      params: { name: 'sap_lens_kv_save', arguments: { entries: { 'sap-lens:fav': 'ZMMC0019' } } },
    });
    const kvLoad = (await app.handleRequest({
      jsonrpc: '2.0',
      id: 9,
      method: 'tools/call',
      params: { name: 'sap_lens_kv_load', arguments: {} },
    })) as { result: { structuredContent: { entries: Record<string, string> } } };
    assert.equal(kvLoad.result.structuredContent.entries['sap-lens:fav'], 'ZMMC0019');

    const stateRes = (await app.handleRequest({
      jsonrpc: '2.0',
      id: 10,
      method: 'tools/call',
      params: { name: 'sap_lens_rpc', arguments: { method: 'GET', path: '/dsh-abap-diff/state', afterSeq: 1 } },
    })) as { result: { structuredContent: { status: number; data: { version: number } } } };
    assert.equal(stateRes.result.structuredContent.status, 200);

    // 6. Antigravity AI Explain models + prepare/submit/poll roundtrip + llm-config persistence
    const modelsRes = (await app.handleRequest({
      jsonrpc: '2.0',
      id: 11,
      method: 'tools/call',
      params: { name: 'sap_lens_rpc', arguments: { method: 'GET', path: '/dsh-abap-diff/sap/biz/llm-models' } },
    })) as { result: { structuredContent: { status: number; data: { available: boolean; models: Array<{ provider: string; model: string }> } } } };
    assert.equal(modelsRes.result.structuredContent.status, 200);
    assert.equal(modelsRes.result.structuredContent.data.available, true);
    assert.ok(modelsRes.result.structuredContent.data.models.some((m) => m.provider === 'antigravity' && m.model === 'background'));

    const prepRes = (await app.handleRequest({
      jsonrpc: '2.0',
      id: 12,
      method: 'tools/call',
      params: {
        name: 'sap_lens_ai_explain_prepare',
        arguments: {
          request: {
            scope: 'unit',
            objectName: 'ZMMC0019',
            objectType: 'PROG',
            targetName: 'FRM_CHECK_AND_RELEASE',
            codeSlice: 'FORM frm_check_and_release.\n  SELECT SINGLE * FROM zmm_verify_rule INTO @ls_rule.\nENDFORM.',
          },
        },
      },
    })) as { result: { structuredContent: { requestId: string; promptText: string; estimatedPromptTokens: number } } };
    assert.ok(prepRes.result.structuredContent.requestId.startsWith('ai_'));
    assert.ok(prepRes.result.structuredContent.promptText.includes('sap_lens_submit_ai_explain'));

    const pollPending = (await app.handleRequest({
      jsonrpc: '2.0',
      id: 13,
      method: 'tools/call',
      params: { name: 'sap_lens_ai_explain_poll', arguments: { requestId: prepRes.result.structuredContent.requestId } },
    })) as { result: { structuredContent: { status: string } } };
    assert.equal(pollPending.result.structuredContent.status, 'pending');

    await app.handleRequest({
      jsonrpc: '2.0',
      id: 14,
      method: 'tools/call',
      params: {
        name: 'sap_lens_submit_ai_explain',
        arguments: {
          requestId: prepRes.result.structuredContent.requestId,
          purpose: '校验工厂与物料组核销规则并自动审批采购订单',
          steps: ['查询核销规则表 ZMM_VERIFY_RULE', '未命中则报错拦截'],
          notes: { L2: '查询核销规则' },
          gotcha: '规则表缺失将直接阻断审批',
        },
      },
    });

    const pollDone = (await app.handleRequest({
      jsonrpc: '2.0',
      id: 15,
      method: 'tools/call',
      params: { name: 'sap_lens_ai_explain_poll', arguments: { requestId: prepRes.result.structuredContent.requestId } },
    })) as { result: { structuredContent: { status: string; result: { purpose: string; steps: string[] } } } };
    assert.equal(pollDone.result.structuredContent.status, 'done');
    assert.ok(pollDone.result.structuredContent.result.purpose.includes('核销规则'));
    assert.equal(pollDone.result.structuredContent.result.steps.length, 2);

    const saveCfgRes = (await app.handleRequest({
      jsonrpc: '2.0',
      id: 16,
      method: 'tools/call',
      params: {
        name: 'sap_lens_rpc',
        arguments: {
          method: 'POST',
          path: '/dsh-abap-diff/sap/biz/llm-config',
          body: JSON.stringify({
            provider: 'deepseek',
            baseUrl: 'https://api.deepseek.com/v1',
            model: 'deepseek-chat',
            apiKey: 'sk-test-1234',
          }),
        },
      },
    })) as { result: { structuredContent: { status: number; data: { configured: boolean; hasApiKey: boolean; apiKey?: string } } } };
    assert.equal(saveCfgRes.result.structuredContent.status, 200);
    assert.equal(saveCfgRes.result.structuredContent.data.configured, true);
    assert.equal(saveCfgRes.result.structuredContent.data.hasApiKey, true);
    assert.equal(saveCfgRes.result.structuredContent.data.apiKey, undefined);
  } finally {
    await app.dispose();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('Feature #1: 4-Stage Interface Payload X-Ray parses JSON & XML, catches dropped/truncated/unpadded fields, and compiles RFC args', () => {
  // Double-encoded JSON from Z*LOG cell unwraps cleanly
  const wrapped = JSON.stringify('{"head":{"vbeln":"80014520"}}');
  const parsedWrapped = parseExternalInterfacePayload(wrapped);
  assert.equal(parsedWrapped.format, 'json');
  assert.equal(parsedWrapped.leaves[0].rawValue, '80014520');

  // Scenario 1: OA BP JSON (catches bankAcctNo unmapped drop, NAME_ORG1 > 40 truncation, ALPHA pad 810082 -> 0000810082, BUT000 live DB match)
  const bpScenario = INTERFACE_XRAY_DEMO_SCENARIOS[0];
  const bpRes = buildDemoInterfaceXrayResult(bpScenario, 'LOG-0912', undefined, 'abap-adt-cspc');
  assert.equal(bpRes.verdict, 'has_drops_or_blocks');
  assert.equal(bpRes.stats.unmappedDropCount, 1);

  const dropped = bpRes.items.find((i) => i.externalKey === 'bankAcctNo');
  assert.ok(dropped);
  assert.equal(dropped.status, 'unmapped_drop');

  const paddedBp = bpRes.items.find((i) => i.rfcField === 'BPHEADER');
  assert.ok(paddedBp);
  assert.equal(paddedBp.transformedValue, '0000810082');
  assert.equal(paddedBp.targetTable, 'BUT000');
  assert.equal(paddedBp.liveDbValue, '0000810082');
  assert.equal(paddedBp.status, 'value_transformed');

  const truncatedName = bpRes.items.find((i) => i.rfcField === 'NAME_ORG1');
  assert.ok(truncatedName);
  assert.equal(truncatedName.status, 'truncated_risk');
  assert.equal(truncatedName.transformedValue?.length, 40);

  // Compiled RFC parameters ready for 1-click TestRun
  const isPartner = bpRes.compiledRfcArgs.params.IS_PARTNER as Record<string, unknown>;
  assert.equal(isPartner.BPHEADER, '810082');
  assert.equal(isPartner.IDNUMBER, '91441300712345678X');

  // Scenario 2: MES Delivery XML (catches missing ALPHA on VBELN querying LIKP + WAREHOUSE_ZONE unmapped + IT_ITEMS table compilation)
  const mesScenario = INTERFACE_XRAY_DEMO_SCENARIOS[1];
  const mesRes = buildDemoInterfaceXrayResult(mesScenario, 'MES-5501', undefined, 'abap-adt-cspc');
  assert.equal(mesRes.payloadFormat, 'xml');
  const vbelnItem = mesRes.items.find((i) => i.rfcField === 'VBELN');
  assert.ok(vbelnItem);
  assert.equal(vbelnItem.status, 'missing_alpha');
  assert.equal(mesRes.compiledRfcArgs.tables.IT_ITEMS?.length, 1);
  assert.equal(mesRes.compiledRfcArgs.tables.IT_ITEMS[0].MATNR, '000000000047012500');
});

test('Feature #3 & #4: TR Go-Live Radar catches $TMP bombs, missing QAS fields/messages, hotfix overwrites, and formats compact Co-Pilot context', () => {
  // Verify local variable prefixes (ls_z..., gv_z..., lt_z..., cns_z...) are NOT misclassified as custom DDIC objects
  const deps = extractAbapCustomDependencies(
    `
    * Full line comment referencing ZFAKE_COMMENT_TABLE
    DATA: lv_zflag TYPE c,
          lt_zrows TYPE STANDARD TABLE OF zsdti005_log,
          ls_zrow  TYPE zsdti005_log,
          lo_util  TYPE REF TO zcl_mes_helper.
    CONSTANTS cns_zid001 TYPE char6 VALUE 'ZID001'.
    ls_zrow-zbatch_src = 'MES'. " inline comment ZFAKE2
    MESSAGE e024(zsd).
    CALL FUNCTION 'ZFM_NOTIFY'.
    `,
    { objectType: 'PROG', objectName: 'ZSDI005' },
  );
  const depKeys = deps.map((d) => `${d.refType}:${d.refName}${d.subName ? `.${d.subName}` : ''}`);
  assert.ok(depKeys.includes('TABL:ZSDTI005_LOG'));
  assert.ok(depKeys.includes('TABL_FIELD:ZSDTI005_LOG.ZBATCH_SRC'));
  assert.ok(depKeys.includes('CLAS:ZCL_MES_HELPER'));
  assert.ok(depKeys.includes('MSAG_MSG:ZSD.024'));
  assert.ok(depKeys.includes('FUNC:ZFM_NOTIFY'));
  assert.ok(!depKeys.some((k) => k.includes('LV_ZFLAG') || k.includes('CNS_ZID001') || k.includes('ZFAKE')));

  // Blocked TR scenario
  const blocked = TR_RADAR_DEMO_SCENARIOS[0].build('abap-adt-cspc', 'abap-adt-cspc-qas');
  assert.equal(blocked.verdict, 'blocked');
  assert.equal(blocked.blockerCount, 3);
  assert.ok(blocked.findings.some((f) => f.kind === 'tmp_bomb' && f.refName === 'ZCL_MES_JSON_HELPER'));
  assert.ok(
    blocked.findings.some(
      (f) => f.kind === 'missing_in_target' && f.refName === 'ZSDTI005_LOG-ZBATCH_SRC' && f.lockedInTr === 'DEVK904799',
    ),
  );
  assert.ok(blocked.findings.some((f) => f.kind === 'missing_in_target' && f.refName === 'ZSD 024'));
  assert.ok(blocked.findings.some((f) => f.kind === 'target_drift'));

  // Safe TR scenario
  const safe = TR_RADAR_DEMO_SCENARIOS[1].build('abap-adt-cspc', 'abap-adt-cspc-qas');
  assert.equal(safe.verdict, 'safe');
  assert.equal(safe.blockerCount, 0);

  // Co-Pilot compact context (< 150 tokens / < 500 chars)
  const ctxText = formatCompactCopilotContext({
    view: 'explorer/tr-radar',
    serverName: 'abap-adt-cspc -> abap-adt-cspc-qas',
    objectType: 'TR',
    objectName: blocked.trkorr,
    headline: blocked.headline,
    facts: blocked.findings.map((f) => f.title),
  });
  assert.ok(ctxText.includes('[SAP Lens Active Focus]'));
  assert.ok(ctxText.length < 600);
});

test('Performance caches: SAP DDIC schema TTL + in-flight dedup + ctx isolation, and Antigravity HTML hot-reload cache', async () => {
  const makeMockCtx = () => {
    let sqlCalls = 0;
    const tool = {
      name: 'mcp__abap-adt-ds4-110__SAP',
      async execute(_args: Record<string, unknown>) {
        sqlCalls += 1;
        await new Promise((r) => setTimeout(r, 15));
        const sql = String((_args.params as Record<string, unknown> | undefined)?.sql_query ?? '').toLowerCase();
        const respond = (payload: unknown) => ({ content: [{ type: 'text', text: JSON.stringify(payload) }] });
        if (sql.includes('from dd02t')) {
          return respond({ columns: [{ name: 'DDTEXT' }, { name: 'DDLANGUAGE' }], rows: [{ DDTEXT: '采购凭证抬头', DDLANGUAGE: '1' }] });
        }
        if (sql.includes('from dd03l')) {
          return respond({
            columns: [
              { name: 'FIELDNAME' }, { name: 'KEYFLAG' }, { name: 'ROLLNAME' }, { name: 'DOMNAME' },
              { name: 'DATATYPE' }, { name: 'LENG' }, { name: 'POSITION' }, { name: 'DDLANGUAGE' },
              { name: 'DDTEXT' }, { name: 'SCRTEXT_M' },
            ],
            rows: [
              { FIELDNAME: 'EBELN', KEYFLAG: 'X', ROLLNAME: 'EBELN', DOMNAME: 'EBELN', DATATYPE: 'CHAR', LENG: '10', POSITION: '0002', DDLANGUAGE: '1', DDTEXT: '采购凭证号', SCRTEXT_M: '采购订单' },
            ],
          });
        }
        return respond({ columns: [], rows: [] });
      },
    };
    const ctx = {
      tools: {
        get: (n: string) => (n === tool.name ? tool : undefined),
        getAll: () => [tool],
      },
    };
    return { ctx, getSqlCalls: () => sqlCalls };
  };

  // 1. Concurrent requests deduplicate, second sequential call hits cache, forceRefresh bypasses cache
  const a = makeMockCtx();
  const [s1, s2] = await Promise.all([
    getSapTableSchema(a.ctx, { serverName: 'abap-adt-ds4-110', tableName: 'EKKO' }),
    getSapTableSchema(a.ctx, { serverName: 'abap-adt-ds4-110', tableName: 'EKKO' }),
  ]);
  const callsAfterConcurrent = a.getSqlCalls();
  assert.equal(s1.tableName, 'EKKO');
  assert.equal(s2.tableName, 'EKKO');
  assert.ok(callsAfterConcurrent > 0);

  const s3 = await getSapTableSchema(a.ctx, { serverName: 'abap-adt-ds4-110', tableName: 'EKKO' });
  assert.equal(a.getSqlCalls(), callsAfterConcurrent, 'repeat call should hit 5m TTL cache with 0 SAP SQL');
  assert.equal(s3.fields.length, 1);

  await getSapTableSchema(a.ctx, { serverName: 'abap-adt-ds4-110', tableName: 'EKKO', forceRefresh: true });
  assert.ok(a.getSqlCalls() > callsAfterConcurrent, 'forceRefresh should bypass TTL cache');

  // 2. Different ctx instances never share cache state
  const b = makeMockCtx();
  await getSapTableSchema(b.ctx, { serverName: 'abap-adt-ds4-110', tableName: 'EKKO' });
  assert.ok(b.getSqlCalls() > 0);

  // 3. Antigravity HTML resource cache serves warm copies and invalidates immediately when file changes
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sap-lens-perf-'));
  const htmlFile = path.join(tmpDir, 'app.html');
  const dataDir = path.join(tmpDir, 'data');
  await fs.mkdir(dataDir, { recursive: true });
  await fs.writeFile(htmlFile, '<!DOCTYPE html><html><body>v1</body></html>', 'utf8');
  const app = createAntigravityMcpAppHandler({ dataDir, htmlPath: htmlFile });
  try {
    const r1 = (await app.handleRequest({ jsonrpc: '2.0', id: 1, method: 'resources/read', params: { uri: SAP_LENS_UI_RESOURCE_URI } })) as any;
    assert.ok(r1.result.contents[0].text.includes('v1'));
    const r2 = (await app.handleRequest({ jsonrpc: '2.0', id: 2, method: 'resources/read', params: { uri: SAP_LENS_UI_RESOURCE_URI } })) as any;
    assert.equal(r2.result.contents[0].text, r1.result.contents[0].text);
    await new Promise((r) => setTimeout(r, 30));
    await fs.writeFile(htmlFile, '<!DOCTYPE html><html><body>v2-rebuilt-bundle</body></html>', 'utf8');
    const r3 = (await app.handleRequest({ jsonrpc: '2.0', id: 3, method: 'resources/read', params: { uri: SAP_LENS_UI_RESOURCE_URI } })) as any;
    assert.ok(r3.result.contents[0].text.includes('v2-rebuilt-bundle'));
  } finally {
    await app.dispose();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('Antigravity native hooks.json bridge: captures external SAP MCP calls, enforces readOnlyLock deny, and ingests into MCP Monitor + ShadowGit Diff', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sap-lens-hook-e2e-'));
  const htmlFile = path.join(tmpDir, 'app.html');
  const dataRoot = path.join(tmpDir, 'plugin-data');
  const dataDir = path.join(dataRoot, 'data');
  const serversFile = path.join(dataRoot, 'servers.json');
  await fs.mkdir(dataDir, { recursive: true });
  await fs.writeFile(htmlFile, '<!DOCTYPE html><html><body>Hook Test</body></html>', 'utf8');
  await fs.writeFile(
    serversFile,
    JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), servers: [] }),
    'utf8',
  );
  // Pre-seed readOnlyLock on QAS system
  await fs.writeFile(
    path.join(dataDir, 'settings.json'),
    JSON.stringify({
      autoStart: true,
      monitorMcp: true,
      maxSessions: 50,
      maxMcpEvents: 300,
      serverProfiles: {
        'abap-adt-qs4-600': { envTag: 'qas', readOnlyLock: true },
      },
    }),
    'utf8',
  );

  const hookScript = path.resolve('src/antigravity/hook-runner.ts');
  const runHook = (phase: 'pre' | 'post', payload: Record<string, unknown>) => {
    const out = execFileSync(
      process.execPath,
      ['--experimental-strip-types', hookScript, phase],
      {
        input: JSON.stringify(payload),
        encoding: 'utf8',
        env: { ...process.env, PLUGIN_DATA: dataRoot },
      },
    );
    return JSON.parse(out.trim() || '{}') as Record<string, unknown>;
  };

  // 1. Pre/Post on read-only SAP query via call_mcp_tool (PascalCase args)
  const preRead = runHook('pre', {
    conversationId: 'conv-agy-1',
    stepIdx: 3,
    lastUserInput: '帮我查一下 EKKO 表数据',
    toolCall: {
      id: 'call_read_1',
      name: 'call_mcp_tool',
      args: {
        ServerName: 'abap-adt-ds4-110',
        ToolName: 'SAP',
        Arguments: {
          action: 'query',
          target: 'SQL',
          params: { sql_query: 'SELECT ebeln FROM ekko', max_rows: 10 },
        },
      },
    },
  });
  assert.deepEqual(preRead, {});
  const postRead = runHook('post', {
    conversationId: 'conv-agy-1',
    stepIdx: 3,
    lastUserInput: '帮我查一下 EKKO 表数据',
    toolCall: {
      id: 'call_read_1',
      name: 'call_mcp_tool',
      args: {
        ServerName: 'abap-adt-ds4-110',
        ToolName: 'SAP',
        Arguments: {
          action: 'query',
          target: 'SQL',
          params: { sql_query: 'SELECT ebeln FROM ekko', max_rows: 10 },
        },
      },
    },
  });
  assert.deepEqual(postRead, {});

  // 2. Pre on write to readOnlyLocked QAS system -> must DENY!
  const preBlocked = runHook('pre', {
    conversationId: 'conv-agy-1',
    stepIdx: 4,
    lastUserInput: '修改 QAS 程序',
    toolCall: {
      id: 'call_block_1',
      name: 'mcp_tool',
      args: {
        serverName: 'abap-adt-qs4-600',
        toolName: 'SAP',
        arguments: {
          action: 'edit',
          target: 'PROG ZTEST_LOCK',
          params: { source: 'REPORT ztest_lock.' },
        },
      },
    },
  });
  assert.equal(preBlocked.decision, 'deny');
  assert.match(String(preBlocked.reason || ''), /READONLY_LOCKED/);

  // 3. Pre/Post on WriteSource to unlocked DEV system -> auto-starts tracking & records Diff!
  const preEdit = runHook('pre', {
    conversationId: 'conv-agy-1',
    stepIdx: 5,
    lastUserInput: '修改 ZDEMO_PROG',
    toolCall: {
      id: 'call_edit_1',
      name: 'call_mcp_tool',
      args: {
        ServerName: 'abap-adt-ds4-110',
        ToolName: 'WriteSource',
        Arguments: {
          object_type: 'PROG',
          name: 'ZDEMO_PROG',
          source: "REPORT zdemo_prog.\nWRITE: / 'hello'.\n",
        },
      },
    },
  });
  assert.deepEqual(preEdit, {});
  runHook('post', {
    conversationId: 'conv-agy-1',
    stepIdx: 5,
    lastUserInput: '修改 ZDEMO_PROG',
    toolCall: {
      id: 'call_edit_1',
      name: 'call_mcp_tool',
      args: {
        ServerName: 'abap-adt-ds4-110',
        ToolName: 'WriteSource',
        Arguments: {
          object_type: 'PROG',
          name: 'ZDEMO_PROG',
          source: "REPORT zdemo_prog.\nWRITE: / 'hello'.\n",
        },
      },
    },
  });

  // 4. Boot MCP App server pointing at same dataRoot -> events & Diff must be ingested immediately
  const app = createAntigravityMcpAppHandler({
    dataDir: dataRoot,
    htmlPath: htmlFile,
    configPath: serversFile,
  });
  try {
    // Also invoke a self model tool (`sap_lens_list_servers`)
    await app.handleRequest({
      jsonrpc: '2.0',
      id: 10,
      method: 'tools/call',
      params: { name: 'sap_lens_list_servers', arguments: {} },
    });

    const eventsRes = (await app.handleRequest({
      jsonrpc: '2.0',
      id: 11,
      method: 'tools/call',
      params: {
        name: 'sap_lens_rpc',
        arguments: { method: 'GET', path: '/dsh-abap-diff/mcp-events?limit=50' },
      },
    })) as any;
    assert.equal(eventsRes.result.structuredContent.status, 200);
    const events = eventsRes.result.structuredContent.data.events as Array<Record<string, unknown>>;
    assert.ok(events.length >= 4, `expected >= 4 recorded MCP events, got ${events.length}`);

    const readEv = events.find((e) => e.callId === 'call_read_1');
    assert.ok(readEv, 'should capture call_mcp_tool read event');
    assert.equal(readEv.serverName, 'abap-adt-ds4-110');
    assert.equal(readEv.status, 'success');
    assert.equal(readEv.dshSessionId, 'conv-agy-1');

    const blockEv = events.find((e) => e.callId === 'call_block_1');
    assert.ok(blockEv, 'should capture readOnlyLock blocked event');
    assert.equal(blockEv.serverName, 'abap-adt-qs4-600');
    assert.equal(blockEv.status, 'error');
    assert.match(String(blockEv.purpose), /只读锁定已拦截/);

    const editEv = events.find((e) => e.callId === 'call_edit_1');
    assert.ok(editEv, 'should capture WriteSource edit event');
    assert.equal(editEv.diffChanged, true);

    const selfEv = events.find((e) => e.serverName === 'sap-lens_sap-lens' && e.rawToolName === 'sap_lens_list_servers');
    assert.ok(selfEv, 'should also record direct sap-lens diagnostic tool calls');

    const stateRes = (await app.handleRequest({
      jsonrpc: '2.0',
      id: 12,
      method: 'tools/call',
      params: {
        name: 'sap_lens_rpc',
        arguments: { method: 'GET', path: '/dsh-abap-diff/state' },
      },
    })) as any;
    assert.equal(stateRes.result.structuredContent.data.recording, true);
    assert.ok(stateRes.result.structuredContent.data.activeSummary.filesCount >= 1);
  } finally {
    await app.dispose();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('Universal ABAP Upgrade & Mapping Audit: works across FI BAPI, custom Z* modules, zero-rule baseline, Excel paste & yellow-highlight export', () => {
  // 1. FI BAPI_ACC_DOCUMENT_POST multi-pass sample with starter FI/org rules
  const fiSample = ABAP_FLOW_DEMO_SAMPLES.find((s) => s.id === 'zfi-rinv-upgrade');
  assert.ok(fiSample, 'zfi-rinv-upgrade demo sample should exist');
  const fiRules = createStarterMappingProfiles()[0].rules;
  const fiAudit = analyzeAbapUpgradeAudit(fiSample.sourceText, {
    objectName: fiSample.objectName,
    rules: fiRules,
  });

  const hdrGroup = fiAudit.groups.find((g) => g.bapiParamName === 'DOCUMENTHEADER');
  assert.ok(hdrGroup, 'should extract DOCUMENTHEADER BAPI struct group');
  const compRow = hdrGroup.rows.find((r) => r.fieldName === 'COMP_CODE');
  const docTypeRow = hdrGroup.rows.find((r) => r.fieldName === 'DOC_TYPE');
  const fiscRow = hdrGroup.rows.find((r) => r.fieldName === 'FISC_YEAR');
  assert.ok(compRow && compRow.highlight === 'dynamic_hit', 'COMP_CODE from /BMW/CN_RINV_HDR-BUKRS should highlight as dynamic_hit');
  assert.ok(compRow.sourceDisplay.includes('/BMW/CN_RINV_HDR-BUKRS'));
  assert.ok(docTypeRow && docTypeRow.highlight === 'hardcode_hit', 'DOC_TYPE = LC_KR should expand to KR and highlight as hardcode_hit');
  assert.ok(docTypeRow.suggestedChange.includes('DX'));
  assert.ok(fiscRow && fiscRow.highlight === 'none', 'FISC_YEAR should remain unhighlighted');

  // ACCOUNTGL split into 2 distinct append passes
  const glGroups = fiAudit.groups.filter((g) => g.bapiParamName === 'ACCOUNTGL');
  assert.equal(glGroups.length, 2, 'should split 2 distinct CLEAR..APPEND passes into 2 ACCOUNTGL groups');
  const gl1 = glGroups[0].rows.find((r) => r.fieldName === 'GL_ACCOUNT');
  const gl2 = glGroups[1].rows.find((r) => r.fieldName === 'GL_ACCOUNT');
  assert.equal(gl1?.highlight, 'hardcode_hit');
  assert.equal(gl2?.highlight, 'branch_hit');
  assert.equal(gl2?.isMultiBranch, true);

  // 2. Arbitrary custom Z* module with user-pasted Excel rules (100% module-agnostic!)
  const customAbap = `
REPORT zcustom_wms_dispatch.
CONSTANTS lc_zone TYPE zzone VALUE 'Z01'.
DATA: ls_task TYPE z_wms_task, lt_task TYPE STANDARD TABLE OF z_wms_task.
ls_task-z_zone = lc_zone.
ls_task-z_ship_mode = 'AIR'.
ls_task-created_by = sy-uname.
APPEND ls_task TO lt_task.
MODIFY z_wms_task FROM TABLE lt_task.
`;
  const pastedRules = parseMappingRulesFromPaste(
    '字段\t原值\t新值\t备注\n库区(Z_ZONE)\tZ01\tZ99\t新立体库迁移\n发运方式(Z_SHIP_MODE)\tAIR\tSEA\t降本切换',
  );
  assert.equal(pastedRules.length, 2);
  const customAudit = analyzeAbapUpgradeAudit(customAbap, {
    objectName: 'ZCUSTOM_WMS_DISPATCH',
    rules: pastedRules,
  });
  const dbGroup = customAudit.groups.find((g) => g.kind === 'db_write');
  assert.ok(dbGroup, 'should detect MODIFY Z_WMS_TASK DB write group');
  const zoneRow = dbGroup.rows.find((r) => r.fieldName === 'Z_ZONE');
  const shipRow = dbGroup.rows.find((r) => r.fieldName === 'Z_SHIP_MODE');
  const userRow = dbGroup.rows.find((r) => r.fieldName === 'CREATED_BY');
  assert.equal(zoneRow?.highlight, 'hardcode_hit');
  assert.ok(zoneRow?.suggestedChange.includes('Z99'));
  assert.equal(shipRow?.highlight, 'hardcode_hit');
  assert.ok(shipRow?.suggestedChange.includes('SEA'));
  assert.equal(userRow?.highlight, 'none');

  // 3. Zero-rule baseline audit still builds complete table and marks hardcode_notice
  const zeroRuleAudit = analyzeAbapUpgradeAudit(customAbap, { objectName: 'ZCUSTOM_WMS_DISPATCH', rules: [] });
  assert.ok(zeroRuleAudit.stats.totalRows >= 3);
  assert.ok(zeroRuleAudit.stats.hardcodeNotices >= 2);

  // 4. Highlighted Excel HTML exporter preserves yellow background styling
  const excelHtml = buildHighlightedExcelHtml(fiAudit, {}, { profileName: '测试规则集' });
  assert.ok(excelHtml.includes('#fff176'), 'Excel HTML should include bright yellow background for hardcode_hit');
  assert.ok(excelHtml.includes('#ffe082'), 'Excel HTML should include warm yellow background for branch_hit');
  assert.ok(excelHtml.includes('#fff9c4'), 'Excel HTML should include soft yellow background for dynamic_hit');
});
