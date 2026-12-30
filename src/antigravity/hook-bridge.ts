import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, watch as fsWatch, type FSWatcher } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { analyzeMcpBehavior, summarizeToolResult } from '../host/mcp-monitor.ts';
import { tryReadTarget } from '../host/mcp-reader.ts';
import type { SessionStore } from '../host/session-store.ts';
import type { ShadowGitRepo } from '../host/shadow-git.ts';
import {
  hasActivationFailure,
  isAbapServerName,
  normalizeNewlines,
  parseMcpToolName,
  resolveWriteIntent,
  type ObjectTargetSpec,
} from '../host/tool-registry.ts';
import type { AbapDiffSettings, ChangeKind, McpBehaviorEvent } from '../shared/types.ts';

export const HOOK_SPOOL_FILENAME = 'antigravity-hook-events.jsonl';
const MAX_SPOOL_BYTES_BEFORE_COMPACT = 256 * 1024;

const INTERNAL_SAP_LENS_APP_TOOLS = new Set([
  'sap_lens_rpc',
  'sap_lens_poll_cmd',
  'sap_lens_kv_load',
  'sap_lens_kv_save',
  'sap_lens_ai_explain_prepare',
  'sap_lens_ai_explain_poll',
]);

export interface AntigravityHookSpoolRecord {
  phase: 'pre' | 'post' | 'blocked';
  callId: string;
  conversationId?: string;
  stepIdx?: number;
  lastUserInput?: string;
  serverName: string;
  rawToolName: string;
  publicName: string;
  toolArgs: Record<string, unknown>;
  error?: string;
  blockReason?: string;
  at: string;
}

export interface ExtractedAntigravityMcpCall {
  callId: string;
  conversationId?: string;
  stepIdx?: number;
  lastUserInput?: string;
  serverName: string;
  rawToolName: string;
  publicName: string;
  toolArgs: Record<string, unknown>;
  error?: string;
}

export function resolveAntigravityHookSpoolPath(dataRoot: string): string {
  return path.join(path.resolve(dataRoot), 'data', HOOK_SPOOL_FILENAME);
}

export function resolveAntigravitySettingsPath(dataRoot: string): string {
  return path.join(path.resolve(dataRoot), 'data', 'settings.json');
}

function asTrimmedString(val: unknown): string | undefined {
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : undefined;
}

function coerceObject(val: unknown): Record<string, unknown> {
  if (!val) return {};
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        // ignore malformed json string
      }
    }
    return {};
  }
  if (typeof val === 'object' && !Array.isArray(val)) {
    return val as Record<string, unknown>;
  }
  return {};
}

/**
 * Extracts normalized MCP server/tool/arguments from any Antigravity PreToolUse/PostToolUse
 * stdin payload (supports both PascalCase & camelCase protojson forms, `call_mcp_tool`,
 * `mcp_tool`, and direct `mcp__<server>__<tool>` names).
 */
export function extractAntigravityMcpCall(payload: unknown): ExtractedAntigravityMcpCall | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const root = payload as Record<string, unknown>;
  const tcRaw = root.toolCall ?? root.tool_call;
  if (!tcRaw || typeof tcRaw !== 'object' || Array.isArray(tcRaw)) return null;
  const tc = tcRaw as Record<string, unknown>;

  const stepToolName = asTrimmedString(tc.name) ?? '';
  const rawArgs = coerceObject(tc.args ?? tc.arguments);

  let serverName: string | undefined;
  let rawToolName: string | undefined;
  let toolArgs: Record<string, unknown> = {};

  // Case 1: Antigravity lazy MCP gateway (`call_mcp_tool` / `mcp_tool`)
  const argServer =
    asTrimmedString(rawArgs.ServerName) ??
    asTrimmedString(rawArgs.serverName) ??
    asTrimmedString(rawArgs.server_name);
  const argTool =
    asTrimmedString(rawArgs.ToolName) ??
    asTrimmedString(rawArgs.toolName) ??
    asTrimmedString(rawArgs.tool_name);

  if (argServer && argTool) {
    serverName = argServer;
    rawToolName = argTool;
    toolArgs = coerceObject(rawArgs.Arguments ?? rawArgs.arguments ?? rawArgs.args);
  } else {
    // Case 2: Direct `mcp__<server>__<tool>` style name
    const parsed = parseMcpToolName(stepToolName);
    if (parsed) {
      serverName = parsed.serverName;
      rawToolName = parsed.rawName;
      toolArgs = rawArgs;
    } else if (stepToolName.includes(':')) {
      // Case 3: Colon-delimited `<server>:<tool>` fallback
      const idx = stepToolName.indexOf(':');
      const left = stepToolName.slice(0, idx).trim();
      const right = stepToolName.slice(idx + 1).trim();
      if (left && right) {
        serverName = left;
        rawToolName = right;
        toolArgs = rawArgs;
      }
    }
  }

  if (!serverName || !rawToolName) return null;

  // Ignore internal SAP Lens iframe plumbing calls so MCP Monitor stays clean
  if (
    (serverName === 'sap-lens_sap-lens' || serverName === 'sap-lens') &&
    INTERNAL_SAP_LENS_APP_TOOLS.has(rawToolName)
  ) {
    return null;
  }

  const callId =
    asTrimmedString(tc.id) ??
    asTrimmedString(root.callId) ??
    `agy-${asTrimmedString(root.conversationId) ?? 'conv'}-${String(root.stepIdx ?? Date.now())}-${rawToolName}`;
  const conversationId = asTrimmedString(root.conversationId ?? root.conversation_id);
  const stepIdx =
    typeof root.stepIdx === 'number'
      ? root.stepIdx
      : typeof root.step_idx === 'number'
        ? root.step_idx
        : undefined;
  const lastUserInput = asTrimmedString(root.lastUserInput ?? root.last_user_input);
  const error = asTrimmedString(root.error);

  return {
    callId,
    conversationId,
    stepIdx,
    lastUserInput,
    serverName,
    rawToolName,
    publicName: `mcp__${serverName}__${rawToolName}`,
    toolArgs,
    error,
  };
}

export function isAbapServerOrTool(serverName: string, rawToolName: string): boolean {
  if (isAbapServerName(serverName)) return true;
  return (
    rawToolName === 'SAP' ||
    rawToolName === 'GetSource' ||
    rawToolName === 'EditSource' ||
    rawToolName === 'WriteSource'
  );
}

/**
 * Evaluates SAP Lens `readOnlyLock` / `writePolicy` directly from persisted `settings.json`
 * inside a fast PreToolUse hook subprocess without needing to boot the full server.
 */
export function evaluateWritePolicyFromSettings(
  settings: Partial<AbapDiffSettings> | null | undefined,
  input: {
    serverName: string;
    rawToolName: string;
    toolArgs: Record<string, unknown>;
  },
): { violation: string; purpose: string } | null {
  const abapServer = isAbapServerOrTool(input.serverName, input.rawToolName);
  if (!abapServer) return null;

  const prof = settings?.serverProfiles?.[input.serverName];
  if (!prof) return null;

  const intent = resolveWriteIntent(input.serverName, input.rawToolName, input.toolArgs);
  const analyzed = analyzeMcpBehavior({
    serverName: input.serverName,
    rawToolName: input.rawToolName,
    args: input.toolArgs,
    isAbapServer: true,
    writeIntent: intent,
  });

  if (intent === null && analyzed.readOnly && analyzed.category !== 'test') {
    return null;
  }

  let violation: string | null = null;
  if (prof.readOnlyLock) {
    violation =
      intent !== null
        ? `READONLY_LOCKED: 系统 ${input.serverName} 已开启只读保护锁定，如需解除请在 SAP Lens「连接」权限设置中关闭只读锁。`
        : !analyzed.readOnly
          ? `READONLY_LOCKED: 系统 ${input.serverName} 已开启只读保护锁定，已拦截非只读工具，如需解除请在 SAP Lens「连接」权限设置中关闭只读锁。`
          : null;
  } else if (prof.writePolicy) {
    const wp = prof.writePolicy;
    const kind = intent?.kind ?? '';
    const cat = analyzed.category;
    if ((kind === 'activate' || kind === 'activate-package' || cat === 'activate') && wp.allowActivate === false) {
      violation = `PERMISSION_DENIED: 系统 ${input.serverName} 权限策略禁止激活对象，可在 SAP Lens「连接」中开启。`;
    } else if ((kind === 'create' || cat === 'create') && wp.allowCreateObject === false) {
      violation = `PERMISSION_DENIED: 系统 ${input.serverName} 权限策略禁止新建 ABAP/DDIC 对象，可在 SAP Lens「连接」中开启。`;
    } else if ((kind === 'delete' || cat === 'delete') && wp.allowDeleteObject === false) {
      violation = `PERMISSION_DENIED: 系统 ${input.serverName} 权限策略禁止删除对象，可在 SAP Lens「连接」中开启。`;
    } else if ((kind === 'edit' || cat === 'write') && wp.allowEditSource === false) {
      violation = `PERMISSION_DENIED: 系统 ${input.serverName} 权限策略禁止修改代码，可在 SAP Lens「连接」中开启。`;
    } else if (cat === 'transport' && wp.allowTransport === false) {
      violation = `PERMISSION_DENIED: 系统 ${input.serverName} 权限策略禁止变更传输请求(TR)，可在 SAP Lens「连接」中开启。`;
    } else if (cat === 'test' && wp.allowQualityRun === false) {
      violation = `PERMISSION_DENIED: 系统 ${input.serverName} 权限策略禁止执行质量检查/单测，可在 SAP Lens「连接」中开启。`;
    }
  }

  if (!violation) return null;
  return {
    violation: `${violation}（工具：${input.rawToolName} · ${analyzed.purpose}）`,
    purpose: analyzed.purpose,
  };
}

interface PendingHookCallState {
  eventId: string;
  startedMs: number;
  serverName: string;
  rawToolName: string;
  toolArgs: Record<string, unknown>;
  conversationId?: string;
  snapshots: Array<{
    target: ObjectTargetSpec;
    fileBaseCommit: string;
    existedBefore: boolean;
    externalPreEdit: boolean;
    workingBefore: string | null;
  }>;
}

/**
 * Incrementally ingests `antigravity-hook-events.jsonl` lines into `SessionStore` and
 * coordinates lazy ABAP ShadowGit baseline/readback commits in the background.
 */
export class AntigravityHookIngestor {
  private readonly spoolPath: string;
  private readonly store: SessionStore;
  private readonly git: ShadowGitRepo;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private readonly ctx: any;

  private byteOffset = 0;
  private partialLine = '';
  private syncPromise: Promise<void> | null = null;
  private watcher: FSWatcher | null = null;
  private watchDebounce: ReturnType<typeof setTimeout> | null = null;
  private pendingByCallId = new Map<string, PendingHookCallState>();
  private selfResultsByTool = new Map<string, { resultSummary?: string; atMs: number }>();

  constructor(opts: {
    dataRoot: string;
    store: SessionStore;
    git: ShadowGitRepo;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ctx: any;
  }) {
    this.spoolPath = resolveAntigravityHookSpoolPath(opts.dataRoot);
    this.store = opts.store;
    this.git = opts.git;
    this.ctx = opts.ctx;
  }

  startWatching(): void {
    if (this.watcher) return;
    try {
      const dir = path.dirname(this.spoolPath);
      mkdirSync(dir, { recursive: true });
      const w = fsWatch(dir, (_eventType, filename) => {
        if (filename && String(filename) !== HOOK_SPOOL_FILENAME) return;
        if (this.watchDebounce) clearTimeout(this.watchDebounce);
        this.watchDebounce = setTimeout(() => {
          this.watchDebounce = null;
          void this.sync().catch(() => {});
        }, 80);
        this.watchDebounce.unref?.();
      });
      w.on('error', () => {
        // ignore transient watcher errors; explicit RPC sync() still catches up
      });
      w.unref?.();
      this.watcher = w;
    } catch {
      // non-fatal: explicit sync() before state/mcp-events still ingests everything
    }
  }

  stopWatching(): void {
    if (this.watchDebounce) {
      clearTimeout(this.watchDebounce);
      this.watchDebounce = null;
    }
    if (this.watcher) {
      try {
        this.watcher.close();
      } catch {
        // ignore
      }
      this.watcher = null;
    }
  }

  /**
   * Returns true if a `PreToolUse` hook event for this `sap-lens_sap-lens` tool is already
   * pending in-flight, meaning `PostToolUse` will close it (so the server should not emit a duplicate row).
   */
  hasPendingSelfHook(toolName: string): boolean {
    const now = Date.now();
    for (const p of this.pendingByCallId.values()) {
      if (
        (p.serverName === 'sap-lens_sap-lens' || p.serverName === 'sap-lens') &&
        p.rawToolName === toolName &&
        now - p.startedMs < 30_000
      ) {
        return true;
      }
    }
    return false;
  }

  /**
   * Attaches the real `resultSummary` from a direct `sap-lens_sap-lens` execution so the
   * corresponding `PostToolUse` hook event closes with rich output text instead of generic "执行成功".
   */
  attachSelfResultSummary(toolName: string, resultSummary?: string): void {
    const now = Date.now();
    this.selfResultsByTool.set(toolName, { resultSummary, atMs: now });
    for (const [k, v] of this.selfResultsByTool.entries()) {
      if (now - v.atMs > 30_000) this.selfResultsByTool.delete(k);
    }
  }

  private consumeSelfResultSummary(serverName: string, rawToolName: string): string | undefined {
    if (serverName !== 'sap-lens_sap-lens' && serverName !== 'sap-lens') return undefined;
    const hit = this.selfResultsByTool.get(rawToolName);
    if (!hit) return undefined;
    this.selfResultsByTool.delete(rawToolName);
    return Date.now() - hit.atMs <= 30_000 ? hit.resultSummary : undefined;
  }

  async sync(): Promise<void> {
    if (this.syncPromise) return this.syncPromise;
    this.syncPromise = this.syncInternal().finally(() => {
      this.syncPromise = null;
    });
    return this.syncPromise;
  }

  private async syncInternal(): Promise<void> {
    if (!existsSync(this.spoolPath)) return;
    let stat;
    try {
      stat = await fs.stat(this.spoolPath);
    } catch {
      return;
    }

    // Handle external truncation / rotation
    if (stat.size < this.byteOffset) {
      this.byteOffset = 0;
      this.partialLine = '';
    }
    if (stat.size === this.byteOffset) return;

    const fh = await fs.open(this.spoolPath, 'r');
    let chunkStr = '';
    try {
      const length = stat.size - this.byteOffset;
      const buf = Buffer.alloc(length);
      const { bytesRead } = await fh.read(buf, 0, length, this.byteOffset);
      this.byteOffset += bytesRead;
      chunkStr = buf.subarray(0, bytesRead).toString('utf8');
    } finally {
      await fh.close();
    }

    const combined = this.partialLine + chunkStr;
    const lines = combined.split(/\r?\n/);
    this.partialLine = lines.pop() ?? '';

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;
      let rec: AntigravityHookSpoolRecord;
      try {
        rec = JSON.parse(trimmed) as AntigravityHookSpoolRecord;
      } catch {
        continue;
      }
      if (!rec || !rec.serverName || !rec.rawToolName) continue;
      await this.applyRecord(rec).catch(() => {
        // never crash sync loop on single malformed record
      });
    }

    // Compact processed spool file once all pending calls have drained and file is large
    if (
      this.pendingByCallId.size === 0 &&
      !this.partialLine &&
      this.byteOffset >= MAX_SPOOL_BYTES_BEFORE_COMPACT
    ) {
      try {
        await fs.writeFile(this.spoolPath, '', 'utf8');
        this.byteOffset = 0;
      } catch {
        // ignore compaction failure
      }
    }
  }

  private async applyRecord(rec: AntigravityHookSpoolRecord): Promise<void> {
    const abapServer = isAbapServerOrTool(rec.serverName, rec.rawToolName);
    if (abapServer) {
      this.store.registerDetectedServers([rec.serverName]);
    }
    if (rec.lastUserInput) {
      this.store.noteUserPrompt(rec.conversationId, rec.lastUserInput);
    }

    const intent = abapServer
      ? resolveWriteIntent(rec.serverName, rec.rawToolName, rec.toolArgs)
      : null;
    const analyzed = analyzeMcpBehavior({
      serverName: rec.serverName,
      rawToolName: rec.rawToolName,
      args: rec.toolArgs,
      isAbapServer: abapServer,
      writeIntent: intent,
    });

    const atMs = Date.parse(rec.at) || Date.now();

    if (rec.phase === 'blocked') {
      const msg = rec.blockReason || `策略拦截 · ${analyzed.purpose}`;
      if (this.store.getSettings().monitorMcp) {
        const eventId = `mcp-agy-${atMs}-${randomUUID().slice(0, 6)}`;
        await this.store.recordMcpCallStart({
          id: eventId,
          callId: rec.callId,
          serverName: rec.serverName,
          rawToolName: rec.rawToolName,
          publicName: rec.publicName,
          isAbapServer: abapServer,
          category: analyzed.category,
          readOnly: false,
          purpose: `${msg.startsWith('READONLY_LOCKED') ? '只读锁定已拦截' : '权限策略已拦截'} · ${analyzed.purpose}`,
          targetLabel: analyzed.targetLabel,
          objectType: analyzed.objectType,
          objectName: analyzed.objectName,
          transport: analyzed.transport,
          argsSummary: analyzed.argsSummary,
          status: 'running',
          startedAt: rec.at,
          dshSessionId: rec.conversationId,
          promptSummary: this.store.getLatestPrompt(rec.conversationId),
          trackingSessionId: this.store.getActiveSessionId() ?? undefined,
          turnIndex: this.store.getActiveTurnIndex(rec.conversationId),
        });
        await this.store.recordMcpCallEnd(eventId, {
          status: 'error',
          endedAt: rec.at,
          durationMs: 0,
          errorMessage: msg,
          resultSummary: msg,
        });
      }
      if (this.store.isRecording()) {
        const target0 = intent?.targets?.[0];
        const objKey = target0
          ? `${target0.serverName}/${target0.objectType}/${target0.objectName}`
          : analyzed.targetLabel || rec.serverName;
        await this.store.recordFailedCall(rec.rawToolName, objKey, msg, rec.conversationId);
      }
      return;
    }

    if (rec.phase === 'pre') {
      if (abapServer && intent && !this.store.isRecording()) {
        const canAutoStart =
          this.store.getSettings().autoStart &&
          intent.kind !== 'activate' &&
          intent.kind !== 'activate-package';
        if (canAutoStart) {
          await this.store.startSession();
        }
      }

      let eventId = `mcp-agy-${atMs}-${randomUUID().slice(0, 6)}`;
      if (this.store.getSettings().monitorMcp) {
        const event: McpBehaviorEvent = {
          id: eventId,
          callId: rec.callId,
          serverName: rec.serverName,
          rawToolName: rec.rawToolName,
          publicName: rec.publicName,
          isAbapServer: abapServer,
          category: analyzed.category,
          readOnly: analyzed.readOnly,
          purpose: analyzed.purpose,
          targetLabel: analyzed.targetLabel,
          objectType: analyzed.objectType,
          objectName: analyzed.objectName,
          transport: analyzed.transport,
          argsSummary: analyzed.argsSummary,
          status: 'running',
          startedAt: rec.at,
          dshSessionId: rec.conversationId,
          promptSummary: this.store.getLatestPrompt(rec.conversationId),
          trackingSessionId: this.store.getActiveSessionId() ?? undefined,
          turnIndex: this.store.getActiveTurnIndex(rec.conversationId),
        };
        await this.store.recordMcpCallStart(event);
      }

      const snapshots: PendingHookCallState['snapshots'] = [];
      if (abapServer && intent && this.store.isRecording()) {
        if (intent.kind === 'edit' || intent.kind === 'create' || intent.kind === 'delete') {
          for (const target of intent.targets) {
            const working = await this.git.readWorkingFile(target.filePath);
            const fileBaseCommit = await this.git.getHead();
            snapshots.push({
              target,
              fileBaseCommit,
              existedBefore: working !== null,
              externalPreEdit: false,
              workingBefore: working,
            });
          }
        }
      }

      this.pendingByCallId.set(rec.callId, {
        eventId,
        startedMs: atMs,
        serverName: rec.serverName,
        rawToolName: rec.rawToolName,
        toolArgs: rec.toolArgs,
        conversationId: rec.conversationId,
        snapshots,
      });
      return;
    }

    // phase === 'post'
    const pending = this.pendingByCallId.get(rec.callId);
    if (pending) this.pendingByCallId.delete(rec.callId);

    const hasError = Boolean(rec.error);
    let eventId = pending?.eventId;
    const durationMs = pending ? Math.max(0, atMs - pending.startedMs) : 0;

    if (!eventId && this.store.getSettings().monitorMcp) {
      eventId = `mcp-agy-${atMs}-${randomUUID().slice(0, 6)}`;
      await this.store.recordMcpCallStart({
        id: eventId,
        callId: rec.callId,
        serverName: rec.serverName,
        rawToolName: rec.rawToolName,
        publicName: rec.publicName,
        isAbapServer: abapServer,
        category: analyzed.category,
        readOnly: analyzed.readOnly,
        purpose: analyzed.purpose,
        targetLabel: analyzed.targetLabel,
        objectType: analyzed.objectType,
        objectName: analyzed.objectName,
        transport: analyzed.transport,
        argsSummary: analyzed.argsSummary,
        status: 'running',
        startedAt: rec.at,
        dshSessionId: rec.conversationId,
        promptSummary: this.store.getLatestPrompt(rec.conversationId),
        trackingSessionId: this.store.getActiveSessionId() ?? undefined,
        turnIndex: this.store.getActiveTurnIndex(rec.conversationId),
      });
    }

    let linkedFilePath: string | undefined;
    let diffChanged: boolean | undefined;

    if (!hasError && abapServer && intent && this.store.isRecording()) {
      if (intent.kind === 'activate' || intent.kind === 'activate-package') {
        const failed = hasActivationFailure(rec.error ?? '');
        if (!failed) {
          if (intent.kind === 'activate-package' && intent.packageName) {
            await this.store.markActivated(rec.serverName, {
              allForServer: true,
              packageName: intent.packageName,
            });
          } else {
            for (const target of intent.targets) {
              await this.store.markActivated(rec.serverName, {
                filePath: target.filePath,
                objectType: target.objectType,
                objectName: target.objectName,
              });
            }
          }
        }
      } else if (intent.kind === 'edit' || intent.kind === 'create' || intent.kind === 'delete') {
        const targetsToProcess = pending?.snapshots.length
          ? pending.snapshots
          : intent.targets.map((target) => ({
              target,
              fileBaseCommit: '',
              existedBefore: false,
              externalPreEdit: false,
              workingBefore: null as string | null,
            }));

        for (const snap of targetsToProcess) {
          const { target } = snap;
          const targetOp = target.opKind ?? intent.kind;
          const fileBaseCommit = snap.fileBaseCommit || (await this.git.getHead());

          if (targetOp === 'delete') {
            if (snap.existedBefore) {
              const delRes = await this.git.deleteFile(
                target.filePath,
                `[ai][${rec.rawToolName}] delete ${target.serverName} ${target.objectType} ${target.objectName}`,
              );
              if (delRes.changed) {
                await this.store.recordFileChange({
                  serverName: target.serverName,
                  objectType: target.objectType,
                  objectName: target.objectName,
                  includeType: target.includeType,
                  language: target.language,
                  packageName: target.packageName,
                  objectUrl: target.objectUrl,
                  filePath: target.filePath,
                  changeKind: 'D',
                  fileBaseCommit,
                  fileEndCommit: delRes.commitHash,
                  active: null,
                  transport: target.transport,
                  toolName: rec.rawToolName,
                  dshSessionId: rec.conversationId,
                });
                linkedFilePath = linkedFilePath ?? target.filePath;
                diffChanged = true;
              }
            }
            continue;
          }

          let afterSource: string | null = null;
          try {
            afterSource = await tryReadTarget(this.ctx, target);
          } catch {
            afterSource = null;
          }
          if (afterSource === null && target.fallbackSource !== undefined) {
            afterSource = target.fallbackSource;
          }
          if (afterSource === null) continue;

          const normAfter = normalizeNewlines(afterSource);
          if (snap.workingBefore !== null && normalizeNewlines(snap.workingBefore) === normAfter) {
            continue;
          }

          const commitRes = await this.git.commitFile(
            target.filePath,
            afterSource,
            `[ai][${rec.rawToolName}] ${target.serverName} ${target.objectType} ${target.objectName}`,
          );
          if (commitRes.changed) {
            const changeKind: ChangeKind =
              targetOp === 'create' || !snap.existedBefore ? 'A' : 'M';
            await this.store.recordFileChange({
              serverName: target.serverName,
              objectType: target.objectType,
              objectName: target.objectName,
              includeType: target.includeType,
              language: target.language,
              packageName: target.packageName,
              objectUrl: target.objectUrl,
              filePath: target.filePath,
              changeKind,
              fileBaseCommit,
              fileEndCommit: commitRes.commitHash,
              active: target.autoActivated ? true : false,
              transport: target.transport,
              toolName: rec.rawToolName,
              externalPreEdit: snap.externalPreEdit,
              dshSessionId: rec.conversationId,
            });
            linkedFilePath = linkedFilePath ?? target.filePath;
            diffChanged = true;
          }
        }
      }
    } else if (hasError && abapServer && intent && this.store.isRecording()) {
      const target0 = intent.targets[0];
      const objKey = target0
        ? `${target0.serverName}/${target0.objectType}/${target0.objectName}`
        : analyzed.targetLabel || rec.serverName;
      await this.store.recordFailedCall(
        rec.rawToolName,
        objKey,
        rec.error || 'Tool execution failed',
        rec.conversationId,
      );
    }

    if (eventId && this.store.getSettings().monitorMcp) {
      const richSelfSummary = this.consumeSelfResultSummary(rec.serverName, rec.rawToolName);
      await this.store.recordMcpCallEnd(eventId, {
        status: hasError ? 'error' : 'success',
        endedAt: rec.at,
        durationMs,
        errorMessage: hasError ? rec.error : undefined,
        resultSummary: hasError
          ? summarizeToolResult(null, rec.error)
          : richSelfSummary ?? (diffChanged ? '已完成（已记录代码 Diff）' : '执行成功'),
        trackingSessionId: this.store.getActiveSessionId() ?? undefined,
        turnIndex: this.store.getActiveTurnIndex(rec.conversationId),
        linkedFilePath,
        diffChanged,
      });
    }
  }
}
