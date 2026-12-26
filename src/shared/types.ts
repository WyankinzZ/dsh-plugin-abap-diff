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
