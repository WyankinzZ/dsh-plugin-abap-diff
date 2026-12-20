import type { SapSystemInfoSnapshot } from '../shared/types.ts';
import { hasMcpTool, invokeReadToolResult } from './mcp-reader.ts';
import { mapWithConcurrency, type SessionStore } from './session-store.ts';
import { detectToolOutputError } from './tool-registry.ts';

function parseFlexibleJson(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(trimmed);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function pickString(rec: Record<string, unknown> | null, keys: string[]): string | undefined {
  if (!rec) return undefined;
  for (const k of keys) {
    const v = rec[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
    if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  }
  return undefined;
}

function extractRegexField(text: string, pattern: RegExp): string | undefined {
  const m = pattern.exec(text);
  return m?.[1]?.trim() || undefined;
}

function mergeSnapshotFromText(target: Partial<SapSystemInfoSnapshot>, text: string): void {
  const json = parseFlexibleJson(text);
  if (json) {
    target.sid ??= pickString(json, ['sid', 'system_id', 'sysid', 'systemId', 'SID'])?.toUpperCase();
    target.client ??= pickString(json, ['client', 'mandt', 'sap_client', 'Client']);
    target.user ??= pickString(json, ['user', 'username', 'user_name', 'sy_uname', 'syUname'])?.toUpperCase();
    target.host ??= pickString(json, ['host', 'ashost', 'hostname', 'server', 'url']);
    target.release ??= pickString(json, ['release', 'sap_release', 'version', 'netweaver']);
  }
  target.sid ??= extractRegexField(text, /\b(?:sid|sysid|system[\s_-]?id)\s*[:=]\s*([A-Z0-9]{3})\b/i)?.toUpperCase();
  target.client ??= extractRegexField(text, /\b(?:client|mandt)\s*[:=]\s*(\d{3})\b/i);
  target.user ??= extractRegexField(text, /\b(?:user(?:_?name)?|sy-uname)\s*[:=]\s*([A-Z0-9_$-]{2,})\b/i)?.toUpperCase();
  target.host ??= extractRegexField(text, /\b(?:host(?:name)?|ashost|server)\s*[:=]\s*([^\s,;]+)/i);
  target.release ??= extractRegexField(text, /\b(?:release|sap[\s_-]?release)\s*[:=]\s*([A-Z0-9._-]{2,})/i);
}

/**
 * Probe SAP SID, client, user, host, and release for a registered MCP server using read-only tools.
 */
export async function probeSapServerInfo(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  serverName: string,
): Promise<SapSystemInfoSnapshot> {
  const srv = serverName.trim();
  const hasSysInfo = hasMcpTool(ctx, `mcp__${srv}__GetSystemInfo`);
  const hasConnInfo = hasMcpTool(ctx, `mcp__${srv}__GetConnectionInfo`);
  const hasHyper = hasMcpTool(ctx, `mcp__${srv}__SAP`);

  if (!hasSysInfo && !hasConnInfo && !hasHyper) {
    throw new Error(`系统 ${srv} 未挂载 GetSystemInfo / GetConnectionInfo / SAP 工具`);
  }

  const acc: Partial<SapSystemInfoSnapshot> = {};
  let succeeded = 0;
  let lastError: string | null = null;

  if (hasSysInfo) {
    const res = await invokeReadToolResult(ctx, srv, 'GetSystemInfo', {});
    const err = res.output === null ? (res.error || 'GetSystemInfo 调用失败或超时') : detectToolOutputError(undefined, res.output);
    if (!err && res.output) {
      mergeSnapshotFromText(acc, res.output);
      succeeded++;
    } else {
      lastError = err;
    }
  }

  if (hasConnInfo) {
    const res = await invokeReadToolResult(ctx, srv, 'GetConnectionInfo', {});
    const err = res.output === null ? (res.error || 'GetConnectionInfo 调用失败或超时') : detectToolOutputError(undefined, res.output);
    if (!err && res.output) {
      mergeSnapshotFromText(acc, res.output);
      succeeded++;
    } else {
      lastError = err;
    }
  }

  if (succeeded === 0 && hasHyper) {
    const res = await invokeReadToolResult(ctx, srv, 'SAP', {
      action: 'system',
      params: { type: 'system_info' },
    });
    const err = res.output === null ? (res.error || 'SAP system_info 调用失败或超时') : detectToolOutputError(undefined, res.output);
    if (!err && res.output) {
      mergeSnapshotFromText(acc, res.output);
      succeeded++;
    } else {
      lastError = err;
    }
  }

  if (succeeded === 0 && lastError) {
    throw new Error(lastError);
  }

  return {
    ...(acc.sid ? { sid: acc.sid } : {}),
    ...(acc.client ? { client: acc.client } : {}),
    ...(acc.user ? { user: acc.user } : {}),
    ...(acc.host ? { host: acc.host } : {}),
    ...(acc.release ? { release: acc.release } : {}),
    fetchedAt: new Date().toISOString(),
  };
}

/**
 * Probe system metadata for one or all detected SAP MCP servers and persist into store cache.
 */
export async function probeAllServers(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  store: SessionStore,
  targetServerName?: string,
): Promise<Record<string, SapSystemInfoSnapshot>> {
  const targets = targetServerName?.trim()
    ? [targetServerName.trim()]
    : store.getDetectedServers();

  if (targets.length > 0) {
    await mapWithConcurrency(targets, 3, async (srv) => {
      try {
        const snapshot = await probeSapServerInfo(ctx, srv);
        store.setServerInfo(srv, snapshot);
      } catch {
        // Keep previously cached snapshot (if any) when a single server probe fails
      }
    });
  }
  return store.getServerInfos();
}
