import type {
  AbapAiExplainRequest,
  AbapAiExplainResult,
  AbapDiffSettings,
  AbapFieldValueTraceResult,
  AbapFlowTraceResult,
  AbapMissingDocDiagnosisResult,
  DiffDetailResponse,
  DshLlmModelsResponse,
  FileCommitHistoryItem,
  McpBehaviorEvent,
  McpConnectionsImportResult,
  McpConnectionsListResult,
  McpConnectionTestResult,
  McpServerUpsertInput,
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
  SapObjectRef,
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
  StorageStats,
  TrackerStateSummary,
  TrackingSession,
  TrackingSessionSummary,
} from '../shared/types.ts';

export interface SapLensRpcRequest {
  method: string;
  path: string;
  body?: string;
}

export interface SapLensRpcResponse {
  status: number;
  data: unknown;
}

export type SapLensRpcTransport = (req: SapLensRpcRequest) => Promise<SapLensRpcResponse>;

function getRpcTransport(): SapLensRpcTransport | null {
  if (typeof window !== 'undefined') {
    const fn = (window as unknown as { __SAP_LENS_RPC__?: unknown }).__SAP_LENS_RPC__;
    if (typeof fn === 'function') return fn as SapLensRpcTransport;
  }
  return null;
}

function getApiBase(): string {
  if (typeof window !== 'undefined') {
    const custom = (window as unknown as { __SAP_LENS_API_BASE__?: string }).__SAP_LENS_API_BASE__;
    if (typeof custom === 'string' && custom.trim()) {
      return custom.trim().replace(/\/+$/, '');
    }
  }
  return '/dsh-abap-diff';
}

function getAuthToken(): string {
  if (typeof window !== 'undefined') {
    const tok = (window as unknown as { __SAP_LENS_TOKEN__?: string }).__SAP_LENS_TOKEN__;
    if (typeof tok === 'string' && tok.trim()) return tok.trim();
  }
  return '';
}

function apiUrl(subPath: string): string {
  const base = getApiBase();
  const normalized = subPath.startsWith('/') ? subPath : `/${subPath}`;
  return `${base}${normalized}`;
}

const API_BASE = getApiBase();

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const rpc = getRpcTransport();
  if (rpc) {
    const method = (init?.method || 'GET').toUpperCase();
    const body = typeof init?.body === 'string' ? init.body : undefined;
    const res = await rpc({ method, path: url, ...(body !== undefined ? { body } : {}) });
    if (res.status < 200 || res.status >= 300) {
      throw new Error((res.data as { error?: string })?.error || `HTTP ${res.status}`);
    }
    return res.data as T;
  }

  const resolvedUrl =
    url.startsWith('/dsh-abap-diff') && getApiBase() !== '/dsh-abap-diff'
      ? `${getApiBase()}${url.slice('/dsh-abap-diff'.length)}`
      : url;
  const token = getAuthToken();
  const res = await fetch(resolvedUrl, {
    ...init,
    credentials: token ? 'omit' : 'same-origin',
    cache: 'no-store',
    headers: {
      ...(init?.body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { 'x-sap-lens-token': token } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string })?.error || `HTTP ${res.status}`);
  }
  return data as T;
}

export interface McpEventsQuery {
  dshSession?: string;
  server?: string;
  category?: string;
  status?: string;
  trackingSession?: string;
  q?: string;
  limit?: number;
}

export const abapDiffApi = {
  getState: () => fetchJson<TrackerStateSummary>(`${API_BASE}/state`),
  listSessions: () => fetchJson<{ sessions: TrackingSessionSummary[] }>(`${API_BASE}/sessions`),
  getSession: (id: string) =>
    fetchJson<{ session: TrackingSession }>(`${API_BASE}/sessions/${encodeURIComponent(id)}`),
  getDiff: (id: string, filePath: string, turn: string = 'all', dshSessionId?: string) =>
    fetchJson<{ diff: DiffDetailResponse }>(
      `${API_BASE}/sessions/${encodeURIComponent(id)}/diff?file=${encodeURIComponent(filePath)}&turn=${encodeURIComponent(turn)}${dshSessionId ? `&dshSession=${encodeURIComponent(dshSessionId)}` : ''}`,
    ),
  reconcileSession: (
    id: string,
    opts: { checkInactive?: boolean; checkDrift?: boolean; filePath?: string } = {},
  ) =>
    fetchJson<{ summary: ReconcileSummary; session: TrackingSession }>(
      `${API_BASE}/sessions/${encodeURIComponent(id)}/reconcile`,
      {
        method: 'POST',
        body: JSON.stringify(opts),
      },
    ),
  getLiveDrift: (id: string, filePath: string) =>
    fetchJson<{ diff: DiffDetailResponse }>(
      `${API_BASE}/sessions/${encodeURIComponent(id)}/live-drift?file=${encodeURIComponent(filePath)}`,
    ),
  getFileHistory: (filePath: string, limit = 50) =>
    fetchJson<{ commits: FileCommitHistoryItem[] }>(
      `${API_BASE}/history?file=${encodeURIComponent(filePath)}&limit=${limit}`,
    ),
  getHistoryDiff: (filePath: string, fromCommit: string, toCommit: string) =>
    fetchJson<{ diff: DiffDetailResponse }>(
      `${API_BASE}/history/diff?file=${encodeURIComponent(filePath)}&from=${encodeURIComponent(fromCommit)}&to=${encodeURIComponent(toCommit)}`,
    ),
  runQualityCheck: (
    id: string,
    opts: { kinds?: QualityCheckKind[]; filePath?: string } = {},
  ) =>
    fetchJson<{ summary: QualityRunSummary; session: TrackingSession }>(
      `${API_BASE}/sessions/${encodeURIComponent(id)}/quality-check`,
      {
        method: 'POST',
        body: JSON.stringify(opts),
      },
    ),
  getObjectImpact: (query: {
    serverName: string;
    objectType: string;
    objectName: string;
    objectUrl?: string;
    parent?: string;
  }) => {
    const params = new URLSearchParams({
      server: query.serverName,
      objectType: query.objectType,
      objectName: query.objectName,
    });
    if (query.objectUrl) params.set('objectUrl', query.objectUrl);
    if (query.parent) params.set('parent', query.parent);
    return fetchJson<{ references: SapObjectRef[]; rawText: string; toolUsed: string }>(
      `${API_BASE}/sap/impact?${params.toString()}`,
    );
  },
  searchSapObjects: (serverName: string, query: string, limit = 30, objectType?: string) =>
    fetchJson<{ hits: SapSearchHit[] }>(
      `${API_BASE}/sap/search?server=${encodeURIComponent(serverName)}&q=${encodeURIComponent(query)}&limit=${limit}${objectType ? `&type=${encodeURIComponent(objectType)}` : ''}`,
    ),
  getSapPackageInventory: (serverName: string, packageName: string) =>
    fetchJson<SapPackageInventory>(
      `${API_BASE}/sap/package?server=${encodeURIComponent(serverName)}&package=${encodeURIComponent(packageName)}`,
    ),
  getSapFunctionGroupMembers: (serverName: string, functionGroup: string) =>
    fetchJson<SapFunctionGroupMembers>(
      `${API_BASE}/sap/fugr?server=${encodeURIComponent(serverName)}&name=${encodeURIComponent(functionGroup)}`,
    ),
  readSapObjectSource: (query: {
    serverName: string;
    objectType: string;
    objectName: string;
    includeType?: string;
    parent?: string;
    objectUrl?: string;
    previewRows?: number;
  }) => {
    const params = new URLSearchParams({
      server: query.serverName,
      objectType: query.objectType,
      objectName: query.objectName,
    });
    if (query.includeType) params.set('includeType', query.includeType);
    if (query.parent) params.set('parent', query.parent);
    if (query.objectUrl) params.set('objectUrl', query.objectUrl);
    if (typeof query.previewRows === 'number' && query.previewRows > 0) {
      params.set('previewRows', String(query.previewRows));
    }
    return fetchJson<SapSourceResponse>(`${API_BASE}/sap/source?${params.toString()}`);
  },
  listSapTransports: (serverName: string, user?: string) =>
    fetchJson<{ transports: SapTransportItem[] }>(
      `${API_BASE}/sap/transports?server=${encodeURIComponent(serverName)}${user ? `&user=${encodeURIComponent(user)}` : ''}`,
    ),
  getSapTransportDetail: (serverName: string, trkorr: string) =>
    fetchJson<SapTransportDetail>(
      `${API_BASE}/sap/transport-detail?server=${encodeURIComponent(serverName)}&tr=${encodeURIComponent(trkorr)}`,
    ),
  listSapDumps: (serverName: string, opts: { user?: string; program?: string; limit?: number } = {}) => {
    const params = new URLSearchParams({ server: serverName });
    if (opts.user) params.set('user', opts.user);
    if (opts.program) params.set('program', opts.program);
    if (opts.limit) params.set('limit', String(opts.limit));
    return fetchJson<{ dumps: SapDumpSummary[] }>(`${API_BASE}/sap/dumps?${params.toString()}`);
  },
  getSapDumpDetail: (serverName: string, dumpId: string) =>
    fetchJson<SapDumpDetail>(
      `${API_BASE}/sap/dumps/${encodeURIComponent(dumpId)}?server=${encodeURIComponent(serverName)}`,
    ),
  listSapInactiveObjects: (serverName: string) =>
    fetchJson<{ items: SapInactiveItem[] }>(
      `${API_BASE}/sap/inactive?server=${encodeURIComponent(serverName)}`,
    ),
  getSapTableSchema: (serverName: string, tableName: string, opts?: { forceRefresh?: boolean }) =>
    fetchJson<SapTableSchema>(
      `${API_BASE}/sap/biz/table-schema?server=${encodeURIComponent(serverName)}&table=${encodeURIComponent(tableName)}${opts?.forceRefresh ? '&forceRefresh=1' : ''}`,
    ),
  getSapRelatedTables: (serverName: string, tableName: string, fieldName: string) =>
    fetchJson<SapRelatedTablesResult>(
      `${API_BASE}/sap/biz/related-tables?server=${encodeURIComponent(serverName)}&table=${encodeURIComponent(tableName)}&field=${encodeURIComponent(fieldName)}`,
    ),
  searchSapTablesByFieldText: (
    serverName: string,
    opts: { keyword: string; tablePrefix?: string; limit?: number },
  ) => {
    const p = new URLSearchParams({ server: serverName, q: opts.keyword });
    if (opts.tablePrefix) p.set('prefix', opts.tablePrefix);
    if (opts.limit) p.set('limit', String(opts.limit));
    return fetchJson<SapReverseTableSearchResult>(`${API_BASE}/sap/biz/reverse-search?${p.toString()}`);
  },
  probeSapValueAcrossTables: (payload: { serverName: string; value: string; tables?: string[] }) =>
    fetchJson<SapValueProbeResult>(`${API_BASE}/sap/biz/value-probe`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  investigateSapError: (payload: {
    serverName: string;
    messageInput: string;
    docNumber?: string;
    companyCode?: string;
    plant?: string;
  }) =>
    fetchJson<SapErrorDetectiveResult>(`${API_BASE}/sap/biz/error-detective`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getSapDiagContext: (serverName: string) =>
    fetchJson<SapDiagContextOptions>(
      `${API_BASE}/sap/biz/diag-context?server=${encodeURIComponent(serverName)}`,
    ),
  getSapProgramTexts: (
    serverName: string,
    opts: { programName: string; masterProgram?: string; fieldRefs?: string[] },
  ) => {
    const p = new URLSearchParams({ server: serverName, program: opts.programName });
    if (opts.masterProgram) p.set('master', opts.masterProgram);
    if (opts.fieldRefs && opts.fieldRefs.length > 0) p.set('refs', opts.fieldRefs.join(','));
    return fetchJson<SapProgramTextPool>(`${API_BASE}/sap/biz/program-texts?${p.toString()}`);
  },
  getSapSandboxOptions: (serverName: string) =>
    fetchJson<SapSandboxMasterOptions>(
      `${API_BASE}/sap/biz/sandbox-options?server=${encodeURIComponent(serverName)}`,
    ),
  cloneSapDocForSandbox: (serverName: string, kind: 'PO' | 'MAT' | 'PR', docNumber: string) =>
    fetchJson<SapSandboxCloneResult>(
      `${API_BASE}/sap/biz/sandbox-clone?server=${encodeURIComponent(serverName)}&kind=${encodeURIComponent(kind)}&doc=${encodeURIComponent(docNumber)}`,
    ),
  inspectSapBapi: (serverName: string, functionName: string) =>
    fetchJson<SapBapiInspectResult>(
      `${API_BASE}/sap/biz/bapi-inspect?server=${encodeURIComponent(serverName)}&name=${encodeURIComponent(functionName)}`,
    ),
  getSapBapiTeStructure: (serverName: string, structureName: string) =>
    fetchJson<SapBapiTeStructResult>(
      `${API_BASE}/sap/biz/bapi-te-struct?server=${encodeURIComponent(serverName)}&structure=${encodeURIComponent(structureName)}`,
    ),
  hydrateSapBapiFromDoc: (payload: {
    serverName: string;
    functionName: string;
    docNumber: string;
    sourceKind?: SapBapiHydrateSpec['kind'];
  }) =>
    fetchJson<SapBapiHydrateResult>(`${API_BASE}/sap/biz/bapi-hydrate`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  verifySapBapi: (payload: {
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
  }) =>
    fetchJson<SapBapiVerifyResult>(`${API_BASE}/sap/biz/bapi-verify`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  traceSapAbapFlow: (payload: {
    serverName: string;
    objectName: string;
    objectType?: string;
    sourceText: string;
    inputs?: Record<string, string>;
    entryUnitId?: string;
  }) =>
    fetchJson<AbapFlowTraceResult>(`${API_BASE}/sap/biz/flow-trace`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  diagnoseSapMissingDoc: (payload: {
    serverName: string;
    objectName?: string;
    sourceText: string;
    docValue: string;
    inputs?: Record<string, string>;
    baseTable?: string;
    keyField?: string;
  }) =>
    fetchJson<AbapMissingDocDiagnosisResult>(`${API_BASE}/sap/biz/missing-doc`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  traceSapFieldValue: (payload: {
    serverName: string;
    objectName?: string;
    sourceText: string;
    docValue: string;
    targetField: string;
    inputs?: Record<string, string>;
    baseTable?: string;
    keyField?: string;
  }) =>
    fetchJson<AbapFieldValueTraceResult>(`${API_BASE}/sap/biz/field-value-trace`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  enrichSapFlowMetadata: (payload: {
    serverName: string;
    tables?: string[];
    functions?: string[];
    messages?: Array<{ msgClass: string; msgNo: string }>;
    programName?: string;
    functionGroup?: string;
    textSymbols?: string[];
  }) =>
    fetchJson<SapFlowEnrichResult>(`${API_BASE}/sap/biz/flow-enrich`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listDshLlmModels: () =>
    fetchJson<DshLlmModelsResponse>(`${API_BASE}/sap/biz/llm-models`),
  getLlmConfig: () =>
    fetchJson<SapLensLlmConfigStatus>(`${API_BASE}/sap/biz/llm-config`),
  saveLlmConfig: (payload: SapLensLlmConfigInput) =>
    fetchJson<SapLensLlmConfigStatus>(`${API_BASE}/sap/biz/llm-config`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  explainAbapWithAi: async (payload: AbapAiExplainRequest) => {
    if (typeof window !== 'undefined') {
      const agyExplain = (
        window as unknown as {
          __SAP_LENS_ANTIGRAVITY_EXPLAIN__?: (req: AbapAiExplainRequest) => Promise<AbapAiExplainResult>;
        }
      ).__SAP_LENS_ANTIGRAVITY_EXPLAIN__;
      if (typeof agyExplain === 'function') {
        return agyExplain(payload);
      }
    }
    return fetchJson<AbapAiExplainResult>(`${API_BASE}/sap/biz/ai-explain`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  getSapDocumentPanorama: (
    serverName: string,
    opts: { docType: SapDocPanoramaType; docNumber: string; companyCode?: string; fiscalYear?: string },
  ) => {
    const p = new URLSearchParams({
      server: serverName,
      type: opts.docType,
      doc: opts.docNumber,
    });
    if (opts.companyCode) p.set('bukrs', opts.companyCode);
    if (opts.fiscalYear) p.set('gjahr', opts.fiscalYear);
    return fetchJson<SapDocPanoramaResult>(`${API_BASE}/sap/biz/doc-panorama?${p.toString()}`);
  },
  querySapTableData: (payload: {
    serverName: string;
    tableName?: string;
    joins?: SapJoinClauseInput[];
    sql?: string;
    whereClause?: string;
    fields?: string[];
    maxRows?: number;
  }) =>
    fetchJson<SapTableQueryResult>(`${API_BASE}/sap/biz/query`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  compareSapTableData: (payload: {
    serverA: string;
    serverB: string;
    tableName: string;
    whereClause?: string;
    fields?: string[];
    maxRows?: number;
  }) =>
    fetchJson<SapTableCompareResult>(`${API_BASE}/sap/biz/compare`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listSapAppLogs: (
    serverName: string,
    opts: { object?: string; subObject?: string; program?: string; user?: string; since?: string; limit?: number } = {},
  ) => {
    const p = new URLSearchParams({ server: serverName });
    if (opts.object) p.set('object', opts.object);
    if (opts.subObject) p.set('subObject', opts.subObject);
    if (opts.program) p.set('program', opts.program);
    if (opts.user) p.set('user', opts.user);
    if (opts.since) p.set('since', opts.since);
    if (opts.limit) p.set('limit', String(opts.limit));
    return fetchJson<{ entries: SapAppLogEntry[] }>(`${API_BASE}/sap/biz/app-logs?${p.toString()}`);
  },
  listSapJobs: (
    serverName: string,
    opts: { program?: string; user?: string; status?: string; since?: string; limit?: number } = {},
  ) => {
    const p = new URLSearchParams({ server: serverName });
    if (opts.program) p.set('program', opts.program);
    if (opts.user) p.set('user', opts.user);
    if (opts.status) p.set('status', opts.status);
    if (opts.since) p.set('since', opts.since);
    if (opts.limit) p.set('limit', String(opts.limit));
    return fetchJson<{ jobs: SapJobItem[] }>(`${API_BASE}/sap/biz/jobs?${p.toString()}`);
  },
  readSapSpool: (serverName: string, spoolNumber: string) =>
    fetchJson<{ spoolNumber: string; rawText: string }>(
      `${API_BASE}/sap/biz/spool?server=${encodeURIComponent(serverName)}&number=${encodeURIComponent(spoolNumber)}`,
    ),
  describeSapFunction: (serverName: string, functionName: string) =>
    fetchJson<SapFunctionDescribeResult>(
      `${API_BASE}/sap/biz/function-describe?server=${encodeURIComponent(serverName)}&name=${encodeURIComponent(functionName)}`,
    ),
  executeSapFunction: (payload: {
    serverName: string;
    functionName: string;
    params?: Record<string, unknown>;
    tables?: Record<string, Array<Record<string, unknown>>>;
    mode?: 'rfc' | 'debug_rfc' | 'abap';
    testRun?: boolean;
    commit?: boolean;
  }) =>
    fetchJson<SapFunctionExecuteResult>(`${API_BASE}/sap/biz/function-execute`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  analyzeInterfaceXray: (payload: {
    serverName: string;
    functionName: string;
    payloadText: string;
  }) =>
    fetchJson<SapInterfaceXrayResult>(`${API_BASE}/sap/biz/interface-xray`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  pullInterfaceLogs: (payload: {
    serverName: string;
    logTableName: string;
    whereClause?: string;
    maxRows?: number;
  }) =>
    fetchJson<SapInterfaceLogPullResult>(`${API_BASE}/sap/biz/interface-log-pull`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  scanTrRadar: (payload: {
    sourceServer: string;
    targetServer?: string;
    trkorr: string;
  }) =>
    fetchJson<SapTrRadarResult>(`${API_BASE}/sap/tr-radar`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listMcpConnections: () => fetchJson<McpConnectionsListResult>(`${API_BASE}/mcp/connections`),
  upsertMcpConnection: (payload: McpServerUpsertInput) =>
    fetchJson<McpConnectionsListResult>(`${API_BASE}/mcp/connections/upsert`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  toggleMcpConnection: (id: string, disabled: boolean) =>
    fetchJson<McpConnectionsListResult>(`${API_BASE}/mcp/connections/toggle`, {
      method: 'POST',
      body: JSON.stringify({ id, disabled }),
    }),
  deleteMcpConnection: (id: string) =>
    fetchJson<McpConnectionsListResult>(`${API_BASE}/mcp/connections/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  testMcpConnection: (payload: {
    id?: string;
    serverName?: string;
    sapUrl?: string;
    sapUser?: string;
    sapClient?: string;
    sapLanguage?: string;
    sapPassword?: string;
    sapInsecure?: boolean;
  }) =>
    fetchJson<McpConnectionTestResult>(`${API_BASE}/mcp/connections/test`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  probeServers: (serverName?: string) =>
    fetchJson<{ serverInfos: Record<string, SapSystemInfoSnapshot> }>(
      `${API_BASE}/servers/probe`,
      {
        method: 'POST',
        body: JSON.stringify(serverName ? { serverName } : {}),
      },
    ),
  exportSession: (
    id: string,
    format: 'markdown' | 'patch',
    turn: string = 'all',
    dshSessionId?: string,
  ) =>
    fetchJson<{ filename: string; contentType: string; content: string }>(
      `${API_BASE}/sessions/${encodeURIComponent(id)}/export?format=${format}&turn=${encodeURIComponent(turn)}${dshSessionId ? `&dshSession=${encodeURIComponent(dshSessionId)}` : ''}`,
    ),
  listMcpEvents: (query: McpEventsQuery = {}) => {
    const params = new URLSearchParams();
    if (query.dshSession) params.set('dshSession', query.dshSession);
    if (query.server) params.set('server', query.server);
    if (query.category) params.set('category', query.category);
    if (query.status) params.set('status', query.status);
    if (query.trackingSession) params.set('trackingSession', query.trackingSession);
    if (query.q) params.set('q', query.q);
    if (query.limit) params.set('limit', String(query.limit));
    const qs = params.toString();
    return fetchJson<{ events: McpBehaviorEvent[] }>(
      `${API_BASE}/mcp-events${qs ? `?${qs}` : ''}`,
    );
  },
  clearMcpEvents: () =>
    fetchJson<{ removed: number }>(`${API_BASE}/mcp-events/clear`, {
      method: 'POST',
      body: '{}',
    }),
  getStorageStats: () => fetchJson<{ stats: StorageStats }>(`${API_BASE}/storage`),
  runRepoGc: () =>
    fetchJson<{ beforeBytes: number; afterBytes: number; stats: StorageStats }>(
      `${API_BASE}/storage/gc`,
      { method: 'POST', body: '{}' },
    ),
  getSettings: () => fetchJson<{ settings: AbapDiffSettings }>(`${API_BASE}/settings`),
  updateSettings: (patch: Partial<AbapDiffSettings>) =>
    fetchJson<{ settings: AbapDiffSettings }>(`${API_BASE}/settings`, {
      method: 'POST',
      body: JSON.stringify(patch),
    }),
  startSession: (title?: string) =>
    fetchJson<{ session: TrackingSession }>(`${API_BASE}/sessions/start`, {
      method: 'POST',
      body: JSON.stringify(title ? { title } : {}),
    }),
  stopSession: () =>
    fetchJson<{ session: TrackingSession | null }>(`${API_BASE}/sessions/stop`, {
      method: 'POST',
      body: '{}',
    }),
  deleteSession: (id: string) =>
    fetchJson<{ ok: boolean }>(`${API_BASE}/sessions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  purgeEmptySessions: () =>
    fetchJson<{ removed: number }>(`${API_BASE}/sessions/purge-empty`, {
      method: 'POST',
      body: '{}',
    }),
  getPlatformInfo: () => fetchJson<SapLensPlatformInfo>(`${API_BASE}/platform/info`),
  importDetectedMcpConnections: () =>
    fetchJson<McpConnectionsImportResult>(`${API_BASE}/mcp/connections/import-detected`, {
      method: 'POST',
      body: '{}',
    }),
};

// Shared reactive store powered by SSE + slow fallback polling
type StateListener = () => void;

let currentState: TrackerStateSummary | null = null;
let currentError: string | null = null;
const listeners = new Set<StateListener>();
let timer: ReturnType<typeof setTimeout> | null = null;
let eventSource: EventSource | null = null;
let sseConnected = false;
let inFlight = false;

function notify(): void {
  for (const fn of listeners) fn();
}

export async function refreshTrackerState(): Promise<TrackerStateSummary | null> {
  if (inFlight) return currentState;
  inFlight = true;
  try {
    const next = await abapDiffApi.getState();
    currentState = next;
    currentError = null;
    notify();
    return next;
  } catch (err) {
    currentError = err instanceof Error ? err.message : String(err);
    notify();
    return currentState;
  } finally {
    inFlight = false;
  }
}

function connectEventStream(): void {
  if (getRpcTransport()) return;
  if (typeof EventSource === 'undefined' || eventSource) return;
  try {
    const token = getAuthToken();
    const eventsUrl = token
      ? `${apiUrl('/events')}?token=${encodeURIComponent(token)}`
      : apiUrl('/events');
    const es = new EventSource(eventsUrl, { withCredentials: !token });
    es.addEventListener('open', () => {
      sseConnected = true;
    });
    es.addEventListener('update', (ev: MessageEvent) => {
      sseConnected = true;
      try {
        const next = JSON.parse(String(ev.data)) as TrackerStateSummary;
        if (next && typeof next.version === 'number') {
          currentState = next;
          currentError = null;
          notify();
          return;
        }
      } catch {
        // fall through to explicit refresh
      }
      void refreshTrackerState();
    });
    es.addEventListener('error', () => {
      sseConnected = false;
    });
    eventSource = es;
  } catch {
    sseConnected = false;
  }
}

function disconnectEventStream(): void {
  if (eventSource) {
    eventSource.close();
    eventSource = null;
  }
  sseConnected = false;
}

function scheduleNextPoll(): void {
  if (timer !== null) clearTimeout(timer);
  if (listeners.size === 0) {
    timer = null;
    return;
  }
  const isRpcMode = Boolean(getRpcTransport());
  const interval = isRpcMode
    ? (currentState?.runningMcpCount ?? 0) > 0
      ? 5000
      : 15000
    : sseConnected
      ? 15000
      : currentState?.recording || (currentState?.runningMcpCount ?? 0) > 0
        ? 1500
        : 4000;
  timer = setTimeout(async () => {
    if (typeof document === 'undefined' || !document.hidden) {
      await refreshTrackerState();
    }
    scheduleNextPoll();
  }, interval);
}

export function subscribeTrackerState(fn: StateListener): () => void {
  listeners.add(fn);
  if (listeners.size === 1) {
    connectEventStream();
    void refreshTrackerState().then(() => scheduleNextPoll());
  }
  return () => {
    listeners.delete(fn);
    if (listeners.size === 0) {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      disconnectEventStream();
    }
  };
}

export function getTrackerSnapshot(): { state: TrackerStateSummary | null; error: string | null } {
  return { state: currentState, error: currentError };
}

// Lightweight focus handoff when opening workbench from a specific conversation's HeaderPill
let pendingConversationFocus: string | null = null;
const focusListeners = new Set<() => void>();

export function setPendingConversationFocus(dshSessionId?: string): void {
  pendingConversationFocus = dshSessionId ?? null;
  if (pendingConversationFocus) {
    for (const fn of focusListeners) fn();
  }
}

export function consumePendingConversationFocus(): string | null {
  const next = pendingConversationFocus;
  pendingConversationFocus = null;
  return next;
}

export function subscribeConversationFocus(fn: () => void): () => void {
  focusListeners.add(fn);
  return () => {
    focusListeners.delete(fn);
  };
}
