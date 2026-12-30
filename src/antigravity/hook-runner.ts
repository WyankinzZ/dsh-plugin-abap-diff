import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AbapDiffSettings } from '../shared/types.ts';
import {
  evaluateWritePolicyFromSettings,
  extractAntigravityMcpCall,
  resolveAntigravityHookSpoolPath,
  resolveAntigravitySettingsPath,
  type AntigravityHookSpoolRecord,
} from './hook-bridge.ts';

function readStdinSync(): string {
  try {
    return readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function resolveDataRoot(): string {
  const fromEnv = (process.env.PLUGIN_DATA || process.env.SAP_LENS_HOME || '').trim();
  if (fromEnv) return path.resolve(fromEnv);
  return path.join(os.homedir(), '.sap-lens');
}

function loadSettingsFast(dataRoot: string): Partial<AbapDiffSettings> | null {
  try {
    const p = resolveAntigravitySettingsPath(dataRoot);
    if (!existsSync(p)) return null;
    const raw = readFileSync(p, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Partial<AbapDiffSettings>) : null;
  } catch {
    return null;
  }
}

function appendSpoolRecord(dataRoot: string, record: AntigravityHookSpoolRecord): void {
  const spoolPath = resolveAntigravityHookSpoolPath(dataRoot);
  mkdirSync(path.dirname(spoolPath), { recursive: true });
  appendFileSync(spoolPath, `${JSON.stringify(record)}\n`, 'utf8');
}

function main(): void {
  const phaseArg = (process.argv[2] || '').trim().toLowerCase();
  const phase: 'pre' | 'post' = phaseArg === 'post' ? 'post' : 'pre';

  const rawInput = readStdinSync().trim();
  if (!rawInput) {
    process.stdout.write('{}\n');
    return;
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawInput);
  } catch {
    process.stdout.write('{}\n');
    return;
  }

  const extracted = extractAntigravityMcpCall(payload);
  if (!extracted) {
    process.stdout.write('{}\n');
    return;
  }

  const dataRoot = resolveDataRoot();
  const nowIso = new Date().toISOString();

  if (phase === 'pre') {
    const settings = loadSettingsFast(dataRoot);
    const blocked = evaluateWritePolicyFromSettings(settings, {
      serverName: extracted.serverName,
      rawToolName: extracted.rawToolName,
      toolArgs: extracted.toolArgs,
    });
    if (blocked) {
      try {
        appendSpoolRecord(dataRoot, {
          phase: 'blocked',
          callId: extracted.callId,
          conversationId: extracted.conversationId,
          stepIdx: extracted.stepIdx,
          lastUserInput: extracted.lastUserInput,
          serverName: extracted.serverName,
          rawToolName: extracted.rawToolName,
          publicName: extracted.publicName,
          toolArgs: extracted.toolArgs,
          blockReason: blocked.violation,
          at: nowIso,
        });
      } catch {
        // never fail deny decision due to spool write error
      }
      process.stdout.write(
        `${JSON.stringify({ decision: 'deny', reason: blocked.violation })}\n`,
      );
      return;
    }

    try {
      appendSpoolRecord(dataRoot, {
        phase: 'pre',
        callId: extracted.callId,
        conversationId: extracted.conversationId,
        stepIdx: extracted.stepIdx,
        lastUserInput: extracted.lastUserInput,
        serverName: extracted.serverName,
        rawToolName: extracted.rawToolName,
        publicName: extracted.publicName,
        toolArgs: extracted.toolArgs,
        at: nowIso,
      });
    } catch {
      // fail open
    }
    process.stdout.write('{}\n');
    return;
  }

  // PostToolUse
  try {
    appendSpoolRecord(dataRoot, {
      phase: 'post',
      callId: extracted.callId,
      conversationId: extracted.conversationId,
      stepIdx: extracted.stepIdx,
      lastUserInput: extracted.lastUserInput,
      serverName: extracted.serverName,
      rawToolName: extracted.rawToolName,
      publicName: extracted.publicName,
      toolArgs: extracted.toolArgs,
      ...(extracted.error ? { error: extracted.error } : {}),
      at: nowIso,
    });
  } catch {
    // fail open
  }
  process.stdout.write('{}\n');
}

try {
  main();
} catch {
  // Hooks must always fail open on unexpected errors so we never break user tool calls
  try {
    process.stdout.write('{}\n');
  } catch {
    // ignore
  }
}
