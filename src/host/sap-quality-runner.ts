import { randomUUID } from 'node:crypto';
import type {
  McpBehaviorEvent,
  QualityCheckKind,
  QualityRunSummary,
  TouchedObjectRecord,
  TrackingSession,
} from '../shared/types.ts';
import { summarizeToolResult } from './mcp-monitor.ts';
import { hasMcpTool, invokeReadToolResult, tryReadTarget } from './mcp-reader.ts';
import { parseQualityCheckOutput } from './quality-parser.ts';
import { buildTargetSpecForRecord, extractParentForRecord } from './sap-reconcile.ts';
import { mapWithConcurrency, type SessionStore } from './session-store.ts';
import type { ShadowGitRepo } from './shadow-git.ts';
import {
  buildAdtObjectUrl,
  detectToolOutputError,
  normalizeObjectType,
  stripSourceSubpath,
} from './tool-registry.ts';

export interface QualityRunOptions {
  kinds?: QualityCheckKind[];
  filePath?: string;
}

const SYNTAX_SUPPORTED_TYPES = new Set([
  'PROG',
  'CLAS',
  'INTF',
  'FUNC',
  'FUGR',
  'INCL',
  'DDLS',
  'BDEF',
  'SRVD',
  'SRVB',
  'ENHO',
]);

const ATC_SKIPPED_TYPES = new Set(['TEXT', 'MSAG', 'UI5', 'DEVC']);
const UNIT_TEST_SUPPORTED_TYPES = new Set(['CLAS', 'PROG', 'FUGR', 'FUNC']);

const KIND_PURPOSE: Record<QualityCheckKind, string> = {
  syntax: '手动质检 · 语法检查',
  atc: '手动质检 · ATC 静态检查',
  unitTest: '手动质检 · ABAP Unit 单测',
};

const EXPERT_TOOL: Record<QualityCheckKind, string> = {
  syntax: 'SyntaxCheck',
  atc: 'RunATCCheck',
  unitTest: 'RunUnitTests',
};

function isKindApplicable(record: TouchedObjectRecord, kind: QualityCheckKind): boolean {
  const type = normalizeObjectType(record.objectType);
  if (kind === 'syntax') return SYNTAX_SUPPORTED_TYPES.has(type);
  if (kind === 'atc') return !ATC_SKIPPED_TYPES.has(type);
  return UNIT_TEST_SUPPORTED_TYPES.has(type);
}

export async function runSessionQualityChecks(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  git: ShadowGitRepo,
  store: SessionStore,
  sessionId: string,
  options: QualityRunOptions = {},
): Promise<{ summary: QualityRunSummary; session: TrackingSession } | null> {
  const session = await store.getSession(sessionId);
  if (!session) return null;

  const requestedKinds = (
    options.kinds && options.kinds.length > 0 ? [...new Set(options.kinds)] : ['syntax', 'atc', 'unitTest']
  ) as QualityCheckKind[];

  const candidates = session.files.filter((f) => {
    if (f.changeKind === 'D') return false;
    if (options.filePath && f.filePath !== options.filePath) return false;
    return true;
  });

  const endCommits = await store.getSessionFileEndCommits(sessionId);
  const tasks: Array<{ record: TouchedObjectRecord; kind: QualityCheckKind }> = [];
  const seenObjChecks = new Set<string>();
  let skippedCount = 0;

  for (const record of candidates) {
    const normType = normalizeObjectType(record.objectType);
    for (const kind of requestedKinds) {
      if (!isKindApplicable(record, kind)) {
        skippedCount++;
        continue;
      }
      // Deduplicate class-level ATC / UnitTest across multiple CLAS includes in session-wide runs
      if (!options.filePath && normType === 'CLAS' && (kind === 'atc' || kind === 'unitTest')) {
        const key = `${record.serverName}:CLAS:${record.objectName}:${kind}`;
        if (seenObjChecks.has(key)) continue;
        seenObjChecks.add(key);
      }
      tasks.push({ record, kind });
    }
  }

  let checkedCount = 0;
  let passedCount = 0;
  let warnCount = 0;
  let failCount = 0;
  const errors: QualityRunSummary['errors'] = [];

  await mapWithConcurrency(tasks, 3, async ({ record, kind }) => {
    const type = normalizeObjectType(record.objectType);
    const parent = extractParentForRecord(record);
    let objectUrl = buildAdtObjectUrl({
      objectType: type,
      objectName: record.objectName,
      includeType: kind === 'syntax' ? record.includeType : undefined,
      parent,
      objectUrl:
        kind === 'syntax' ? record.objectUrl : stripSourceSubpath(record.objectUrl),
    });
    if (kind === 'syntax' && type === 'CLAS' && !record.includeType && objectUrl && !objectUrl.includes('/source/')) {
      objectUrl = `${objectUrl}/source/main`;
    }
    if (kind === 'syntax' && type === 'PROG' && objectUrl && !objectUrl.includes('/source/')) {
      objectUrl = `${objectUrl}/source/main`;
    }

    const expertName = EXPERT_TOOL[kind];
    const hasExpert = hasMcpTool(ctx, `mcp__${record.serverName}__${expertName}`);
    const hasHyper = hasMcpTool(ctx, `mcp__${record.serverName}__SAP`);
    if (!hasExpert && !hasHyper) {
      skippedCount++;
      errors.push({
        filePath: record.filePath,
        kind,
        message: `${record.serverName} 未暴露 ${expertName} 或 SAP 工具`,
      });
      return;
    }

    let rawToolName = expertName;
    let callArgs: Record<string, unknown> = {};

    if (kind === 'syntax') {
      let content = await tryReadTarget(ctx, buildTargetSpecForRecord(ctx, record));
      if (content === null) {
        const endCommit = endCommits.get(record.filePath);
        if (endCommit) {
          content = await git.showAtCommit(endCommit, record.filePath);
        }
      }
      if (content === null) {
        skippedCount++;
        errors.push({
          filePath: record.filePath,
          kind,
          message: `无法读取 ${type} ${record.objectName} 源码用于语法检查`,
        });
        return;
      }
      if (hasExpert) {
        if (!objectUrl) {
          skippedCount++;
          errors.push({ filePath: record.filePath, kind, message: '缺少有效的 ADT object_url' });
          return;
        }
        callArgs = { object_url: objectUrl, content };
      } else {
        rawToolName = 'SAP';
        callArgs = {
          action: 'analyze',
          params: {
            type: 'syntax_check',
            ...(objectUrl ? { object_url: objectUrl } : { object_type: type, object_name: record.objectName }),
            content,
            ...(record.includeType ? { include: record.includeType } : {}),
          },
        };
      }
    } else if (kind === 'atc') {
      if (hasExpert) {
        if (!objectUrl) {
          skippedCount++;
          errors.push({ filePath: record.filePath, kind, message: '缺少有效的 ADT object_url' });
          return;
        }
        callArgs = { object_url: objectUrl, max_results: 100 };
      } else {
        rawToolName = 'SAP';
        callArgs = {
          action: 'test',
          params: {
            type: 'atc',
            ...(objectUrl ? { object_url: objectUrl } : { object_type: type, object_name: record.objectName }),
            max_results: 100,
          },
        };
      }
    } else {
      if (hasExpert) {
        if (!objectUrl) {
          skippedCount++;
          errors.push({ filePath: record.filePath, kind, message: '缺少有效的 ADT object_url' });
          return;
        }
        callArgs = { object_url: objectUrl, include_dangerous: false, include_long: false };
      } else {
        rawToolName = 'SAP';
        callArgs = {
          action: 'test',
          target: `${type} ${record.objectName}`,
          params: {
            ...(objectUrl ? { object_url: objectUrl } : {}),
            include_dangerous: false,
            include_long: false,
          },
        };
      }
    }

    const mcpEventId = `mcp-${Date.now()}-${randomUUID().slice(0, 6)}`;
    const startedMs = Date.now();
    const mcpEvent: McpBehaviorEvent = {
      id: mcpEventId,
      callId: mcpEventId,
      serverName: record.serverName,
      rawToolName,
      publicName: `mcp__${record.serverName}__${rawToolName}`,
      isAbapServer: true,
      category: 'test',
      readOnly: true,
      purpose: `${KIND_PURPOSE[kind]}: ${type} ${record.objectName}`,
      targetLabel: `${type} ${record.objectName}`,
      objectType: type,
      objectName: record.objectName,
      argsSummary: JSON.stringify(
        kind === 'syntax' ? { ...callArgs, content: '<source omitted>' } : callArgs,
      ).slice(0, 300),
      status: 'running',
      startedAt: new Date().toISOString(),
      trackingSessionId: sessionId,
      linkedFilePath: record.filePath,
    };
    await store.recordMcpCallStart(mcpEvent);

    const res = await invokeReadToolResult(ctx, record.serverName, rawToolName, callArgs);
    const out = res.output;
    const toolErr = out === null ? (res.error || `${rawToolName} 调用失败或超时`) : detectToolOutputError(undefined, out);

    await store.recordMcpCallEnd(mcpEventId, {
      status: toolErr ? 'error' : 'success',
      endedAt: new Date().toISOString(),
      durationMs: Math.max(0, Date.now() - startedMs),
      resultSummary: summarizeToolResult(out, toolErr),
      errorMessage: toolErr ?? undefined,
      linkedFilePath: record.filePath,
    });

    const badge = parseQualityCheckOutput(kind, out, toolErr, mcpEventId);
    await store.recordQualityCheckForSession(
      sessionId,
      record.serverName,
      {
        filePath: record.filePath,
        objectType: type,
        objectName: record.objectName,
        includeType: record.includeType,
      },
      kind,
      badge,
    );

    checkedCount++;
    if (badge.status === 'pass') passedCount++;
    else if (badge.status === 'warn') warnCount++;
    else failCount++;
    if (toolErr) {
      errors.push({ filePath: record.filePath, kind, message: toolErr });
    }
  });

  const updatedSession = (await store.getSession(sessionId)) ?? session;
  return {
    summary: {
      sessionId,
      checkedAt: new Date().toISOString(),
      kinds: requestedKinds,
      checkedCount,
      passedCount,
      warnCount,
      failCount,
      skippedCount,
      errors,
    },
    session: updatedSession,
  };
}
