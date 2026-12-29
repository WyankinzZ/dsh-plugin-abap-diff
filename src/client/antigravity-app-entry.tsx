import {
  App,
  applyDocumentTheme,
  applyHostFonts,
  applyHostStyleVariables,
  type McpUiHostContext,
} from '@modelcontextprotocol/ext-apps/app-with-deps';
import React from 'react';
import { createRoot } from 'react-dom/client';
import type {
  AbapAiExplainRequest,
  AbapAiExplainResult,
  SapLensUiCommand,
} from '../shared/types.ts';
import { AbapDiffWorkbench } from './AbapDiffWorkbench.tsx';
import type { SapLensRpcRequest, SapLensRpcResponse } from './api.ts';

type SapLensNavPayload = Partial<Omit<SapLensUiCommand, 'seq' | 'issuedAt'>>;

const win = window as unknown as {
  __SAP_LENS_MODE__?: string;
  __SAP_LENS_RPC__?: (req: SapLensRpcRequest) => Promise<SapLensRpcResponse>;
  __SAP_LENS_INITIAL_NAV__?: SapLensNavPayload | null;
  __SAP_LENS_SEND_CHAT__?: (text: string) => Promise<boolean>;
  __SAP_LENS_UPDATE_CONTEXT__?: (markdown: string) => Promise<void>;
  __SAP_LENS_ANTIGRAVITY_HAS_MESSAGE__?: boolean;
  __SAP_LENS_ANTIGRAVITY_EXPLAIN__?: (req: AbapAiExplainRequest) => Promise<AbapAiExplainResult>;
};

win.__SAP_LENS_MODE__ = 'antigravity';
document.documentElement.dataset.sapLensHost = 'antigravity';

function applyHostContext(ctx?: McpUiHostContext | null): void {
  if (!ctx) return;
  if (ctx.theme === 'dark' || ctx.theme === 'light') {
    applyDocumentTheme(ctx.theme);
    document.documentElement.dataset.theme = ctx.theme;
  }
  if (ctx.styles?.variables) {
    applyHostStyleVariables(ctx.styles.variables);
  }
  if (ctx.styles?.css?.fonts) {
    applyHostFonts(ctx.styles.css.fonts);
  }
}

function dispatchNavigation(raw: unknown): void {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
  const rec = raw as Record<string, unknown>;
  const payload: SapLensNavPayload = {};
  if (typeof rec.tab === 'string' && rec.tab.trim()) {
    payload.tab = rec.tab.trim() as SapLensNavPayload['tab'];
  }
  if (typeof rec.bizSubView === 'string' && rec.bizSubView.trim()) {
    payload.bizSubView = rec.bizSubView.trim() as SapLensNavPayload['bizSubView'];
  }
  if (typeof rec.explorerSubView === 'string' && rec.explorerSubView.trim()) {
    payload.explorerSubView = rec.explorerSubView.trim() as SapLensNavPayload['explorerSubView'];
  }
  if (typeof rec.flowMode === 'string' && rec.flowMode.trim()) {
    payload.flowMode = rec.flowMode.trim() as SapLensNavPayload['flowMode'];
  }
  if (typeof rec.serverName === 'string' && rec.serverName.trim()) payload.serverName = rec.serverName.trim();
  if (typeof rec.targetServerName === 'string' && rec.targetServerName.trim()) {
    payload.targetServerName = rec.targetServerName.trim();
  }
  if (typeof rec.objectType === 'string' && rec.objectType.trim()) payload.objectType = rec.objectType.trim();
  if (typeof rec.objectName === 'string' && rec.objectName.trim()) payload.objectName = rec.objectName.trim();
  if (typeof rec.highlightLine === 'number' && Number.isFinite(rec.highlightLine) && rec.highlightLine > 0) {
    payload.highlightLine = Math.floor(rec.highlightLine);
  }
  if (typeof rec.tableName === 'string' && rec.tableName.trim()) payload.tableName = rec.tableName.trim();
  if (typeof rec.functionName === 'string' && rec.functionName.trim()) payload.functionName = rec.functionName.trim();
  if (typeof rec.trkorr === 'string' && rec.trkorr.trim()) payload.trkorr = rec.trkorr.trim();
  if (typeof rec.demoId === 'string' && rec.demoId.trim()) payload.demoId = rec.demoId.trim();

  if (Object.keys(payload).length === 0) return;

  win.__SAP_LENS_INITIAL_NAV__ = payload;
  window.dispatchEvent(new CustomEvent('sap-lens:navigate', { detail: payload }));
}

function installPersistentLocalStorageShim(
  initialEntries: Record<string, string>,
  onPersist: (snapshot: Record<string, string>) => void,
): void {
  const store = new Map<string, string>(Object.entries(initialEntries));
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let lastPersistedJson = JSON.stringify(initialEntries);

  const schedulePersist = () => {
    if (saveTimer !== null) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      const snapshot: Record<string, string> = {};
      for (const [k, v] of store.entries()) snapshot[k] = v;
      const nextJson = JSON.stringify(snapshot);
      if (nextJson === lastPersistedJson) return;
      lastPersistedJson = nextJson;
      onPersist(snapshot);
    }, 450);
  };

  const shim: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      if (store.size === 0) return;
      store.clear();
      schedulePersist();
    },
    getItem(key: string) {
      return store.has(String(key)) ? store.get(String(key))! : null;
    },
    key(index: number) {
      const keys = [...store.keys()];
      return index >= 0 && index < keys.length ? keys[index] : null;
    },
    removeItem(key: string) {
      if (store.delete(String(key))) {
        schedulePersist();
      }
    },
    setItem(key: string, value: string) {
      const k = String(key);
      const v = String(value);
      if (store.get(k) === v) return;
      store.set(k, v);
      schedulePersist();
    },
  };

  try {
    Object.defineProperty(window, 'localStorage', {
      value: shim,
      configurable: true,
      writable: true,
    });
  } catch {
    try {
      for (const [k, v] of store.entries()) {
        window.localStorage.setItem(k, v);
      }
    } catch {
      // ignore opaque-origin storage errors
    }
  }
}

function unpackRpcToolResult(
  res: {
    structuredContent?: Record<string, unknown>;
    content?: Array<{ type: string; text?: string }>;
    isError?: boolean;
  },
  onUiCommand?: (cmd: SapLensUiCommand) => void,
): SapLensRpcResponse {
  const sc = res.structuredContent;
  if (sc && sc._uiCommand && typeof sc._uiCommand === 'object' && onUiCommand) {
    onUiCommand(sc._uiCommand as SapLensUiCommand);
  }
  if (sc && typeof sc.status === 'number') {
    return { status: sc.status, data: sc.data };
  }
  const text = res.content?.find((c) => c.type === 'text')?.text || '';
  if (text) {
    try {
      const parsed = JSON.parse(text) as Partial<SapLensRpcResponse>;
      if (typeof parsed.status === 'number') {
        return { status: parsed.status, data: parsed.data };
      }
    } catch {
      // fall through
    }
  }
  return {
    status: res.isError ? 500 : 200,
    data: res.isError ? { error: text || 'MCP App RPC error' } : {},
  };
}

async function bootstrapAntigravityApp(): Promise<void> {
  const mountEl = document.getElementById('sap-lens-root') || document.body.firstElementChild;
  if (!mountEl) return;

  const app = new App(
    { name: 'SAP Lens', version: '0.4.8' },
    {},
    { autoResize: false },
  );

  let lastAppliedCmdSeq = 0;
  const consumeUiCommand = (cmd?: SapLensUiCommand | null) => {
    if (!cmd || typeof cmd.seq !== 'number' || cmd.seq <= lastAppliedCmdSeq) return;
    lastAppliedCmdSeq = cmd.seq;
    dispatchNavigation(cmd);
  };

  // Register ALL host handlers BEFORE app.connect()
  app.onhostcontextchanged = (ctx) => {
    applyHostContext(ctx);
  };
  app.ontoolinput = (params) => {
    dispatchNavigation(params.arguments);
  };
  app.ontoolresult = (result) => {
    const sc = result.structuredContent as Record<string, unknown> | undefined;
    if (sc && typeof sc.seq === 'number') {
      consumeUiCommand(sc as unknown as SapLensUiCommand);
    } else {
      dispatchNavigation(sc);
    }
  };

  let connected = false;
  let connectPromise: Promise<void> | null = null;

  win.__SAP_LENS_RPC__ = async (req: SapLensRpcRequest): Promise<SapLensRpcResponse> => {
    if (!connected && connectPromise) {
      await connectPromise;
    }
    const result = await app.callServerTool({
      name: 'sap_lens_rpc',
      arguments: {
        method: req.method,
        path: req.path,
        ...(req.body !== undefined ? { body: req.body } : {}),
        afterSeq: lastAppliedCmdSeq,
      },
    });
    return unpackRpcToolResult(
      result as {
        structuredContent?: Record<string, unknown>;
        content?: Array<{ type: string; text?: string }>;
        isError?: boolean;
      },
      consumeUiCommand,
    );
  };

  win.__SAP_LENS_SEND_CHAT__ = async (text: string): Promise<boolean> => {
    if (!connected && connectPromise) {
      await connectPromise;
    }
    const res = await app.sendMessage({
      role: 'user',
      content: [{ type: 'text', text }],
    });
    return !res?.isError;
  };

  win.__SAP_LENS_UPDATE_CONTEXT__ = async (markdown: string): Promise<void> => {
    if (!connected && connectPromise) {
      await connectPromise;
    }
    await app.updateModelContext({
      content: [{ type: 'text', text: markdown }],
    });
  };

  try {
    connectPromise = app.connect().then(() => {
      connected = true;
    });
    await connectPromise;
    applyHostContext(app.getHostContext());

    const hostCaps = app.getHostCapabilities() as Record<string, unknown> | undefined;
    const hasMessageCap = Boolean(hostCaps?.message);
    win.__SAP_LENS_ANTIGRAVITY_HAS_MESSAGE__ = hasMessageCap;

    // Native Antigravity AI Explain hook:
    // - Direct API providers (deepseek / openai / custom) route straight to server HTTP LLM bridge
    // - Antigravity provider in aux_pane uses official app.sendMessage (background target:"new" or current chat)
    //   and waits for the agent to call `sap_lens_submit_ai_explain`, writing directly back into the UI card & cache!
    // - Global full-page view routes to server (ConversationService or configured direct API)
    win.__SAP_LENS_ANTIGRAVITY_EXPLAIN__ = async (
      req: AbapAiExplainRequest,
    ): Promise<AbapAiExplainResult> => {
      const wantsDirectApi = Boolean(req.provider) && req.provider !== 'antigravity';
      if (wantsDirectApi || !hasMessageCap) {
        const rpc = win.__SAP_LENS_RPC__;
        if (!rpc) throw new Error('SAP Lens RPC 未就绪');
        const rpcRes = await rpc({
          method: 'POST',
          path: '/dsh-abap-diff/sap/biz/ai-explain',
          body: JSON.stringify(req),
        });
        if (rpcRes.status < 200 || rpcRes.status >= 300) {
          throw new Error((rpcRes.data as { error?: string })?.error || `HTTP ${rpcRes.status}`);
        }
        return rpcRes.data as AbapAiExplainResult;
      }

      const prepRes = await app.callServerTool({
        name: 'sap_lens_ai_explain_prepare',
        arguments: { request: req },
      });
      const prepSc = (prepRes as {
        structuredContent?: { requestId?: string; promptText?: string };
      }).structuredContent;
      if (!prepSc?.requestId || !prepSc?.promptText) {
        throw new Error('初始化 Antigravity 解读任务失败');
      }

      const useBackground = req.model !== 'current';
      let sendResult: Record<string, unknown> | undefined;
      if (useBackground) {
        sendResult = await app.sendMessage({
          role: 'user',
          content: [{ type: 'text', text: prepSc.promptText }],
          _meta: { 'com.google.antigravity/message': { target: 'new' } },
        } as Parameters<App['sendMessage']>[0]);
        // Fallback to current conversation if background target is rejected by host policy
        if (sendResult?.isError) {
          sendResult = await app.sendMessage({
            role: 'user',
            content: [{ type: 'text', text: prepSc.promptText }],
          });
        }
      } else {
        sendResult = await app.sendMessage({
          role: 'user',
          content: [{ type: 'text', text: prepSc.promptText }],
        });
      }

      if (sendResult?.isError) {
        throw new Error('Antigravity 未接受该解读消息，请在右侧分屏重试或配置直连模型 API');
      }

      const metaRec = sendResult?._meta as Record<string, unknown> | undefined;
      const agyMeta = metaRec?.['com.google.antigravity/message'] as { conversationId?: string } | undefined;
      const backgroundConvId = typeof agyMeta?.conversationId === 'string' ? agyMeta.conversationId : undefined;

      const deadline = Date.now() + 90_000;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 650));
        const pollRes = await app.callServerTool({
          name: 'sap_lens_ai_explain_poll',
          arguments: {
            requestId: prepSc.requestId,
            ...(backgroundConvId ? { backgroundConvId } : {}),
          },
        });
        const pollSc = (pollRes as {
          structuredContent?: { status?: string; result?: AbapAiExplainResult; error?: string };
        }).structuredContent;
        if (pollSc?.status === 'done' && pollSc.result) {
          return pollSc.result;
        }
        if (pollSc?.status === 'error') {
          throw new Error(pollSc.error || 'Antigravity AI 解读失败');
        }
      }
      throw new Error('等待 Antigravity 解读回写超时（90s），可查看后台对话或重试');
    };

    // Hydrate server-persisted UI preferences
    let initialKv: Record<string, string> = {};
    try {
      const kvRes = await app.callServerTool({
        name: 'sap_lens_kv_load',
        arguments: {},
      });
      const sc = (kvRes as { structuredContent?: { entries?: Record<string, string>; latestCmdSeq?: number } })
        .structuredContent;
      if (sc?.entries && typeof sc.entries === 'object') {
        initialKv = sc.entries;
      }
      if (typeof sc?.latestCmdSeq === 'number') {
        // Ignore stale commands issued before this pane opened unless open_sap_lens specifically delivered one
        lastAppliedCmdSeq = Math.max(lastAppliedCmdSeq, sc.latestCmdSeq - 1);
      }
    } catch {
      // Non-fatal: start with empty KV state
    }

    installPersistentLocalStorageShim(initialKv, (snapshot) => {
      void app
        .callServerTool({
          name: 'sap_lens_kv_save',
          arguments: { entries: snapshot },
        })
        .catch(() => {
          // ignore transient persistence error
        });
    });

    // Adaptive, non-overlapping reverse-control listener for `focus_sap_lens`:
    // fast (2s) while actively interacting or receiving commands, backs off to 5s when idle,
    // pauses completely when hidden, and wakes immediately on focus/visibility restore.
    let pollTimer: ReturnType<typeof setTimeout> | null = null;
    let pollInFlight = false;
    let lastActivityAt = Date.now();
    const markActivity = () => {
      lastActivityAt = Date.now();
    };
    window.addEventListener('pointerdown', markActivity, { passive: true });
    window.addEventListener('keydown', markActivity, { passive: true });

    const schedulePoll = (delayMs?: number) => {
      if (pollTimer !== null) clearTimeout(pollTimer);
      if (document.hidden) {
        pollTimer = null;
        return;
      }
      const nextDelay = delayMs ?? (Date.now() - lastActivityAt < 30_000 ? 2000 : 5000);
      pollTimer = setTimeout(() => {
        void pollCmd();
      }, nextDelay);
    };

    const pollCmd = async () => {
      if (document.hidden || pollInFlight) return;
      pollInFlight = true;
      try {
        const res = await app.callServerTool({
          name: 'sap_lens_poll_cmd',
          arguments: { afterSeq: lastAppliedCmdSeq },
        });
        const sc = (res as { structuredContent?: { cmd?: SapLensUiCommand | null } }).structuredContent;
        if (sc?.cmd) {
          lastActivityAt = Date.now();
          consumeUiCommand(sc.cmd);
        }
      } catch {
        // ignore transient poll error
      } finally {
        pollInFlight = false;
        schedulePoll();
      }
    };

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (pollTimer !== null) {
          clearTimeout(pollTimer);
          pollTimer = null;
        }
      } else {
        lastActivityAt = Date.now();
        void pollCmd();
      }
    });
    window.addEventListener('focus', () => {
      lastActivityAt = Date.now();
      if (!document.hidden) void pollCmd();
    });
    schedulePoll(2000);

    createRoot(mountEl).render(
      <div style={{ position: 'relative', width: '100%', height: '100%', display: 'flex', flexDirection: 'column' }}>
        <AbapDiffWorkbench />
      </div>,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    createRoot(mountEl).render(
      <div
        style={{
          padding: 20,
          fontFamily: 'var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif)',
          color: 'var(--color-text-primary, #111827)',
        }}
      >
        <h3 style={{ margin: '0 0 8px' }}>SAP Lens</h3>
        <p style={{ margin: 0, fontSize: 13, opacity: 0.8 }}>
          无法连接到 Antigravity MCP App 宿主：{message}
        </p>
      </div>,
    );
  }
}

void bootstrapAntigravityApp();
