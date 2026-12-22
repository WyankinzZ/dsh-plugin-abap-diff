import { randomUUID } from 'node:crypto';
import type { ChangeKind, McpBehaviorEvent } from '../shared/types.ts';
import { analyzeMcpBehavior, summarizeToolResult } from './mcp-monitor.ts';
import { tryReadTarget } from './mcp-reader.ts';
import { parseQualityCheckOutput, resolveQualityCheckIntent } from './quality-parser.ts';
import type { SessionStore } from './session-store.ts';
import type { ShadowGitRepo } from './shadow-git.ts';
import {
  detectToolOutputError,
  extractTextFromToolOutput,
  hasActivationFailure,
  isAbapServerName,
  normalizeNewlines,
  parseMcpToolName,
  resolveWriteIntent,
  type ObjectTargetSpec,
  type WriteIntent,
} from './tool-registry.ts';

interface TargetSnapshot {
  target: ObjectTargetSpec;
  fileBaseCommit: string;
  existedBefore: boolean;
  externalPreEdit: boolean;
  workingBefore: string | null;
  baselineBeforeEdit: string | null;
}

interface PendingCall {
  serverName: string;
  rawToolName: string;
  rawArgs: unknown;
  isAbapServer: boolean;
  intent: WriteIntent | null;
  snapshots: TargetSnapshot[];
  dshSessionId?: string;
  mcpEventId?: string;
  startedMs: number;
  releaseLocks?: () => void;
}

const FILE_LOCK_SAFETY_MS = 60_000;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function hasRegisteredTool(ctx: any, toolName: string): boolean {
  try {
    return Boolean(ctx.tools?.get?.(toolName));
  } catch {
    return false;
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function isAbapMcpServer(ctx: any, serverName: string): boolean {
  if (isAbapServerName(serverName)) return true;
  return (
    hasRegisteredTool(ctx, `mcp__${serverName}__SAP`) ||
    hasRegisteredTool(ctx, `mcp__${serverName}__GetSource`) ||
    hasRegisteredTool(ctx, `mcp__${serverName}__EditSource`)
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function scanRegisteredServers(ctx: any, store: SessionStore): void {
  try {
    let names: string[] = [];
    if (typeof ctx.tools?.getAll === 'function') {
      const list = ctx.tools.getAll() as Array<{ name?: string }>;
      if (Array.isArray(list)) {
        names = list.map((t) => String(t?.name ?? '')).filter(Boolean);
      }
    } else {
      const view = ctx.tools?.view?.();
      if (view?.knownNames) {
        names = [...(view.knownNames as Iterable<string>)].map(String);
      }
    }
    if (names.length === 0) return;
    const found = new Set<string>();
    for (const fullName of names) {
      const parsed = parseMcpToolName(fullName);
      if (
        parsed &&
        (isAbapServerName(parsed.serverName) ||
          parsed.rawName === 'SAP' ||
          parsed.rawName === 'GetSource' ||
          parsed.rawName === 'EditSource')
      ) {
        found.add(parsed.serverName);
      }
    }
    if (found.size > 0) {
      store.registerDetectedServers([...found]);
    }
  } catch {
    // ignore scan errors (e.g. ToolRegistryUnavailableError before root mounts)
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function attachAbapInterceptor(ctx: any, git: ShadowGitRepo, store: SessionStore): () => void {
  const pendingCalls = new Map<string, PendingCall>();
  const callSessionMap = new Map<string, string>();
  const fileLocks = new Map<string, Promise<void>>();
  let latestActiveDshSessionId: string | undefined;

  const acquireFileLocks = async (rawPaths: string[]): Promise<() => void> => {
    const uniqueSorted = [...new Set(rawPaths.filter(Boolean))].sort();
    if (uniqueSorted.length === 0) return () => {};

    const releasers: Array<() => void> = [];
    for (const fp of uniqueSorted) {
      const prev = fileLocks.get(fp) ?? Promise.resolve();
      let resolveCurrent!: () => void;
      const tail = new Promise<void>((r) => {
        resolveCurrent = r;
      });
      fileLocks.set(fp, tail);
      await prev;
      releasers.push(() => {
        resolveCurrent();
        if (fileLocks.get(fp) === tail) {
          fileLocks.delete(fp);
        }
      });
    }

    let released = false;
    const releaseAll = () => {
      if (released) return;
      released = true;
      clearTimeout(safetyTimer);
      for (let i = releasers.length - 1; i >= 0; i--) {
        releasers[i]();
      }
    };
    const safetyTimer = setTimeout(releaseAll, FILE_LOCK_SAFETY_MS);
    safetyTimer.unref?.();
    return releaseAll;
  };

  scanRegisteredServers(ctx, store);

  const offToolsChange = ctx.on('tools/change', () => {
    scanRegisteredServers(ctx, store);
  });

  const offSessionEvent = ctx.on('session/event', (session: any, event: any) => {
    try {
      const dshSessionId =
        typeof session?.id === 'string'
          ? session.id
          : typeof session?.header?.id === 'string'
            ? session.header.id
            : undefined;
      if (dshSessionId) latestActiveDshSessionId = dshSessionId;

      const type = event?.type;
      if (type === 'user/message') {
        const content = event?.data?.content;
        let text = '';
        if (typeof content === 'string') {
          text = content;
        } else if (Array.isArray(content)) {
          text = content
            .filter((b: any) => b?.type === 'text' && typeof b?.text === 'string')
            .map((b: any) => b.text)
            .join(' ');
        }
        if (text) store.noteUserPrompt(dshSessionId, text);
      } else if (type === 'turn/start') {
        store.noteTurnStart(dshSessionId);
      } else if (type === 'turn/end') {
        void store.noteTurnEnd(dshSessionId);
      } else if (type === 'tool/call') {
        const callId = event?.data?.callId ?? event?.data?.id;
        if (typeof callId === 'string' && dshSessionId) {
          callSessionMap.set(callId, dshSessionId);
        }
      }
    } catch {
      // never disrupt host session bus
    }
  });

  const offPre = ctx.on('tools/pre-execute', async (exec: any, next: () => Promise<unknown>) => {
    let releaseLocks: (() => void) | undefined;
    try {
      const publicName = String(exec?.name ?? '');
      const parsedName = parseMcpToolName(publicName);
      if (parsedName) {
        const dshSessionId =
          callSessionMap.get(String(exec?.callId ?? '')) ??
          (typeof exec?.sessionId === 'string' ? exec.sessionId : undefined) ??
          (typeof exec?.session?.id === 'string' ? exec.session.id : undefined) ??
          (typeof exec?.agent?.sessionId === 'string' ? exec.agent.sessionId : undefined) ??
          (typeof exec?.agent?.session?.id === 'string' ? exec.agent.session.id : undefined) ??
          latestActiveDshSessionId;

        const abapServer = isAbapMcpServer(ctx, parsedName.serverName);
        if (abapServer) {
          store.registerDetectedServers([parsedName.serverName]);
        }

        const intent = abapServer
          ? resolveWriteIntent(parsedName.serverName, parsedName.rawName, exec?.arguments)
          : null;

        if (abapServer) {
          const analyzed = analyzeMcpBehavior({
            serverName: parsedName.serverName,
            rawToolName: parsedName.rawName,
            args: exec?.arguments,
            isAbapServer: abapServer,
            writeIntent: intent,
          });
          const policyViolation = store.getServerWriteViolation(parsedName.serverName, {
            intentKind: intent?.kind ?? null,
            category: analyzed.category,
            readOnly: analyzed.readOnly,
          });
          if (
            policyViolation &&
            (intent !== null || !analyzed.readOnly || analyzed.category === 'test')
          ) {
            const blockMsg = `${policyViolation}（工具：${parsedName.rawName} · ${analyzed.purpose}）`;
            if (store.getSettings().monitorMcp) {
              const blockedId = `mcp-${Date.now()}-${randomUUID().slice(0, 6)}`;
              const nowIso = new Date().toISOString();
              await store.recordMcpCallStart({
                id: blockedId,
                callId: String(exec?.callId ?? blockedId),
                serverName: parsedName.serverName,
                rawToolName: parsedName.rawName,
                publicName,
                isAbapServer: true,
                category: analyzed.category,
                readOnly: false,
                purpose: `${policyViolation.startsWith('READONLY_LOCKED') ? '只读锁定已拦截' : '权限策略已拦截'} · ${analyzed.purpose}`,
                targetLabel: analyzed.targetLabel,
                objectType: analyzed.objectType,
                objectName: analyzed.objectName,
                transport: analyzed.transport,
                argsSummary: analyzed.argsSummary,
                status: 'running',
                startedAt: nowIso,
                dshSessionId,
                promptSummary: store.getLatestPrompt(dshSessionId),
                trackingSessionId: store.getActiveSessionId() ?? undefined,
                turnIndex: store.getActiveTurnIndex(dshSessionId),
              });
              await store.recordMcpCallEnd(blockedId, {
                status: 'error',
                endedAt: nowIso,
                durationMs: 0,
                errorMessage: blockMsg,
                resultSummary: blockMsg,
              });
            }
            if (store.isRecording()) {
              const target0 = intent?.targets?.[0];
              const objKey = target0
                ? `${target0.serverName}/${target0.objectType}/${target0.objectName}`
                : analyzed.targetLabel || parsedName.serverName;
              await store.recordFailedCall(
                parsedName.rawName,
                objKey,
                blockMsg,
                dshSessionId,
              );
            }
            return {
              isError: true,
              error: { message: blockMsg },
              content: [{ type: 'text', text: blockMsg }],
            };
          }
        }

        if (abapServer && intent && !store.isRecording()) {
          const canAutoStart =
            store.getSettings().autoStart &&
            intent.kind !== 'activate' &&
            intent.kind !== 'activate-package';
          if (canAutoStart) {
            await store.startSession();
          }
        }

        // Acquire per-file lock before reading SAP baselines so concurrent writes to the same object serialize cleanly.
        if (abapServer && intent && store.isRecording() && intent.targets.length > 0 && exec?.callId) {
          releaseLocks = await acquireFileLocks(intent.targets.map((t) => t.filePath));
        }

        let mcpEventId: string | undefined;
        if (store.getSettings().monitorMcp) {
          const analyzed = analyzeMcpBehavior({
            serverName: parsedName.serverName,
            rawToolName: parsedName.rawName,
            args: exec?.arguments,
            isAbapServer: abapServer,
            writeIntent: intent,
          });
          mcpEventId = `mcp-${Date.now()}-${randomUUID().slice(0, 6)}`;
          const event: McpBehaviorEvent = {
            id: mcpEventId,
            callId: String(exec?.callId ?? mcpEventId),
            serverName: parsedName.serverName,
            rawToolName: parsedName.rawName,
            publicName,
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
            startedAt: new Date().toISOString(),
            dshSessionId,
            promptSummary: store.getLatestPrompt(dshSessionId),
            trackingSessionId: store.getActiveSessionId() ?? undefined,
            turnIndex: store.getActiveTurnIndex(dshSessionId),
          };
          await store.recordMcpCallStart(event);
        }

        const snapshots: TargetSnapshot[] = [];
        if (abapServer && intent && store.isRecording()) {
          if (intent.kind === 'edit' || intent.kind === 'create' || intent.kind === 'delete') {
            for (const target of intent.targets) {
              const targetOp = target.opKind ?? intent.kind;
              const working = await git.readWorkingFile(target.filePath);
              let fileBaseCommit = await git.getHead();
              let existedBefore = working !== null;
              let externalPreEdit = false;
              let baselineBeforeEdit: string | null = working;

              if (targetOp === 'edit' || targetOp === 'delete') {
                const sapSource = await tryReadTarget(ctx, target);
                if (sapSource !== null) {
                  existedBefore = true;
                  baselineBeforeEdit = sapSource;
                  if (working === null) {
                    const baseRes = await git.commitFile(
                      target.filePath,
                      sapSource,
                      `[baseline] ${target.serverName} ${target.objectType} ${target.objectName}`,
                    );
                    fileBaseCommit = baseRes.commitHash;
                  } else if (working !== sapSource) {
                    const extRes = await git.commitFile(
                      target.filePath,
                      sapSource,
                      `[external] ${target.serverName} ${target.objectType} ${target.objectName}`,
                    );
                    fileBaseCommit = extRes.commitHash;
                    externalPreEdit = true;
                  }
                } else if (working === null) {
                  existedBefore = false;
                }
              }

              snapshots.push({
                target,
                fileBaseCommit,
                existedBefore,
                externalPreEdit,
                workingBefore: working,
                baselineBeforeEdit,
              });
            }
          }
        }

        if (exec?.callId) {
          pendingCalls.set(String(exec.callId), {
            serverName: parsedName.serverName,
            rawToolName: parsedName.rawName,
            rawArgs: exec?.arguments,
            isAbapServer: abapServer,
            intent,
            snapshots,
            dshSessionId,
            mcpEventId,
            startedMs: Date.now(),
            releaseLocks,
          });
          releaseLocks = undefined;
        }
      }
    } catch (err) {
      ctx.logger?.warn?.(`[abap-diff] pre-execute hook error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      releaseLocks?.();
    }

    return next();
  });

  const offPost = ctx.on('tools/post-execute', async (exec: any, result: any, next: () => Promise<unknown>) => {
    const callId = String(exec?.callId ?? '');
    const pending = callId ? pendingCalls.get(callId) : undefined;
    if (callId) {
      pendingCalls.delete(callId);
      callSessionMap.delete(callId);
    }

    if (pending) {
      try {
        const outputText = extractTextFromToolOutput(result);
        const toolError = detectToolOutputError(result, outputText);
        let linkedFilePath: string | undefined;
        let diffChanged = false;
        let recordedTurnIndex: number | undefined;

        if (pending.intent && store.isRecording()) {
          if (toolError) {
            const firstTarget = pending.intent.targets[0];
            const objKey = firstTarget
              ? `${firstTarget.serverName}/${firstTarget.objectType}/${firstTarget.objectName}`
              : pending.serverName;
            await store.recordFailedCall(
              pending.intent.rawToolName,
              objKey,
              toolError,
              pending.dshSessionId,
            );
            if (firstTarget && /\bsyntax\s*error\b|语法错误/i.test(toolError)) {
              await store.recordQualityCheck(
                pending.serverName,
                {
                  filePath: firstTarget.filePath,
                  objectType: firstTarget.objectType,
                  objectName: firstTarget.objectName,
                  includeType: firstTarget.includeType,
                },
                'syntax',
                {
                  status: 'fail',
                  summary: '语法错误',
                  errors: 1,
                  checkedAt: new Date().toISOString(),
                  stale: false,
                  mcpEventId: pending.mcpEventId,
                },
              );
            }
          } else {
            const { intent, snapshots, dshSessionId } = pending;

            if (intent.kind === 'activate') {
              for (const target of intent.targets) {
                await store.markActivated(pending.serverName, {
                  filePath: target.filePath,
                  objectType: target.objectType,
                  objectName: target.objectName,
                });
              }
            } else if (intent.kind === 'activate-package') {
              await store.markActivated(pending.serverName, {
                allForServer: true,
                packageName: intent.packageName,
              });
            } else {
              const activationFailed = hasActivationFailure(outputText);
              for (const snap of snapshots) {
                const {
                  target,
                  fileBaseCommit,
                  existedBefore,
                  externalPreEdit,
                  baselineBeforeEdit,
                } = snap;
                const targetOp = target.opKind ?? intent.kind;

                if (targetOp === 'delete') {
                  const delRes = await git.deleteFile(
                    target.filePath,
                    `[ai][${intent.rawToolName}] delete ${target.serverName} ${target.objectType} ${target.objectName}`,
                  );
                  if (delRes.changed) {
                    const rec = await store.recordFileChange({
                      serverName: target.serverName,
                      objectType: target.objectType,
                      objectName: target.objectName,
                      includeType: target.includeType,
                      methodName: target.methodName,
                      language: target.language,
                      packageName: target.packageName,
                      objectUrl: target.objectUrl,
                      filePath: target.filePath,
                      changeKind: 'D',
                      fileBaseCommit,
                      fileEndCommit: delRes.commitHash,
                      active: null,
                      transport: target.transport,
                      toolName: intent.rawToolName,
                      externalPreEdit,
                      dshSessionId,
                    });
                    linkedFilePath ??= target.filePath;
                    diffChanged = true;
                    recordedTurnIndex ??= rec?.turnIndex;
                  }
                  continue;
                }

                const freshSource = await tryReadTarget(ctx, target);
                const normalizedFallback =
                  target.fallbackSource !== undefined ? normalizeNewlines(target.fallbackSource) : null;

                let finalSource: string | null;
                if (freshSource !== null) {
                  // When ADT reads only the active version after an unactivated edit,
                  // prefer explicit fallbackSource if readback returned the exact pre-edit baseline.
                  if (
                    !target.autoActivated &&
                    baselineBeforeEdit !== null &&
                    freshSource === baselineBeforeEdit &&
                    normalizedFallback !== null &&
                    normalizedFallback !== baselineBeforeEdit
                  ) {
                    finalSource = normalizedFallback;
                  } else {
                    finalSource = freshSource;
                  }
                } else {
                  finalSource = normalizedFallback;
                }

                if (finalSource === null) continue;

                const commitRes = await git.commitFile(
                  target.filePath,
                  finalSource,
                  `[ai][${intent.rawToolName}] ${target.serverName} ${target.objectType} ${target.objectName}`,
                );

                if (commitRes.changed) {
                  const kind: ChangeKind = targetOp === 'create' || !existedBefore ? 'A' : 'M';
                  const rec = await store.recordFileChange({
                    serverName: target.serverName,
                    objectType: target.objectType,
                    objectName: target.objectName,
                    includeType: target.includeType,
                    methodName: target.methodName,
                    language: target.language,
                    packageName: target.packageName,
                    objectUrl: target.objectUrl,
                    filePath: target.filePath,
                    changeKind: kind,
                    fileBaseCommit,
                    fileEndCommit: commitRes.commitHash,
                    active: target.autoActivated && !activationFailed ? true : false,
                    transport: target.transport,
                    toolName: intent.rawToolName,
                    externalPreEdit,
                    dshSessionId,
                  });
                  linkedFilePath = target.filePath;
                  diffChanged = true;
                  recordedTurnIndex ??= rec?.turnIndex;
                }
              }
            }
          }
        }

        if (pending.mcpEventId) {
          const endedAt = new Date().toISOString();
          const durationMs = Math.max(0, Date.now() - pending.startedMs);
          await store.recordMcpCallEnd(pending.mcpEventId, {
            status: toolError ? 'error' : 'success',
            endedAt,
            durationMs,
            resultSummary: summarizeToolResult(outputText, toolError),
            errorMessage: toolError ?? undefined,
            trackingSessionId: store.getActiveSessionId() ?? undefined,
            turnIndex: recordedTurnIndex ?? store.getActiveTurnIndex(pending.dshSessionId),
            linkedFilePath,
            diffChanged,
          });
        }

        if (pending.isAbapServer && store.isRecording()) {
          const qualityIntent = resolveQualityCheckIntent(
            pending.serverName,
            pending.rawToolName,
            pending.rawArgs,
          );
          if (qualityIntent) {
            const badge = parseQualityCheckOutput(
              qualityIntent.kind,
              outputText,
              toolError,
              pending.mcpEventId,
            );
            await store.recordQualityCheck(
              pending.serverName,
              {
                filePath: qualityIntent.filePath,
                objectType: qualityIntent.objectType,
                objectName: qualityIntent.objectName,
                includeType: qualityIntent.includeType,
              },
              qualityIntent.kind,
              badge,
            );
          }
        }
      } catch (err) {
        ctx.logger?.warn?.(`[abap-diff] post-execute hook error: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        pending.releaseLocks?.();
      }
    }

    return next();
  });

  return () => {
    offPre();
    offPost();
    offSessionEvent();
    offToolsChange();
    for (const p of pendingCalls.values()) {
      p.releaseLocks?.();
    }
    pendingCalls.clear();
    callSessionMap.clear();
    fileLocks.clear();
  };
}
