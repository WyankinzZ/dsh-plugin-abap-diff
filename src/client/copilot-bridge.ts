import type { SapLensCopilotContext } from '../shared/types.ts';

interface CopilotHostWindow {
  __SAP_LENS_MODE__?: string;
  __SAP_LENS_SEND_CHAT__?: (text: string) => Promise<boolean>;
  __SAP_LENS_UPDATE_CONTEXT__?: (markdown: string) => Promise<void>;
}

let lastContextSignature = '';
let contextDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let latestContextSnapshot: SapLensCopilotContext | null = null;

function getHostWin(): CopilotHostWindow | null {
  if (typeof window === 'undefined') return null;
  return window as unknown as CopilotHostWindow;
}

export function isAntigravityCopilotAvailable(): boolean {
  const win = getHostWin();
  return Boolean(win && win.__SAP_LENS_MODE__ === 'antigravity' && typeof win.__SAP_LENS_SEND_CHAT__ === 'function');
}

export function getCopilotSendButtonLabel(short = false): string {
  if (isAntigravityCopilotAvailable()) {
    return short ? '发给对话' : '发送到对话';
  }
  return short ? '复制给 AI' : '复制诊断给 AI';
}

/**
 * Formats an ultra-compact (<150 tokens) context block for Antigravity's `updateModelContext`.
 */
export function formatCompactCopilotContext(ctx: SapLensCopilotContext): string {
  const headerParts = [
    `view: ${ctx.view}`,
    ctx.serverName ? `server: ${ctx.serverName}` : null,
    ctx.objectName ? `object: ${ctx.objectType ? `${ctx.objectType} ` : ''}${ctx.objectName}` : null,
    ctx.line ? `line: L${ctx.line}` : null,
  ].filter(Boolean);

  const lines = ['[SAP Lens Active Focus]', headerParts.join(' | ')];
  if (ctx.headline) {
    lines.push(`headline: ${ctx.headline.slice(0, 200)}`);
  }
  if (ctx.facts && ctx.facts.length > 0) {
    for (const fact of ctx.facts.slice(0, 4)) {
      const trimmed = fact.trim();
      if (trimmed) lines.push(`- ${trimmed.slice(0, 180)}`);
    }
  }
  return lines.join('\n');
}

/**
 * Silently updates the active Antigravity model context (debounced & deduplicated)
 * so the left chat pane always knows what the user is inspecting on the right canvas
 * without wasting tokens or triggering unsolicited replies.
 */
export function syncCopilotModelContext(ctx: SapLensCopilotContext): void {
  latestContextSnapshot = ctx;
  const win = getHostWin();
  const updater = win?.__SAP_LENS_UPDATE_CONTEXT__;
  if (typeof updater !== 'function') return;

  const formatted = formatCompactCopilotContext(ctx);
  if (formatted === lastContextSignature) return;

  if (contextDebounceTimer !== null) clearTimeout(contextDebounceTimer);
  contextDebounceTimer = setTimeout(() => {
    contextDebounceTimer = null;
    if (formatted === lastContextSignature) return;
    lastContextSignature = formatted;
    void updater(formatted).catch(() => {
      // ignore transient host context errors
    });
  }, 550);
}

export function getLatestCopilotContext(): SapLensCopilotContext | null {
  return latestContextSnapshot;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fallback below
    }
  }
  if (typeof document !== 'undefined') {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Pushes a structured diagnostic message directly into Antigravity's left chat pane
 * via `app.sendMessage(...)`, falling back cleanly to clipboard copy in DSH / browser mode.
 */
export async function sendToCopilotChat(promptText: string): Promise<'sent' | 'copied' | 'failed'> {
  const cleaned = promptText.trim();
  if (!cleaned) return 'failed';

  const win = getHostWin();
  if (win && typeof win.__SAP_LENS_SEND_CHAT__ === 'function') {
    try {
      const ok = await win.__SAP_LENS_SEND_CHAT__(cleaned);
      if (ok) {
        void copyTextToClipboard(cleaned);
        return 'sent';
      }
    } catch {
      // fall back to clipboard copy if host declined sendMessage
    }
  }

  const copied = await copyTextToClipboard(cleaned);
  return copied ? 'copied' : 'failed';
}
