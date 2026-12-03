import type { IncomingMessage } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { attachAbapInterceptor } from './interceptor.ts';
import { createAbapDiffHttpHandler, ROUTE_PREFIX, type AdmissionGate } from './routes.ts';
import { SessionStore } from './session-store.ts';
import { ShadowGitRepo } from './shadow-git.ts';

export const name = 'abap-diff';
export const inject = ['webServer', 'tools'];

export interface AbapDiffPluginConfig {
  dataDir?: string;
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
  const dataDir = config.dataDir?.trim() || path.join(resolveDshHomeDir(), 'abap-diff');
  const git = new ShadowGitRepo(path.join(dataDir, 'repo'));
  const store = new SessionStore(dataDir, git);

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
        handler: createAbapDiffHttpHandler(store, { admitRequest }),
      }),
    'abap-diff: http routes',
  );

  // 2. Attach read-only MCP tool & session lifecycle interceptors
  ctx.effect(() => attachAbapInterceptor(ctx, git, store), 'abap-diff: mcp interceptor');

  // 3. Optional /abap-diff slash command (only if commands service is mounted)
  ctx.effect(() => {
    const commands = ctx.get?.('commands');
    if (!commands || typeof commands.register !== 'function') return () => {};
    return commands.register({
      name: 'abap-diff',
      description: '控制 ABAP 代码变更追踪：start / stop / status',
      input: { hint: '[start | stop | status]' },
      handler: async ({ rawInput }: { rawInput: string }) => {
        const sub = rawInput.trim().toLowerCase() || 'status';
        if (sub === 'start') {
          const s = await store.startSession();
          return {
            kind: 'success',
            text: `已启动 ABAP 变更追踪 (${s.title})，可在左侧「ABAP Diff」面板查看实时对比。`,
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
        const state = await store.getStateSummary();
        if (!state.recording || !state.activeSummary) {
          return {
            kind: 'success',
            text: `ABAP 追踪当前未启动。输入 /abap-diff start 或在界面顶部点击「开启追踪」。`,
          };
        }
        return {
          kind: 'success',
          text: `ABAP 追踪进行中：已记录 ${state.activeSummary.turnsCount} 轮对话、${state.activeSummary.filesCount} 个对象 (+${state.activeSummary.additions} / -${state.activeSummary.deletions})。`,
        };
      },
    });
  }, 'abap-diff: slash command');
}
