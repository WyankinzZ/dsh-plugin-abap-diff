import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  AbapDiffSettings,
  ChangeKind,
  ConversationSummary,
  DiffDetailResponse,
  FailedToolCall,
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

interface PersistedStore {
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

const DEFAULT_MAX_SESSIONS = 50;
const UNSCOPED_CONVERSATION_ID = '__unscoped__';

function clampMaxSessions(value: unknown, fallback = DEFAULT_MAX_SESSIONS): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const int = Math.trunc(value);
  if (int < 0) return 0;
  if (int > 500) return 500;
  return int;
}

function normalizeSettings(raw: unknown, base: AbapDiffSettings = { autoStart: false, maxSessions: DEFAULT_MAX_SESSIONS }): AbapDiffSettings {
  if (!raw || typeof raw !== 'object') return { ...base };
  const obj = raw as Record<string, unknown>;
  return {
    autoStart: typeof obj.autoStart === 'boolean' ? obj.autoStart : base.autoStart,
    maxSessions: obj.maxSessions !== undefined ? clampMaxSessions(obj.maxSessions, base.maxSessions) : base.maxSessions,
  };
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

export class SessionStore {
  private readonly storePath: string;
  private readonly settingsPath: string;
  private readonly git: ShadowGitRepo;
  private readonly readHostConfig?: () => Partial<AbapDiffSettings>;
  private data: PersistedStore = { activeSessionId: null, sessions: [] };
  private settings: AbapDiffSettings = { autoStart: false, maxSessions: DEFAULT_MAX_SESSIONS };
  private lastHostAutoStart: boolean | undefined;
  private lastHostMaxSessions: number | undefined;
  private version = 1;
  private loaded = false;
  private startPromise: Promise<TrackingSession> | null = null;
  private serversDetected = new Set<string>();
  private latestPrompts = new Map<string, string>();
  private openTurnByDshSession = new Map<string, number>();
  private saveQueue: Promise<void> = Promise.resolve();

  constructor(dataDir: string, git: ShadowGitRepo, options: SessionStoreOptions = {}) {
    this.storePath = path.join(dataDir, 'sessions.json');
    this.settingsPath = path.join(dataDir, 'settings.json');
    this.git = git;
    this.readHostConfig = options.readHostConfig;
  }

  async init(): Promise<void> {
    if (this.loaded) return;
    await this.git.ensureRepo();
    await fs.mkdir(path.dirname(this.storePath), { recursive: true });

    if (existsSync(this.settingsPath)) {
      try {
        const rawSettings = await fs.readFile(this.settingsPath, 'utf8');
        this.settings = normalizeSettings(JSON.parse(rawSettings), this.settings);
      } catch {
        // ignore invalid settings.json and keep defaults
      }
    }

    if (this.readHostConfig) {
      const hostCfg = this.readHostConfig();
      if (typeof hostCfg.autoStart === 'boolean') {
        this.lastHostAutoStart = hostCfg.autoStart;
        this.settings.autoStart = hostCfg.autoStart;
      }
      if (typeof hostCfg.maxSessions === 'number' && Number.isFinite(hostCfg.maxSessions)) {
        const clamped = clampMaxSessions(hostCfg.maxSessions, this.settings.maxSessions);
        this.lastHostMaxSessions = clamped;
        this.settings.maxSessions = clamped;
      }
    }

    if (existsSync(this.storePath)) {
      try {
        const raw = await fs.readFile(this.storePath, 'utf8');
        const parsed = JSON.parse(raw) as PersistedStore;
        if (parsed && Array.isArray(parsed.sessions)) {
          this.data = {
            activeSessionId: parsed.activeSessionId ?? null,
            sessions: parsed.sessions,
          };
        }
      } catch {
        this.data = { activeSessionId: null, sessions: [] };
      }
    }

    const pruned = this.pruneClosedSessions();
    this.loaded = true;
    if (pruned) {
      await this.scheduleSave();
    }
  }

  private writeAtomic(filePath: string, content: string): Promise<void> {
    this.saveQueue = this.saveQueue.then(async () => {
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      const tmp = `${filePath}.${process.pid}.tmp`;
      await fs.writeFile(tmp, content, 'utf8');
      await fs.rename(tmp, filePath);
    });
    return this.saveQueue;
  }

  private scheduleSave(): Promise<void> {
    return this.writeAtomic(this.storePath, JSON.stringify(this.data, null, 2));
  }

  private scheduleSettingsSave(): Promise<void> {
    return this.writeAtomic(this.settingsPath, JSON.stringify(this.settings, null, 2));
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
    let pruned = false;

    if (typeof hostCfg.autoStart === 'boolean' && hostCfg.autoStart !== this.lastHostAutoStart) {
      this.lastHostAutoStart = hostCfg.autoStart;
      if (this.settings.autoStart !== hostCfg.autoStart) {
        this.settings.autoStart = hostCfg.autoStart;
        changed = true;
      }
    }

    if (typeof hostCfg.maxSessions === 'number' && Number.isFinite(hostCfg.maxSessions)) {
      const clamped = clampMaxSessions(hostCfg.maxSessions, this.settings.maxSessions);
      if (clamped !== this.lastHostMaxSessions) {
        this.lastHostMaxSessions = clamped;
        if (this.settings.maxSessions !== clamped) {
          this.settings.maxSessions = clamped;
          changed = true;
          pruned = this.pruneClosedSessions();
        }
      }
    }

    if (changed) this.version++;
    if (pruned) {
      void this.scheduleSave().catch(() => {});
    }
  }

  private pruneClosedSessions(): boolean {
    const limit = this.settings.maxSessions;
    if (limit <= 0 || this.data.sessions.length <= limit) return false;

    const keep: InternalSession[] = [];
    const activeId = this.data.activeSessionId;
    for (const s of this.data.sessions) {
      if (s.id === activeId || s.status === 'recording') {
        keep.push(s);
      }
    }
    const remainingSlots = Math.max(0, limit - keep.length);
    let closedKept = 0;
    const result: InternalSession[] = [];
    for (const s of this.data.sessions) {
      if (s.id === activeId || s.status === 'recording') {
        result.push(s);
      } else if (closedKept < remainingSlots) {
        result.push(s);
        closedKept++;
      }
    }

    if (result.length === this.data.sessions.length) return false;
    this.data.sessions = result;
    return true;
  }

  getSettings(): AbapDiffSettings {
    this.syncHostConfig();
    return { ...this.settings };
  }

  async updateSettings(patch: Partial<AbapDiffSettings>): Promise<AbapDiffSettings> {
    await this.init();
    this.syncHostConfig();

    const next: AbapDiffSettings = { ...this.settings };
    if (patch.autoStart !== undefined) {
      next.autoStart = Boolean(patch.autoStart);
    }
    if (patch.maxSessions !== undefined) {
      next.maxSessions = clampMaxSessions(patch.maxSessions, next.maxSessions);
    }

    this.settings = next;
    const pruned = this.pruneClosedSessions();
    this.version++;
    await this.scheduleSettingsSave();
    if (pruned) {
      await this.scheduleSave();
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
    if (changed) this.version++;
  }

  getVersion(): number {
    return this.version;
  }

  isRecording(): boolean {
    return this.getActiveSessionInternal() !== null;
  }

  private getActiveSessionInternal(): InternalSession | null {
    if (!this.data.activeSessionId) return null;
    const found = this.data.sessions.find((s) => s.id === this.data.activeSessionId);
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
      this.data.sessions.unshift(session);
      this.data.activeSessionId = session.id;
      this.pruneClosedSessions();
      this.openTurnByDshSession.clear();
      this.version++;
      await this.scheduleSave();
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
    this.data.activeSessionId = null;
    this.pruneClosedSessions();
    this.openTurnByDshSession.clear();
    this.version++;
    await this.scheduleSave();
    return this.toPublicSession(active);
  }

  async deleteSession(id: string): Promise<boolean> {
    await this.init();
    const idx = this.data.sessions.findIndex((s) => s.id === id);
    if (idx === -1) return false;
    if (this.data.sessions[idx].status === 'recording') {
      throw new Error('Cannot delete an active recording session; stop tracking first.');
    }
    this.data.sessions.splice(idx, 1);
    this.version++;
    await this.scheduleSave();
    return true;
  }

  async purgeEmptySessions(): Promise<{ removed: number }> {
    await this.init();
    const activeId = this.data.activeSessionId;
    const before = this.data.sessions.length;
    this.data.sessions = this.data.sessions.filter((s) => {
      if (s.id === activeId || s.status === 'recording') return true;
      return Object.keys(s.files).length > 0 || s.failedCalls.length > 0;
    });
    const removed = before - this.data.sessions.length;
    if (removed > 0) {
      this.version++;
      await this.scheduleSave();
    }
    return { removed };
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
      this.version++;
      await this.scheduleSave();
    }
    this.openTurnByDshSession.delete(key);
  }

  private ensureTurnForChange(session: InternalSession, dshSessionId: string | undefined, commitBefore: string): InternalTurn {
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
      },
    };
  }

  async recordFileChange(input: RecordChangeInput): Promise<void> {
    await this.init();
    const active = this.getActiveSessionInternal();
    if (!active) return;

    const now = new Date().toISOString();
    const diff = await this.git.getFileDiff(input.fileBaseCommit, input.fileEndCommit, input.filePath);

    // 1. Session-level file ref (preserve earliest baseCommit across all conversations)
    active.files[input.filePath] = await this.buildScopedFileRef(
      active.files[input.filePath],
      input,
      diff,
      now,
    );

    // 2. Conversation-level file ref (isolate baseCommit per DSH conversation)
    const convKey = input.dshSessionId || UNSCOPED_CONVERSATION_ID;
    active.conversationFiles ??= {};
    active.conversationFiles[convKey] ??= {};
    active.conversationFiles[convKey][input.filePath] = await this.buildScopedFileRef(
      active.conversationFiles[convKey][input.filePath],
      input,
      diff,
      now,
    );

    // 3. Turn-level file ref
    const turn = this.ensureTurnForChange(active, input.dshSessionId, input.fileBaseCommit);
    turn.files[input.filePath] = await this.buildScopedFileRef(
      turn.files[input.filePath],
      input,
      diff,
      now,
    );

    turn.endCommit = input.fileEndCommit;
    active.headCommit = input.fileEndCommit;
    this.version++;
    await this.scheduleSave();
  }

  async markActivated(
    serverName: string,
    target: { filePath?: string; objectType?: string; objectName?: string; allForServer?: boolean },
  ): Promise<void> {
    await this.init();
    const active = this.getActiveSessionInternal();
    if (!active) return;

    let changed = false;
    const matchRef = (ref: InternalFileRef) => {
      if (ref.record.serverName !== serverName) return false;
      if (target.allForServer) return true;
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
      this.version++;
      await this.scheduleSave();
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
    this.version++;
    await this.scheduleSave();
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

    return {
      recording: active !== null,
      activeSessionId: active?.id ?? null,
      version: this.version,
      repoPath: this.git.repoDir,
      serversDetected: [...this.serversDetected].sort(),
      settings,
      activeSummary,
    };
  }

  async listSessions(): Promise<TrackingSessionSummary[]> {
    await this.init();
    return this.data.sessions.map((s) => {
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
      };
    });
  }

  async getSession(id: string): Promise<TrackingSession | null> {
    await this.init();
    const s = this.data.sessions.find((item) => item.id === id);
    return s ? this.toPublicSession(s) : null;
  }

  async getDiffDetail(
    sessionId: string,
    filePath: string,
    turnParam?: string,
    dshSessionId?: string,
  ): Promise<DiffDetailResponse | null> {
    await this.init();
    const s = this.data.sessions.find((item) => item.id === sessionId);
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
      // Fallback for legacy sessions stored before conversationFiles existed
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
