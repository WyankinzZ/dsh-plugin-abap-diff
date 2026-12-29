import type { IncomingMessage, ServerResponse } from 'node:http';
import type {
  AbapAiExplainRequest,
  AbapAiExplainResult,
  AbapFieldValueTraceResult,
  AbapFlowTraceResult,
  AbapMissingDocDiagnosisResult,
  DiffDetailResponse,
  DshLlmModelsResponse,
  McpConnectionsImportResult,
  McpConnectionsListResult,
  McpConnectionTestResult,
  McpServerUpsertInput,
  ProxyToolCallResult,
  ProxyToolDefinition,
  QualityCheckKind,
  QualityRunSummary,
  ReconcileSummary,
  SapAppLogEntry,
  SapBapiExtensionEntry,
  SapBapiHydrateResult,
  SapBapiHydrateSpec,
  SapBapiInspectResult,
  SapBapiTeStructResult,
  SapBapiVerifyResult,
  SapDiagContextOptions,
  SapDocPanoramaResult,
  SapDocPanoramaType,
  SapDumpDetail,
  SapDumpSummary,
  SapErrorDetectiveResult,
  SapFlowEnrichResult,
  SapFunctionDescribeResult,
  SapFunctionExecuteResult,
  SapFunctionGroupMembers,
  SapInactiveItem,
  SapInterfaceLogPullResult,
  SapInterfaceXrayResult,
  SapJobItem,
  SapJoinClauseInput,
  SapLensLlmConfigInput,
  SapLensLlmConfigStatus,
  SapLensPlatformInfo,
  SapPackageInventory,
  SapProgramTextPool,
  SapRelatedTablesResult,
  SapReverseTableSearchResult,
  SapSandboxCloneResult,
  SapSandboxMasterOptions,
  SapSearchHit,
  SapSourceResponse,
  SapSystemInfoSnapshot,
  SapTableCompareResult,
  SapTableQueryResult,
  SapTableSchema,
  SapTransportDetail,
  SapTransportItem,
  SapTrRadarResult,
  SapValueProbeResult,
  ServerProfile,
  TrackingSession,
} from '../shared/types.ts';
import type {
  ObjectImpactQuery,
  ObjectImpactResult,
  SapDumpsQuery,
  SapSearchQuery,
  SapSourceQuery,
  SapTransportQuery,
} from './sap-explorer.ts';
import type { QualityRunOptions } from './sap-quality-runner.ts';
import type { ReconcileOptions } from './sap-reconcile.ts';
import { normalizeServerProfiles, type SessionStore } from './session-store.ts';

export const ROUTE_PREFIX = '/dsh-abap-diff';
const MAX_BODY_BYTES = 1024 * 1024;
const COMMIT_HASH_RE = /^[0-9a-f]{7,40}$/i;
const SAFE_SERVER_RE = /^[A-Za-z0-9_.-]+$/;

export type AdmissionGate = (req: IncomingMessage) => number | undefined;

export interface AbapDiffHttpHandlerOptions {
  admitRequest?: AdmissionGate;
  reconcileSession?: (
    sessionId: string,
    options: ReconcileOptions,
  ) => Promise<{ summary: ReconcileSummary; session: TrackingSession } | null>;
  getLiveDriftDiff?: (sessionId: string, filePath: string) => Promise<DiffDetailResponse | null>;
  runQualityCheck?: (
    sessionId: string,
    options: QualityRunOptions,
  ) => Promise<{ summary: QualityRunSummary; session: TrackingSession } | null>;
  getObjectImpact?: (query: ObjectImpactQuery) => Promise<ObjectImpactResult>;
  searchSapObjects?: (query: SapSearchQuery) => Promise<SapSearchHit[]>;
  readSapObjectSource?: (query: SapSourceQuery) => Promise<SapSourceResponse>;
  listSapTransports?: (query: SapTransportQuery) => Promise<SapTransportItem[]>;
  getSapTransportDetail?: (query: { serverName: string; trkorr: string }) => Promise<SapTransportDetail>;
  listSapDumps?: (query: SapDumpsQuery) => Promise<SapDumpSummary[]>;
  getSapDumpDetail?: (query: { serverName: string; dumpId: string }) => Promise<SapDumpDetail>;
  listSapInactiveObjects?: (query: { serverName: string }) => Promise<SapInactiveItem[]>;
  getSapPackageInventory?: (query: { serverName: string; packageName: string }) => Promise<SapPackageInventory>;
  getSapFunctionGroupMembers?: (query: { serverName: string; functionGroup: string }) => Promise<SapFunctionGroupMembers>;
  probeServers?: (serverName?: string) => Promise<Record<string, SapSystemInfoSnapshot>>;
  getSapTableSchema?: (query: {
    serverName: string;
    tableName: string;
    forceRefresh?: boolean;
  }) => Promise<SapTableSchema>;
  getSapRelatedTables?: (query: { serverName: string; tableName: string; fieldName: string }) => Promise<SapRelatedTablesResult>;
  searchSapTablesByFieldText?: (query: {
    serverName: string;
    keyword: string;
    tablePrefix?: string;
    limit?: number;
  }) => Promise<SapReverseTableSearchResult>;
  probeSapValueAcrossTables?: (query: {
    serverName: string;
    value: string;
    tables?: string[];
  }) => Promise<SapValueProbeResult>;
  investigateSapError?: (query: {
    serverName: string;
    messageInput: string;
    docNumber?: string;
    companyCode?: string;
    plant?: string;
  }) => Promise<SapErrorDetectiveResult>;
  getSapDiagContextOptions?: (query: { serverName: string }) => Promise<SapDiagContextOptions>;
  getSapProgramTexts?: (query: {
    serverName: string;
    programName: string;
    masterProgram?: string;
    fieldRefs?: string[];
  }) => Promise<SapProgramTextPool>;
  getSapSandboxOptions?: (query: { serverName: string }) => Promise<SapSandboxMasterOptions>;
  cloneSapDocForSandbox?: (query: {
    serverName: string;
    kind: 'PO' | 'MAT' | 'PR';
    docNumber: string;
  }) => Promise<SapSandboxCloneResult>;
  inspectSapBapi?: (query: { serverName: string; functionName: string }) => Promise<SapBapiInspectResult>;
  getSapBapiTeStructure?: (query: { serverName: string; structureName: string }) => Promise<SapBapiTeStructResult>;
  hydrateSapBapiFromDoc?: (input: {
    serverName: string;
    functionName: string;
    docNumber: string;
    sourceKind?: SapBapiHydrateSpec['kind'];
  }) => Promise<SapBapiHydrateResult>;
  verifySapBapi?: (input: {
    serverName: string;
    functionName: string;
    params?: Record<string, unknown>;
    tables?: Record<string, Array<Record<string, unknown>>>;
    mode?: 'abap' | 'rfc' | 'debug_rfc';
    testRun?: boolean;
    commit?: boolean;
    verifyTable?: string;
    verifyWhere?: string;
    extensionEntries?: SapBapiExtensionEntry[];
  }) => Promise<SapBapiVerifyResult>;
  traceSapAbapFlow?: (input: {
    serverName: string;
    objectName: string;
    objectType?: string;
    sourceText: string;
    inputs?: Record<string, string>;
    entryUnitId?: string;
  }) => Promise<AbapFlowTraceResult>;
  diagnoseSapMissingDoc?: (input: {
    serverName: string;
    objectName?: string;
    sourceText: string;
    docValue: string;
    inputs?: Record<string, string>;
    baseTable?: string;
    keyField?: string;
  }) => Promise<AbapMissingDocDiagnosisResult>;
  traceSapFieldValue?: (input: {
    serverName: string;
    objectName?: string;
    sourceText: string;
    docValue: string;
    targetField: string;
    inputs?: Record<string, string>;
    baseTable?: string;
    keyField?: string;
  }) => Promise<AbapFieldValueTraceResult>;
  enrichSapAbapFlowMetadata?: (input: {
    serverName: string;
    tables?: string[];
    functions?: string[];
    messages?: Array<{ msgClass: string; msgNo: string }>;
    programName?: string;
    functionGroup?: string;
    textSymbols?: string[];
  }) => Promise<SapFlowEnrichResult>;
  listDshLlmModels?: () => Promise<DshLlmModelsResponse>;
  runDshAbapAiExplain?: (req: AbapAiExplainRequest) => Promise<AbapAiExplainResult>;
  getLlmConfig?: () => Promise<SapLensLlmConfigStatus>;
  saveLlmConfig?: (input: SapLensLlmConfigInput) => Promise<SapLensLlmConfigStatus>;
  runSapInterfaceXray?: (input: {
    serverName: string;
    functionName: string;
    payloadText: string;
  }) => Promise<SapInterfaceXrayResult>;
  pullSapInterfaceLogs?: (input: {
    serverName: string;
    logTableName: string;
    whereClause?: string;
    maxRows?: number;
  }) => Promise<SapInterfaceLogPullResult>;
  runSapTrPreFlightRadar?: (input: {
    sourceServer: string;
    targetServer?: string;
    trkorr: string;
  }) => Promise<SapTrRadarResult>;
  getSapDocumentPanorama?: (query: {
    serverName: string;
    docType: SapDocPanoramaType;
    docNumber: string;
    companyCode?: string;
    fiscalYear?: string;
  }) => Promise<SapDocPanoramaResult>;
  querySapTableData?: (query: {
    serverName: string;
    tableName?: string;
    joins?: SapJoinClauseInput[];
    sql?: string;
    whereClause?: string;
    fields?: string[];
    maxRows?: number;
  }) => Promise<SapTableQueryResult>;
  compareSapTableData?: (query: {
    serverA: string;
    serverB: string;
    tableName: string;
    whereClause?: string;
    fields?: string[];
    maxRows?: number;
  }) => Promise<SapTableCompareResult>;
  listSapAppLogs?: (query: {
    serverName: string;
    object?: string;
    subObject?: string;
    program?: string;
    user?: string;
    since?: string;
    maxResults?: number;
  }) => Promise<SapAppLogEntry[]>;
  listSapJobs?: (query: {
    serverName: string;
    program?: string;
    user?: string;
    status?: string;
    since?: string;
    maxResults?: number;
  }) => Promise<SapJobItem[]>;
  readSapSpool?: (query: { serverName: string; spoolNumber: string }) => Promise<{ spoolNumber: string; rawText: string }>;
  describeSapFunction?: (query: { serverName: string; functionName: string }) => Promise<SapFunctionDescribeResult>;
  executeSapFunction?: (input: {
    serverName: string;
    functionName: string;
    params?: Record<string, unknown>;
    tables?: Record<string, Array<Record<string, unknown>>>;
    mode?: 'rfc' | 'debug_rfc' | 'abap';
    testRun?: boolean;
    commit?: boolean;
  }) => Promise<SapFunctionExecuteResult>;
  listMcpConnections?: () => Promise<McpConnectionsListResult>;
  upsertMcpConnection?: (input: McpServerUpsertInput) => Promise<McpConnectionsListResult>;
  toggleMcpConnection?: (id: string, disabled: boolean) => Promise<McpConnectionsListResult>;
  deleteMcpConnection?: (id: string) => Promise<McpConnectionsListResult>;
  testMcpConnection?: (input: {
    id?: string;
    serverName?: string;
    sapUrl?: string;
    sapUser?: string;
    sapClient?: string;
    sapLanguage?: string;
    sapPassword?: string;
    sapInsecure?: boolean;
  }) => Promise<McpConnectionTestResult>;
  getPlatformInfo?: () => Promise<SapLensPlatformInfo>;
  importDetectedMcpConnections?: () => Promise<McpConnectionsImportResult>;
  listProxyTools?: (query: { serverName?: string; includeLensTools?: boolean }) => Promise<ProxyToolDefinition[]>;
  callProxyTool?: (input: {
    serverName?: string;
    toolName: string;
    args?: Record<string, unknown>;
    sessionId?: string;
    clientName?: string;
  }) => Promise<ProxyToolCallResult>;
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  if (res.destroyed || res.writableEnded) return;
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-cache, no-store',
  });
  res.end(body);
}

export function createAbapDiffHttpHandler(
  store: SessionStore,
  options: AbapDiffHttpHandlerOptions = {},
) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    try {
      // Fail closed unless the host admission gate explicitly admits the request.
      let rejection: number | undefined;
      if (typeof options.admitRequest !== 'function') {
        rejection = 403;
      } else {
        try {
          rejection = options.admitRequest(req);
        } catch {
          rejection = 403;
        }
      }
      if (typeof rejection === 'number') {
        const message =
          rejection === 401
            ? 'DSH login required'
            : rejection === 503
              ? 'DSH connection service unavailable'
              : 'Forbidden';
        sendJson(res, rejection, { error: message });
        return;
      }

      const method = (req.method ?? 'GET').toUpperCase();
      const url = new URL(req.url ?? '/', 'http://localhost');
      const pathPart = url.pathname.startsWith(ROUTE_PREFIX)
        ? url.pathname.slice(ROUTE_PREFIX.length).replace(/^\/+/, '')
        : url.pathname.replace(/^\/+/, '');

      if (method === 'GET' && pathPart === 'events') {
        res.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache, no-transform',
          connection: 'keep-alive',
        });

        let closed = false;
        let lastSentAt = 0;
        let throttleTimer: ReturnType<typeof setTimeout> | null = null;

        const pushNow = async () => {
          if (closed || res.destroyed || res.writableEnded) return;
          lastSentAt = Date.now();
          try {
            const summary = await store.getStateSummary();
            if (!closed && !res.destroyed && !res.writableEnded) {
              res.write(`event: update\ndata: ${JSON.stringify(summary)}\n\n`);
            }
          } catch {
            // ignore transient SSE push error
          }
        };

        const schedulePush = () => {
          if (closed || res.destroyed || res.writableEnded) return;
          const elapsed = Date.now() - lastSentAt;
          if (elapsed >= 120) {
            if (throttleTimer) {
              clearTimeout(throttleTimer);
              throttleTimer = null;
            }
            void pushNow();
            return;
          }
          if (!throttleTimer) {
            throttleTimer = setTimeout(() => {
              throttleTimer = null;
              void pushNow();
            }, 120 - elapsed);
            throttleTimer.unref?.();
          }
        };

        void pushNow();
        const unsubscribe = store.subscribe(schedulePush);
        const heartbeat = setInterval(() => {
          if (closed || res.destroyed || res.writableEnded) return;
          res.write(': ping\n\n');
        }, 25_000);
        heartbeat.unref?.();

        const cleanup = () => {
          closed = true;
          if (throttleTimer) {
            clearTimeout(throttleTimer);
            throttleTimer = null;
          }
          clearInterval(heartbeat);
          unsubscribe();
        };
        req.on('close', cleanup);
        res.on('close', cleanup);
        return;
      }

      if (method === 'GET' && pathPart === 'health') {
        const info =
          typeof options.getPlatformInfo === 'function'
            ? await options.getPlatformInfo()
            : { runtimeMode: 'dsh' as const, version: '0.5.0', hotReloadSupported: false };
        sendJson(res, 200, { ok: true, runtimeMode: info.runtimeMode, version: info.version });
        return;
      }

      if (method === 'GET' && pathPart === 'platform/info') {
        const info: SapLensPlatformInfo =
          typeof options.getPlatformInfo === 'function'
            ? await options.getPlatformInfo()
            : {
                runtimeMode: 'dsh',
                version: '0.5.0',
                hotReloadSupported: false,
              };
        sendJson(res, 200, info);
        return;
      }

      if (method === 'POST' && pathPart === 'mcp/connections/import-detected') {
        if (typeof options.importDetectedMcpConnections !== 'function') {
          sendJson(res, 501, { error: 'Auto-import is only available in standalone / IDE mode' });
          return;
        }
        const imported = await options.importDetectedMcpConnections();
        sendJson(res, 200, imported);
        return;
      }

      if (method === 'GET' && pathPart === 'proxy/tools') {
        if (typeof options.listProxyTools !== 'function') {
          sendJson(res, 501, { error: 'MCP proxy bridge is not configured' });
          return;
        }
        const serverName = url.searchParams.get('server')?.trim() || undefined;
        const includeLensTools = url.searchParams.get('lens') === '1' || url.searchParams.get('lens') === 'true';
        const tools = await options.listProxyTools({ serverName, includeLensTools });
        sendJson(res, 200, { tools });
        return;
      }

      if (method === 'POST' && pathPart === 'proxy/call') {
        if (typeof options.callProxyTool !== 'function') {
          sendJson(res, 501, { error: 'MCP proxy bridge is not configured' });
          return;
        }
        let body: Record<string, unknown> = {};
        try {
          body = JSON.parse((await readBody(req)) || '{}') as Record<string, unknown>;
        } catch {
          sendJson(res, 400, { error: 'Invalid JSON body' });
          return;
        }
        const toolName = typeof body.toolName === 'string' ? body.toolName.trim() : '';
        if (!toolName) {
          sendJson(res, 400, { error: 'Missing required field: toolName' });
          return;
        }
        const result = await options.callProxyTool({
          ...(typeof body.serverName === 'string' && body.serverName.trim()
            ? { serverName: body.serverName.trim() }
            : {}),
          toolName,
          args:
            body.args && typeof body.args === 'object' && !Array.isArray(body.args)
              ? (body.args as Record<string, unknown>)
              : {},
          ...(typeof body.sessionId === 'string' && body.sessionId.trim()
            ? { sessionId: body.sessionId.trim() }
            : {}),
          ...(typeof body.clientName === 'string' && body.clientName.trim()
            ? { clientName: body.clientName.trim() }
            : {}),
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'GET' && (pathPart === '' || pathPart === 'state')) {
        const state = await store.getStateSummary();
        sendJson(res, 200, state);
        return;
      }

      if (method === 'GET' && pathPart === 'sessions') {
        const sessions = await store.listSessions();
        sendJson(res, 200, { sessions });
        return;
      }

      if (method === 'GET' && pathPart === 'mcp-events') {
        const limitRaw = url.searchParams.get('limit');
        const limit = limitRaw ? Number.parseInt(limitRaw, 10) : undefined;
        const events = await store.listMcpEvents({
          dshSessionId: url.searchParams.get('dshSession') || undefined,
          serverName: url.searchParams.get('server') || undefined,
          category: url.searchParams.get('category') || undefined,
          status: url.searchParams.get('status') || undefined,
          trackingSessionId: url.searchParams.get('trackingSession') || undefined,
          q: url.searchParams.get('q') || undefined,
          limit: Number.isFinite(limit) ? limit : undefined,
        });
        sendJson(res, 200, { events });
        return;
      }

      if (method === 'POST' && pathPart === 'mcp-events/clear') {
        const result = await store.clearMcpEvents();
        sendJson(res, 200, result);
        return;
      }

      if (method === 'GET' && pathPart === 'storage') {
        const stats = await store.getStorageStats();
        sendJson(res, 200, { stats });
        return;
      }

      if (method === 'POST' && pathPart === 'storage/gc') {
        const result = await store.runRepoGc();
        sendJson(res, 200, result);
        return;
      }

      if (method === 'GET' && pathPart === 'settings') {
        await store.init();
        sendJson(res, 200, { settings: store.getSettings() });
        return;
      }

      if (method === 'POST' && pathPart === 'settings') {
        const raw = await readBody(req);
        let body: Record<string, unknown> = {};
        if (raw.trim()) {
          try {
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
              sendJson(res, 400, { error: 'Settings body must be a JSON object' });
              return;
            }
            body = parsed as Record<string, unknown>;
          } catch {
            sendJson(res, 400, { error: 'Invalid JSON body' });
            return;
          }
        }
        const patch: {
          autoStart?: boolean;
          maxSessions?: number;
          monitorMcp?: boolean;
          maxMcpEvents?: number;
          serverProfiles?: Record<string, ServerProfile>;
        } = {};
        if (body.autoStart !== undefined) {
          if (typeof body.autoStart !== 'boolean') {
            sendJson(res, 400, { error: 'autoStart must be a boolean' });
            return;
          }
          patch.autoStart = body.autoStart;
        }
        if (body.maxSessions !== undefined) {
          if (
            typeof body.maxSessions !== 'number' ||
            !Number.isFinite(body.maxSessions) ||
            body.maxSessions < 0
          ) {
            sendJson(res, 400, { error: 'maxSessions must be a non-negative number' });
            return;
          }
          patch.maxSessions = body.maxSessions;
        }
        if (body.monitorMcp !== undefined) {
          if (typeof body.monitorMcp !== 'boolean') {
            sendJson(res, 400, { error: 'monitorMcp must be a boolean' });
            return;
          }
          patch.monitorMcp = body.monitorMcp;
        }
        if (body.maxMcpEvents !== undefined) {
          if (
            typeof body.maxMcpEvents !== 'number' ||
            !Number.isFinite(body.maxMcpEvents) ||
            body.maxMcpEvents < 10
          ) {
            sendJson(res, 400, { error: 'maxMcpEvents must be a number >= 10' });
            return;
          }
          patch.maxMcpEvents = body.maxMcpEvents;
        }
        if (body.serverProfiles !== undefined) {
          if (
            !body.serverProfiles ||
            typeof body.serverProfiles !== 'object' ||
            Array.isArray(body.serverProfiles)
          ) {
            sendJson(res, 400, { error: 'serverProfiles must be an object' });
            return;
          }
          for (const [srvKey, val] of Object.entries(body.serverProfiles as Record<string, unknown>)) {
            if (!SAFE_SERVER_RE.test(srvKey) || !val || typeof val !== 'object' || Array.isArray(val)) {
              sendJson(res, 400, { error: `Invalid serverProfile entry: ${srvKey}` });
              return;
            }
          }
          const normalized = normalizeServerProfiles(body.serverProfiles);
          if (normalized !== undefined) {
            patch.serverProfiles = normalized;
          }
        }
        const settings = await store.updateSettings(patch);
        sendJson(res, 200, { settings });
        return;
      }

      if (method === 'POST' && pathPart === 'servers/probe') {
        if (typeof options.probeServers !== 'function') {
          sendJson(res, 501, { error: 'SAP server probe is not configured' });
          return;
        }
        const raw = await readBody(req);
        let serverName: string | undefined;
        if (raw.trim()) {
          try {
            const body = JSON.parse(raw) as { serverName?: unknown };
            if (typeof body.serverName === 'string' && body.serverName.trim()) {
              serverName = body.serverName.trim();
              if (!SAFE_SERVER_RE.test(serverName)) {
                sendJson(res, 400, { error: 'Invalid serverName' });
                return;
              }
            }
          } catch {
            sendJson(res, 400, { error: 'Invalid JSON body' });
            return;
          }
        }
        const serverInfos = await options.probeServers(serverName);
        sendJson(res, 200, { serverInfos });
        return;
      }

      if (method === 'POST' && pathPart === 'sessions/start') {
        const raw = await readBody(req);
        let title: string | undefined;
        if (raw.trim()) {
          try {
            const body = JSON.parse(raw) as { title?: unknown };
            if (typeof body?.title === 'string') title = body.title;
          } catch {
            sendJson(res, 400, { error: 'Invalid JSON body' });
            return;
          }
        }
        const session = await store.startSession(title);
        sendJson(res, 200, { session });
        return;
      }

      if (method === 'POST' && pathPart === 'sessions/stop') {
        const session = await store.stopSession();
        sendJson(res, 200, { session });
        return;
      }

      if (method === 'POST' && pathPart === 'sessions/purge-empty') {
        const result = await store.purgeEmptySessions();
        sendJson(res, 200, result);
        return;
      }

      const exportMatch = /^sessions\/([^/]+)\/export$/.exec(pathPart);
      if (method === 'GET' && exportMatch) {
        const id = decodeURIComponent(exportMatch[1]);
        const format = url.searchParams.get('format') === 'patch' ? 'patch' : 'markdown';
        const turn = url.searchParams.get('turn') ?? 'all';
        const dshSessionId = url.searchParams.get('dshSession') || undefined;
        const result = await store.buildSessionExport(id, format, { turn, dshSessionId });
        if (!result) {
          sendJson(res, 404, { error: 'Session not found' });
          return;
        }
        if (url.searchParams.get('download') === '1') {
          res.writeHead(200, {
            'content-type': result.contentType,
            'content-disposition': `attachment; filename="${result.filename}"`,
            'cache-control': 'no-cache, no-store',
          });
          res.end(result.content);
          return;
        }
        sendJson(res, 200, result);
        return;
      }

      if (method === 'GET' && pathPart === 'history') {
        const filePath = url.searchParams.get('file') ?? '';
        if (!filePath.trim()) {
          sendJson(res, 400, { error: 'Missing required query parameter: file' });
          return;
        }
        const limitRaw = url.searchParams.get('limit');
        const limit = limitRaw ? Number.parseInt(limitRaw, 10) : 50;
        try {
          const commits = await store.getFileHistory(
            filePath,
            Number.isFinite(limit) ? limit : 50,
          );
          sendJson(res, 200, { commits });
        } catch (err) {
          sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
        }
        return;
      }

      if (method === 'GET' && pathPart === 'history/diff') {
        const filePath = url.searchParams.get('file') ?? '';
        const from = (url.searchParams.get('from') ?? '').trim();
        const to = (url.searchParams.get('to') ?? '').trim();
        if (!filePath.trim()) {
          sendJson(res, 400, { error: 'Missing required query parameter: file' });
          return;
        }
        if (!COMMIT_HASH_RE.test(from) || !COMMIT_HASH_RE.test(to)) {
          sendJson(res, 400, { error: 'Invalid commit hash (from / to)' });
          return;
        }
        try {
          const diff = await store.getCommitPairDiff(filePath, from, to);
          sendJson(res, 200, { diff });
        } catch (err) {
          sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
        }
        return;
      }

      if (method === 'GET' && pathPart === 'sap/impact') {
        if (typeof options.getObjectImpact !== 'function') {
          sendJson(res, 501, { error: 'SAP object impact explorer is not configured' });
          return;
        }
        const serverName = (url.searchParams.get('server') ?? '').trim();
        const objectType = (url.searchParams.get('objectType') ?? '').trim();
        const objectName = (url.searchParams.get('objectName') ?? '').trim();
        const objectUrl = (url.searchParams.get('objectUrl') ?? '').trim() || undefined;
        const parent = (url.searchParams.get('parent') ?? '').trim() || undefined;
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing required query parameter: server' });
          return;
        }
        if (!objectType || !objectName) {
          sendJson(res, 400, { error: 'Missing required query parameters: objectType, objectName' });
          return;
        }
        const result = await options.getObjectImpact({
          serverName,
          objectType,
          objectName,
          objectUrl,
          parent,
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'GET' && pathPart === 'sap/search') {
        if (typeof options.searchSapObjects !== 'function') {
          sendJson(res, 501, { error: 'SAP object search is not configured' });
          return;
        }
        const serverName = (url.searchParams.get('server') ?? '').trim();
        const q = (url.searchParams.get('q') ?? '').trim();
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing required query parameter: server' });
          return;
        }
        if (!q) {
          sendJson(res, 400, { error: 'Missing required query parameter: q' });
          return;
        }
        const limitRaw = url.searchParams.get('limit');
        const limitParsed = limitRaw ? Number.parseInt(limitRaw, 10) : 30;
        const limit = Number.isFinite(limitParsed) ? Math.min(50, Math.max(1, limitParsed)) : 30;
        const objectType = (url.searchParams.get('type') ?? '').trim().toUpperCase() || undefined;
        const hits = await options.searchSapObjects({ serverName, query: q, ...(objectType ? { objectType } : {}), limit });
        sendJson(res, 200, { hits });
        return;
      }

      if (method === 'GET' && pathPart === 'sap/source') {
        if (typeof options.readSapObjectSource !== 'function') {
          sendJson(res, 501, { error: 'SAP source reader is not configured' });
          return;
        }
        const serverName = (url.searchParams.get('server') ?? '').trim();
        const objectType = (url.searchParams.get('objectType') ?? '').trim();
        const objectName = (url.searchParams.get('objectName') ?? '').trim();
        const includeType = (url.searchParams.get('includeType') ?? '').trim() || undefined;
        const parent = (url.searchParams.get('parent') ?? '').trim() || undefined;
        const objectUrl = (url.searchParams.get('objectUrl') ?? '').trim() || undefined;
        const previewRaw = url.searchParams.get('previewRows');
        const previewParsed = previewRaw ? Number.parseInt(previewRaw, 10) : 0;
        const previewRows = Number.isFinite(previewParsed)
          ? Math.min(50, Math.max(0, previewParsed))
          : 0;
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing required query parameter: server' });
          return;
        }
        if (!objectType || !objectName) {
          sendJson(res, 400, { error: 'Missing required query parameters: objectType, objectName' });
          return;
        }
        const source = await options.readSapObjectSource({
          serverName,
          objectType,
          objectName,
          includeType,
          parent,
          objectUrl,
          previewRows,
        });
        sendJson(res, 200, source);
        return;
      }

      if (method === 'GET' && pathPart === 'sap/transports') {
        if (typeof options.listSapTransports !== 'function') {
          sendJson(res, 501, { error: 'SAP transport list is not configured' });
          return;
        }
        const serverName = (url.searchParams.get('server') ?? '').trim();
        const user = (url.searchParams.get('user') ?? '').trim() || undefined;
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing required query parameter: server' });
          return;
        }
        const transports = await options.listSapTransports({ serverName, user });
        sendJson(res, 200, { transports });
        return;
      }

      if (method === 'GET' && pathPart === 'sap/transport-detail') {
        if (typeof options.getSapTransportDetail !== 'function') {
          sendJson(res, 501, { error: 'SAP transport detail is not configured' });
          return;
        }
        const serverName = (url.searchParams.get('server') ?? '').trim();
        const trkorr = (url.searchParams.get('tr') ?? '').trim();
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing required query parameter: server' });
          return;
        }
        if (!trkorr) {
          sendJson(res, 400, { error: 'Missing required query parameter: tr' });
          return;
        }
        const detail = await options.getSapTransportDetail({ serverName, trkorr });
        sendJson(res, 200, detail);
        return;
      }

      if (method === 'GET' && pathPart === 'sap/dumps') {
        if (typeof options.listSapDumps !== 'function') {
          sendJson(res, 501, { error: 'SAP dump list is not configured' });
          return;
        }
        const serverName = (url.searchParams.get('server') ?? '').trim();
        const user = (url.searchParams.get('user') ?? '').trim() || undefined;
        const program = (url.searchParams.get('program') ?? '').trim() || undefined;
        const limitRaw = url.searchParams.get('limit');
        const limitParsed = limitRaw ? Number.parseInt(limitRaw, 10) : 15;
        const limit = Number.isFinite(limitParsed) ? Math.min(50, Math.max(1, limitParsed)) : 15;
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing required query parameter: server' });
          return;
        }
        const dumps = await options.listSapDumps({ serverName, user, program, limit });
        sendJson(res, 200, { dumps });
        return;
      }

      const dumpDetailMatch = /^sap\/dumps\/([^/]+)$/.exec(pathPart);
      if (method === 'GET' && dumpDetailMatch) {
        if (typeof options.getSapDumpDetail !== 'function') {
          sendJson(res, 501, { error: 'SAP dump reader is not configured' });
          return;
        }
        const dumpId = decodeURIComponent(dumpDetailMatch[1]).trim();
        const serverName = (url.searchParams.get('server') ?? '').trim();
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing required query parameter: server' });
          return;
        }
        if (!dumpId) {
          sendJson(res, 400, { error: 'Missing dumpId' });
          return;
        }
        const detail = await options.getSapDumpDetail({ serverName, dumpId });
        sendJson(res, 200, detail);
        return;
      }

      if (method === 'GET' && pathPart === 'sap/inactive') {
        if (typeof options.listSapInactiveObjects !== 'function') {
          sendJson(res, 501, { error: 'SAP inactive list is not configured' });
          return;
        }
        const serverName = (url.searchParams.get('server') ?? '').trim();
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing required query parameter: server' });
          return;
        }
        const items = await options.listSapInactiveObjects({ serverName });
        sendJson(res, 200, { items });
        return;
      }

      if (method === 'GET' && pathPart === 'sap/package') {
        if (typeof options.getSapPackageInventory !== 'function') {
          sendJson(res, 501, { error: 'SAP package browser is not configured' });
          return;
        }
        const serverName = (url.searchParams.get('server') ?? '').trim();
        const packageName = (url.searchParams.get('package') ?? '').trim();
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing required query parameter: server' });
          return;
        }
        if (!packageName) {
          sendJson(res, 400, { error: 'Missing required query parameter: package' });
          return;
        }
        const inventory = await options.getSapPackageInventory({ serverName, packageName });
        sendJson(res, 200, inventory);
        return;
      }

      if (method === 'GET' && pathPart === 'sap/fugr') {
        if (typeof options.getSapFunctionGroupMembers !== 'function') {
          sendJson(res, 501, { error: 'SAP function group browser is not configured' });
          return;
        }
        const serverName = (url.searchParams.get('server') ?? '').trim();
        const functionGroup = (url.searchParams.get('name') ?? '').trim();
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing required query parameter: server' });
          return;
        }
        if (!functionGroup) {
          sendJson(res, 400, { error: 'Missing required query parameter: name' });
          return;
        }
        const members = await options.getSapFunctionGroupMembers({ serverName, functionGroup });
        sendJson(res, 200, members);
        return;
      }

      if (method === 'GET' && pathPart === 'sap/biz/table-schema') {
        if (typeof options.getSapTableSchema !== 'function') {
          sendJson(res, 501, { error: 'SAP table schema reader is not configured' });
          return;
        }
        const serverName = (url.searchParams.get('server') ?? '').trim();
        const tableName = (url.searchParams.get('table') ?? '').trim();
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing required query parameter: server' });
          return;
        }
        if (!tableName) {
          sendJson(res, 400, { error: 'Missing required query parameter: table' });
          return;
        }
        const forceRefresh = url.searchParams.get('forceRefresh') === '1';
        const schema = await options.getSapTableSchema({ serverName, tableName, forceRefresh });
        sendJson(res, 200, schema);
        return;
      }

      if (method === 'GET' && pathPart === 'sap/biz/related-tables') {
        if (typeof options.getSapRelatedTables !== 'function') {
          sendJson(res, 501, { error: 'SAP related tables reader is not configured' });
          return;
        }
        const serverName = (url.searchParams.get('server') ?? '').trim();
        const tableName = (url.searchParams.get('table') ?? '').trim();
        const fieldName = (url.searchParams.get('field') ?? '').trim();
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing required query parameter: server' });
          return;
        }
        if (!tableName || !fieldName) {
          sendJson(res, 400, { error: 'Missing required query parameters: table, field' });
          return;
        }
        const result = await options.getSapRelatedTables({ serverName, tableName, fieldName });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'GET' && pathPart === 'sap/biz/doc-panorama') {
        if (typeof options.getSapDocumentPanorama !== 'function') {
          sendJson(res, 501, { error: 'SAP document panorama reader is not configured' });
          return;
        }
        const serverName = (url.searchParams.get('server') ?? '').trim();
        const rawType = (url.searchParams.get('type') ?? 'PO').trim().toUpperCase();
        const docNumber = (url.searchParams.get('doc') ?? '').trim();
        const companyCode = (url.searchParams.get('bukrs') ?? '').trim() || undefined;
        const fiscalYear = (url.searchParams.get('gjahr') ?? '').trim() || undefined;
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing required query parameter: server' });
          return;
        }
        if (rawType !== 'PO' && rawType !== 'SO' && rawType !== 'MATDOC' && rawType !== 'FI') {
          sendJson(res, 400, { error: 'Invalid query parameter: type must be PO | SO | MATDOC | FI' });
          return;
        }
        if (!docNumber) {
          sendJson(res, 400, { error: 'Missing required query parameter: doc' });
          return;
        }
        const result = await options.getSapDocumentPanorama({
          serverName,
          docType: rawType,
          docNumber,
          ...(companyCode ? { companyCode } : {}),
          ...(fiscalYear ? { fiscalYear } : {}),
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'GET' && pathPart === 'sap/biz/reverse-search') {
        if (typeof options.searchSapTablesByFieldText !== 'function') {
          sendJson(res, 501, { error: 'SAP reverse table search is not configured' });
          return;
        }
        const serverName = (url.searchParams.get('server') ?? '').trim();
        const keyword = (url.searchParams.get('q') ?? '').trim();
        const tablePrefix = (url.searchParams.get('prefix') ?? '').trim() || undefined;
        const rawLimit = Number(url.searchParams.get('limit'));
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing required query parameter: server' });
          return;
        }
        if (!keyword) {
          sendJson(res, 400, { error: 'Missing required query parameter: q' });
          return;
        }
        const result = await options.searchSapTablesByFieldText({
          serverName,
          keyword,
          ...(tablePrefix ? { tablePrefix } : {}),
          ...(Number.isFinite(rawLimit) && rawLimit > 0 ? { limit: rawLimit } : {}),
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'POST' && pathPart === 'sap/biz/value-probe') {
        if (typeof options.probeSapValueAcrossTables !== 'function') {
          sendJson(res, 501, { error: 'SAP value probe is not configured' });
          return;
        }
        let body: Record<string, unknown> = {};
        try {
          body = JSON.parse((await readBody(req)) || '{}') as Record<string, unknown>;
        } catch {
          sendJson(res, 400, { error: 'Invalid JSON body' });
          return;
        }
        const serverName = typeof body.serverName === 'string' ? body.serverName.trim() : '';
        const value = typeof body.value === 'string' ? body.value.trim() : '';
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing serverName' });
          return;
        }
        if (!value) {
          sendJson(res, 400, { error: 'Missing required field: value' });
          return;
        }
        const tables = Array.isArray(body.tables)
          ? body.tables.filter((t): t is string => typeof t === 'string')
          : undefined;
        const result = await options.probeSapValueAcrossTables({
          serverName,
          value,
          ...(tables && tables.length > 0 ? { tables } : {}),
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'POST' && pathPart === 'sap/biz/error-detective') {
        if (typeof options.investigateSapError !== 'function') {
          sendJson(res, 501, { error: 'SAP error detective is not configured' });
          return;
        }
        let body: Record<string, unknown> = {};
        try {
          body = JSON.parse((await readBody(req)) || '{}') as Record<string, unknown>;
        } catch {
          sendJson(res, 400, { error: 'Invalid JSON body' });
          return;
        }
        const serverName = typeof body.serverName === 'string' ? body.serverName.trim() : '';
        const messageInput = typeof body.messageInput === 'string' ? body.messageInput.trim() : '';
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing serverName' });
          return;
        }
        if (!messageInput) {
          sendJson(res, 400, { error: 'Missing required field: messageInput' });
          return;
        }
        const result = await options.investigateSapError({
          serverName,
          messageInput,
          ...(typeof body.docNumber === 'string' && body.docNumber.trim() ? { docNumber: body.docNumber.trim() } : {}),
          ...(typeof body.companyCode === 'string' && body.companyCode.trim() ? { companyCode: body.companyCode.trim() } : {}),
          ...(typeof body.plant === 'string' && body.plant.trim() ? { plant: body.plant.trim() } : {}),
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'GET' && pathPart === 'sap/biz/diag-context') {
        if (typeof options.getSapDiagContextOptions !== 'function') {
          sendJson(res, 501, { error: 'SAP diagnostic context is not configured' });
          return;
        }
        const serverName = (url.searchParams.get('server') ?? '').trim();
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing server' });
          return;
        }
        const result = await options.getSapDiagContextOptions({ serverName });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'GET' && pathPart === 'sap/biz/program-texts') {
        if (typeof options.getSapProgramTexts !== 'function') {
          sendJson(res, 501, { error: 'SAP program texts endpoint is not configured' });
          return;
        }
        const serverName = (url.searchParams.get('server') ?? '').trim();
        const programName = (url.searchParams.get('program') ?? '').trim();
        const masterProgram = (url.searchParams.get('master') ?? '').trim() || undefined;
        const rawRefs = (url.searchParams.get('refs') ?? '').trim();
        const fieldRefs = rawRefs
          ? rawRefs
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : undefined;
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing server' });
          return;
        }
        if (!programName) {
          sendJson(res, 400, { error: 'Missing required query parameter: program' });
          return;
        }
        const result = await options.getSapProgramTexts({
          serverName,
          programName,
          ...(masterProgram ? { masterProgram } : {}),
          ...(fieldRefs && fieldRefs.length > 0 ? { fieldRefs } : {}),
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'GET' && pathPart === 'sap/biz/sandbox-options') {
        if (typeof options.getSapSandboxOptions !== 'function') {
          sendJson(res, 501, { error: 'SAP sandbox master options endpoint is not configured' });
          return;
        }
        const serverName = (url.searchParams.get('server') ?? '').trim();
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing server' });
          return;
        }
        const result = await options.getSapSandboxOptions({ serverName });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'GET' && pathPart === 'sap/biz/sandbox-clone') {
        if (typeof options.cloneSapDocForSandbox !== 'function') {
          sendJson(res, 501, { error: 'SAP sandbox clone endpoint is not configured' });
          return;
        }
        const serverName = (url.searchParams.get('server') ?? '').trim();
        const kindRaw = (url.searchParams.get('kind') ?? 'PO').trim().toUpperCase();
        const docNumber = (url.searchParams.get('doc') ?? '').trim();
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing server' });
          return;
        }
        if (kindRaw !== 'PO' && kindRaw !== 'MAT' && kindRaw !== 'PR') {
          sendJson(res, 400, { error: 'Invalid clone kind (expected PO, MAT, or PR)' });
          return;
        }
        if (!docNumber) {
          sendJson(res, 400, { error: 'Missing required query parameter: doc' });
          return;
        }
        const result = await options.cloneSapDocForSandbox({
          serverName,
          kind: kindRaw,
          docNumber,
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'GET' && pathPart === 'sap/biz/bapi-inspect') {
        if (typeof options.inspectSapBapi !== 'function') {
          sendJson(res, 501, { error: 'SAP BAPI inspect endpoint is not configured' });
          return;
        }
        const serverName = (url.searchParams.get('server') ?? '').trim();
        const functionName = (url.searchParams.get('name') ?? '').trim();
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing server' });
          return;
        }
        if (!functionName) {
          sendJson(res, 400, { error: 'Missing required query parameter: name' });
          return;
        }
        const result = await options.inspectSapBapi({ serverName, functionName });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'GET' && pathPart === 'sap/biz/bapi-te-struct') {
        if (typeof options.getSapBapiTeStructure !== 'function') {
          sendJson(res, 501, { error: 'SAP BAPI TE structure endpoint is not configured' });
          return;
        }
        const serverName = (url.searchParams.get('server') ?? '').trim();
        const structureName = (url.searchParams.get('structure') ?? '').trim();
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing server' });
          return;
        }
        if (!structureName) {
          sendJson(res, 400, { error: 'Missing required query parameter: structure' });
          return;
        }
        const result = await options.getSapBapiTeStructure({ serverName, structureName });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'POST' && pathPart === 'sap/biz/bapi-hydrate') {
        if (typeof options.hydrateSapBapiFromDoc !== 'function') {
          sendJson(res, 501, { error: 'SAP BAPI hydrate endpoint is not configured' });
          return;
        }
        let body: Record<string, unknown> = {};
        try {
          body = JSON.parse((await readBody(req)) || '{}') as Record<string, unknown>;
        } catch {
          sendJson(res, 400, { error: 'Invalid JSON body' });
          return;
        }
        const serverName = typeof body.serverName === 'string' ? body.serverName.trim() : '';
        const functionName = typeof body.functionName === 'string' ? body.functionName.trim() : '';
        const docNumber = typeof body.docNumber === 'string' ? body.docNumber.trim() : '';
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing serverName' });
          return;
        }
        if (!functionName || !docNumber) {
          sendJson(res, 400, { error: 'Missing required fields: functionName, docNumber' });
          return;
        }
        const rawKind = typeof body.sourceKind === 'string' ? body.sourceKind.trim().toUpperCase() : '';
        const validKinds: SapBapiHydrateSpec['kind'][] = ['PO', 'MATDOC', 'PR', 'MAT', 'SO', 'FI', 'IV', 'GENERIC'];
        const sourceKind = validKinds.includes(rawKind as SapBapiHydrateSpec['kind'])
          ? (rawKind as SapBapiHydrateSpec['kind'])
          : undefined;
        const result = await options.hydrateSapBapiFromDoc({
          serverName,
          functionName,
          docNumber,
          ...(sourceKind ? { sourceKind } : {}),
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'POST' && pathPart === 'sap/biz/bapi-verify') {
        if (typeof options.verifySapBapi !== 'function') {
          sendJson(res, 501, { error: 'SAP BAPI verify endpoint is not configured' });
          return;
        }
        let body: Record<string, unknown> = {};
        try {
          body = JSON.parse((await readBody(req)) || '{}') as Record<string, unknown>;
        } catch {
          sendJson(res, 400, { error: 'Invalid JSON body' });
          return;
        }
        const serverName = typeof body.serverName === 'string' ? body.serverName.trim() : '';
        const functionName = typeof body.functionName === 'string' ? body.functionName.trim() : '';
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing serverName' });
          return;
        }
        if (!functionName) {
          sendJson(res, 400, { error: 'Missing required field: functionName' });
          return;
        }
        const modeRaw = typeof body.mode === 'string' ? body.mode : 'abap';
        const mode = modeRaw === 'rfc' || modeRaw === 'debug_rfc' ? modeRaw : 'abap';
        const result = await options.verifySapBapi({
          serverName,
          functionName,
          ...(body.params && typeof body.params === 'object' && !Array.isArray(body.params)
            ? { params: body.params as Record<string, unknown> }
            : {}),
          ...(body.tables && typeof body.tables === 'object' && !Array.isArray(body.tables)
            ? { tables: body.tables as Record<string, Array<Record<string, unknown>>> }
            : {}),
          mode,
          ...(typeof body.testRun === 'boolean' ? { testRun: body.testRun } : {}),
          ...(typeof body.commit === 'boolean' ? { commit: body.commit } : {}),
          ...(typeof body.verifyTable === 'string' && body.verifyTable.trim()
            ? { verifyTable: body.verifyTable.trim() }
            : {}),
          ...(typeof body.verifyWhere === 'string' && body.verifyWhere.trim()
            ? { verifyWhere: body.verifyWhere.trim() }
            : {}),
          ...(Array.isArray(body.extensionEntries)
            ? { extensionEntries: body.extensionEntries as SapBapiExtensionEntry[] }
            : {}),
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'POST' && pathPart === 'sap/biz/flow-trace') {
        if (typeof options.traceSapAbapFlow !== 'function') {
          sendJson(res, 501, { error: 'SAP ABAP flow tracer is not configured' });
          return;
        }
        let body: Record<string, unknown> = {};
        try {
          body = JSON.parse((await readBody(req)) || '{}') as Record<string, unknown>;
        } catch {
          sendJson(res, 400, { error: 'Invalid JSON body' });
          return;
        }
        const serverName = typeof body.serverName === 'string' ? body.serverName.trim() : '';
        const sourceText = typeof body.sourceText === 'string' ? body.sourceText : '';
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing serverName' });
          return;
        }
        if (!sourceText.trim()) {
          sendJson(res, 400, { error: 'Missing required field: sourceText' });
          return;
        }
        const rawInputs =
          body.inputs && typeof body.inputs === 'object' && !Array.isArray(body.inputs)
            ? Object.fromEntries(
                Object.entries(body.inputs as Record<string, unknown>).map(([k, v]) => [k, String(v ?? '')]),
              )
            : {};
        const result = await options.traceSapAbapFlow({
          serverName,
          objectName: typeof body.objectName === 'string' && body.objectName.trim() ? body.objectName.trim() : 'PROGRAM',
          ...(typeof body.objectType === 'string' && body.objectType.trim() ? { objectType: body.objectType.trim() } : {}),
          sourceText,
          inputs: rawInputs,
          ...(typeof body.entryUnitId === 'string' && body.entryUnitId.trim() ? { entryUnitId: body.entryUnitId.trim() } : {}),
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'POST' && pathPart === 'sap/biz/missing-doc') {
        if (typeof options.diagnoseSapMissingDoc !== 'function') {
          sendJson(res, 501, { error: 'SAP missing-document funnel endpoint is not configured' });
          return;
        }
        let body: Record<string, unknown> = {};
        try {
          body = JSON.parse((await readBody(req)) || '{}') as Record<string, unknown>;
        } catch {
          sendJson(res, 400, { error: 'Invalid JSON body' });
          return;
        }
        const serverName = typeof body.serverName === 'string' ? body.serverName.trim() : '';
        const sourceText = typeof body.sourceText === 'string' ? body.sourceText : '';
        const docValue = typeof body.docValue === 'string' ? body.docValue.trim() : '';
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing serverName' });
          return;
        }
        if (!sourceText.trim() || !docValue) {
          sendJson(res, 400, { error: 'Missing required fields: sourceText, docValue' });
          return;
        }
        const rawInputs =
          body.inputs && typeof body.inputs === 'object' && !Array.isArray(body.inputs)
            ? Object.fromEntries(
                Object.entries(body.inputs as Record<string, unknown>).map(([k, v]) => [k, String(v ?? '')]),
              )
            : {};
        const result = await options.diagnoseSapMissingDoc({
          serverName,
          ...(typeof body.objectName === 'string' && body.objectName.trim() ? { objectName: body.objectName.trim() } : {}),
          sourceText,
          docValue,
          inputs: rawInputs,
          ...(typeof body.baseTable === 'string' && body.baseTable.trim() ? { baseTable: body.baseTable.trim() } : {}),
          ...(typeof body.keyField === 'string' && body.keyField.trim() ? { keyField: body.keyField.trim() } : {}),
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'POST' && pathPart === 'sap/biz/field-value-trace') {
        if (typeof options.traceSapFieldValue !== 'function') {
          sendJson(res, 501, { error: 'SAP field value trace endpoint is not configured' });
          return;
        }
        let body: Record<string, unknown> = {};
        try {
          body = JSON.parse((await readBody(req)) || '{}') as Record<string, unknown>;
        } catch {
          sendJson(res, 400, { error: 'Invalid JSON body' });
          return;
        }
        const serverName = typeof body.serverName === 'string' ? body.serverName.trim() : '';
        const sourceText = typeof body.sourceText === 'string' ? body.sourceText : '';
        const docValue = typeof body.docValue === 'string' ? body.docValue.trim() : '';
        const targetField = typeof body.targetField === 'string' ? body.targetField.trim() : '';
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing serverName' });
          return;
        }
        if (!sourceText.trim() || !docValue || !targetField) {
          sendJson(res, 400, { error: 'Missing required fields: sourceText, docValue, targetField' });
          return;
        }
        const rawInputs =
          body.inputs && typeof body.inputs === 'object' && !Array.isArray(body.inputs)
            ? Object.fromEntries(
                Object.entries(body.inputs as Record<string, unknown>).map(([k, v]) => [k, String(v ?? '')]),
              )
            : {};
        const result = await options.traceSapFieldValue({
          serverName,
          ...(typeof body.objectName === 'string' && body.objectName.trim() ? { objectName: body.objectName.trim() } : {}),
          sourceText,
          docValue,
          targetField,
          inputs: rawInputs,
          ...(typeof body.baseTable === 'string' && body.baseTable.trim() ? { baseTable: body.baseTable.trim() } : {}),
          ...(typeof body.keyField === 'string' && body.keyField.trim() ? { keyField: body.keyField.trim() } : {}),
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'POST' && pathPart === 'sap/biz/flow-enrich') {
        if (typeof options.enrichSapAbapFlowMetadata !== 'function') {
          sendJson(res, 501, { error: 'SAP flow enrichment endpoint is not configured' });
          return;
        }
        let body: Record<string, unknown> = {};
        try {
          body = JSON.parse((await readBody(req)) || '{}') as Record<string, unknown>;
        } catch {
          sendJson(res, 400, { error: 'Invalid JSON body' });
          return;
        }
        const serverName = typeof body.serverName === 'string' ? body.serverName.trim() : '';
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing serverName' });
          return;
        }
        const result = await options.enrichSapAbapFlowMetadata({
          serverName,
          tables: Array.isArray(body.tables) ? body.tables.map(String) : [],
          functions: Array.isArray(body.functions) ? body.functions.map(String) : [],
          messages: Array.isArray(body.messages)
            ? body.messages
                .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
                .map((m) => ({ msgClass: String(m.msgClass ?? ''), msgNo: String(m.msgNo ?? '') }))
            : [],
          ...(typeof body.programName === 'string' && body.programName.trim()
            ? { programName: body.programName.trim() }
            : {}),
          ...(typeof body.functionGroup === 'string' && body.functionGroup.trim()
            ? { functionGroup: body.functionGroup.trim() }
            : {}),
          textSymbols: Array.isArray(body.textSymbols) ? body.textSymbols.map(String) : [],
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'GET' && pathPart === 'sap/biz/llm-config') {
        if (typeof options.getLlmConfig !== 'function') {
          sendJson(res, 200, {
            configured: false,
            source: 'none',
            provider: 'deepseek',
            baseUrl: 'https://api.deepseek.com/v1',
            model: 'deepseek-chat',
            hasApiKey: false,
          });
          return;
        }
        const status = await options.getLlmConfig();
        sendJson(res, 200, status);
        return;
      }

      if (method === 'POST' && pathPart === 'sap/biz/llm-config') {
        if (typeof options.saveLlmConfig !== 'function') {
          sendJson(res, 501, { error: '当前运行环境不支持自定义直连模型配置' });
          return;
        }
        const raw = await readBody(req);
        let body: SapLensLlmConfigInput = {};
        try {
          body = raw.trim() ? (JSON.parse(raw) as SapLensLlmConfigInput) : {};
        } catch {
          sendJson(res, 400, { error: 'Invalid JSON body' });
          return;
        }
        const status = await options.saveLlmConfig(body);
        sendJson(res, 200, status);
        return;
      }

      if (method === 'GET' && pathPart === 'sap/biz/llm-models') {
        if (typeof options.listDshLlmModels !== 'function') {
          sendJson(res, 200, { available: false, models: [] });
          return;
        }
        const catalog = await options.listDshLlmModels();
        sendJson(res, 200, catalog);
        return;
      }

      if (method === 'POST' && pathPart === 'sap/biz/ai-explain') {
        if (typeof options.runDshAbapAiExplain !== 'function') {
          sendJson(res, 501, { error: 'DSH LLM explain endpoint is not configured' });
          return;
        }
        let body: Record<string, unknown> = {};
        try {
          body = JSON.parse((await readBody(req)) || '{}') as Record<string, unknown>;
        } catch {
          sendJson(res, 400, { error: 'Invalid JSON body' });
          return;
        }
        const scope = body.scope === 'overview' || body.scope === 'unit' || body.scope === 'node' ? body.scope : null;
        const objectName = typeof body.objectName === 'string' ? body.objectName.trim() : '';
        const codeSlice = typeof body.codeSlice === 'string' ? body.codeSlice : '';
        if (!scope || !objectName || !codeSlice.trim()) {
          sendJson(res, 400, { error: 'Missing required fields: scope, objectName, codeSlice' });
          return;
        }
        const result = await options.runDshAbapAiExplain({
          scope,
          objectName,
          ...(typeof body.objectType === 'string' && body.objectType.trim() ? { objectType: body.objectType.trim() } : {}),
          ...(typeof body.targetId === 'string' && body.targetId.trim() ? { targetId: body.targetId.trim() } : {}),
          ...(typeof body.targetName === 'string' && body.targetName.trim() ? { targetName: body.targetName.trim() } : {}),
          codeSlice,
          ...(body.glossary && typeof body.glossary === 'object' && !Array.isArray(body.glossary)
            ? { glossary: body.glossary as AbapAiExplainRequest['glossary'] }
            : {}),
          ...(typeof body.provider === 'string' && body.provider.trim() ? { provider: body.provider.trim() } : {}),
          ...(typeof body.model === 'string' && body.model.trim() ? { model: body.model.trim() } : {}),
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'POST' && pathPart === 'sap/biz/query') {
        if (typeof options.querySapTableData !== 'function') {
          sendJson(res, 501, { error: 'SAP business query is not configured' });
          return;
        }
        let body: Record<string, unknown> = {};
        try {
          body = JSON.parse((await readBody(req)) || '{}') as Record<string, unknown>;
        } catch {
          sendJson(res, 400, { error: 'Invalid JSON body' });
          return;
        }
        const serverName = typeof body.serverName === 'string' ? body.serverName.trim() : '';
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing serverName' });
          return;
        }
        const rawJoins = Array.isArray(body.joins)
          ? (body.joins as unknown[]).filter(
              (j): j is SapJoinClauseInput =>
                Boolean(j) &&
                typeof j === 'object' &&
                typeof (j as SapJoinClauseInput).alias === 'string' &&
                typeof (j as SapJoinClauseInput).tableName === 'string',
            )
          : undefined;
        const result = await options.querySapTableData({
          serverName,
          ...(typeof body.tableName === 'string' ? { tableName: body.tableName } : {}),
          ...(rawJoins && rawJoins.length > 0 ? { joins: rawJoins } : {}),
          ...(typeof body.sql === 'string' ? { sql: body.sql } : {}),
          ...(typeof body.whereClause === 'string' ? { whereClause: body.whereClause } : {}),
          ...(Array.isArray(body.fields) ? { fields: body.fields.filter((f): f is string => typeof f === 'string') } : {}),
          ...(typeof body.maxRows === 'number' ? { maxRows: body.maxRows } : {}),
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'POST' && pathPart === 'sap/biz/compare') {
        if (typeof options.compareSapTableData !== 'function') {
          sendJson(res, 501, { error: 'SAP cross-system compare is not configured' });
          return;
        }
        let body: Record<string, unknown> = {};
        try {
          body = JSON.parse((await readBody(req)) || '{}') as Record<string, unknown>;
        } catch {
          sendJson(res, 400, { error: 'Invalid JSON body' });
          return;
        }
        const serverA = typeof body.serverA === 'string' ? body.serverA.trim() : '';
        const serverB = typeof body.serverB === 'string' ? body.serverB.trim() : '';
        const tableName = typeof body.tableName === 'string' ? body.tableName.trim() : '';
        if (!serverA || !SAFE_SERVER_RE.test(serverA) || !serverB || !SAFE_SERVER_RE.test(serverB)) {
          sendJson(res, 400, { error: 'Invalid or missing serverA / serverB' });
          return;
        }
        if (!tableName) {
          sendJson(res, 400, { error: 'Missing required parameter: tableName' });
          return;
        }
        const result = await options.compareSapTableData({
          serverA,
          serverB,
          tableName,
          ...(typeof body.whereClause === 'string' ? { whereClause: body.whereClause } : {}),
          ...(Array.isArray(body.fields) ? { fields: body.fields.filter((f): f is string => typeof f === 'string') } : {}),
          ...(typeof body.maxRows === 'number' ? { maxRows: body.maxRows } : {}),
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'GET' && pathPart === 'sap/biz/app-logs') {
        if (typeof options.listSapAppLogs !== 'function') {
          sendJson(res, 501, { error: 'SAP application log reader is not configured' });
          return;
        }
        const serverName = (url.searchParams.get('server') ?? '').trim();
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing required query parameter: server' });
          return;
        }
        const maxRaw = url.searchParams.get('limit');
        const maxParsed = maxRaw ? Number.parseInt(maxRaw, 10) : 20;
        const entries = await options.listSapAppLogs({
          serverName,
          object: (url.searchParams.get('object') ?? '').trim() || undefined,
          subObject: (url.searchParams.get('subObject') ?? '').trim() || undefined,
          program: (url.searchParams.get('program') ?? '').trim() || undefined,
          user: (url.searchParams.get('user') ?? '').trim() || undefined,
          since: (url.searchParams.get('since') ?? '').trim() || undefined,
          maxResults: Number.isFinite(maxParsed) ? maxParsed : 20,
        });
        sendJson(res, 200, { entries });
        return;
      }

      if (method === 'GET' && pathPart === 'sap/biz/jobs') {
        if (typeof options.listSapJobs !== 'function') {
          sendJson(res, 501, { error: 'SAP background job reader is not configured' });
          return;
        }
        const serverName = (url.searchParams.get('server') ?? '').trim();
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing required query parameter: server' });
          return;
        }
        const maxRaw = url.searchParams.get('limit');
        const maxParsed = maxRaw ? Number.parseInt(maxRaw, 10) : 20;
        const jobs = await options.listSapJobs({
          serverName,
          program: (url.searchParams.get('program') ?? '').trim() || undefined,
          user: (url.searchParams.get('user') ?? '').trim() || undefined,
          status: (url.searchParams.get('status') ?? '').trim() || undefined,
          since: (url.searchParams.get('since') ?? '').trim() || undefined,
          maxResults: Number.isFinite(maxParsed) ? maxParsed : 20,
        });
        sendJson(res, 200, { jobs });
        return;
      }

      if (method === 'GET' && pathPart === 'sap/biz/spool') {
        if (typeof options.readSapSpool !== 'function') {
          sendJson(res, 501, { error: 'SAP spool reader is not configured' });
          return;
        }
        const serverName = (url.searchParams.get('server') ?? '').trim();
        const spoolNumber = (url.searchParams.get('number') ?? '').trim();
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing required query parameter: server' });
          return;
        }
        if (!spoolNumber) {
          sendJson(res, 400, { error: 'Missing required query parameter: number' });
          return;
        }
        const detail = await options.readSapSpool({ serverName, spoolNumber });
        sendJson(res, 200, detail);
        return;
      }

      if (method === 'GET' && pathPart === 'sap/biz/function-describe') {
        if (typeof options.describeSapFunction !== 'function') {
          sendJson(res, 501, { error: 'SAP function describe is not configured' });
          return;
        }
        const serverName = (url.searchParams.get('server') ?? '').trim();
        const functionName = (url.searchParams.get('name') ?? '').trim();
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing required query parameter: server' });
          return;
        }
        if (!functionName) {
          sendJson(res, 400, { error: 'Missing required query parameter: name' });
          return;
        }
        const meta = await options.describeSapFunction({ serverName, functionName });
        sendJson(res, 200, meta);
        return;
      }

      if (method === 'POST' && pathPart === 'sap/biz/function-execute') {
        if (typeof options.executeSapFunction !== 'function') {
          sendJson(res, 501, { error: 'SAP function executor is not configured' });
          return;
        }
        let body: Record<string, unknown> = {};
        try {
          body = JSON.parse((await readBody(req)) || '{}') as Record<string, unknown>;
        } catch {
          sendJson(res, 400, { error: 'Invalid JSON body' });
          return;
        }
        const serverName = typeof body.serverName === 'string' ? body.serverName.trim() : '';
        const functionName = typeof body.functionName === 'string' ? body.functionName.trim() : '';
        if (!serverName || !SAFE_SERVER_RE.test(serverName) || !functionName) {
          sendJson(res, 400, { error: 'Invalid or missing serverName / functionName' });
          return;
        }
        const mode = body.mode === 'debug_rfc' || body.mode === 'abap' ? body.mode : 'rfc';
        const result = await options.executeSapFunction({
          serverName,
          functionName,
          params: body.params && typeof body.params === 'object' && !Array.isArray(body.params)
            ? (body.params as Record<string, unknown>)
            : {},
          tables: body.tables && typeof body.tables === 'object' && !Array.isArray(body.tables)
            ? (body.tables as Record<string, Array<Record<string, unknown>>>)
            : {},
          mode,
          testRun: body.testRun !== false,
          commit: Boolean(body.commit),
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'GET' && pathPart === 'mcp/connections') {
        if (typeof options.listMcpConnections !== 'function') {
          sendJson(res, 501, { error: 'MCP connection manager is not configured' });
          return;
        }
        const list = await options.listMcpConnections();
        sendJson(res, 200, list);
        return;
      }

      if (method === 'POST' && pathPart === 'mcp/connections/upsert') {
        if (typeof options.upsertMcpConnection !== 'function') {
          sendJson(res, 501, { error: 'MCP connection manager is not configured' });
          return;
        }
        let body: Record<string, unknown> = {};
        try {
          body = JSON.parse((await readBody(req)) || '{}') as Record<string, unknown>;
        } catch {
          sendJson(res, 400, { error: 'Invalid JSON body' });
          return;
        }
        const updated = await options.upsertMcpConnection(body as unknown as McpServerUpsertInput);
        sendJson(res, 200, updated);
        return;
      }

      if (method === 'POST' && pathPart === 'mcp/connections/toggle') {
        if (typeof options.toggleMcpConnection !== 'function') {
          sendJson(res, 501, { error: 'MCP connection manager is not configured' });
          return;
        }
        let body: Record<string, unknown> = {};
        try {
          body = JSON.parse((await readBody(req)) || '{}') as Record<string, unknown>;
        } catch {
          sendJson(res, 400, { error: 'Invalid JSON body' });
          return;
        }
        const id = typeof body.id === 'string' ? body.id.trim() : '';
        if (!id) {
          sendJson(res, 400, { error: 'Missing connection id' });
          return;
        }
        const updated = await options.toggleMcpConnection(id, Boolean(body.disabled));
        sendJson(res, 200, updated);
        return;
      }

      if (method === 'POST' && pathPart === 'mcp/connections/test') {
        if (typeof options.testMcpConnection !== 'function') {
          sendJson(res, 501, { error: 'MCP connection tester is not configured' });
          return;
        }
        let body: Record<string, unknown> = {};
        try {
          body = JSON.parse((await readBody(req)) || '{}') as Record<string, unknown>;
        } catch {
          sendJson(res, 400, { error: 'Invalid JSON body' });
          return;
        }
        const resTest = await options.testMcpConnection({
          ...(typeof body.id === 'string' ? { id: body.id } : {}),
          ...(typeof body.serverName === 'string' ? { serverName: body.serverName } : {}),
          ...(typeof body.sapUrl === 'string' ? { sapUrl: body.sapUrl } : {}),
          ...(typeof body.sapUser === 'string' ? { sapUser: body.sapUser } : {}),
          ...(typeof body.sapClient === 'string' ? { sapClient: body.sapClient } : {}),
          ...(typeof body.sapLanguage === 'string' ? { sapLanguage: body.sapLanguage } : {}),
          ...(typeof body.sapPassword === 'string' ? { sapPassword: body.sapPassword } : {}),
          ...(typeof body.sapInsecure === 'boolean' ? { sapInsecure: body.sapInsecure } : {}),
        });
        sendJson(res, 200, resTest);
        return;
      }

      const mcpConnDeleteMatch = /^mcp\/connections\/([^/]+)$/.exec(pathPart);
      if (method === 'DELETE' && mcpConnDeleteMatch) {
        if (typeof options.deleteMcpConnection !== 'function') {
          sendJson(res, 501, { error: 'MCP connection manager is not configured' });
          return;
        }
        const id = decodeURIComponent(mcpConnDeleteMatch[1]).trim();
        if (!id) {
          sendJson(res, 400, { error: 'Missing connection id' });
          return;
        }
        const updated = await options.deleteMcpConnection(id);
        sendJson(res, 200, updated);
        return;
      }

      const qualityCheckMatch = /^sessions\/([^/]+)\/quality-check$/.exec(pathPart);
      if (method === 'POST' && qualityCheckMatch) {
        if (typeof options.runQualityCheck !== 'function') {
          sendJson(res, 501, { error: 'SAP quality runner is not configured' });
          return;
        }
        const id = decodeURIComponent(qualityCheckMatch[1]);
        const raw = await readBody(req);
        const opts: QualityRunOptions = {};
        if (raw.trim()) {
          try {
            const body = JSON.parse(raw) as Record<string, unknown>;
            if (Array.isArray(body.kinds)) {
              const valid = body.kinds.filter(
                (k): k is QualityCheckKind => k === 'syntax' || k === 'atc' || k === 'unitTest',
              );
              if (valid.length > 0) opts.kinds = valid;
            }
            if (typeof body.filePath === 'string' && body.filePath.trim()) {
              opts.filePath = body.filePath.trim();
            }
          } catch {
            sendJson(res, 400, { error: 'Invalid JSON body' });
            return;
          }
        }
        const result = await options.runQualityCheck(id, opts);
        if (!result) {
          sendJson(res, 404, { error: 'Session not found' });
          return;
        }
        sendJson(res, 200, result);
        return;
      }

      const reconcileMatch = /^sessions\/([^/]+)\/reconcile$/.exec(pathPart);
      if (method === 'POST' && reconcileMatch) {
        if (typeof options.reconcileSession !== 'function') {
          sendJson(res, 501, { error: 'SAP live reconcile is not configured' });
          return;
        }
        const id = decodeURIComponent(reconcileMatch[1]);
        const raw = await readBody(req);
        let opts: ReconcileOptions = {};
        if (raw.trim()) {
          try {
            const body = JSON.parse(raw) as Record<string, unknown>;
            if (typeof body.checkInactive === 'boolean') opts.checkInactive = body.checkInactive;
            if (typeof body.checkDrift === 'boolean') opts.checkDrift = body.checkDrift;
            if (typeof body.filePath === 'string' && body.filePath.trim()) {
              opts.filePath = body.filePath.trim();
            }
          } catch {
            sendJson(res, 400, { error: 'Invalid JSON body' });
            return;
          }
        }
        const result = await options.reconcileSession(id, opts);
        if (!result) {
          sendJson(res, 404, { error: 'Session not found' });
          return;
        }
        sendJson(res, 200, result);
        return;
      }

      const liveDriftMatch = /^sessions\/([^/]+)\/live-drift$/.exec(pathPart);
      if (method === 'GET' && liveDriftMatch) {
        if (typeof options.getLiveDriftDiff !== 'function') {
          sendJson(res, 501, { error: 'SAP live drift is not configured' });
          return;
        }
        const id = decodeURIComponent(liveDriftMatch[1]);
        const filePath = url.searchParams.get('file') ?? '';
        if (!filePath) {
          sendJson(res, 400, { error: 'Missing required query parameter: file' });
          return;
        }
        const diff = await options.getLiveDriftDiff(id, filePath);
        if (!diff) {
          sendJson(res, 404, { error: 'Live drift target not found for session/file' });
          return;
        }
        sendJson(res, 200, { diff });
        return;
      }

      const diffMatch = /^sessions\/([^/]+)\/diff$/.exec(pathPart);
      if (method === 'GET' && diffMatch) {
        const id = decodeURIComponent(diffMatch[1]);
        const filePath = url.searchParams.get('file') ?? '';
        const turn = url.searchParams.get('turn') ?? 'all';
        const dshSession = url.searchParams.get('dshSession') || undefined;
        if (!filePath) {
          sendJson(res, 400, { error: 'Missing required query parameter: file' });
          return;
        }
        const diff = await store.getDiffDetail(id, filePath, turn, dshSession);
        if (!diff) {
          sendJson(res, 404, { error: 'Diff not found for session/file' });
          return;
        }
        sendJson(res, 200, { diff });
        return;
      }

      const sessionMatch = /^sessions\/([^/]+)$/.exec(pathPart);
      if (sessionMatch) {
        const id = decodeURIComponent(sessionMatch[1]);
        if (method === 'GET') {
          const session = await store.getSession(id);
          if (!session) {
            sendJson(res, 404, { error: 'Session not found' });
            return;
          }
          sendJson(res, 200, { session });
          return;
        }
        if (method === 'DELETE') {
          const deleted = await store.deleteSession(id);
          if (!deleted) {
            sendJson(res, 404, { error: 'Session not found' });
            return;
          }
          sendJson(res, 200, { ok: true });
          return;
        }
      }

      if (method === 'POST' && pathPart === 'sap/biz/interface-xray') {
        if (typeof options.runSapInterfaceXray !== 'function') {
          sendJson(res, 501, { error: 'Interface payload X-Ray is not configured' });
          return;
        }
        const raw = await readBody(req);
        let body: Record<string, unknown>;
        try {
          body = raw.trim() ? (JSON.parse(raw) as Record<string, unknown>) : {};
        } catch {
          sendJson(res, 400, { error: 'Invalid JSON body' });
          return;
        }
        const serverName = typeof body.serverName === 'string' ? body.serverName.trim() : '';
        const functionName = typeof body.functionName === 'string' ? body.functionName.trim().toUpperCase() : '';
        const payloadText = typeof body.payloadText === 'string' ? body.payloadText : '';
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing serverName' });
          return;
        }
        if (!functionName) {
          sendJson(res, 400, { error: 'Missing required field: functionName' });
          return;
        }
        if (!payloadText.trim()) {
          sendJson(res, 400, { error: 'Missing required field: payloadText' });
          return;
        }
        const result = await options.runSapInterfaceXray({ serverName, functionName, payloadText });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'POST' && pathPart === 'sap/biz/interface-log-pull') {
        if (typeof options.pullSapInterfaceLogs !== 'function') {
          sendJson(res, 501, { error: 'Interface log pull is not configured' });
          return;
        }
        const raw = await readBody(req);
        let body: Record<string, unknown>;
        try {
          body = raw.trim() ? (JSON.parse(raw) as Record<string, unknown>) : {};
        } catch {
          sendJson(res, 400, { error: 'Invalid JSON body' });
          return;
        }
        const serverName = typeof body.serverName === 'string' ? body.serverName.trim() : '';
        const logTableName = typeof body.logTableName === 'string' ? body.logTableName.trim().toUpperCase() : '';
        const whereClause = typeof body.whereClause === 'string' ? body.whereClause : undefined;
        const maxRows = typeof body.maxRows === 'number' && Number.isFinite(body.maxRows) ? body.maxRows : undefined;
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: 'Invalid or missing serverName' });
          return;
        }
        if (!logTableName) {
          sendJson(res, 400, { error: 'Missing required field: logTableName' });
          return;
        }
        const result = await options.pullSapInterfaceLogs({
          serverName,
          logTableName,
          ...(whereClause ? { whereClause } : {}),
          ...(maxRows !== undefined ? { maxRows } : {}),
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'POST' && pathPart === 'sap/tr-radar') {
        if (typeof options.runSapTrPreFlightRadar !== 'function') {
          sendJson(res, 501, { error: 'TR pre-flight radar is not configured' });
          return;
        }
        const raw = await readBody(req);
        let body: Record<string, unknown>;
        try {
          body = raw.trim() ? (JSON.parse(raw) as Record<string, unknown>) : {};
        } catch {
          sendJson(res, 400, { error: 'Invalid JSON body' });
          return;
        }
        const sourceServer = typeof body.sourceServer === 'string' ? body.sourceServer.trim() : '';
        const targetServer = typeof body.targetServer === 'string' ? body.targetServer.trim() : undefined;
        const trkorr = typeof body.trkorr === 'string' ? body.trkorr.trim().toUpperCase() : '';
        if (!sourceServer || !SAFE_SERVER_RE.test(sourceServer)) {
          sendJson(res, 400, { error: 'Invalid or missing sourceServer' });
          return;
        }
        if (targetServer && !SAFE_SERVER_RE.test(targetServer)) {
          sendJson(res, 400, { error: 'Invalid targetServer' });
          return;
        }
        if (!trkorr) {
          sendJson(res, 400, { error: 'Missing required field: trkorr' });
          return;
        }
        const result = await options.runSapTrPreFlightRadar({
          sourceServer,
          ...(targetServer ? { targetServer } : {}),
          trkorr,
        });
        sendJson(res, 200, result);
        return;
      }

      sendJson(res, 404, { error: `Unknown route: ${method} ${url.pathname}` });
    } catch (err) {
      const status =
        err && typeof err === 'object' && 'statusCode' in err && typeof (err as { statusCode?: unknown }).statusCode === 'number'
          ? (err as { statusCode: number }).statusCode
          : 500;
      sendJson(res, status, { error: err instanceof Error ? err.message : String(err) });
    }
  };
}
