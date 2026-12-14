import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  buildSplitRows,
  buildUnifiedRows,
  detectAbapContextLabel,
  mergeTokensWithHighlights,
  tokenizeAbapLine,
} from '../client/diff-engine.ts';
import { attachAbapInterceptor } from './interceptor.ts';
import { analyzeMcpBehavior } from './mcp-monitor.ts';
import { Config as AbapDiffConfigSchema, createConnectionGate } from './index.ts';
import { createAbapDiffHttpHandler } from './routes.ts';
import { SessionStore } from './session-store.ts';
import { ShadowGitRepo } from './shadow-git.ts';
import {
  countEmptyClosedSessions,
  filterVisibleSessions,
  resolveSelectedSessionId,
} from '../shared/session-filter.ts';
import type { TrackingSessionSummary } from '../shared/types.ts';
import {
  detectToolOutputError,
  hasActivationFailure,
  parseAdtUrl,
  parseMcpToolName,
  resolveWriteIntent,
} from './tool-registry.ts';

describe('tool-registry', () => {
  it('parses MCP public names and ADT URLs accurately', () => {
    assert.deepEqual(parseMcpToolName('mcp__abap-adt-130__EditSource'), {
      serverName: 'abap-adt-130',
      rawName: 'EditSource',
    });
    assert.equal(parseMcpToolName('read_file'), null);

    assert.deepEqual(parseAdtUrl('/sap/bc/adt/programs/programs/zrep_01/source/main'), {
      objectType: 'PROG',
      objectName: 'ZREP_01',
    });
    assert.deepEqual(parseAdtUrl('/sap/bc/adt/oo/classes/zcl_demo/includes/testclasses'), {
      objectType: 'CLAS',
      objectName: 'ZCL_DEMO',
      includeType: 'testclasses',
    });
    assert.deepEqual(parseAdtUrl('/sap/bc/adt/functions/groups/zfg_1/fmodules/zfm_check/source/main'), {
      objectType: 'FUNC',
      objectName: 'ZFM_CHECK',
      parent: 'ZFG_1',
    });
  });

  it('resolves CreateClassWithTests into main and testclasses targets', () => {
    const intent = resolveWriteIntent('abap-adt-cspc', 'CreateClassWithTests', {
      class_name: 'zcl_unit',
      class_source: 'CLASS zcl_unit DEFINITION. ENDCLASS.',
      test_source: 'CLASS ltcl_test DEFINITION FOR TESTING. ENDCLASS.',
      transport: 'DS4K900111',
    });
    assert.ok(intent);
    assert.equal(intent.kind, 'create');
    assert.equal(intent.targets.length, 2);
    assert.equal(intent.targets[0].filePath, 'abap-adt-cspc/CLAS/ZCL_UNIT.clas.abap');
    assert.equal(intent.targets[1].filePath, 'abap-adt-cspc/CLAS/ZCL_UNIT.clas.testclasses.abap');
    assert.equal(intent.targets[0].transport, 'DS4K900111');
  });
});

describe('diff-engine', () => {
  it('builds aligned split rows, unified rows, and ABAP syntax tokens', () => {
    const before = 'REPORT ztest.\nDATA lv_a TYPE i.\nlv_a = 1.\nWRITE lv_a.\n';
    const after = 'REPORT ztest.\nDATA lv_a TYPE i.\nlv_a = 42.\nlv_b = 99.\nWRITE lv_a.\n';

    const split = buildSplitRows(before, after, { contextLines: 1 });
    assert.ok(split.some((r) => r.leftKind === 'del' && r.leftText === 'lv_a = 1.'));
    assert.ok(split.some((r) => r.rightKind === 'add' && r.rightText === 'lv_a = 42.'));
    assert.ok(split.some((r) => r.leftKind === 'empty' && r.rightKind === 'add' && r.rightText === 'lv_b = 99.'));

    const unified = buildUnifiedRows(before, after, { contextLines: 1 });
    assert.ok(unified.some((r) => r.kind === 'del' && r.text === 'lv_a = 1.'));
    assert.ok(unified.some((r) => r.kind === 'add' && r.text === 'lv_a = 42.'));

    const tokens = tokenizeAbapLine("  DATA lv_msg TYPE string VALUE 'OK'. \" comment");
    assert.equal(tokens[1].kind, 'keyword');
    assert.equal(tokens[1].text, 'DATA');
    assert.ok(tokens.some((t) => t.kind === 'string' && t.text === "'OK'"));
    assert.ok(tokens.some((t) => t.kind === 'comment'));
  });
});

describe('shadow-git + interceptor + session-store e2e', () => {
  it('tracks lazy baselines, edits, external manual edits, activations, deletions, and failed calls', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-abap-diff-test-'));
    try {
      const git = new ShadowGitRepo(path.join(tmpDir, 'repo'));
      const store = new SessionStore(tmpDir, git);
      await store.init();

      // Mock SAP database state
      const sapSources = new Map<string, string>([
        ['PROG:ZDEMO', 'REPORT zdemo.\nDATA lv_x TYPE i VALUE 1.\nWRITE lv_x.\n'],
        ['PROG:ZOLD', 'REPORT zold.\nWRITE \'TO BE DELETED\'.\n'],
      ]);

      // Mock Cordis ctx with event bus + tools registry
      const listeners = new Map<string, Set<(...args: any[]) => any>>();
      const registeredTools = new Map<string, any>();

      const emitWaterfall = async (eventName: string, ...args: any[]) => {
        const set = [...(listeners.get(eventName) ?? [])];
        let idx = 0;
        const runNext = async (): Promise<any> => {
          if (idx >= set.length) return eventName === 'tools/pre-execute' ? { kind: 'allow' } : { kind: 'accept' };
          const fn = set[idx++];
          return fn(...args, runNext);
        };
        return runNext();
      };

      const emitEvent = (eventName: string, ...args: any[]) => {
        for (const fn of listeners.get(eventName) ?? []) fn(...args);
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

      registeredTools.set('mcp__abap-adt-130__GetSource', {
        name: 'mcp__abap-adt-130__GetSource',
        execute: async (args: any) => {
          const key = `${String(args.object_type).toUpperCase()}:${String(args.name).toUpperCase()}`;
          const src = sapSources.get(key);
          if (src === undefined) throw new Error(`Object ${key} not found`);
          return { content: [{ type: 'text', text: src }] };
        },
      });

      const simulateToolCall = async (
        callId: string,
        name: string,
        args: Record<string, unknown>,
        impl: () => Promise<any>,
      ) => {
        const exec = { callId, name, arguments: args };
        emitEvent('session/event', { id: 'chat-1' }, { type: 'tool/call', data: { callId, name } });
        await emitWaterfall('tools/pre-execute', exec);
        let result: any;
        try {
          result = await impl();
        } catch (e: any) {
          result = { isError: true, error: { message: e.message }, content: [{ type: 'text', text: e.message }] };
        }
        await emitWaterfall('tools/post-execute', exec, result);
        return result;
      };

      const detach = attachAbapInterceptor(ctx, git, store);

      // 1. Before starting tracking, edits are NOT recorded
      await simulateToolCall('c0', 'mcp__abap-adt-130__EditSource', {
        object_url: '/sap/bc/adt/programs/programs/zdemo',
        old_string: 'VALUE 1',
        new_string: 'VALUE 2',
      }, async () => {
        sapSources.set('PROG:ZDEMO', sapSources.get('PROG:ZDEMO')!.replace('VALUE 1', 'VALUE 2'));
        return { content: [{ type: 'text', text: 'ok' }] };
      });
      assert.equal((await store.listSessions()).length, 0);

      // 2. Start tracking
      const session = await store.startSession('测试会话');
      assert.equal(session.status, 'recording');

      // Turn 1: User prompt + UpdateSource (unactivated) on existing ZDEMO + Activate
      emitEvent('session/event', { id: 'chat-1' }, { type: 'user/message', data: { content: '把 lv_x 初始值改成 10' } });
      emitEvent('session/event', { id: 'chat-1' }, { type: 'turn/start' });

      await simulateToolCall('c1', 'mcp__abap-adt-130__UpdateSource', {
        object_url: '/sap/bc/adt/programs/programs/zdemo',
        source: sapSources.get('PROG:ZDEMO')!.replace('VALUE 2', 'VALUE 10'),
        transport: 'DS4K900555',
      }, async () => {
        sapSources.set('PROG:ZDEMO', sapSources.get('PROG:ZDEMO')!.replace('VALUE 2', 'VALUE 10'));
        return { content: [{ type: 'text', text: 'updated' }] };
      });

      let detail = (await store.getSession(session.id))!;
      assert.equal(detail.files.length, 1);
      assert.equal(detail.files[0].changeKind, 'M');
      assert.equal(detail.files[0].additions, 1);
      assert.equal(detail.files[0].deletions, 1);
      assert.equal(detail.files[0].active, false);
      assert.equal(detail.files[0].transport, 'DS4K900555');
      assert.equal(detail.turns[0].promptSummary, '把 lv_x 初始值改成 10');

      await simulateToolCall('c2', 'mcp__abap-adt-130__Activate', {
        object_url: '/sap/bc/adt/programs/programs/zdemo',
        object_name: 'ZDEMO',
      }, async () => ({ content: [{ type: 'text', text: 'activated' }] }));

      detail = (await store.getSession(session.id))!;
      assert.equal(detail.files[0].active, true);

      // EditSource auto-activates in expert mode unless activation failure is reported
      await simulateToolCall('c1b', 'mcp__abap-adt-130__EditSource', {
        object_url: '/sap/bc/adt/programs/programs/zdemo',
        old_string: 'VALUE 10',
        new_string: 'VALUE 20',
        transport: 'DS4K900555',
      }, async () => {
        sapSources.set('PROG:ZDEMO', sapSources.get('PROG:ZDEMO')!.replace('VALUE 10', 'VALUE 20'));
        return { content: [{ type: 'text', text: 'Edited and activated' }] };
      });
      detail = (await store.getSession(session.id))!;
      assert.equal(detail.files[0].active, true);

      // EditSource reporting activation failure must remain inactive
      await simulateToolCall('c1c', 'mcp__abap-adt-130__EditSource', {
        object_url: '/sap/bc/adt/programs/programs/zdemo',
        old_string: 'VALUE 20',
        new_string: 'VALUE 30',
        transport: 'DS4K900555',
      }, async () => {
        sapSources.set('PROG:ZDEMO', sapSources.get('PROG:ZDEMO')!.replace('VALUE 20', 'VALUE 30'));
        return { content: [{ type: 'text', text: 'Updated source but activation failed: syntax warning' }] };
      });
      detail = (await store.getSession(session.id))!;
      assert.equal(detail.files[0].active, false);

      await simulateToolCall('c2b', 'mcp__abap-adt-130__Activate', {
        object_url: '/sap/bc/adt/programs/programs/zdemo',
        object_name: 'ZDEMO',
      }, async () => ({ content: [{ type: 'text', text: 'activated' }] }));
      detail = (await store.getSession(session.id))!;
      assert.equal(detail.files[0].active, true);

      // Reset ZDEMO back to VALUE 10 before Turn 2 assertions
      sapSources.set('PROG:ZDEMO', sapSources.get('PROG:ZDEMO')!.replace('VALUE 30', 'VALUE 10'));
      emitEvent('session/event', { id: 'chat-1' }, { type: 'turn/end' });

      // 3. Simulate external manual edit in SAP between turns, then Turn 2 AI edit + CreateAndActivateProgram + failed edit
      sapSources.set('PROG:ZDEMO', 'REPORT zdemo.\n* Manual comment in SAP GUI\nDATA lv_x TYPE i VALUE 10.\nWRITE lv_x.\n');

      emitEvent('session/event', { id: 'chat-1' }, { type: 'user/message', data: { content: '新建报表 ZNEW 并修改 ZDEMO' } });
      emitEvent('session/event', { id: 'chat-1' }, { type: 'turn/start' });

      await simulateToolCall('c3', 'mcp__abap-adt-130__EditSource', {
        object_url: '/sap/bc/adt/programs/programs/zdemo',
        old_string: 'WRITE lv_x.',
        new_string: 'WRITE: / lv_x.',
      }, async () => {
        sapSources.set('PROG:ZDEMO', sapSources.get('PROG:ZDEMO')!.replace('WRITE lv_x.', 'WRITE: / lv_x.'));
        return { content: [{ type: 'text', text: 'edited' }] };
      });

      const turn2ZdemoDiff = await store.getDiffDetail(session.id, 'abap-adt-130/PROG/ZDEMO.prog.abap', '2');
      assert.ok(turn2ZdemoDiff);
      assert.equal(turn2ZdemoDiff.additions, 1);
      assert.equal(turn2ZdemoDiff.deletions, 1);
      assert.ok(turn2ZdemoDiff.beforeText.includes('* Manual comment in SAP GUI'));

      await simulateToolCall('c4', 'mcp__abap-adt-130__CreateAndActivateProgram', {
        program_name: 'ZNEW',
        package_name: '$TMP',
        description: 'New test',
        source: 'REPORT znew.\nWRITE \'HELLO\'.\n',
      }, async () => {
        sapSources.set('PROG:ZNEW', "REPORT znew.\nWRITE 'HELLO'.\n");
        return { content: [{ type: 'text', text: 'created' }] };
      });

      // Failed call should NOT pollute git diff
      await simulateToolCall('c5', 'mcp__abap-adt-130__EditSource', {
        object_url: '/sap/bc/adt/programs/programs/zdemo',
        old_string: 'NON_EXISTENT',
        new_string: 'X',
      }, async () => {
        throw new Error('old_string not found');
      });

      // Delete existing ZOLD
      await simulateToolCall('c6', 'mcp__abap-adt-130__DeleteObject', {
        object_url: '/sap/bc/adt/programs/programs/zold',
        lock_handle: 'LOCK1',
      }, async () => {
        sapSources.delete('PROG:ZOLD');
        return { content: [{ type: 'text', text: 'deleted' }] };
      });

      // Stop tracking
      const stopped = await store.stopSession();
      assert.ok(stopped);
      assert.equal(stopped.status, 'closed');
      assert.equal(stopped.turns.length, 2);
      assert.equal(stopped.failedCalls.length, 1);

      const deletedDiff = await store.getDiffDetail(session.id, 'abap-adt-130/PROG/ZOLD.prog.abap', '2');
      assert.ok(deletedDiff);
      assert.equal(deletedDiff.changeKind, 'D');
      assert.ok(deletedDiff.beforeText.includes('TO BE DELETED'));
      assert.equal(deletedDiff.afterText, '');
      assert.equal(deletedDiff.deletions, 2);

      const createdDiff = await store.getDiffDetail(session.id, 'abap-adt-130/PROG/ZNEW.prog.abap', '2');
      assert.ok(createdDiff);
      assert.equal(createdDiff.changeKind, 'A');
      assert.equal(createdDiff.beforeText, '');
      assert.ok(createdDiff.afterText.includes("WRITE 'HELLO'."));

      // Verify HTTP handler state & routes
      const handler = createAbapDiffHttpHandler(store);
      assert.equal(typeof handler, 'function');

      detach();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });
});

function createMockRes() {
  let status = 0;
  let headers: Record<string, string> = {};
  let body = '';
  const res = {
    destroyed: false,
    writableEnded: false,
    writeHead(s: number, h: Record<string, string>) {
      status = s;
      headers = h;
      return res;
    },
    end(chunk = '') {
      body += chunk;
      res.writableEnded = true;
    },
  };
  return {
    res: res as any,
    read: () => ({ status, headers, json: body ? JSON.parse(body) : null }),
  };
}

describe('http-admission', () => {
  it('fails closed without gate and enforces DSH connection admission across 0.2.2 and 0.2.3+', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'abap-diff-http-'));
    try {
      const git = new ShadowGitRepo(path.join(tmpDir, 'repo'));
      const store = new SessionStore(tmpDir, git);
      await store.init();

      const makeReq = (reqUrl = '/dsh-abap-diff/state', host = '127.0.0.1:3000') =>
        ({ method: 'GET', url: reqUrl, headers: { host }, socket: {} }) as any;

      // 1. Default handler without admitRequest must fail closed with 403
      const unguardedHandler = createAbapDiffHttpHandler(store);
      const r0 = createMockRes();
      await unguardedHandler(makeReq(), r0.res);
      assert.equal(r0.read().status, 403);

      // 2. Missing connection service fails closed with 503
      const effects: Array<() => void> = [];
      const makeCtx = (services: Record<string, any>) => ({
        get: (name: string) => services[name],
        effect: (fn: () => (() => void) | void) => {
          const dispose = fn();
          if (typeof dispose === 'function') effects.push(dispose);
        },
        inject: (deps: string[], cb: (c: any) => (() => void) | void) => {
          if (deps.every((d) => d in services)) {
            const dispose = cb({ get: (name: string) => services[name] });
            return { dispose: () => { if (typeof dispose === 'function') dispose(); } };
          }
          return { dispose: () => {} };
        },
      });

      const gateNoConn = createConnectionGate(makeCtx({}));
      const handlerNoConn = createAbapDiffHttpHandler(store, { admitRequest: gateNoConn });
      const rNoConn = createMockRes();
      await handlerNoConn(makeReq(), rNoConn.res);
      assert.equal(rNoConn.read().status, 503);

      // 3. DSH 0.2.2 requestRejection gate (401 -> 200)
      let rejectWith: number | undefined = 401;
      const gate022 = createConnectionGate(
        makeCtx({
          connection: {
            requestRejection: () => rejectWith,
          },
        }),
      );
      const handler022 = createAbapDiffHttpHandler(store, { admitRequest: gate022 });
      const r401 = createMockRes();
      await handler022(makeReq(), r401.res);
      assert.equal(r401.read().status, 401);

      rejectWith = undefined;
      const r200a = createMockRes();
      await handler022(makeReq(), r200a.res);
      assert.equal(r200a.read().status, 200);
      assert.equal(r200a.read().json.recording, false);

      // 4. DSH 0.2.3+ admit gate with connection.authentication child scope + owner enforcement
      let admitResult: any = { rejection: 403 };
      let seenUrl = '';
      const gate023 = createConnectionGate(
        makeCtx({
          'connection.authentication': {},
          connection: {
            admit: (facts: { url: string }) => {
              seenUrl = facts.url;
              if (admitResult instanceof Error) throw admitResult;
              return admitResult;
            },
          },
        }),
      );
      const handler023 = createAbapDiffHttpHandler(store, { admitRequest: gate023 });

      const r403 = createMockRes();
      await handler023(makeReq('/dsh-abap-diff/state', '127.0.0.1:8080'), r403.res);
      assert.equal(r403.read().status, 403);
      assert.equal(seenUrl, 'http://127.0.0.1:8080/dsh-abap-diff/state');

      // Non-owner peer rejected
      admitResult = { peer: { principal: { kind: 'guest' } } };
      const rGuest = createMockRes();
      await handler023(makeReq(), rGuest.res);
      assert.equal(rGuest.read().status, 403);

      // Throwing gate fails closed
      admitResult = new Error('boom');
      const rBoom = createMockRes();
      await handler023(makeReq(), rBoom.res);
      assert.equal(rBoom.read().status, 403);

      // Owner peer admitted
      admitResult = { peer: { principal: { kind: 'owner' } } };
      const rOwner = createMockRes();
      await handler023(makeReq(), rOwner.res);
      assert.equal(rOwner.read().status, 200);

      for (const dispose of effects) dispose();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});

function createTestHarness() {
  const events = new Map<string, Set<(...args: any[]) => any>>();
  const registeredTools = new Map<string, any>();

  const emitEvent = (name: string, ...args: any[]) => {
    for (const fn of events.get(name) ?? []) fn(...args);
  };

  const emitWaterfall = async (name: string, ...args: any[]) => {
    const fns = [...(events.get(name) ?? [])];
    let idx = 0;
    const runNext = async (): Promise<unknown> => {
      if (idx < fns.length) {
        const fn = fns[idx++];
        return fn(...args, runNext);
      }
      return undefined;
    };
    return runNext();
  };

  const ctx = {
    logger: { warn: () => {}, error: () => {} },
    on: (name: string, fn: (...args: any[]) => any) => {
      const set = events.get(name) ?? new Set();
      set.add(fn);
      events.set(name, set);
      return () => set.delete(fn);
    },
    tools: {
      get: (name: string) => registeredTools.get(name),
      view: () => ({ knownNames: new Set(registeredTools.keys()) }),
    },
  };

  const simulateToolCall = async (
    callId: string,
    publicName: string,
    args: any,
    impl: () => Promise<any>,
    extra: Record<string, any> = {},
  ) => {
    const exec = { callId, name: publicName, arguments: args, ...extra };
    await emitWaterfall('tools/pre-execute', exec);
    let result: any;
    try {
      result = await impl();
    } catch (e: any) {
      result = { isError: true, error: { message: e.message }, content: [{ type: 'text', text: e.message }] };
    }
    await emitWaterfall('tools/post-execute', exec, result);
    return result;
  };

  return { ctx, registeredTools, emitEvent, simulateToolCall };
}

describe('item-1 & item-2: hyperfocused SAP tool, includes, DDIC/MSAG/TEXT/DeployFromFile', () => {
  it('resolves WriteSource.include, compound types, DDIC, MSAG, DeployFromFile, and hyperfocused SAP calls', () => {
    // WriteSource with include
    const wsInc = resolveWriteIntent('abap-adt-DEMO', 'WriteSource', {
      object_type: 'CLAS',
      name: 'zcl_demo',
      include: 'implementations',
      source: 'CLASS zcl_demo IMPLEMENTATION. ENDCLASS.',
    });
    assert.ok(wsInc);
    assert.equal(wsInc.targets[0].filePath, 'abap-adt-DEMO/CLAS/ZCL_DEMO.clas.implementations.abap');
    assert.equal(wsInc.targets[0].includeType, 'implementations');
    assert.deepEqual(wsInc.targets[0].readCall, {
      rawToolName: 'GetSource',
      args: { object_type: 'CLAS', name: 'ZCL_DEMO', include_context: false, include: 'implementations' },
    });

    // WriteMessageClassTexts, CreateTable, CreateObject compound types, ActivateMultiple, DeployFromFile
    const msag = resolveWriteIntent('abap-adt-DEMO', 'WriteMessageClassTexts', {
      name: 'zmsg',
      language: 'zh',
      texts: [{ number: '001', text: '测试消息' }],
    });
    assert.ok(msag);
    assert.equal(msag.targets[0].filePath, 'abap-adt-DEMO/MSAG/ZMSG.zh.msag.json');
    assert.equal(msag.targets[0].language, 'zh');

    const tabl = resolveWriteIntent('abap-adt-DEMO', 'CreateTable', {
      name: 'ztab_1',
      package: '$TMP',
      fields: '[{"name":"ID","type":"CHAR10","key":true}]',
    });
    assert.ok(tabl);
    assert.equal(tabl.kind, 'create');
    assert.equal(tabl.targets[0].filePath, 'abap-adt-DEMO/TABL/ZTAB_1.tabl.json');
    assert.equal(tabl.targets[0].autoActivated, true);

    const fugrFm = resolveWriteIntent('abap-adt-DEMO', 'CreateObject', {
      object_type: 'FUGR/FF',
      name: 'zfm_1',
      parent_name: 'zfg_1',
      source: 'FUNCTION zfm_1. ENDFUNCTION.',
    });
    assert.ok(fugrFm);
    assert.equal(fugrFm.targets[0].objectType, 'FUNC');
    assert.equal(fugrFm.targets[0].filePath, 'abap-adt-DEMO/FUGR/ZFG_1/ZFM_1.func.abap');

    const actMulti = resolveWriteIntent('abap-adt-DEMO', 'ActivateMultiple', {
      objects: ['PROG ZREP_1', { url: '/sap/bc/adt/programs/includes/zinc_1', name: 'ZINC_1' }],
    });
    assert.ok(actMulti);
    assert.equal(actMulti.kind, 'activate');
    assert.equal(actMulti.targets.length, 2);
    assert.equal(actMulti.targets[1].filePath, 'abap-adt-DEMO/INCL/ZINC_1.incl.abap');

    const deploy = resolveWriteIntent('abap-adt-DEMO', 'DeployFromFile', {
      file_path: 'C:\\src\\zcl_sync.clas.testclasses.abap',
      transport: 'DS4K900001',
    });
    assert.ok(deploy);
    assert.equal(deploy.targets[0].filePath, 'abap-adt-DEMO/CLAS/ZCL_SYNC.clas.testclasses.abap');
    assert.equal(deploy.targets[0].transport, 'DS4K900001');

    // Hyperfocused SAP tool variants
    const sapEditClass = resolveWriteIntent('abap-adt-hf', 'SAP', {
      action: 'edit',
      target: 'CLAS ZCL_HF',
      params: { include: 'testclasses', source: 'CLASS ltcl DEFINITION. ENDCLASS.' },
    });
    assert.ok(sapEditClass);
    assert.equal(sapEditClass.kind, 'edit');
    assert.equal(sapEditClass.targets[0].filePath, 'abap-adt-hf/CLAS/ZCL_HF.clas.testclasses.abap');
    assert.equal(sapEditClass.targets[0].readCall?.rawToolName, 'SAP');

    const sapEditSource = resolveWriteIntent('abap-adt-hf', 'SAP', {
      action: 'edit',
      target: 'EDITSOURCE',
      params: { object_url: '/sap/bc/adt/programs/programs/zhf', old_string: 'A', new_string: 'B' },
    });
    assert.ok(sapEditSource);
    assert.equal(sapEditSource.targets[0].filePath, 'abap-adt-hf/PROG/ZHF.prog.abap');

    assert.equal(
      resolveWriteIntent('abap-adt-hf', 'SAP', {
        action: 'edit',
        target: 'COMPARE_SOURCE',
        params: { type1: 'CLAS', name1: 'A', type2: 'CLAS', name2: 'B' },
      }),
      null,
    );

    const sapCreateTabl = resolveWriteIntent('abap-adt-hf', 'SAP', {
      action: 'create',
      target: 'TABL',
      params: { name: 'zhf_tab', package: '$TMP', fields: '[]' },
    });
    assert.ok(sapCreateTabl);
    assert.equal(sapCreateTabl.targets[0].filePath, 'abap-adt-hf/TABL/ZHF_TAB.tabl.json');

    const sapCreateStruct = resolveWriteIntent('abap-adt-hf', 'SAP', {
      action: 'create',
      target: 'STRUCT',
      params: { package: '$TMP', source: 'define structure zst_hf { f : abap.char(10); }' },
    });
    assert.ok(sapCreateStruct);
    assert.equal(sapCreateStruct.targets[0].objectName, 'ZST_HF');
    assert.equal(sapCreateStruct.targets[0].filePath, 'abap-adt-hf/STRU/ZST_HF.stru.abap');

    const sapCreateDoma = resolveWriteIntent('abap-adt-hf', 'SAP', {
      action: 'create',
      target: 'DOMA ZDOM_HF',
      params: { data_type: 'CHAR', length: 2 },
    });
    assert.ok(sapCreateDoma);
    assert.equal(sapCreateDoma.targets[0].filePath, 'abap-adt-hf/DOMA/ZDOM_HF.doma.json');

    const sapDel = resolveWriteIntent('abap-adt-hf', 'SAP', {
      action: 'delete',
      target: 'PROG ZDEL_HF',
    });
    assert.ok(sapDel);
    assert.equal(sapDel.kind, 'delete');
    assert.equal(sapDel.targets[0].filePath, 'abap-adt-hf/PROG/ZDEL_HF.prog.abap');

    // dry_run i18n must NOT record
    assert.equal(
      resolveWriteIntent('abap-adt-hf', 'SAP', {
        action: 'i18n',
        params: { op: 'texts_set', program_name: 'ZHF', dry_run: true, texts: { P_X: 'X' } },
      }),
      null,
    );

    const sapTexts = resolveWriteIntent('abap-adt-hf', 'SAP', {
      action: 'i18n',
      params: { op: 'texts_set', program_name: 'ZHF', language: 'EN', texts: { P_X: 'Run' } },
    });
    assert.ok(sapTexts);
    assert.equal(sapTexts.targets[0].filePath, 'abap-adt-hf/TEXT/ZHF.en.texts.json');

    const sapMsg = resolveWriteIntent('abap-adt-hf', 'SAP', {
      action: 'i18n',
      params: { op: 'write_message_texts', name: 'ZMSG_HF', language: 'DE', texts: [] },
    });
    assert.ok(sapMsg);
    assert.equal(sapMsg.targets[0].filePath, 'abap-adt-hf/MSAG/ZMSG_HF.de.msag.json');
  });

  it('intercepts hyperfocused-only SAP MCP server end-to-end including lazy read and ACTIVATE_MULTI', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'abap-diff-hf-e2e-'));
    try {
      const git = new ShadowGitRepo(path.join(tmpDir, 'repo'));
      const store = new SessionStore(tmpDir, git);
      await store.init();

      const sapSources = new Map<string, string>([
        ['PROG:ZHF_MAIN', 'REPORT zhf_main.\nWRITE \'OLD\'.\n'],
      ]);

      const { ctx, registeredTools, emitEvent, simulateToolCall } = createTestHarness();
      registeredTools.set('custom-sap-srv', undefined);
      registeredTools.delete('custom-sap-srv');
      registeredTools.set('mcp__sap-custom__SAP', {
        execute: async (args: any) => {
          if (args.action === 'read' && args.target === 'PROG ZHF_MAIN') {
            assert.equal(args.params?.include_context, false);
            const txt = sapSources.get('PROG:ZHF_MAIN');
            if (!txt) return { isError: true, content: [{ type: 'text', text: 'Not found' }] };
            return { content: [{ type: 'text', text: txt }] };
          }
          return { content: [{ type: 'text', text: 'ok' }] };
        },
      });

      const detach = attachAbapInterceptor(ctx, git, store);
      const summaryBefore = await store.getStateSummary();
      assert.ok(summaryBefore.serversDetected.includes('sap-custom'));

      const session = await store.startSession('Hyperfocused 测试');
      emitEvent('session/event', { id: 'hf-chat' }, { type: 'user/message', data: { content: '修改 ZHF_MAIN' } });
      emitEvent('session/event', { id: 'hf-chat' }, { type: 'turn/start' });

      await simulateToolCall(
        'hf1',
        'mcp__sap-custom__SAP',
        {
          action: 'edit',
          target: 'UPDATE_SOURCE',
          params: {
            object_url: '/sap/bc/adt/programs/programs/zhf_main',
            source: "REPORT zhf_main.\nWRITE 'NEW'.\n",
          },
        },
        async () => {
          sapSources.set('PROG:ZHF_MAIN', "REPORT zhf_main.\nWRITE 'NEW'.\n");
          return { content: [{ type: 'text', text: 'updated' }] };
        },
      );

      let detail = (await store.getSession(session.id))!;
      assert.equal(detail.files.length, 1);
      assert.equal(detail.files[0].active, false);
      assert.equal(detail.files[0].additions, 1);
      assert.equal(detail.files[0].deletions, 1);

      await simulateToolCall(
        'hf2',
        'mcp__sap-custom__SAP',
        { action: 'edit', target: 'ACTIVATE_MULTI', params: { objects: ['PROG ZHF_MAIN'] } },
        async () => ({ content: [{ type: 'text', text: 'activated' }] }),
      );

      detail = (await store.getSession(session.id))!;
      assert.equal(detail.files[0].active, true);
      emitEvent('session/event', { id: 'hf-chat' }, { type: 'turn/end' });
      await store.stopSession();
      detach();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });
});

describe('item-3 & item-4: multi-conversation isolation, autoStart, maxSessions, and settings API', () => {
  it('isolates interleaved edits across concurrent DSH conversations', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'abap-diff-conv-'));
    try {
      const git = new ShadowGitRepo(path.join(tmpDir, 'repo'));
      const store = new SessionStore(tmpDir, git);
      await store.init();

      const sapSources = new Map<string, string>([
        ['PROG:ZSHARED', 'REPORT zshared.\nDATA lv_a TYPE i VALUE 1.\nDATA lv_b TYPE i VALUE 1.\n'],
      ]);
      const { ctx, registeredTools, emitEvent, simulateToolCall } = createTestHarness();
      registeredTools.set('mcp__abap-adt__GetSource', {
        execute: async (args: any) => ({
          content: [{ type: 'text', text: sapSources.get(`${args.object_type}:${args.name}`) ?? '' }],
        }),
      });

      const detach = attachAbapInterceptor(ctx, git, store);
      const session = await store.startSession('并发对话测试');

      // Chat A Turn 1 edits lv_a
      emitEvent('session/event', { id: 'chat-A' }, { type: 'user/message', data: { content: '对话A改lv_a' } });
      emitEvent('session/event', { id: 'chat-A' }, { type: 'turn/start' });
      await simulateToolCall(
        'ca1',
        'mcp__abap-adt__EditSource',
        { object_url: '/sap/bc/adt/programs/programs/zshared', old_string: 'lv_a TYPE i VALUE 1', new_string: 'lv_a TYPE i VALUE 10' },
        async () => {
          sapSources.set('PROG:ZSHARED', sapSources.get('PROG:ZSHARED')!.replace('lv_a TYPE i VALUE 1', 'lv_a TYPE i VALUE 10'));
          return { content: [{ type: 'text', text: 'ok' }] };
        },
        { sessionId: 'chat-A' },
      );
      await emitEvent('session/event', { id: 'chat-A' }, { type: 'turn/end' });

      // Chat B Turn 2 edits lv_b and creates ZONLY_B
      emitEvent('session/event', { id: 'chat-B' }, { type: 'user/message', data: { content: '对话B改lv_b' } });
      emitEvent('session/event', { id: 'chat-B' }, { type: 'turn/start' });
      await simulateToolCall(
        'cb1',
        'mcp__abap-adt__EditSource',
        { object_url: '/sap/bc/adt/programs/programs/zshared', old_string: 'lv_b TYPE i VALUE 1', new_string: 'lv_b TYPE i VALUE 20' },
        async () => {
          sapSources.set('PROG:ZSHARED', sapSources.get('PROG:ZSHARED')!.replace('lv_b TYPE i VALUE 1', 'lv_b TYPE i VALUE 20'));
          return { content: [{ type: 'text', text: 'ok' }] };
        },
        { sessionId: 'chat-B' },
      );
      await simulateToolCall(
        'cb2',
        'mcp__abap-adt__CreateAndActivateProgram',
        { program_name: 'ZONLY_B', package_name: '$TMP', description: 'B only', source: 'REPORT zonly_b.\n' },
        async () => {
          sapSources.set('PROG:ZONLY_B', 'REPORT zonly_b.\n');
          return { content: [{ type: 'text', text: 'ok' }] };
        },
        { sessionId: 'chat-B' },
      );

      const detail = (await store.getSession(session.id))!;
      assert.equal(detail.conversations.length, 2);
      const convA = detail.conversations.find((c) => c.dshSessionId === 'chat-A')!;
      const convB = detail.conversations.find((c) => c.dshSessionId === 'chat-B')!;
      assert.equal(convA.filesCount, 1);
      assert.equal(convB.filesCount, 2);

      const diffA = (await store.getDiffDetail(session.id, 'abap-adt/PROG/ZSHARED.prog.abap', 'all', 'chat-A'))!;
      assert.ok(diffA.afterText.includes('VALUE 10'));
      assert.ok(!diffA.afterText.includes('VALUE 20'));

      const diffB = (await store.getDiffDetail(session.id, 'abap-adt/PROG/ZSHARED.prog.abap', 'all', 'chat-B'))!;
      assert.ok(diffB.beforeText.includes('VALUE 10'));
      assert.ok(diffB.afterText.includes('VALUE 20'));

      detach();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('auto-starts on write intents, persists settings, prunes closed sessions, and serves /settings safely', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'abap-diff-settings-'));
    try {
      // Validate Config schema accepts volatile settings shape cleanly
      const parsedCfg = AbapDiffConfigSchema({ dataDir: tmpDir, autoStart: true, maxSessions: 2 });
      assert.equal(parsedCfg.dataDir, tmpDir);

      let hostAutoStart: boolean | undefined;
      let hostMaxSessions: number | undefined;
      const git = new ShadowGitRepo(path.join(tmpDir, 'repo'));
      const store = new SessionStore(tmpDir, git, {
        readHostConfig: () => ({ autoStart: hostAutoStart, maxSessions: hostMaxSessions }),
      });
      await store.init();
      assert.deepEqual(store.getSettings(), {
        autoStart: false,
        maxSessions: 50,
        monitorMcp: true,
        maxMcpEvents: 300,
      });

      // Update settings via HTTP routes + verify fail-closed gate
      const makeReq = (method: string, urlPath: string, body?: unknown) => {
        const raw = body !== undefined ? JSON.stringify(body) : '';
        return {
          method,
          url: urlPath,
          headers: { host: '127.0.0.1:3000' },
          socket: {},
          on(ev: string, fn: (...a: any[]) => void) {
            if (ev === 'data' && raw) fn(Buffer.from(raw));
            if (ev === 'end') fn();
            return this;
          },
        } as any;
      };

      let allow = false;
      const handler = createAbapDiffHttpHandler(store, {
        admitRequest: () => (allow ? undefined : 401),
      });

      const unauthSettings = createMockRes();
      await handler(makeReq('GET', '/dsh-abap-diff/settings'), unauthSettings.res);
      assert.equal(unauthSettings.read().status, 401);

      allow = true;
      const badSettings = createMockRes();
      await handler(makeReq('POST', '/dsh-abap-diff/settings', { autoStart: 'yes' }), badSettings.res);
      assert.equal(badSettings.read().status, 400);

      const postSettings = createMockRes();
      await handler(
        makeReq('POST', '/dsh-abap-diff/settings', { autoStart: true, maxSessions: 2 }),
        postSettings.res,
      );
      assert.equal(postSettings.read().status, 200);
      assert.deepEqual(postSettings.read().json.settings, {
        autoStart: true,
        maxSessions: 2,
        monitorMcp: true,
        maxMcpEvents: 300,
      });

      // Settings persist into fresh SessionStore
      const storeReloaded = new SessionStore(tmpDir, git);
      await storeReloaded.init();
      assert.deepEqual(storeReloaded.getSettings(), {
        autoStart: true,
        maxSessions: 2,
        monitorMcp: true,
        maxMcpEvents: 300,
      });

      // Auto-start triggers on write intent (not read-only)
      const sapSources = new Map<string, string>([['PROG:ZAUTO', 'REPORT zauto.\n']]);
      const { ctx, registeredTools, simulateToolCall } = createTestHarness();
      registeredTools.set('mcp__abap-adt__SAP', {
        execute: async () => ({ content: [{ type: 'text', text: sapSources.get('PROG:ZAUTO') }] }),
      });
      const detach = attachAbapInterceptor(ctx, git, storeReloaded);

      // Read-only call must NOT auto-start
      await simulateToolCall('r1', 'mcp__abap-adt__SAP', { action: 'read', target: 'PROG ZAUTO' }, async () => ({
        content: [{ type: 'text', text: sapSources.get('PROG:ZAUTO') }],
      }));
      assert.equal(storeReloaded.isRecording(), false);

      // Write intent MUST auto-start & capture diff
      await simulateToolCall(
        'w1',
        'mcp__abap-adt__SAP',
        { action: 'edit', target: 'PROG ZAUTO', params: { source: 'REPORT zauto.\nWRITE 1.\n' } },
        async () => {
          sapSources.set('PROG:ZAUTO', 'REPORT zauto.\nWRITE 1.\n');
          return { content: [{ type: 'text', text: 'ok' }] };
        },
      );
      assert.equal(storeReloaded.isRecording(), true);
      const activeSummary = await storeReloaded.getStateSummary();
      assert.equal(activeSummary.activeSummary?.filesCount, 1);

      // Prune closed sessions to maxSessions=2 while preserving active session
      await storeReloaded.stopSession();
      const s2 = await storeReloaded.startSession('S2');
      await storeReloaded.stopSession();
      const s3 = await storeReloaded.startSession('S3'); // active session preserved alongside newest closed s2
      const listed = await storeReloaded.listSessions();
      assert.equal(listed.length, 2);
      assert.equal(listed[0].id, s3.id);
      assert.equal(listed[1].id, s2.id);

      // Purge empty closed sessions via HTTP route preserves recording session + changed closed sessions
      const reloadedHandler = createAbapDiffHttpHandler(storeReloaded, {
        admitRequest: () => undefined,
      });
      const purgeRes = createMockRes();
      await reloadedHandler(makeReq('POST', '/dsh-abap-diff/sessions/purge-empty', {}), purgeRes.res);
      assert.equal(purgeRes.read().status, 200);
      assert.equal(purgeRes.read().json.removed, 1); // s2 was empty closed; s3 is still recording
      const listedAfterPurge = await storeReloaded.listSessions();
      assert.equal(listedAfterPurge.length, 1);
      assert.equal(listedAfterPurge[0].id, s3.id);

      // Volatile host config change propagates
      hostAutoStart = false;
      hostMaxSessions = 10;
      assert.deepEqual(store.getSettings(), {
        autoStart: false,
        maxSessions: 10,
        monitorMcp: true,
        maxMcpEvents: 300,
      });

      detach();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });
});

describe('session-filter and activation helper', () => {
  it('filters out empty closed sessions while keeping recording and modified sessions', () => {
    const items: TrackingSessionSummary[] = [
      {
        id: 'rec-empty',
        title: 'Live empty',
        status: 'recording',
        startedAt: '2026-12-09T10:00:00Z',
        turnsCount: 0,
        filesCount: 0,
        additions: 0,
        deletions: 0,
        inactiveCount: 0,
      },
      {
        id: 'closed-changed',
        title: 'Changed',
        status: 'closed',
        startedAt: '2026-12-09T09:00:00Z',
        turnsCount: 1,
        filesCount: 1,
        additions: 8,
        deletions: 0,
        inactiveCount: 0,
      },
      {
        id: 'closed-empty',
        title: 'Empty closed',
        status: 'closed',
        startedAt: '2026-12-09T08:00:00Z',
        turnsCount: 0,
        filesCount: 0,
        additions: 0,
        deletions: 0,
        inactiveCount: 0,
      },
    ];

    assert.equal(countEmptyClosedSessions(items), 1);

    const visibleOnlyChanged = filterVisibleSessions(items, true);
    assert.deepEqual(
      visibleOnlyChanged.map((s) => s.id),
      ['rec-empty', 'closed-changed'],
    );
    assert.deepEqual(
      filterVisibleSessions(items, false).map((s) => s.id),
      ['rec-empty', 'closed-changed', 'closed-empty'],
    );

    // Falls back to first visible session when previously selected empty session becomes hidden
    assert.equal(resolveSelectedSessionId(visibleOnlyChanged, 'closed-empty', null), 'rec-empty');
    assert.equal(
      resolveSelectedSessionId(
        visibleOnlyChanged.filter((s) => s.id !== 'rec-empty'),
        'rec-empty',
        null,
      ),
      'closed-changed',
    );
  });

  it('detects activation failure phrases cleanly', () => {
    assert.equal(hasActivationFailure('Edited and activated'), false);
    assert.equal(hasActivationFailure('activation failed: syntax error'), true);
    assert.equal(hasActivationFailure('{"activated": false}'), true);
    assert.equal(hasActivationFailure('激活失败：对象存在语法错误'), true);
  });
});

describe('v0.3.0 diff-engine upgrades', () => {
  it('computes intraline spans, merges ABAP/RAP/CDS tokens, expands single gaps, and detects method context', () => {
    const lines = [
      'CLASS zcl_demo IMPLEMENTATION.',
      '  METHOD get_items.',
      '    DATA(lt_res) = REDUCE #( INIT s = 0 FOR ls IN lt_in NEXT s = s + 1 ).',
      '    lv_msg = |Count: { lt_res }|.',
      '    " filler 1',
      '    " filler 2',
      '    " filler 3',
      '    " filler 4',
      '    " filler 5',
      '    lv_flag = abap_false.',
      '  ENDMETHOD.',
      'ENDCLASS.',
    ];
    const before = lines.join('\n') + '\n';
    const afterLines = [...lines];
    afterLines[9] = '    lv_flag = abap_true.';
    const after = afterLines.join('\n') + '\n';

    const split = buildSplitRows(before, after, { contextLines: 1 });
    const gap = split.find((r) => r.kind === 'gap');
    assert.ok(gap?.gapId);
    assert.equal(gap?.contextLabel, 'METHOD get_items');

    const changedRow = split.find((r) => r.leftKind === 'del' && r.rightKind === 'add');
    assert.ok(changedRow?.leftHighlights?.some((h) => h.changed && h.text.includes('abap_false')));
    assert.ok(changedRow?.rightHighlights?.some((h) => h.changed && h.text.includes('abap_true')));
    assert.equal(changedRow?.hunkStart, 1);

    const merged = mergeTokensWithHighlights(changedRow!.rightText, changedRow!.rightHighlights);
    assert.ok(merged.some((m) => m.kind === 'keyword' && m.changed && m.text === 'abap_true'));

    // Selective gap expansion only opens the targeted gap while keeping other gaps collapsed
    const gaps = split.filter((r) => r.kind === 'gap');
    assert.equal(gaps.length, 2);
    const expanded = buildSplitRows(before, after, {
      contextLines: 1,
      expandedGapIds: new Set([gaps[0].gapId!]),
    });
    assert.ok(!expanded.some((r) => r.gapId === gaps[0].gapId));
    assert.ok(expanded.some((r) => r.gapId === gaps[1].gapId));

    const modernTokens = tokenizeAbapLine('  DATA(lt) = REDUCE #( FOR ls IN lt_in ).');
    assert.ok(modernTokens.some((t) => t.kind === 'keyword' && t.text === 'REDUCE'));
    assert.ok(modernTokens.some((t) => t.kind === 'keyword' && t.text === 'FOR'));
    assert.equal(detectAbapContextLabel(lines.map((text) => ({ text })), 8), 'METHOD get_items');

    const bdefLines = [
      'managed implementation in class zbp_po unique;',
      'define behavior for ZI_PO alias PurchaseOrder',
      '{',
      '  action approve result [1] $self;',
      '  determination calc_total on modify { field netpr; }',
      '  validation check_qty on save { create; update; }',
      '  mapping for ekpo',
      '  {',
      '    PurchaseOrder = ebeln;',
      '  }',
      '}',
    ].map((text) => ({ text }));
    assert.equal(detectAbapContextLabel(bdefLines, 4), 'DETERMINATION calc_total');
    assert.equal(detectAbapContextLabel(bdefLines, 5), 'VALIDATION check_qty');
    assert.equal(detectAbapContextLabel(bdefLines, 8), 'MAPPING ekpo');
    assert.equal(
      detectAbapContextLabel(
        [{ text: 'CLASS zcl_a DEFINITION.' }, { text: '  PUBLIC SECTION.' }, { text: '    DATA mv_x TYPE i.' }],
        2,
      ),
      'PUBLIC SECTION',
    );
  });
});

describe('v0.3.0 tool-registry, MCP behavior monitor, split store, export & SSE', () => {
  it('resolves CloneObject, RenameObject, PrettyPrint, UI5UploadFile and detects soft errors', () => {
    const cloneIntent = resolveWriteIntent('abap-adt', 'CloneObject', {
      object_type: 'PROG',
      source_name: 'ZOLD',
      target_name: 'ZNEW',
      transport: 'DS4K900200',
    });
    assert.equal(cloneIntent?.kind, 'create');
    assert.equal(cloneIntent?.targets[0].filePath, 'abap-adt/PROG/ZNEW.prog.abap');

    const renameIntent = resolveWriteIntent('abap-adt', 'RenameObject', {
      object_url: '/sap/bc/adt/programs/programs/zold_rep',
      new_name: 'ZNEW_REP',
    });
    assert.equal(renameIntent?.targets.length, 2);
    assert.equal(renameIntent?.targets[0].opKind, 'delete');
    assert.equal(renameIntent?.targets[1].opKind, 'create');

    const ui5Intent = resolveWriteIntent('abap-adt', 'UI5UploadFile', {
      app_name: 'zdemo_ui5',
      file_path: 'webapp/controller/App.controller.js',
      content: 'sap.ui.define([], function() {});',
    });
    assert.equal(ui5Intent?.kind, 'edit');
    assert.equal(ui5Intent?.targets[0].filePath, 'abap-adt/UI5/ZDEMO_UI5/webapp/controller/App.controller.js');

    assert.equal(detectToolOutputError({ isError: false }, '{"success": false, "message": "Locked"}'), 'Locked');
    assert.equal(detectToolOutputError({ isError: false }, 'REPORT zok.\nWRITE 1.'), null);
  });

  it('analyzes ABAP and external MCP tool purposes and redacts secrets', () => {
    const writeIntent = resolveWriteIntent('abap-adt-130', 'EditSource', {
      object_url: '/sap/bc/adt/oo/classes/zcl_order/source/main',
      old_string: 'a',
      new_string: 'b',
      transport: 'DS4K900333',
    });
    const abapBehavior = analyzeMcpBehavior({
      serverName: 'abap-adt-130',
      rawToolName: 'EditSource',
      args: {
        object_url: '/sap/bc/adt/oo/classes/zcl_order/source/main',
        transport: 'DS4K900333',
        apiKey: 'super-secret-value',
      },
      isAbapServer: true,
      writeIntent,
    });
    assert.equal(abapBehavior.category, 'write');
    assert.equal(abapBehavior.readOnly, false);
    assert.ok(abapBehavior.purpose.includes('CLAS ZCL_ORDER'));
    assert.ok(abapBehavior.argsSummary.includes('[REDACTED]'));
    assert.ok(!abapBehavior.argsSummary.includes('super-secret-value'));

    const externalBehavior = analyzeMcpBehavior({
      serverName: 'context7',
      rawToolName: 'query-docs',
      args: { libraryName: 'react', query: 'useEffect cleanup' },
      isAbapServer: false,
      writeIntent: null,
    });
    assert.equal(externalBehavior.category, 'search');
    assert.equal(externalBehavior.readOnly, true);
    assert.ok(externalBehavior.purpose.includes('[context7]'));
  });

  it('monitors all MCP calls, supports split storage migration, export, storage GC, and SSE admission', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-abap-diff-v3-'));
    try {
      const git = new ShadowGitRepo(path.join(tmpDir, 'repo'));

      // Seed legacy sessions.json to test transparent migration to split storage
      await git.ensureRepo();
      const head = await git.getHead();
      await fs.writeFile(
        path.join(tmpDir, 'sessions.json'),
        JSON.stringify({
          activeSessionId: null,
          sessions: [
            {
              id: 'legacy-1',
              title: 'Legacy Session',
              status: 'closed',
              startedAt: '2026-12-01T10:00:00Z',
              stoppedAt: '2026-12-01T10:10:00Z',
              baseCommit: head,
              headCommit: head,
              turns: [],
              files: {},
              failedCalls: [],
            },
          ],
        }),
        'utf8',
      );

      const store = new SessionStore(tmpDir, git);
      await store.init();
      assert.equal((await store.listSessions()).length, 1);

      const listeners = new Map<string, Set<(...args: any[]) => any>>();
      const registeredTools = new Map<string, any>();
      const sapSources = new Map<string, string>([
        ['PROG:ZMON', 'REPORT zmon.\nWRITE \'OLD\'.\n'],
      ]);

      registeredTools.set('mcp__abap-adt__GetSource', {
        execute: async (args: any) => ({
          content: [{ type: 'text', text: sapSources.get(`${args.object_type}:${args.name}`) ?? '' }],
        }),
      });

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

      const emitWaterfall = async (eventName: string, ...args: any[]) => {
        const set = [...(listeners.get(eventName) ?? [])];
        let idx = 0;
        const runNext = async (): Promise<any> => {
          if (idx >= set.length) return {};
          return set[idx++](...args, runNext);
        };
        return runNext();
      };

      const simulate = async (callId: string, name: string, args: Record<string, unknown>, impl: () => Promise<any>) => {
        const exec = { callId, name, arguments: args };
        for (const fn of listeners.get('session/event') ?? []) {
          fn({ id: 'conv-mon' }, { type: 'tool/call', data: { callId, name } });
        }
        await emitWaterfall('tools/pre-execute', exec);
        const res = await impl();
        await emitWaterfall('tools/post-execute', exec, res);
        return res;
      };

      const detach = attachAbapInterceptor(ctx, git, store);

      // Even BEFORE starting Diff tracking, MCP monitor records external & read calls!
      for (const fn of listeners.get('session/event') ?? []) {
        fn({ id: 'conv-mon' }, { type: 'user/message', data: { content: '先检查 ZMON 再修改' } });
      }
      await simulate('m1', 'mcp__abap-adt__GetSource', { object_type: 'PROG', name: 'ZMON' }, async () => ({
        content: [{ type: 'text', text: sapSources.get('PROG:ZMON') }],
      }));
      await simulate('m2', 'mcp__context7__query-docs', { libraryName: 'react', query: 'hooks' }, async () => ({
        content: [{ type: 'text', text: 'React hooks docs...' }],
      }));

      const preStartEvents = await store.listMcpEvents();
      assert.equal(preStartEvents.length, 2);
      assert.equal(preStartEvents[0].serverName, 'context7');
      assert.equal(preStartEvents[0].status, 'success');
      assert.equal(preStartEvents[1].serverName, 'abap-adt');
      assert.equal(preStartEvents[1].category, 'read');

      // Now start tracking and perform an edit
      const sess = await store.startSession('监控联动会话');
      await simulate(
        'm3',
        'mcp__abap-adt__EditSource',
        { object_url: '/sap/bc/adt/programs/programs/zmon', old_string: 'OLD', new_string: 'NEW', transport: 'DS4K900888' },
        async () => {
          sapSources.set('PROG:ZMON', "REPORT zmon.\nWRITE 'NEW'.\n");
          return { content: [{ type: 'text', text: 'Edited' }] };
        },
      );

      const allEvents = await store.listMcpEvents();
      assert.equal(allEvents[0].rawToolName, 'EditSource');
      assert.equal(allEvents[0].diffChanged, true);
      assert.equal(allEvents[0].linkedFilePath, 'abap-adt/PROG/ZMON.prog.abap');
      assert.equal(allEvents[0].trackingSessionId, sess.id);

      // Export Markdown & Patch + Storage GC via HTTP routes
      const handler = createAbapDiffHttpHandler(store, { admitRequest: () => undefined });
      const callRoute = async (method: string, urlPath: string) => {
        const chunks: Buffer[] = [];
        let statusCode = 200;
        const headers: Record<string, string> = {};
        const req: any = {
          method,
          url: urlPath,
          headers: { host: '127.0.0.1:3000' },
          socket: {},
          on() { return this; },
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
          on() { return this; },
        };
        await handler(req, res);
        const body = Buffer.concat(chunks).toString('utf8');
        return { statusCode, headers, body, json: body.startsWith('{') ? JSON.parse(body) : null };
      };

      const mdRes = await callRoute('GET', `/dsh-abap-diff/sessions/${sess.id}/export?format=markdown`);
      assert.equal(mdRes.statusCode, 200);
      assert.ok(mdRes.json.content.includes('ZMON'));
      assert.ok(mdRes.json.content.includes('DS4K900888'));

      const patchRes = await callRoute('GET', `/dsh-abap-diff/sessions/${sess.id}/export?format=patch`);
      assert.equal(patchRes.statusCode, 200);
      assert.ok(patchRes.json.content.includes('-WRITE \'OLD\'.'));
      assert.ok(patchRes.json.content.includes('+WRITE \'NEW\'.'));

      const mcpRes = await callRoute('GET', '/dsh-abap-diff/mcp-events?category=write');
      assert.equal(mcpRes.statusCode, 200);
      assert.equal(mcpRes.json.events.length, 1);

      const gcRes = await callRoute('POST', '/dsh-abap-diff/storage/gc');
      assert.equal(gcRes.statusCode, 200);
      assert.ok(gcRes.json.stats.commitsCount >= 2);

      // Verify split storage files exist
      const idxRaw = await fs.readFile(path.join(tmpDir, 'sessions-index.json'), 'utf8');
      assert.ok(JSON.parse(idxRaw).sessionIds.includes(sess.id));

      // Verify diffVersion did not change during read-only MCP call, while mcpVersion did
      const beforeReadState = await store.getStateSummary();
      await simulate('m4', 'mcp__abap-adt__GetClass', { class_name: 'ZCL_ANY' }, async () => ({
        content: [{ type: 'text', text: 'CLASS zcl_any DEFINITION. ENDCLASS.' }],
      }));
      const afterReadState = await store.getStateSummary();
      assert.equal(afterReadState.diffVersion, beforeReadState.diffVersion);
      assert.ok(afterReadState.mcpVersion > beforeReadState.mcpVersion);

      // Verify per-file concurrency lock serializes overlapping edits on the same object
      sapSources.set('PROG:ZCONC', 'REPORT zconc.\nDATA a VALUE 1.\nDATA b VALUE 1.\n');
      const timeline: string[] = [];
      const runCall = (callId: string, oldStr: string, newStr: string, delayMs: number) =>
        (async () => {
          const exec = {
            callId,
            name: 'mcp__abap-adt__EditSource',
            arguments: { object_url: '/sap/bc/adt/programs/programs/zconc', old_string: oldStr, new_string: newStr },
          };
          await emitWaterfall('tools/pre-execute', exec);
          timeline.push(`${callId}:exec-start`);
          await new Promise((r) => setTimeout(r, delayMs));
          sapSources.set('PROG:ZCONC', sapSources.get('PROG:ZCONC')!.replace(oldStr, newStr));
          timeline.push(`${callId}:exec-end`);
          await emitWaterfall('tools/post-execute', exec, { content: [{ type: 'text', text: 'ok' }] });
        })();

      await Promise.all([
        runCall('p1', 'DATA a VALUE 1.', 'DATA a VALUE 2.', 40),
        runCall('p2', 'DATA b VALUE 1.', 'DATA b VALUE 2.', 10),
      ]);
      // p1 holds per-file lock until its post-execute completes, so p2 starts only after p1 finishes
      assert.deepEqual(timeline, ['p1:exec-start', 'p1:exec-end', 'p2:exec-start', 'p2:exec-end']);
      const concDiff = await store.getDiffDetail(sess.id, 'abap-adt/PROG/ZCONC.prog.abap', 'all');
      assert.ok(concDiff?.afterText.includes('DATA a VALUE 2.'));
      assert.ok(concDiff?.afterText.includes('DATA b VALUE 2.'));

      detach();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });
});
