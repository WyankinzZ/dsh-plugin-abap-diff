import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  buildWhereFromFilters,
  formatSapCurrencyValue,
  isWriteExecutionBlocked,
  padSapAlphaValue,
  parseTabularPasteText,
  rowsToCsvWithBom,
  validateReadOnlySelectSql,
} from '../shared/sap-business-guards.ts';
import {
  buildJoinSelectSql,
  classifyRelationKind,
  extractDrillCandidates,
  inferDefaultJoinType,
  pickSmartPreviewFields,
  suggestJoinPairs,
  suggestNextHops,
  suggestPeekTabsForRow,
  suggestSmartJoinTargets,
} from '../shared/sap-table-relations.ts';
import {
  deleteMcpConnection,
  listMcpConnections,
  testSapConnectionReachability,
  toggleMcpConnectionDisabled,
  upsertMcpConnection,
} from './mcp-config-manager.ts';
import { createAbapDiffHttpHandler } from './routes.ts';
import {
  formatStatusMapText,
  parseStatusMapText,
  resolveCustomDictForField,
} from '../client/custom-dict-store.ts';
import type { SavedBizQuery, SavedPanoramaFavorite } from '../shared/types.ts';
import {
  deleteFavoriteItem,
  filterPanoramaFavorites,
  filterQueryFavorites,
  isFavoriteVisibleForServer,
  sortFavoritesByPin,
  upsertFavoriteItem,
} from '../client/biz-favorites-store.ts';
import {
  computeErCanvasLayout,
  groupQueryColumnsByAlias,
} from '../client/biz-er-layout.ts';
import {
  analyzeAbapDataModel,
  analyzeAbapSelectionScreen,
  applyProgramTextPoolToSelectionScreen,
  generateDataModelMarkdown,
  generateSelectionScreenMarkdown,
} from '../shared/abap-declarative-analyzer.ts';
import {
  analyzeAbapLogicFlow,
  buildAbapFlowAiSpecPrompt,
  computeAbapFlowLayout,
  computeAbapMacroLayout,
  formatQueriesAsMarkdownTable,
  generateAbapFlowMermaid,
  generateAbapFlowSvg,
  traceAbapFieldLineage,
} from '../shared/abap-flow-analyzer.ts';
import {
  classifyIncludeRole,
  deleteFlowFavorite,
  isLogicInclude,
  mergeAbapProgramBundle,
  normalizeFlowSearchQuery,
  rankFlowSearchHits,
  upsertFlowFavorite,
} from '../client/abap-flow-favorites.ts';
import {
  compileAbapSelectToOpenSql,
  evaluateAbapCondition,
  executeAbapReadTable,
  extractFlowTraceParams,
  traceAbapLogicFlow,
} from '../shared/abap-flow-tracer.ts';
import {
  buildCompactProgramSkeleton,
  minifyAbapForLlm,
  parseCompactAiExplainJson,
  synthesizeUnitBehaviorSummary,
} from '../shared/abap-flow-ai-prompt.ts';
import {
  detectTraceableValueFields,
  traceAbapFieldValue,
} from '../shared/abap-field-value-tracer.ts';
import {
  detectMissingDocTargets,
  diagnoseAbapMissingDoc,
} from '../shared/abap-missing-doc-analyzer.ts';
import {
  ABAP_FLOW_DEMO_SAMPLES,
  createDemoFlowSqlExecutor,
} from '../client/abap-flow-samples.ts';
import {
  compileGoodsMvtBapi,
  compileMaterialSaveBapi,
  compilePoCreateBapi,
  extractCreatedDocFromResult,
} from '../shared/sap-sandbox-compiler.ts';
import {
  extractThrowContextFromAbapSource,
  parseSapErrorInput,
} from '../shared/sap-error-detective-helpers.ts';
import {
  analyzeBapiSignatureMeta,
  autoPadBapiAlphaValues,
  autoSyncXFlags,
  compileBapiExtensionInTable,
  diffDbSnapshots,
  generateProductionAbapBapiCode,
  mapHydratedDocToBapiPayload,
  packBapiExtensionEntry,
  runBapiPreflightCheck,
  synthesizeBapiVerdict,
} from '../shared/sap-bapi-verifier.ts';
import {
  cloneSapDocForSandbox,
  compareSapTableData,
  describeSapFunction,
  diagnoseSapMissingDoc,
  enrichSapAbapFlowMetadata,
  executeSapFunction,
  getSapBapiTeStructure,
  getSapDiagContextOptions,
  getSapDocumentPanorama,
  getSapProgramTexts,
  getSapRelatedTables,
  getSapSandboxOptions,
  getSapTableSchema,
  hydrateSapBapiFromDoc,
  inspectSapBapi,
  investigateSapError,
  listSapAppLogs,
  listSapJobs,
  probeSapValueAcrossTables,
  querySapTableData,
  readSapSpool,
  searchSapTablesByFieldText,
  traceSapAbapFlow,
  traceSapFieldValue,
  verifySapBapi,
} from './sap-business.ts';
import { listDshLlmModels, parseDshConfigModels, runDshAbapAiExplain } from './dsh-llm-bridge.ts';
import { SessionStore } from './session-store.ts';
import { ShadowGitRepo } from './shadow-git.ts';

function createBizHarness() {
  const registeredTools = new Map<string, { execute: (args: any) => Promise<any> }>();
  const ctx = {
    logger: { debug() {}, info() {}, warn() {}, error() {} },
    tools: {
      list: () => [...registeredTools.keys()],
      getAll: () => [...registeredTools.keys()].map((name) => ({ name })),
      get: (name: string) => registeredTools.get(name),
    },
  };
  return { ctx, registeredTools };
}

function makeReq(method: string, urlPath: string, bodyObj?: unknown) {
  const bodyStr = bodyObj !== undefined ? JSON.stringify(bodyObj) : '';
  return {
    method,
    url: urlPath,
    headers: { host: '127.0.0.1:3000' },
    socket: {},
    on(ev: string, fn: (chunk?: any) => void) {
      if (ev === 'data' && bodyStr) fn(Buffer.from(bodyStr, 'utf8'));
      if (ev === 'end') fn();
      return this;
    },
  } as any;
}

function makeRes() {
  let status = 200;
  let body = '';
  return {
    res: {
      destroyed: false,
      writableEnded: false,
      writeHead(code: number) {
        status = code;
      },
      end(txt?: string) {
        if (txt) body += txt;
      },
    } as any,
    read: () => ({ status, json: JSON.parse(body || '{}') }),
  };
}

describe('v0.4.0 business workbench suite (B1-B6)', () => {
  it('B1: validates read-only SELECT SQL, CSV BOM export, Excel paste parsing, and env write locks', () => {
    const okSql = validateReadOnlySelectSql("SELECT bukrs, butxt FROM t001 WHERE bukrs = '1000';", { maxRows: 200 });
    assert.equal(okSql.tableName, 'T001');
    assert.equal(okSql.maxRows, 200);
    assert.ok(!okSql.sql.endsWith(';'));

    assert.throws(() => validateReadOnlySelectSql('DELETE FROM t001'), /只读 SELECT/);
    assert.throws(() => validateReadOnlySelectSql('SELECT * FROM t001; DROP TABLE t001'), /多条 SQL/);
    assert.throws(() => validateReadOnlySelectSql("SELECT * FROM t001 WHERE a = 'DELETE' -- comment"), /注释符/);
    assert.throws(() => validateReadOnlySelectSql('SELECT * FROM acdoca', { maxRows: 200 }), /大表 ACDOCA/);
    const okLarge = validateReadOnlySelectSql('SELECT * FROM acdoca', { maxRows: 50 });
    assert.equal(okLarge.maxRows, 50);

    const csv = rowsToCsvWithBom(
      [{ name: 'BUKRS', label: '公司代码' }, { name: 'BUTXT', label: '名称' }],
      [{ BUKRS: '1000', BUTXT: '中海壳牌,"CSPC"' }],
    );
    assert.ok(csv.startsWith('\uFEFF公司代码 (BUKRS),名称 (BUTXT)'));
    assert.ok(csv.includes('"中海壳牌,""CSPC"""'));

    const pasted = parseTabularPasteText('MATERIAL\tPLANT\tQUANTITY\nMAT1\t1000\t5\nMAT2\t2000\t10');
    assert.equal(pasted.length, 2);
    assert.deepEqual(pasted[0], { MATERIAL: 'MAT1', PLANT: '1000', QUANTITY: '5' });

    const where = buildWhereFromFilters([
      { field: 'BUKRS', op: 'eq', value: '1000' },
      { field: 'MAKTX', op: 'like', value: '乙烯' },
      { field: 'WERKS', op: 'in', value: '1000, 2000' },
      { field: 'LVORM', op: 'empty', value: '' },
    ]);
    assert.equal(where, "BUKRS = '1000' AND MAKTX LIKE '%乙烯%' AND WERKS IN ('1000', '2000') AND LVORM = ''");

    assert.equal(isWriteExecutionBlocked('abap-adt-cspc-qas').blocked, true);
    assert.equal(isWriteExecutionBlocked('abap-adt-cspc', { readOnlyLock: true }).blocked, true);
    assert.equal(isWriteExecutionBlocked('abap-adt-cspc', { envTag: 'qas' }).blocked, true);
    assert.equal(isWriteExecutionBlocked('abap-adt-cspc-100', { envTag: 'dev', readOnlyLock: false }).blocked, false);
  });

  it('B2-B6: supports table schema, query, cross-system compare, SLG1/SM37/Spool, BAPI sandbox & HTTP routes', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-biz-'));
    try {
      const git = new ShadowGitRepo(path.join(tmpDir, 'repo'));
      const store = new SessionStore(tmpDir, git);
      await store.init();
      await store.updateSettings({
        serverProfiles: {
          'abap-adt-cspc-100': { envTag: 'dev', readOnlyLock: false },
          'abap-adt-cspc-qas': { envTag: 'qas', readOnlyLock: true },
        },
      });

      const { ctx, registeredTools } = createBizHarness();

      const registerMockServer = (srv: string, rowsForT001: any[]) => {
        registeredTools.set(`mcp__${srv}__SAP`, {
          execute: async (args: any) => {
            const action = String(args?.action ?? '');
            const target = String(args?.target ?? '');
            if (action === 'query' && target === 'SQL') {
              const sql = String(args?.params?.sql_query ?? '');
              if (/FROM\s+dd02t/i.test(sql)) {
                return { content: [{ type: 'text', text: JSON.stringify({ Rows: [{ DDTEXT: '公司代码表' }] }) }] };
              }
              if (/FROM\s+dd03l/i.test(sql)) {
                return {
                  content: [{
                    type: 'text',
                    text: JSON.stringify({
                      Rows: [
                        { FIELDNAME: 'MANDT', KEYFLAG: 'X', ROLLNAME: 'MANDT', DATATYPE: 'CLNT', LENG: 3, POSITION: 1, DDTEXT: '客户端' },
                        { FIELDNAME: 'BUKRS', KEYFLAG: 'X', ROLLNAME: 'BUKRS', DATATYPE: 'CHAR', LENG: 4, POSITION: 2, DDTEXT: '公司代码' },
                        { FIELDNAME: 'BUTXT', KEYFLAG: '', ROLLNAME: 'BUTXT', DATATYPE: 'CHAR', LENG: 25, POSITION: 3, DDTEXT: '公司名称' },
                      ],
                    }),
                  }],
                };
              }
              if (/FROM\s+tftit/i.test(sql)) {
                return { content: [{ type: 'text', text: JSON.stringify({ Rows: [{ STEXT: '创建采购订单' }] }) }] };
              }
              if (/FROM\s+fupararef/i.test(sql)) {
                return {
                  content: [{
                    type: 'text',
                    text: JSON.stringify({
                      Rows: [
                        { PARAMETER: 'POHEADER', PARAMTYPE: 'I', STRUCTURE: 'BAPIMEPOHEADER', DEFAULTVAL: '', OPTIONAL: '' },
                        { PARAMETER: 'POITEM', PARAMTYPE: 'T', STRUCTURE: 'BAPIMEPOITEM', DEFAULTVAL: '', OPTIONAL: 'X' },
                        { PARAMETER: 'RETURN', PARAMTYPE: 'T', STRUCTURE: 'BAPIRET2', DEFAULTVAL: '', OPTIONAL: 'X' },
                      ],
                    }),
                  }],
                };
              }
              if (/FROM\s+t001/i.test(sql)) {
                return { content: [{ type: 'text', text: JSON.stringify({ Rows: rowsForT001 }) }] };
              }
            }
            if (action === 'analyze') {
              const t = args?.params?.type;
              if (t === 'application_log') {
                return {
                  content: [{
                    type: 'text',
                    text: JSON.stringify({
                      entries: [{
                        logNumber: '0000012345',
                        object: 'ZMM',
                        subObject: 'MMI033',
                        program: 'ZFG_MMI033',
                        user: 'DEV1',
                        at: '2026-12-22T10:00:00Z',
                        messageCount: 1,
                        messages: [{ number: '000001', type: 'E', id: 'M7', no: '021', text: '库存不足' }],
                      }],
                    }),
                  }],
                };
              }
              if (t === 'job_list') {
                return {
                  content: [{
                    type: 'text',
                    text: JSON.stringify({
                      jobs: [{
                        name: 'ZMM_NIGHT',
                        count: '1001',
                        status: 'F',
                        statusText: 'finished',
                        user: 'BTCH',
                        duration: '2s',
                        steps: [{ step: 1, program: 'ZMM_RPT', variant: 'V1', spool: '9876' }],
                      }],
                    }),
                  }],
                };
              }
              if (t === 'spool_read') {
                return { content: [{ type: 'text', text: 'SPOOL LINE 1: OK\nSPOOL LINE 2: 5 RECORDS' }] };
              }
            }
            if (action === 'rfc' && args?.params?.op === 'call') {
              return {
                content: [{
                  type: 'text',
                  text: JSON.stringify({
                    RETURN: [{ TYPE: 'S', ID: '06', NUMBER: '017', MESSAGE: '测试运行成功，无错误' }],
                  }),
                }],
              };
            }
            throw new Error(`Unexpected mock call on ${srv}: ${JSON.stringify(args)}`);
          },
        });
      };

      registerMockServer('abap-adt-cspc-100', [
        { MANDT: '100', BUKRS: '1000', BUTXT: '中海壳牌 100' },
        { MANDT: '100', BUKRS: '2000', BUTXT: '测试公司' },
        { MANDT: '100', BUKRS: '3000', BUTXT: '一致公司' },
      ]);
      registerMockServer('abap-adt-cspc-qas', [
        { MANDT: '300', BUKRS: '1000', BUTXT: '中海壳牌 QAS' },
        { MANDT: '300', BUKRS: '3000', BUTXT: '一致公司' },
        { MANDT: '300', BUKRS: '4000', BUTXT: 'QAS 独有' },
      ]);

      const handler = createAbapDiffHttpHandler(store, {
        admitRequest: () => undefined,
        getSapTableSchema: (q) => getSapTableSchema(ctx, q),
        querySapTableData: (q) => querySapTableData(ctx, q),
        compareSapTableData: (q) => compareSapTableData(ctx, q),
        listSapAppLogs: (q) => listSapAppLogs(ctx, q),
        listSapJobs: (q) => listSapJobs(ctx, q),
        readSapSpool: (q) => readSapSpool(ctx, q),
        describeSapFunction: (q) => describeSapFunction(ctx, q),
        executeSapFunction: (input) => executeSapFunction(ctx, store, input),
      });

      const schemaR = makeRes();
      await handler(makeReq('GET', '/dsh-abap-diff/sap/biz/table-schema?server=abap-adt-cspc-100&table=t001'), schemaR.res);
      assert.equal(schemaR.read().status, 200);
      assert.equal(schemaR.read().json.description, '公司代码表');
      assert.equal(schemaR.read().json.fields[1].description, '公司代码');

      const queryR = makeRes();
      await handler(
        makeReq('POST', '/dsh-abap-diff/sap/biz/query', {
          serverName: 'abap-adt-cspc-100',
          tableName: 'T001',
          maxRows: 50,
        }),
        queryR.res,
      );
      assert.equal(queryR.read().status, 200);
      assert.equal(queryR.read().json.rowCount, 3);
      assert.equal(queryR.read().json.columns.find((c: any) => c.name === 'BUKRS').label, '公司代码');

      const cmpR = makeRes();
      await handler(
        makeReq('POST', '/dsh-abap-diff/sap/biz/compare', {
          serverA: 'abap-adt-cspc-100',
          serverB: 'abap-adt-cspc-qas',
          tableName: 'T001',
        }),
        cmpR.res,
      );
      assert.equal(cmpR.read().status, 200);
      assert.deepEqual(cmpR.read().json.summary, {
        onlyA: 1,
        onlyB: 1,
        diff: 1,
        same: 1,
        totalA: 3,
        totalB: 3,
      });

      const logR = makeRes();
      await handler(makeReq('GET', '/dsh-abap-diff/sap/biz/app-logs?server=abap-adt-cspc-100'), logR.res);
      assert.equal(logR.read().status, 200);
      assert.equal(logR.read().json.entries[0].messages[0].text, '库存不足');

      const jobR = makeRes();
      await handler(makeReq('GET', '/dsh-abap-diff/sap/biz/jobs?server=abap-adt-cspc-100'), jobR.res);
      assert.equal(jobR.read().status, 200);
      assert.equal(jobR.read().json.jobs[0].steps[0].spoolNumber, '9876');

      const spoolR = makeRes();
      await handler(makeReq('GET', '/dsh-abap-diff/sap/biz/spool?server=abap-adt-cspc-100&number=9876'), spoolR.res);
      assert.equal(spoolR.read().status, 200);
      assert.ok(spoolR.read().json.rawText.includes('5 RECORDS'));

      const descR = makeRes();
      await handler(makeReq('GET', '/dsh-abap-diff/sap/biz/function-describe?server=abap-adt-cspc-100&name=BAPI_PO_CREATE1'), descR.res);
      assert.equal(descR.read().status, 200);
      assert.equal(descR.read().json.description, '创建采购订单');
      assert.equal(descR.read().json.params.length, 3);

      // QAS / readOnlyLock execution MUST return 403
      const blockedR = makeRes();
      await handler(
        makeReq('POST', '/dsh-abap-diff/sap/biz/function-execute', {
          serverName: 'abap-adt-cspc-qas',
          functionName: 'BAPI_PO_CREATE1',
          testRun: true,
        }),
        blockedR.res,
      );
      assert.equal(blockedR.read().status, 403);

      // DEV execution succeeds cleanly
      const execR = makeRes();
      await handler(
        makeReq('POST', '/dsh-abap-diff/sap/biz/function-execute', {
          serverName: 'abap-adt-cspc-100',
          functionName: 'BAPI_PO_CREATE1',
          testRun: true,
          params: { POHEADER: { COMP_CODE: '1000' } },
        }),
        execR.res,
      );
      assert.equal(execR.read().status, 200);
      assert.equal(execR.read().json.success, true);
      assert.equal(execR.read().json.returnMessages[0].message, '测试运行成功，无错误');
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });

  it('B7: manages cordis.patch.yml MCP servers cleanly, masks passwords, tests reachability, and enforces writePolicy', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-mcp-mgr-'));
    const profileDir = path.join(tmpDir, 'profiles', 'desktop');
    await fs.mkdir(profileDir, { recursive: true });
    const patchPath = path.join(profileDir, 'cordis.patch.yml');

    const initialYaml = [
      '- id: desktop-shell',
      '  name: dsh-plugin-desktop',
      '  config:',
      '    mode: compatibility',
      '- insert:',
      '    - id: mcp-abap-adt-dev',
      "      name: '@deepseek-ai/dsh-mcp-client'",
      '      config:',
      '        serverName: abap-adt-dev',
      '        transport: stdio',
      '        command: node.exe',
      '        args:',
      '          - C:\\mirror.mjs',
      '          - C:\\vsp.exe',
      '        cwd: D:\\Work',
      '        toolCallTimeoutMs: 600000',
      '        env:',
      "          SAP_URL: 'https://dev.example.com:44300'",
      "          SAP_USER: 'DEV1'",
      "          SAP_CLIENT: '200'",
      "          SAP_PASSWORD: 'secret-pass'",
      "          SAP_MODE: 'hyperfocused'",
      '',
    ].join('\n');
    await fs.writeFile(patchPath, initialYaml, 'utf8');

    const srv = http.createServer((req, res) => {
      const auth = req.headers.authorization;
      if (auth === `Basic ${Buffer.from('DEV1:secret-pass').toString('base64')}`) {
        res.writeHead(200, { 'content-type': 'application/xml' });
        res.end('<app:service/>');
      } else {
        res.writeHead(401);
        res.end('Unauthorized');
      }
    });
    await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));

    try {
      const addr = srv.address() as { port: number };
      const localUrl = `http://127.0.0.1:${addr.port}`;

      const git = new ShadowGitRepo(path.join(tmpDir, 'repo'));
      const store = new SessionStore(tmpDir, git);
      await store.init();
      const opts = { dshHomeDir: tmpDir, configPath: patchPath, profileName: 'desktop' };

      const handler = createAbapDiffHttpHandler(store, {
        admitRequest: () => undefined,
        listMcpConnections: () => listMcpConnections(store, opts),
        upsertMcpConnection: (inp) => upsertMcpConnection(store, inp, opts),
        toggleMcpConnection: (id, disabled) => toggleMcpConnectionDisabled(store, id, disabled, opts),
        deleteMcpConnection: (id) => deleteMcpConnection(store, id, opts),
        testMcpConnection: (inp) => testSapConnectionReachability(inp, opts),
      });

      const listR = makeRes();
      await handler(makeReq('GET', '/dsh-abap-diff/mcp/connections'), listR.res);
      assert.equal(listR.read().status, 200);
      assert.equal(listR.read().json.servers.length, 1);
      assert.equal(listR.read().json.servers[0].hasPassword, true);
      assert.equal(listR.read().json.servers[0].env.SAP_PASSWORD, undefined);

      // Add a new QAS read-only connection pointing to local test server
      const addR = makeRes();
      await handler(
        makeReq('POST', '/dsh-abap-diff/mcp/connections/upsert', {
          serverName: 'abap-adt-qas',
          sapUrl: localUrl,
          sapUser: 'DEV1',
          sapClient: '100',
          sapPassword: 'secret-pass',
          cliReadOnly: true,
          cliBlockFreeSql: true,
          sapMode: 'hyperfocused',
        }),
        addR.res,
      );
      assert.equal(addR.read().status, 200);
      assert.equal(addR.read().json.servers.length, 2);
      assert.equal(existsSync(`${patchPath}.bak-lens`), true);
      const qasEntry = addR.read().json.servers.find((s: any) => s.serverName === 'abap-adt-qas');
      assert.equal(qasEntry.cliReadOnly, true);
      assert.equal(qasEntry.cliBlockFreeSql, true);

      // Test reachability using stored masked password
      const testOkR = makeRes();
      await handler(
        makeReq('POST', '/dsh-abap-diff/mcp/connections/test', {
          id: qasEntry.id,
          serverName: 'abap-adt-qas',
        }),
        testOkR.res,
      );
      assert.equal(testOkR.read().status, 200);
      assert.equal(testOkR.read().json.reachable, true);
      assert.equal(testOkR.read().json.authOk, true);

      // Toggle disabled -> true, then delete, preserving desktop-shell untouched
      const togR = makeRes();
      await handler(
        makeReq('POST', '/dsh-abap-diff/mcp/connections/toggle', { id: qasEntry.id, disabled: true }),
        togR.res,
      );
      assert.equal(togR.read().json.servers.find((s: any) => s.id === qasEntry.id).disabled, true);

      const delR = makeRes();
      await handler(makeReq('DELETE', `/dsh-abap-diff/mcp/connections/${qasEntry.id}`), delR.res);
      assert.equal(delR.read().status, 200);
      assert.equal(delR.read().json.servers.length, 1);

      const updatedYaml = await fs.readFile(patchPath, 'utf8');
      assert.ok(updatedYaml.includes('dsh-plugin-desktop'));
      assert.ok(!updatedYaml.includes('abap-adt-qas'));

      // Granular writePolicy enforcement
      await store.updateSettings({
        serverProfiles: {
          'abap-adt-dev': {
            readOnlyLock: false,
            writePolicy: { allowEditSource: true, allowActivate: false, allowBusinessExec: false },
          },
        },
      });
      assert.equal(
        store.getServerWriteViolation('abap-adt-dev', { intentKind: 'edit', category: 'write', readOnly: false }),
        null,
      );
      assert.ok(
        store.getServerWriteViolation('abap-adt-dev', { intentKind: 'activate', category: 'activate', readOnly: false })?.includes('PERMISSION_DENIED'),
      );
      assert.equal(
        isWriteExecutionBlocked('abap-adt-dev', store.getSettings().serverProfiles?.['abap-adt-dev']).blocked,
        true,
      );
    } finally {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
      await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });

  it('B8: builds multi-table OpenSQL JOINs, extracts SAP compound drill keys, suggests hops, and queries DDIC related tables', async () => {
    const ekkoSchema = {
      serverName: 'abap-adt',
      tableName: 'EKKO',
      description: '采购凭证抬头',
      fetchedAt: '',
      fields: [
        { fieldName: 'EBELN', isKey: true, dataElement: 'EBELN', description: '采购凭证号', position: 1 },
        { fieldName: 'BSART', isKey: false, dataElement: 'ESART', description: '订单类型', position: 2 },
        { fieldName: 'AEDAT', isKey: false, dataElement: 'ERDAT', description: '创建日期', position: 3 },
        { fieldName: 'LIFNR', isKey: false, dataElement: 'ELIFN', description: '供应商', position: 4 },
      ],
    };
    const ekpoSchema = {
      serverName: 'abap-adt',
      tableName: 'EKPO',
      description: '采购凭证项目',
      fetchedAt: '',
      fields: [
        { fieldName: 'EBELN', isKey: true, dataElement: 'EBELN', description: '采购凭证号', position: 1 },
        { fieldName: 'EBELP', isKey: true, dataElement: 'EBELP', description: '项目号', position: 2 },
        { fieldName: 'MATNR', isKey: false, dataElement: 'MATNR', description: '物料编号', position: 3 },
        { fieldName: 'AEDAT', isKey: false, dataElement: 'PAEDT', description: '行更改日期', position: 4 },
      ],
    };

    const suggested = suggestJoinPairs([{ alias: 'T1', schema: ekkoSchema }], ekpoSchema);
    assert.deepEqual(suggested, [{ leftAlias: 'T1', leftField: 'EBELN', rightField: 'EBELN' }]);

    const built = buildJoinSelectSql({
      baseTable: 'EKKO',
      joins: [
        {
          alias: 'T2',
          tableName: 'EKPO',
          joinType: 'INNER',
          onPairs: suggested,
        },
      ],
      selectFields: ['T1~EBELN', 'T1~AEDAT', 'T2~EBELP', 'T2~AEDAT', 'T2~MATNR'],
      whereClause: "T1~BSART = 'NB'",
    });
    assert.equal(
      built.sql,
      "SELECT T1~EBELN, T1~AEDAT, T2~EBELP, T2~AEDAT AS T2_AEDAT, T2~MATNR FROM EKKO AS T1 INNER JOIN EKPO AS T2 ON T1~EBELN = T2~EBELN WHERE T1~BSART = 'NB'",
    );

    // Multi-table guard still enforces large table caps across JOINed tables without WHERE
    assert.throws(
      () =>
        validateReadOnlySelectSql(
          'SELECT t1~bukrs, t2~belnr FROM t001 AS t1 INNER JOIN bseg AS t2 ON t1~bukrs = t2~bukrs',
          { maxRows: 200 },
        ),
      /大表 BSEG 未设置 WHERE/,
    );

    // Compound drill candidates + next hops
    const awkeyCands = extractDrillCandidates('AWKEY', '50000012342026');
    assert.ok(awkeyCands.some((c) => c.value === '5000001234' && c.fieldHint === 'MBLNR'));
    assert.ok(awkeyCands.some((c) => c.value === '2026' && c.fieldHint === 'GJAHR'));
    const objCands = extractDrillCandidates('OBJNR', 'OR000001000888');
    assert.ok(objCands.some((c) => c.value === '000001000888' && c.fieldHint === 'AUFNR'));

    const hops = suggestNextHops('EKKO', 'EBELN');
    assert.equal(hops[0].tableName, 'EKPO');
    const bwartHops = suggestNextHops('MSEG', 'BWART');
    assert.ok(bwartHops.some((h) => h.tableName === 'T156T' && h.targetField === 'BWART'));
    assert.ok(!bwartHops.some((h) => h.tableName === 'EKPO'));

    // Mock SAP backend for multi-table JOIN query + related-tables HTTP routes
    const { ctx, registeredTools } = createBizHarness();
    let lastJoinSql = '';
    registeredTools.set('mcp__abap-adt-cspc-100__SAP', {
      execute: async (args: any) => {
        const wrap = (payload: unknown) => ({ content: [{ type: 'text', text: JSON.stringify(payload) }] });
        const sql = String(args?.params?.sql_query ?? '');
        if (sql.includes('FROM dd02t')) {
          const tab = /tabname = '([^']+)'/.exec(sql)?.[1] ?? '';
          return wrap({ Columns: [{ Name: 'DDTEXT' }], Rows: [{ DDTEXT: tab === 'EKKO' ? '采购凭证抬头' : '采购凭证项目' }] });
        }
        if (sql.includes('FROM dd03l AS a LEFT JOIN dd04t')) {
          const tab = /a~tabname = '([^']+)'/.exec(sql)?.[1] ?? '';
          if (tab === 'EKKO') {
            return wrap({
              Columns: [{ Name: 'FIELDNAME' }, { Name: 'KEYFLAG' }, { Name: 'ROLLNAME' }, { Name: 'DDTEXT' }],
              Rows: [
                { FIELDNAME: 'EBELN', KEYFLAG: 'X', ROLLNAME: 'EBELN', DDTEXT: '采购凭证号' },
                { FIELDNAME: 'AEDAT', KEYFLAG: '', ROLLNAME: 'ERDAT', DDTEXT: '创建日期' },
              ],
            });
          }
          return wrap({
            Columns: [{ Name: 'FIELDNAME' }, { Name: 'KEYFLAG' }, { Name: 'ROLLNAME' }, { Name: 'DDTEXT' }],
            Rows: [
              { FIELDNAME: 'EBELN', KEYFLAG: 'X', ROLLNAME: 'EBELN', DDTEXT: '采购凭证号' },
              { FIELDNAME: 'EBELP', KEYFLAG: 'X', ROLLNAME: 'EBELP', DDTEXT: '项目号' },
              { FIELDNAME: 'AEDAT', KEYFLAG: '', ROLLNAME: 'PAEDT', DDTEXT: '行更改日期' },
            ],
          });
        }
        if (sql.includes('SELECT rollname FROM dd03l')) {
          return wrap({ Columns: [{ Name: 'ROLLNAME' }], Rows: [{ ROLLNAME: 'EBELN' }] });
        }
        if (sql.includes('FROM dd08l')) {
          return wrap({
            Columns: [{ Name: 'TABNAME' }, { Name: 'DDTEXT' }],
            Rows: [{ TABNAME: 'EKKO', DDTEXT: '采购凭证抬头' }],
          });
        }
        if (sql.includes('INNER JOIN dd02l')) {
          return wrap({
            Columns: [{ Name: 'TABNAME' }, { Name: 'FIELDNAME' }, { Name: 'KEYFLAG' }, { Name: 'DDTEXT' }],
            Rows: [
              { TABNAME: '/1FB/MD___000002', FIELDNAME: 'EBELN', KEYFLAG: 'X', DDTEXT: 'BW Noise' },
              { TABNAME: 'CNV_20000_EBELN', FIELDNAME: 'EBELN', KEYFLAG: 'X', DDTEXT: 'Migration Noise' },
              { TABNAME: 'ZTPO_EXT', FIELDNAME: 'EBELN', KEYFLAG: 'X', DDTEXT: '自定义扩展表' },
              { TABNAME: 'EKKO', FIELDNAME: 'EBELN', KEYFLAG: 'X', DDTEXT: '采购凭证抬头' },
              { TABNAME: 'EKBE', FIELDNAME: 'EBELN', KEYFLAG: 'X', DDTEXT: '采购凭证历史' },
              { TABNAME: 'EKPO', FIELDNAME: 'EBELN', KEYFLAG: 'X', DDTEXT: '采购凭证项目' },
            ],
          });
        }
        if (sql.includes('INNER JOIN EKPO AS T2')) {
          lastJoinSql = sql;
          return wrap({
            Columns: [
              { Name: 'EBELN' },
              { Name: 'AEDAT' },
              { Name: 'EBELP' },
              { Name: 'T2_AEDAT' },
            ],
            Rows: [
              { EBELN: '4500000001', AEDAT: '20261220', EBELP: '00010', T2_AEDAT: '20261221' },
            ],
          });
        }
        return wrap({ Columns: [], Rows: [] });
      },
    });

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-biz-join-'));
    try {
      const git = new ShadowGitRepo(path.join(tmpDir, 'repo'));
      const store = new SessionStore(tmpDir, git);
      await store.init();
      const handler = createAbapDiffHttpHandler(store, {
        admitRequest: () => undefined,
        getSapRelatedTables: (q) => getSapRelatedTables(ctx, q),
        querySapTableData: (q) => querySapTableData(ctx, q),
      });

      const relR = makeRes();
      await handler(
        makeReq('GET', '/dsh-abap-diff/sap/biz/related-tables?server=abap-adt-cspc-100&table=EKPO&field=EBELN'),
        relR.res,
      );
      assert.equal(relR.read().status, 200);
      assert.equal(relR.read().json.dataElement, 'EBELN');
      const relItems = relR.read().json.items;
      assert.equal(relItems[0].tableName, 'EKKO');
      assert.equal(relItems[0].relation, 'fk');
      assert.equal(relItems[1].tableName, 'ZTPO_EXT');
      assert.equal(relItems[2].tableName, 'EKBE');
      assert.ok(relItems.findIndex((x: any) => x.tableName === 'EKBE') < relItems.findIndex((x: any) => x.tableName === '/1FB/MD___000002'));
      assert.ok(!relItems.some((x: any) => x.tableName === 'EKPO'));

      const joinR = makeRes();
      await handler(
        makeReq('POST', '/dsh-abap-diff/sap/biz/query', {
          serverName: 'abap-adt-cspc-100',
          tableName: 'EKKO',
          joins: [
            {
              alias: 'T2',
              tableName: 'EKPO',
              joinType: 'INNER',
              onPairs: [{ leftAlias: 'T1', leftField: 'EBELN', rightField: 'EBELN' }],
            },
          ],
          fields: ['T1~EBELN', 'T1~AEDAT', 'T2~EBELP', 'T2~AEDAT'],
          whereClause: "T1~EBELN = '4500000001'",
        }),
        joinR.res,
      );
      assert.equal(joinR.read().status, 200);
      assert.ok(lastJoinSql.includes('T2~AEDAT AS T2_AEDAT'));
      const cols = joinR.read().json.columns;
      assert.equal(cols.find((c: any) => c.name === 'AEDAT')?.label, '创建日期');
      assert.equal(cols.find((c: any) => c.name === 'T2_AEDAT')?.label, '行更改日期');
      assert.equal(cols.find((c: any) => c.name === 'T2_AEDAT')?.sourceTable, 'EKPO');
      assert.equal(cols.find((c: any) => c.name === 'T2_AEDAT')?.sourceAlias, 'T2');
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });

  it('B9: supports smart join defaults, preview column picking, smart join candidates & 1:N row peek tabs', () => {
    // 1. Smart JOIN type & relation classification
    assert.equal(inferDefaultJoinType('LFA1', 'EKKO'), 'LEFT');
    assert.equal(inferDefaultJoinType('T005T', 'T005'), 'LEFT');
    assert.equal(inferDefaultJoinType('EKPO', 'EKKO'), 'INNER');
    assert.equal(classifyRelationKind('LFA1', 'EKKO'), 'detail');
    assert.equal(classifyRelationKind('EKKO', 'LFA1'), 'lookup');

    // 2. Smart preview field picking skips MANDT & redundant join keys, prefers descriptive fields
    const lfa1Schema = {
      serverName: 'dev',
      tableName: 'LFA1',
      fetchedAt: '',
      fields: [
        { fieldName: 'MANDT', isKey: true, position: 1 },
        { fieldName: 'LIFNR', isKey: true, position: 2, description: '供应商' },
        { fieldName: 'LAND1', isKey: false, position: 3, description: '国家' },
        { fieldName: 'NAME1', isKey: false, position: 4, description: '供应商名称' },
        { fieldName: 'ORT01', isKey: false, position: 5, description: '城市' },
      ],
    };
    const picked = pickSmartPreviewFields(lfa1Schema, { excludeFields: ['LIFNR'], limit: 2 });
    assert.deepEqual(picked, ['NAME1', 'ORT01']);

    // 3. Smart join targets infer both curated table rules and field-based lookups (even for Z* tables)
    const zSchema = {
      serverName: 'dev',
      tableName: 'ZMM_CUSTOM',
      fetchedAt: '',
      fields: [
        { fieldName: 'MANDT', isKey: true, position: 1 },
        { fieldName: 'ZDOC', isKey: true, position: 2 },
        { fieldName: 'MATNR', isKey: false, position: 3 },
        { fieldName: 'LIFNR', isKey: false, position: 4 },
      ],
    };
    const smartZ = suggestSmartJoinTargets([{ alias: 'T1', tableName: 'ZMM_CUSTOM', schema: zSchema }]);
    assert.ok(smartZ.some((c) => c.tableName === 'MAKT' && c.leftField === 'MATNR' && c.recommendedJoinType === 'LEFT'));
    assert.ok(smartZ.some((c) => c.tableName === 'LFA1' && c.leftField === 'LIFNR' && c.recommendedJoinType === 'LEFT'));

    const smartT005 = suggestSmartJoinTargets([{ alias: 'T1', tableName: 'T005', schema: null }]);
    assert.equal(smartT005[0]?.tableName, 'T005T');
    assert.equal(smartT005[0]?.recommendedJoinType, 'LEFT');

    // 4. Master-Detail Peek tabs prioritize 1:N detail child tables and resolve row values (including AWKEY)
    const peekTabs = suggestPeekTabsForRow(
      'EKKO',
      { EBELN: '4500000123', LIFNR: '0000100023', BUKRS: '1000' },
      [
        { name: 'EBELN', isKey: true, sourceTable: 'EKKO', sourceAlias: 'T1', sourceField: 'EBELN' },
        { name: 'LIFNR', sourceTable: 'EKKO', sourceAlias: 'T1', sourceField: 'LIFNR' },
        { name: 'BUKRS', sourceTable: 'EKKO', sourceAlias: 'T1', sourceField: 'BUKRS' },
      ],
    );
    assert.ok(peekTabs.length >= 3);
    assert.equal(peekTabs[0].tableName, 'EKPO');
    assert.equal(peekTabs[0].matchValue, '4500000123');
    assert.equal(peekTabs[0].kind, 'detail');
    assert.ok(peekTabs.some((t) => t.tableName === 'LFA1' && t.matchValue === '0000100023'));
  });

  it('B10: pads ALPHA leading zeros, enriches DD07T/TCURX metadata, and diagnoses PO/MATDOC/FI panoramas', async () => {
    assert.equal(padSapAlphaValue('47010903', { fieldName: 'MATNR', convExit: 'MATN1', length: 18 }), '000000000047010903');
    assert.equal(padSapAlphaValue('1234', { fieldName: 'BELNR' }), '0000001234');
    assert.equal(padSapAlphaValue('4500*', { fieldName: 'EBELN', length: 10 }), '4500*');

    const where = buildWhereFromFilters(
      [
        { field: 'MATNR', op: 'eq', value: '47010903' },
        { field: 'LIFNR', op: 'in', value: '810082, 7002340' },
      ],
      'AND',
      {
        MATNR: { fieldName: 'MATNR', convExit: 'MATN1', length: 18 },
        LIFNR: { fieldName: 'LIFNR', convExit: 'ALPHA', length: 10 },
      },
    );
    assert.equal(
      where,
      "MATNR = '000000000047010903' AND LIFNR IN ('0000810082', '0007002340')",
    );

    const jpy = formatSapCurrencyValue('1500.00', 'JPY', { JPY: 0, BHD: 3 });
    assert.ok(jpy?.adjusted);
    assert.equal(jpy?.display, '150,000 JPY');
    const bhd = formatSapCurrencyValue('105.00', 'BHD', { JPY: 0, BHD: 3 });
    assert.equal(bhd?.display, '10.500 BHD');
    assert.equal(formatSapCurrencyValue('100.00', 'CNY', { JPY: 0 }), null);

    const { ctx, registeredTools } = createBizHarness();
    registeredTools.set('mcp__abap-adt-cspc-100__SAP', {
      execute: async (args: any) => {
        const wrap = (payload: unknown) => ({ content: [{ type: 'text', text: JSON.stringify(payload) }] });
        const sql = String(args?.params?.sql_query ?? '');
        if (sql.includes('FROM dd02t')) {
          return wrap({ Columns: [{ Name: 'DDTEXT' }], Rows: [{ DDTEXT: '采购凭证历史' }] });
        }
        if (sql.includes('FROM dd03l AS a LEFT JOIN dd04t')) {
          return wrap({
            Columns: [
              { Name: 'FIELDNAME' },
              { Name: 'KEYFLAG' },
              { Name: 'ROLLNAME' },
              { Name: 'DOMNAME' },
              { Name: 'DATATYPE' },
              { Name: 'LENG' },
              { Name: 'POSITION' },
              { Name: 'DDTEXT' },
            ],
            Rows: [
              { FIELDNAME: 'EBELN', KEYFLAG: 'X', ROLLNAME: 'EBELN', DOMNAME: 'EBELN', DATATYPE: 'CHAR', LENG: 10, POSITION: 1, DDTEXT: '采购凭证号' },
              { FIELDNAME: 'VGABE', KEYFLAG: 'X', ROLLNAME: 'VGABE', DOMNAME: 'VGABE', DATATYPE: 'CHAR', LENG: 1, POSITION: 2, DDTEXT: '事务类型' },
              { FIELDNAME: 'WRBTR', KEYFLAG: '', ROLLNAME: 'WRBTR', DOMNAME: 'WERT7', DATATYPE: 'CURR', LENG: 13, POSITION: 3, DDTEXT: '金额' },
              { FIELDNAME: 'WAERS', KEYFLAG: '', ROLLNAME: 'WAERS', DOMNAME: 'WAERS', DATATYPE: 'CUKY', LENG: 5, POSITION: 4, DDTEXT: '币别' },
            ],
          });
        }
        if (sql.includes('FROM dd01l')) {
          return wrap({ Columns: [{ Name: 'DOMNAME' }, { Name: 'CONVEXIT' }], Rows: [{ DOMNAME: 'EBELN', CONVEXIT: 'ALPHA' }] });
        }
        if (sql.includes('FROM dd07t')) {
          return wrap({
            Columns: [{ Name: 'DOMNAME' }, { Name: 'DOMVALUE_L' }, { Name: 'DDTEXT' }],
            Rows: [
              { DOMNAME: 'VGABE', DOMVALUE_L: '1', DDTEXT: '收货' },
              { DOMNAME: 'VGABE', DOMVALUE_L: '2', DDTEXT: '发票接收' },
            ],
          });
        }
        if (sql.includes('FROM tcurx')) {
          return wrap({ Columns: [{ Name: 'CURRKEY' }, { Name: 'CURRDEC' }], Rows: [{ CURRKEY: 'JPY', CURRDEC: 0 }] });
        }
        if (/FROM\s+ekbe/i.test(sql) && /SELECT\s+ebelp,\s*vgabe/i.test(sql)) {
          return wrap({
            Columns: [{ Name: 'EBELP' }, { Name: 'VGABE' }, { Name: 'GJAHR' }, { Name: 'BELNR' }, { Name: 'MENGE' }, { Name: 'WRBTR' }, { Name: 'WAERS' }, { Name: 'SHKZG' }],
            Rows: [
              { EBELP: '00010', VGABE: '1', GJAHR: '2026', BELNR: '5001886757', MENGE: '2.000', WRBTR: '20000.00', WAERS: 'CNY', SHKZG: 'S' },
              { EBELP: '00010', VGABE: '2', GJAHR: '2026', BELNR: '5200152304', MENGE: '1.000', WRBTR: '10000.00', WAERS: 'CNY', SHKZG: 'S' },
            ],
          });
        }
        if (/FROM\s+ekbe/i.test(sql)) {
          return wrap({
            Columns: [{ Name: 'EBELN' }, { Name: 'VGABE' }, { Name: 'WRBTR' }, { Name: 'WAERS' }],
            Rows: [{ EBELN: '4500155753', VGABE: '1', WRBTR: '1500.00', WAERS: 'JPY' }],
          });
        }
        if (sql.includes('FROM ekko AS a')) {
          return wrap({
            Rows: [{ EBELN: '4500155753', BUKRS: 'CN01', BSART: 'NB', LIFNR: '0000810082', NAME1: 'CSPC SUPPLIER', AEDAT: '20261217', FRGRL: 'X', FRGKE: 'B', LOEKZ: '' }],
          });
        }
        if (sql.includes('FROM ekpo')) {
          return wrap({
            Rows: [{ EBELP: '00010', MATNR: '000000000047010903', TXZ01: 'VALVE', WERKS: 'A050', MENGE: '2.000', MEINS: 'EA', NETWR: '20000.00', LOEKZ: '', ELIKZ: '', EREKZ: '' }],
          });
        }
        if (sql.includes('FROM rseg')) {
          return wrap({
            Rows: [{ BELNR: '5200152304', GJAHR: '2026', BUZEI: '000001', EBELP: '00010', MATNR: '000000000047010903', MENGE: '1.000', WRBTR: '10000.00', WAERS: 'CNY', SHKZG: 'S' }],
          });
        }
        if (sql.includes('FROM bkpf')) {
          return wrap({
            Rows: [{ BUKRS: 'CN01', BELNR: '5001727349', GJAHR: '2026', BLART: 'WE', BUDAT: '20261218', AWKEY: '50018867572026', STBLG: '' }],
          });
        }
        return wrap({ Columns: [], Rows: [] });
      },
    });

    const schemaRes = await getSapTableSchema(ctx, { serverName: 'abap-adt-cspc-100', tableName: 'EKBE' });
    assert.equal(schemaRes.fields.find((f) => f.fieldName === 'EBELN')?.convExit, 'ALPHA');
    assert.equal(schemaRes.fields.find((f) => f.fieldName === 'VGABE')?.fixedValues?.['1'], '收货');

    const qRes = await querySapTableData(ctx, { serverName: 'abap-adt-cspc-100', tableName: 'EKBE', whereClause: "ebeln = '4500155753'" });
    assert.equal(qRes.columns.find((c) => c.name === 'VGABE')?.fixedValues?.['1'], '收货');
    assert.equal(qRes.currencyDecimals?.JPY, 0);

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-biz-pano-'));
    try {
      const git = new ShadowGitRepo(path.join(tmpDir, 'repo'));
      const store = new SessionStore(tmpDir, git);
      await store.init();
      const handler = createAbapDiffHttpHandler(store, {
        admitRequest: () => undefined,
        getSapDocumentPanorama: (q) => getSapDocumentPanorama(ctx, q),
      });

      const panoR = makeRes();
      await handler(
        makeReq('GET', '/dsh-abap-diff/sap/biz/doc-panorama?server=abap-adt-cspc-100&type=PO&doc=4500155753'),
        panoR.res,
      );
      assert.equal(panoR.read().status, 200);
      const pano = panoR.read().json;
      assert.equal(pano.overallStatus, 'err');
      assert.equal(pano.stages.length, 5);
      assert.ok(pano.blockers.some((b: any) => b.title.includes('审批冻结')));
      assert.ok(pano.blockers.some((b: any) => b.title.includes('GR/IR 待清')));
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });

  it('B11: supports reverse table search, value probe across tables, and custom Z* field glossary', async () => {
    const parsed = parseStatusMapText('P=待发送\nE: 报错\nS：成功');
    assert.deepEqual(parsed, { P: '待发送', E: '报错', S: '成功' });
    assert.ok(formatStatusMapText(parsed).includes('E=报错'));

    const resolved = resolveCustomDictForField(
      [
        {
          id: '1',
          tableName: '*',
          fieldName: 'ZSTAT',
          fieldLabel: '全局状态',
          statusMap: { P: '待发', X: '废弃' },
          updatedAt: '',
        },
        {
          id: '2',
          tableName: 'ZMM_LOG',
          fieldName: 'ZSTAT',
          fieldLabel: '领料接口状态',
          statusMap: { P: '待发送', E: '过账报错' },
          updatedAt: '',
        },
      ],
      'ZMM_LOG',
      'T1~ZSTAT',
    );
    assert.equal(resolved?.fieldLabel, '领料接口状态');
    assert.equal(resolved?.statusMap?.P, '待发送');
    assert.equal(resolved?.statusMap?.X, '废弃');
    assert.equal(resolved?.statusMap?.E, '过账报错');

    const { ctx, registeredTools } = createBizHarness();
    const seenProbeWheres: string[] = [];
    registeredTools.set('mcp__abap-adt-cspc-100__SAP', {
      execute: async (args: any) => {
        const wrap = (payload: unknown) => ({ content: [{ type: 'text', text: JSON.stringify(payload) }] });
        const sql = String(args?.params?.sql_query ?? '');
        if (sql.includes('FROM dd02l AS l INNER JOIN dd02t')) {
          return wrap({
            Rows: [{ TABNAME: 'ZMM_INVOICE', TABDESC: '最终发票核销日志表' }],
          });
        }
        if (sql.includes('FROM dd04t AS b INNER JOIN dd03l')) {
          return wrap({
            Rows: [
              { TABNAME: '/1FB/MD___0001', FIELDNAME: 'EREKZ', KEYFLAG: '', ROLLNAME: 'EREKZ', FIELDDESC: '最终发票标识', TABDESC: 'BW Noise' },
              { TABNAME: 'EKPO', FIELDNAME: 'EREKZ', KEYFLAG: '', ROLLNAME: 'EREKZ', FIELDDESC: '最终发票标识', TABDESC: '采购凭证项目' },
            ],
          });
        }
        if (sql.includes('FROM dd02t')) {
          const tab = /tabname = '([^']+)'/.exec(sql)?.[1] ?? '';
          return wrap({ Rows: [{ DDTEXT: tab === 'EKPO' ? '采购凭证项目' : '物料凭证行' }] });
        }
        if (sql.includes('FROM dd03l AS a LEFT JOIN dd04t')) {
          const tab = /a~tabname = '([^']+)'/.exec(sql)?.[1] ?? '';
          if (tab === 'EKPO') {
            return wrap({
              Rows: [
                { FIELDNAME: 'EBELN', KEYFLAG: 'X', ROLLNAME: 'EBELN', DOMNAME: 'EBELN', DATATYPE: 'CHAR', LENG: 10, POSITION: 1 },
                { FIELDNAME: 'MATNR', KEYFLAG: '', ROLLNAME: 'MATNR', DOMNAME: 'MATNR', DATATYPE: 'CHAR', LENG: 18, POSITION: 2 },
              ],
            });
          }
          return wrap({
            Rows: [
              { FIELDNAME: 'MBLNR', KEYFLAG: 'X', ROLLNAME: 'MBLNR', DOMNAME: 'BELNR', DATATYPE: 'CHAR', LENG: 10, POSITION: 1 },
              { FIELDNAME: 'MATNR', KEYFLAG: '', ROLLNAME: 'MATNR', DOMNAME: 'MATNR', DATATYPE: 'CHAR', LENG: 18, POSITION: 2 },
            ],
          });
        }
        if (sql.includes('FROM dd01l')) {
          return wrap({
            Rows: [
              { DOMNAME: 'MATNR', CONVEXIT: 'MATN1' },
              { DOMNAME: 'EBELN', CONVEXIT: 'ALPHA' },
            ],
          });
        }
        if (/SELECT \* FROM EKPO WHERE/i.test(sql)) {
          seenProbeWheres.push(sql);
          return wrap({
            Rows: [{ EBELN: '4500155753', MATNR: '000000000047010903' }],
          });
        }
        if (/SELECT \* FROM MSEG WHERE/i.test(sql)) {
          seenProbeWheres.push(sql);
          return wrap({ Rows: [] });
        }
        return wrap({ Columns: [], Rows: [] });
      },
    });

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-biz-rev-'));
    try {
      const git = new ShadowGitRepo(path.join(tmpDir, 'repo'));
      const store = new SessionStore(tmpDir, git);
      await store.init();
      const handler = createAbapDiffHttpHandler(store, {
        admitRequest: () => undefined,
        searchSapTablesByFieldText: (q) => searchSapTablesByFieldText(ctx, q),
        probeSapValueAcrossTables: (q) => probeSapValueAcrossTables(ctx, q),
      });

      const revR = makeRes();
      await handler(
        makeReq('GET', `/dsh-abap-diff/sap/biz/reverse-search?server=abap-adt-cspc-100&q=${encodeURIComponent('最终发票')}`),
        revR.res,
      );
      assert.equal(revR.read().status, 200);
      const revItems = revR.read().json.items;
      assert.equal(revItems[0].tableName, 'ZMM_INVOICE');
      assert.ok(revItems.findIndex((x: any) => x.tableName === 'EKPO') < revItems.findIndex((x: any) => x.tableName === '/1FB/MD___0001'));

      const probeR = makeRes();
      await handler(
        makeReq('POST', '/dsh-abap-diff/sap/biz/value-probe', {
          serverName: 'abap-adt-cspc-100',
          value: '47010903',
          tables: ['EKPO', 'MSEG'],
        }),
        probeR.res,
      );
      assert.equal(probeR.read().status, 200);
      assert.equal(probeR.read().json.scannedCount, 2);
      assert.equal(probeR.read().json.hits.length, 1);
      assert.equal(probeR.read().json.hits[0].tableName, 'EKPO');
      assert.deepEqual(probeR.read().json.hits[0].matchedFields, ['MATNR']);
      assert.ok(seenProbeWheres.some((s) => s.includes("matnr = '000000000047010903'")));
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });

  it('B12: manages query & panorama favorites with CRUD, pinning, search & server scoping', () => {
    const q1 = { id: 'q1', label: 'EKKO 采购抬头', tableName: 'EKKO', whereClause: "BUKRS = 'CN01'", pinned: false };
    const q2 = { id: 'q2', label: 'ZMM 日志', tableName: 'ZMM_LOG', serverName: 'abap-adt-cspc-100', pinned: true };
    let queries: SavedBizQuery[] = upsertFavoriteItem<SavedBizQuery>([], q1);
    queries = upsertFavoriteItem(queries, q2);
    assert.equal(queries[0].id, 'q2'); // pinned stays first

    // Update q1
    queries = upsertFavoriteItem(queries, { ...q1, label: 'EKKO 已更新', pinned: true });
    assert.equal(queries.find((q) => q.id === 'q1')?.label, 'EKKO 已更新');

    // Filter by keyword, pinned, and server scope
    assert.equal(filterQueryFavorites(queries, { keyword: 'ZMM_LOG' }).length, 1);
    assert.equal(filterQueryFavorites(queries, { mode: 'server', serverName: 'abap-adt-cspc-qas' }).length, 0);
    assert.equal(isFavoriteVisibleForServer(q2.serverName, 'abap-adt-cspc-100'), true);
    assert.equal(isFavoriteVisibleForServer(q2.serverName, 'abap-adt-cspc-qas'), false);

    // Delete q2
    queries = deleteFavoriteItem(queries, 'q2');
    assert.equal(queries.length, 1);

    // Panorama favorites CRUD
    let panos: SavedPanoramaFavorite[] = upsertFavoriteItem<SavedPanoramaFavorite>([], {
      id: 'p1',
      label: '测试采购订单',
      docType: 'PO' as const,
      docNumber: '4500155753',
      pinned: false,
    });
    panos = upsertFavoriteItem(panos, {
      id: 'p2',
      label: '核心财务凭证',
      docType: 'FI' as const,
      docNumber: '5001727349',
      companyCode: 'CN01',
      fiscalYear: '2026',
      serverName: 'abap-adt-cspc-100',
      pinned: true,
    });
    assert.equal(sortFavoritesByPin(panos)[0].id, 'p2');
    assert.equal(filterPanoramaFavorites(panos, { keyword: '5001727349' }).length, 1);
    assert.equal(filterPanoramaFavorites(panos, { mode: 'pinned' }).length, 1);
    panos = deleteFavoriteItem(panos, 'p1');
    assert.equal(panos.length, 1);
    assert.equal(panos[0].docNumber, '5001727349');
  });

  it('B13: computes star/tree ER canvas layout and grouped table column spans', () => {
    const joins = [
      {
        alias: 'T2',
        tableName: 'MAKT',
        joinType: 'LEFT' as const,
        onPairs: [{ leftAlias: 'T1', leftField: 'MATNR', rightField: 'MATNR' }],
      },
      {
        alias: 'T3',
        tableName: 'MARC',
        joinType: 'LEFT' as const,
        onPairs: [{ leftAlias: 'T1', leftField: 'MATNR', rightField: 'MATNR' }],
      },
      {
        alias: 'T4',
        tableName: 'MARD',
        joinType: 'INNER' as const,
        onPairs: [
          { leftAlias: 'T3', leftField: 'MATNR', rightField: 'MATNR' },
          { leftAlias: 'T3', leftField: 'WERKS', rightField: 'WERKS' },
        ],
      },
    ];

    const layout = computeErCanvasLayout('MARA', joins);
    assert.equal(layout.nodes.length, 4);
    assert.equal(layout.edges.length, 3);
    const n1 = layout.nodes.find((n) => n.alias === 'T1')!;
    const n2 = layout.nodes.find((n) => n.alias === 'T2')!;
    const n3 = layout.nodes.find((n) => n.alias === 'T3')!;
    const n4 = layout.nodes.find((n) => n.alias === 'T4')!;
    assert.equal(n1.depth, 0);
    assert.equal(n2.depth, 1);
    assert.equal(n3.depth, 1); // Star branch: MAKT and MARC share depth 1
    assert.equal(n4.depth, 2); // Tree branch: MARD hangs off MARC at depth 2
    assert.equal(n1.height, 150); // Adaptive height for 2 leaf rows (fits cleanly without clipping)
    assert.ok(n2.y < n3.y);
    assert.equal(layout.edges.find((e) => e.toAlias === 'T4')?.fromAlias, 'T3');
    assert.equal(layout.edges.find((e) => e.toAlias === 'T4')?.onSummary, 'MATNR+WERKS');

    const groups = groupQueryColumnsByAlias(
      [
        { name: 'T1_MATNR', sourceAlias: 'T1', sourceTable: 'MARA', sourceField: 'MATNR' },
        { name: 'T1_MTART', sourceAlias: 'T1', sourceTable: 'MARA', sourceField: 'MTART' },
        { name: 'T2_MAKTX', sourceAlias: 'T2', sourceTable: 'MAKT', sourceField: 'MAKTX' },
        { name: 'T3_WERKS', sourceAlias: 'T3', sourceTable: 'MARC', sourceField: 'WERKS' },
      ],
      'MARA',
      joins,
    );
    assert.equal(groups.length, 3);
    assert.equal(groups[0].tableName, 'MARA');
    assert.equal(groups[0].colSpan, 2);
    assert.equal(groups[1].tableName, 'MAKT');
    assert.equal(groups[1].colSpan, 1);
    assert.equal(groups[2].tableName, 'MARC');
    assert.equal(groups[2].colSpan, 1);
  });

  it('B14: parses SAP error messages, extracts ABAP throw context, and runs /sap/biz/error-detective', async () => {
    const p1 = parseSapErrorInput('ZMM 012 采购订单核销规则未维护 4500155753 公司代码 CN01');
    assert.equal(p1.arbgb, 'ZMM');
    assert.equal(p1.msgnr, '012');
    assert.equal(p1.inferredDoc, '4500155753');
    assert.equal(p1.inferredCompany, 'CN01');

    const p2 = parseSapErrorInput('ME(083) 数量超出容差');
    assert.equal(p2.arbgb, 'ME');
    assert.equal(p2.msgnr, '083');

    const p3 = parseSapErrorInput('ZMM012 核销规则缺失');
    assert.equal(p3.arbgb, 'ZMM');
    assert.equal(p3.msgnr, '012');

    const p4 = parseSapErrorInput('核销规则未维护');
    assert.equal(p4.arbgb, undefined);
    assert.equal(p4.keyword, '核销规则未维护');

    const abapSrc = [
      'METHOD check_po.',
      '  SELECT SINGLE * FROM zmm_verify_rule INTO @DATA(ls_rule)',
      '    WHERE werks = @iv_werks AND matkl = @iv_matkl.',
      '  IF sy-subrc <> 0.',
      '    MESSAGE e012(zmm) WITH iv_werks iv_matkl.',
      '  ENDIF.',
      'ENDMETHOD.',
    ].join('\n');
    const ctxHit = extractThrowContextFromAbapSource(abapSrc, 'ZMM', '012');
    assert.ok(ctxHit);
    assert.equal(ctxHit!.highlightLine, 5);
    assert.ok(ctxHit!.conditionSummary?.includes('IF sy-subrc <> 0'));
    assert.deepEqual(ctxHit!.referencedTables, ['ZMM_VERIFY_RULE']);

    // End-to-end HTTP route test for POST /dsh-abap-diff/sap/biz/error-detective
    const { ctx, registeredTools } = createBizHarness();
    registeredTools.set('mcp__abap-adt-cspc-100__SAP', {
      async execute(args: any) {
        const wrap = (payload: unknown) => ({ content: [{ type: 'text', text: JSON.stringify(payload) }] });
        const action = String(args?.action ?? '');
        const target = String(args?.target ?? '');
        const params = args?.params ?? {};
        if (action === 'query') {
          const sql = String(params.sql_query ?? '').toUpperCase();
          if (sql.includes('FROM T001W')) {
            return wrap({
              Columns: [{ Name: 'WERKS' }, { Name: 'NAME1' }],
              Rows: [{ WERKS: 'A050', NAME1: '惠州工厂' }],
            });
          }
          if (sql.includes('FROM T001')) {
            return wrap({
              Columns: [{ Name: 'BUKRS' }, { Name: 'BUTXT' }],
              Rows: [{ BUKRS: 'CN01', BUTXT: '中海壳牌' }],
            });
          }
          if (sql.includes('FROM T100')) {
            return wrap({
              Columns: [{ Name: 'ARBGB' }, { Name: 'MSGNR' }, { Name: 'SPRSL' }, { Name: 'TEXT' }],
              Rows: [{ ARBGB: 'ZMM', MSGNR: '012', SPRSL: '1', TEXT: '核销规则未维护(&1/&2)' }],
            });
          }
          if (sql.includes('FROM ZMM_VERIFY_RULE')) {
            return wrap({
              Columns: [{ Name: 'WERKS' }, { Name: 'MATKL' }],
              Rows: [],
            });
          }
          return wrap({ Columns: [], Rows: [] });
        }
        if (action === 'analyze' && (target === 'callers' || target === 'usage' || target.includes('ref'))) {
          return wrap([
            {
              name: 'ZCL_MM_PO_BADI_CHECK',
              type: 'CLAS/OC',
              uri: '/sap/bc/adt/oo/classes/zcl_mm_po_badi_check/source/main',
            },
          ]);
        }
        if (action === 'read') {
          return { content: [{ type: 'text', text: abapSrc }] };
        }
        return wrap([]);
      },
    });

    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'abap-detective-'));
    try {
      const git = new ShadowGitRepo(tmpRoot);
      const store = new SessionStore(tmpRoot, git);
      await store.init();
      const handler = createAbapDiffHttpHandler(store, {
        admitRequest: () => undefined,
        investigateSapError: (q) => investigateSapError(ctx as any, q),
        getSapDiagContextOptions: (q) => getSapDiagContextOptions(ctx as any, q),
      });
      const req = makeReq('POST', '/dsh-abap-diff/sap/biz/error-detective', {
        serverName: 'abap-adt-cspc-100',
        messageInput: 'ZMM 012 核销规则未维护',
        docNumber: '4500155753',
        companyCode: 'CN01',
        plant: 'A050',
      });
      const rr = makeRes();
      await handler(req, rr.res);
      const out = rr.read();
      assert.equal(out.status, 200);
      assert.equal(out.json.parsedMessage?.arbgb, 'ZMM');
      assert.equal(out.json.parsedMessage?.msgnr, '012');
      assert.ok(Array.isArray(out.json.t100Matches) && out.json.t100Matches.length >= 1);
      assert.ok(out.json.verdict?.headline);
      assert.ok(Array.isArray(out.json.stepsLog) && out.json.stepsLog.length >= 3);

      const ctxRes = makeRes();
      await handler(makeReq('GET', '/dsh-abap-diff/sap/biz/diag-context?server=abap-adt-cspc-100'), ctxRes.res);
      const ctxOut = ctxRes.read();
      assert.equal(ctxOut.status, 200);
      assert.equal(ctxOut.json.companies?.[0]?.code, 'CN01');
      assert.equal(ctxOut.json.plants?.[0]?.code, 'A050');
      assert.equal(ctxOut.json.customMessages?.[0]?.arbgb, 'ZMM');
    } finally {
      await fs.rm(tmpRoot, { recursive: true, force: true });
    }
  });

  it('B15: analyzes ABAP control/data flow into 3-lane layout, risk flags, Mermaid, and SVG', () => {
    const sample0 = ABAP_FLOW_DEMO_SAMPLES[0];
    const sample0Merged = mergeAbapProgramBundle(
      sample0.objectName,
      sample0.sourceText,
      sample0.includes ?? [],
    );
    const g = analyzeAbapLogicFlow(sample0Merged.mergedSource, {
      objectName: sample0.objectName,
      objectType: sample0.objectType,
      isDemo: true,
    });
    assert.equal(g.objectName, 'ZMMC0019');
    assert.ok(g.units.length >= 4, 'should parse START-OF-SELECTION and FORM units across merged bundle');
    assert.ok(g.stats.readTables >= 4, 'should detect EKKO, EKPO, ZMM_VERIFY_RULE, LFA1, LFB1');
    assert.ok(g.stats.writeTables >= 1, 'should detect MODIFY ZMM_RELEASE_LOG');
    assert.ok(g.stats.throws >= 3, 'should detect ZMM 001, ZMM 012, ZFI 088');
    assert.ok(
      g.risks.some((r) => r.title.includes('循环内查库')),
      'should flag SELECT inside LOOP risk automatically',
    );
    assert.ok(
      g.nodes.some((n) => n.kind === 'call' && n.targetUnitId),
      'PERFORM calls should link to their target FORM unit',
    );

    const layout = computeAbapFlowLayout(g, 'ALL');
    assert.equal(layout.lanes.length, 3);
    assert.ok(layout.nodes.length >= 10);
    assert.ok(layout.edges.length >= 8);
    assert.ok(layout.width > 900 && layout.height > 400);

    const mermaid = generateAbapFlowMermaid(g);
    assert.ok(mermaid.startsWith('flowchart LR'));
    assert.ok(mermaid.includes('ZMM_VERIFY_RULE'));
    assert.ok(mermaid.includes('BAPI_PO_RELEASE'));

    const svg = generateAbapFlowSvg(g);
    assert.ok(svg.startsWith('<svg '));
    assert.ok(svg.includes('ZMM_VERIFY_RULE'));

    const prompt = buildAbapFlowAiSpecPrompt(g, sample0Merged.mergedSource);
    assert.ok(prompt.includes('程序业务说明书'));
    assert.ok(prompt.includes('ZMMC0019'));

    // Verify FUGR demo functions + CLAS demo cleanly
    const fugrSample = ABAP_FLOW_DEMO_SAMPLES[1];
    assert.ok((fugrSample.fugrMembers?.functions.length ?? 0) >= 2);
    const fmMerged = mergeAbapProgramBundle(
      fugrSample.fugrMembers!.functions[0].name,
      fugrSample.fugrMembers!.functions[0].source,
      fugrSample.fugrMembers!.includes,
    );
    const fg = analyzeAbapLogicFlow(fmMerged.mergedSource, {
      objectName: fugrSample.fugrMembers!.functions[0].name,
      objectType: 'FUNC',
      isDemo: true,
    });
    assert.ok(fg.nodes.length >= 6 && fg.edges.length >= 4);

    const clasSample = ABAP_FLOW_DEMO_SAMPLES[2];
    const cg = analyzeAbapLogicFlow(clasSample.sourceText, {
      objectName: clasSample.objectName,
      objectType: clasSample.objectType,
      isDemo: true,
    });
    assert.ok(cg.nodes.length >= 6 && cg.edges.length >= 4);

    // Regression checks from real-world complex program (ZMMC0019_F01):
    // 1. No decoration comments like "&-----*" as titles/subtitles
    // 2. MESSAGE S001(00) is NOT treated as an error throw
    // 3. Plain EXIT. inside LOOP does NOT trigger false BAdI COMMIT WORK risk
    // 4. UI helper FORMs (FRM_SET_SCREEN / LOOP AT SCREEN) filtered out in coreOnly macro mode
    const noisyProg = [
      '*&---------------------------------------------------------------------*',
      '*& Form FRM_SET_SCREEN',
      '*&---------------------------------------------------------------------*',
      'FORM frm_set_screen.',
      '  LOOP AT SCREEN.',
      "    IF p_r1 = abap_true AND screen-group1 = 'MD2'.",
      "      screen-active = '0'.",
      '      MODIFY SCREEN.',
      '    ENDIF.',
      '  ENDLOOP.',
      "  MESSAGE s001(00) WITH 'OK'.",
      'ENDFORM.',
      '*&---------------------------------------------------------------------*',
      '*& 核心业务：拉取物料并调用标准 BAPI 保存',
      '*&---------------------------------------------------------------------*',
      'FORM frm_import_data.',
      '  SELECT matnr FROM mara INTO TABLE @DATA(lt_mara).',
      '  LOOP AT lt_mara INTO DATA(ls_m).',
      '    IF ls_m-matnr IS INITIAL.',
      '      EXIT.',
      '    ENDIF.',
      "    CALL FUNCTION 'BAPI_MATERIAL_SAVEDATA'.",
      '    COMMIT WORK.',
      '  ENDLOOP.',
      'ENDFORM.',
    ].join('\n');
    const ng = analyzeAbapLogicFlow(noisyProg, { objectName: 'ZMMC0019_F01', objectType: 'INCL' });
    assert.equal(ng.stats.throws, 0, 'MESSAGE S001 must not count as error throw');
    assert.equal(ng.stats.writeTables, 0, 'MODIFY SCREEN must not count as DB write');
    assert.ok(
      !ng.risks.some((r) => r.title.includes('COMMIT WORK')),
      'plain report EXIT. must not trigger BAdI COMMIT WORK false positive',
    );
    const setScrUnit = ng.units.find((u) => u.name === 'FRM_SET_SCREEN')!;
    const impUnit = ng.units.find((u) => u.name === 'FRM_IMPORT_DATA')!;
    assert.equal(setScrUnit.category, 'utility');
    assert.equal(impUnit.category, 'business');
    assert.equal(impUnit.comment, '核心业务：拉取物料并调用标准 BAPI 保存');
    assert.ok(!setScrUnit.comment || !setScrUnit.comment.includes('---'));

    const macroCore = computeAbapMacroLayout(ng, { coreOnly: true });
    assert.equal(macroCore.mode, 'macro');
    const centerMacro = macroCore.nodes.filter((n) => n.lane === 'center');
    assert.equal(centerMacro.length, 1, 'macro coreOnly should show only core business FORM');
    assert.equal(centerMacro[0].title, 'FRM_IMPORT_DATA');
  });

  it('B16: supports flow favorites, smart prefix search ranking, and multi-file program bundle merging', () => {
    // 1. Smart search prefix normalization & ranking (ZMMC0019 -> ZMMC0019*, PROG first before INCL)
    assert.equal(normalizeFlowSearchQuery('zmmc0019'), 'ZMMC0019*');
    assert.equal(normalizeFlowSearchQuery('ZFG_MES*'), 'ZFG_MES*');

    const ranked = rankFlowSearchHits(
      [
        { serverName: 's', objectType: 'INCL', objectName: 'ZMMC0019_TOP' },
        { serverName: 's', objectType: 'INCL', objectName: 'ZMMC0019_F01' },
        { serverName: 's', objectType: 'PROG', objectName: 'ZMMC0019' },
        { serverName: 's', objectType: 'INCL', objectName: 'ZMMC0019_SEL' },
      ],
      'ZMMC0019',
    );
    assert.equal(ranked[0].objectName, 'ZMMC0019');
    assert.equal(ranked[0].objectType, 'PROG');
    assert.equal(ranked[1].objectName, 'ZMMC0019_F01');
    assert.equal(classifyIncludeRole('ZMMC0019_F01').kind, 'logic');
    assert.equal(classifyIncludeRole('ZMMC0019_TOP').kind, 'top');
    assert.equal(classifyIncludeRole('ZMMC0019_SEL').kind, 'sel');
    assert.equal(isLogicInclude('ZMMC0019_F01'), true);
    assert.equal(isLogicInclude('ZMMC0019_TOP'), false);

    // 2. Multi-file program bundle merging links START-OF-SELECTION in ZMMC0019 -> FORM in ZMMC0019_F01
    const sampleBundle = ABAP_FLOW_DEMO_SAMPLES[0];
    const logicIncs = (sampleBundle.includes ?? []).filter((i) => isLogicInclude(i.name));
    const merged = mergeAbapProgramBundle(sampleBundle.objectName, sampleBundle.sourceText, logicIncs);
    assert.ok(merged.includedFiles.includes('ZMMC0019'));
    assert.ok(merged.includedFiles.includes('ZMMC0019_F01'));
    assert.equal(merged.mergedSource.split('\n').length, merged.lineOrigins.length);
    const bg = analyzeAbapLogicFlow(merged.mergedSource, {
      objectName: sampleBundle.objectName,
      objectType: 'PROG',
    });
    const startUnit = bg.units.find((u) => u.name === 'START-OF-SELECTION');
    const releaseUnit = bg.units.find((u) => u.name === 'FRM_CHECK_AND_RELEASE');
    assert.ok(startUnit && releaseUnit);
    assert.ok(
      startUnit!.callsUnits.includes(releaseUnit!.id),
      'merged bundle should link START-OF-SELECTION PERFORM directly to FORM inside F01 include',
    );

    // 3. Favorites CRUD + pinning
    let favs = upsertFlowFavorite([], {
      id: 'f1',
      label: '物料批量扩充',
      objectType: 'prog',
      objectName: 'zmmc0019',
      serverName: 'abap-adt-cspc',
    });
    favs = upsertFlowFavorite(favs, {
      id: 'f2',
      label: 'MES财务接口组',
      objectType: 'FUGR',
      objectName: 'ZFG_FI_MES',
      pinned: true,
      serverName: 'abap-adt-cspc',
    });
    assert.equal(favs.length, 2);
    assert.equal(favs[0].objectName, 'ZFG_FI_MES');
    assert.equal(favs[1].objectName, 'ZMMC0019');
    favs = deleteFlowFavorite(favs, 'f2');
    assert.equal(favs.length, 1);
  });

  it('B17: parses *_SEL into interactive selection-screen blocks and *_TOP into 3-column data lineage model', () => {
    const sample0 = ABAP_FLOW_DEMO_SAMPLES[0];
    const selInc = sample0.includes!.find((i) => i.name === 'ZMMC0019_SEL')!;
    const topInc = sample0.includes!.find((i) => i.name === 'ZMMC0019_TOP')!;

    const sel = analyzeAbapSelectionScreen(selInc.source);
    assert.equal(sel.blocks.length, 3, 'should parse 3 SELECTION-SCREEN frames');
    assert.ok(sel.totalControls >= 8, 'should parse radio buttons, select-options, checkbox, and file param');
    assert.ok(sel.radioGroups.includes('GRP1'));
    assert.ok(sel.modifIds.includes('MD1') && sel.modifIds.includes('MD2'));
    const bukrsItem = sel.blocks.flatMap((b) => b.items).find((it) => it.name === 'P_BUKRS');
    assert.equal(bukrsItem?.obligatory, true);
    assert.equal(bukrsItem?.defaultVal, 'CN01');
    const selMd = generateSelectionScreenMarkdown(sel, 'ZMMC0019_SEL');
    assert.ok(selMd.includes('| 区块 | 参数名 |'));
    assert.ok(selMd.includes('`P_BUKRS`'));

    const dm = analyzeAbapDataModel(topInc.source);
    assert.ok(dm.tables.some((t) => t.name === 'EKKO') && dm.tables.some((t) => t.name === 'MARA'));
    assert.equal(dm.types.length, 2, 'should parse TY_PO_ALV and TY_RULE_CACHE');
    const poAlv = dm.types.find((t) => t.name === 'TY_PO_ALV')!;
    assert.ok(poAlv.fields.length >= 10);
    assert.ok(poAlv.referencedTables.includes('EKKO') && poAlv.referencedTables.includes('MARA'));
    const gtPo = dm.globals.find((g) => g.name === 'GT_PO')!;
    assert.equal(gtPo.kind, 'itab');
    assert.equal(gtPo.linkedTypeName, 'TY_PO_ALV');
    assert.ok(dm.classes.some((c) => c.name === 'CL_SALV_TABLE'));
    assert.ok(dm.constants.length >= 3);
    const dmMd = generateDataModelMarkdown(dm, 'ZMMC0019_TOP');
    assert.ok(dmMd.includes('TY_PO_ALV') && dmMd.includes('GT_PO'));
  });

  it('B18: loads live SAP program text pool (i18n/texts_get + DDIC) and overlays real labels onto *_SEL', async () => {
    const selSrc = [
      'SELECTION-SCREEN BEGIN OF BLOCK b1 WITH FRAME TITLE text-s01.',
      "  PARAMETERS: p_r1 RADIOBUTTON GROUP g1 USER-COMMAND u1 DEFAULT 'X',",
      '              p_r2 RADIOBUTTON GROUP g1.',
      'SELECTION-SCREEN END OF BLOCK b1.',
      'SELECTION-SCREEN BEGIN OF BLOCK b2 WITH FRAME TITLE text-s02.',
      '  PARAMETERS: p_file TYPE rlgrap-filename MODIF ID md1.',
      'SELECTION-SCREEN END OF BLOCK b2.',
      'SELECTION-SCREEN BEGIN OF BLOCK b3 WITH FRAME TITLE text-s03.',
      '  SELECT-OPTIONS: s_matnr FOR mara-matnr MODIF ID md2,',
      '                  s_werks FOR marc-werks MODIF ID md2.',
      'SELECTION-SCREEN END OF BLOCK b3.',
    ].join('\n');

    const { ctx, registeredTools } = createBizHarness();
    registeredTools.set('mcp__abap-adt-cspc__SAP', {
      async execute(args: any) {
        const wrap = (payload: unknown) => ({ content: [{ type: 'text', text: JSON.stringify(payload) }] });
        if (args?.action === 'i18n' && args?.params?.op === 'texts_get' && args?.params?.program_name === 'ZMMC0019') {
          return wrap({
            language: 'ZH',
            entries: [
              { id: 'I', key: 'S01', text: '处理模式' },
              { id: 'I', key: 'S02', text: '上载参数' },
              { id: 'I', key: 'S03', text: '下载参数' },
              { id: 'S', key: 'P_R1', text: '物料主数据批导' },
              { id: 'S', key: 'P_R2', text: '物料主数据下载' },
              { id: 'S', key: 'P_FILE', text: '文件名　' },
              { id: 'S', key: 'S_MATNR', text: 'D       .' },
              { id: 'S', key: 'S_WERKS', text: '工厂' },
            ],
          });
        }
        if (args?.action === 'query' && String(args?.params?.sql_query ?? '').toUpperCase().includes('FROM DD03L')) {
          return wrap({
            Columns: [{ Name: 'FIELDNAME' }, { Name: 'SCRTEXT_M' }],
            Rows: [{ FIELDNAME: 'MATNR', SCRTEXT_M: '物料' }],
          });
        }
        return wrap({ Columns: [], Rows: [] });
      },
    });

    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'abap-prog-texts-'));
    try {
      const git = new ShadowGitRepo(tmpRoot);
      const store = new SessionStore(tmpRoot, git);
      await store.init();
      const handler = createAbapDiffHttpHandler(store, {
        admitRequest: () => undefined,
        getSapProgramTexts: (q) => getSapProgramTexts(ctx as any, q),
      });
      const rr = makeRes();
      await handler(
        makeReq(
          'GET',
          '/dsh-abap-diff/sap/biz/program-texts?server=abap-adt-cspc&program=ZMMC0019_SEL&refs=MARA-MATNR,MARC-WERKS',
        ),
        rr.res,
      );
      const out = rr.read();
      assert.equal(out.status, 200);
      assert.equal(out.json.resolvedFrom, 'ZMMC0019');
      assert.equal(out.json.symbols.S01, '处理模式');
      assert.equal(out.json.selections.P_FILE, '文件名');
      assert.equal(out.json.ddicLabels?.['MARA-MATNR'], '物料');

      const rawSel = analyzeAbapSelectionScreen(selSrc);
      const hydrated = applyProgramTextPoolToSelectionScreen(rawSel, out.json);
      assert.equal(hydrated.blocks[0].title, '处理模式');
      assert.equal(hydrated.blocks[1].title, '上载参数');
      assert.equal(hydrated.blocks[2].title, '下载参数');
      const allItems = hydrated.blocks.flatMap((b) => b.items);
      assert.equal(allItems.find((i) => i.name === 'P_R1')?.label, '物料主数据批导');
      assert.equal(allItems.find((i) => i.name === 'P_FILE')?.label, '文件名');
      assert.equal(allItems.find((i) => i.name === 'S_MATNR')?.label, '物料');
      assert.equal(allItems.find((i) => i.name === 'S_WERKS')?.label, '工厂');
    } finally {
      await fs.rm(tmpRoot, { recursive: true, force: true });
    }
  });

  it('B19: compiles business sandbox forms into SAP BAPI payloads with *X flags and supports live clone/options routes', async () => {
    const poCall = compilePoCreateBapi(
      {
        compCode: 'cn01',
        docType: 'nb',
        vendor: '810082',
        purchOrg: 'p001',
        purGroup: '001',
        currency: 'cny',
        docDate: '2026-12-26',
      },
      [
        {
          id: '1',
          itemNo: '10',
          material: '47010903',
          plant: 'a050',
          stgeLoc: '0001',
          quantity: '15',
          unit: 'ea',
          netPrice: '250',
        },
      ],
    );
    assert.equal(poCall.functionName, 'BAPI_PO_CREATE1');
    assert.equal((poCall.params.POHEADER as any).VENDOR, '0000810082');
    assert.equal((poCall.params.POHEADERX as any).COMP_CODE, 'X');
    assert.equal((poCall.params.POHEADERX as any).VENDOR, 'X');
    assert.equal(poCall.tables.POITEM[0].PO_ITEM, '00010');
    assert.equal(poCall.tables.POITEM[0].MATERIAL, '000000000047010903');
    assert.equal(poCall.tables.POITEMX[0].PO_ITEMX, 'X');
    assert.equal(poCall.tables.POITEMX[0].QUANTITY, 'X');

    const migoCall = compileGoodsMvtBapi(
      { moveType: '101', pstngDate: '2026-12-26', docDate: '2026-12-26', headerTxt: 'GR', refPo: '4500155753', costCenter: '' },
      [{ id: '1', material: '47010903', plant: 'A050', stgeLoc: '0001', quantity: '5', unit: 'EA', poItem: '10', moveStloc: '' }],
    );
    assert.equal((migoCall.params.GOODSMVT_CODE as any).GM_CODE, '01');
    assert.equal(migoCall.tables.GOODSMVT_ITEM[0].MVT_IND, 'B');
    assert.equal(migoCall.tables.GOODSMVT_ITEM[0].PO_NUMBER, '4500155753');

    const matCall = compileMaterialSaveBapi({
      material: '47010903',
      indSector: 'M',
      matlType: 'ROH',
      description: '测试阀门',
      baseUom: 'EA',
      matlGroup: 'CH01',
      plant: 'A050',
      stgeLoc: '0001',
      mrpType: 'PD',
      purGroup: '001',
    });
    assert.equal((matCall.params.HEADDATA as any).STORAGE_VIEW, 'X');
    assert.equal(matCall.tables.MATERIALDESCRIPTION[0].MATL_DESC, '测试阀门');

    const created = extractCreatedDocFromResult(
      {
        serverName: 'abap-adt-cspc',
        functionName: 'BAPI_PO_CREATE1',
        mode: 'rfc',
        testRun: false,
        committed: true,
        success: true,
        durationMs: 120,
        returnMessages: [{ type: 'S', message: '标准采购订单创建成功 4500155901' }],
        rawText: '{"EXPPURCHASEORDER":"4500155901"}',
        executedAt: new Date().toISOString(),
      },
      'po_create',
    );
    assert.deepEqual(created, { docType: 'PO', docNumber: '4500155901' });

    const { ctx, registeredTools } = createBizHarness();
    registeredTools.set('mcp__abap-adt-cspc__SAP', {
      async execute(args: any) {
        const wrap = (payload: unknown) => ({ content: [{ type: 'text', text: JSON.stringify(payload) }] });
        const sql = String(args?.params?.sql_query ?? '').toUpperCase();
        if (sql.includes('FROM T001W')) return wrap({ Rows: [{ WERKS: 'A050', NAME1: '惠州工厂' }] });
        if (sql.includes('FROM T001L')) return wrap({ Rows: [{ WERKS: 'A050', LGORT: '0001', LGOBE: '主库' }] });
        if (sql.includes('FROM T001')) return wrap({ Rows: [{ BUKRS: 'CN01', BUTXT: '中海壳牌' }] });
        if (sql.includes('FROM T024E')) return wrap({ Rows: [{ EKORG: 'P001', EKOTX: '主采购组织' }] });
        if (sql.includes('FROM T024')) return wrap({ Rows: [{ EKGRP: '001', EKNAM: '化工采购组' }] });
        if (sql.includes('FROM LFA1')) return wrap({ Rows: [{ LIFNR: '0000810082', NAME1: 'CSPC SUPPLIER' }] });
        if (sql.includes('FROM MARA')) return wrap({ Rows: [{ MATNR: '000000000047010903', MEINS: 'EA', MATKL: 'CH01', MTART: 'ROH', MAKTX: '测试阀门' }] });
        if (sql.includes('FROM EKKO')) return wrap({ Rows: [{ EBELN: '4500155753', BUKRS: 'CN01', BSART: 'NB', LIFNR: '0000810082', EKORG: 'P001', EKGRP: '001', WAERS: 'CNY' }] });
        if (sql.includes('FROM EKPO')) return wrap({ Rows: [{ EBELP: '00010', MATNR: '000000000047010903', WERKS: 'A050', LGORT: '0001', MENGE: '10', MEINS: 'EA', NETPR: '200' }] });
        return wrap({ Rows: [] });
      },
    });

    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'abap-sb-'));
    try {
      const git = new ShadowGitRepo(tmpRoot);
      const store = new SessionStore(tmpRoot, git);
      await store.init();
      const handler = createAbapDiffHttpHandler(store, {
        admitRequest: () => undefined,
        getSapSandboxOptions: (q) => getSapSandboxOptions(ctx as any, q),
        cloneSapDocForSandbox: (q) => cloneSapDocForSandbox(ctx as any, q),
      });

      const optR = makeRes();
      await handler(makeReq('GET', '/dsh-abap-diff/sap/biz/sandbox-options?server=abap-adt-cspc'), optR.res);
      const optOut = optR.read();
      assert.equal(optOut.status, 200);
      assert.equal(optOut.json.companies?.[0]?.code, 'CN01');
      assert.equal(optOut.json.recentPos?.[0]?.docNumber, '4500155753');

      const cloneR = makeRes();
      await handler(makeReq('GET', '/dsh-abap-diff/sap/biz/sandbox-clone?server=abap-adt-cspc&kind=PO&doc=4500155753'), cloneR.res);
      const cloneOut = cloneR.read();
      assert.equal(cloneOut.status, 200);
      assert.equal(cloneOut.json.header?.compCode, 'CN01');
      assert.equal(cloneOut.json.header?.vendor, '810082');
      assert.equal(cloneOut.json.items?.[0]?.material, '47010903');
    } finally {
      await fs.rm(tmpRoot, { recursive: true, force: true });
    }
  });

  it('B20: inspects BAPI DNA/DDIC structs, catches silent failures (*X / COMMIT), verifies DB diff & generates ABAP snippet', async () => {
    const sampleParams = [
      { name: 'PURCHASEORDER', paramType: 'I' as const, structure: 'BAPIMEPOHEADER-PO_NUMBER', optional: false },
      { name: 'POHEADER', paramType: 'I' as const, structure: 'BAPIMEPOHEADER', optional: true },
      { name: 'POHEADERX', paramType: 'I' as const, structure: 'BAPIMEPOHEADERX', optional: true },
      { name: 'TESTRUN', paramType: 'I' as const, structure: 'BAPIFLAG-BAPIFLAG', optional: true },
      { name: 'POITEM', paramType: 'T' as const, structure: 'BAPIMEPOITEM', optional: true },
      { name: 'POITEMX', paramType: 'T' as const, structure: 'BAPIMEPOITEMX', optional: true },
      { name: 'RETURN', paramType: 'T' as const, structure: 'BAPIRET2', optional: true },
    ];

    const dna = analyzeBapiSignatureMeta('BAPI_PO_CHANGE', sampleParams);
    assert.equal(dna.isBapi, true);
    assert.equal(dna.supportsTestRun, true);
    assert.equal(dna.requiresCommit, true);
    assert.equal(dna.returnParam, 'RETURN');
    assert.equal(dna.returnParamType, 'T');
    assert.equal(dna.xPairs.length, 2);
    assert.equal(dna.suggestedVerify?.tableName, 'EKKO');

    // Preflight catches missing *X flag & unpadded ALPHA vendor
    const rawParams = {
      PURCHASEORDER: '4500155753',
      POHEADER: { PUR_GROUP: '002', VENDOR: '810082' },
    };
    const rawTables = {
      POITEM: [{ PO_ITEM: '00010', QUANTITY: '20' }],
    };
    const issuesBefore = runBapiPreflightCheck({
      functionName: 'BAPI_PO_CHANGE',
      inspect: { ...dna, params: sampleParams },
      params: rawParams,
      tables: rawTables,
      mode: 'abap',
      testRun: false,
      commit: true,
    });
    assert.ok(issuesBefore.some((i) => i.code === 'MISSING_X_FLAG' && i.paramName === 'POHEADERX'));
    assert.ok(issuesBefore.some((i) => i.code === 'MISSING_X_FLAG' && i.paramName === 'POITEMX'));
    assert.ok(issuesBefore.some((i) => i.code === 'UNPADDED_ALPHA' && i.fieldName === 'VENDOR'));

    // Auto-fix *X flags + ALPHA padding clears preflight cleanly
    const xSynced = autoSyncXFlags(rawParams, rawTables, dna.xPairs);
    assert.ok(xSynced.fixedCount >= 3);
    assert.equal((xSynced.params.POHEADERX as any).PUR_GROUP, 'X');
    assert.equal((xSynced.tables.POITEMX as any)[0].PO_ITEMX, 'X');
    assert.equal((xSynced.tables.POITEMX as any)[0].QUANTITY, 'X');

    const padded = autoPadBapiAlphaValues(xSynced.params, xSynced.tables);
    assert.equal((padded.params.POHEADER as any).VENDOR, '0000810082');

    const issuesAfter = runBapiPreflightCheck({
      functionName: 'BAPI_PO_CHANGE',
      inspect: { ...dna, params: sampleParams },
      params: padded.params,
      tables: padded.tables,
      mode: 'abap',
      testRun: false,
      commit: true,
    });
    assert.equal(issuesAfter.length, 0);

    // Silent failure verdict when BAPI returns S but DB snapshot did not change
    const unchangedProof = diffDbSnapshots(
      'EKKO',
      "EBELN = '4500155753'",
      [{ EBELN: '4500155753', EKGRP: '001' }],
      [{ EBELN: '4500155753', EKGRP: '001' }],
    );
    assert.equal(unchangedProof.changed, false);
    const silentVerdict = synthesizeBapiVerdict({
      functionName: 'BAPI_PO_CHANGE',
      testRun: false,
      commit: true,
      mode: 'abap',
      returnMessages: [{ type: 'S', id: '06', number: '022', message: '未做任何更改' }],
      preflightIssues: issuesBefore,
      dbProof: unchangedProof,
      sm13Failures: [],
    });
    assert.equal(silentVerdict.status, 'silent_failure');

    // Verified write verdict when DB diff detects field change
    const changedProof = diffDbSnapshots(
      'EKKO',
      "EBELN = '4500155753'",
      [{ EBELN: '4500155753', EKGRP: '001' }],
      [{ EBELN: '4500155753', EKGRP: '002' }],
      { EKGRP: '采购组' },
    );
    assert.equal(changedProof.changed, true);
    assert.equal(changedProof.fieldDiffs.length, 1);
    assert.equal(changedProof.fieldDiffs[0].field, 'EKGRP');
    const verifiedVerdict = synthesizeBapiVerdict({
      functionName: 'BAPI_PO_CHANGE',
      testRun: false,
      commit: true,
      mode: 'abap',
      returnMessages: [{ type: 'S', id: '06', number: '023', message: 'PO 4500155753 changed' }],
      preflightIssues: [],
      dbProof: changedProof,
      sm13Failures: [],
    });
    assert.equal(verifiedVerdict.status, 'verified_write');

    // Production ABAP snippet contains CALL FUNCTION + COMMIT + ROLLBACK
    const abapCode = generateProductionAbapBapiCode({
      functionName: 'BAPI_PO_CHANGE',
      params: padded.params,
      tables: padded.tables,
      inspect: { ...dna, params: sampleParams },
      testRun: false,
      commit: true,
    });
    assert.match(abapCode, /CALL FUNCTION 'BAPI_PO_CHANGE'/);
    assert.match(abapCode, /BAPI_TRANSACTION_COMMIT/);
    assert.match(abapCode, /BAPI_TRANSACTION_ROLLBACK/);

    // End-to-end HTTP routes: GET /sap/biz/bapi-inspect & POST /sap/biz/bapi-verify
    const { ctx, registeredTools } = createBizHarness();
    let ekkoQueryCount = 0;
    registeredTools.set('mcp__abap-adt-cspc__SAP', {
      async execute(args: any) {
        const wrap = (payload: unknown) => ({ content: [{ type: 'text', text: JSON.stringify(payload) }] });
        if (args?.action === 'analyze' && args?.params?.type === 'execute_abap') {
          assert.match(String(args.params.code), /CALL FUNCTION 'BAPI_PO_CHANGE'/);
          assert.match(String(args.params.code), /BAPI_TRANSACTION_COMMIT/);
          return wrap([{ TYPE: 'S', ID: '06', NUMBER: '023', MESSAGE: '标准采购订单 4500155753 已更改' }]);
        }
        const sql = String(args?.params?.sql_query ?? '').toUpperCase();
        if (sql.includes('FROM FUPARAREF')) {
          return wrap({
            Rows: [
              { PARAMETER: 'PURCHASEORDER', PARAMTYPE: 'I', STRUCTURE: 'BAPIMEPOHEADER-PO_NUMBER', OPTIONAL: '' },
              { PARAMETER: 'POHEADER', PARAMTYPE: 'I', STRUCTURE: 'BAPIMEPOHEADER', OPTIONAL: 'X' },
              { PARAMETER: 'POHEADERX', PARAMTYPE: 'I', STRUCTURE: 'BAPIMEPOHEADERX', OPTIONAL: 'X' },
              { PARAMETER: 'TESTRUN', PARAMTYPE: 'I', STRUCTURE: 'BAPIFLAG-BAPIFLAG', OPTIONAL: 'X' },
              { PARAMETER: 'RETURN', PARAMTYPE: 'T', STRUCTURE: 'BAPIRET2', OPTIONAL: 'X' },
            ],
          });
        }
        if (sql.includes('FROM TFTIT')) {
          return wrap({ Rows: [{ STEXT: '修改采购订单' }] });
        }
        if (sql.includes('FROM DD03L') && sql.includes("TABNAME = 'BAPIMEPOHEADER'")) {
          return wrap({
            Rows: [
              { FIELDNAME: 'PUR_GROUP', DATATYPE: 'CHAR', LENG: 3, DDTEXT: '采购组', KEYFLAG: '' },
              { FIELDNAME: 'VENDOR', DATATYPE: 'CHAR', LENG: 10, DDTEXT: '供应商', KEYFLAG: '' },
            ],
          });
        }
        if (sql.includes('FROM DD03L') && sql.includes("TABNAME = 'EKKO'")) {
          return wrap({
            Rows: [
              { FIELDNAME: 'EBELN', DATATYPE: 'CHAR', LENG: 10, DDTEXT: '采购凭证号', KEYFLAG: 'X' },
              { FIELDNAME: 'EKGRP', DATATYPE: 'CHAR', LENG: 3, DDTEXT: '采购组', KEYFLAG: '' },
            ],
          });
        }
        if (sql.includes('FROM EKKO') && sql.includes('WHERE')) {
          ekkoQueryCount += 1;
          return wrap({
            Rows: [{ EBELN: '4500155753', EKGRP: ekkoQueryCount === 1 ? '001' : '002' }],
          });
        }
        if (sql.includes('FROM EKKO')) {
          return wrap({
            Rows: [{ EBELN: '4500155753', BSART: 'NB', BUKRS: 'CN01', LIFNR: '0000810082' }],
          });
        }
        if (sql.includes('FROM VBHDR')) {
          return wrap({ Rows: [] });
        }
        return wrap({ Rows: [] });
      },
    });

    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'abap-bv-'));
    try {
      const git = new ShadowGitRepo(tmpRoot);
      const store = new SessionStore(tmpRoot, git);
      await store.init();
      const handler = createAbapDiffHttpHandler(store, {
        admitRequest: () => undefined,
        inspectSapBapi: (q) => inspectSapBapi(ctx as any, q),
        verifySapBapi: (q) => verifySapBapi(ctx as any, store, q),
      });

      const inspectR = makeRes();
      await handler(
        makeReq('GET', '/dsh-abap-diff/sap/biz/bapi-inspect?server=abap-adt-cspc&name=BAPI_PO_CHANGE'),
        inspectR.res,
      );
      const inspectOut = inspectR.read();
      assert.equal(inspectOut.status, 200);
      assert.equal(inspectOut.json.functionName, 'BAPI_PO_CHANGE');
      assert.equal(inspectOut.json.supportsTestRun, true);
      assert.equal(inspectOut.json.xPairs?.[0]?.xParam, 'POHEADERX');
      assert.equal(inspectOut.json.structFields?.BAPIMEPOHEADER?.[0]?.fieldName, 'PUR_GROUP');
      assert.equal(inspectOut.json.recentDocs?.[0]?.docNumber, '4500155753');

      const verifyR = makeRes();
      await handler(
        makeReq('POST', '/dsh-abap-diff/sap/biz/bapi-verify', {
          serverName: 'abap-adt-cspc',
          functionName: 'BAPI_PO_CHANGE',
          params: padded.params,
          tables: {},
          mode: 'abap',
          testRun: false,
          commit: true,
          verifyTable: 'EKKO',
          verifyWhere: "EBELN = '4500155753'",
        }),
        verifyR.res,
      );
      const verifyOut = verifyR.read();
      assert.equal(verifyOut.status, 200);
      assert.equal(verifyOut.json.verdict?.status, 'verified_write');
      assert.equal(verifyOut.json.dbProof?.changed, true);
      assert.equal(verifyOut.json.dbProof?.fieldDiffs?.[0]?.field, 'EKGRP');
      assert.equal(verifyOut.json.dbProof?.fieldDiffs?.[0]?.before, '001');
      assert.equal(verifyOut.json.dbProof?.fieldDiffs?.[0]?.after, '002');
      assert.match(String(verifyOut.json.abapSnippet), /BAPI_TRANSACTION_COMMIT/);
    } finally {
      await fs.rm(tmpRoot, { recursive: true, force: true });
    }
  });

  it('B21: byte-aligns EXTENSIONIN (VALUEPART1..4 + *X), catches missing TE *X, reverse-hydrates live docs & serves HTTP routes', async () => {
    const teHeaderFields = [
      { fieldName: 'PO_NUMBER', dataType: 'CHAR', length: 10, isKey: true },
      { fieldName: 'ZZ_CONTRACT', dataType: 'CHAR', length: 20 },
      { fieldName: 'ZZ_PROJ_CODE', dataType: 'CHAR', length: 12 },
      { fieldName: 'ZZ_URGENT', dataType: 'CHAR', length: 1 },
    ];
    const teHeaderXFields = [
      { fieldName: 'PO_NUMBER', dataType: 'CHAR', length: 10, isKey: true },
      { fieldName: 'ZZ_CONTRACT', dataType: 'CHAR', length: 1 },
      { fieldName: 'ZZ_PROJ_CODE', dataType: 'CHAR', length: 1 },
      { fieldName: 'ZZ_URGENT', dataType: 'CHAR', length: 1 },
    ];

    // 1. Byte-aligned packing + paired BAPI_TE_MEPOHEADERX generation
    const packed = packBapiExtensionEntry(
      {
        id: 'e1',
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
      teHeaderFields,
      teHeaderXFields,
      ['PO_NUMBER'],
    );
    assert.equal(packed.totalLength, 43);
    assert.equal(packed.overflowFields.length, 0);
    assert.equal(packed.dataRow.STRUCTURE, 'BAPI_TE_MEPOHEADER');
    assert.equal(packed.dataRow.VALUEPART1, '4500155753CT-2026-889         PJ-C3PC     X');
    assert.equal(packed.xRow?.STRUCTURE, 'BAPI_TE_MEPOHEADERX');
    assert.equal(packed.xRow?.VALUEPART1, '4500155753XXX');

    // 2. Overflow detection + 240-char split into VALUEPART2
    const longPacked = packBapiExtensionEntry(
      {
        id: 'e2',
        structure: 'ZLONG_TE',
        autoX: false,
        values: { KEY1: '12', TEXT1: 'A'.repeat(235), TEXT2: 'HELLO' },
      },
      [
        { fieldName: 'KEY1', dataType: 'NUMC', length: 5, isKey: true },
        { fieldName: 'TEXT1', dataType: 'CHAR', length: 238 },
        { fieldName: 'TEXT2', dataType: 'CHAR', length: 10 },
      ],
    );
    assert.equal(longPacked.dataRow.VALUEPART1.slice(0, 5), '00012');
    assert.equal(longPacked.dataRow.VALUEPART1.length, 240);
    assert.equal(longPacked.dataRow.VALUEPART2, '   HELLO');

    // 3. Preflight catches missing paired BAPI_TE_MEPOHEADERX row
    const extIssues = runBapiPreflightCheck({
      functionName: 'BAPI_PO_CHANGE',
      params: { PURCHASEORDER: '4500155753' },
      tables: {
        EXTENSIONIN: [packed.dataRow],
      },
      mode: 'abap',
      testRun: false,
      commit: true,
    });
    assert.ok(extIssues.some((i) => i.code === 'EXTENSIONIN_MISSING_X' && i.fieldName === 'BAPI_TE_MEPOHEADERX'));

    // 4. Production ABAP code uses cl_abap_container_utilities=>fill_container_c for structured EXTENSIONIN
    const extEntry = {
      id: 'e1',
      structure: 'BAPI_TE_MEPOHEADER',
      xStructure: 'BAPI_TE_MEPOHEADERX',
      autoX: true,
      values: { PO_NUMBER: '4500155753', ZZ_CONTRACT: 'CT-2026-889' },
    };
    const abapExt = generateProductionAbapBapiCode({
      functionName: 'BAPI_PO_CHANGE',
      params: { PURCHASEORDER: '4500155753' },
      tables: { EXTENSIONIN: compileBapiExtensionInTable([extEntry], { BAPI_TE_MEPOHEADER: teHeaderFields, BAPI_TE_MEPOHEADERX: teHeaderXFields }).rows },
      extensionEntries: [extEntry],
      testRun: false,
      commit: true,
    });
    assert.match(abapExt, /cl_abap_container_utilities=>fill_container_c/);
    assert.match(abapExt, /BAPI_TE_MEPOHEADERX/);

    // 5. Pure hydration mapping for PO (with custom ZZ field auto-extraction) & FI (credit negative sign)
    const poHyd = mapHydratedDocToBapiPayload({
      functionName: 'BAPI_PO_CHANGE',
      sourceKind: 'PO',
      docNumber: '4500155753',
      headerRow: { EBELN: '4500155753', BUKRS: 'CN01', BSART: 'NB', LIFNR: '810082', EKORG: 'P001', EKGRP: '001', WAERS: 'CNY', ZZ_CONTRACT: 'CT-2026-889' },
      itemRows: [{ EBELP: '10', MATNR: '47010903', WERKS: 'A050', LGORT: '0001', MENGE: '10', MEINS: 'EA', NETPR: '200' }],
      teStructFields: { BAPI_TE_MEPOHEADER: teHeaderFields },
    });
    assert.equal((poHyd.params.POHEADER as any).VENDOR, '0000810082');
    assert.equal((poHyd.params.POHEADERX as any).COMP_CODE, 'X');
    assert.equal(poHyd.extensionEntries.length, 1);
    assert.equal(poHyd.extensionEntries[0].values.ZZ_CONTRACT, 'CT-2026-889');
    assert.equal(poHyd.verifyTable, 'EKKO');

    const fiHyd = mapHydratedDocToBapiPayload({
      functionName: 'BAPI_ACC_DOCUMENT_POST',
      sourceKind: 'FI',
      docNumber: '5100000123',
      headerRow: { BELNR: '5100000123', BUKRS: 'CN01', BLART: 'SA', WAERS: 'CNY' },
      itemRows: [
        { HKONT: '66020100', WRBTR: '500', SHKZG: 'S', KOSTL: '1001' },
        { HKONT: '10020100', WRBTR: '500', SHKZG: 'H' },
      ],
    });
    assert.equal((fiHyd.tables.CURRENCYAMOUNT as any)[0].AMT_DOCCUR, '500.00');
    assert.equal((fiHyd.tables.CURRENCYAMOUNT as any)[1].AMT_DOCCUR, '-500.00');

    // 6. End-to-end HTTP routes: GET /sap/biz/bapi-te-struct & POST /sap/biz/bapi-hydrate
    const { ctx, registeredTools } = createBizHarness();
    registeredTools.set('mcp__abap-adt-cspc__SAP', {
      async execute(args: any) {
        const wrap = (payload: unknown) => ({ content: [{ type: 'text', text: JSON.stringify(payload) }] });
        const sql = String(args?.params?.sql_query ?? '').toUpperCase();
        if (sql.includes("TABNAME = 'BAPI_TE_MEPOHEADER'")) {
          return wrap({
            Rows: [
              { FIELDNAME: 'PO_NUMBER', DATATYPE: 'CHAR', LENG: 10, KEYFLAG: 'X', DDTEXT: '采购凭证号' },
              { FIELDNAME: 'ZZ_CONTRACT', DATATYPE: 'CHAR', LENG: 20, KEYFLAG: '', DDTEXT: '框架合同号' },
            ],
          });
        }
        if (sql.includes("TABNAME = 'BAPI_TE_MEPOHEADERX'")) {
          return wrap({
            Rows: [
              { FIELDNAME: 'PO_NUMBER', DATATYPE: 'CHAR', LENG: 10, KEYFLAG: 'X', DDTEXT: '采购凭证号' },
              { FIELDNAME: 'ZZ_CONTRACT', DATATYPE: 'CHAR', LENG: 1, KEYFLAG: '', DDTEXT: '更新标记' },
            ],
          });
        }
        if (sql.includes('FROM EKKO')) {
          return wrap({
            Rows: [{ EBELN: '4500155753', BUKRS: 'CN01', BSART: 'NB', LIFNR: '0000810082', EKORG: 'P001', EKGRP: '001', WAERS: 'CNY', ZZ_CONTRACT: 'CT-2026-889' }],
          });
        }
        if (sql.includes('FROM EKPO')) {
          return wrap({
            Rows: [{ EBELP: '00010', MATNR: '000000000047010903', WERKS: 'A050', LGORT: '0001', MENGE: '10', MEINS: 'EA', NETPR: '200' }],
          });
        }
        return wrap({ Rows: [] });
      },
    });

    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'abap-bv2-'));
    try {
      const git = new ShadowGitRepo(tmpRoot);
      const store = new SessionStore(tmpRoot, git);
      await store.init();
      const handler = createAbapDiffHttpHandler(store, {
        admitRequest: () => undefined,
        getSapBapiTeStructure: (q) => getSapBapiTeStructure(ctx as any, q),
        hydrateSapBapiFromDoc: (q) => hydrateSapBapiFromDoc(ctx as any, q),
      });

      const teR = makeRes();
      await handler(
        makeReq('GET', '/dsh-abap-diff/sap/biz/bapi-te-struct?server=abap-adt-cspc&structure=BAPI_TE_MEPOHEADER'),
        teR.res,
      );
      const teOut = teR.read();
      assert.equal(teOut.status, 200);
      assert.equal(teOut.json.structure, 'BAPI_TE_MEPOHEADER');
      assert.equal(teOut.json.xStructure, 'BAPI_TE_MEPOHEADERX');
      assert.equal(teOut.json.fields?.length, 2);

      const hydR = makeRes();
      await handler(
        makeReq('POST', '/dsh-abap-diff/sap/biz/bapi-hydrate', {
          serverName: 'abap-adt-cspc',
          functionName: 'BAPI_PO_CHANGE',
          docNumber: '4500155753',
        }),
        hydR.res,
      );
      const hydOut = hydR.read();
      assert.equal(hydOut.status, 200);
      assert.equal(hydOut.json.params?.PURCHASEORDER, '4500155753');
      assert.equal(hydOut.json.params?.POHEADERX?.COMP_CODE, 'X');
      assert.equal(hydOut.json.extensionEntries?.[0]?.structure, 'BAPI_TE_MEPOHEADER');
      assert.equal(hydOut.json.extensionEntries?.[0]?.values?.ZZ_CONTRACT, 'CT-2026-889');
      assert.equal(hydOut.json.verifyTable, 'EKKO');
    } finally {
      await fs.rm(tmpRoot, { recursive: true, force: true });
    }
  });

  it('B22: traces ABAP logic flow paths with live/demo read-only SQL, lights up hit/blocked branches & serves /sap/biz/flow-trace', async () => {
    const zmmSample = ABAP_FLOW_DEMO_SAMPLES.find((s) => s.id === 'zmmc0019-bundle')!;
    const selSrc = zmmSample.includes!.find((i) => i.name === 'ZMMC0019_SEL')!.source;
    const f01Src = zmmSample.includes!.find((i) => i.name === 'ZMMC0019_F01')!.source;
    const merged = mergeAbapProgramBundle('ZMMC0019', zmmSample.sourceText, [{ name: 'ZMMC0019_F01', source: f01Src }]);
    const graph = analyzeAbapLogicFlow(merged.mergedSource, { objectName: 'ZMMC0019', objectType: 'PROG' });

    // 1. Auto-extracts selection-screen parameters from *_SEL + main source (excluding FORM-local IV_* params)
    const specs = extractFlowTraceParams(merged.mergedSource, [selSrc]);
    assert.ok(specs.some((p) => p.name === 'S_EBELN' && p.kind === 'SELOPT'));
    assert.ok(specs.some((p) => p.name === 'P_BUKRS' && p.defaultValue === 'CN01'));
    assert.ok(specs.some((p) => p.name === 'P_TEST' && p.kind === 'CHECKBOX'));
    assert.ok(!specs.some((p) => p.name === 'IV_BUKRS' || p.name === 'IV_LIFNR'));

    // 2. Compiles ABAP SELECT with @var & IN @s_ebeln into safe read-only OpenSQL
    const compiled = compileAbapSelectToOpenSql(
      'SELECT a~ebeln, b~werks FROM ekko AS a INNER JOIN ekpo AS b ON a~ebeln = b~ebeln INTO TABLE @DATA(lt_po) WHERE a~ebeln IN @s_ebeln AND a~bukrs = @p_bukrs',
      {
        scalars: { P_BUKRS: 'CN01' },
        ranges: { S_EBELN: ['4500155753'] },
        tables: {},
        structs: {},
        sySubrc: 0,
      },
    );
    assert.ok(compiled);
    assert.match(compiled!.sql, /a~ebeln = '4500155753'/);
    assert.match(compiled!.sql, /a~bukrs = 'CN01'/);

    // 3. Evaluates compound ABAP conditions cleanly
    const condTrue = evaluateAbapCondition('sy-subrc <> 0 OR ls_vendor-akont IS INITIAL', {
      scalars: {},
      ranges: {},
      tables: {},
      structs: { LS_VENDOR: { LIFNR: '0000810099', AKONT: '' } },
      sySubrc: 0,
    });
    assert.equal(condTrue.result, true);

    const demoExec = createDemoFlowSqlExecutor();

    // 4. Scenario A: Missing verify rule (PO 4500155754 -> MATKL=CH99) blocks on ZMM 012
    const traceRuleErr = await traceAbapLogicFlow(merged.mergedSource, graph, {
      inputs: { S_EBELN: '4500155754', P_BUKRS: 'CN01', P_WERKS: 'A050', P_TEST: '' },
      querySql: demoExec,
      isDemo: true,
    });
    assert.equal(traceRuleErr.outcome, 'blocked');
    assert.match(traceRuleErr.blockedMessage || '', /ZMM 012/);
    assert.match(traceRuleErr.blockedMessage || '', /CH99/);
    assert.ok(traceRuleErr.hitTableNames.includes('EKKO'));
    assert.ok(traceRuleErr.hitTableNames.includes('ZMM_VERIFY_RULE'));
    assert.ok(!traceRuleErr.hitOutputNames.includes('BAPI_PO_RELEASE'));

    // 5. Scenario B: Missing vendor FI view (PO 4500155755 -> LIFNR=0000810099) recurses into FRM_CHECK_VENDOR & blocks on ZFI 088
    const traceFiErr = await traceAbapLogicFlow(merged.mergedSource, graph, {
      inputs: { S_EBELN: '4500155755', P_BUKRS: 'CN01', P_WERKS: 'A050', P_TEST: '' },
      querySql: demoExec,
      isDemo: true,
    });
    assert.equal(traceFiErr.outcome, 'blocked');
    assert.match(traceFiErr.blockedMessage || '', /ZFI 088/);
    assert.ok(traceFiErr.hitTableNames.includes('LFA1'));

    // 6. Scenario C: Valid PO 4500155753 completes & simulates reaching BAPI_PO_RELEASE without writing DB
    const traceOk = await traceAbapLogicFlow(merged.mergedSource, graph, {
      inputs: { S_EBELN: '4500155753', P_BUKRS: 'CN01', P_WERKS: 'A050', P_TEST: '' },
      querySql: demoExec,
      isDemo: true,
    });
    assert.equal(traceOk.outcome, 'completed');
    assert.ok(traceOk.hitOutputNames.includes('BAPI_PO_RELEASE'));
    assert.ok(traceOk.hitOutputNames.includes('ZMM_RELEASE_LOG'));

    // 7. End-to-end HTTP route POST /dsh-abap-diff/sap/biz/flow-trace
    const { ctx, registeredTools } = createBizHarness();
    registeredTools.set('mcp__abap-adt-cspc__SAP', {
      async execute(args: any) {
        const sql = String(args?.params?.sql_query ?? '');
        const qr = await demoExec(sql, 10);
        return { content: [{ type: 'text', text: JSON.stringify({ Rows: qr.rows }) }] };
      },
    });

    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'abap-ft-'));
    try {
      const git = new ShadowGitRepo(tmpRoot);
      const store = new SessionStore(tmpRoot, git);
      await store.init();
      const handler = createAbapDiffHttpHandler(store, {
        admitRequest: () => undefined,
        traceSapAbapFlow: (q) => traceSapAbapFlow(ctx as any, q),
      });

      const r = makeRes();
      await handler(
        makeReq('POST', '/dsh-abap-diff/sap/biz/flow-trace', {
          serverName: 'abap-adt-cspc',
          objectName: 'ZMMC0019',
          objectType: 'PROG',
          sourceText: merged.mergedSource,
          inputs: { S_EBELN: '4500155754', P_BUKRS: 'CN01', P_WERKS: 'A050', P_TEST: '' },
        }),
        r.res,
      );
      const out = r.read();
      assert.equal(out.status, 200);
      assert.equal(out.json.outcome, 'blocked');
      assert.match(String(out.json.blockedMessage), /ZMM 012/);
      assert.ok(out.json.queriesExecuted >= 2);
    } finally {
      await fs.rm(tmpRoot, { recursive: true, force: true });
    }
  });

  it('B23: supports FOR ALL ENTRIES IN, READ TABLE WITH KEY, SQL caching & multi-row LOOP switching', async () => {
    // 1. FOR ALL ENTRIES IN with empty driver table safely blocks full-table scan
    const emptyFae = compileAbapSelectToOpenSql(
      "SELECT werks, matkl, rel_code FROM zmm_verify_rule INTO TABLE @DATA(lt_rules) FOR ALL ENTRIES IN @lt_po WHERE werks = @lt_po-werks AND matkl = @lt_po-matkl AND active = 'X'",
      { scalars: {}, ranges: {}, tables: { LT_PO: [] }, structs: {}, sySubrc: 0 },
    );
    assert.ok(emptyFae);
    assert.equal(emptyFae!.emptyDriver, true);
    assert.equal(emptyFae!.faeDriver, 'LT_PO');

    // 2. FOR ALL ENTRIES IN with multi-row driver table compiles distinct IN (...) & normalizes classic space-separated SELECT
    const liveFae = compileAbapSelectToOpenSql(
      "SELECT werks matkl rel_code FROM zmm_verify_rule INTO TABLE lt_rules FOR ALL ENTRIES IN lt_po WHERE werks = lt_po-werks AND matkl = lt_po-matkl AND active = 'X'",
      {
        scalars: {},
        ranges: {},
        tables: {
          LT_PO: [
            { WERKS: 'A050', MATKL: 'CH01' },
            { WERKS: 'A050', MATKL: 'CH99' },
            { WERKS: 'A050', MATKL: 'CH02' },
          ],
        },
        structs: {},
        sySubrc: 0,
      },
    );
    assert.ok(liveFae);
    assert.equal(liveFae!.emptyDriver, undefined);
    assert.match(liveFae!.sql, /^SELECT werks, matkl, rel_code FROM zmm_verify_rule WHERE /i);
    assert.match(liveFae!.sql, /werks = 'A050'/);
    assert.match(liveFae!.sql, /matkl IN \( 'CH01', 'CH99', 'CH02' \)/);

    // 3. In-memory READ TABLE WITH KEY + modern table expression with ALPHA leading-zero tolerance
    const memEnv = {
      scalars: {},
      ranges: {},
      tables: {
        LT_LFB1: [{ LIFNR: '0000810082', BUKRS: 'CN01', AKONT: '0022020100' }],
      },
      structs: {
        LS_PO: { LIFNR: '810082', WERKS: 'A050' },
      },
      sySubrc: 4,
    };
    const rtHit = executeAbapReadTable(
      'READ TABLE lt_lfb1 INTO DATA(ls_lfb1) WITH KEY lifnr = ls_po-lifnr BINARY SEARCH',
      memEnv,
    );
    assert.ok(rtHit?.hit);
    assert.equal(memEnv.sySubrc, 0);
    assert.equal((memEnv.structs as any).LS_LFB1?.AKONT, '0022020100');

    const rtMiss = executeAbapReadTable(
      "READ TABLE lt_lfb1 INTO DATA(ls_none) WITH KEY lifnr = '999999'",
      memEnv,
    );
    assert.equal(rtMiss?.hit, false);
    assert.equal(memEnv.sySubrc, 4);

    // 4. End-to-end FAE + READ TABLE + multi-row LOOP scan on ZMM_PO_BATCH_FAE (PO 4500155756 has 3 items)
    const faeSample = ABAP_FLOW_DEMO_SAMPLES.find((s) => s.id === 'zmm-batch-fae')!;
    const graph = analyzeAbapLogicFlow(faeSample.sourceText, { objectName: 'ZMM_PO_BATCH_FAE', objectType: 'PROG' });
    const demoExec = createDemoFlowSqlExecutor();
    let sqlCalls = 0;
    const res = await traceAbapLogicFlow(faeSample.sourceText, graph, {
      inputs: { S_EBELN: '4500155756', P_BUKRS: 'CN01', P_WERKS: 'A050', P_TEST: '' },
      querySql: async (sql, maxRows) => {
        sqlCalls += 1;
        return demoExec(sql, maxRows);
      },
      isDemo: true,
    });

    assert.equal(res.loopTotalRows, 3);
    assert.equal(res.loopIterations?.length, 3);
    // Row 1 (00010 CH01) passes, Row 2 (00020 CH99) blocks on ZMM 012, Row 3 (00030 CH02) passes
    assert.equal(res.loopIterations?.[0].outcome, 'completed');
    assert.equal(res.loopIterations?.[1].outcome, 'blocked');
    assert.match(res.loopIterations?.[1].blockedMessage || '', /ZMM 012/);
    assert.equal(res.loopIterations?.[2].outcome, 'completed');
    // Automatically spotlights the first blocked row (index 1)
    assert.equal(res.activeIterationIndex, 1);
    assert.equal(res.outcome, 'blocked');
    // Shared SQL cache ensures only 3 distinct queries were issued across all 3 loop iterations!
    assert.equal(sqlCalls, 3);
    assert.equal(res.queriesExecuted, 3);
  });

  it('B24: diagnoses missing documents stage-by-stage (base table, INNER JOIN, WHERE predicates, post-SELECT DELETE/rule checks & HTTP route)', async () => {
    const zmmSample = ABAP_FLOW_DEMO_SAMPLES.find((s) => s.id === 'zmmc0019-bundle')!;
    const f01Src = zmmSample.includes!.find((i) => i.name === 'ZMMC0019_F01')!.source;
    const merged = mergeAbapProgramBundle('ZMMC0019', zmmSample.sourceText, [{ name: 'ZMMC0019_F01', source: f01Src }]);
    const demoExec = createDemoFlowSqlExecutor();

    // 1. Auto-detects primary table, key field & suggested fields (never defaults unknown Z* tables to EBELN!)
    const targets = detectMissingDocTargets(merged.mergedSource);
    assert.equal(targets[0]?.baseTable, 'EKKO');
    assert.equal(targets[0]?.keyField, 'EBELN');
    assert.ok(targets[0]?.suggestedFields?.includes('BUKRS'));

    const unknownZTargets = detectMissingDocTargets('SELECT * FROM zcustom_ledger INTO TABLE @DATA(lt_z).');
    assert.equal(unknownZTargets[0]?.baseTable, 'ZCUSTOM_LEDGER');
    assert.equal(unknownZTargets[0]?.keyField, '');

    // Also supports diagnosing by a non-primary field such as LIFNR
    const byVendor = await diagnoseAbapMissingDoc(merged.mergedSource, {
      docValue: '810099',
      inputs: { P_BUKRS: 'CN01', P_WERKS: 'A050' },
      querySql: demoExec,
      baseTable: 'EKKO',
      keyField: 'LIFNR',
      isDemo: true,
    });
    assert.equal(byVendor.keyField, 'LIFNR');
    assert.equal(byVendor.paddedDocValue, '0000810099');
    assert.equal(byVendor.stages[0].status, 'pass');

    const stdInputs = { P_BUKRS: 'CN01', P_WERKS: 'A050' };

    // 2. Stage 1 elimination: document missing from base table EKKO
    const dMissingBase = await diagnoseAbapMissingDoc(merged.mergedSource, {
      docValue: '4500999999',
      inputs: stdInputs,
      querySql: demoExec,
      isDemo: true,
    });
    assert.equal(dMissingBase.verdict, 'eliminated');
    assert.equal(dMissingBase.stages[0].kind, 'base_table');
    assert.equal(dMissingBase.stages[0].status, 'eliminated');

    // 3. Stage 2 elimination: header exists in EKKO, but 0 rows in INNER JOIN EKPO
    const dJoinFail = await diagnoseAbapMissingDoc(merged.mergedSource, {
      docValue: '4500155758',
      inputs: stdInputs,
      querySql: demoExec,
      isDemo: true,
    });
    assert.equal(dJoinFail.verdict, 'eliminated');
    assert.equal(dJoinFail.stages[0].status, 'pass');
    assert.equal(dJoinFail.stages[1].kind, 'join_table');
    assert.equal(dJoinFail.stages[1].status, 'eliminated');

    // 4. Stage 3 elimination: WHERE predicate mismatch (EKPO-WERKS = 'B020' vs P_WERKS = 'A050') + lookahead post_warning!
    const dWhereFail = await diagnoseAbapMissingDoc(merged.mergedSource, {
      docValue: '4500155757',
      inputs: stdInputs,
      querySql: demoExec,
      isDemo: true,
    });
    assert.equal(dWhereFail.verdict, 'eliminated');
    const whereStage = dWhereFail.stages.find((s) => s.kind === 'where_audit')!;
    assert.equal(whereStage.status, 'eliminated');
    const werksPred = whereStage.predicates!.find((p) => p.columnExpr.toLowerCase().includes('werks'))!;
    assert.equal(werksPred.matched, false);
    assert.match(werksPred.actualDisplay, /B020/);
    // Penetrating lookahead also warns that ZMM_VERIFY_RULE (MATKL=CH99) would reject downstream
    assert.ok(dWhereFail.stages.some((s) => s.kind === 'post_filter' && s.status === 'post_warning'));

    // 5. Stage 4 elimination: passes main SELECT & WHERE, eliminated in post-SELECT ZMM_VERIFY_RULE check
    const dPostFail = await diagnoseAbapMissingDoc(merged.mergedSource, {
      docValue: '4500155754',
      inputs: stdInputs,
      querySql: demoExec,
      isDemo: true,
    });
    assert.equal(dPostFail.verdict, 'eliminated');
    assert.equal(dPostFail.stages.find((s) => s.kind === 'where_audit')?.status, 'pass');
    assert.ok(dPostFail.stages.some((s) => s.kind === 'post_filter' && s.status === 'eliminated'));

    // 6. Passes all stages cleanly + DELETE WHERE / AUTHORITY-CHECK support + HTTP route
    const dPass = await diagnoseAbapMissingDoc(merged.mergedSource, {
      docValue: '4500155753',
      inputs: stdInputs,
      querySql: demoExec,
      isDemo: true,
    });
    assert.equal(dPass.verdict, 'passed_all');

    const delProg = [
      'REPORT ztest_del.',
      'SELECT * FROM zmm_ord INTO TABLE @DATA(lt_ord) WHERE bukrs = @p_bukrs.',
      "DELETE lt_ord WHERE del_flag = 'X'.",
      "AUTHORITY-CHECK OBJECT 'M_BEST_WRK' ID 'WERKS' FIELD p_werks.",
    ].join('\n');

    const { ctx, registeredTools } = createBizHarness();
    registeredTools.set('mcp__abap-adt-cspc__SAP', {
      async execute(args: any) {
        const sql = String(args?.params?.sql_query ?? '').toUpperCase();
        if (sql.includes('FROM DD03L') && sql.includes('ZMM_ORD')) {
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  Rows: [
                    { FIELDNAME: 'ORDER_NO', KEYFLAG: 'X', DATATYPE: 'CHAR', LENG: 10, POSITION: 2 },
                    { FIELDNAME: 'BUKRS', KEYFLAG: '', DATATYPE: 'CHAR', LENG: 4, POSITION: 3 },
                  ],
                }),
              },
            ],
          };
        }
        if (sql.includes('FROM ZMM_ORD')) {
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  Rows: [{ ORDER_NO: 'ORD001', BUKRS: 'CN01', DEL_FLAG: 'X' }],
                }),
              },
            ],
          };
        }
        return { content: [{ type: 'text', text: JSON.stringify({ Rows: [] }) }] };
      },
    });

    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'abap-md-'));
    try {
      const git = new ShadowGitRepo(tmpRoot);
      const store = new SessionStore(tmpRoot, git);
      await store.init();
      const handler = createAbapDiffHttpHandler(store, {
        admitRequest: () => undefined,
        diagnoseSapMissingDoc: (q) => diagnoseSapMissingDoc(ctx as any, q),
      });

      const r = makeRes();
      await handler(
        makeReq('POST', '/dsh-abap-diff/sap/biz/missing-doc', {
          serverName: 'abap-adt-cspc',
          objectName: 'ZTEST_DEL',
          sourceText: delProg,
          docValue: 'ORD001',
          inputs: { P_BUKRS: 'CN01', P_WERKS: 'A050' },
        }),
        r.res,
      );
      const out = r.read();
      assert.equal(out.status, 200);
      assert.equal(out.json.keyField, 'ORDER_NO'); // Auto-resolved from DD03L for custom Z* table!
      assert.equal(out.json.verdict, 'eliminated');
      assert.match(String(out.json.headline), /DELETE WHERE/);
      assert.ok(out.json.stages.some((s: any) => s.kind === 'auth_hint'));
    } finally {
      await fs.rm(tmpRoot, { recursive: true, force: true });
    }
  });

  it('B25: extracts per-table SELECT fields, WHERE clauses, business purpose, and downstream usages for in-place canvas cards', () => {
    const bpMaintainCode = [
      'FUNCTION zfn_bp_maintain.',
      '  " 查到则修改，否则新增',
      '  SELECT SINGLE partner FROM but0id',
      '    WHERE type = @cns_zid001 AND idnumber = @ls_partner-idnumber',
      '    INTO @DATA(lv_partner).',
      '  IF sy-subrc = 0.',
      '    gv_command = cns_m.',
      '    PERFORM frm_get_base_data.',
      '  ELSE.',
      '    gv_command = cns_i.',
      '  ENDIF.',
      '',
      '* 校验客户编码是否存在',
      '  SELECT SINGLE kunnr, name1 FROM kna1',
      '    WHERE kunnr = @ls_partner-kunnr',
      '    INTO @DATA(ls_kna1).',
      '  IF sy-subrc <> 0.',
      '    ev_type = \'E\'.',
      '    RETURN.',
      '  ENDIF.',
      '',
      '  " 拉取业务伙伴通用数据供下发接口',
      '  SELECT partner, bu_group FROM but000',
      '    INTO TABLE @DATA(lt_bp)',
      '    WHERE partner = @lv_partner.',
      '  CALL FUNCTION \'ZFN_PARTNER_SEND\'',
      '    TABLES',
      '      et_bp = lt_bp.',
      'ENDFUNCTION.',
    ].join('\n');

    const g = analyzeAbapLogicFlow(bpMaintainCode, {
      objectName: 'ZFN_BP_MAINTAIN',
      objectType: 'FUNC',
    });

    assert.equal(g.queries.length, 3);

    const qBut0id = g.queries.find((q) => q.table === 'BUT0ID')!;
    assert.ok(qBut0id);
    assert.equal(qBut0id.tableLabel, '业务伙伴标识号');
    assert.deepEqual(qBut0id.fields, ['PARTNER']);
    assert.equal(qBut0id.intoTarget, 'LV_PARTNER');
    assert.match(qBut0id.whereClause || '', /type = @cns_zid001/i);
    assert.equal(qBut0id.purposeKind, 'existence_mode');
    assert.equal(qBut0id.purposeLabel, '判重/定增改');
    assert.ok(qBut0id.usages.some((u) => u.summary.includes('gv_command')));
    assert.ok(qBut0id.usages.some((u) => u.summary.includes('frm_get_base_data')));

    const qKna1 = g.queries.find((q) => q.table === 'KNA1')!;
    assert.ok(qKna1);
    assert.deepEqual(qKna1.fields, ['KUNNR', 'NAME1']);
    assert.equal(qKna1.purposeKind, 'validation');
    assert.equal(qKna1.purposeLabel, '校验拦截');

    const qBut000 = g.queries.find((q) => q.table === 'BUT000')!;
    assert.ok(qBut000);
    assert.equal(qBut000.tableLabel, '业务伙伴通用数据');
    assert.equal(qBut000.purposeKind, 'interface_payload');
    assert.equal(qBut000.purposeLabel, '接口入参');

    // Left-lane table_read card directly embeds purpose badge + fields subtitle + queryDetails
    const macro = computeAbapMacroLayout(g);
    const but0idCard = macro.nodes.find((n) => n.kind === 'table_read' && n.title === 'BUT0ID')!;
    assert.ok(but0idCard);
    assert.equal(but0idCard.badge, '判重/定增改');
    assert.match(but0idCard.subtitle || '', /业务伙伴标识号.*PARTNER.*LV_PARTNER/);
    assert.equal(but0idCard.queryDetails?.length, 1);

    // Center unit_card aggregates all queries of ZFN_BP_MAINTAIN for inspector display
    const unitCard = macro.nodes.find((n) => n.kind === 'unit_card' && n.title === 'ZFN_BP_MAINTAIN')!;
    assert.ok(unitCard);
    assert.equal(unitCard.queryDetails?.length, 3);

    const md = formatQueriesAsMarkdownTable('ZFN_BP_MAINTAIN', g.queries);
    assert.match(md, /BUT0ID/);
    assert.match(md, /判重\/定增改/);
    assert.match(md, /校验拦截/);
  });

  it('B26: detects soft interface errors, outbound FM params, constants/hardcodes, deep risks, external PERFORMs, implicit read FMs, and field lineage', () => {
    const complexFm = [
      'FUNCTION zfn_bp_maintain.',
      '*"----------------------------------------------------------------------',
      '*"  IMPORTING',
      '*"     VALUE(IS_PARTNER) TYPE  ZSTR_BP_IN',
      '*"  EXPORTING',
      '*"     VALUE(EV_TYPE) TYPE  BAPI_MTYPE',
      '*"     VALUE(EV_MSG) TYPE  BAPI_MSG',
      '*"----------------------------------------------------------------------',
      '  CONSTANTS: cns_zid001 TYPE bu_id_type VALUE \'ZID001\',',
      '             cns_m      TYPE char1      VALUE \'M\'.',
      '  " 查到则修改，否则新增',
      '  SELECT SINGLE partner FROM but0id',
      '    WHERE type = @cns_zid001 AND idnumber = @is_partner-idnumber',
      '    INTO @DATA(lv_partner).',
      '  IF sy-subrc = 0.',
      '    gv_command = cns_m.',
      '    PERFORM frm_get_base_data.',
      '  ENDIF.',
      '',
      '  " 未排序直接二分查找（高危隐患）',
      '  READ TABLE gt_idnumber WITH KEY partner = lv_partner BINARY SEARCH INTO DATA(ls_idnumber).',
      '  IF sy-subrc = 0 AND ls_idnumber-idnumber <> is_partner-idnumber.',
      '    ev_msg = TEXT-m02.',
      '    ev_type = \'E\'.',
      '    RETURN.',
      '  ENDIF.',
      '',
      '  " 未判空 FAE + 大表 SELECT * + 硬编码公司代码',
      '  SELECT * FROM ekpo INTO TABLE @DATA(lt_ekpo)',
      '    FOR ALL ENTRIES IN @gt_po',
      '    WHERE ebeln = @gt_po-ebeln AND bukrs = \'CN01\'.',
      '',
      '  " 封装长文本读取',
      '  CALL FUNCTION \'READ_TEXT\'',
      '    EXPORTING',
      '      id = \'LTXT\'',
      '      name = lv_partner',
      '    TABLES',
      '      lines = lt_lines.',
      '',
      '  " 跨系统 RFC 下发 OA',
      '  CALL FUNCTION \'ZFN_COMM_SEND_OA\' DESTINATION \'RFC_OA\'',
      '    EXPORTING',
      '      iv_partner = lv_partner',
      '    IMPORTING',
      '      ev_type = ev_type',
      '      ev_msg  = ev_msg',
      '    TABLES',
      '      it_ekpo = lt_ekpo.',
      '  IF ev_type = \'E\'.',
      '    CALL FUNCTION \'BAPI_TRANSACTION_ROLLBACK\'.',
      '  ENDIF.',
      '',
      '  CALL FUNCTION \'BAPI_PO_CHANGE\'',
      '    EXPORTING',
      '      purchaseorder = lv_ebeln.',
      '  CALL FUNCTION \'BAPI_TRANSACTION_COMMIT\'.',
      'ENDFUNCTION.',
    ].join('\n');

    const g = analyzeAbapLogicFlow(complexFm, {
      objectName: 'ZFN_BP_MAINTAIN',
      objectType: 'FUNC',
    });

    // 1. Interface signature extracted & surfaced on left lane
    assert.ok(g.interfaceSignature.some((p) => p.name === 'IS_PARTNER' && p.direction === 'IMPORTING'));
    assert.ok(g.interfaceSignature.some((p) => p.name === 'EV_TYPE' && p.direction === 'EXPORTING'));
    assert.ok(g.nodes.some((n) => n.lane === 'left' && n.kind === 'input' && n.badge === '接口契约'));

    // 2. Constants inline-annotated in WHERE + hardcodes extracted
    assert.equal(g.constants.CNS_ZID001?.value, 'ZID001');
    const qBut0id = g.queries.find((q) => q.table === 'BUT0ID')!;
    assert.match(qBut0id.whereClause || '', /'ZID001'/);
    assert.ok(g.hardcodes.some((h) => h.field === 'BUKRS' && h.literal === '\'CN01\'' && h.isOrgCritical));

    // 3. Soft error exit (ev_type = 'E' + TEXT-m02 + RETURN) detected!
    assert.ok(g.stats.throws >= 1);
    const softErr = g.errors.find((e) => e.kind === 'SOFT_RETURN')!;
    assert.ok(softErr);
    assert.equal(softErr.textSymbolId, 'M02');
    assert.equal(softErr.exitsImmediately, true);
    assert.match(softErr.triggerCondition || '', /ls_idnumber-idnumber/i);
    assert.ok(g.textSymbols.includes('M02'));

    // 4. Outbound RFC call parsed with destination, exporting/importing/tables & error check
    const oaCall = g.calls.find((c) => c.targetName === 'ZFN_COMM_SEND_OA')!;
    assert.ok(oaCall);
    assert.equal(oaCall.execMode, 'RFC_DEST');
    assert.equal(oaCall.destination, 'RFC_OA');
    assert.ok(oaCall.exporting.some((b) => b.param === 'IV_PARTNER' && /lv_partner/i.test(b.value)));
    assert.ok(oaCall.importing.some((b) => b.param === 'EV_TYPE'));
    assert.ok(oaCall.tables.some((b) => b.param === 'IT_EKPO'));
    assert.equal(oaCall.hasErrorCheck, true);

    // 5. Implicit read FM READ_TEXT surfaces STXH on left lane
    assert.ok(g.nodes.some((n) => n.kind === 'table_read' && n.title === 'STXH'));

    // 6. External unexpanded PERFORM detected
    assert.ok(g.externalPerforms.some((ep) => ep.formName === 'FRM_GET_BASE_DATA'));

    // 7. Deep production risks detected (BINARY SEARCH, FAE, SELECT * large table, BAPI no check, hardcoded org)
    assert.ok(g.risks.some((r) => r.title.includes('BINARY SEARCH')));
    assert.ok(g.risks.some((r) => r.title.includes('FOR ALL ENTRIES 未判空')));
    assert.ok(g.risks.some((r) => r.title.includes('大表全字段查询')));
    assert.ok(g.risks.some((r) => r.title.includes('BAPI 未检返回')));
    assert.ok(g.risks.some((r) => r.title.includes('硬编码组织')));

    // 8. Single-field lineage traces LV_PARTNER from BUT0ID -> READ TABLE -> ZFN_COMM_SEND_OA
    const lineage = traceAbapFieldLineage(complexFm, g, 'LV_PARTNER');
    assert.ok(lineage.steps.some((s) => s.stage === 'source' && s.table === 'BUT0ID'));
    assert.ok(lineage.steps.some((s) => s.stage === 'output' && s.callTarget === 'ZFN_COMM_SEND_OA'));
    assert.ok(lineage.matchedNodeIds.length >= 2);
  });

  it('B27: enriches live DD02T Chinese table labels and SAPL<FUGR> TEXT-* symbols via /sap/biz/flow-enrich', async () => {
    const { ctx, registeredTools } = createBizHarness();
    registeredTools.set('mcp__abap-adt-ds4-110__SAP', {
      async execute(args: any) {
        const action = String(args?.action || '');
        const params = (args?.params || {}) as Record<string, unknown>;
        const sql = String(params.sql_query || '').toUpperCase();
        if (action === 'query' && sql.includes('FROM DD02T')) {
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  Rows: [
                    { TABNAME: 'ZMM_VERIFY_RULE', DDLANGUAGE: 'E', DDTEXT: 'Verify Rule EN' },
                    { TABNAME: 'ZMM_VERIFY_RULE', DDLANGUAGE: '1', DDTEXT: '采购核销规则配置表' },
                    { TABNAME: 'ZCUSTOM_BP', DDLANGUAGE: 'E', DDTEXT: 'Custom BP Extension' },
                  ],
                }),
              },
            ],
          };
        }
        if (action === 'i18n' && params.op === 'texts_get' && params.program_name === 'SAPLZFG_MDI004') {
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  language: 'ZH',
                  entries: [{ id: 'I', key: 'M02', text: '同一业务伙伴标识号不允许重复维护' }],
                }),
              },
            ],
          };
        }
        return { content: [{ type: 'text', text: '{}' }] };
      },
    });

    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'abap-enrich-'));
    try {
      const git = new ShadowGitRepo(tmpRoot);
      const store = new SessionStore(tmpRoot, git);
      await store.init();
      const handler = createAbapDiffHttpHandler(store, {
        admitRequest: () => undefined,
        enrichSapAbapFlowMetadata: (q) => enrichSapAbapFlowMetadata(ctx as any, q),
      });

      const r = makeRes();
      await handler(
        makeReq('POST', '/dsh-abap-diff/sap/biz/flow-enrich', {
          serverName: 'abap-adt-ds4-110',
          tables: ['ZMM_VERIFY_RULE', 'ZCUSTOM_BP'],
          functionGroup: 'ZFG_MDI004',
          textSymbols: ['M02'],
        }),
        r.res,
      );
      const out = r.read();
      assert.equal(out.status, 200);
      assert.equal(out.json.tableLabels.ZMM_VERIFY_RULE, '采购核销规则配置表'); // Prefers Chinese over English
      assert.equal(out.json.tableLabels.ZCUSTOM_BP, 'Custom BP Extension'); // Falls back to English cleanly
      assert.equal(out.json.textSymbols.M02, '同一业务伙伴标识号不允许重复维护');
    } finally {
      await fs.rm(tmpRoot, { recursive: true, force: true });
    }
  });

  it('B28: resolves local struct/var fieldRefs, DD03T built-in Z-field texts, and DD04T rollname fallbacks', async () => {
    const topSrc = [
      'DATA: gs_log TYPE zsdti005_log,',
      '      gv_vbeln TYPE vbak-vbeln.',
    ].join('\n');
    const selSrc = [
      'SELECT-OPTIONS: s_zbtype FOR gs_log-zbtype,',
      '                s_vbeln  FOR gv_vbeln,',
      '                s_werks  FOR werks_d.',
    ].join('\n');

    const specs = extractFlowTraceParams(selSrc, [topSrc]);
    const mapByName = new Map(specs.map((s) => [s.name, s]));
    assert.equal(mapByName.get('S_ZBTYPE')?.fieldRef, 'ZSDTI005_LOG-ZBTYPE');
    assert.equal(mapByName.get('S_VBELN')?.fieldRef, 'VBAK-VBELN');
    assert.equal(mapByName.get('S_WERKS')?.fieldRef, 'WERKS_D');

    const { ctx, registeredTools } = createBizHarness();
    registeredTools.set('mcp__abap-adt-ds4-110__SAP', {
      async execute(args: any) {
        const action = String(args?.action || '');
        const params = (args?.params || {}) as Record<string, unknown>;
        const sql = String(params.sql_query || '').toUpperCase();
        if (action === 'i18n' && params.op === 'texts_get') {
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  language: 'ZH',
                  entries: [
                    { id: 'S', key: 'S_ZBTYPE', text: 'D       .' },
                    { id: 'S', key: 'S_VBELN', text: '        销售凭证' },
                  ],
                }),
              },
            ],
          };
        }
        if (action === 'query' && sql.includes('FROM DD02T')) {
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  Rows: [
                    { DDLANGUAGE: 'E', DDTEXT: 'SD Interface Log' },
                    { DDLANGUAGE: '1', DDTEXT: 'SD接口日志表' },
                  ],
                }),
              },
            ],
          };
        }
        if (action === 'query' && sql.includes('FROM DD03L AS A LEFT JOIN DD04T')) {
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  Rows: [
                    { FIELDNAME: 'ZBTYPE', KEYFLAG: 'X', ROLLNAME: '', DATATYPE: 'CHAR', LENG: 10, POSITION: 2, DDLANGUAGE: '', DDTEXT: '' },
                    { FIELDNAME: 'VBELN', KEYFLAG: 'X', ROLLNAME: 'VBELN_VA', DATATYPE: 'CHAR', LENG: 10, POSITION: 3, DDLANGUAGE: 'E', DDTEXT: 'Sales Document' },
                    { FIELDNAME: 'VBELN', KEYFLAG: 'X', ROLLNAME: 'VBELN_VA', DATATYPE: 'CHAR', LENG: 10, POSITION: 3, DDLANGUAGE: '1', DDTEXT: '销售凭证' },
                  ],
                }),
              },
            ],
          };
        }
        if (action === 'query' && sql.includes('FROM DD03T')) {
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  Rows: [{ FIELDNAME: 'ZBTYPE', DDLANGUAGE: '1', DDTEXT: '业务类型' }],
                }),
              },
            ],
          };
        }
        if (action === 'query' && sql.includes('FROM DD04T')) {
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  Rows: [
                    { ROLLNAME: 'WERKS_D', DDLANGUAGE: 'E', SCRTEXT_M: 'Plant', DDTEXT: 'Plant' },
                    { ROLLNAME: 'WERKS_D', DDLANGUAGE: '1', SCRTEXT_M: '工厂', DDTEXT: '工厂' },
                  ],
                }),
              },
            ],
          };
        }
        return { content: [{ type: 'text', text: JSON.stringify({ Rows: [] }) }] };
      },
    });

    const pool = await getSapProgramTexts(ctx as any, {
      serverName: 'abap-adt-ds4-110',
      programName: 'ZSDI005',
      fieldRefs: ['ZSDTI005_LOG-ZBTYPE', 'WERKS_D'],
    });
    assert.equal(pool.selections.S_VBELN, '销售凭证');
    assert.equal(pool.selections.S_ZBTYPE, undefined); // Dictionary ref marker filtered out
    assert.equal(pool.ddicLabels?.['ZSDTI005_LOG-ZBTYPE'], '业务类型'); // Resolved from DD03T built-in text!
    assert.equal(pool.ddicLabels?.WERKS_D, '工厂'); // Resolved from standalone DD04T rollname (Chinese-first)!

    const schema = await getSapTableSchema(ctx as any, {
      serverName: 'abap-adt-ds4-110',
      tableName: 'ZSDTI005_LOG',
    });
    assert.equal(schema.description, 'SD接口日志表');
    const zbtypeMeta = schema.fields.find((f) => f.fieldName === 'ZBTYPE');
    const vbelnMeta = schema.fields.find((f) => f.fieldName === 'VBELN');
    assert.equal(zbtypeMeta?.description, '业务类型');
    assert.equal(vbelnMeta?.description, '销售凭证');
  });

  it('B29: replays live single-field values (EKBE aggregation, IF override, CLEAR, operand drill, and /sap/biz/field-value-trace)', async () => {
    const calcSample = ABAP_FLOW_DEMO_SAMPLES.find((s) => s.id === 'zmm-open-po-calc')!;
    assert.ok(calcSample, 'ZMM_OPEN_PO_CALC demo sample should exist');
    const demoSql = createDemoFlowSqlExecutor();

    // 1. Auto-detect traceable fields with inline Chinese comments
    const cands = detectTraceableValueFields(calcSample.sourceText);
    const openQtyCand = cands.find((c) => c.field === 'OPEN_QTY');
    const openAmtCand = cands.find((c) => c.field === 'OPEN_AMT');
    assert.ok(openQtyCand?.hasArithmetic);
    assert.equal(openQtyCand?.label, '未清数量');
    assert.ok(openAmtCand?.hasClear);
    assert.equal(openAmtCand?.label, '未清金额');

    // 2. PO 4500155753 item 00010/00020 -> OPEN_QTY calculated via EKBE LOOP sum
    const rQty = await traceAbapFieldValue(calcSample.sourceText, {
      docValue: '4500155753',
      targetField: 'OPEN_QTY',
      querySql: demoSql,
      objectName: 'ZMM_OPEN_PO_CALC',
      isDemo: true,
    });
    assert.equal(rQty.verdict, 'calculated');
    assert.ok(rQty.events.some((e) => e.kind === 'compute' && e.formulaDisplay?.includes('100') && e.formulaDisplay?.includes('60') && e.afterValue === '40'));
    assert.ok(rQty.relatedOperands.some((o) => o.fieldKey === 'LV_GR_QTY'));

    // 2b. Recursive upstream drill-down into LV_GR_QTY shows 0 -> 35 -> 60 additions!
    const rGr = await traceAbapFieldValue(calcSample.sourceText, {
      docValue: '4500155753',
      targetField: 'LV_GR_QTY',
      querySql: demoSql,
      objectName: 'ZMM_OPEN_PO_CALC',
      isDemo: true,
    });
    assert.ok(rGr.events.some((e) => e.kind === 'compute' && e.afterValue === '35'));
    assert.ok(rGr.events.some((e) => e.kind === 'compute' && e.afterValue === '60'));

    // 3. PO 4500155754 -> ELIKZ = 'X' triggers conditional override OPEN_AMT = 0
    const rAmtZero = await traceAbapFieldValue(calcSample.sourceText, {
      docValue: '4500155754',
      targetField: 'OPEN_AMT',
      querySql: demoSql,
      objectName: 'ZMM_OPEN_PO_CALC',
      isDemo: true,
    });
    assert.equal(rAmtZero.verdict, 'mutated');
    assert.equal(rAmtZero.finalValue, '0');
    assert.ok(rAmtZero.events.some((e) => e.kind === 'compute' && e.afterValue === '900.00'));
    assert.ok(rAmtZero.events.some((e) => e.kind === 'assign' && e.afterValue === '0' && (e.conditionTrail?.join(' ') || '').includes('ELIKZ')));

    // 4. PO 4500155755 -> vendor missing AKONT triggers CLEAR OPEN_AMT & STATUS = 'E'
    const rCleared = await traceAbapFieldValue(calcSample.sourceText, {
      docValue: '4500155755',
      targetField: 'OPEN_AMT',
      querySql: demoSql,
      objectName: 'ZMM_OPEN_PO_CALC',
      isDemo: true,
    });
    assert.equal(rCleared.verdict, 'cleared');
    assert.equal(rCleared.finalValue, '');
    assert.ok(rCleared.events.some((e) => e.kind === 'clear'));

    const rStatus = await traceAbapFieldValue(calcSample.sourceText, {
      docValue: '4500155755',
      targetField: 'STATUS',
      querySql: demoSql,
      objectName: 'ZMM_OPEN_PO_CALC',
      isDemo: true,
    });
    assert.equal(rStatus.verdict, 'mutated');
    assert.equal(rStatus.finalValue, 'E');

    // 5. HTTP endpoint /sap/biz/field-value-trace with custom Z* primary key auto-detection
    const zProg = [
      'SELECT * FROM zsdti005_log INTO TABLE @DATA(lt_log) WHERE vbeln = @p_vbeln.',
      'LOOP AT lt_log ASSIGNING FIELD-SYMBOL(<fs_log>).',
      "  IF <fs_log>-ztype = 'E'.",
      "    <fs_log>-zstatus = 'FAILED'.",
      '  ENDIF.',
      'ENDLOOP.',
    ].join('\n');

    const { ctx, registeredTools } = createBizHarness();
    registeredTools.set('mcp__abap-adt-ds4-110__SAP', {
      async execute(args: any) {
        const sql = String(args?.params?.sql_query || '').toUpperCase();
        if (sql.includes('FROM DD03L') && sql.includes('ZSDTI005_LOG')) {
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  Rows: [
                    { FIELDNAME: 'MANDT', KEYFLAG: 'X', POSITION: 1 },
                    { FIELDNAME: 'VBELN', KEYFLAG: 'X', POSITION: 2, DDTEXT: '销售凭证' },
                  ],
                }),
              },
            ],
          };
        }
        if (sql.includes('FROM ZSDTI005_LOG')) {
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  Rows: [{ VBELN: '0000100025', ZTYPE: 'E', ZSTATUS: 'INIT' }],
                }),
              },
            ],
          };
        }
        return { content: [{ type: 'text', text: JSON.stringify({ Rows: [] }) }] };
      },
    });

    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'abap-fvt-'));
    try {
      const git = new ShadowGitRepo(tmpRoot);
      const store = new SessionStore(tmpRoot, git);
      await store.init();
      const handler = createAbapDiffHttpHandler(store, {
        admitRequest: () => undefined,
        traceSapFieldValue: (q) => traceSapFieldValue(ctx as any, q),
      });

      const r = makeRes();
      await handler(
        makeReq('POST', '/dsh-abap-diff/sap/biz/field-value-trace', {
          serverName: 'abap-adt-ds4-110',
          objectName: 'ZSDI005',
          sourceText: zProg,
          docValue: '100025',
          targetField: 'ZSTATUS',
        }),
        r.res,
      );
      const out = r.read();
      assert.equal(out.status, 200);
      assert.equal(out.json.keyField, 'VBELN');
      assert.equal(out.json.verdict, 'mutated');
      assert.equal(out.json.initialValue, 'INIT');
      assert.equal(out.json.finalValue, 'FAILED');
    } finally {
      await fs.rm(tmpRoot, { recursive: true, force: true });
    }
  });

  it('B30: enriches Layer-1 SAP metadata (TRDIRT, TSTC/TSTCT, TFTIT, T100, DD02T) and Layer-2 behavior summaries', async () => {
    const { ctx, registeredTools } = createBizHarness();
    registeredTools.set('mcp__abap-adt-ds4-110__SAP', {
      async execute(args: any) {
        const sql = String(args?.params?.sql_query || '').toUpperCase();
        if (sql.includes('FROM DD02T')) {
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  Rows: [{ TABNAME: 'ZSDTI005_LOG', DDLANGUAGE: '1', DDTEXT: 'MES发货过账日志表' }],
                }),
              },
            ],
          };
        }
        if (sql.includes('FROM TFTIT')) {
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  Rows: [
                    { FUNCNAME: 'ZFN_SD_SEND_MES', SPRAS: 'E', STEXT: 'Send MES EN' },
                    { FUNCNAME: 'ZFN_SD_SEND_MES', SPRAS: '1', STEXT: '推送MES发货过账接口' },
                  ],
                }),
              },
            ],
          };
        }
        if (sql.includes('FROM T100')) {
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  Rows: [{ ARBGB: 'ZSD', MSGNR: '012', SPRSL: '1', TEXT: '交货单 &1 尚未过账，禁止推送' }],
                }),
              },
            ],
          };
        }
        if (sql.includes('FROM TRDIRT')) {
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  Rows: [{ NAME: 'ZSDI005', SPRSL: '1', TEXT: 'MES发货过账监控平台' }],
                }),
              },
            ],
          };
        }
        if (sql.includes('FROM TSTC')) {
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  Rows: [{ TCODE: 'ZSD05', SPRSL: '1', TTEXT: 'MES发货过账监控' }],
                }),
              },
            ],
          };
        }
        return { content: [{ type: 'text', text: JSON.stringify({ Rows: [] }) }] };
      },
    });

    const enriched = await enrichSapAbapFlowMetadata(ctx as any, {
      serverName: 'abap-adt-ds4-110',
      programName: 'ZSDI005',
      tables: ['ZSDTI005_LOG'],
      functions: ['ZFN_SD_SEND_MES'],
      messages: [{ msgClass: 'ZSD', msgNo: '012' }],
    });
    assert.equal(enriched.programTitle, 'MES发货过账监控平台');
    assert.equal(enriched.tcodes?.[0]?.tcode, 'ZSD05');
    assert.equal(enriched.tableLabels.ZSDTI005_LOG, 'MES发货过账日志表');
    assert.equal(enriched.fmLabels?.ZFN_SD_SEND_MES, '推送MES发货过账接口');
    assert.equal(enriched.messageTexts?.['ZSD:012'], '交货单 &1 尚未过账，禁止推送');

    // Layer 2: uncommented FORM gets crisp Chinese behavior summary using live DD02T + TFTIT
    const bareCode = [
      'REPORT zsdi005.',
      'START-OF-SELECTION.',
      '  PERFORM frm_001.',
      'FORM frm_001.',
      '  SELECT * FROM zsdti005_log INTO TABLE @DATA(lt_log).',
      "  CALL FUNCTION 'ZFN_SD_SEND_MES' TABLES it_log = lt_log.",
      '  IF sy-subrc <> 0.',
      '    MESSAGE e012(zsd) WITH lv_vbeln.',
      '  ENDIF.',
      'ENDFORM.',
    ].join('\n');
    const g = analyzeAbapLogicFlow(bareCode, { objectName: 'ZSDI005', objectType: 'PROG' });
    const formUnit = g.units.find((u) => u.name === 'FRM_001')!;
    assert.ok(formUnit);
    const autoSub = synthesizeUnitBehaviorSummary(formUnit, g, enriched);
    assert.ok(autoSub?.includes('MES发货过账日志表'));
    assert.ok(autoSub?.includes('推送MES发货过账接口'));

    // Token-saving minifier collapses ALV fieldcat boilerplate & banners
    const bloated = [
      '*&---------------------------------------------------------------------*',
      '*& Author: TEST',
      'gs_fcat-fieldname = \'VBELN\'.',
      'APPEND gs_fcat TO gt_fcat.',
      'gs_fcat-fieldname = \'MATNR\'.',
      'APPEND gs_fcat TO gt_fcat.',
      'SELECT * FROM zsdti005_log INTO TABLE @gt_log.',
    ].join('\n');
    const minified = minifyAbapForLlm(bloated, 2000);
    assert.ok(!minified.includes('*&---'));
    assert.ok(minified.includes('省略 ALV 字段目录'));
    assert.ok(minified.includes('SELECT * FROM zsdti005_log'));

    const skel = buildCompactProgramSkeleton(g, enriched);
    assert.ok(skel.includes('MES发货过账监控平台'));
    assert.ok(skel.includes('推送MES发货过账接口'));
  });

  it('B31: discovers DSH ctx.llm models (fast-first) and runs low-token /sap/biz/ai-explain', async () => {
    let capturedCall: Record<string, unknown> | null = null;
    const mockCtx = {
      get(key: string) {
        if (key !== 'llm') return undefined;
        return {
          async listProviders() {
            return ['deepseek-official'];
          },
          async listModels(provider: string) {
            if (provider === 'deepseek-official') {
              return [
                { id: 'deepseek-reasoner', displayName: 'DeepSeek R1' },
                { id: 'deepseek-v4-flash', displayName: 'DeepSeek Flash' },
              ];
            }
            return [];
          },
          async *stream(opts: Record<string, unknown>) {
            capturedCall = opts;
            yield { type: 'reasoning-delta', delta: 'internal thinking should be ignored' };
            yield {
              type: 'text-delta',
              delta: '```json\n{"purpose":"拉取MES过账日志并推送外部MES接口","steps":["查ZSDTI005_LOG","调ZFN_SD_SEND_MES"],"notes":{"L5":"读取待推送日志"},"gotcha":"需检查返回状态"}\n```',
            };
            yield { type: 'usage', inputTokens: 210, outputTokens: 86, totalTokens: 296 };
            yield { type: 'finish' };
          },
        };
      },
    };

    const catalog = await listDshLlmModels(mockCtx);
    assert.equal(catalog.available, true);
    assert.equal(catalog.models.length, 2);
    // Recommends cheapest/fastest flash model ahead of reasoner!
    assert.equal(catalog.recommended?.model, 'deepseek-v4-flash');
    assert.equal(catalog.models[0].isFast, true);

    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'abap-ai-'));
    try {
      const git = new ShadowGitRepo(tmpRoot);
      const store = new SessionStore(tmpRoot, git);
      await store.init();
      const handler = createAbapDiffHttpHandler(store, {
        admitRequest: () => undefined,
        listDshLlmModels: () => listDshLlmModels(mockCtx),
        runDshAbapAiExplain: (req) => runDshAbapAiExplain(mockCtx, req),
      });

      const rMod = makeRes();
      await handler(makeReq('GET', '/dsh-abap-diff/sap/biz/llm-models'), rMod.res);
      assert.equal(rMod.read().status, 200);
      assert.equal(rMod.read().json.recommended.model, 'deepseek-v4-flash');

      const rExp = makeRes();
      await handler(
        makeReq('POST', '/dsh-abap-diff/sap/biz/ai-explain', {
          scope: 'unit',
          objectName: 'ZSDI005',
          targetName: 'FRM_001',
          codeSlice: "FORM frm_001.\nSELECT * FROM zsdti005_log INTO TABLE @gt_log.\nCALL FUNCTION 'ZFN_SD_SEND_MES'.\nENDFORM.",
          glossary: { tables: { ZSDTI005_LOG: 'MES发货过账日志表' } },
        }),
        rExp.res,
      );
      const out = rExp.read();
      assert.equal(out.status, 200);
      assert.equal(out.json.model, 'deepseek-v4-flash');
      assert.equal(out.json.purpose, '拉取MES过账日志并推送外部MES接口');
      assert.equal(out.json.steps.length, 2);
      assert.equal(out.json.notes.L5, '读取待推送日志');
      assert.equal(out.json.usage.totalTokens, 296);
      assert.ok((capturedCall as any)?.maxTokens <= 520);

      // Graceful degradation when ctx.llm is unavailable
      const emptyCat = await listDshLlmModels({});
      assert.equal(emptyCat.available, false);
      const plainFallback = parseCompactAiExplainJson('1. 校验采购订单\n2. 写入审批日志');
      assert.equal(plainFallback.purpose, '校验采购订单');
      assert.equal(plainFallback.steps[0], '写入审批日志');

      // Fallback model discovery from documented DSH cordis.patch.yml (non-secret provider/model IDs only)
      const samplePatch = [
        '- id: agent-default-model',
        "  name: '@deepseek-ai/dsh-agent-default-model'",
        '  config:',
        '    provider: deepseek-official',
        '    model: deepseek-v4-flash',
        '- id: llm-pi-ai',
        "  name: '@deepseek-ai/dsh-llm-pi-ai'",
        '  config:',
        '    providers:',
        '      custom-gw:',
        '        apiKeyEnv: SHOULD_NEVER_BE_READ',
        '        models:',
        '          - id: gpt-4o-mini',
        '            name: GPT 4o Mini',
      ].join('\n');
      const cfgParsed = parseDshConfigModels(samplePatch);
      assert.equal(cfgParsed.defaultRoute?.provider, 'deepseek-official');
      assert.equal(cfgParsed.defaultRoute?.model, 'deepseek-v4-flash');
      assert.ok(cfgParsed.models.some((m) => m.provider === 'custom-gw' && m.model === 'gpt-4o-mini' && m.isFast));

      // Verify ctx.llm with empty listModels() still discovers models from cordis.patch.yml
      const cfgPath = path.join(tmpRoot, 'cordis.patch.yml');
      await fs.writeFile(cfgPath, samplePatch, 'utf8');
      const noCatalogCtx = {
        get: (k: string) =>
          k === 'llm'
            ? {
                listProviders: async () => [{ id: 'deepseek-official' }, { id: 'custom-gw' }],
                listModels: async () => [],
                stream: async function* () {},
              }
            : undefined,
      };
      const cfgCat = await listDshLlmModels(noCatalogCtx, { configPath: cfgPath });
      assert.equal(cfgCat.available, true);
      assert.equal(cfgCat.recommended?.model, 'deepseek-v4-flash');
      assert.ok(cfgCat.models.some((m) => m.provider === 'custom-gw' && m.model === 'gpt-4o-mini'));
    } finally {
      await fs.rm(tmpRoot, { recursive: true, force: true });
    }
  });
});
