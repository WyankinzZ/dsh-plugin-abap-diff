import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { attachAbapInterceptor } from '../host/interceptor.ts';
import { createAbapDiffHttpHandler, ROUTE_PREFIX, type AdmissionGate } from '../host/routes.ts';
import {
  pullSapInterfaceLogs,
  runSapInterfaceXray,
  runSapTrPreFlightRadar,
} from '../host/sap-advanced-diagnostics.ts';
import {
  getStandaloneLlmConfigStatus,
  listStandaloneLlmModels,
  runDirectOpenAiAbapExplain,
  saveStandaloneLlmConfig,
} from '../host/standalone-llm-bridge.ts';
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
} from '../host/sap-business.ts';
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
} from '../host/sap-explorer.ts';
import { runSessionQualityChecks } from '../host/sap-quality-runner.ts';
import { getLiveDriftDiff, reconcileSession } from '../host/sap-reconcile.ts';
import { probeAllServers } from '../host/sap-system-info.ts';
import { SessionStore } from '../host/session-store.ts';
import { ShadowGitRepo } from '../host/shadow-git.ts';
import type {
  ProxyToolCallResult,
  ProxyToolDefinition,
  SapLensPlatformInfo,
  SapLensRuntimeMode,
} from '../shared/types.ts';
import {
  executeSapLensSuperTool,
  isSapLensSuperTool,
  SAP_LENS_SUPER_TOOLS,
} from './lens-mcp-tools.ts';
import { StandaloneMcpRuntime } from './mcp-stdio-pool.ts';
import {
  buildAgentMcpSnippets,
  deleteUniversalConnection,
  ensureUniversalServersInitialized,
  importDetectedServersIntoUniversal,
  listUniversalConnections,
  readUniversalServersRaw,
  resolveDaemonStatePath,
  resolveSapLensHomeDir,
  resolveUniversalServersPath,
  scanLocalAgentSapServers,
  testUniversalConnectionReachability,
  toggleUniversalConnection,
  upsertUniversalConnection,
  type UniversalConfigOptions,
} from './universal-config.ts';

export const SAP_LENS_VERSION = '0.4.8';

export interface StandaloneCoreOptions {
  homeDir?: string;
  dataDir?: string;
  configPath?: string;
  cliEntryPath?: string;
  mode?: SapLensRuntimeMode;
  warmUpMcp?: boolean;
}

export interface StandaloneServerOptions extends StandaloneCoreOptions {
  host?: string;
  port?: number;
  token?: string;
  writeDaemonFile?: boolean;
  staticAssetsDir?: string;
}

export interface DaemonStateFile {
  pid: number;
  port: number;
  url: string;
  token: string;
  mode: SapLensRuntimeMode;
  startedAt: string;
}

export interface StandaloneCoreInstance {
  homeDir: string;
  dataDir: string;
  configOpts: UniversalConfigOptions;
  git: ShadowGitRepo;
  store: SessionStore;
  runtime: StandaloneMcpRuntime;
  listProxyTools: (query: { serverName?: string; includeLensTools?: boolean }) => Promise<ProxyToolDefinition[]>;
  callProxyTool: (input: {
    serverName?: string;
    toolName: string;
    args?: Record<string, unknown>;
    sessionId?: string;
    clientName?: string;
  }) => Promise<ProxyToolCallResult>;
  dispose: () => Promise<void>;
}

export interface StandaloneServerHandle {
  url: string;
  port: number;
  token: string;
  core: StandaloneCoreInstance;
  server: http.Server;
  close: () => Promise<void>;
}

function defaultCliPath(): string {
  try {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const candidateLib = path.resolve(here, '..', '..', 'lib', 'standalone-cli.js');
    if (existsSync(candidateLib)) return candidateLib;
    const siblingCli = path.resolve(here, 'standalone-cli.js');
    if (existsSync(siblingCli)) return siblingCli;
  } catch {
    // ignore
  }
  return path.resolve(process.cwd(), 'lib', 'standalone-cli.js');
}

function resolveStaticDirs(customDir?: string): { clientBundlePath: string; assetsDir: string } {
  const candidates: string[] = [];
  if (customDir) candidates.push(path.resolve(customDir));
  try {
    const here = path.dirname(fileURLToPath(import.meta.url));
    candidates.push(here);
    candidates.push(path.resolve(here, '..'));
    candidates.push(path.resolve(here, '..', '..'));
  } catch {
    // ignore
  }
  candidates.push(process.cwd());

  let clientBundlePath = '';
  let assetsDir = '';
  for (const base of candidates) {
    if (!clientBundlePath) {
      const p1 = path.join(base, 'standalone-client.js');
      const p2 = path.join(base, 'lib', 'standalone-client.js');
      if (existsSync(p1)) clientBundlePath = p1;
      else if (existsSync(p2)) clientBundlePath = p2;
    }
    if (!assetsDir) {
      const a1 = path.join(base, 'assets');
      if (existsSync(a1)) assetsDir = a1;
    }
  }
  return { clientBundlePath, assetsDir };
}

function safeTokenMatch(actual: string, expected: string): boolean {
  if (!actual || !expected) return false;
  const a = Buffer.from(actual, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Boots the platform-agnostic SAP Lens core (ShadowGit + SessionStore + StandaloneMcpRuntime +
 * AbapInterceptor). Used by both the Standalone HTTP Server and Embedded MCP Proxy fallback.
 */
export async function createStandaloneCore(
  opts: StandaloneCoreOptions = {},
): Promise<StandaloneCoreInstance> {
  const homeDir = resolveSapLensHomeDir(opts.homeDir);
  const dataDir = opts.dataDir ? path.resolve(opts.dataDir) : path.join(homeDir, 'data');
  const configOpts: UniversalConfigOptions = {
    homeDir,
    configPath: opts.configPath,
    cliEntryPath: opts.cliEntryPath || defaultCliPath(),
    ...(opts.mode === 'antigravity' ? { preferSource: 'antigravity' as const } : {}),
  };

  await fs.mkdir(dataDir, { recursive: true });
  const git = new ShadowGitRepo(path.join(dataDir, 'repo'));
  const store = new SessionStore(dataDir, git, {
    readHostConfig: () => ({ autoStart: true, monitorMcp: true }),
  });
  await store.init();

  const runtime = new StandaloneMcpRuntime();
  const detachInterceptor = attachAbapInterceptor(runtime.ctx, git, store);

  const initRes = await ensureUniversalServersInitialized(configOpts);
  runtime.reloadServers(initRes.servers, { warmUp: opts.warmUpMcp !== false });
  const enabledNames = initRes.servers.filter((s) => !s.disabled).map((s) => s.serverName);
  if (enabledNames.length > 0) {
    store.registerDetectedServers(enabledNames);
  }

  const listProxyTools = async (query: {
    serverName?: string;
    includeLensTools?: boolean;
  }): Promise<ProxyToolDefinition[]> => {
    const out: ProxyToolDefinition[] = [];
    if (query.serverName) {
      const tools = await runtime.ensureServerConnected(query.serverName);
      out.push(...tools);
    } else {
      await Promise.race([
        runtime.ensureAllConnected(),
        new Promise<void>((resolve) => {
          const t = setTimeout(resolve, 2500);
          t.unref?.();
        }),
      ]);
      for (const tool of runtime.tools.getAll()) {
        out.push({
          name: `${tool.serverName}__${tool.rawName}`,
          description: `[${tool.serverName}] ${tool.description || tool.rawName}`,
          inputSchema: tool.inputSchema ?? { type: 'object', additionalProperties: true },
        });
      }
    }
    if (query.includeLensTools) {
      out.push(...SAP_LENS_SUPER_TOOLS);
    }
    return out;
  };

  const callProxyTool = async (input: {
    serverName?: string;
    toolName: string;
    args?: Record<string, unknown>;
    sessionId?: string;
    clientName?: string;
  }): Promise<ProxyToolCallResult> => {
    const args = input.args ?? {};
    if (isSapLensSuperTool(input.toolName)) {
      const targetSrv = String(args.serverName ?? input.serverName ?? '').trim();
      if (targetSrv) {
        await runtime.ensureServerConnected(targetSrv).catch(() => {});
      }
      return executeSapLensSuperTool(
        runtime.ctx,
        input.toolName,
        {
          ...args,
          ...(targetSrv ? { serverName: targetSrv } : {}),
        },
        { homeDir, cliEntryPath: configOpts.cliEntryPath },
      );
    }

    let resolvedServer = input.serverName?.trim();
    let resolvedTool = input.toolName.trim();
    if (!resolvedServer) {
      const sepIdx = resolvedTool.indexOf('__');
      if (sepIdx > 0) {
        resolvedServer = resolvedTool.slice(0, sepIdx);
        resolvedTool = resolvedTool.slice(sepIdx + 2);
      }
    }
    if (!resolvedServer) {
      const configured = runtime.getConfiguredServerNames();
      if (configured.length === 1) {
        resolvedServer = configured[0];
      } else {
        return {
          isError: true,
          content: [{ type: 'text', text: `请指定目标 SAP 服务器或使用 <serverName>__<toolName> 格式（当前可用：${configured.join(', ') || '无'}）` }],
        };
      }
    }

    return runtime.executeInterceptedTool(resolvedServer, resolvedTool, args, {
      sessionId: input.sessionId,
      clientName: input.clientName,
    });
  };

  const dispose = async () => {
    detachInterceptor();
    runtime.dispose();
    await store.flush();
  };

  return {
    homeDir,
    dataDir,
    configOpts,
    git,
    store,
    runtime,
    listProxyTools,
    callProxyTool,
    dispose,
  };
}

function buildStandaloneHtml(opts: {
  apiBase: string;
  token: string;
  mode: SapLensRuntimeMode;
}): string {
  const safeApiBase = JSON.stringify(opts.apiBase);
  const safeToken = JSON.stringify(opts.token);
  const safeMode = JSON.stringify(opts.mode);
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>SAP Lens</title>
  <link rel="icon" href="/assets/icon.svg" type="image/svg+xml" />
  <style>
    html, body, #sap-lens-root {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #ffffff;
      color: #111827;
    }
    html[data-theme="dark"], html[data-theme="dark"] body, html[data-theme="dark"] #sap-lens-root {
      background: #14171c;
      color: #e6edf3;
    }
  </style>
  <script>
    window.__SAP_LENS_API_BASE__ = ${safeApiBase};
    window.__SAP_LENS_TOKEN__ = ${safeToken};
    window.__SAP_LENS_MODE__ = ${safeMode};
  </script>
</head>
<body>
  <div id="sap-lens-root"></div>
  <script src="/assets/standalone-client.js"></script>
</body>
</html>`;
}

function isAllowedOrigin(origin: string | undefined, port: number): boolean {
  if (!origin) return true;
  if (origin === `http://127.0.0.1:${port}` || origin === `http://localhost:${port}`) return true;
  if (origin.startsWith('vscode-webview://')) return true;
  return false;
}

export interface StandaloneApiHandlerOptions {
  admitRequest: AdmissionGate;
  mode?: SapLensRuntimeMode;
  getDaemonUrl?: () => string;
  warmUpOnMutation?: boolean;
  listLlmModelsOverride?: () => Promise<import('../shared/types.ts').DshLlmModelsResponse>;
  runAbapAiExplainOverride?: (
    req: import('../shared/types.ts').AbapAiExplainRequest,
  ) => Promise<import('../shared/types.ts').AbapAiExplainResult>;
}

/**
 * Creates the full SAP Lens HTTP route handler wired against a `StandaloneCoreInstance`.
 * Reused by both the local loopback HTTP server and the in-memory Antigravity MCP App bridge.
 */
export function createStandaloneApiHandler(
  core: StandaloneCoreInstance,
  opts: StandaloneApiHandlerOptions,
) {
  const mode: SapLensRuntimeMode = opts.mode ?? 'standalone';
  const warmUpOnMutation = opts.warmUpOnMutation !== false;
  const ctx = core.runtime.ctx;
  const { git, store, runtime, configOpts } = core;

  const getPlatformInfo = async (): Promise<SapLensPlatformInfo> => {
    const rawServers = await readUniversalServersRaw(configOpts);
    const scan = await scanLocalAgentSapServers({ preferSource: configOpts.preferSource });
    const cliEntry = configOpts.cliEntryPath || defaultCliPath();
    return {
      runtimeMode: mode,
      version: SAP_LENS_VERSION,
      hotReloadSupported: true,
      daemonUrl: opts.getDaemonUrl ? opts.getDaemonUrl() : '',
      dataDir: core.dataDir,
      configPath: resolveUniversalServersPath(configOpts),
      detectedSources: scan.sources,
      agentSnippets: buildAgentMcpSnippets(rawServers, cliEntry),
    };
  };

  return createAbapDiffHttpHandler(store, {
    admitRequest: opts.admitRequest,
    reconcileSession: (sessionId, o) => reconcileSession(ctx, git, store, sessionId, o),
    getLiveDriftDiff: (sessionId, filePath) => getLiveDriftDiff(ctx, git, store, sessionId, filePath),
    runQualityCheck: (sessionId, o) => runSessionQualityChecks(ctx, git, store, sessionId, o),
    getObjectImpact: (q) => getObjectImpact(ctx, q),
    searchSapObjects: (q) => searchSapObjects(ctx, q),
    readSapObjectSource: (q) => readSapObjectSource(ctx, q),
    listSapTransports: (q) => listSapTransports(ctx, q),
    getSapTransportDetail: (q) => getSapTransportDetail(ctx, q),
    listSapDumps: (q) => listSapDumps(ctx, q),
    getSapDumpDetail: (q) => getSapDumpDetail(ctx, q),
    listSapInactiveObjects: (q) => listSapInactiveObjects(ctx, q),
    getSapPackageInventory: (q) => getSapPackageInventory(ctx, q),
    getSapFunctionGroupMembers: (q) => getSapFunctionGroupMembers(ctx, q),
    probeServers: (srv) => probeAllServers(ctx, store, srv),
    getSapTableSchema: (q) => getSapTableSchema(ctx, q),
    getSapRelatedTables: (q) => getSapRelatedTables(ctx, q),
    searchSapTablesByFieldText: (q) => searchSapTablesByFieldText(ctx, q),
    probeSapValueAcrossTables: (q) => probeSapValueAcrossTables(ctx, q),
    investigateSapError: (q) => investigateSapError(ctx, q),
    getSapDiagContextOptions: (q) => getSapDiagContextOptions(ctx, q),
    getSapProgramTexts: (q) => getSapProgramTexts(ctx, q),
    getSapSandboxOptions: (q) => getSapSandboxOptions(ctx, q),
    cloneSapDocForSandbox: (q) => cloneSapDocForSandbox(ctx, q),
    inspectSapBapi: (q) => inspectSapBapi(ctx, q),
    getSapBapiTeStructure: (q) => getSapBapiTeStructure(ctx, q),
    hydrateSapBapiFromDoc: (i) => hydrateSapBapiFromDoc(ctx, i),
    verifySapBapi: (i) => verifySapBapi(ctx, store, i),
    traceSapAbapFlow: (i) => traceSapAbapFlow(ctx, i),
    diagnoseSapMissingDoc: (i) => diagnoseSapMissingDoc(ctx, i),
    traceSapFieldValue: (i) => traceSapFieldValue(ctx, i),
    enrichSapAbapFlowMetadata: (i) => enrichSapAbapFlowMetadata(ctx, i),
    listDshLlmModels: opts.listLlmModelsOverride
      ? opts.listLlmModelsOverride
      : () =>
          listStandaloneLlmModels({
            dataDir: core.homeDir,
            includeAntigravity: mode === 'antigravity',
          }),
    runDshAbapAiExplain: opts.runAbapAiExplainOverride
      ? opts.runAbapAiExplainOverride
      : (req) => runDirectOpenAiAbapExplain(core.homeDir, req),
    getLlmConfig: () => getStandaloneLlmConfigStatus(core.homeDir),
    saveLlmConfig: (input) => saveStandaloneLlmConfig(core.homeDir, input),
    runSapInterfaceXray: (i) => runSapInterfaceXray(ctx, i),
    pullSapInterfaceLogs: (i) => pullSapInterfaceLogs(ctx, i),
    runSapTrPreFlightRadar: (i) => runSapTrPreFlightRadar(ctx, i),
    getSapDocumentPanorama: (q) => getSapDocumentPanorama(ctx, q),
    querySapTableData: (q) => querySapTableData(ctx, q),
    compareSapTableData: (q) => compareSapTableData(ctx, q),
    listSapAppLogs: (q) => listSapAppLogs(ctx, q),
    listSapJobs: (q) => listSapJobs(ctx, q),
    readSapSpool: (q) => readSapSpool(ctx, q),
    describeSapFunction: (q) => describeSapFunction(ctx, q),
    executeSapFunction: (i) => executeSapFunction(ctx, store, i),
    listMcpConnections: () =>
      listUniversalConnections(store, configOpts, runtime.getConnectedServerNames()),
    upsertMcpConnection: async (input) => {
      const { list, rawServers } = await upsertUniversalConnection(
        store,
        input,
        configOpts,
        runtime.getConnectedServerNames(),
      );
      runtime.reloadServers(rawServers, { warmUp: warmUpOnMutation });
      store.registerDetectedServers(rawServers.filter((s) => !s.disabled).map((s) => s.serverName));
      return list;
    },
    toggleMcpConnection: async (id, disabled) => {
      const { list, rawServers } = await toggleUniversalConnection(
        store,
        id,
        disabled,
        configOpts,
        runtime.getConnectedServerNames(),
      );
      runtime.reloadServers(rawServers, { warmUp: warmUpOnMutation });
      return list;
    },
    deleteMcpConnection: async (id) => {
      const { list, rawServers } = await deleteUniversalConnection(
        store,
        id,
        configOpts,
        runtime.getConnectedServerNames(),
      );
      runtime.reloadServers(rawServers, { warmUp: warmUpOnMutation });
      return list;
    },
    testMcpConnection: (input) => testUniversalConnectionReachability(input, configOpts),
    getPlatformInfo,
    importDetectedMcpConnections: async () => {
      const { result, rawServers } = await importDetectedServersIntoUniversal(
        store,
        configOpts,
        runtime.getConnectedServerNames(),
      );
      if (result.imported > 0) {
        runtime.reloadServers(rawServers, { warmUp: warmUpOnMutation });
        store.registerDetectedServers(rawServers.filter((s) => !s.disabled).map((s) => s.serverName));
      }
      return result;
    },
    listProxyTools: core.listProxyTools,
    callProxyTool: core.callProxyTool,
  });
}

/**
 * Starts the local loopback SAP Lens HTTP server (serves full React UI + all SAP APIs +
 * Universal MCP Proxy bridge). Binds strictly to 127.0.0.1 with per-process bearer token auth.
 */
export async function startStandaloneServer(
  opts: StandaloneServerOptions = {},
): Promise<StandaloneServerHandle> {
  const mode: SapLensRuntimeMode = opts.mode ?? 'standalone';
  const host = opts.host ?? '127.0.0.1';
  const requestedPort = opts.port ?? 4390;
  const token = opts.token?.trim() || randomBytes(24).toString('hex');
  const core = await createStandaloneCore({ ...opts, mode });
  const { clientBundlePath, assetsDir } = resolveStaticDirs(opts.staticAssetsDir);

  let boundPort = requestedPort;

  const admitRequest = (req: IncomingMessage): number | undefined => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    if (!isAllowedOrigin(origin, boundPort)) return 403;

    const headerTok = typeof req.headers['x-sap-lens-token'] === 'string' ? req.headers['x-sap-lens-token'].trim() : '';
    const url = new URL(req.url ?? '/', `http://${host}:${boundPort}`);
    const queryTok = url.searchParams.get('token')?.trim() || '';
    const cookieHeader = typeof req.headers.cookie === 'string' ? req.headers.cookie : '';
    const cookieMatch = /(?:^|;\s*)sap_lens_token=([^;]+)/.exec(cookieHeader);
    const cookieTok = cookieMatch ? decodeURIComponent(cookieMatch[1]) : '';

    if (
      safeTokenMatch(headerTok, token) ||
      safeTokenMatch(queryTok, token) ||
      safeTokenMatch(cookieTok, token)
    ) {
      return undefined;
    }
    return 401;
  };

  const apiHandler = createStandaloneApiHandler(core, {
    admitRequest,
    mode,
    getDaemonUrl: () => `http://${host}:${boundPort}`,
    warmUpOnMutation: true,
  });

  const server = http.createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    if (origin && isAllowedOrigin(origin, boundPort)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Sap-Lens-Token');
      res.setHeader('Vary', 'Origin');
    }

    if ((req.method ?? 'GET').toUpperCase() === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url ?? '/', `http://${host}:${boundPort}`);

    // 1. API Routes (/dsh-abap-diff/*)
    if (url.pathname.startsWith(ROUTE_PREFIX)) {
      await apiHandler(req, res);
      return;
    }

    // 2. Static Client JS & Icons
    if (url.pathname === '/assets/standalone-client.js') {
      if (!clientBundlePath || !existsSync(clientBundlePath)) {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('standalone-client.js not built. Run npm run build first.');
        return;
      }
      const js = await fs.readFile(clientBundlePath);
      res.writeHead(200, {
        'content-type': 'application/javascript; charset=utf-8',
        'cache-control': 'no-cache',
      });
      res.end(js);
      return;
    }

    if (url.pathname === '/assets/icon.svg' || url.pathname === '/assets/icon.png') {
      const file = path.basename(url.pathname);
      const target = assetsDir ? path.join(assetsDir, file) : '';
      if (target && existsSync(target)) {
        const data = await fs.readFile(target);
        res.writeHead(200, {
          'content-type': file.endsWith('.svg') ? 'image/svg+xml' : 'image/png',
          'cache-control': 'public, max-age=3600',
        });
        res.end(data);
        return;
      }
      res.writeHead(404);
      res.end();
      return;
    }

    // 3. Standalone SPA Shell (/)
    if (url.pathname === '/' || url.pathname === '/index.html') {
      const html = buildStandaloneHtml({
        apiBase: ROUTE_PREFIX,
        token,
        mode,
      });
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'set-cookie': `sap_lens_token=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict`,
      });
      res.end(html);
      return;
    }

    res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: `Not found: ${url.pathname}` }));
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(requestedPort, host, () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  const addr = server.address() as AddressInfo;
  boundPort = addr.port;
  const baseUrl = `http://${host}:${boundPort}`;

  const daemonFile = resolveDaemonStatePath(opts.homeDir);
  if (opts.writeDaemonFile !== false) {
    const state: DaemonStateFile = {
      pid: process.pid,
      port: boundPort,
      url: baseUrl,
      token,
      mode,
      startedAt: new Date().toISOString(),
    };
    await fs.mkdir(path.dirname(daemonFile), { recursive: true });
    await fs.writeFile(daemonFile, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
    if (process.platform !== 'win32') {
      await fs.chmod(daemonFile, 0o600).catch(() => {});
    }
  }

  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    if (opts.writeDaemonFile !== false) {
      try {
        const raw = await fs.readFile(daemonFile, 'utf8');
        const parsed = JSON.parse(raw) as Partial<DaemonStateFile>;
        if (parsed.pid === process.pid) {
          await fs.unlink(daemonFile).catch(() => {});
        }
      } catch {
        // ignore
      }
    }
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    await core.dispose();
  };

  return {
    url: baseUrl,
    port: boundPort,
    token,
    core,
    server,
    close,
  };
}
