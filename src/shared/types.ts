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

export interface AbapDiffSettings {
  autoStart: boolean;
  maxSessions: number; // 0 = unlimited
  monitorMcp: boolean;
  maxMcpEvents: number;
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
