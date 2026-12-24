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
  compareSapTableData,
  describeSapFunction,
  executeSapFunction,
  getSapDocumentPanorama,
  getSapRelatedTables,
  getSapTableSchema,
  listSapAppLogs,
  listSapJobs,
  probeSapValueAcrossTables,
  querySapTableData,
  readSapSpool,
  searchSapTablesByFieldText,
} from './sap-business.ts';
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
});
