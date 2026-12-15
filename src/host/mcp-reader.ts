import { randomUUID } from 'node:crypto';
import { extractTextFromToolOutput, type ObjectTargetSpec } from './tool-registry.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function hasMcpTool(ctx: any, publicName: string): boolean {
  try {
    return Boolean(ctx.tools?.get?.(publicName));
  } catch {
    return false;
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
  const publicName = `mcp__${serverName}__${rawToolName}`;
  try {
    const toolDef = ctx.tools?.get?.(publicName);
    if (!toolDef || typeof toolDef.execute !== 'function') return null;

    const output = await toolDef.execute(args, {
      signal: AbortSignal.timeout(timeoutMs),
      callId: `abap-diff-read-${Date.now()}-${randomUUID().slice(0, 6)}`,
      name: publicName,
      arguments: args,
      deferContext: () => {},
    });
    return extractTextFromToolOutput(output);
  } catch {
    return null;
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function tryReadTarget(ctx: any, target: ObjectTargetSpec): Promise<string | null> {
  const candidates = [target.readCall, ...(target.fallbackReadCalls ?? [])].filter(
    (c): c is NonNullable<typeof c> => Boolean(c),
  );
  for (const call of candidates) {
    const publicName = `mcp__${target.serverName}__${call.rawToolName}`;
    try {
      if (!ctx.tools?.get?.(publicName)) continue;
    } catch {
      continue;
    }
    const output = await invokeReadTool(ctx, target.serverName, call.rawToolName, call.args);
    if (output !== null) return output;
  }
  return null;
}
