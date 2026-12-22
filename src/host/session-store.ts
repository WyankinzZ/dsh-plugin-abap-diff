import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  AbapDiffSettings,
  ActiveRunningMcpItem,
  ChangeKind,
  ConversationSummary,
  DiffDetailResponse,
  FailedToolCall,
  McpBehaviorEvent,
  ObjectQualityState,
  ObjectSyncStatus,
  QualityCheckBadge,
  QualityCheckKind,
  SapEnvTag,
  SapSystemInfoSnapshot,
  ServerProfile,
  ServerWritePolicy,
  StorageStats,
  TouchedObjectRecord,
  TrackerStateSummary,
  TrackingSession,
  TrackingSessionSummary,
  TurnRecord,
} from '../shared/types.ts';
import type { ShadowGitRepo } from './shadow-git.ts';

interface InternalFileRef {
  baseCommit: string;
  endCommit: string;
  record: TouchedObjectRecord;
}

interface InternalTurn {
  turnIndex: number;
  dshSessionId?: string;
  promptSummary: string;
  startedAt: string;
  endedAt?: string;
  baseCommit: string;
  endCommit: string;
  files: Record<string, InternalFileRef>;
}

interface InternalSession {
  id: string;
  title: string;
  status: 'recording' | 'closed';
  startedAt: string;
  stoppedAt?: string;
  baseCommit: string;
  headCommit: string;
  turns: InternalTurn[];
  files: Record<string, InternalFileRef>;
  conversationFiles?: Record<string, Record<string, InternalFileRef>>;
  failedCalls: FailedToolCall[];
}

interface PersistedIndex {
  version: number;
  activeSessionId: string | null;
  sessionIds: string[];
}

interface LegacyPersistedStore {
  activeSessionId: string | null;
  sessions: InternalSession[];
}

export interface SessionStoreOptions {
  readHostConfig?: () => Partial<AbapDiffSettings>;
}

export interface RecordChangeInput {
  serverName: string;
  objectType: string;
  objectName: string;
  includeType?: string;
  methodName?: string;
  language?: string;
  packageName?: string;
  objectUrl?: string;
  filePath: string;
  changeKind: ChangeKind;
  fileBaseCommit: string;
  fileEndCommit: string;
  active: boolean | null;
  transport?: string;
  toolName: string;
  externalPreEdit?: boolean;
  dshSessionId?: string;
}

export interface McpEventFilter {
  dshSessionId?: string;
  serverName?: string;
  category?: string;
  status?: string;
  trackingSessionId?: string;
  q?: string;
  limit?: number;
}

const DEFAULT_MAX_SESSIONS = 50;
const DEFAULT_MAX_MCP_EVENTS = 300;
const UNSCOPED_CONVERSATION_ID = '__unscoped__';
const MCP_SAVE_DEBOUNCE_MS = 400;

export async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return [];
  const limit = Math.max(1, Math.min(concurrency, items.length));
  const results = new Array<R>(items.length);
  let cursor = 0;

  const runWorker = async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx], idx);
    }
  };

  await Promise.all(Array.from({ length: limit }, () => runWorker()));
  return results;
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const int = Math.trunc(value);
  if (int < min) return min;
  if (int > max) return max;
  return int;
}

const VALID_ENV_TAGS = new Set<SapEnvTag>(['dev', 'qas', 'prd', 'sandbox', 'custom']);
const SAFE_SERVER_NAME_RE = /^[A-Za-z0-9_.-]+$/;

export function normalizeServerProfiles(
  raw: unknown,
): Record<string, ServerProfile> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, ServerProfile> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    const trimmedKey = key.trim();
    if (!trimmedKey || !SAFE_SERVER_NAME_RE.test(trimmedKey)) continue;
    if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
    const rec = val as Record<string, unknown>;
    const prof: ServerProfile = {};
    if (typeof rec.envTag === 'string' && VALID_ENV_TAGS.has(rec.envTag as SapEnvTag)) {
      prof.envTag = rec.envTag as SapEnvTag;
    }
    if (typeof rec.label === 'string' && rec.label.trim()) {
      prof.label = rec.label.trim().slice(0, 40);
    }
    if (typeof rec.readOnlyLock === 'boolean') {
      prof.readOnlyLock = rec.readOnlyLock;
    }
    if (rec.writePolicy && typeof rec.writePolicy === 'object' && !Array.isArray(rec.writePolicy)) {
      const wpRaw = rec.writePolicy as Record<string, unknown>;
      const wp: ServerWritePolicy = {};
      const keys: Array<keyof ServerWritePolicy> = [
        'allowEditSource',
        'allowCreateObject',
        'allowDeleteObject',
        'allowActivate',
        'allowTransport',
        'allowQualityRun',
        'allowBusinessExec',
      ];
      for (const k of keys) {
        if (typeof wpRaw[k] === 'boolean') {
          wp[k] = wpRaw[k] as boolean;
        }
      }
      if (Object.keys(wp).length > 0) prof.writePolicy = wp;
    }
    out[trimmedKey] = prof;
  }
  return Object.keys(out).length > 0 ? out : {};
}

function normalizeSettings(
  raw: unknown,
  base: AbapDiffSettings = {
    autoStart: false,
    maxSessions: DEFAULT_MAX_SESSIONS,
    monitorMcp: true,
    maxMcpEvents: DEFAULT_MAX_MCP_EVENTS,
  },
): AbapDiffSettings {
  if (!raw || typeof raw !== 'object') return { ...base };
  const obj = raw as Record<string, unknown>;
  const serverProfiles =
    obj.serverProfiles !== undefined
      ? normalizeServerProfiles(obj.serverProfiles)
      : base.serverProfiles;
  return {
    autoStart: typeof obj.autoStart === 'boolean' ? obj.autoStart : base.autoStart,
    maxSessions:
      obj.maxSessions !== undefined
        ? clampInt(obj.maxSessions, 0, 500, base.maxSessions)
        : base.maxSessions,
    monitorMcp: typeof obj.monitorMcp === 'boolean' ? obj.monitorMcp : base.monitorMcp,
    maxMcpEvents:
      obj.maxMcpEvents !== undefined
        ? clampInt(obj.maxMcpEvents, 10, 2000, base.maxMcpEvents)
        : base.maxMcpEvents,
    ...(serverProfiles !== undefined ? { serverProfiles } : {}),
  };
}

function markQualityStale(prev?: ObjectQualityState): ObjectQualityState | undefined {
  if (!prev) return undefined;
  const next: ObjectQualityState = {};
  if (prev.syntax) next.syntax = { ...prev.syntax, stale: true };
  if (prev.atc) next.atc = { ...prev.atc, stale: true };
  if (prev.unitTest) next.unitTest = { ...prev.unitTest, stale: true };
  return Object.keys(next).length > 0 ? next : undefined;
}

function formatQualitySummaryCell(q?: ObjectQualityState): string {
  if (!q) return '-';
  const parts: string[] = [];
  const pushPart = (label: string, b?: QualityCheckBadge) => {
    if (!b) return;
    parts.push(`${label}:${b.summary}${b.stale ? '(已过期)' : ''}`);
  };
  pushPart('语法', q.syntax);
  pushPart('ATC', q.atc);
  pushPart('单测', q.unitTest);
  return parts.length > 0 ? parts.join(' / ') : '-';
}

function summarizePrompt(text: string): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '对话变更';
  return cleaned.length > 64 ? `${cleaned.slice(0, 64)}…` : cleaned;
}

function formatSessionTitle(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `ABAP 追踪 ${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function safeSessionFilename(id: string): string {
  return `${id.replace(/[^a-zA-Z0-9._-]/g, '_')}.json`;
}

export class SessionStore {
  private readonly dataDir: string;
  private readonly legacyStorePath: string;
  private readonly indexPath: string;
  private readonly sessionsDir: string;
  private readonly mcpEventsPath: string;
  private readonly settingsPath: string;
  private readonly git: ShadowGitRepo;
  private readonly readHostConfig?: () => Partial<AbapDiffSettings>;

  private activeSessionId: string | null = null;
  private sessions: InternalSession[] = [];
  private mcpEvents: McpBehaviorEvent[] = [];
  private settings: AbapDiffSettings = {
    autoStart: false,
    maxSessions: DEFAULT_MAX_SESSIONS,
    monitorMcp: true,
    maxMcpEvents: DEFAULT_MAX_MCP_EVENTS,
  };
  private lastHostAutoStart: boolean | undefined;
  private lastHostMaxSessions: number | undefined;
  private lastHostMonitorMcp: boolean | undefined;
  private lastHostMaxMcpEvents: number | undefined;

  private version = 1;
  private diffVersion = 1;
  private mcpVersion = 1;
  private loaded = false;
  private initPromise: Promise<void> | null = null;
  private startPromise: Promise<TrackingSession> | null = null;
  private serversDetected = new Set<string>();
  private serverInfos = new Map<string, SapSystemInfoSnapshot>();
  private latestPrompts = new Map<string, string>();
  private openTurnByDshSession = new Map<string, number>();
  private saveQueue: Promise<void> = Promise.resolve();
  private tmpSeq = 0;
  private mcpSaveTimer: ReturnType<typeof setTimeout> | null = null;
  private mcpEventsDirty = false;
  private listeners = new Set<() => void>();

  constructor(dataDir: string, git: ShadowGitRepo, options: SessionStoreOptions = {}) {
    this.dataDir = path.resolve(dataDir);
    this.legacyStorePath = path.join(this.dataDir, 'sessions.json');
    this.indexPath = path.join(this.dataDir, 'sessions-index.json');
    this.sessionsDir = path.join(this.dataDir, 'sessions');
    this.mcpEventsPath = path.join(this.dataDir, 'mcp-events.json');
    this.settingsPath = path.join(this.dataDir, 'settings.json');
    this.git = git;
    this.readHostConfig = options.readHostConfig;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private bumpVersion(kind: 'diff' | 'mcp' | 'both' = 'both'): void {
    this.version++;
    if (kind === 'diff' || kind === 'both') this.diffVersion++;
    if (kind === 'mcp' || kind === 'both') this.mcpVersion++;
    for (const fn of this.listeners) {
      try {
        fn();
      } catch {
        // ignore listener failure
      }
    }
  }

  async init(): Promise<void> {
    if (this.loaded) return;
    if (this.initPromise) return this.initPromise;
    this.initPromise = this.doInit();
    try {
      await this.initPromise;
    } finally {
      this.initPromise = null;
    }
  }

  private async doInit(): Promise<void> {
    if (this.loaded) return;
    await this.git.ensureRepo();
    await fs.mkdir(this.sessionsDir, { recursive: true });

    if (existsSync(this.settingsPath)) {
      try {
        const rawSettings = await fs.readFile(this.settingsPath, 'utf8');
        this.settings = normalizeSettings(JSON.parse(rawSettings), this.settings);
      } catch {
        // ignore invalid settings.json
      }
    }

    if (this.readHostConfig) {
      const hostCfg = this.readHostConfig();
      if (typeof hostCfg.autoStart === 'boolean') {
        this.lastHostAutoStart = hostCfg.autoStart;
        this.settings.autoStart = hostCfg.autoStart;
      }
      if (typeof hostCfg.maxSessions === 'number' && Number.isFinite(hostCfg.maxSessions)) {
        const clamped = clampInt(hostCfg.maxSessions, 0, 500, this.settings.maxSessions);
        this.lastHostMaxSessions = clamped;
        this.settings.maxSessions = clamped;
      }
      if (typeof hostCfg.monitorMcp === 'boolean') {
        this.lastHostMonitorMcp = hostCfg.monitorMcp;
        this.settings.monitorMcp = hostCfg.monitorMcp;
      }
      if (typeof hostCfg.maxMcpEvents === 'number' && Number.isFinite(hostCfg.maxMcpEvents)) {
        const clamped = clampInt(hostCfg.maxMcpEvents, 10, 2000, this.settings.maxMcpEvents);
        this.lastHostMaxMcpEvents = clamped;
        this.settings.maxMcpEvents = clamped;
      }
    }

    let migratedFromLegacy = false;
    if (existsSync(this.indexPath)) {
      try {
        const rawIdx = await fs.readFile(this.indexPath, 'utf8');
        const parsed = JSON.parse(rawIdx) as PersistedIndex;
        if (parsed && Array.isArray(parsed.sessionIds)) {
          this.activeSessionId = parsed.activeSessionId ?? null;
          const loadedSessions: InternalSession[] = [];
          for (const sid of parsed.sessionIds) {
            const file = path.join(this.sessionsDir, safeSessionFilename(sid));
            if (!existsSync(file)) continue;
            try {
              const rawSess = await fs.readFile(file, 'utf8');
              const sess = JSON.parse(rawSess) as InternalSession;
              if (sess && typeof sess.id === 'string') {
                loadedSessions.push(sess);
              }
            } catch {
              // skip corrupt session file
            }
          }
          this.sessions = loadedSessions;
        }
      } catch {
        this.activeSessionId = null;
        this.sessions = [];
      }
    } else if (existsSync(this.legacyStorePath)) {
      try {
        const raw = await fs.readFile(this.legacyStorePath, 'utf8');
        const parsed = JSON.parse(raw) as LegacyPersistedStore;
        if (parsed && Array.isArray(parsed.sessions)) {
          this.activeSessionId = parsed.activeSessionId ?? null;
          this.sessions = parsed.sessions;
          migratedFromLegacy = true;
        }
      } catch {
        this.activeSessionId = null;
        this.sessions = [];
      }
    }

    if (existsSync(this.mcpEventsPath)) {
      try {
        const rawMcp = await fs.readFile(this.mcpEventsPath, 'utf8');
        const parsed = JSON.parse(rawMcp);
        if (Array.isArray(parsed)) {
          this.mcpEvents = parsed
            .filter((e): e is McpBehaviorEvent => Boolean(e && typeof e === 'object' && typeof e.id === 'string'))
            .map((e) => (e.status === 'running' ? { ...e, status: 'error' as const, errorMessage: '进程已重启，调用中断' } : e))
            .slice(0, this.settings.maxMcpEvents);
        }
      } catch {
        this.mcpEvents = [];
      }
    }

    const { changed: pruned, removedIds } = this.pruneClosedSessions();
    this.loaded = true;
    if (migratedFromLegacy) {
      await this.scheduleSaveAll(removedIds);
    } else if (pruned) {
      await this.scheduleSaveIndexOnly(removedIds);
    }
  }

  private enqueueWrite(task: () => Promise<void>): Promise<void> {
    const next = this.saveQueue.then(task);
    this.saveQueue = next.catch(() => {});
    return next;
  }

  private async atomicWriteFile(filePath: string, content: string): Promise<void> {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.${process.pid}.${++this.tmpSeq}.${randomUUID().slice(0, 6)}.tmp`;
    await fs.writeFile(tmp, content, 'utf8');
    const backoffs = [30, 80, 150];
    try {
      for (let attempt = 0; ; attempt++) {
        try {
          await fs.rename(tmp, filePath);
          return;
        } catch (err) {
          const code = (err as NodeJS.ErrnoException)?.code;
          if (
            attempt < backoffs.length &&
            (code === 'EPERM' || code === 'EBUSY' || code === 'EACCES')
          ) {
            await new Promise((r) => setTimeout(r, backoffs[attempt]));
            continue;
          }
          throw err;
        }
      }
    } catch (err) {
      await fs.rm(tmp, { force: true }).catch(() => {});
      throw err;
    }
  }

  private scheduleSaveSession(session: InternalSession, removedIds: string[] = []): Promise<void> {
    const idxPayload: PersistedIndex = {
      version: 2,
      activeSessionId: this.activeSessionId,
      sessionIds: this.sessions.map((s) => s.id),
    };
    const sessSnap = JSON.stringify(session, null, 2);
    const idxSnap = JSON.stringify(idxPayload, null, 2);
    const sessPath = path.join(this.sessionsDir, safeSessionFilename(session.id));
    return this.enqueueWrite(async () => {
      await this.atomicWriteFile(sessPath, sessSnap);
      await this.atomicWriteFile(this.indexPath, idxSnap);
      for (const rid of removedIds) {
        await fs.rm(path.join(this.sessionsDir, safeSessionFilename(rid)), { force: true }).catch(() => {});
      }
    });
  }

  private scheduleSaveIndexOnly(removedIds: string[] = []): Promise<void> {
    const idxPayload: PersistedIndex = {
      version: 2,
      activeSessionId: this.activeSessionId,
      sessionIds: this.sessions.map((s) => s.id),
    };
    const idxSnap = JSON.stringify(idxPayload, null, 2);
    return this.enqueueWrite(async () => {
      await this.atomicWriteFile(this.indexPath, idxSnap);
      for (const rid of removedIds) {
        await fs.rm(path.join(this.sessionsDir, safeSessionFilename(rid)), { force: true }).catch(() => {});
      }
    });
  }

  private scheduleSaveAll(removedIds: string[] = []): Promise<void> {
    const idxPayload: PersistedIndex = {
      version: 2,
      activeSessionId: this.activeSessionId,
      sessionIds: this.sessions.map((s) => s.id),
    };
    const snaps = this.sessions.map((s) => ({
      file: path.join(this.sessionsDir, safeSessionFilename(s.id)),
      body: JSON.stringify(s, null, 2),
    }));
    const idxSnap = JSON.stringify(idxPayload, null, 2);
    return this.enqueueWrite(async () => {
      for (const item of snaps) {
        await this.atomicWriteFile(item.file, item.body);
      }
      await this.atomicWriteFile(this.indexPath, idxSnap);
      for (const rid of removedIds) {
        await fs.rm(path.join(this.sessionsDir, safeSessionFilename(rid)), { force: true }).catch(() => {});
      }
    });
  }

  private scheduleMcpEventsSave(): Promise<void> {
    this.mcpEventsDirty = false;
    if (this.mcpSaveTimer) {
      clearTimeout(this.mcpSaveTimer);
      this.mcpSaveTimer = null;
    }
    const body = JSON.stringify(this.mcpEvents, null, 2);
    return this.enqueueWrite(async () => {
      await this.atomicWriteFile(this.mcpEventsPath, body);
    });
  }

  private scheduleDebouncedMcpEventsSave(): void {
    this.mcpEventsDirty = true;
    if (this.mcpSaveTimer) {
      clearTimeout(this.mcpSaveTimer);
    }
    this.mcpSaveTimer = setTimeout(() => {
      this.mcpSaveTimer = null;
      if (this.mcpEventsDirty) {
        void this.scheduleMcpEventsSave().catch(() => {});
      }
    }, MCP_SAVE_DEBOUNCE_MS);
    this.mcpSaveTimer.unref?.();
  }

  async flush(): Promise<void> {
    if (this.mcpSaveTimer) {
      clearTimeout(this.mcpSaveTimer);
      this.mcpSaveTimer = null;
    }
    if (this.mcpEventsDirty) {
      await this.scheduleMcpEventsSave();
    }
    await this.saveQueue.catch(() => {});
  }

  private scheduleSettingsSave(): Promise<void> {
    const body = JSON.stringify(this.settings, null, 2);
    return this.enqueueWrite(async () => {
      await this.atomicWriteFile(this.settingsPath, body);
    });
  }

  private syncHostConfig(): void {
    if (!this.readHostConfig) return;
    let hostCfg: Partial<AbapDiffSettings>;
    try {
      hostCfg = this.readHostConfig() ?? {};
    } catch {
      return;
    }

    let changed = false;
    let prunedIds: string[] = [];

    if (typeof hostCfg.autoStart === 'boolean' && hostCfg.autoStart !== this.lastHostAutoStart) {
      this.lastHostAutoStart = hostCfg.autoStart;
      if (this.settings.autoStart !== hostCfg.autoStart) {
        this.settings.autoStart = hostCfg.autoStart;
        changed = true;
      }
    }

    if (typeof hostCfg.maxSessions === 'number' && Number.isFinite(hostCfg.maxSessions)) {
      const clamped = clampInt(hostCfg.maxSessions, 0, 500, this.settings.maxSessions);
      if (clamped !== this.lastHostMaxSessions) {
        this.lastHostMaxSessions = clamped;
        if (this.settings.maxSessions !== clamped) {
          this.settings.maxSessions = clamped;
          changed = true;
          const res = this.pruneClosedSessions();
          if (res.changed) prunedIds = res.removedIds;
        }
      }
    }

    if (typeof hostCfg.monitorMcp === 'boolean' && hostCfg.monitorMcp !== this.lastHostMonitorMcp) {
      this.lastHostMonitorMcp = hostCfg.monitorMcp;
      if (this.settings.monitorMcp !== hostCfg.monitorMcp) {
        this.settings.monitorMcp = hostCfg.monitorMcp;
        changed = true;
      }
    }

    if (typeof hostCfg.maxMcpEvents === 'number' && Number.isFinite(hostCfg.maxMcpEvents)) {
      const clamped = clampInt(hostCfg.maxMcpEvents, 10, 2000, this.settings.maxMcpEvents);
      if (clamped !== this.lastHostMaxMcpEvents) {
        this.lastHostMaxMcpEvents = clamped;
        if (this.settings.maxMcpEvents !== clamped) {
          this.settings.maxMcpEvents = clamped;
          if (this.mcpEvents.length > clamped) {
            this.mcpEvents.length = clamped;
            void this.scheduleMcpEventsSave().catch(() => {});
          }
          changed = true;
        }
      }
    }

    if (changed) this.bumpVersion('both');
    if (prunedIds.length > 0) {
      void this.scheduleSaveIndexOnly(prunedIds).catch(() => {});
    }
  }

  private pruneClosedSessions(): { changed: boolean; removedIds: string[] } {
    const limit = this.settings.maxSessions;
    if (limit <= 0 || this.sessions.length <= limit) {
      return { changed: false, removedIds: [] };
    }

    const activeId = this.activeSessionId;
    const pinnedCount = this.sessions.filter(
      (s) => s.id === activeId || s.status === 'recording',
    ).length;
    const remainingSlots = Math.max(0, limit - pinnedCount);
    let closedKept = 0;
    const kept: InternalSession[] = [];
    const removedIds: string[] = [];

    for (const s of this.sessions) {
      if (s.id === activeId || s.status === 'recording') {
        kept.push(s);
      } else if (closedKept < remainingSlots) {
        kept.push(s);
        closedKept++;
      } else {
        removedIds.push(s.id);
      }
    }

    if (removedIds.length === 0) return { changed: false, removedIds: [] };
    this.sessions = kept;
    return { changed: true, removedIds };
  }

  getSettings(): AbapDiffSettings {
    this.syncHostConfig();
    return { ...this.settings };
  }

  async updateSettings(patch: Partial<AbapDiffSettings>): Promise<AbapDiffSettings> {
    await this.init();
    this.syncHostConfig();

    const next: AbapDiffSettings = { ...this.settings };
    if (patch.autoStart !== undefined) next.autoStart = Boolean(patch.autoStart);
    if (patch.maxSessions !== undefined) {
      next.maxSessions = clampInt(patch.maxSessions, 0, 500, next.maxSessions);
    }
    if (patch.monitorMcp !== undefined) next.monitorMcp = Boolean(patch.monitorMcp);
    if (patch.maxMcpEvents !== undefined) {
      next.maxMcpEvents = clampInt(patch.maxMcpEvents, 10, 2000, next.maxMcpEvents);
    }
    if (patch.serverProfiles !== undefined) {
      const normalized = normalizeServerProfiles(patch.serverProfiles);
      if (normalized !== undefined) next.serverProfiles = normalized;
    }

    this.settings = next;
    let mcpTrimmed = false;
    if (this.mcpEvents.length > next.maxMcpEvents) {
      this.mcpEvents.length = next.maxMcpEvents;
      mcpTrimmed = true;
    }

    const { changed: pruned, removedIds } = this.pruneClosedSessions();
    this.bumpVersion('both');
    await this.scheduleSettingsSave();
    if (pruned) {
      await this.scheduleSaveIndexOnly(removedIds);
    }
    if (mcpTrimmed) {
      await this.scheduleMcpEventsSave();
    } else {
      await this.flush();
    }
    return { ...this.settings };
  }

  registerDetectedServers(serverNames: string[]): void {
    let changed = false;
    for (const s of serverNames) {
      if (!this.serversDetected.has(s)) {
        this.serversDetected.add(s);
        changed = true;
      }
    }
    if (changed) this.bumpVersion('diff');
  }

  getDetectedServers(): string[] {
    return [...this.serversDetected].sort();
  }

  setServerInfo(serverName: string, info: SapSystemInfoSnapshot): void {
    const srv = serverName.trim();
    if (!srv) return;
    this.serversDetected.add(srv);
    this.serverInfos.set(srv, info);
    this.bumpVersion('diff');
  }

  getServerInfos(): Record<string, SapSystemInfoSnapshot> {
    const out: Record<string, SapSystemInfoSnapshot> = {};
    for (const [k, v] of this.serverInfos.entries()) {
      out[k] = v;
    }
    return out;
  }

  isServerReadOnlyLocked(serverName: string): boolean {
    return Boolean(this.settings.serverProfiles?.[serverName]?.readOnlyLock);
  }

  getServerWriteViolation(
    serverName: string,
    opts: { intentKind?: string | null; category?: string; readOnly?: boolean },
  ): string | null {
    const prof = this.settings.serverProfiles?.[serverName];
    if (!prof) return null;
    if (prof.readOnlyLock) {
      if (opts.intentKind !== null && opts.intentKind !== undefined) {
        return `READONLY_LOCKED: 系统 ${serverName} 已开启只读保护锁定，如需解除请在 SAP Lens「连接」权限设置中关闭只读锁。`;
      }
      if (!opts.readOnly) {
        return `READONLY_LOCKED: 系统 ${serverName} 已开启只读保护锁定，已拦截非只读工具，如需解除请在 SAP Lens「连接」权限设置中关闭只读锁。`;
      }
    }
    const wp = prof.writePolicy;
    if (!wp) return null;
    const kind = opts.intentKind ?? '';
    const cat = opts.category ?? '';
    if ((kind === 'activate' || kind === 'activate-package' || cat === 'activate') && wp.allowActivate === false) {
      return `PERMISSION_DENIED: 系统 ${serverName} 权限策略禁止激活对象，可在 SAP Lens「连接」中开启。`;
    }
    if ((kind === 'create' || cat === 'create') && wp.allowCreateObject === false) {
      return `PERMISSION_DENIED: 系统 ${serverName} 权限策略禁止新建 ABAP/DDIC 对象，可在 SAP Lens「连接」中开启。`;
    }
    if ((kind === 'delete' || cat === 'delete') && wp.allowDeleteObject === false) {
      return `PERMISSION_DENIED: 系统 ${serverName} 权限策略禁止删除对象，可在 SAP Lens「连接」中开启。`;
    }
    if ((kind === 'edit' || cat === 'write') && wp.allowEditSource === false) {
      return `PERMISSION_DENIED: 系统 ${serverName} 权限策略禁止修改代码，可在 SAP Lens「连接」中开启。`;
    }
    if (cat === 'transport' && wp.allowTransport === false) {
      return `PERMISSION_DENIED: 系统 ${serverName} 权限策略禁止变更传输请求(TR)，可在 SAP Lens「连接」中开启。`;
    }
    if ((cat === 'check' || cat === 'test') && wp.allowQualityRun === false) {
      return `PERMISSION_DENIED: 系统 ${serverName} 权限策略禁止执行质量检查/单测，可在 SAP Lens「连接」中开启。`;
    }
    return null;
  }

  getVersion(): number {
    return this.version;
  }

  isRecording(): boolean {
    return this.getActiveSessionInternal() !== null;
  }

  getActiveSessionId(): string | null {
    return this.getActiveSessionInternal()?.id ?? null;
  }

  getLatestPrompt(dshSessionId?: string): string | undefined {
    const key = dshSessionId || '__default__';
    return this.latestPrompts.get(key) ?? this.latestPrompts.get('__default__');
  }

  getActiveTurnIndex(dshSessionId?: string): number | undefined {
    const active = this.getActiveSessionInternal();
    if (!active) return undefined;
    const key = dshSessionId || '__default__';
    return this.openTurnByDshSession.get(key);
  }

  private getActiveSessionInternal(): InternalSession | null {
    if (!this.activeSessionId) return null;
    const found = this.sessions.find((s) => s.id === this.activeSessionId);
    return found && found.status === 'recording' ? found : null;
  }

  async startSession(customTitle?: string): Promise<TrackingSession> {
    if (this.startPromise) return this.startPromise;
    this.startPromise = (async () => {
      await this.init();
      const existing = this.getActiveSessionInternal();
      if (existing) {
        return this.toPublicSession(existing);
      }

      const head = await this.git.ensureRepo();
      const now = new Date();
      const session: InternalSession = {
        id: `abap-${now.getTime()}-${randomUUID().slice(0, 6)}`,
        title: customTitle?.trim() || formatSessionTitle(now),
        status: 'recording',
        startedAt: now.toISOString(),
        baseCommit: head,
        headCommit: head,
        turns: [],
        files: {},
        conversationFiles: {},
        failedCalls: [],
      };
      this.sessions.unshift(session);
      this.activeSessionId = session.id;
      const { removedIds } = this.pruneClosedSessions();
      this.openTurnByDshSession.clear();
      this.bumpVersion('diff');
      await this.scheduleSaveSession(session, removedIds);
      return this.toPublicSession(session);
    })();
    try {
      return await this.startPromise;
    } finally {
      this.startPromise = null;
    }
  }

  async stopSession(): Promise<TrackingSession | null> {
    await this.init();
    const active = this.getActiveSessionInternal();
    if (!active) return null;

    const now = new Date().toISOString();
    active.status = 'closed';
    active.stoppedAt = now;
    for (const turn of active.turns) {
      if (!turn.endedAt) turn.endedAt = now;
    }
    this.activeSessionId = null;
    const { removedIds } = this.pruneClosedSessions();
    this.openTurnByDshSession.clear();
    this.bumpVersion('diff');
    await this.scheduleSaveSession(active, removedIds);
    await this.flush();
    return this.toPublicSession(active);
  }

  async deleteSession(id: string): Promise<boolean> {
    await this.init();
    const idx = this.sessions.findIndex((s) => s.id === id);
    if (idx === -1) return false;
    if (this.sessions[idx].status === 'recording') {
      throw new Error('Cannot delete an active recording session; stop tracking first.');
    }
    const [removed] = this.sessions.splice(idx, 1);
    this.bumpVersion('diff');
    await this.scheduleSaveIndexOnly([removed.id]);
    return true;
  }

  async purgeEmptySessions(): Promise<{ removed: number }> {
    await this.init();
    const activeId = this.activeSessionId;
    const removedIds: string[] = [];
    this.sessions = this.sessions.filter((s) => {
      if (s.id === activeId || s.status === 'recording') return true;
      const keep = Object.keys(s.files).length > 0 || s.failedCalls.length > 0;
      if (!keep) removedIds.push(s.id);
      return keep;
    });
    if (removedIds.length > 0) {
      this.bumpVersion('diff');
      await this.scheduleSaveIndexOnly(removedIds);
    }
    return { removed: removedIds.length };
  }

  noteUserPrompt(dshSessionId: string | undefined, text: string): void {
    const key = dshSessionId || '__default__';
    this.latestPrompts.set(key, summarizePrompt(text));
  }

  noteTurnStart(dshSessionId: string | undefined): void {
    const active = this.getActiveSessionInternal();
    if (!active) return;
    const key = dshSessionId || '__default__';
    this.openTurnByDshSession.delete(key);
  }

  async noteTurnEnd(dshSessionId: string | undefined): Promise<void> {
    const active = this.getActiveSessionInternal();
    if (!active) return;
    const key = dshSessionId || '__default__';
    const turnIdx = this.openTurnByDshSession.get(key);
    if (turnIdx === undefined) return;
    const turn = active.turns.find((t) => t.turnIndex === turnIdx);
    if (turn && !turn.endedAt) {
      turn.endedAt = new Date().toISOString();
      this.bumpVersion('diff');
      await this.scheduleSaveSession(active);
    }
    this.openTurnByDshSession.delete(key);
  }

  private ensureTurnForChange(
    session: InternalSession,
    dshSessionId: string | undefined,
    commitBefore: string,
  ): InternalTurn {
    const key = dshSessionId || '__default__';
    const existingIdx = this.openTurnByDshSession.get(key);
    if (existingIdx !== undefined) {
      const found = session.turns.find((t) => t.turnIndex === existingIdx);
      if (found) return found;
    }

    const nextIndex = session.turns.length + 1;
    const promptSummary =
      this.latestPrompts.get(key) ??
      this.latestPrompts.get('__default__') ??
      `第 ${nextIndex} 轮对话修改`;

    const turn: InternalTurn = {
      turnIndex: nextIndex,
      dshSessionId,
      promptSummary,
      startedAt: new Date().toISOString(),
      baseCommit: commitBefore,
      endCommit: commitBefore,
      files: {},
    };
    session.turns.push(turn);
    this.openTurnByDshSession.set(key, nextIndex);
    return turn;
  }

  private async buildScopedFileRef(
    existing: InternalFileRef | undefined,
    input: RecordChangeInput,
    baseDiff: DiffDetailResponse,
    now: string,
  ): Promise<InternalFileRef> {
    const baseCommit = existing ? existing.baseCommit : input.fileBaseCommit;
    const diff =
      baseCommit === input.fileBaseCommit
        ? baseDiff
        : await this.git.getFileDiff(baseCommit, input.fileEndCommit, input.filePath);

    const changeKind: ChangeKind =
      existing?.record.changeKind === 'A' && input.changeKind !== 'D'
        ? 'A'
        : diff.changeKind;

    return {
      baseCommit,
      endCommit: input.fileEndCommit,
      record: {
        filePath: input.filePath,
        serverName: input.serverName,
        objectType: input.objectType,
        objectName: input.objectName,
        includeType: input.includeType,
        methodName: input.methodName,
        language: input.language ?? existing?.record.language,
        packageName: input.packageName ?? existing?.record.packageName,
        dshSessionId: input.dshSessionId ?? existing?.record.dshSessionId,
        objectUrl: input.objectUrl,
        changeKind,
        active: input.active,
        transport: input.transport ?? existing?.record.transport,
        additions: diff.additions,
        deletions: diff.deletions,
        lastTool: input.toolName,
        updatedAt: now,
        externalPreEdit: Boolean(existing?.record.externalPreEdit || input.externalPreEdit),
        syncStatus: existing?.record.syncStatus
          ? {
              ...existing.record.syncStatus,
              drifted: false,
              driftAdditions: 0,
              driftDeletions: 0,
            }
          : undefined,
        quality: markQualityStale(existing?.record.quality),
      },
    };
  }

  async recordFileChange(input: RecordChangeInput): Promise<{ turnIndex: number } | null> {
    await this.init();
    const active = this.getActiveSessionInternal();
    if (!active) return null;

    const now = new Date().toISOString();
    const diff = await this.git.getFileDiff(input.fileBaseCommit, input.fileEndCommit, input.filePath);

    active.files[input.filePath] = await this.buildScopedFileRef(
      active.files[input.filePath],
      input,
      diff,
      now,
    );

    const convKey = input.dshSessionId || UNSCOPED_CONVERSATION_ID;
    active.conversationFiles ??= {};
    active.conversationFiles[convKey] ??= {};
    active.conversationFiles[convKey][input.filePath] = await this.buildScopedFileRef(
      active.conversationFiles[convKey][input.filePath],
      input,
      diff,
      now,
    );

    const turn = this.ensureTurnForChange(active, input.dshSessionId, input.fileBaseCommit);
    turn.files[input.filePath] = await this.buildScopedFileRef(
      turn.files[input.filePath],
      input,
      diff,
      now,
    );

    turn.endCommit = input.fileEndCommit;
    active.headCommit = input.fileEndCommit;
    this.bumpVersion('diff');
    await this.scheduleSaveSession(active);
    return { turnIndex: turn.turnIndex };
  }

  async markActivated(
    serverName: string,
    target: {
      filePath?: string;
      objectType?: string;
      objectName?: string;
      allForServer?: boolean;
      packageName?: string;
    },
  ): Promise<void> {
    await this.init();
    const active = this.getActiveSessionInternal();
    if (!active) return;

    const targetPkg = target.packageName?.trim().toUpperCase();
    let changed = false;
    const matchRef = (ref: InternalFileRef) => {
      if (ref.record.serverName !== serverName) return false;
      if (target.allForServer) {
        if (!targetPkg) return true;
        const recPkg = ref.record.packageName?.trim().toUpperCase();
        return !recPkg || recPkg === targetPkg;
      }
      if (target.filePath && ref.record.filePath === target.filePath) return true;
      if (
        target.objectName &&
        ref.record.objectName === target.objectName &&
        (!target.objectType || target.objectType === 'OBJ' || ref.record.objectType === target.objectType)
      ) {
        return true;
      }
      return false;
    };

    const markMap = (map: Record<string, InternalFileRef>) => {
      for (const ref of Object.values(map)) {
        if (matchRef(ref) && ref.record.active !== true) {
          ref.record.active = true;
          changed = true;
        }
      }
    };

    markMap(active.files);
    for (const convMap of Object.values(active.conversationFiles ?? {})) {
      markMap(convMap);
    }
    for (const turn of active.turns) {
      markMap(turn.files);
    }

    if (changed) {
      this.bumpVersion('diff');
      await this.scheduleSaveSession(active);
    }
  }

  async recordFailedCall(
    toolName: string,
    objectKey: string,
    error: string,
    dshSessionId?: string,
  ): Promise<void> {
    await this.init();
    const active = this.getActiveSessionInternal();
    if (!active) return;

    active.failedCalls.push({
      toolName,
      objectKey,
      error: error.slice(0, 500),
      at: new Date().toISOString(),
      dshSessionId,
    });
    if (active.failedCalls.length > 100) {
      active.failedCalls.splice(0, active.failedCalls.length - 100);
    }
    this.bumpVersion('diff');
    await this.scheduleSaveSession(active);
  }

  async recordMcpCallStart(event: McpBehaviorEvent): Promise<void> {
    await this.init();
    if (!this.settings.monitorMcp) return;
    this.mcpEvents.unshift(event);
    if (this.mcpEvents.length > this.settings.maxMcpEvents) {
      this.mcpEvents.length = this.settings.maxMcpEvents;
    }
    this.bumpVersion('mcp');
    this.scheduleDebouncedMcpEventsSave();
  }

  async recordMcpCallEnd(
    id: string,
    patch: Partial<
      Pick<
        McpBehaviorEvent,
        | 'status'
        | 'endedAt'
        | 'durationMs'
        | 'resultSummary'
        | 'errorMessage'
        | 'trackingSessionId'
        | 'turnIndex'
        | 'linkedFilePath'
        | 'diffChanged'
      >
    >,
  ): Promise<void> {
    await this.init();
    const target = this.mcpEvents.find((e) => e.id === id);
    if (!target) return;
    Object.assign(target, patch);
    this.bumpVersion('mcp');
    this.scheduleDebouncedMcpEventsSave();
  }

  async listMcpEvents(filters: McpEventFilter = {}): Promise<McpBehaviorEvent[]> {
    await this.init();
    const q = filters.q?.trim().toLowerCase();
    const filtered = this.mcpEvents.filter((ev) => {
      if (filters.dshSessionId && filters.dshSessionId !== 'all') {
        if ((ev.dshSessionId || UNSCOPED_CONVERSATION_ID) !== filters.dshSessionId) return false;
      }
      if (filters.trackingSessionId && ev.trackingSessionId !== filters.trackingSessionId) return false;
      if (filters.serverName && filters.serverName !== 'all' && ev.serverName !== filters.serverName) {
        return false;
      }
      if (filters.category && filters.category !== 'all' && ev.category !== filters.category) return false;
      if (filters.status && filters.status !== 'all' && ev.status !== filters.status) return false;
      if (q) {
        const hay = [
          ev.serverName,
          ev.rawToolName,
          ev.purpose,
          ev.targetLabel ?? '',
          ev.objectName ?? '',
          ev.promptSummary ?? '',
          ev.argsSummary,
          ev.resultSummary ?? '',
          ev.errorMessage ?? '',
        ]
          .join('\n')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const limit = clampInt(filters.limit ?? 200, 1, 2000, 200);
    return filtered.slice(0, limit);
  }

  async clearMcpEvents(): Promise<{ removed: number }> {
    await this.init();
    if (this.mcpSaveTimer) {
      clearTimeout(this.mcpSaveTimer);
      this.mcpSaveTimer = null;
    }
    this.mcpEventsDirty = false;
    const removed = this.mcpEvents.length;
    if (removed > 0) {
      this.mcpEvents = [];
      this.bumpVersion('mcp');
      await this.scheduleMcpEventsSave();
    }
    return { removed };
  }

  async getStateSummary(): Promise<TrackerStateSummary> {
    await this.init();
    const settings = this.getSettings();
    const active = this.getActiveSessionInternal();
    let activeSummary: TrackerStateSummary['activeSummary'] = null;
    if (active) {
      const files = Object.values(active.files).map((f) => f.record);
      activeSummary = {
        filesCount: files.length,
        additions: files.reduce((s, f) => s + f.additions, 0),
        deletions: files.reduce((s, f) => s + f.deletions, 0),
        turnsCount: active.turns.length,
        inactiveCount: files.filter((f) => f.active === false).length,
      };
    }

    const runningEvents = this.mcpEvents.filter((e) => e.status === 'running');
    const activeRunningMcp: ActiveRunningMcpItem[] = runningEvents.map((e) => ({
      id: e.id,
      serverName: e.serverName,
      rawToolName: e.rawToolName,
      ...(e.targetLabel ? { targetLabel: e.targetLabel } : {}),
      startedAt: e.startedAt,
    }));

    return {
      recording: active !== null,
      activeSessionId: active?.id ?? null,
      version: this.version,
      diffVersion: this.diffVersion,
      mcpVersion: this.mcpVersion,
      repoPath: this.git.repoDir,
      serversDetected: [...this.serversDetected].sort(),
      settings,
      mcpEventsCount: this.mcpEvents.length,
      runningMcpCount: runningEvents.length,
      activeRunningMcp,
      serverInfos: this.serverInfos.size > 0 ? this.getServerInfos() : undefined,
      activeSummary,
    };
  }

  async listSessions(): Promise<TrackingSessionSummary[]> {
    await this.init();
    const mcpCounts = new Map<string, number>();
    for (const ev of this.mcpEvents) {
      if (ev.trackingSessionId) {
        mcpCounts.set(ev.trackingSessionId, (mcpCounts.get(ev.trackingSessionId) ?? 0) + 1);
      }
    }
    return this.sessions.map((s) => {
      const files = Object.values(s.files).map((f) => f.record);
      return {
        id: s.id,
        title: s.title,
        status: s.status,
        startedAt: s.startedAt,
        stoppedAt: s.stoppedAt,
        turnsCount: s.turns.length,
        filesCount: files.length,
        additions: files.reduce((sum, f) => sum + f.additions, 0),
        deletions: files.reduce((sum, f) => sum + f.deletions, 0),
        inactiveCount: files.filter((f) => f.active === false).length,
        mcpCallsCount: mcpCounts.get(s.id) ?? 0,
      };
    });
  }

  async getSession(id: string): Promise<TrackingSession | null> {
    await this.init();
    const s = this.sessions.find((item) => item.id === id);
    return s ? this.toPublicSession(s) : null;
  }

  async getDiffDetail(
    sessionId: string,
    filePath: string,
    turnParam?: string,
    dshSessionId?: string,
  ): Promise<DiffDetailResponse | null> {
    await this.init();
    const s = this.sessions.find((item) => item.id === sessionId);
    if (!s) return null;

    if (turnParam && turnParam !== 'all') {
      const turnNum = Number.parseInt(turnParam, 10);
      const turn = s.turns.find((t) => t.turnIndex === turnNum);
      const ref = turn?.files[filePath];
      return ref ? this.git.getFileDiff(ref.baseCommit, ref.endCommit, filePath) : null;
    }

    if (dshSessionId) {
      const convRef = s.conversationFiles?.[dshSessionId]?.[filePath];
      if (convRef) {
        return this.git.getFileDiff(convRef.baseCommit, convRef.endCommit, filePath);
      }
      const matchingTurnRefs = s.turns
        .filter((t) => (t.dshSessionId || UNSCOPED_CONVERSATION_ID) === dshSessionId && t.files[filePath])
        .map((t) => t.files[filePath]);
      if (matchingTurnRefs.length > 0) {
        const baseCommit = matchingTurnRefs[0].baseCommit;
        const endCommit = matchingTurnRefs[matchingTurnRefs.length - 1].endCommit;
        return this.git.getFileDiff(baseCommit, endCommit, filePath);
      }
      return null;
    }

    const ref = s.files[filePath];
    return ref ? this.git.getFileDiff(ref.baseCommit, ref.endCommit, filePath) : null;
  }

  async getFileHistory(filePath: string, limit = 50) {
    await this.init();
    return this.git.getFileHistory(filePath, limit);
  }

  async getCommitPairDiff(
    filePath: string,
    baseCommit: string,
    headCommit: string,
  ): Promise<DiffDetailResponse> {
    await this.init();
    return this.git.getFileDiff(baseCommit, headCommit, filePath);
  }

  async getSessionFileEndCommits(sessionId: string): Promise<Map<string, string>> {
    await this.init();
    const map = new Map<string, string>();
    const s = this.sessions.find((item) => item.id === sessionId);
    if (!s) return map;
    for (const [fp, ref] of Object.entries(s.files)) {
      map.set(fp, ref.endCommit);
    }
    return map;
  }

  async applyReconcileResults(
    sessionId: string,
    patches: Array<{
      filePath: string;
      active?: boolean | null;
      syncStatus: ObjectSyncStatus;
    }>,
  ): Promise<TrackingSession | null> {
    await this.init();
    const s = this.sessions.find((item) => item.id === sessionId);
    if (!s) return null;
    if (patches.length === 0) return this.toPublicSession(s);

    const patchByPath = new Map(patches.map((p) => [p.filePath, p]));
    const applyToMap = (map: Record<string, InternalFileRef>) => {
      for (const ref of Object.values(map)) {
        const p = patchByPath.get(ref.record.filePath);
        if (!p) continue;
        if (p.active !== undefined) {
          ref.record.active = p.active;
        }
        ref.record.syncStatus = { ...p.syncStatus };
      }
    };

    applyToMap(s.files);
    for (const convMap of Object.values(s.conversationFiles ?? {})) {
      applyToMap(convMap);
    }
    for (const turn of s.turns) {
      applyToMap(turn.files);
    }

    this.bumpVersion('diff');
    await this.scheduleSaveSession(s);
    return this.toPublicSession(s);
  }

  async recordQualityCheck(
    serverName: string,
    target: { filePath?: string; objectType?: string; objectName?: string; includeType?: string },
    kind: QualityCheckKind,
    badge: QualityCheckBadge,
  ): Promise<boolean> {
    await this.init();
    const active = this.getActiveSessionInternal();
    if (!active) return false;
    return this.applyQualityCheckToSession(active, serverName, target, kind, badge);
  }

  async recordQualityCheckForSession(
    sessionId: string,
    serverName: string,
    target: { filePath?: string; objectType?: string; objectName?: string; includeType?: string },
    kind: QualityCheckKind,
    badge: QualityCheckBadge,
  ): Promise<boolean> {
    await this.init();
    const sess = this.sessions.find((s) => s.id === sessionId);
    if (!sess) return false;
    return this.applyQualityCheckToSession(sess, serverName, target, kind, badge);
  }

  private async applyQualityCheckToSession(
    sess: InternalSession,
    serverName: string,
    target: { filePath?: string; objectType?: string; objectName?: string; includeType?: string },
    kind: QualityCheckKind,
    badge: QualityCheckBadge,
  ): Promise<boolean> {
    const targetType = target.objectType?.toUpperCase();
    const targetName = target.objectName?.toUpperCase();
    const expandClassIncludes =
      targetType === 'CLAS' && (!target.includeType || target.includeType === 'testclasses');

    const matchesRef = (ref: InternalFileRef) => {
      if (ref.record.serverName !== serverName) return false;
      if (target.filePath && ref.record.filePath === target.filePath) return true;
      if (
        expandClassIncludes &&
        targetName &&
        ref.record.objectType === 'CLAS' &&
        ref.record.objectName === targetName
      ) {
        return true;
      }
      if (
        targetName &&
        ref.record.objectName === targetName &&
        (!targetType || targetType === 'OBJ' || ref.record.objectType === targetType) &&
        (!target.includeType || ref.record.includeType === target.includeType)
      ) {
        return true;
      }
      return false;
    };

    let updated = false;
    const applyMap = (map: Record<string, InternalFileRef>) => {
      for (const ref of Object.values(map)) {
        if (!matchesRef(ref)) continue;
        ref.record.quality = {
          ...(ref.record.quality ?? {}),
          [kind]: { ...badge, stale: false },
        };
        updated = true;
      }
    };

    applyMap(sess.files);
    for (const convMap of Object.values(sess.conversationFiles ?? {})) {
      applyMap(convMap);
    }
    for (const turn of sess.turns) {
      applyMap(turn.files);
    }

    if (updated) {
      this.bumpVersion('diff');
      await this.scheduleSaveSession(sess);
    }
    return updated;
  }

  async buildSessionExport(
    sessionId: string,
    format: 'markdown' | 'patch',
    options: { turn?: string; dshSessionId?: string } = {},
  ): Promise<{ filename: string; contentType: string; content: string } | null> {
    await this.init();
    const s = this.sessions.find((item) => item.id === sessionId);
    if (!s) return null;

    let filesMap: Record<string, InternalFileRef> = s.files;
    let scopeLabel = '整次会话';
    if (options.turn && options.turn !== 'all') {
      const turnNum = Number.parseInt(options.turn, 10);
      const turn = s.turns.find((t) => t.turnIndex === turnNum);
      filesMap = turn?.files ?? {};
      scopeLabel = `Turn #${turnNum}${turn ? ` (${turn.promptSummary})` : ''}`;
    } else if (options.dshSessionId && options.dshSessionId !== 'all') {
      filesMap = s.conversationFiles?.[options.dshSessionId] ?? {};
      scopeLabel = `对话 ${options.dshSessionId}`;
    }

    const refs = Object.values(filesMap).sort((a, b) =>
      a.record.filePath.localeCompare(b.record.filePath),
    );
    const diffs = await mapWithConcurrency(refs, 4, (ref) =>
      this.git.getFileDiff(ref.baseCommit, ref.endCommit, ref.record.filePath),
    );

    const safeBase = s.id.replace(/[^a-zA-Z0-9_-]/g, '_');
    if (format === 'patch') {
      const patches = diffs
        .map((d) => d.unifiedPatch.trimEnd())
        .filter((p) => p.length > 0)
        .join('\n\n');
      return {
        filename: `${safeBase}.patch`,
        contentType: 'text/plain; charset=utf-8',
        content: patches ? `${patches}\n` : '# 无有效代码变更 Patch\n',
      };
    }

    const totalAdds = refs.reduce((n, r) => n + r.record.additions, 0);
    const totalDels = refs.reduce((n, r) => n + r.record.deletions, 0);
    const inactive = refs.filter((r) => r.record.active === false);
    const lines: string[] = [
      `# ABAP 代码变更报告：${s.title}`,
      '',
      `- **会话 ID**：\`${s.id}\``,
      `- **范围**：${scopeLabel}`,
      `- **状态**：${s.status === 'recording' ? '追踪中' : '已结束'}`,
      `- **开始时间**：${s.startedAt}`,
      ...(s.stoppedAt ? [`- **结束时间**：${s.stoppedAt}`] : []),
      `- **对象统计**：共 ${refs.length} 个对象（+${totalAdds} / -${totalDels}），未激活 ${inactive.length} 个`,
      '',
      '## 变更对象清单',
      '',
      '| 类型 | 对象名 | 系统 | 变更 | 激活状态 | 质量检查 | TR 请求 | 增删行 |',
      '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ];

    for (const ref of refs) {
      const r = ref.record;
      const objLabel = r.includeType ? `${r.objectName}.${r.includeType}` : r.objectName;
      const activeText = r.active === true ? '已激活' : r.active === false ? '未激活' : '-';
      const qualityText = formatQualitySummaryCell(r.quality);
      lines.push(
        `| ${r.objectType} | ${objLabel} | ${r.serverName} | ${r.changeKind} | ${activeText} | ${qualityText} | ${r.transport || '-'} | +${r.additions}/-${r.deletions} |`,
      );
    }

    if (inactive.length > 0) {
      lines.push('', '## 未激活对象提醒', '');
      for (const ref of inactive) {
        const r = ref.record;
        lines.push(`- \`${r.serverName}\` · \`${r.objectType} ${r.objectName}\`${r.includeType ? ` (${r.includeType})` : ''}`);
      }
    }

    const qualityRisks = refs.filter((ref) => {
      const r = ref.record;
      if (r.syncStatus?.drifted) return true;
      const badges = [r.quality?.syntax, r.quality?.atc, r.quality?.unitTest];
      return badges.some((b) => b && (b.status === 'fail' || b.status === 'error' || b.status === 'warn' || b.stale));
    });
    if (qualityRisks.length > 0) {
      lines.push('', '## 质量风险与漂移提醒', '');
      for (const ref of qualityRisks) {
        const r = ref.record;
        const notes: string[] = [];
        if (r.syncStatus?.drifted) {
          notes.push(`SAP 源码外部漂移 (+${r.syncStatus.driftAdditions ?? 0}/-${r.syncStatus.driftDeletions ?? 0})`);
        }
        const qText = formatQualitySummaryCell(r.quality);
        if (qText !== '-') notes.push(`质量: ${qText}`);
        lines.push(`- \`${r.serverName}\` · \`${r.objectType} ${r.objectName}\`: ${notes.join('；')}`);
      }
    }

    if (s.failedCalls.length > 0) {
      lines.push('', '## 失败写入记录', '');
      for (const fc of s.failedCalls) {
        lines.push(`- \`${fc.toolName}\` \`${fc.objectKey}\`: ${fc.error}`);
      }
    }

    const relatedMcp = this.mcpEvents.filter((ev) => ev.trackingSessionId === s.id).slice(0, 50);
    if (relatedMcp.length > 0) {
      lines.push('', '## MCP 行为摘要（最近 50 条）', '');
      for (const ev of relatedMcp) {
        const dur = ev.durationMs !== undefined ? ` (${ev.durationMs}ms)` : '';
        lines.push(`- [${ev.status}] \`${ev.serverName}/${ev.rawToolName}\` — ${ev.purpose}${dur}`);
      }
    }

    lines.push('', '## 代码 Diff 详情', '');
    for (let i = 0; i < refs.length; i++) {
      const r = refs[i].record;
      const patch = diffs[i]?.unifiedPatch?.trim();
      if (!patch) continue;
      lines.push(
        `### ${r.objectType} ${r.objectName}${r.includeType ? ` (${r.includeType})` : ''} [${r.serverName}]`,
        '',
        '```diff',
        patch,
        '```',
        '',
      );
    }

    return {
      filename: `${safeBase}.md`,
      contentType: 'text/markdown; charset=utf-8',
      content: lines.join('\n'),
    };
  }

  async getStorageStats(): Promise<StorageStats> {
    await this.init();
    const repo = await this.git.getRepoStats();
    const emptyClosedCount = this.sessions.filter(
      (s) => s.status === 'closed' && Object.keys(s.files).length === 0 && s.failedCalls.length === 0,
    ).length;
    return {
      repoBytes: repo.repoBytes,
      commitsCount: repo.commitsCount,
      objectsCount: repo.objectsCount,
      sessionsCount: this.sessions.length,
      emptyClosedCount,
      mcpEventsCount: this.mcpEvents.length,
    };
  }

  async runRepoGc(): Promise<{ beforeBytes: number; afterBytes: number; stats: StorageStats }> {
    await this.init();
    const gc = await this.git.runGc();
    const stats = await this.getStorageStats();
    return { ...gc, stats };
  }

  private toPublicSession(s: InternalSession): TrackingSession {
    const sortFiles = (filesMap: Record<string, InternalFileRef>): TouchedObjectRecord[] =>
      Object.values(filesMap)
        .map((f) => f.record)
        .sort((a, b) => a.filePath.localeCompare(b.filePath));

    const turns: TurnRecord[] = s.turns.map((t) => ({
      turnIndex: t.turnIndex,
      dshSessionId: t.dshSessionId,
      promptSummary: t.promptSummary,
      startedAt: t.startedAt,
      endedAt: t.endedAt,
      baseCommit: t.baseCommit,
      endCommit: t.endCommit,
      files: sortFiles(t.files),
    }));

    const convGroups = new Map<string, InternalTurn[]>();
    for (const t of s.turns) {
      const key = t.dshSessionId || UNSCOPED_CONVERSATION_ID;
      const list = convGroups.get(key) ?? [];
      list.push(t);
      convGroups.set(key, list);
    }

    const conversations: ConversationSummary[] = [];
    for (const [convId, convTurns] of convGroups.entries()) {
      const convMap = s.conversationFiles?.[convId];
      let files: TouchedObjectRecord[];
      if (convMap) {
        files = sortFiles(convMap);
      } else {
        const fallback = new Map<string, TouchedObjectRecord>();
        for (const t of convTurns) {
          for (const ref of Object.values(t.files)) {
            fallback.set(ref.record.filePath, ref.record);
          }
        }
        files = [...fallback.values()].sort((a, b) => a.filePath.localeCompare(b.filePath));
      }

      const lastTurn = convTurns[convTurns.length - 1];
      let lastUpdatedAt = lastTurn?.endedAt || lastTurn?.startedAt || s.startedAt;
      for (const f of files) {
        if (f.updatedAt > lastUpdatedAt) lastUpdatedAt = f.updatedAt;
      }

      const firstPrompt = convTurns[0]?.promptSummary;
      const title =
        convId === UNSCOPED_CONVERSATION_ID
          ? '未关联对话'
          : firstPrompt && firstPrompt.trim()
            ? firstPrompt
            : convId.slice(0, 12);

      conversations.push({
        dshSessionId: convId,
        title,
        turnsCount: convTurns.length,
        filesCount: files.length,
        additions: files.reduce((sum, f) => sum + f.additions, 0),
        deletions: files.reduce((sum, f) => sum + f.deletions, 0),
        lastUpdatedAt,
        files,
      });
    }
    conversations.sort((a, b) => b.lastUpdatedAt.localeCompare(a.lastUpdatedAt));

    return {
      id: s.id,
      title: s.title,
      status: s.status,
      startedAt: s.startedAt,
      stoppedAt: s.stoppedAt,
      baseCommit: s.baseCommit,
      headCommit: s.headCommit,
      turns,
      files: sortFiles(s.files),
      conversations,
      failedCalls: s.failedCalls,
    };
  }
}
