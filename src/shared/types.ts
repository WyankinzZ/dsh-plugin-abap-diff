export type ChangeKind = 'A' | 'M' | 'D';

export type McpBehaviorCategory =
  | 'read'
  | 'write'
  | 'create'
  | 'delete'
  | 'activate'
  | 'search'
  | 'test'
  | 'transport'
  | 'debug'
  | 'system'
  | 'other';

export type McpBehaviorStatus = 'running' | 'success' | 'error';

export interface McpBehaviorEvent {
  id: string;
  callId: string;
  serverName: string;
  rawToolName: string;
  publicName: string;
  isAbapServer: boolean;
  category: McpBehaviorCategory;
  readOnly: boolean;
  purpose: string;
  targetLabel?: string;
  objectType?: string;
  objectName?: string;
  transport?: string;
  argsSummary: string;
  status: McpBehaviorStatus;
  startedAt: string;
  endedAt?: string;
  durationMs?: number;
  resultSummary?: string;
  errorMessage?: string;
  dshSessionId?: string;
  promptSummary?: string;
  trackingSessionId?: string;
  turnIndex?: number;
  linkedFilePath?: string;
  diffChanged?: boolean;
}

export interface StorageStats {
  repoBytes: number;
  commitsCount: number;
  objectsCount: number;
  sessionsCount: number;
  emptyClosedCount: number;
  mcpEventsCount: number;
}

export type SapEnvTag = 'dev' | 'qas' | 'prd' | 'sandbox' | 'custom';

export interface SapSystemInfoSnapshot {
  sid?: string;
  client?: string;
  user?: string;
  host?: string;
  release?: string;
  fetchedAt: string;
}

export interface ServerWritePolicy {
  allowEditSource?: boolean;
  allowCreateObject?: boolean;
  allowDeleteObject?: boolean;
  allowActivate?: boolean;
  allowTransport?: boolean;
  allowQualityRun?: boolean;
  allowBusinessExec?: boolean;
}

export interface ServerProfile {
  envTag?: SapEnvTag;
  label?: string;
  readOnlyLock?: boolean;
  writePolicy?: ServerWritePolicy;
}

export interface ActiveRunningMcpItem {
  id: string;
  serverName: string;
  rawToolName: string;
  targetLabel?: string;
  startedAt: string;
}

export interface AbapDiffSettings {
  autoStart: boolean;
  maxSessions: number; // 0 = unlimited
  monitorMcp: boolean;
  maxMcpEvents: number;
  serverProfiles?: Record<string, ServerProfile>;
}

export interface ObjectSyncStatus {
  checkedAt: string;
  sapActive?: boolean | null;
  drifted?: boolean;
  driftAdditions?: number;
  driftDeletions?: number;
  error?: string;
}

export interface ReconcileSummary {
  sessionId: string;
  checkedAt: string;
  serversChecked: string[];
  inactiveCheckSupported: boolean;
  activatedUpdated: number;
  deactivatedUpdated: number;
  driftChecked: number;
  driftedCount: number;
  errors: Array<{ filePath?: string; serverName: string; message: string }>;
}

export type QualityCheckKind = 'syntax' | 'atc' | 'unitTest';
export type QualityCheckStatus = 'pass' | 'warn' | 'fail' | 'error';

export interface QualityCheckBadge {
  status: QualityCheckStatus;
  summary: string;
  errors?: number;
  warnings?: number;
  infos?: number;
  passed?: number;
  failed?: number;
  checkedAt: string;
  stale?: boolean;
  mcpEventId?: string;
}

export interface ObjectQualityState {
  syntax?: QualityCheckBadge;
  atc?: QualityCheckBadge;
  unitTest?: QualityCheckBadge;
}

export interface TouchedObjectRecord {
  filePath: string;
  serverName: string;
  objectType: string;
  objectName: string;
  includeType?: string;
  methodName?: string;
  language?: string;
  packageName?: string;
  dshSessionId?: string;
  objectUrl?: string;
  changeKind: ChangeKind;
  active: boolean | null;
  transport?: string;
  additions: number;
  deletions: number;
  lastTool: string;
  updatedAt: string;
  externalPreEdit?: boolean;
  syncStatus?: ObjectSyncStatus;
  quality?: ObjectQualityState;
}

export interface FailedToolCall {
  toolName: string;
  objectKey: string;
  error: string;
  at: string;
  dshSessionId?: string;
}

export interface TurnRecord {
  turnIndex: number;
  dshSessionId?: string;
  promptSummary: string;
  startedAt: string;
  endedAt?: string;
  baseCommit: string;
  endCommit: string;
  files: TouchedObjectRecord[];
}

export interface ConversationSummary {
  dshSessionId: string;
  title: string;
  turnsCount: number;
  filesCount: number;
  additions: number;
  deletions: number;
  lastUpdatedAt: string;
  files: TouchedObjectRecord[];
}

export interface TrackingSession {
  id: string;
  title: string;
  status: 'recording' | 'closed';
  startedAt: string;
  stoppedAt?: string;
  baseCommit: string;
  headCommit: string;
  turns: TurnRecord[];
  files: TouchedObjectRecord[];
  conversations: ConversationSummary[];
  failedCalls: FailedToolCall[];
}

export interface TrackingSessionSummary {
  id: string;
  title: string;
  status: 'recording' | 'closed';
  startedAt: string;
  stoppedAt?: string;
  turnsCount: number;
  filesCount: number;
  additions: number;
  deletions: number;
  inactiveCount: number;
  mcpCallsCount?: number;
}

export interface TrackerStateSummary {
  recording: boolean;
  activeSessionId: string | null;
  version: number;
  diffVersion: number;
  mcpVersion: number;
  repoPath: string;
  serversDetected: string[];
  settings: AbapDiffSettings;
  mcpEventsCount: number;
  runningMcpCount: number;
  activeRunningMcp?: ActiveRunningMcpItem[];
  serverInfos?: Record<string, SapSystemInfoSnapshot>;
  activeSummary: {
    filesCount: number;
    additions: number;
    deletions: number;
    turnsCount: number;
    inactiveCount: number;
  } | null;
}

export interface DiffDetailResponse {
  filePath: string;
  baseCommit: string;
  headCommit: string;
  changeKind: ChangeKind;
  beforeText: string;
  afterText: string;
  additions: number;
  deletions: number;
  unifiedPatch: string;
}

export interface FileCommitHistoryItem {
  commitHash: string;
  shortHash: string;
  date: string;
  message: string;
  sourceKind: 'baseline' | 'external' | 'ai' | 'other';
  toolName?: string;
}

export interface QualityRunSummary {
  sessionId: string;
  checkedAt: string;
  kinds: QualityCheckKind[];
  checkedCount: number;
  passedCount: number;
  warnCount: number;
  failCount: number;
  skippedCount: number;
  errors: Array<{ filePath?: string; kind: QualityCheckKind; message: string }>;
}

export interface SapObjectRef {
  objectType: string;
  objectName: string;
  description?: string;
  packageName?: string;
  objectUrl?: string;
  parent?: string;
}

export interface SapSearchHit {
  serverName: string;
  objectType: string;
  objectName: string;
  description?: string;
  packageName?: string;
  objectUrl?: string;
  parent?: string;
}

export interface SapSourceResponse {
  serverName: string;
  objectType: string;
  objectName: string;
  includeType?: string;
  parent?: string;
  language: 'abap' | 'cds' | 'json';
  sourceText: string;
  fetchedAt: string;
  tablePreviewText?: string;
}

export interface SapTransportItem {
  trkorr: string;
  type?: string;
  status?: string;
  statusText?: string;
  bucket?: string;
  owner?: string;
  description?: string;
  targetSystem?: string;
  tasksCount?: number;
}

export interface SapTransportObject {
  pgmid?: string;
  objectType: string;
  rawType?: string;
  objectName: string;
  info?: string;
}

export interface SapTransportTask {
  trkorr: string;
  owner?: string;
  type?: string;
  status?: string;
  statusText?: string;
  description?: string;
  objects: SapTransportObject[];
}

export interface SapTransportDetail {
  trkorr: string;
  owner?: string;
  description?: string;
  type?: string;
  status?: string;
  statusText?: string;
  targetSystem?: string;
  changedAt?: string;
  client?: string;
  objects: SapTransportObject[];
  tasks: SapTransportTask[];
}

export interface SapDumpSummary {
  dumpId: string;
  exceptionType?: string;
  program?: string;
  user?: string;
  date?: string;
  time?: string;
  summary?: string;
}

export interface SapDumpDetail {
  dumpId: string;
  summary?: string;
  rawText: string;
}

export interface SapInactiveItem {
  serverName: string;
  objectType: string;
  objectName: string;
  objectUrl?: string;
  parent?: string;
}

export interface SapPackageInventory {
  serverName: string;
  packageName: string;
  description?: string;
  subpackages: Array<{ name: string; description?: string }>;
  objects: SapSearchHit[];
  fetchedAt: string;
}

export interface SapFunctionGroupMembers {
  serverName: string;
  functionGroup: string;
  functions: Array<{ name: string; description?: string }>;
  includes: string[];
  fetchedAt: string;
}

export interface SapTableFieldMeta {
  fieldName: string;
  isKey: boolean;
  dataElement?: string;
  domainName?: string;
  convExit?: string;
  fixedValues?: Record<string, string>;
  dataType?: string;
  length?: number;
  description?: string;
  position: number;
}

export interface SapTableSchema {
  serverName: string;
  tableName: string;
  description?: string;
  fields: SapTableFieldMeta[];
  fetchedAt: string;
}

export interface SapTableColumnMeta {
  name: string;
  label?: string;
  type?: string;
  isKey?: boolean;
  domainName?: string;
  convExit?: string;
  fixedValues?: Record<string, string>;
  sourceTable?: string;
  sourceAlias?: string;
  sourceField?: string;
}

export interface SapTableQueryResult {
  serverName: string;
  tableName?: string;
  sql: string;
  columns: SapTableColumnMeta[];
  rows: Array<Record<string, unknown>>;
  rowCount: number;
  truncated: boolean;
  currencyDecimals?: Record<string, number>;
  fetchedAt: string;
}

export type SapDocPanoramaType = 'PO' | 'SO' | 'MATDOC' | 'FI';

export interface SapDocPanoramaMetric {
  label: string;
  value: string;
  tone?: 'neutral' | 'ok' | 'warn' | 'err';
}

export interface SapDocPanoramaBlocker {
  severity: 'ok' | 'warn' | 'err';
  title: string;
  detail: string;
  stageTable?: string;
}

export interface SapDocPanoramaStage {
  id: string;
  title: string;
  tableName: string;
  status: 'ok' | 'warn' | 'err' | 'empty';
  summary: string;
  columns: SapTableColumnMeta[];
  rows: Array<Record<string, unknown>>;
  whereHint?: string;
}

export interface SapDocPanoramaResult {
  serverName: string;
  docType: SapDocPanoramaType;
  docNumber: string;
  title: string;
  subtitle?: string;
  overallStatus: 'ok' | 'warn' | 'err';
  metrics: SapDocPanoramaMetric[];
  blockers: SapDocPanoramaBlocker[];
  stages: SapDocPanoramaStage[];
  currencyDecimals?: Record<string, number>;
  fetchedAt: string;
}

export interface SapJoinPair {
  leftAlias: string;
  leftField: string;
  rightField: string;
}

export interface SapJoinClauseInput {
  alias: string;
  tableName: string;
  joinType: 'INNER' | 'LEFT';
  onPairs: SapJoinPair[];
}

export interface SapRelatedTableItem {
  tableName: string;
  description?: string;
  fieldName: string;
  isKey: boolean;
  relation: 'fk' | 'same_element';
}

export interface SapRelatedTablesResult {
  serverName: string;
  tableName: string;
  fieldName: string;
  dataElement?: string;
  items: SapRelatedTableItem[];
}

export interface SapReverseTableHit {
  tableName: string;
  tableDesc?: string;
  fieldName?: string;
  fieldDesc?: string;
  dataElement?: string;
  isKey?: boolean;
  matchKind: 'table' | 'field';
}

export interface SapReverseTableSearchResult {
  serverName: string;
  keyword: string;
  items: SapReverseTableHit[];
}

export interface SapValueProbeHit {
  tableName: string;
  tableDesc?: string;
  matchedFields: string[];
  rowCount: number;
  truncated: boolean;
  whereClause: string;
  sampleRow?: Record<string, unknown>;
}

export interface SapValueProbeResult {
  serverName: string;
  value: string;
  scannedCount: number;
  hits: SapValueProbeHit[];
  fetchedAt: string;
}

export interface CustomFieldDictEntry {
  id: string;
  tableName: string;
  fieldName: string;
  fieldLabel?: string;
  statusMap: Record<string, string>;
  note?: string;
  updatedAt: string;
}

export interface SapTableCompareDiffField {
  field: string;
  label?: string;
  valueA: string;
  valueB: string;
}

export interface SapTableCompareRow {
  keyDisplay: string;
  keyValues: Record<string, string>;
  status: 'onlyA' | 'onlyB' | 'diff' | 'same';
  rowA?: Record<string, unknown>;
  rowB?: Record<string, unknown>;
  diffs?: SapTableCompareDiffField[];
}

export interface SapTableCompareResult {
  serverA: string;
  serverB: string;
  tableName: string;
  keyFields: string[];
  columns: SapTableColumnMeta[];
  rows: SapTableCompareRow[];
  summary: {
    onlyA: number;
    onlyB: number;
    diff: number;
    same: number;
    totalA: number;
    totalB: number;
  };
  fetchedAt: string;
}

export interface SapAppLogMessage {
  number?: string;
  type?: string;
  id?: string;
  no?: string;
  text: string;
  timestamp?: string;
}

export interface SapAppLogEntry {
  logNumber: string;
  object?: string;
  subObject?: string;
  program?: string;
  user?: string;
  at?: string;
  messageCount: number;
  messages: SapAppLogMessage[];
}

export interface SapJobStep {
  step: number;
  program?: string;
  variant?: string;
  user?: string;
  status?: string;
  spoolNumber?: string;
}

export interface SapJobItem {
  name: string;
  count: string;
  status: string;
  statusText?: string;
  user?: string;
  server?: string;
  started?: string;
  ended?: string;
  duration?: string;
  steps: SapJobStep[];
}

export interface SapFunctionParamMeta {
  name: string;
  paramType: 'I' | 'E' | 'C' | 'T' | string;
  structure?: string;
  defaultVal?: string;
  optional: boolean;
  description?: string;
}

export interface SapFunctionDescribeResult {
  serverName: string;
  functionName: string;
  description?: string;
  params: SapFunctionParamMeta[];
  fetchedAt: string;
}

export interface SapFunctionExecuteResult {
  serverName: string;
  functionName: string;
  mode: 'rfc' | 'debug_rfc' | 'abap';
  testRun: boolean;
  committed: boolean;
  success: boolean;
  durationMs: number;
  result?: unknown;
  returnMessages: Array<{ type?: string; id?: string; number?: string; message: string }>;
  rawText: string;
  executedAt: string;
}

export interface McpServerConfigEntry {
  id: string;
  serverName: string;
  disabled?: boolean;
  transport: string;
  command: string;
  args: string[];
  cwd?: string;
  toolCallTimeoutMs?: number;
  reconnectEnabled?: boolean;
  reconnectMaxAttempts?: number;
  env: Record<string, string>;
  sapUrl?: string;
  sapUser?: string;
  sapClient?: string;
  sapLanguage?: string;
  sapMode?: string;
  sapAllowedPackages?: string;
  sapInsecure?: boolean;
  sapEnableTransports?: boolean;
  sapAllowTransportableEdits?: boolean;
  hasPassword?: boolean;
  cliReadOnly?: boolean;
  cliBlockFreeSql?: boolean;
  useMirror?: boolean;
  vspBinaryPath?: string;
  mirrorScriptPath?: string;
  liveConnected?: boolean;
}

export interface McpServerUpsertInput {
  originalId?: string;
  id?: string;
  serverName: string;
  disabled?: boolean;
  command?: string;
  cwd?: string;
  toolCallTimeoutMs?: number;
  sapUrl: string;
  sapUser: string;
  sapClient: string;
  sapLanguage?: string;
  sapPassword?: string;
  sapMode?: 'hyperfocused' | 'expert';
  sapAllowedPackages?: string;
  sapInsecure?: boolean;
  sapEnableTransports?: boolean;
  sapAllowTransportableEdits?: boolean;
  cliReadOnly?: boolean;
  cliBlockFreeSql?: boolean;
  useMirror?: boolean;
  vspBinaryPath?: string;
  mirrorScriptPath?: string;
}

export interface McpConnectionsListResult {
  profileName: string;
  configPath: string;
  configExists: boolean;
  defaults: {
    nodePath: string;
    vspBinaryPath: string;
    mirrorScriptPath: string;
    cwd: string;
    mirrorAvailable: boolean;
    vspAvailable: boolean;
  };
  servers: McpServerConfigEntry[];
}

export interface McpConnectionTestResult {
  reachable: boolean;
  authOk?: boolean;
  statusCode?: number;
  latencyMs: number;
  message: string;
}

export type SapLensRuntimeMode = 'dsh' | 'standalone' | 'vscode' | 'antigravity';

export interface AgentMcpSnippet {
  agentId: 'qoder' | 'cursor' | 'claude' | 'vscode' | 'antigravity' | 'windsurf';
  agentLabel: string;
  configPathHint: string;
  singleServerJson: string;
  hubJson: string;
}

export interface SapLensPlatformInfo {
  runtimeMode: SapLensRuntimeMode;
  version: string;
  hotReloadSupported: boolean;
  daemonUrl?: string;
  dataDir?: string;
  configPath?: string;
  detectedSources?: Array<{ source: string; path: string; count: number }>;
  agentSnippets?: AgentMcpSnippet[];
}

export interface McpConnectionsImportResult {
  imported: number;
  skipped: number;
  sources: string[];
  list: McpConnectionsListResult;
}

export interface ProxyToolDefinition {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

export interface ProxyToolCallResult {
  content: Array<{ type: string; text: string }>;
  isError?: boolean;
}

export type SavedBizFilterOp =
  | 'eq'
  | 'ne'
  | 'like'
  | 'gt'
  | 'ge'
  | 'lt'
  | 'le'
  | 'in'
  | 'empty'
  | 'not_empty';

export interface SavedBizQueryFilterRule {
  field: string;
  op: SavedBizFilterOp;
  value: string;
}

export interface SavedBizQuery {
  id: string;
  label: string;
  tableName?: string;
  joins?: SapJoinClauseInput[];
  selectedFields?: string[];
  whereClause?: string;
  filters?: SavedBizQueryFilterRule[];
  filterJoin?: 'AND' | 'OR';
  sql?: string;
  maxRows?: number;
  serverName?: string;
  note?: string;
  pinned?: boolean;
  updatedAt?: string;
}

export interface SavedPanoramaFavorite {
  id: string;
  label: string;
  docType: SapDocPanoramaType;
  docNumber: string;
  companyCode?: string;
  fiscalYear?: string;
  serverName?: string;
  note?: string;
  pinned?: boolean;
  updatedAt?: string;
}

export interface SapErrorMessageMatch {
  arbgb: string;
  msgnr: string;
  text: string;
  language?: string;
}

export interface SapErrorCodeHit {
  objectName: string;
  objectType: string;
  uri?: string;
  highlightLine?: number;
  startLine?: number;
  snippet?: string;
  conditionSummary?: string;
  referencedTables?: string[];
}

export interface SapErrorEvidenceItem {
  id: string;
  kind: 't100' | 'code' | 'table' | 'period' | 'dump' | 'job' | 'master';
  status: 'err' | 'warn' | 'ok' | 'info';
  title: string;
  detail: string;
  tableName?: string;
  whereHint?: string;
  columns?: SapTableColumnMeta[];
  rows?: Array<Record<string, unknown>>;
}

export interface SapErrorDetectiveStep {
  step: string;
  status: 'ok' | 'warn' | 'empty';
  summary: string;
  durationMs: number;
}

export interface SapErrorDetectiveVerdict {
  severity: 'err' | 'warn' | 'ok';
  confidence: 'high' | 'medium' | 'low';
  headline: string;
  rootCause: string;
  suggestedFix: string;
  actionTable?: string;
  actionWhere?: string;
  actionDocType?: SapDocPanoramaType;
  actionDocNumber?: string;
}

export interface SapErrorDetectiveResult {
  serverName: string;
  input: {
    messageInput: string;
    docNumber?: string;
    companyCode?: string;
    plant?: string;
  };
  parsedMessage?: {
    arbgb?: string;
    msgnr?: string;
    keyword?: string;
  };
  verdict: SapErrorDetectiveVerdict;
  t100Matches: SapErrorMessageMatch[];
  codeHits: SapErrorCodeHit[];
  evidences: SapErrorEvidenceItem[];
  stepsLog: SapErrorDetectiveStep[];
  fetchedAt: string;
  isDemo?: boolean;
}

export interface SapDiagContextOptions {
  serverName: string;
  companies: Array<{ code: string; name: string }>;
  plants: Array<{ code: string; name: string }>;
  recentDumps: Array<{
    id: string;
    error: string;
    program?: string;
    user?: string;
    date?: string;
    time?: string;
  }>;
  recentFailedJobs: Array<{
    name: string;
    count: string;
    program?: string;
    user?: string;
    started?: string;
  }>;
  customMessages: Array<{ arbgb: string; msgnr: string; text: string }>;
  fetchedAt: string;
}

export interface SapProgramTextPool {
  serverName: string;
  programName: string;
  resolvedFrom?: string;
  language?: string;
  selections: Record<string, string>;
  symbols: Record<string, string>;
  headings: Record<string, string>;
  ddicLabels?: Record<string, string>;
  fetchedAt: string;
}

export interface SapSandboxMasterOptions {
  serverName: string;
  companies: Array<{ code: string; name: string }>;
  plants: Array<{ code: string; name: string }>;
  purchOrgs: Array<{ code: string; name: string }>;
  purchGroups: Array<{ code: string; name: string }>;
  storageLocs: Array<{ plant: string; code: string; name: string }>;
  vendors: Array<{ code: string; name: string }>;
  materials: Array<{ code: string; name: string; unit?: string; matGroup?: string; matType?: string }>;
  recentPos: Array<{ docNumber: string; compCode?: string; vendor?: string; docType?: string }>;
  fetchedAt: string;
}

export interface SapSandboxCloneResult {
  serverName: string;
  kind: 'PO' | 'MAT' | 'PR';
  docNumber: string;
  header: Record<string, string>;
  items: Array<Record<string, string>>;
  fetchedAt: string;
}

export interface SapBapiStructField {
  fieldName: string;
  dataType?: string;
  length?: number;
  description?: string;
  convExit?: string;
  isKey?: boolean;
}

export interface SapBapiXPair {
  dataParam: string;
  xParam: string;
  paramType: 'I' | 'T';
}

export interface SapBapiTeStructCandidate {
  structure: string;
  xStructure?: string;
  label: string;
  keyFields: string[];
}

export interface SapBapiHydrateSpec {
  kind: 'PO' | 'MATDOC' | 'PR' | 'MAT' | 'SO' | 'FI' | 'IV' | 'GENERIC';
  label: string;
  placeholder: string;
  tableName: string;
  keyField: string;
}

export interface SapBapiRecentDocItem {
  docNumber: string;
  subtitle?: string;
}

export interface SapBapiExtensionEntry {
  id: string;
  structure: string;
  xStructure?: string;
  autoX: boolean;
  values: Record<string, string>;
}

export interface SapBapiExtensionSegment {
  fieldName: string;
  description?: string;
  dataType?: string;
  offset: number;
  length: number;
  rawValue: string;
  paddedValue: string;
  truncated?: boolean;
  isKey?: boolean;
  isCustom?: boolean;
}

export interface SapBapiTeStructResult {
  serverName: string;
  structure: string;
  xStructure?: string;
  fields: SapBapiStructField[];
  xFields: SapBapiStructField[];
  fetchedAt: string;
}

export interface SapBapiHydrateResult {
  serverName: string;
  functionName: string;
  sourceKind: SapBapiHydrateSpec['kind'];
  docNumber: string;
  summary: string;
  params: Record<string, unknown>;
  tables: Record<string, Array<Record<string, unknown>>>;
  extensionEntries: SapBapiExtensionEntry[];
  verifyTable?: string;
  verifyWhere?: string;
  fetchedAt: string;
}

export interface SapBapiInspectResult {
  serverName: string;
  functionName: string;
  description?: string;
  isBapi: boolean;
  supportsTestRun: boolean;
  requiresCommit: boolean;
  supportsExtensionIn?: boolean;
  returnParam?: string;
  returnParamType?: 'E' | 'T';
  exportDocParams: string[];
  xPairs: SapBapiXPair[];
  teStructCandidates?: SapBapiTeStructCandidate[];
  hydrateSupported?: SapBapiHydrateSpec;
  recentDocs?: SapBapiRecentDocItem[];
  params: SapFunctionParamMeta[];
  structFields: Record<string, SapBapiStructField[]>;
  suggestedVerify?: {
    tableName: string;
    keyField: string;
    docType?: SapDocPanoramaType;
    hint?: string;
  };
  fetchedAt: string;
  isDemo?: boolean;
}

export interface SapBapiPreflightIssue {
  id: string;
  severity: 'err' | 'warn';
  code:
    | 'MISSING_X_FLAG'
    | 'MISSING_ROW_KEY_X'
    | 'MISSING_COMMIT'
    | 'STATELESS_RFC_NO_COMMIT'
    | 'TESTRUN_ACTIVE'
    | 'UNPADDED_ALPHA'
    | 'MISSING_REQUIRED'
    | 'EXTENSIONIN_MISSING_X'
    | 'EXTENSIONIN_OVERFLOW';
  title: string;
  detail: string;
  paramName?: string;
  fieldName?: string;
  autoFixable?: boolean;
}

export interface SapBapiFieldDiff {
  field: string;
  label?: string;
  before: string;
  after: string;
}

export interface SapBapiDbProof {
  tableName: string;
  whereClause: string;
  beforeCount: number;
  afterCount: number;
  rowDelta: number;
  fieldDiffs: SapBapiFieldDiff[];
  beforeSample?: Record<string, unknown>;
  afterSample?: Record<string, unknown>;
  changed: boolean;
  error?: string;
}

export interface SapBapiSm13Item {
  vbkey: string;
  program?: string;
  tcode?: string;
  user?: string;
  date?: string;
  time?: string;
  errText?: string;
}

export interface SapBapiVerifyStep {
  step: string;
  status: 'ok' | 'warn' | 'err' | 'skip';
  summary: string;
  durationMs: number;
}

export interface SapBapiVerifyVerdict {
  status: 'verified_write' | 'silent_failure' | 'testrun_ok' | 'bapi_error' | 'executed_unverified';
  headline: string;
  explanation: string;
  suspectedReasons: string[];
  suggestedFix: string;
  createdDoc?: { docType: SapDocPanoramaType; docNumber: string };
}

export interface SapBapiVerifyResult {
  serverName: string;
  functionName: string;
  mode: 'abap' | 'rfc' | 'debug_rfc';
  testRun: boolean;
  commit: boolean;
  verdict: SapBapiVerifyVerdict;
  preflightIssues: SapBapiPreflightIssue[];
  returnMessages: Array<{ type: string; id?: string; number?: string; message: string }>;
  dbProof?: SapBapiDbProof;
  sm13Failures: SapBapiSm13Item[];
  stepsLog: SapBapiVerifyStep[];
  abapSnippet: string;
  durationMs: number;
  rawText?: string;
  executedAt: string;
  isDemo?: boolean;
}

export interface AbapFlowTraceParamSpec {
  name: string;
  kind: 'PARAM' | 'SELOPT' | 'CHECKBOX' | 'IMPORT';
  label?: string;
  fieldRef?: string;
  defaultValue?: string;
}

export type AbapFlowTraceNodeStatus = 'hit' | 'skipped' | 'blocked' | 'simulated';

export interface AbapFlowTraceNodeResult {
  nodeId: string;
  status: AbapFlowTraceNodeStatus;
  badgeText: string;
  detail?: string;
  sql?: string;
  rowCount?: number;
  sampleRows?: Array<Record<string, unknown>>;
  conditionResult?: boolean;
  resolvedMessage?: string;
  variablesSnapshot?: Record<string, string>;
}

export interface AbapFlowTraceStep {
  seq: number;
  nodeId?: string;
  unitId?: string;
  unitName?: string;
  line: number;
  kind: 'query' | 'branch' | 'loop' | 'call' | 'throw' | 'write' | 'info';
  status: AbapFlowTraceNodeStatus;
  title: string;
  detail: string;
}

export interface AbapFlowLoopIterationSnapshot {
  rowIndex: number;
  tableName: string;
  label: string;
  outcome: 'completed' | 'blocked';
  headline: string;
  rowData: Record<string, unknown>;
  blockedLine?: number;
  blockedMessage?: string;
  blockedNodeId?: string;
  blockedUnitId?: string;
  nodeResults: Record<string, AbapFlowTraceNodeResult>;
  unitStatuses: Record<string, AbapFlowTraceNodeStatus>;
  hitTableNames: string[];
  hitOutputNames: string[];
  steps: AbapFlowTraceStep[];
}

export interface AbapFlowTraceResult {
  objectName: string;
  serverName?: string;
  isDemo?: boolean;
  outcome: 'completed' | 'blocked' | 'partial';
  headline: string;
  inputsUsed: Record<string, string>;
  queriesExecuted: number;
  blockedLine?: number;
  blockedMessage?: string;
  blockedNodeId?: string;
  blockedUnitId?: string;
  nodeResults: Record<string, AbapFlowTraceNodeResult>;
  unitStatuses: Record<string, AbapFlowTraceNodeStatus>;
  hitTableNames: string[];
  hitOutputNames: string[];
  steps: AbapFlowTraceStep[];
  loopTotalRows?: number;
  activeIterationIndex?: number;
  loopIterations?: AbapFlowLoopIterationSnapshot[];
  durationMs: number;
  tracedAt: string;
}

export interface AbapMissingDocTargetCandidate {
  baseTable: string;
  keyField: string;
  label: string;
  selectLine: number;
  suggestedFields?: string[];
}

export interface AbapMissingDocPredicateAudit {
  rawClause: string;
  columnExpr: string;
  operator: string;
  expectedDisplay: string;
  actualDisplay: string;
  matched: boolean;
  note?: string;
}

export interface AbapMissingDocStage {
  id: string;
  seq: number;
  kind: 'base_table' | 'join_table' | 'where_audit' | 'post_filter' | 'auth_hint';
  title: string;
  tableName?: string;
  whereHint?: string;
  startLine: number;
  endLine: number;
  status: 'pass' | 'eliminated' | 'post_warning' | 'hint' | 'skipped';
  survivingCount?: number;
  summary: string;
  predicates?: AbapMissingDocPredicateAudit[];
  sampleRow?: Record<string, unknown>;
}

export interface AbapMissingDocDiagnosisResult {
  objectName: string;
  serverName?: string;
  isDemo?: boolean;
  docValue: string;
  paddedDocValue: string;
  baseTable: string;
  keyField: string;
  verdict: 'eliminated' | 'passed_all' | 'no_select_found';
  headline: string;
  explanation: string;
  eliminatedStageId?: string;
  eliminatedLine?: number;
  candidates: AbapMissingDocTargetCandidate[];
  stages: AbapMissingDocStage[];
  queriesExecuted: number;
  durationMs: number;
  diagnosedAt: string;
}

export interface SapFlowTcodeRef {
  tcode: string;
  text?: string;
}

export interface SapFlowEnrichResult {
  serverName: string;
  programTitle?: string;
  tcodes?: SapFlowTcodeRef[];
  tableLabels: Record<string, string>;
  fmLabels?: Record<string, string>;
  messageTexts?: Record<string, string>;
  textSymbols: Record<string, string>;
}

export interface DshLlmModelOption {
  provider: string;
  model: string;
  label: string;
  isFast?: boolean;
}

export interface DshLlmModelsResponse {
  available: boolean;
  models: DshLlmModelOption[];
  recommended?: { provider: string; model: string };
}

export interface SapLensLlmConfigStatus {
  configured: boolean;
  source: 'file' | 'env' | 'none';
  provider: string;
  label?: string;
  baseUrl: string;
  model: string;
  hasApiKey: boolean;
}

export interface SapLensLlmConfigInput {
  provider?: string;
  label?: string;
  baseUrl?: string;
  model?: string;
  apiKey?: string;
  clear?: boolean;
}

export type AbapAiExplainScope = 'overview' | 'unit' | 'node';

export interface AbapAiExplainRequest {
  scope: AbapAiExplainScope;
  objectName: string;
  objectType?: string;
  targetId?: string;
  targetName?: string;
  codeSlice: string;
  glossary?: {
    programTitle?: string;
    tcodes?: string[];
    tables?: Record<string, string>;
    functions?: Record<string, string>;
    messages?: Record<string, string>;
    textSymbols?: Record<string, string>;
  };
  provider?: string;
  model?: string;
}

export interface AbapAiExplainResult {
  scope: AbapAiExplainScope;
  targetId?: string;
  targetName?: string;
  purpose: string;
  steps: string[];
  /** Optional short Chinese annotations keyed by unit name or line ref (e.g. "FRM_GET_DATA" or "L105") */
  notes?: Record<string, string>;
  gotcha?: string;
  provider: string;
  model: string;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
    estimatedPromptTokens: number;
  };
  durationMs: number;
  generatedAt: string;
}

export interface AbapTraceableFieldCandidate {
  field: string;
  label?: string;
  kind: 'field' | 'var';
  mutationCount: number;
  readCount: number;
  hasArithmetic?: boolean;
  hasClear?: boolean;
  hasConditional?: boolean;
  sampleExpr?: string;
}

export interface AbapFieldValueOperand {
  expr: string;
  fieldKey: string;
  value: string;
}

export type AbapFieldValueEventKind =
  | 'db_read'
  | 'loop_bind'
  | 'table_lookup'
  | 'compute'
  | 'assign'
  | 'clear'
  | 'output'
  | 'branch_skip';

export interface AbapFieldValueEvent {
  id: string;
  seq: number;
  kind: AbapFieldValueEventKind;
  title: string;
  targetExpr: string;
  line: number;
  endLine: number;
  unitName?: string;
  tableName?: string;
  beforeValue?: string;
  afterValue?: string;
  changed: boolean;
  formulaDisplay?: string;
  conditionTrail?: string[];
  summary: string;
  codeSnippet: string;
  operands?: AbapFieldValueOperand[];
  skipped?: boolean;
  rowContext?: Record<string, string>;
}

export type AbapFieldValueTraceVerdict =
  | 'mutated'
  | 'calculated'
  | 'cleared'
  | 'db_untouched'
  | 'doc_not_found'
  | 'field_not_hit';

export interface AbapFieldValueTraceResult {
  objectName: string;
  serverName?: string;
  isDemo?: boolean;
  baseTable: string;
  keyField: string;
  docValue: string;
  paddedDocValue: string;
  targetField: string;
  targetFieldLabel?: string;
  verdict: AbapFieldValueTraceVerdict;
  initialValue?: string;
  finalValue?: string;
  changedCount: number;
  lastMutatedLine?: number;
  lastMutatedEventId?: string;
  headline: string;
  explanation: string;
  events: AbapFieldValueEvent[];
  skippedEvents: AbapFieldValueEvent[];
  relatedOperands: AbapFieldValueOperand[];
  baseRow?: Record<string, unknown>;
  queriesExecuted: number;
  durationMs: number;
  tracedAt: string;
}

// ── Feature #4: Antigravity Live Co-Pilot Bidirectional Bridge ──────────────
export interface SapLensUiCommand {
  seq: number;
  issuedAt: string;
  tab?: 'diff' | 'explorer' | 'flow' | 'business' | 'mcp' | 'connections';
  bizSubView?: 'data' | 'payload' | 'bapi' | 'panorama' | 'detective' | 'compare' | 'logs' | 'sandbox';
  explorerSubView?: 'objects' | 'transports' | 'tr_radar' | 'dumps' | 'inactive';
  flowMode?: 'macro' | 'micro' | 'missing' | 'field_trace' | 'upgrade';
  serverName?: string;
  targetServerName?: string;
  objectType?: string;
  objectName?: string;
  highlightLine?: number;
  tableName?: string;
  functionName?: string;
  trkorr?: string;
  demoId?: string;
}

export interface SapLensCopilotContext {
  view: string;
  serverName?: string;
  objectName?: string;
  objectType?: string;
  line?: number;
  headline?: string;
  facts?: string[];
}

// ── Feature #1: Interface Payload 4-Stage X-Ray & Replay ────────────────────
export type SapInterfaceFieldStatus =
  | 'landed_match'
  | 'value_transformed'
  | 'unmapped_drop'
  | 'truncated_risk'
  | 'missing_alpha'
  | 'validation_blocked'
  | 'db_mismatch'
  | 'mapped_ready';

export interface SapInterfaceFieldTraceItem {
  id: string;
  /** Stage 1: External JSON / XML leaf path (e.g. "partner.creditCode" or "ITEMS[0].MATNR") */
  externalPath: string;
  externalKey: string;
  rawValue: string;
  rowIndex?: number;
  /** Stage 2: Matched RFC parameter & DDIC field */
  rfcParam?: string;
  rfcParamKind?: 'I' | 'T' | 'C' | 'E';
  rfcStruct?: string;
  rfcField?: string;
  rfcFieldLabel?: string;
  ddicType?: string;
  ddicLength?: number;
  matchConfidence: 'exact' | 'synonym' | 'fuzzy' | 'unmapped';
  /** Stage 3: ABAP code transformation / check inside the RFC */
  transformKind?: 'direct' | 'alpha_pad' | 'value_map' | 'truncate' | 'validation' | 'unreferenced';
  transformSummary?: string;
  codeLine?: number;
  codeSnippet?: string;
  transformedValue?: string;
  /** Stage 4: Downstream BAPI or physical SAP table landing + live DB value */
  targetKind?: 'table' | 'bapi' | 'outbound_fm';
  targetTable?: string;
  targetField?: string;
  targetFieldLabel?: string;
  viaBapi?: string;
  liveDbValue?: string;
  status: SapInterfaceFieldStatus;
  issueHint?: string;
}

export interface SapInterfaceMissingRequiredItem {
  rfcParam: string;
  rfcField?: string;
  label?: string;
  checkedAtLine?: number;
  reason: string;
}

export interface SapInterfaceXrayResult {
  serverName: string;
  functionName: string;
  functionTitle?: string;
  isDemo?: boolean;
  payloadFormat: 'json' | 'xml';
  verdict: 'clean' | 'has_warnings' | 'has_drops_or_blocks';
  headline: string;
  summary: string;
  items: SapInterfaceFieldTraceItem[];
  missingRequired: SapInterfaceMissingRequiredItem[];
  compiledRfcArgs: {
    params: Record<string, unknown>;
    tables: Record<string, Array<Record<string, unknown>>>;
  };
  detectedKeySummary?: string;
  targetTablesProbed: string[];
  stats: {
    totalExternalFields: number;
    mappedCount: number;
    unmappedDropCount: number;
    transformOrRiskCount: number;
    dbVerifiedCount: number;
  };
  analyzedAt: string;
}

export interface SapInterfaceLogRowItem {
  id: string;
  timestamp?: string;
  bizType?: string;
  docKey?: string;
  status?: string;
  message?: string;
  functionName?: string;
  payloadText: string;
  rawRow: Record<string, unknown>;
}

export interface SapInterfaceLogPullResult {
  serverName: string;
  logTableName: string;
  payloadColumn: string;
  rows: SapInterfaceLogRowItem[];
  fetchedAt: string;
}

// ── Feature #3: Transport Request (TR) Go-Live Collision & Dependency Radar ─
export type SapTrRadarFindingKind =
  | 'tmp_bomb'
  | 'missing_in_target'
  | 'inactive_in_dev'
  | 'concurrent_tr_lock'
  | 'target_drift';

export type SapTrRadarSeverity = 'blocker' | 'warning' | 'info';

export interface SapTrDependencyRef {
  refType: 'TABL' | 'TABL_FIELD' | 'FUNC' | 'CLAS' | 'INTF' | 'INCL' | 'PROG' | 'MSAG_MSG';
  refName: string;
  subName?: string;
  usedByObject: string;
  usedByType: string;
  line: number;
  codeSnippet: string;
}

export interface SapTrRadarFinding {
  id: string;
  kind: SapTrRadarFindingKind;
  severity: SapTrRadarSeverity;
  title: string;
  detail: string;
  refType: string;
  refName: string;
  usedByObject?: string;
  usedByType?: string;
  line?: number;
  codeSnippet?: string;
  devPackage?: string;
  lockedInTr?: string;
  lockedByOwner?: string;
  remediation: string;
}

export interface SapTrRadarObjectDiff {
  objectType: string;
  objectName: string;
  statusInTarget: 'identical' | 'modified' | 'new_in_target' | 'hotfix_overwrite_risk' | 'not_code';
  additions: number;
  deletions: number;
  hasInactiveInDev?: boolean;
  otherOpenTrs?: Array<{ trkorr: string; owner?: string }>;
  riskNote?: string;
  devExcerpt?: string;
  targetExcerpt?: string;
}

export interface SapTrRadarResult {
  trkorr: string;
  description?: string;
  owner?: string;
  statusText?: string;
  sourceServer: string;
  targetServer?: string;
  isDemo?: boolean;
  verdict: 'safe' | 'warning' | 'blocked';
  headline: string;
  summary: string;
  objectCount: number;
  dependenciesChecked: number;
  blockerCount: number;
  warningCount: number;
  findings: SapTrRadarFinding[];
  objectDiffs: SapTrRadarObjectDiff[];
  checkedRefs: Array<{
    refType: string;
    refName: string;
    inCurrentTr: boolean;
    existsInTarget: boolean;
    devPackage?: string;
    lockedInTr?: string;
    lockedByOwner?: string;
  }>;
  scannedAt: string;
  durationMs: number;
}
