import type { IncomingMessage } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import z from '@deepseek-ai/schemastery';
import type { AbapDiffSettings } from '../shared/types.ts';
import { attachAbapInterceptor } from './interceptor.ts';
import { listDshLlmModels, runDshAbapAiExplain } from './dsh-llm-bridge.ts';
import {
  pullSapInterfaceLogs,
  runSapInterfaceXray,
  runSapTrPreFlightRadar,
} from './sap-advanced-diagnostics.ts';
import {
  deleteMcpConnection,
  listMcpConnections,
  testSapConnectionReachability,
  toggleMcpConnectionDisabled,
  upsertMcpConnection,
} from './mcp-config-manager.ts';
import { createAbapDiffHttpHandler, ROUTE_PREFIX, type AdmissionGate } from './routes.ts';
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
import { getLiveDriftDiff, reconcileSession } from './sap-reconcile.ts';
import { probeAllServers } from './sap-system-info.ts';
import { SessionStore } from './session-store.ts';
import { ShadowGitRepo } from './shadow-git.ts';

export const name = 'abap-diff';
export const inject = ['webServer', 'tools'];

type ConfigField<T> = T | { get?: () => T | undefined };

function valueOf<T>(field: ConfigField<T> | undefined): T | undefined {
  if (field && typeof field === 'object' && 'get' in field && typeof field.get === 'function') {
    return field.get();
  }
  return field as T | undefined;
}

export const Config = z
  .object({
    dataDir: z.string().loose().description('本地影子 Git 仓库与会话数据的存储目录（留空默认 ~/.dsh/abap-diff）'),
    autoStart: z.boolean().loose().volatile().description('检测到 ABAP MCP 写操作时自动开启追踪会话'),
    maxSessions: z.number().loose().volatile().description('历史追踪会话最大保留数量（0 表示不限制，默认 50）'),
    monitorMcp: z.boolean().loose().volatile().description('实时监控 AI 的 MCP 工具调用行为与调用目的（默认开启）'),
    maxMcpEvents: z.number().loose().volatile().description('MCP 行为监控日志最大保留条数（10~2000，默认 300）'),
  })
  .loose();

export interface AbapDiffPluginConfig {
  dataDir?: ConfigField<string>;
  autoStart?: ConfigField<boolean>;
  maxSessions?: ConfigField<number>;
  monitorMcp?: ConfigField<boolean>;
  maxMcpEvents?: ConfigField<number>;
}

function resolveDshHomeDir(): string {
  const envHome = process.env.DSH_HOME;
  if (envHome && envHome.trim().length > 0) {
    const trimmed = envHome.trim();
    if (trimmed === '~') return os.homedir();
    if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) {
      return path.join(os.homedir(), trimmed.slice(2));
    }
    return path.resolve(trimmed);
  }
  return path.join(os.homedir(), '.dsh');
}

function admissionFacts(request: IncomingMessage): {
  method: string;
  headers: IncomingMessage['headers'];
  socket: IncomingMessage['socket'];
  url: string;
} {
  const host = request.headers.host ?? 'localhost';
  const encrypted = (request.socket as { encrypted?: boolean } | undefined)?.encrypted === true;
  const scheme = encrypted ? 'https' : 'http';
  let url: string;
  try {
    url = new URL(request.url ?? '/', `${scheme}://${host}`).href;
  } catch {
    url = `${scheme}://localhost/`;
  }
  return {
    method: request.method ?? 'GET',
    headers: request.headers,
    socket: request.socket,
    url,
  };
}

/**
 * Bridge DSH host request admission across 0.2.2 (`requestRejection`) and 0.2.3+ (`admit`).
 * Reads `connection` lazily through optional child scopes so Cordis never fails on startup order
 * and `connection.authentication` stays legally injected on hosts that enforce it.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function createConnectionGate(ctx: any): AdmissionGate {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let authCtx: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let connCtx: any;

  ctx.effect?.(() => {
    const scope = ctx.inject?.(['connection', 'connection.authentication'], (loginCtx: any) => {
      authCtx = loginCtx;
      return () => {
        if (authCtx === loginCtx) authCtx = undefined;
      };
    });
    return () => {
      authCtx = undefined;
      if (scope && typeof scope.dispose === 'function') {
        void Promise.resolve(scope.dispose()).catch(() => {});
      }
    };
  }, 'abap-diff: connection authentication scope');

  ctx.effect?.(() => {
    const scope = ctx.inject?.(['connection'], (cCtx: any) => {
      connCtx = cCtx;
      return () => {
        if (connCtx === cCtx) connCtx = undefined;
      };
    });
    return () => {
      connCtx = undefined;
      if (scope && typeof scope.dispose === 'function') {
        void Promise.resolve(scope.dispose()).catch(() => {});
      }
    };
  }, 'abap-diff: connection scope');

  return (req: IncomingMessage): number | undefined => {
    const connection = (authCtx ?? connCtx ?? ctx).get?.('connection');
    if (!connection) return 503;

    try {
      if (typeof connection.requestRejection === 'function') {
        const rejection = connection.requestRejection(req);
        return typeof rejection === 'number' ? rejection : undefined;
      }
      if (typeof connection.admit === 'function') {
        const answer = connection.admit(admissionFacts(req));
        if (typeof answer?.rejection === 'number') return answer.rejection;
        const kind = answer?.peer?.principal?.kind;
        if (!answer || (kind !== undefined && kind !== 'owner')) return 403;
        return undefined;
      }
      return 403;
    } catch {
      return 403;
    }
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function apply(ctx: any, config: AbapDiffPluginConfig = {}): void {
  const dshHomeDir = resolveDshHomeDir();
  const configuredDir = valueOf(config.dataDir);
  const dataDir =
    typeof configuredDir === 'string' && configuredDir.trim().length > 0
      ? configuredDir.trim()
      : path.join(dshHomeDir, 'abap-diff');
  const mcpOpts = { dshHomeDir };
  const git = new ShadowGitRepo(path.join(dataDir, 'repo'));
  const readHostConfig = (): Partial<AbapDiffSettings> => {
    const out: Partial<AbapDiffSettings> = {};
    const autoStart = valueOf(config.autoStart);
    if (typeof autoStart === 'boolean') out.autoStart = autoStart;
    const maxSessions = valueOf(config.maxSessions);
    if (typeof maxSessions === 'number' && Number.isFinite(maxSessions)) out.maxSessions = maxSessions;
    const monitorMcp = valueOf(config.monitorMcp);
    if (typeof monitorMcp === 'boolean') out.monitorMcp = monitorMcp;
    const maxMcpEvents = valueOf(config.maxMcpEvents);
    if (typeof maxMcpEvents === 'number' && Number.isFinite(maxMcpEvents)) out.maxMcpEvents = maxMcpEvents;
    return out;
  };
  const store = new SessionStore(dataDir, git, { readHostConfig });

  void store.init().catch((err) => {
    ctx.logger?.error?.(`[abap-diff] init failed: ${err instanceof Error ? err.message : String(err)}`);
  });

  const admitRequest = createConnectionGate(ctx);

  // 1. Register HTTP API routes for DSH Web UI (protected by DSH connection admission gate)
  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'prefix',
        path: ROUTE_PREFIX,
        handler: createAbapDiffHttpHandler(store, {
          admitRequest,
          reconcileSession: (sessionId, opts) => reconcileSession(ctx, git, store, sessionId, opts),
          getLiveDriftDiff: (sessionId, filePath) => getLiveDriftDiff(ctx, git, store, sessionId, filePath),
          runQualityCheck: (sessionId, opts) => runSessionQualityChecks(ctx, git, store, sessionId, opts),
          getObjectImpact: (query) => getObjectImpact(ctx, query),
          searchSapObjects: (query) => searchSapObjects(ctx, query),
          readSapObjectSource: (query) => readSapObjectSource(ctx, query),
          listSapTransports: (query) => listSapTransports(ctx, query),
          getSapTransportDetail: (query) => getSapTransportDetail(ctx, query),
          listSapDumps: (query) => listSapDumps(ctx, query),
          getSapDumpDetail: (query) => getSapDumpDetail(ctx, query),
          listSapInactiveObjects: (query) => listSapInactiveObjects(ctx, query),
          getSapPackageInventory: (query) => getSapPackageInventory(ctx, query),
          getSapFunctionGroupMembers: (query) => getSapFunctionGroupMembers(ctx, query),
          probeServers: (serverName) => probeAllServers(ctx, store, serverName),
          getSapTableSchema: (query) => getSapTableSchema(ctx, query),
          getSapRelatedTables: (query) => getSapRelatedTables(ctx, query),
          searchSapTablesByFieldText: (query) => searchSapTablesByFieldText(ctx, query),
          probeSapValueAcrossTables: (query) => probeSapValueAcrossTables(ctx, query),
          investigateSapError: (query) => investigateSapError(ctx, query),
          getSapDiagContextOptions: (query) => getSapDiagContextOptions(ctx, query),
          getSapProgramTexts: (query) => getSapProgramTexts(ctx, query),
          getSapSandboxOptions: (query) => getSapSandboxOptions(ctx, query),
          cloneSapDocForSandbox: (query) => cloneSapDocForSandbox(ctx, query),
          inspectSapBapi: (query) => inspectSapBapi(ctx, query),
          getSapBapiTeStructure: (query) => getSapBapiTeStructure(ctx, query),
          hydrateSapBapiFromDoc: (input) => hydrateSapBapiFromDoc(ctx, input),
          verifySapBapi: (input) => verifySapBapi(ctx, store, input),
          traceSapAbapFlow: (input) => traceSapAbapFlow(ctx, input),
          diagnoseSapMissingDoc: (input) => diagnoseSapMissingDoc(ctx, input),
          traceSapFieldValue: (input) => traceSapFieldValue(ctx, input),
          enrichSapAbapFlowMetadata: (input) => enrichSapAbapFlowMetadata(ctx, input),
          listDshLlmModels: () => listDshLlmModels(ctx, mcpOpts),
          runDshAbapAiExplain: (req) => runDshAbapAiExplain(ctx, req, mcpOpts),
          runSapInterfaceXray: (input) => runSapInterfaceXray(ctx, input),
          pullSapInterfaceLogs: (input) => pullSapInterfaceLogs(ctx, input),
          runSapTrPreFlightRadar: (input) => runSapTrPreFlightRadar(ctx, input),
          getSapDocumentPanorama: (query) => getSapDocumentPanorama(ctx, query),
          querySapTableData: (query) => querySapTableData(ctx, query),
          compareSapTableData: (query) => compareSapTableData(ctx, query),
          listSapAppLogs: (query) => listSapAppLogs(ctx, query),
          listSapJobs: (query) => listSapJobs(ctx, query),
          readSapSpool: (query) => readSapSpool(ctx, query),
          describeSapFunction: (query) => describeSapFunction(ctx, query),
          executeSapFunction: (input) => executeSapFunction(ctx, store, input),
          listMcpConnections: () => listMcpConnections(store, mcpOpts),
          upsertMcpConnection: (input) => upsertMcpConnection(store, input, mcpOpts),
          toggleMcpConnection: (id, disabled) => toggleMcpConnectionDisabled(store, id, disabled, mcpOpts),
          deleteMcpConnection: (id) => deleteMcpConnection(store, id, mcpOpts),
          testMcpConnection: (input) => testSapConnectionReachability(input, mcpOpts),
        }),
      }),
    'abap-diff: http routes',
  );

  // 2. Attach read-only MCP tool & session lifecycle interceptors
  ctx.effect(() => attachAbapInterceptor(ctx, git, store), 'abap-diff: mcp interceptor');

  ctx.effect(
    () => () => {
      void store.flush();
    },
    'abap-diff: flush pending writes on dispose',
  );

  // 3. Optional /abap-diff slash command (only if commands service is mounted)
  ctx.effect(() => {
    const commands = ctx.get?.('commands');
    if (!commands || typeof commands.register !== 'function') return () => {};
    return commands.register({
      name: 'abap-diff',
      description: '控制 ABAP 变更追踪与 MCP 行为监控：start | stop | status | auto | monitor | mcp | inactive | sync | check | report | gc',
      input: { hint: '[start | stop | status | auto on|off | monitor on|off | mcp | inactive | sync | check | report | gc]' },
      handler: async ({ rawInput }: { rawInput: string }) => {
        const sub = rawInput.trim().toLowerCase() || 'status';
        if (sub === 'start') {
          const s = await store.startSession();
          return {
            kind: 'success',
            text: `已启动 ABAP 变更追踪 (${s.title})，可在左侧「SAP Lens」面板查看实时对比。`,
          };
        }
        if (sub === 'stop') {
          const stopped = await store.stopSession();
          if (!stopped) {
            return { kind: 'success', text: '当前未在追踪中。' };
          }
          const add = stopped.files.reduce((n, f) => n + f.additions, 0);
          const del = stopped.files.reduce((n, f) => n + f.deletions, 0);
          return {
            kind: 'success',
            text: `已停止追踪 (${stopped.title})：共变更 ${stopped.files.length} 个对象 (+${add} / -${del})，本地仓库：${git.repoDir}`,
          };
        }
        if (sub === 'auto on' || sub === 'auto off' || sub === 'auto') {
          const nextAuto = sub === 'auto' ? !store.getSettings().autoStart : sub === 'auto on';
          const updated = await store.updateSettings({ autoStart: nextAuto });
          return {
            kind: 'success',
            text: `ABAP 自动追踪已${updated.autoStart ? '开启' : '关闭'}。`,
          };
        }
        if (sub === 'monitor on' || sub === 'monitor off' || sub === 'monitor') {
          const nextMon = sub === 'monitor' ? !store.getSettings().monitorMcp : sub === 'monitor on';
          const updated = await store.updateSettings({ monitorMcp: nextMon });
          return {
            kind: 'success',
            text: `MCP 行为监控已${updated.monitorMcp ? '开启' : '关闭'}。`,
          };
        }
        if (sub === 'mcp') {
          const events = await store.listMcpEvents({ limit: 10 });
          if (events.length === 0) {
            return { kind: 'success', text: '暂无 MCP 行为监控记录。' };
          }
          const lines = events.map((ev) => {
            const dur = ev.durationMs !== undefined ? ` (${ev.durationMs}ms)` : '';
            return `- [${ev.status}] ${ev.serverName}/${ev.rawToolName}：${ev.purpose}${dur}`;
          });
          return {
            kind: 'success',
            text: `最近 ${events.length} 条 MCP 调用：\n${lines.join('\n')}`,
          };
        }
        if (sub === 'inactive') {
          const state = await store.getStateSummary();
          const sid = state.activeSessionId ?? (await store.listSessions())[0]?.id;
          const sess = sid ? await store.getSession(sid) : null;
          const inactive = sess?.files.filter((f) => f.active === false) ?? [];
          if (inactive.length === 0) {
            return { kind: 'success', text: '当前会话没有未激活的 ABAP 对象。' };
          }
          return {
            kind: 'success',
            text: `共有 ${inactive.length} 个未激活对象：\n${inactive
              .map((f) => `- [${f.serverName}] ${f.objectType} ${f.objectName}${f.includeType ? ` (${f.includeType})` : ''}`)
              .join('\n')}`,
          };
        }
        if (sub === 'report') {
          const state = await store.getStateSummary();
          const sid = state.activeSessionId ?? (await store.listSessions())[0]?.id;
          if (!sid) return { kind: 'success', text: '暂无可导出的追踪会话。' };
          const exp = await store.buildSessionExport(sid, 'markdown');
          return {
            kind: 'success',
            text: exp ? exp.content.slice(0, 3500) : '未找到会话内容。',
          };
        }
        if (sub === 'sync' || sub === 'reconcile') {
          const state = await store.getStateSummary();
          const sid = state.activeSessionId ?? (await store.listSessions())[0]?.id;
          if (!sid) return { kind: 'success', text: '暂无可对账的追踪会话。' };
          const res = await reconcileSession(ctx, git, store, sid, {});
          if (!res) return { kind: 'success', text: '未找到追踪会话。' };
          const s = res.summary;
          return {
            kind: 'success',
            text: `SAP 只读对账完成：检查 ${s.driftChecked} 个对象，更新激活 ${s.activatedUpdated} 个（反向未激活 ${s.deactivatedUpdated} 个），发现源码漂移 ${s.driftedCount} 个。`,
          };
        }
        if (sub === 'check' || sub.startsWith('check ')) {
          const arg = sub.slice('check'.length).trim();
          const kinds: Array<'syntax' | 'atc' | 'unitTest'> =
            arg === 'syntax'
              ? ['syntax']
              : arg === 'atc'
                ? ['atc']
                : arg === 'ut' || arg === 'unit' || arg === 'unittest'
                  ? ['unitTest']
                  : ['syntax', 'atc', 'unitTest'];
          const state = await store.getStateSummary();
          const sid = state.activeSessionId ?? (await store.listSessions())[0]?.id;
          if (!sid) return { kind: 'success', text: '暂无可质检的追踪会话。' };
          const res = await runSessionQualityChecks(ctx, git, store, sid, { kinds });
          if (!res) return { kind: 'success', text: '未找到追踪会话。' };
          const s = res.summary;
          return {
            kind: 'success',
            text: `ABAP 只读质检完成（${s.kinds.join('/')}）：共检查 ${s.checkedCount} 项（通过 ${s.passedCount}，告警 ${s.warnCount}，失败 ${s.failCount}，跳过 ${s.skippedCount}）。`,
          };
        }
        if (sub === 'gc') {
          const res = await store.runRepoGc();
          return {
            kind: 'success',
            text: `本地影子仓库压缩完成：${Math.round(res.beforeBytes / 1024)} KB → ${Math.round(res.afterBytes / 1024)} KB（共 ${res.stats.commitsCount} 次提交）。`,
          };
        }
        const state = await store.getStateSummary();
        const autoLabel = state.settings.autoStart ? '自动追踪: 开' : '自动追踪: 关';
        const monLabel = state.settings.monitorMcp ? `MCP监控: 开(${state.mcpEventsCount})` : 'MCP监控: 关';
        if (!state.recording || !state.activeSummary) {
          return {
            kind: 'success',
            text: `ABAP 追踪当前未启动（${autoLabel} · ${monLabel}）。输入 /abap-diff start 或 /abap-diff auto on 开启。`,
          };
        }
        return {
          kind: 'success',
          text: `ABAP 追踪进行中（${autoLabel} · ${monLabel}）：已记录 ${state.activeSummary.turnsCount} 轮对话、${state.activeSummary.filesCount} 个对象 (+${state.activeSummary.additions} / -${state.activeSummary.deletions}，未激活 ${state.activeSummary.inactiveCount})。`,
        };
      },
    });
  }, 'abap-diff: slash command');
}
