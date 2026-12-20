import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { buildRawDiffLines, extractCodeOutline } from '../client/diff-engine.ts';
import {
  extractIncludesFromSource,
  extractLineNavTargets,
  groupObjectsBySe80Category,
  parseSe11Fields,
} from '../client/se80-helpers.ts';
import { explainSapError } from '../shared/sap-error-hints.ts';
import { attachAbapInterceptor } from './interceptor.ts';
import { createAbapDiffHttpHandler } from './routes.ts';
import {
  getObjectImpact,
  getSapDumpDetail,
  getSapFunctionGroupMembers,
  getSapPackageInventory,
  getSapTransportDetail,
  listSapDumps,
  listSapInactiveObjects,
  listSapTransports,
  readSapObjectSource,
  searchSapObjects,
} from './sap-explorer.ts';
import { runSessionQualityChecks } from './sap-quality-runner.ts';
import { probeAllServers, probeSapServerInfo } from './sap-system-info.ts';
import { SessionStore } from './session-store.ts';
import { ShadowGitRepo } from './shadow-git.ts';
import { parseAdtUrl, stripSourceSubpath } from './tool-registry.ts';

function createTestHarness() {
  const listeners = new Map<string, Set<(...args: any[]) => any>>();
  const registeredTools = new Map<string, any>();

  const runPreWaterfall = async (exec: any, runTool: () => Promise<any>) => {
    const fns = [...(listeners.get('tools/pre-execute') ?? [])];
    let idx = 0;
    const next = async (): Promise<any> => {
      if (idx < fns.length) {
        const fn = fns[idx++];
        return fn(exec, next);
      }
      return runTool();
    };
    return next();
  };

  const runPostWaterfall = async (exec: any, result: any) => {
    const fns = [...(listeners.get('tools/post-execute') ?? [])];
    let idx = 0;
    const next = async (): Promise<any> => {
      if (idx < fns.length) {
        const fn = fns[idx++];
        return fn(exec, result, next);
      }
      return result;
    };
    return next();
  };

  const ctx = {
    logger: {
      debug() {},
      info() {},
      warn() {},
      error() {},
    },
    tools: {
      list: () => [...registeredTools.keys()],
      getAll: () => [...registeredTools.keys()].map((name) => ({ name })),
      get: (toolName: string) => registeredTools.get(toolName),
    },
    get(serviceName: string) {
      if (serviceName === 'tools') {
        return {
          list: () => [...registeredTools.keys()],
          get: (toolName: string) => registeredTools.get(toolName),
        };
      }
      return undefined;
    },
    on(eventName: string, fn: (...args: any[]) => any) {
      if (!listeners.has(eventName)) listeners.set(eventName, new Set());
      listeners.get(eventName)!.add(fn);
      return () => listeners.get(eventName)?.delete(fn);
    },
  };

  const simulateToolCall = async (
    toolCallId: string,
    toolName: string,
    args: Record<string, unknown>,
    execute: () => Promise<any>,
    sessionId = 'dsh-v05',
  ) => {
    const exec = { sessionId, callId: toolCallId, name: toolName, arguments: args };
    const result = await runPreWaterfall(exec, execute);
    return runPostWaterfall(exec, result);
  };

  return { ctx, registeredTools, simulateToolCall };
}

function createHttpCaller(handler: (req: any, res: any) => Promise<void>) {
  return async (
    method: string,
    url: string,
    bodyStr?: string,
    headers: Record<string, string> = {},
  ): Promise<{ statusCode: number; headers: Record<string, string>; body: string; json: any }> => {
    const req: any = Object.assign(new EventEmitter(), {
      method,
      url,
      headers,
      socket: { remoteAddress: '127.0.0.1' },
      destroy() {},
    });
    queueMicrotask(() => {
      if (bodyStr !== undefined && bodyStr.length > 0) {
        req.emit('data', Buffer.from(bodyStr, 'utf8'));
      }
      req.emit('end');
    });
    let statusCode = 200;
    const resHeaders: Record<string, string> = {};
    const chunks: Buffer[] = [];
    const res: any = {
      writableEnded: false,
      writeHead(code: number, h: Record<string, string>) {
        statusCode = code;
        Object.assign(resHeaders, h);
      },
      write(c: Buffer | string) {
        chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
      },
      end(c?: Buffer | string) {
        if (c) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
        this.writableEnded = true;
      },
      on() {
        return this;
      },
    };
    await handler(req, res);
    const body = Buffer.concat(chunks).toString('utf8');
    return { statusCode, headers: resHeaders, body, json: body.startsWith('{') ? JSON.parse(body) : null };
  };
}

describe('v0.5 / v0.3.2 acceptance suite (V1-V9)', () => {
  it('V1: extractCodeOutline parses ABAP/CDS structures and assigns additions/deletions per block', () => {
    const before = [
      'CLASS zcl_demo IMPLEMENTATION.',
      '  METHOD check_po.',
      '    DATA lv_old TYPE i.',
      '    lv_old = 1.',
      '  ENDMETHOD.',
      '  METHOD post_po.',
      '    RETURN.',
      '  ENDMETHOD.',
      'ENDCLASS.',
      'FORM legacy_calc.',
      'ENDFORM.',
      'FUNCTION z_helper.',
      'ENDFUNCTION.',
    ].join('\n');

    const after = [
      'CLASS zcl_demo IMPLEMENTATION.',
      '  METHOD check_po.',
      '    DATA lv_new TYPE i.',
      '    lv_new = 2.',
      '    lv_new = lv_new + 1.',
      '  ENDMETHOD.',
      '  METHOD post_po.',
      '    RETURN.',
      '  ENDMETHOD.',
      'ENDCLASS.',
      'FORM legacy_calc.',
      '  WRITE 1.',
      'ENDFORM.',
      'FUNCTION z_helper.',
      'ENDFUNCTION.',
      'START-OF-SELECTION.',
      '  PERFORM legacy_calc.',
    ].join('\n');

    const raw = buildRawDiffLines(before, after);
    const outline = extractCodeOutline(after, raw);

    assert.ok(outline.length >= 6);
    const classItem = outline.find((i) => i.label === 'CLASS zcl_demo');
    const method1 = outline.find((i) => i.label === 'METHOD check_po');
    const method2 = outline.find((i) => i.label === 'METHOD post_po');
    const formItem = outline.find((i) => i.label === 'FORM legacy_calc');
    const funcItem = outline.find((i) => i.label === 'FUNCTION z_helper');
    const sosItem = outline.find((i) => i.label === 'START-OF-SELECTION');

    assert.equal(classItem?.lineNo, 1);
    assert.equal(method1?.lineNo, 2);
    assert.equal(method1?.additions, 3);
    assert.equal(method1?.deletions, 2);
    assert.equal(method2?.additions, 0);
    assert.equal(method2?.deletions, 0);
    assert.equal(formItem?.lineNo, 11);
    assert.equal(formItem?.additions, 1);
    assert.equal(funcItem?.lineNo, 14);
    assert.equal(sosItem?.lineNo, 16);
    assert.equal(sosItem?.additions, 2);
  });

  it('V2: ShadowGitRepo.getFileHistory and /history HTTP endpoints enforce auth & validation', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-v05-v2-'));
    try {
      const git = new ShadowGitRepo(path.join(tmpDir, 'repo'));
      const store = new SessionStore(tmpDir, git);
      await store.init();

      const relPath = 'abap-adt/PROG/Z_HIST_TEST.prog.abap';
      const c1 = (await git.commitFile(relPath, 'REPORT z_hist_test.\nWRITE 1.\n', 'feat: v1')).commitHash;
      const c2 = (await git.commitFile(relPath, 'REPORT z_hist_test.\nWRITE 1.\nWRITE 2.\n', 'feat: v2')).commitHash;
      const c3 = (await git.commitFile(relPath, 'REPORT z_hist_test.\nWRITE 3.\nWRITE 2.\n', 'feat: v3')).commitHash;

      const history = await git.getFileHistory(relPath, 20);
      assert.equal(history.length, 3);
      assert.equal(history[0].commitHash, c3);
      assert.equal(history[2].commitHash, c1);
      assert.equal(history[1].shortHash, c2.slice(0, 7));
      assert.equal(history[1].message, 'feat: v2');
      assert.ok(history[1].date.length > 0);

      let allow = false;
      const handler = createAbapDiffHttpHandler(store, {
        admitRequest: () => (allow ? undefined : 403),
      });
      const call = createHttpCaller(handler);

      // Fail-closed auth checks
      const denied = await call('GET', `/dsh-abap-diff/history?file=${encodeURIComponent(relPath)}`);
      assert.equal(denied.statusCode, 403);

      allow = true;

      // Path traversal & invalid commit hashes must return 400
      const traversal = await call('GET', `/dsh-abap-diff/history?file=${encodeURIComponent('../../etc/passwd')}`);
      assert.equal(traversal.statusCode, 400);

      const badHash = await call(
        'GET',
        `/dsh-abap-diff/history/diff?file=${encodeURIComponent(relPath)}&from=notahash&to=${c2}`,
      );
      assert.equal(badHash.statusCode, 400);

      // Valid requests return reverse chronological commits and commit-pair diff
      const okHist = await call('GET', `/dsh-abap-diff/history?file=${encodeURIComponent(relPath)}`);
      assert.equal(okHist.statusCode, 200);
      assert.equal(okHist.json.commits.length, 3);

      const okDiff = await call(
        'GET',
        `/dsh-abap-diff/history/diff?file=${encodeURIComponent(relPath)}&from=${c1}&to=${c2}`,
      );
      assert.equal(okDiff.statusCode, 200);
      assert.equal(okDiff.json.diff.additions, 1);
      assert.equal(okDiff.json.diff.deletions, 0);
      assert.ok(okDiff.json.diff.afterText.includes('WRITE 2.'));
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });

  it('V3: runSessionQualityChecks supports active & closed sessions, logs MCP events, and skips inapplicable types', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-v05-v3-'));
    try {
      const git = new ShadowGitRepo(path.join(tmpDir, 'repo'));
      const store = new SessionStore(tmpDir, git);
      await store.init();
      const sess = await store.startSession('V3 Quality');

      const { ctx, registeredTools, simulateToolCall } = createTestHarness();

      let activeQualityRuns = 0;
      let maxObservedConcurrency = 0;
      registeredTools.set('mcp__abap-adt__GetSource', {
        execute: async (args: any) => ({
          content: [{ type: 'text', text: `REPORT ${String(args.name ?? '').toLowerCase()}.\nWRITE 1.\n` }],
        }),
      });
      registeredTools.set('mcp__abap-adt__SyntaxCheck', {
        execute: async () => {
          activeQualityRuns++;
          maxObservedConcurrency = Math.max(maxObservedConcurrency, activeQualityRuns);
          await new Promise((r) => setTimeout(r, 15));
          activeQualityRuns--;
          return { content: [{ type: 'text', text: 'Syntax check passed (0 errors)' }] };
        },
      });
      registeredTools.set('mcp__abap-adt__RunATCCheck', {
        execute: async () => ({
          content: [{ type: 'text', text: 'Priority 1: 0, Priority 2: 1, Warning: field symbol check' }],
        }),
      });
      registeredTools.set('mcp__abap-adt__RunUnitTests', {
        execute: async () => ({
          content: [{ type: 'text', text: 'Passed: 3, Failed: 0' }],
        }),
      });

      const detach = attachAbapInterceptor(ctx, git, store);

      await simulateToolCall(
        'v3-prog',
        'mcp__abap-adt__UpdateSource',
        { object_url: '/sap/bc/adt/programs/programs/z_v3_prog/source/main', source: 'REPORT z_v3_prog.\nWRITE 2.\n' },
        async () => ({ content: [{ type: 'text', text: 'Saved' }] }),
      );
      await simulateToolCall(
        'v3-ddls',
        'mcp__abap-adt__UpdateSource',
        { object_url: '/sap/bc/adt/ddic/ddl/sources/zi_v3_view/source/main', source: 'define view entity ZI_V3_VIEW as select from t001 { bukrs }' },
        async () => ({ content: [{ type: 'text', text: 'Saved' }] }),
      );

      // Stop session first to verify closed-session quality check support
      const stopped = await store.stopSession();
      assert.ok(stopped && stopped.status === 'closed');

      const handler = createAbapDiffHttpHandler(store, {
        admitRequest: () => undefined,
        runQualityCheck: (id, opts) => runSessionQualityChecks(ctx, git, store, id, opts),
      });
      const call = createHttpCaller(handler);

      const res = await call(
        'POST',
        `/dsh-abap-diff/sessions/${encodeURIComponent(sess.id)}/quality-check`,
        JSON.stringify({}),
      );
      assert.equal(res.statusCode, 200);
      assert.ok(maxObservedConcurrency <= 3, `Expected concurrency <= 3, got ${maxObservedConcurrency}`);
      // PROG runs syntax+atc+ut (3), DDLS runs syntax+atc (2), DDLS unitTest skipped (1)
      assert.equal(res.json.summary.checkedCount, 5);
      assert.equal(res.json.summary.warnCount, 2);
      assert.equal(res.json.summary.passedCount, 3);
      assert.equal(res.json.summary.skippedCount, 1);

      const progFile = res.json.session.files.find((f: any) => f.objectName === 'Z_V3_PROG');
      assert.equal(progFile.quality.syntax.status, 'pass');
      assert.equal(progFile.quality.atc.status, 'warn');
      assert.equal(progFile.quality.unitTest.status, 'pass');

      const ddlsFile = res.json.session.files.find((f: any) => f.objectName === 'ZI_V3_VIEW');
      assert.equal(ddlsFile.quality?.unitTest, undefined);

      // Manual MCP behavior events must be recorded
      const events = await store.listMcpEvents({ category: 'test' });
      assert.ok(events.length >= 5);
      assert.ok(events.some((e) => e.purpose.includes('手动质检')));

      await store.flush();
      detach();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });

  it('V4: sap-explorer search, impact, CLAS includes, and TABL previewRows<=50 cap enforce auth & validation', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-v05-v4-'));
    try {
      const git = new ShadowGitRepo(path.join(tmpDir, 'repo'));
      const store = new SessionStore(tmpDir, git);
      await store.init();

      const { ctx, registeredTools } = createTestHarness();
      let capturedMaxRows = 0;
      let capturedInclude = '';

      registeredTools.set('mcp__abap-adt__GetCDSDependencies', {
        execute: async () => ({
          content: [
            {
              type: 'text',
              text: JSON.stringify([
                { object_type: 'TABL', object_name: 'EKKO', description: 'PO Header' },
                { object_type: 'DDLS', object_name: 'ZI_PO_BASE' },
              ]),
            },
          ],
        }),
      });
      registeredTools.set('mcp__abap-adt__SearchObject', {
        execute: async (args: any) => ({
          content: [
            {
              type: 'text',
              text: JSON.stringify([
                {
                  object_type: 'CLAS',
                  object_name: 'ZCL_PO_CHECK',
                  description: `Match for ${args.query}`,
                  object_url: '/sap/bc/adt/oo/classes/zcl_po_check',
                },
              ]),
            },
          ],
        }),
      });
      registeredTools.set('mcp__abap-adt__GetSource', {
        execute: async (args: any) => {
          capturedInclude = String(args.include ?? '');
          return {
            content: [
              {
                type: 'text',
                text:
                  args.include === 'testclasses'
                    ? 'CLASS ltc_demo DEFINITION FOR TESTING.\nENDCLASS.'
                    : 'CLASS zcl_po_check IMPLEMENTATION.\nENDCLASS.',
              },
            ],
          };
        },
      });
      registeredTools.set('mcp__abap-adt__GetTableContents', {
        execute: async (args: any) => {
          capturedMaxRows = Number(args.max_rows ?? 0);
          return {
            content: [{ type: 'text', text: 'EBELN | BUKRS\n4500000001 | 1000' }],
          };
        },
      });

      let allow = false;
      const handler = createAbapDiffHttpHandler(store, {
        admitRequest: () => (allow ? undefined : 403),
        getObjectImpact: (q) => getObjectImpact(ctx, q),
        searchSapObjects: (q) => searchSapObjects(ctx, q),
        readSapObjectSource: (q) => readSapObjectSource(ctx, q),
      });
      const call = createHttpCaller(handler);

      const denied = await call('GET', '/dsh-abap-diff/sap/search?server=abap-adt&q=ZCL*');
      assert.equal(denied.statusCode, 403);

      allow = true;

      const badSrv = await call('GET', '/dsh-abap-diff/sap/search?server=bad;srv&q=Z*');
      assert.equal(badSrv.statusCode, 400);

      const impact = await call(
        'GET',
        '/dsh-abap-diff/sap/impact?server=abap-adt&objectType=DDLS&objectName=ZI_PO_OVW',
      );
      assert.equal(impact.statusCode, 200);
      assert.equal(impact.json.references.length, 2);
      assert.equal(impact.json.toolUsed, 'GetCDSDependencies');

      const searchRes = await call('GET', '/dsh-abap-diff/sap/search?server=abap-adt&q=ZCL*');
      assert.equal(searchRes.statusCode, 200);
      assert.equal(searchRes.json.hits[0].objectName, 'ZCL_PO_CHECK');

      const clasRes = await call(
        'GET',
        '/dsh-abap-diff/sap/source?server=abap-adt&objectType=CLAS&objectName=ZCL_PO_CHECK&includeType=testclasses',
      );
      assert.equal(clasRes.statusCode, 200);
      assert.equal(capturedInclude, 'testclasses');
      assert.ok(clasRes.json.sourceText.includes('FOR TESTING'));

      const tablRes = await call(
        'GET',
        '/dsh-abap-diff/sap/source?server=abap-adt&objectType=TABL&objectName=EKKO&previewRows=999',
      );
      assert.equal(tablRes.statusCode, 200);
      assert.equal(capturedMaxRows, 50, 'previewRows must be hard-capped at <= 50');
      assert.ok(tablRes.json.tablePreviewText.includes('4500000001'));
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });

  it('V5: sap-explorer resolves GetConnectionInfo+GetUserTransports fallback, ST22 dumps, and inactive objects', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-v05-v5-'));
    try {
      const git = new ShadowGitRepo(path.join(tmpDir, 'repo'));
      const store = new SessionStore(tmpDir, git);
      await store.init();

      const { ctx, registeredTools } = createTestHarness();
      let capturedUser = '';

      // No ListTransports: verify GetConnectionInfo -> GetUserTransports fallback
      registeredTools.set('mcp__abap-adt__GetConnectionInfo', {
        execute: async () => ({
          content: [{ type: 'text', text: JSON.stringify({ user: 'DEV_WYK', client: '100' }) }],
        }),
      });
      registeredTools.set('mcp__abap-adt__GetUserTransports', {
        execute: async (args: any) => {
          capturedUser = String(args.user_name ?? '');
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify([
                  { trkorr: 'DEVK900123', type: 'K', status: 'D', description: 'PO Enhancement' },
                ]),
              },
            ],
          };
        },
      });
      registeredTools.set('mcp__abap-adt__ListDumps', {
        execute: async () => ({
          content: [
            {
              type: 'text',
              text: JSON.stringify([
                { dumpId: 'D-2026-01', exceptionType: 'CX_SY_ZERODIVIDE', program: 'Z_CALC', user: 'DEV_WYK' },
              ]),
            },
          ],
        }),
      });
      registeredTools.set('mcp__abap-adt__GetDump', {
        execute: async (args: any) => ({
          content: [{ type: 'text', text: `Dump ${args.dump_id}\nCategory: ABAP Programming Error\n` }],
        }),
      });
      registeredTools.set('mcp__abap-adt__GetInactiveObjects', {
        execute: async () => ({
          content: [
            {
              type: 'text',
              text: JSON.stringify([
                { object_type: 'PROG', object_name: 'Z_INACT_1' },
                { object_url: '/sap/bc/adt/oo/classes/zcl_inact/source/main' },
              ]),
            },
          ],
        }),
      });

      const handler = createAbapDiffHttpHandler(store, {
        admitRequest: () => undefined,
        listSapTransports: (q) => listSapTransports(ctx, q),
        listSapDumps: (q) => listSapDumps(ctx, q),
        getSapDumpDetail: (q) => getSapDumpDetail(ctx, q),
        listSapInactiveObjects: (q) => listSapInactiveObjects(ctx, q),
      });
      const call = createHttpCaller(handler);

      const trRes = await call('GET', '/dsh-abap-diff/sap/transports?server=abap-adt');
      assert.equal(trRes.statusCode, 200);
      assert.equal(capturedUser, 'DEV_WYK');
      assert.equal(trRes.json.transports[0].trkorr, 'DEVK900123');

      const dumpsRes = await call('GET', '/dsh-abap-diff/sap/dumps?server=abap-adt');
      assert.equal(dumpsRes.statusCode, 200);
      assert.equal(dumpsRes.json.dumps[0].exceptionType, 'CX_SY_ZERODIVIDE');

      const dumpDetailRes = await call('GET', '/dsh-abap-diff/sap/dumps/D-2026-01?server=abap-adt');
      assert.equal(dumpDetailRes.statusCode, 200);
      assert.ok(dumpDetailRes.json.rawText.includes('ABAP Programming Error'));

      const inactRes = await call('GET', '/dsh-abap-diff/sap/inactive?server=abap-adt');
      assert.equal(inactRes.statusCode, 200);
      assert.equal(inactRes.json.items.length, 2);
      assert.ok(inactRes.json.items.some((i: any) => i.objectType === 'CLAS' && i.objectName === 'ZCL_INACT'));
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });

  it('V6: readOnlyLock blocks writes/risky calls cleanly while permitting reads and unlocked servers', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-v05-v6-'));
    try {
      const git = new ShadowGitRepo(path.join(tmpDir, 'repo'));
      const store = new SessionStore(tmpDir, git);
      await store.init();
      const sess = await store.startSession('V6 Lock');

      const handler = createAbapDiffHttpHandler(store, {
        admitRequest: () => undefined,
      });
      const call = createHttpCaller(handler);

      // Reject malformed server key
      const badProfileRes = await call(
        'POST',
        '/dsh-abap-diff/settings',
        JSON.stringify({ serverProfiles: { 'bad/server': { readOnlyLock: true } } }),
      );
      assert.equal(badProfileRes.statusCode, 400);

      // Persist valid PRD read-only lock profile
      const saveRes = await call(
        'POST',
        '/dsh-abap-diff/settings',
        JSON.stringify({
          serverProfiles: {
            'abap-adt': { envTag: 'prd', label: 'PRD Prod', readOnlyLock: true },
            'abap-adt-100': { envTag: 'dev', readOnlyLock: false },
          },
        }),
      );
      assert.equal(saveRes.statusCode, 200);
      assert.equal(saveRes.json.settings.serverProfiles['abap-adt'].readOnlyLock, true);

      const { ctx, registeredTools, simulateToolCall } = createTestHarness();
      registeredTools.set('mcp__abap-adt__GetSource', { execute: async () => ({ content: [] }) });
      registeredTools.set('mcp__abap-adt-100__GetSource', { execute: async () => ({ content: [] }) });

      const detach = attachAbapInterceptor(ctx, git, store);

      let writeExecuted = false;
      const blockedWrite = await simulateToolCall(
        'v6-write',
        'mcp__abap-adt__EditSource',
        { object_url: '/sap/bc/adt/programs/programs/z_prd_test/source/main' },
        async () => {
          writeExecuted = true;
          return { content: [{ type: 'text', text: 'Should not execute' }] };
        },
      );
      assert.equal(writeExecuted, false, 'Write tool must be blocked before next()');
      assert.equal(blockedWrite?.isError, true);
      assert.ok(String(blockedWrite?.error?.message ?? '').includes('READONLY_LOCKED'));

      let riskyExecuted = false;
      const blockedRisky = await simulateToolCall(
        'v6-risky',
        'mcp__abap-adt__ExecuteABAP',
        { code: 'WRITE 1.' },
        async () => {
          riskyExecuted = true;
          return { content: [{ type: 'text', text: 'Should not run' }] };
        },
      );
      assert.equal(riskyExecuted, false);
      assert.equal(blockedRisky?.isError, true);

      // Read-only calls on locked PRD must still succeed
      let readExecuted = false;
      const allowedRead = await simulateToolCall(
        'v6-read',
        'mcp__abap-adt__GetSource',
        { object_type: 'PROG', name: 'Z_PRD_TEST' },
        async () => {
          readExecuted = true;
          return { content: [{ type: 'text', text: 'REPORT z_prd_test.' }] };
        },
      );
      assert.equal(readExecuted, true);
      assert.ok(allowedRead.content[0].text.includes('z_prd_test'));

      // Writes on unlocked DEV server must still proceed
      let devWriteExecuted = false;
      await simulateToolCall(
        'v6-dev-write',
        'mcp__abap-adt-100__EditSource',
        { object_url: '/sap/bc/adt/programs/programs/z_dev_test/source/main' },
        async () => {
          devWriteExecuted = true;
          return { content: [{ type: 'text', text: 'Edited DEV' }] };
        },
      );
      assert.equal(devWriteExecuted, true);

      const detail = (await store.getSession(sess.id))!;
      assert.ok(detail.failedCalls.some((f) => f.error.includes('READONLY_LOCKED')));

      const events = await store.listMcpEvents({ status: 'error' });
      assert.ok(events.some((e) => e.rawToolName === 'EditSource' && e.purpose.includes('只读锁定已拦截')));

      await store.flush();
      detach();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });

  it('V7: probeSapServerInfo and POST /servers/probe extract SID/Client and cache in TrackerStateSummary', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-v05-v7-'));
    try {
      const git = new ShadowGitRepo(path.join(tmpDir, 'repo'));
      const store = new SessionStore(tmpDir, git);
      await store.init();
      store.registerDetectedServers(['abap-adt']);

      const { ctx, registeredTools } = createTestHarness();
      registeredTools.set('mcp__abap-adt__GetSystemInfo', {
        execute: async () => ({
          content: [{ type: 'text', text: JSON.stringify({ sid: 'S4H', release: '757', host: 'sap-dev.local' }) }],
        }),
      });
      registeredTools.set('mcp__abap-adt__GetConnectionInfo', {
        execute: async () => ({
          content: [{ type: 'text', text: 'Client: 100, User: DEV01' }],
        }),
      });

      const direct = await probeSapServerInfo(ctx, 'abap-adt');
      assert.equal(direct.sid, 'S4H');
      assert.equal(direct.client, '100');
      assert.equal(direct.user, 'DEV01');
      assert.equal(direct.release, '757');

      let allow = false;
      const handler = createAbapDiffHttpHandler(store, {
        admitRequest: () => (allow ? undefined : 403),
        probeServers: (srv) => probeAllServers(ctx, store, srv),
      });
      const call = createHttpCaller(handler);

      const denied = await call('POST', '/dsh-abap-diff/servers/probe', '{}');
      assert.equal(denied.statusCode, 403);

      allow = true;
      const badSrv = await call(
        'POST',
        '/dsh-abap-diff/servers/probe',
        JSON.stringify({ serverName: 'bad/srv' }),
      );
      assert.equal(badSrv.statusCode, 400);

      const okRes = await call('POST', '/dsh-abap-diff/servers/probe', '{}');
      assert.equal(okRes.statusCode, 200);
      assert.equal(okRes.json.serverInfos['abap-adt'].sid, 'S4H');

      const summary = await store.getStateSummary();
      assert.equal(summary.serverInfos?.['abap-adt']?.client, '100');
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });

  it('V8: TrackerStateSummary.activeRunningMcp exposes running tool metadata and clears on completion', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-v05-v8-'));
    try {
      const git = new ShadowGitRepo(path.join(tmpDir, 'repo'));
      const store = new SessionStore(tmpDir, git);
      await store.init();

      const { ctx, registeredTools, simulateToolCall } = createTestHarness();
      let midSummary: any = null;
      registeredTools.set('mcp__abap-adt__RunATCCheck', { execute: async () => ({ content: [] }) });

      const detach = attachAbapInterceptor(ctx, git, store);

      await simulateToolCall(
        'v8-call',
        'mcp__abap-adt__RunATCCheck',
        { object_url: '/sap/bc/adt/oo/classes/zcl_v8/source/main' },
        async () => {
          midSummary = await store.getStateSummary();
          return { content: [{ type: 'text', text: 'Priority 1: 0' }] };
        },
      );

      assert.ok(midSummary);
      assert.equal(midSummary.runningMcpCount, 1);
      assert.equal(midSummary.activeRunningMcp.length, 1);
      assert.equal(midSummary.activeRunningMcp[0].rawToolName, 'RunATCCheck');
      assert.ok(midSummary.activeRunningMcp[0].startedAt);

      const afterSummary = await store.getStateSummary();
      assert.equal(afterSummary.runningMcpCount, 0);
      assert.equal(afterSummary.activeRunningMcp?.length ?? 0, 0);

      await store.flush();
      detach();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });

  it('V9: explainSapError maps common SAP ADT / MCP failure classes cleanly', () => {
    const cases: Array<[string, string]> = [
      ['READONLY_LOCKED: blocked by profile', 'readonly-lock'],
      ['Object ZFOO is currently locked by user DEV02 (SM12)', 'lock-conflict'],
      ['Non-local object cannot be modified in $TMP without transport request', 'transport'],
      ['HTTP 403 Forbidden: no authorization S_DEVELOP', 'authorization'],
      ['HTTP 401 CSRF token validation failed', 'auth-token'],
      ['404 Object Z_MISSING does not exist', 'not-found'],
      ['412 Precondition Failed: ETag mismatch', 'etag-conflict'],
      ['Syntax error on line 42: statement incomplete', 'syntax-activate'],
      ['Runtime error CX_SY_ZERODIVIDE caused ST22 short dump', 'short-dump'],
      ['connect ETIMEDOUT 10.0.0.1:8000', 'network-timeout'],
    ];
    for (const [msg, expectedCat] of cases) {
      const hint = explainSapError(msg);
      assert.ok(hint, `Expected hint for "${msg}"`);
      assert.equal(hint.category, expectedCat);
      assert.ok(hint.title.length > 0 && hint.advice.length > 0);
    }
    assert.equal(explainSapError(''), null);
    assert.equal(explainSapError('Everything saved cleanly'), null);
  });

  it('V10: regressions for root ADT URLs on CLAS ATC/UT/FindReferences, MSAG/SRVB parsing, strict ListTransports args, and JSON source detect', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-v05-v10-'));
    try {
      // 1. parseAdtUrl compatibility & stripSourceSubpath
      assert.deepEqual(parseAdtUrl('/sap/bc/adt/businessservices/bindings/zsb_po'), {
        objectType: 'SRVB',
        objectName: 'ZSB_PO',
      });
      assert.deepEqual(parseAdtUrl('/sap/bc/adt/messageclass/zmsg_po'), {
        objectType: 'MSAG',
        objectName: 'ZMSG_PO',
      });
      assert.equal(
        stripSourceSubpath('/sap/bc/adt/oo/classes/zcl_po/includes/testclasses'),
        '/sap/bc/adt/oo/classes/zcl_po',
      );
      assert.equal(
        stripSourceSubpath('/sap/bc/adt/oo/classes/zcl_po/source/main'),
        '/sap/bc/adt/oo/classes/zcl_po',
      );

      // 2. CLAS include edit -> SyntaxCheck gets subpath, ATC/UnitTest/FindReferences get root URL
      const git = new ShadowGitRepo(path.join(tmpDir, 'repo'));
      const store = new SessionStore(tmpDir, git);
      await store.init();
      const sess = await store.startSession('V10 CLAS Root URL');

      const { ctx, registeredTools, simulateToolCall } = createTestHarness();
      const seenUrls: Record<string, string> = {};

      registeredTools.set('mcp__abap-adt__GetSource', {
        execute: async () => ({
          content: [{ type: 'text', text: 'CLASS zcl_po_val IMPLEMENTATION.\nENDCLASS.' }],
        }),
      });
      registeredTools.set('mcp__abap-adt__GetTable', {
        execute: async () => ({
          content: [{ type: 'text', text: '{"table":"EKKO","fields":["EBELN"]}' }],
        }),
      });
      registeredTools.set('mcp__abap-adt__SyntaxCheck', {
        execute: async (args: any) => {
          seenUrls.syntax = String(args.object_url ?? '');
          return { content: [{ type: 'text', text: 'Syntax check passed' }] };
        },
      });
      registeredTools.set('mcp__abap-adt__RunATCCheck', {
        execute: async (args: any) => {
          seenUrls.atc = String(args.object_url ?? '');
          return { content: [{ type: 'text', text: 'Priority 1: 0' }] };
        },
      });
      registeredTools.set('mcp__abap-adt__RunUnitTests', {
        execute: async (args: any) => {
          seenUrls.ut = String(args.object_url ?? '');
          return { content: [{ type: 'text', text: 'Passed: 2, Failed: 0' }] };
        },
      });
      registeredTools.set('mcp__abap-adt__FindReferences', {
        execute: async (args: any) => {
          seenUrls.refs = String(args.object_url ?? '');
          return { content: [{ type: 'text', text: '[]' }] };
        },
      });

      const detach = attachAbapInterceptor(ctx, git, store);
      await simulateToolCall(
        'v10-clas-tc',
        'mcp__abap-adt__UpdateSource',
        {
          object_url: '/sap/bc/adt/oo/classes/zcl_po_val/includes/testclasses',
          source: 'CLASS ltc_test DEFINITION FOR TESTING.\nENDCLASS.',
        },
        async () => ({ content: [{ type: 'text', text: 'Saved' }] }),
      );

      await runSessionQualityChecks(ctx, git, store, sess.id, {});
      assert.equal(seenUrls.syntax, '/sap/bc/adt/oo/classes/zcl_po_val/includes/testclasses');
      assert.equal(seenUrls.atc, '/sap/bc/adt/oo/classes/zcl_po_val');
      assert.equal(seenUrls.ut, '/sap/bc/adt/oo/classes/zcl_po_val');

      await getObjectImpact(ctx, {
        serverName: 'abap-adt',
        objectType: 'CLAS',
        objectName: 'ZCL_PO_VAL',
        objectUrl: '/sap/bc/adt/oo/classes/zcl_po_val/includes/testclasses',
      });
      assert.equal(seenUrls.refs, '/sap/bc/adt/oo/classes/zcl_po_val');

      // 3. readSapObjectSource auto-detects JSON content language
      const tablSrc = await readSapObjectSource(ctx, {
        serverName: 'abap-adt',
        objectType: 'TABL',
        objectName: 'EKKO',
      });
      assert.equal(tablSrc.language, 'json');

      // 4. Strict ListTransports args & missing-user error for GetUserTransports
      let capturedListArgs: Record<string, unknown> | null = null;
      registeredTools.set('mcp__abap-adt__ListTransports', {
        execute: async (args: any) => {
          capturedListArgs = args;
          return { content: [{ type: 'text', text: '[{"trkorr":"DEVK900555"}]' }] };
        },
      });
      const trs = await listSapTransports(ctx, { serverName: 'abap-adt', user: 'DEV09' });
      assert.equal(trs[0].trkorr, 'DEVK900555');
      assert.deepEqual(capturedListArgs, { user: 'DEV09' });

      registeredTools.delete('mcp__abap-adt__ListTransports');
      registeredTools.set('mcp__abap-adt__GetUserTransports', {
        execute: async () => ({ content: [{ type: 'text', text: '[]' }] }),
      });
      await assert.rejects(
        () => listSapTransports(ctx, { serverName: 'abap-adt' }),
        /未获取到当前 SAP 用户名/,
      );

      // 5. Hyperfocused transport fallback uses action: 'system', params: { type: 'list_transports' }
      registeredTools.delete('mcp__abap-adt__GetUserTransports');
      let hyperArgs: any = null;
      registeredTools.set('mcp__abap-adt__SAP', {
        execute: async (args: any) => {
          hyperArgs = args;
          return { content: [{ type: 'text', text: '[{"trkorr":"DEVK900777"}]' }] };
        },
      });
      const hyperTrs = await listSapTransports(ctx, { serverName: 'abap-adt', user: 'DEV09' });
      assert.equal(hyperArgs?.action, 'system');
      assert.equal(hyperArgs?.params?.type, 'list_transports');
      assert.equal(hyperArgs?.params?.user, 'DEV09');
      assert.equal(hyperTrs[0].trkorr, 'DEVK900777');

      await store.flush();
      detach();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });

  it('V11: hyperfocused vsp params work end-to-end and thrown MCP errors are not masked as unmounted', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-v05-v11-'));
    try {
      const git = new ShadowGitRepo(path.join(tmpDir, 'repo'));
      const store = new SessionStore(tmpDir, git);
      await store.init();
      const { ctx, registeredTools, simulateToolCall } = createTestHarness();
      const seenCalls: Array<Record<string, unknown>> = [];

      registeredTools.set('mcp__abap-adt-hf__SAP', {
        execute: async (args: any) => {
          seenCalls.push(args);
          const action = String(args?.action ?? '');
          const pType = String(args?.params?.type ?? '');
          if (action === 'system' && pType === 'list_transports') {
            return {
              content: [{ type: 'text', text: JSON.stringify({ transports: [{ number: 'D31K993002', owner: 'TPNC3PC21', type: 'K', status: 'D', description: 'Test TR' }] }) }],
            };
          }
          if (action === 'analyze' && pType === 'list_dumps') {
            return {
              content: [{ type: 'text', text: JSON.stringify({ dumps: [{ id: 'DUMP-1', at: '2026-12-18T03:14:15Z', user: 'DEV1', errorType: 'MOVE_CAST_ERROR', program: 'ZPROG' }] }) }],
            };
          }
          if (action === 'analyze' && pType === 'get_dump') {
            return { content: [{ type: 'text', text: JSON.stringify({ dump: { id: args?.params?.dump_id, errorType: 'MOVE_CAST_ERROR' } }) }] };
          }
          if (action === 'analyze' && pType === 'inactive_objects') {
            return { content: [{ type: 'text', text: JSON.stringify([{ object_url: '/sap/bc/adt/programs/programs/zhf_inactive' }]) }] };
          }
          if (action === 'search') {
            return {
              content: [{ type: 'text', text: JSON.stringify([{ URI: '/sap/bc/adt/programs/programs/zfic0021', Type: 'PROG/P', Name: 'ZFIC0021', PackageName: 'ZC3PC', Description: 'Report' }]) }],
            };
          }
          if (action === 'analyze' && pType === 'references') {
            return {
              content: [{ type: 'text', text: JSON.stringify({ references: [{ URI: '/sap/bc/adt/programs/programs/zcaller', Type: 'PROG/P', Name: 'ZCALLER' }] }) }],
            };
          }
          if (action === 'query' && String(args?.target ?? '').startsWith('TABL_CONTENTS ')) {
            return { content: [{ type: 'text', text: JSON.stringify({ Columns: [{ Name: 'MANDT' }], Rows: [{ MANDT: '200' }] }) }] };
          }
          if (action === 'read' && String(args?.target ?? '').startsWith('TABL ')) {
            return { content: [{ type: 'text', text: JSON.stringify({ name: 'T000', fields: [] }) }] };
          }
          if (action === 'read' && String(args?.target ?? '').startsWith('CLAS ')) {
            return { content: [{ type: 'text', text: clasSource }] };
          }
          if (action === 'analyze' && pType === 'syntax_check') {
            return { content: [{ type: 'text', text: 'No syntax errors found' }] };
          }
          if (action === 'test' && pType === 'atc') {
            return { content: [{ type: 'text', text: '0 findings' }] };
          }
          if (action === 'test') {
            return { content: [{ type: 'text', text: '{"passed":1,"failed":0}' }] };
          }
          throw new Error(`Unexpected SAP call: ${JSON.stringify(args)}`);
        },
      });

      const trs = await listSapTransports(ctx, { serverName: 'abap-adt-hf' });
      assert.equal(trs.length, 1);
      assert.equal(trs[0].trkorr, 'D31K993002');

      const dumps = await listSapDumps(ctx, { serverName: 'abap-adt-hf', limit: 5 });
      assert.equal(dumps.length, 1);
      assert.equal(dumps[0].exceptionType, 'MOVE_CAST_ERROR');
      assert.equal(dumps[0].date, '2026-12-18');
      assert.equal(dumps[0].time, '03:14:15');

      const dumpDetail = await getSapDumpDetail(ctx, { serverName: 'abap-adt-hf', dumpId: 'DUMP-1' });
      assert.ok(dumpDetail.rawText.includes('DUMP-1'));

      const inactive = await listSapInactiveObjects(ctx, { serverName: 'abap-adt-hf' });
      assert.equal(inactive.length, 1);
      assert.equal(inactive[0].objectName, 'ZHF_INACTIVE');

      const hits = await searchSapObjects(ctx, { serverName: 'abap-adt-hf', query: 'ZFIC0021*' });
      assert.equal(hits.length, 1);
      assert.equal(hits[0].objectName, 'ZFIC0021');
      assert.equal(hits[0].packageName, 'ZC3PC');

      const impact = await getObjectImpact(ctx, {
        serverName: 'abap-adt-hf',
        objectType: 'PROG',
        objectName: 'ZFIC0021',
      });
      assert.equal(impact.references.length, 1);
      assert.equal(impact.references[0].objectName, 'ZCALLER');

      const tablSrc = await readSapObjectSource(ctx, {
        serverName: 'abap-adt-hf',
        objectType: 'TABL',
        objectName: 'T000',
        previewRows: 5,
      });
      assert.ok(tablSrc.tablePreviewText?.includes('MANDT'));

      const detach = attachAbapInterceptor(ctx, git, store);
      let clasSource = 'CLASS zcl_hf_qual DEFINITION. ENDCLASS.\n';
      const sess = await store.startSession('V11');
      await simulateToolCall(
        'v11-edit',
        'mcp__abap-adt-hf__SAP',
        {
          action: 'edit',
          target: 'CLAS ZCL_HF_QUAL',
          params: { source: 'CLASS zcl_hf_qual DEFINITION. PUBLIC SECTION. ENDCLASS.\n' },
        },
        async () => {
          clasSource = 'CLASS zcl_hf_qual DEFINITION. PUBLIC SECTION. ENDCLASS.\n';
          return { content: [{ type: 'text', text: 'ok' }] };
        },
      );
      const qRes = await runSessionQualityChecks(ctx, git, store, sess.id, {});
      assert.equal(qRes?.summary.checkedCount, 3);
      assert.equal(qRes?.summary.passedCount, 3);
      assert.ok(seenCalls.some((c) => c.action === 'analyze' && (c.params as any)?.type === 'syntax_check'));
      assert.ok(seenCalls.some((c) => c.action === 'test' && (c.params as any)?.type === 'atc'));
      assert.ok(seenCalls.some((c) => c.action === 'test' && !(c.params as any)?.type));
      detach();

      // Thrown errors from dsh-mcp-client must be surfaced, not masked as "未挂载"
      registeredTools.set('mcp__abap-adt-err__SAP', {
        execute: async () => {
          throw new Error('Transports disabled by --read-only');
        },
      });
      await assert.rejects(
        () => listSapTransports(ctx, { serverName: 'abap-adt-err' }),
        /Transports disabled by --read-only/,
      );
      await assert.rejects(
        () => listSapDumps(ctx, { serverName: 'abap-adt-err' }),
        /Transports disabled by --read-only/,
      );
      await assert.rejects(
        () => listSapInactiveObjects(ctx, { serverName: 'abap-adt-err' }),
        /Transports disabled by --read-only/,
      );
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });

  it('V12: SE80 package inventory, function group members, typed search, routes & client helpers', async () => {
    // 1. Pure SE80 client helpers
    const includes = extractIncludesFromSource(
      "* comment\nREPORT zfic0021.\nINCLUDE zfic0021_top.\nINCLUDE zfic0021_f01.\nINCLUDE zfic0021_top.\n",
    );
    assert.deepEqual(includes, ['ZFIC0021_TOP', 'ZFIC0021_F01']);

    assert.deepEqual(
      extractLineNavTargets("  CALL FUNCTION 'Z3D_MBDOC8_OUTBOUND_N' EXPORTING iv_x = 1."),
      [{ objectType: 'FUNC', objectName: 'Z3D_MBDOC8_OUTBOUND_N', label: 'FUNC Z3D_MBDOC8_OUTBOUND_N' }],
    );
    assert.deepEqual(
      extractLineNavTargets('  DATA(lo) = NEW zcl_po_helper( ).'),
      [{ objectType: 'CLAS', objectName: 'ZCL_PO_HELPER', label: 'CLAS ZCL_PO_HELPER' }],
    );
    assert.deepEqual(
      extractLineNavTargets('* CALL FUNCTION \'Z_IGNORED\''),
      [],
    );

    const se11 = parseSe11Fields(
      "@EndUserText.label : 'Clients'\ndefine table t000 {\n  key mandt : mandt not null;\n  @EndUserText.label : 'Name'\n  mtext : mtext_d not null;\n  include zext_str;\n}\n",
    );
    assert.equal(se11.length, 3);
    assert.equal(se11[0].isKey, true);
    assert.equal(se11[0].fieldName, 'mandt');
    assert.equal(se11[1].description, 'Name');
    assert.equal(se11[2].dataType, 'INCLUDE');

    const grouped = groupObjectsBySe80Category([
      { serverName: 's', objectType: 'PROG', objectName: 'ZP1' },
      { serverName: 's', objectType: 'CLAS', objectName: 'ZC1' },
      { serverName: 's', objectType: 'TABL', objectName: 'ZT1' },
    ]);
    assert.deepEqual(
      grouped.map((g) => g.id),
      ['PROG', 'OO', 'DDIC'],
    );

    // 2. Backend SE80 package + FUGR + typed search + HTTP routes
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-v05-v12-'));
    try {
      const git = new ShadowGitRepo(path.join(tmpDir, 'repo'));
      const store = new SessionStore(tmpDir, git);
      await store.init();
      const { ctx, registeredTools } = createTestHarness();

      registeredTools.set('mcp__abap-adt-se80__SAP', {
        execute: async (args: any) => {
          const action = String(args?.action ?? '');
          const target = String(args?.target ?? '');
          if (action === 'read' && target === 'DEVC ZC3PC_FICO') {
            return {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify({
                    package: 'ZC3PC_FICO',
                    subpackages: ['ZC3PC_FICO_SUB'],
                    objects: [
                      { type: 'DEVC', name: 'ZC3PC_FICO', author: 'DEV1' },
                      { type: 'PROG', name: 'ZFIC0021', author: 'DEV1' },
                      { type: 'CLAS', name: 'ZCL_FICO', author: 'DEV2' },
                    ],
                  }),
                },
              ],
            };
          }
          if (action === 'query' && target === 'SQL') {
            return {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify({
                    Rows: [{ FUNCNAME: 'Z_FM_ONE', STEXT: 'First FM' }],
                  }),
                },
              ],
            };
          }
          if (action === 'read' && target === 'PROG SAPLZFG_TEST') {
            return {
              content: [{ type: 'text', text: 'INCLUDE LZFGTESTTOP.\nINCLUDE LZFGTESTUXX.\n' }],
            };
          }
          if (action === 'search') {
            return {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify({
                    results: [
                      { URI: '/sap/bc/adt/programs/programs/zfic0021', Type: 'PROG/P', Name: 'ZFIC0021', PackageName: 'ZC3PC_FICO' },
                    ],
                  }),
                },
              ],
            };
          }
          if (action === 'system' && args?.params?.type === 'list_transports') {
            return {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify({
                    transports: [
                      {
                        number: 'A31K900100',
                        owner: 'DEV1',
                        description: 'FICO fix',
                        type: 'K',
                        status: 'D',
                        statusText: 'Modifiable',
                        bucket: 'modifiable',
                      },
                      {
                        number: 'A31K900099',
                        owner: 'DEV1',
                        description: 'Released TR',
                        type: 'K',
                        status: 'R',
                        statusText: 'Released',
                        bucket: 'released',
                      },
                    ],
                  }),
                },
              ],
            };
          }
          if (action === 'system' && args?.params?.type === 'get_transport') {
            return {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify({
                    number: args?.params?.transport ?? 'A31K900100',
                    owner: 'DEV1',
                    description: 'FICO fix',
                    type: 'K',
                    status: 'D',
                    statusText: 'Modifiable',
                    tasks: [
                      {
                        number: 'A31K900101',
                        owner: 'DEV1',
                        description: 'Dev task',
                        type: 'S',
                        status: 'D',
                        statusText: 'Modifiable',
                        objects: [
                          { pgmid: 'R3TR', type: 'PROG', name: 'ZFIC0021', wbtype: 'PROG/P' },
                        ],
                      },
                    ],
                  }),
                },
              ],
            };
          }
          throw new Error(`Unexpected: ${JSON.stringify(args)}`);
        },
      });

      const handler = createAbapDiffHttpHandler(store, {
        admitRequest: () => undefined,
        searchSapObjects: (q) => searchSapObjects(ctx, q),
        getSapPackageInventory: (q) => getSapPackageInventory(ctx, q),
        getSapFunctionGroupMembers: (q) => getSapFunctionGroupMembers(ctx, q),
        listSapTransports: (q) => listSapTransports(ctx, q),
        getSapTransportDetail: (q) => getSapTransportDetail(ctx, q),
      });

      const makeReq = (urlPath: string) =>
        ({
          method: 'GET',
          url: urlPath,
          headers: { host: '127.0.0.1:3000' },
          socket: {},
          on(ev: string, fn: () => void) {
            if (ev === 'end') fn();
            return this;
          },
        }) as any;
      const makeRes = () => {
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
      };

      const pkgR = makeRes();
      await handler(makeReq('/dsh-abap-diff/sap/package?server=abap-adt-se80&package=zc3pc_fico'), pkgR.res);
      assert.equal(pkgR.read().status, 200);
      assert.equal(pkgR.read().json.packageName, 'ZC3PC_FICO');
      assert.equal(pkgR.read().json.subpackages[0].name, 'ZC3PC_FICO_SUB');
      assert.equal(pkgR.read().json.objects.length, 2);

      const fugrR = makeRes();
      await handler(makeReq('/dsh-abap-diff/sap/fugr?server=abap-adt-se80&name=zfg_test'), fugrR.res);
      assert.equal(fugrR.read().status, 200);
      assert.equal(fugrR.read().json.functions[0].name, 'Z_FM_ONE');
      assert.deepEqual(fugrR.read().json.includes, ['LZFGTESTTOP', 'LZFGTESTUXX']);

      const srchR = makeRes();
      await handler(makeReq('/dsh-abap-diff/sap/search?server=abap-adt-se80&q=ZFIC*&type=PROG'), srchR.res);
      assert.equal(srchR.read().status, 200);
      assert.equal(srchR.read().json.hits[0].objectType, 'PROG');

      const trListR = makeRes();
      await handler(makeReq('/dsh-abap-diff/sap/transports?server=abap-adt-se80&user=DEV1'), trListR.res);
      assert.equal(trListR.read().status, 200);
      assert.equal(trListR.read().json.transports.length, 2);
      assert.equal(trListR.read().json.transports[0].statusText, 'Modifiable');
      assert.equal(trListR.read().json.transports[0].bucket, 'modifiable');
      assert.equal(trListR.read().json.transports[1].statusText, 'Released');
      assert.equal(trListR.read().json.transports[1].bucket, 'released');

      const trDetailR = makeRes();
      await handler(makeReq('/dsh-abap-diff/sap/transport-detail?server=abap-adt-se80&tr=A31K900100'), trDetailR.res);
      assert.equal(trDetailR.read().status, 200);
      assert.equal(trDetailR.read().json.trkorr, 'A31K900100');
      assert.equal(trDetailR.read().json.statusText, 'Modifiable');
      assert.equal(trDetailR.read().json.tasks[0].trkorr, 'A31K900101');
      assert.equal(trDetailR.read().json.tasks[0].objects[0].objectName, 'ZFIC0021');
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });
});
