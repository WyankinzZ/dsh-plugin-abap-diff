import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  buildSplitRows,
  buildUnifiedRows,
  detectDiffLanguage,
  tokenizeCodeLine,
} from '../client/diff-engine.ts';
import { attachAbapInterceptor } from './interceptor.ts';
import { analyzeMcpBehavior, summarizeToolResult } from './mcp-monitor.ts';
import { parseQualityCheckOutput, resolveQualityCheckIntent } from './quality-parser.ts';
import { createAbapDiffHttpHandler } from './routes.ts';
import { getLiveDriftDiff, parseInactiveObjectsOutput, reconcileSession } from './sap-reconcile.ts';
import { mapWithConcurrency, SessionStore } from './session-store.ts';
import { ShadowGitRepo } from './shadow-git.ts';
import { resolveWriteIntent } from './tool-registry.ts';

function createTestHarness() {
  const listeners = new Map<string, Set<(...args: any[]) => any>>();
  const registeredTools = new Map<string, any>();

  const emitWaterfall = async (eventName: string, ...args: any[]) => {
    const set = [...(listeners.get(eventName) ?? [])];
    let idx = 0;
    const runNext = async (): Promise<any> => {
      if (idx >= set.length) return {};
      return set[idx++](...args, runNext);
    };
    return runNext();
  };

  const ctx: any = {
    on(ev: string, fn: (...args: any[]) => any) {
      if (!listeners.has(ev)) listeners.set(ev, new Set());
      listeners.get(ev)!.add(fn);
      return () => listeners.get(ev)?.delete(fn);
    },
    tools: {
      get: (name: string) => registeredTools.get(name),
      view: () => ({ knownNames: new Set(registeredTools.keys()) }),
    },
    logger: { warn() {}, error() {} },
  };

  const simulateToolCall = async (
    callId: string,
    name: string,
    args: Record<string, unknown>,
    impl: () => Promise<any>,
    sessionId = 'chat-v04',
  ) => {
    const exec = { callId, name, arguments: args };
    for (const fn of listeners.get('session/event') ?? []) {
      fn({ id: sessionId }, { type: 'tool/call', data: { callId, name } });
    }
    await emitWaterfall('tools/pre-execute', exec);
    let result: any;
    try {
      result = await impl();
    } catch (e: any) {
      result = {
        isError: true,
        error: { message: e.message },
        content: [{ type: 'text', text: e.message }],
      };
    }
    await emitWaterfall('tools/post-execute', exec, result);
    return result;
  };

  return { ctx, registeredTools, simulateToolCall };
}

function createHttpCaller(handler: ReturnType<typeof createAbapDiffHttpHandler>) {
  return async (method: string, urlPath: string, bodyObj?: unknown) => {
    const rawBody = bodyObj !== undefined ? JSON.stringify(bodyObj) : '';
    const chunks: Buffer[] = [];
    let statusCode = 200;
    const headers: Record<string, string> = {};
    const req: any = {
      method,
      url: urlPath,
      headers: { host: '127.0.0.1:3000' },
      socket: {},
      on(ev: string, fn: (...a: any[]) => void) {
        if (ev === 'data' && rawBody) fn(Buffer.from(rawBody));
        if (ev === 'end') fn();
        return this;
      },
    };
    const res: any = {
      destroyed: false,
      writableEnded: false,
      writeHead(code: number, h: Record<string, string>) {
        statusCode = code;
        Object.assign(headers, h);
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
    return { statusCode, headers, body, json: body.startsWith('{') ? JSON.parse(body) : null };
  };
}

describe('v0.4 Phase 1-5 acceptance suite (U1-U8)', () => {
  it('U1: first-time unactivated UpdateSource edit falls back to fallbackSource when readback returns old active version', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-v04-u1-'));
    try {
      const git = new ShadowGitRepo(path.join(tmpDir, 'repo'));
      const store = new SessionStore(tmpDir, git);
      await store.init();
      const sess = await store.startSession('U1');

      const activeVersion = 'REPORT zfirst.\nWRITE 1.\n';
      const inactiveVersion = 'REPORT zfirst.\nWRITE 2.\n';

      const { ctx, registeredTools, simulateToolCall } = createTestHarness();
      // Simulate SAP server where GetSource always returns the old active version
      registeredTools.set('mcp__abap-adt__GetSource', {
        execute: async () => ({ content: [{ type: 'text', text: activeVersion }] }),
      });

      const detach = attachAbapInterceptor(ctx, git, store);
      await simulateToolCall(
        'u1-1',
        'mcp__abap-adt__UpdateSource',
        {
          object_url: '/sap/bc/adt/programs/programs/zfirst/source/main',
          source: inactiveVersion,
        },
        async () => ({ content: [{ type: 'text', text: 'Saved inactive version' }] }),
      );

      const diff = await store.getDiffDetail(sess.id, 'abap-adt/PROG/ZFIRST.prog.abap', 'all');
      assert.ok(diff, 'Diff must not be silently dropped on first unactivated edit');
      assert.equal(diff.beforeText, activeVersion);
      assert.equal(diff.afterText.trimEnd(), inactiveVersion.trimEnd());
      assert.equal(diff.additions, 1);
      assert.equal(diff.deletions, 1);

      const detail = (await store.getSession(sess.id))!;
      assert.equal(detail.files[0].active, false);
      detach();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });

  it('U2: SessionStore.saveQueue recovers after a failed write and persists subsequent writes', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-v04-u2-'));
    try {
      const git = new ShadowGitRepo(path.join(tmpDir, 'repo'));
      const store = new SessionStore(tmpDir, git);
      await store.init();

      // Inject a failing queued write
      const failed = (store as any).enqueueWrite(async () => {
        throw new Error('simulated transient disk error');
      });
      await assert.rejects(failed, /simulated transient disk error/);

      // Subsequent writes through SessionStore must succeed cleanly
      const updated = await store.updateSettings({ autoStart: true, maxSessions: 12 });
      assert.equal(updated.autoStart, true);
      assert.equal(updated.maxSessions, 12);

      const storeReloaded = new SessionStore(tmpDir, git);
      await storeReloaded.init();
      assert.equal(storeReloaded.getSettings().autoStart, true);
      assert.equal(storeReloaded.getSettings().maxSessions, 12);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });

  it('U3: mcp-monitor marks risky tools readOnly=false and redacts Bearer/password tokens in strings', () => {
    for (const tool of ['ExecuteABAP', 'CallRFC', 'RunReport', 'PublishServiceBinding', 'LockObject']) {
      const behavior = analyzeMcpBehavior({
        serverName: 'abap-adt',
        rawToolName: tool,
        args: { authorization: 'Bearer abc.def.ghi', note: 'sap-password=MySecret99!' },
        isAbapServer: true,
        writeIntent: null,
      });
      assert.equal(behavior.readOnly, false, `${tool} must have readOnly=false`);
      assert.ok(!behavior.argsSummary.includes('MySecret99!'));
      assert.ok(behavior.argsSummary.includes('[REDACTED]'));
    }

    const diag = analyzeMcpBehavior({
      serverName: 'abap-adt',
      rawToolName: 'GetDump',
      args: { id: '123', info: 'Bearer secret-jwt-token-xyz' },
      isAbapServer: true,
      writeIntent: null,
    });
    assert.equal(diag.readOnly, true);
    assert.ok(!diag.argsSummary.includes('secret-jwt-token-xyz'));

    const resSummary = summarizeToolResult('Header: Bearer topSecret123&sap-password=pass1234', null);
    assert.ok(resSummary);
    assert.ok(!resSummary.includes('topSecret123'));
    assert.ok(!resSummary.includes('pass1234'));
  });

  it('U4: ActivatePackage activates only matching package objects and respects args.activate=false', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-v04-u4-'));
    try {
      const git = new ShadowGitRepo(path.join(tmpDir, 'repo'));
      const store = new SessionStore(tmpDir, git);
      await store.init();
      const sess = await store.startSession('U4');

      const intentDisabled = resolveWriteIntent('abap-adt', 'EditSource', {
        object_url: '/sap/bc/adt/programs/programs/zpkg_a',
        package: 'ZPKG_A',
        activate: false,
      });
      assert.equal(intentDisabled?.targets[0].autoActivated, false);
      assert.equal(intentDisabled?.targets[0].packageName, 'ZPKG_A');

      const sapSources = new Map<string, string>([
        ['PROG:ZPKG_A', 'REPORT zpkg_a.\n'],
        ['PROG:ZPKG_B', 'REPORT zpkg_b.\n'],
      ]);
      const { ctx, registeredTools, simulateToolCall } = createTestHarness();
      registeredTools.set('mcp__abap-adt__GetSource', {
        execute: async (args: any) => ({
          content: [{ type: 'text', text: sapSources.get(`${args.object_type}:${args.name}`) ?? '' }],
        }),
      });
      const detach = attachAbapInterceptor(ctx, git, store);

      await simulateToolCall(
        'u4-a',
        'mcp__abap-adt__EditSource',
        {
          object_url: '/sap/bc/adt/programs/programs/zpkg_a',
          package: 'ZPKG_A',
          activate: false,
        },
        async () => {
          sapSources.set('PROG:ZPKG_A', 'REPORT zpkg_a.\nWRITE 1.\n');
          return { content: [{ type: 'text', text: 'saved inactive' }] };
        },
      );
      await simulateToolCall(
        'u4-b',
        'mcp__abap-adt__EditSource',
        {
          object_url: '/sap/bc/adt/programs/programs/zpkg_b',
          package_name: 'ZPKG_B',
          activate: false,
        },
        async () => {
          sapSources.set('PROG:ZPKG_B', 'REPORT zpkg_b.\nWRITE 2.\n');
          return { content: [{ type: 'text', text: 'saved inactive' }] };
        },
      );

      let detail = (await store.getSession(sess.id))!;
      assert.equal(detail.files.find((f) => f.objectName === 'ZPKG_A')?.active, false);
      assert.equal(detail.files.find((f) => f.objectName === 'ZPKG_B')?.active, false);

      await simulateToolCall(
        'u4-act',
        'mcp__abap-adt__ActivatePackage',
        { package: 'ZPKG_A' },
        async () => ({ content: [{ type: 'text', text: 'activated package' }] }),
      );

      detail = (await store.getSession(sess.id))!;
      assert.equal(detail.files.find((f) => f.objectName === 'ZPKG_A')?.active, true);
      assert.equal(detail.files.find((f) => f.objectName === 'ZPKG_B')?.active, false);
      detach();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });

  it('U5: ShadowGitRepo.getFileDiff reports accurate counts and mapWithConcurrency caps active workers', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-v04-u5-'));
    try {
      const git = new ShadowGitRepo(path.join(tmpDir, 'repo'));
      const c1 = await git.commitFile('srv/PROG/ZTEST.prog.abap', 'REPORT ztest.\nWRITE 1.\n', 'init');
      const c2 = await git.commitFile(
        'srv/PROG/ZTEST.prog.abap',
        'REPORT ztest.\nWRITE 2.\nWRITE 3.\n',
        'edit',
      );
      const diff = await git.getFileDiff(c1.commitHash, c2.commitHash, 'srv/PROG/ZTEST.prog.abap');
      assert.equal(diff.changeKind, 'M');
      assert.equal(diff.additions, 2);
      assert.equal(diff.deletions, 1);

      let inFlight = 0;
      let maxInFlight = 0;
      const out = await mapWithConcurrency([1, 2, 3, 4, 5, 6, 7], 3, async (v) => {
        inFlight++;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((r) => setTimeout(r, 15));
        inFlight--;
        return v * 10;
      });
      assert.deepEqual(out, [10, 20, 30, 40, 50, 60, 70]);
      assert.ok(maxInFlight <= 3, `Expected maxInFlight <= 3, got ${maxInFlight}`);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });

  it('U6: sap-reconcile syncs GetInactiveObjects, detects live drift without mutating commits, and enforces route auth', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-v04-u6-'));
    try {
      const git = new ShadowGitRepo(path.join(tmpDir, 'repo'));
      const store = new SessionStore(tmpDir, git);
      await store.init();
      const sess = await store.startSession('U6');

      const sapSources = new Map<string, string>([
        ['PROG:ZSYNC_A', 'REPORT zsync_a.\nWRITE 1.\n'],
        ['PROG:ZSYNC_B', 'REPORT zsync_b.\nWRITE 1.\n'],
      ]);
      let inactiveList: Array<{ object_url: string }> = [];

      const { ctx, registeredTools, simulateToolCall } = createTestHarness();
      registeredTools.set('mcp__abap-adt__GetSource', {
        execute: async (args: any) => ({
          content: [{ type: 'text', text: sapSources.get(`${args.object_type}:${args.name}`) ?? '' }],
        }),
      });
      registeredTools.set('mcp__abap-adt__GetInactiveObjects', {
        execute: async () => ({ content: [{ type: 'text', text: JSON.stringify(inactiveList) }] }),
      });

      const detach = attachAbapInterceptor(ctx, git, store);

      // ZSYNC_A edited as inactive, ZSYNC_B edited as active
      await simulateToolCall(
        'u6-1',
        'mcp__abap-adt__EditSource',
        { object_url: '/sap/bc/adt/programs/programs/zsync_a', activate: false },
        async () => {
          sapSources.set('PROG:ZSYNC_A', 'REPORT zsync_a.\nWRITE 2.\n');
          return { content: [{ type: 'text', text: 'ok' }] };
        },
      );
      await simulateToolCall(
        'u6-2',
        'mcp__abap-adt__EditSource',
        { object_url: '/sap/bc/adt/programs/programs/zsync_b', activate: true },
        async () => {
          sapSources.set('PROG:ZSYNC_B', 'REPORT zsync_b.\nWRITE 2.\n');
          return { content: [{ type: 'text', text: 'ok' }] };
        },
      );

      // Simulate manual SAP GUI changes:
      // - ZSYNC_A was manually activated (not in inactiveList) AND modified externally
      // - ZSYNC_B is actually inactive in SAP (appears in inactiveList), source unchanged
      sapSources.set('PROG:ZSYNC_A', 'REPORT zsync_a.\nWRITE 2.\nWRITE 99.\n');
      inactiveList = [{ object_url: '/sap/bc/adt/programs/programs/zsync_b' }];

      const endCommitsBefore = await store.getSessionFileEndCommits(sess.id);
      const res = await reconcileSession(ctx, git, store, sess.id, {});
      assert.ok(res);
      assert.equal(res.summary.inactiveCheckSupported, true);
      assert.equal(res.summary.activatedUpdated, 1);
      assert.equal(res.summary.deactivatedUpdated, 1);
      assert.equal(res.summary.driftChecked, 2);
      assert.equal(res.summary.driftedCount, 1);

      const recA = res.session.files.find((f) => f.objectName === 'ZSYNC_A')!;
      const recB = res.session.files.find((f) => f.objectName === 'ZSYNC_B')!;
      assert.equal(recA.active, true);
      assert.equal(recA.syncStatus?.drifted, true);
      assert.equal(recA.syncStatus?.driftAdditions, 1);
      assert.equal(recB.active, false);
      assert.equal(recB.syncStatus?.drifted, false);

      // Original endCommits must NOT be mutated by drift check
      const endCommitsAfter = await store.getSessionFileEndCommits(sess.id);
      assert.equal(endCommitsAfter.get(recA.filePath), endCommitsBefore.get(recA.filePath));

      // HTTP routes enforce admission and serve reconcile + live-drift
      let allow = false;
      const handler = createAbapDiffHttpHandler(store, {
        admitRequest: () => (allow ? undefined : 401),
        reconcileSession: (sid, opts) => reconcileSession(ctx, git, store, sid, opts),
        getLiveDriftDiff: (sid, fp) => getLiveDriftDiff(ctx, git, store, sid, fp),
      });
      const callRoute = createHttpCaller(handler);

      const unauth = await callRoute('POST', `/dsh-abap-diff/sessions/${sess.id}/reconcile`, {});
      assert.equal(unauth.statusCode, 401);

      allow = true;
      const okRec = await callRoute('POST', `/dsh-abap-diff/sessions/${sess.id}/reconcile`, {});
      assert.equal(okRec.statusCode, 200);
      assert.equal(okRec.json.summary.driftedCount, 1);

      const liveRes = await callRoute(
        'GET',
        `/dsh-abap-diff/sessions/${sess.id}/live-drift?file=${encodeURIComponent(recA.filePath)}`,
      );
      assert.equal(liveRes.statusCode, 200);
      assert.equal(liveRes.json.diff.headCommit, 'SAP-LIVE');
      assert.ok(liveRes.json.diff.afterText.includes('WRITE 99.'));
      detach();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });

  it('U7: quality-parser & interceptor attach Syntax/ATC/UnitTest badges, mark stale on re-edit, and export to Markdown', async () => {
    // Unit-level parser checks
    assert.equal(parseQualityCheckOutput('syntax', 'No syntax errors found', null).status, 'pass');
    assert.equal(parseQualityCheckOutput('syntax', '{"errors":[{"severity":"E","text":"bad"}]}', null).status, 'fail');
    assert.equal(parseQualityCheckOutput('atc', '[{"priority":1},{"priority":2}]', null).status, 'fail');
    assert.equal(parseQualityCheckOutput('atc', '[{"priority":2}]', null).status, 'warn');
    assert.equal(parseQualityCheckOutput('atc', '0 findings', null).status, 'pass');
    assert.equal(parseQualityCheckOutput('unitTest', '{"passed":4,"failed":0}', null).summary, '4/4 通过');
    assert.equal(parseQualityCheckOutput('unitTest', '{"passed":3,"failed":1}', null).status, 'fail');
    assert.equal(parseQualityCheckOutput('unitTest', '0 unit tests found', null).status, 'warn');

    const hyperAtc = resolveQualityCheckIntent('abap-adt', 'SAP', {
      action: 'check',
      target: 'CLAS ZCL_QUAL',
      params: { type: 'atc' },
    });
    assert.equal(hyperAtc?.kind, 'atc');
    assert.equal(hyperAtc?.objectName, 'ZCL_QUAL');

    const hyperSyntax = resolveQualityCheckIntent('abap-adt', 'SAP', {
      action: 'analyze',
      params: { type: 'syntax_check', object_url: '/sap/bc/adt/oo/classes/zcl_qual/source/main' },
    });
    assert.equal(hyperSyntax?.kind, 'syntax');
    assert.equal(hyperSyntax?.objectName, 'ZCL_QUAL');

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-v04-u7-'));
    try {
      const git = new ShadowGitRepo(path.join(tmpDir, 'repo'));
      const store = new SessionStore(tmpDir, git);
      await store.init();
      const sess = await store.startSession('U7');

      const sapSources = new Map<string, string>([['CLAS:ZCL_QUAL', 'CLASS zcl_qual DEFINITION. ENDCLASS.\n']]);
      const { ctx, registeredTools, simulateToolCall } = createTestHarness();
      registeredTools.set('mcp__abap-adt__GetSource', {
        execute: async (args: any) => ({
          content: [{ type: 'text', text: sapSources.get(`${args.object_type}:${args.name}`) ?? '' }],
        }),
      });
      const detach = attachAbapInterceptor(ctx, git, store);

      await simulateToolCall(
        'q-edit1',
        'mcp__abap-adt__EditSource',
        { object_url: '/sap/bc/adt/oo/classes/zcl_qual/source/main' },
        async () => {
          sapSources.set('CLAS:ZCL_QUAL', 'CLASS zcl_qual DEFINITION. PUBLIC SECTION. ENDCLASS.\n');
          return { content: [{ type: 'text', text: 'ok' }] };
        },
      );
      await simulateToolCall(
        'q-syn',
        'mcp__abap-adt__SyntaxCheck',
        { object_url: '/sap/bc/adt/oo/classes/zcl_qual/source/main' },
        async () => ({ content: [{ type: 'text', text: 'Syntax check passed: 0 errors' }] }),
      );
      await simulateToolCall(
        'q-atc',
        'mcp__abap-adt__RunATCCheck',
        { object_url: '/sap/bc/adt/oo/classes/zcl_qual' },
        async () => ({ content: [{ type: 'text', text: JSON.stringify({ findings: [{ priority: 2 }] }) }] }),
      );
      await simulateToolCall(
        'q-ut',
        'mcp__abap-adt__RunUnitTests',
        { object_url: '/sap/bc/adt/oo/classes/zcl_qual' },
        async () => ({ content: [{ type: 'text', text: '3/3 tests passed' }] }),
      );

      let detail = (await store.getSession(sess.id))!;
      let rec = detail.files[0];
      assert.equal(rec.quality?.syntax?.status, 'pass');
      assert.equal(rec.quality?.syntax?.stale, false);
      assert.equal(rec.quality?.atc?.status, 'warn');
      assert.equal(rec.quality?.unitTest?.status, 'pass');
      assert.equal(rec.quality?.unitTest?.summary, '3/3 通过');
      assert.ok(rec.quality?.syntax?.mcpEventId);

      // Re-editing the object marks all existing quality checks stale
      await simulateToolCall(
        'q-edit2',
        'mcp__abap-adt__EditSource',
        { object_url: '/sap/bc/adt/oo/classes/zcl_qual/source/main' },
        async () => {
          sapSources.set('CLAS:ZCL_QUAL', 'CLASS zcl_qual DEFINITION. PUBLIC SECTION. METHODS m. ENDCLASS.\n');
          return { content: [{ type: 'text', text: 'ok' }] };
        },
      );

      detail = (await store.getSession(sess.id))!;
      rec = detail.files[0];
      assert.equal(rec.quality?.syntax?.stale, true);
      assert.equal(rec.quality?.atc?.stale, true);
      assert.equal(rec.quality?.unitTest?.stale, true);

      const md = (await store.buildSessionExport(sess.id, 'markdown'))!;
      assert.ok(md.content.includes('质量检查'));
      assert.ok(md.content.includes('质量风险与漂移提醒'));
      assert.ok(md.content.includes('(已过期)'));
      detach();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });

  it('U8: diff-engine highlights JSON & CDS syntax and aligns unequal change blocks before intraline diff', () => {
    assert.equal(detectDiffLanguage('srv/TABL/ZTEST.tabl.json'), 'json');
    assert.equal(detectDiffLanguage('srv/DDLS/ZI_DEMO.ddls.abap'), 'cds');

    const jsonTokens = tokenizeCodeLine('  "activated": true, "count": 42', 'json');
    assert.ok(jsonTokens.some((t) => t.kind === 'annotation' && t.text === '"activated"'));
    assert.ok(jsonTokens.some((t) => t.kind === 'keyword' && t.text === 'true'));
    assert.ok(jsonTokens.some((t) => t.kind === 'number' && t.text === '42'));

    const cdsTokens = tokenizeCodeLine('@EndUserText.label: \'Demo\' // header comment', 'cds');
    assert.ok(cdsTokens.some((t) => t.kind === 'annotation' && t.text === '@EndUserText.label'));
    assert.ok(cdsTokens.some((t) => t.kind === 'string' && t.text === "'Demo'"));
    assert.ok(cdsTokens.some((t) => t.kind === 'comment' && t.text.includes('// header comment')));

    // Unequal block alignment: 1 removed line vs 2 added lines (an inserted comment + modified line)
    const before = 'REPORT z.\nDATA lv_val TYPE i VALUE 10.\n';
    const after = 'REPORT z.\n" inserted comment\nDATA lv_val TYPE i VALUE 20.\n';
    const split = buildSplitRows(before, after, { showAll: true });
    const pairedRow = split.find((r) => r.leftKind === 'del' && r.rightKind === 'add');
    assert.ok(pairedRow, 'del line should align with its matching add line even with extra inserted line');
    assert.ok(pairedRow.leftHighlights?.some((h) => h.changed && h.text === '10'));
    assert.ok(pairedRow.rightHighlights?.some((h) => h.changed && h.text === '20'));

    const unified = buildUnifiedRows(before, after, { showAll: true });
    const delUnified = unified.find((r) => r.kind === 'del');
    const addUnified = unified.find((r) => r.kind === 'add' && r.text.includes('VALUE 20'));
    assert.ok(delUnified?.highlights?.some((h) => h.changed && h.text === '10'));
    assert.ok(addUnified?.highlights?.some((h) => h.changed && h.text === '20'));
  });

  it('U9: regressions for FUNC parent reconcile, typed inactive matching, and quality-parser text/JSON variants', async () => {
    // 1. Quality parser edge variants
    assert.equal(parseQualityCheckOutput('syntax', '[{"severity":"E","message":"bad"}]', null).status, 'fail');
    assert.equal(parseQualityCheckOutput('syntax', '[]', null).status, 'pass');
    assert.equal(parseQualityCheckOutput('atc', 'Priority 1: 0, Priority 2: 0, Priority 3: 1', null).status, 'pass');
    const utColon = parseQualityCheckOutput('unitTest', 'Passed: 5, Failed: 0', null);
    assert.equal(utColon.status, 'pass');
    assert.equal(utColon.summary, '5/5 通过');
    assert.equal(parseQualityCheckOutput('unitTest', 'Failed: 0', null).status, 'pass');

    // 2. Inactive parser whitelist rejects prose & tracks typed keys without leaking untypedNames
    const parsedInactive = parseInactiveObjectsOutput('Object ZSYNC_A is active\nfor ZSYNC_B\nTABL ZFOO');
    assert.equal(parsedInactive.keys.has('TABL:ZFOO'), true);
    assert.equal(parsedInactive.keys.size, 1);
    assert.equal(parsedInactive.untypedNames.size, 0);

    // 3. FUNC reconcile passes parent (FUGR) and typed inactive TABL:ZFOO does not match PROG:ZFOO
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-v04-u9-'));
    try {
      const git = new ShadowGitRepo(path.join(tmpDir, 'repo'));
      const store = new SessionStore(tmpDir, git);
      await store.init();
      const sess = await store.startSession('U9');

      const sapSources = new Map<string, string>([
        ['FUNC:ZFG_DEMO:Z_CALC_PRICE', 'FUNCTION z_calc_price.\n  ev_val = 1.\nENDFUNCTION.\n'],
        ['PROG:ZFOO', 'REPORT zfoo.\nWRITE 1.\n'],
      ]);
      const capturedParents: Array<string | undefined> = [];

      const { ctx, registeredTools, simulateToolCall } = createTestHarness();
      registeredTools.set('mcp__abap-adt__GetSource', {
        execute: async (args: any) => {
          if (args.object_type === 'FUNC') {
            capturedParents.push(args.parent);
            return {
              content: [{ type: 'text', text: sapSources.get(`FUNC:${args.parent}:${args.name}`) ?? '' }],
            };
          }
          return { content: [{ type: 'text', text: sapSources.get(`${args.object_type}:${args.name}`) ?? '' }] };
        },
      });
      registeredTools.set('mcp__abap-adt__GetInactiveObjects', {
        execute: async () => ({
          content: [{ type: 'text', text: 'Object ZFOO is active\nTABL ZFOO\n' }],
        }),
      });

      const detach = attachAbapInterceptor(ctx, git, store);

      await simulateToolCall(
        'u9-func',
        'mcp__abap-adt__EditSource',
        { object_url: '/sap/bc/adt/functions/groups/zfg_demo/fmodules/z_calc_price/source/main' },
        async () => {
          sapSources.set('FUNC:ZFG_DEMO:Z_CALC_PRICE', 'FUNCTION z_calc_price.\n  ev_val = 2.\nENDFUNCTION.\n');
          return { content: [{ type: 'text', text: 'ok' }] };
        },
      );
      await simulateToolCall(
        'u9-prog',
        'mcp__abap-adt__EditSource',
        { object_url: '/sap/bc/adt/programs/programs/zfoo', activate: true },
        async () => {
          sapSources.set('PROG:ZFOO', 'REPORT zfoo.\nWRITE 2.\n');
          return { content: [{ type: 'text', text: 'ok' }] };
        },
      );

      // External drift on FUNC in SAP
      sapSources.set('FUNC:ZFG_DEMO:Z_CALC_PRICE', 'FUNCTION z_calc_price.\n  ev_val = 99.\nENDFUNCTION.\n');
      capturedParents.length = 0;

      const rec = await reconcileSession(ctx, git, store, sess.id, {});
      assert.ok(rec);
      assert.ok(capturedParents.includes('ZFG_DEMO'), 'FUNC reconcile must pass parent FUGR name to GetSource');

      const funcRec = rec.session.files.find((f) => f.objectName === 'Z_CALC_PRICE')!;
      assert.equal(funcRec.syncStatus?.drifted, true);

      const progRec = rec.session.files.find((f) => f.objectName === 'ZFOO')!;
      assert.equal(progRec.active, true, 'Inactive TABL ZFOO must not falsely deactivate PROG ZFOO');

      const live = await getLiveDriftDiff(ctx, git, store, sess.id, funcRec.filePath);
      assert.ok(live?.afterText.includes('ev_val = 99.'));
      detach();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });

  it('U10: DSH 0.3.0 ToolsService.getAll() detection and resilient ToolRegistryUnavailableError handling', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-v030-dsh03-'));
    try {
      const git = new ShadowGitRepo(path.join(tmpDir, 'repo'));
      const store = new SessionStore(tmpDir, git);
      await store.init();

      let registryReady = false;
      const listeners = new Map<string, Set<(...args: any[]) => any>>();
      const ctx: any = {
        on(ev: string, fn: (...args: any[]) => any) {
          if (!listeners.has(ev)) listeners.set(ev, new Set());
          listeners.get(ev)!.add(fn);
          return () => listeners.get(ev)?.delete(fn);
        },
        tools: {
          // DSH 0.3.0 removed .view(), exposing .getAll() and .get() which throw before root mounts
          getAll() {
            if (!registryReady) throw new Error('ToolRegistryUnavailableError');
            return [{ name: 'mcp__abap-adt-s4__EditSource' }, { name: 'mcp__abap-adt-s4__GetSource' }];
          },
          get(name: string) {
            if (!registryReady) throw new Error('ToolRegistryUnavailableError');
            if (name === 'mcp__abap-adt-s4__GetSource') {
              return { execute: async () => ({ content: [{ type: 'text', text: 'REPORT z.\n' }] }) };
            }
            return undefined;
          },
        },
      };

      const detach = attachAbapInterceptor(ctx, git, store);
      assert.deepEqual((await store.getStateSummary()).serversDetected, []);

      registryReady = true;
      for (const fn of listeners.get('tools/change') ?? []) fn();
      assert.deepEqual((await store.getStateSummary()).serversDetected, ['abap-adt-s4']);
      detach();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });
});
