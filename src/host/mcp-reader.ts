import { randomUUID } from 'node:crypto';
import { extractTextFromToolOutput, type ObjectTargetSpec } from './tool-registry.ts';

export interface InvokeReadToolResult {
  output: string | null;
  error?: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function hasMcpTool(ctx: any, publicName: string): boolean {
  try {
    return Boolean(ctx.tools?.get?.(publicName));
  } catch {
    return false;
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function invokeReadToolResult(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  serverName: string,
  rawToolName: string,
  args: Record<string, unknown>,
  timeoutMs = 25_000,
): Promise<InvokeReadToolResult> {
  const publicName = `mcp__${serverName}__${rawToolName}`;
  try {
    const toolDef = ctx.tools?.get?.(publicName);
    if (!toolDef || typeof toolDef.execute !== 'function') {
      return { output: null, error: `工具 ${publicName} 未挂载或不可执行` };
    }

    const output = await toolDef.execute(args, {
      signal: AbortSignal.timeout(timeoutMs),
      callId: `abap-diff-read-${Date.now()}-${randomUUID().slice(0, 6)}`,
      name: publicName,
      arguments: args,
      deferContext: () => {},
    });
    const text = extractTextFromToolOutput(output);
    const rec = output && typeof output === 'object' ? (output as { isError?: boolean; error?: { message?: string } }) : null;
    if (rec?.isError || rec?.error?.message) {
      return {
        output: null,
        error: rec.error?.message || text || `${rawToolName} 调用返回错误`,
      };
    }
    if (text === null) {
      return { output: null, error: `${rawToolName} 返回空内容` };
    }
    return { output: text };
  } catch (err) {
    return {
      output: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function invokeReadTool(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  serverName: string,
  rawToolName: string,
  args: Record<string, unknown>,
  timeoutMs = 25_000,
): Promise<string | null> {
  const res = await invokeReadToolResult(ctx, serverName, rawToolName, args, timeoutMs);
  return res.output;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function tryReadTargetDetailed(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  target: ObjectTargetSpec,
): Promise<{ source: string | null; error?: string }> {
  const candidates = [target.readCall, ...(target.fallbackReadCalls ?? [])].filter(
    (c): c is NonNullable<typeof c> => Boolean(c),
  );
  let lastError: string | undefined;
  for (const call of candidates) {
    const publicName = `mcp__${target.serverName}__${call.rawToolName}`;
    try {
      if (!ctx.tools?.get?.(publicName)) continue;
    } catch {
      continue;
    }
    const res = await invokeReadToolResult(ctx, target.serverName, call.rawToolName, call.args);
    if (res.output !== null) return { source: res.output };
    if (res.error) lastError = res.error;
  }
  return { source: null, ...(lastError ? { error: lastError } : {}) };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function tryReadTarget(ctx: any, target: ObjectTargetSpec): Promise<string | null> {
  const res = await tryReadTargetDetailed(ctx, target);
  return res.source;
}
