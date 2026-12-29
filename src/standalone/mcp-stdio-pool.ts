import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import type { McpServerConfigEntry, ProxyToolCallResult, ProxyToolDefinition } from '../shared/types.ts';

export interface VirtualToolDef {
  name: string;
  serverName: string;
  rawName: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
  execute: (
    args: Record<string, unknown>,
    meta?: {
      signal?: AbortSignal;
      callId?: string;
      name?: string;
      arguments?: Record<string, unknown>;
      deferContext?: () => void;
    },
  ) => Promise<unknown>;
}

interface PendingRpc {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface JsonRpcResponse {
  jsonrpc?: string;
  id?: number | string | null;
  result?: unknown;
  error?: { code?: number; message?: string; data?: unknown };
}

function logStderr(level: 'info' | 'warn' | 'error', msg: string): void {
  if (process.env.SAP_LENS_SILENT === '1') return;
  try {
    process.stderr.write(`[sap-lens:${level}] ${msg}\n`);
  } catch {
    // ignore closed stderr
  }
}

/**
 * Parses incoming MCP stdio frames supporting both:
 * 1. Standard newline-delimited JSON-RPC 2.0 (MCP spec 2024-11-05+)
 * 2. Content-Length framed JSON-RPC (LSP-style fallback)
 */
export class JsonRpcFrameParser {
  private buf: Uint8Array = Buffer.alloc(0);

  feed(chunk: Buffer, onMessage: (msg: JsonRpcResponse) => void): void {
    const merged = this.buf.length === 0 ? chunk : Buffer.concat([this.buf, chunk]);
    let buf = Buffer.from(merged.buffer, merged.byteOffset, merged.byteLength);

    while (buf.length > 0) {
      // Trim leading whitespace/newlines
      let offset = 0;
      while (offset < buf.length && (buf[offset] === 0x0a || buf[offset] === 0x0d || buf[offset] === 0x20 || buf[offset] === 0x09)) {
        offset++;
      }
      if (offset > 0) {
        buf = buf.subarray(offset);
      }
      if (buf.length === 0) break;

      // Case 1: Content-Length header framing
      const headPreview = buf.subarray(0, Math.min(buf.length, 32)).toString('ascii');
      if (/^Content-Length:/i.test(headPreview)) {
        const sepIdx = buf.indexOf('\r\n\r\n');
        const altSepIdx = sepIdx >= 0 ? -1 : buf.indexOf('\n\n');
        const headerEnd = sepIdx >= 0 ? sepIdx : altSepIdx;
        const sepLen = sepIdx >= 0 ? 4 : 2;
        if (headerEnd < 0) break;

        const headerText = buf.subarray(0, headerEnd).toString('ascii');
        const lenMatch = /Content-Length:\s*(\d+)/i.exec(headerText);
        if (!lenMatch) {
          buf = buf.subarray(headerEnd + sepLen);
          continue;
        }
        const bodyLen = Number.parseInt(lenMatch[1], 10);
        const totalNeeded = headerEnd + sepLen + bodyLen;
        if (buf.length < totalNeeded) break;

        const bodyText = buf.subarray(headerEnd + sepLen, totalNeeded).toString('utf8');
        buf = buf.subarray(totalNeeded);
        try {
          const parsed = JSON.parse(bodyText) as JsonRpcResponse;
          if (parsed && typeof parsed === 'object') onMessage(parsed);
        } catch {
          // ignore non-JSON frame
        }
        continue;
      }

      // Case 2: Newline-delimited JSON
      const nlIdx = buf.indexOf(0x0a);
      if (nlIdx < 0) break;
      const line = buf.subarray(0, nlIdx).toString('utf8').trim();
      buf = buf.subarray(nlIdx + 1);
      if (!line) continue;
      if (!line.startsWith('{')) continue;
      try {
        const parsed = JSON.parse(line) as JsonRpcResponse;
        if (parsed && typeof parsed === 'object') onMessage(parsed);
      } catch {
        // ignore stray non-JSON stdout line
      }
    }

    this.buf = buf;
  }
}

class StdioMcpConnection {
  readonly entry: McpServerConfigEntry;
  private proc: ChildProcess | null = null;
  private nextId = 1;
  private pending = new Map<number, PendingRpc>();
  private parser = new JsonRpcFrameParser();
  private connectPromise: Promise<ProxyToolDefinition[]> | null = null;
  private cachedTools: ProxyToolDefinition[] = [];
  private disposed = false;
  private lastError: string | null = null;
  private readonly onToolsUpdated: (serverName: string, tools: ProxyToolDefinition[]) => void;

  constructor(
    entry: McpServerConfigEntry,
    onToolsUpdated: (serverName: string, tools: ProxyToolDefinition[]) => void,
  ) {
    this.entry = entry;
    this.onToolsUpdated = onToolsUpdated;
  }

  get serverName(): string {
    return this.entry.serverName;
  }

  get isConnected(): boolean {
    return this.proc !== null && this.proc.exitCode === null && !this.proc.killed;
  }

  get tools(): ProxyToolDefinition[] {
    return this.cachedTools;
  }

  get error(): string | null {
    return this.lastError;
  }

  async ensureConnected(): Promise<ProxyToolDefinition[]> {
    if (this.disposed) {
      throw new Error(`MCP server ${this.serverName} has been closed`);
    }
    if (this.isConnected && this.cachedTools.length > 0) {
      return this.cachedTools;
    }
    if (this.connectPromise) {
      return this.connectPromise;
    }
    this.connectPromise = this.startAndHandshake().finally(() => {
      this.connectPromise = null;
    });
    return this.connectPromise;
  }

  private async startAndHandshake(): Promise<ProxyToolDefinition[]> {
    this.killProcessOnly();
    this.parser = new JsonRpcFrameParser();
    this.lastError = null;

    if (!this.entry.command) {
      throw new Error(`SAP MCP 连接 ${this.serverName} 未配置启动命令 (command)`);
    }

    const mergedEnv: NodeJS.ProcessEnv = {
      ...process.env,
      ...this.entry.env,
    };

    const proc = spawn(this.entry.command, this.entry.args ?? [], {
      cwd: this.entry.cwd || undefined,
      env: mergedEnv,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    this.proc = proc;

    let stderrTail = '';
    proc.stderr?.on('data', (chunk: Buffer) => {
      const txt = chunk.toString('utf8');
      stderrTail = (stderrTail + txt).slice(-1200);
    });

    proc.stdout?.on('data', (chunk: Buffer) => {
      this.parser.feed(chunk, (msg) => {
        if (msg.id !== undefined && msg.id !== null) {
          const numId = typeof msg.id === 'number' ? msg.id : Number(msg.id);
          const pending = this.pending.get(numId);
          if (pending) {
            this.pending.delete(numId);
            clearTimeout(pending.timer);
            if (msg.error) {
              pending.reject(new Error(msg.error.message || `MCP JSON-RPC error ${msg.error.code ?? ''}`));
            } else {
              pending.resolve(msg.result);
            }
          }
        }
      });
    });

    const handleExit = (reason: string) => {
      if (this.proc === proc) {
        this.proc = null;
      }
      const detail = stderrTail.trim() ? `${reason}: ${stderrTail.trim().slice(-300)}` : reason;
      this.lastError = detail;
      for (const [id, p] of this.pending.entries()) {
        clearTimeout(p.timer);
        p.reject(new Error(`MCP server ${this.serverName} exited (${detail})`));
        this.pending.delete(id);
      }
    };

    proc.on('error', (err) => {
      handleExit(`spawn error: ${err.message}`);
    });
    proc.on('exit', (code, signal) => {
      handleExit(`code=${code ?? 'null'} signal=${signal ?? 'null'}`);
    });

    try {
      const initTimeout = Math.min(this.entry.toolCallTimeoutMs ?? 30_000, 30_000);
      await this.sendRequest(
        'initialize',
        {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'sap-lens', version: '0.4.7' },
        },
        initTimeout,
      );
      this.sendNotification('notifications/initialized', {});

      const listRes = (await this.sendRequest('tools/list', {}, initTimeout)) as {
        tools?: Array<{
          name?: string;
          description?: string;
          inputSchema?: Record<string, unknown>;
        }>;
      };
      const discovered: ProxyToolDefinition[] = Array.isArray(listRes?.tools)
        ? listRes.tools
            .filter((t) => typeof t?.name === 'string' && t.name.trim().length > 0)
            .map((t) => ({
              name: String(t.name).trim(),
              ...(typeof t.description === 'string' ? { description: t.description } : {}),
              ...(t.inputSchema && typeof t.inputSchema === 'object' ? { inputSchema: t.inputSchema } : {}),
            }))
        : [];

      this.cachedTools = discovered;
      this.lastError = null;
      this.onToolsUpdated(this.serverName, discovered);
      return discovered;
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      this.killProcessOnly();
      throw err;
    }
  }

  private sendNotification(method: string, params?: Record<string, unknown>): void {
    if (!this.proc?.stdin || this.proc.stdin.destroyed) return;
    const payload = JSON.stringify({ jsonrpc: '2.0', method, ...(params ? { params } : {}) });
    this.proc.stdin.write(`${payload}\n`);
  }

  private sendRequest(
    method: string,
    params: Record<string, unknown>,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<unknown> {
    if (!this.proc?.stdin || this.proc.stdin.destroyed) {
      return Promise.reject(new Error(`MCP server ${this.serverName} stdin is not writable`));
    }
    const id = this.nextId++;
    const payload = JSON.stringify({ jsonrpc: '2.0', id, method, params });

    return new Promise((resolve, reject) => {
      const cleanupAbort = () => {
        if (signal) signal.removeEventListener('abort', onAbort);
      };
      const onAbort = () => {
        const p = this.pending.get(id);
        if (p) {
          clearTimeout(p.timer);
          this.pending.delete(id);
        }
        cleanupAbort();
        reject(new Error(`MCP tool call aborted (${this.serverName})`));
      };
      if (signal?.aborted) {
        onAbort();
        return;
      }
      signal?.addEventListener('abort', onAbort, { once: true });

      const timer = setTimeout(() => {
        this.pending.delete(id);
        cleanupAbort();
        reject(new Error(`MCP request ${method} timed out after ${timeoutMs}ms (${this.serverName})`));
      }, timeoutMs);
      timer.unref?.();

      this.pending.set(id, {
        resolve: (val) => {
          cleanupAbort();
          resolve(val);
        },
        reject: (err) => {
          cleanupAbort();
          reject(err);
        },
        timer,
      });

      this.proc!.stdin!.write(`${payload}\n`, (err) => {
        if (err) {
          const p = this.pending.get(id);
          if (p) {
            clearTimeout(p.timer);
            this.pending.delete(id);
          }
          cleanupAbort();
          reject(err);
        }
      });
    });
  }

  async callTool(
    rawToolName: string,
    args: Record<string, unknown>,
    timeoutMs?: number,
    signal?: AbortSignal,
  ): Promise<unknown> {
    await this.ensureConnected();
    const effectiveTimeout = timeoutMs ?? this.entry.toolCallTimeoutMs ?? 120_000;
    return this.sendRequest(
      'tools/call',
      { name: rawToolName, arguments: args ?? {} },
      effectiveTimeout,
      signal,
    );
  }

  private killProcessOnly(): void {
    const proc = this.proc;
    this.proc = null;
    for (const [id, p] of this.pending.entries()) {
      clearTimeout(p.timer);
      p.reject(new Error(`MCP server ${this.serverName} closed`));
      this.pending.delete(id);
    }
    if (proc && !proc.killed) {
      try {
        proc.stdin?.end();
      } catch {
        // ignore
      }
      try {
        proc.kill();
      } catch {
        // ignore
      }
    }
  }

  dispose(): void {
    this.disposed = true;
    this.killProcessOnly();
  }
}

type EventListener = (...args: any[]) => unknown;

/**
 * Platform-agnostic MCP Stdio Pool + DSH-compatible virtual `ctx` runtime.
 * Allows every SAP Lens host module (`sap-business`, `sap-explorer`, `interceptor`,
 * `sap-reconcile`, `sap-quality-runner`, `sap-system-info`) to run identically
 * outside DSH NEXT with zero duplicated business logic.
 */
export class StandaloneMcpRuntime {
  private connections = new Map<string, StdioMcpConnection>();
  private toolRegistry = new Map<string, VirtualToolDef>();
  private listeners = new Map<string, Set<EventListener>>();

  readonly logger = {
    info: (msg: string) => logStderr('info', msg),
    warn: (msg: string) => logStderr('warn', msg),
    error: (msg: string) => logStderr('error', msg),
  };

  readonly tools = {
    get: (publicName: string): VirtualToolDef | undefined => this.toolRegistry.get(publicName),
    getAll: (): VirtualToolDef[] => [...this.toolRegistry.values()],
    view: () => ({
      knownNames: new Set(this.toolRegistry.keys()),
    }),
  };

  /**
   * DSH-compatible virtual `ctx` passed directly into `attachAbapInterceptor`,
   * `sap-business`, `sap-explorer`, `sap-reconcile`, `sap-quality-runner`, etc.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  get ctx(): any {
    return {
      tools: this.tools,
      logger: this.logger,
      on: (event: string, listener: EventListener) => this.on(event, listener),
      get: () => undefined,
    };
  }

  on(event: string, listener: EventListener): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
    };
  }

  emit(event: string, ...args: unknown[]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of [...set]) {
      try {
        fn(...args);
      } catch (err) {
        logStderr('warn', `event listener error (${event}): ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  /**
   * Hot-reloads configured MCP server definitions: disposes removed/changed servers,
   * pre-registers lazy tool shims for enabled servers, and warms connections in background.
   */
  reloadServers(entries: McpServerConfigEntry[], opts: { warmUp?: boolean } = {}): void {
    const enabledMap = new Map<string, McpServerConfigEntry>();
    for (const e of entries) {
      if (!e.disabled && e.serverName) {
        enabledMap.set(e.serverName, e);
      }
    }

    // Dispose removed or changed servers
    for (const [name, conn] of [...this.connections.entries()]) {
      const next = enabledMap.get(name);
      if (!next || !isSameServerConfig(conn.entry, next)) {
        conn.dispose();
        this.connections.delete(name);
        this.removeToolsForServer(name);
      }
    }

    // Add newly enabled or updated servers
    for (const [name, entry] of enabledMap.entries()) {
      if (this.connections.has(name)) continue;
      const conn = new StdioMcpConnection(entry, (srv, discovered) => {
        this.registerDiscoveredTools(srv, conn, discovered);
      });
      this.connections.set(name, conn);
      this.registerLazyPlaceholderTools(name, conn, entry);

      if (opts.warmUp !== false) {
        void conn.ensureConnected().catch((err) => {
          logStderr('warn', `MCP warm-up skipped for ${name}: ${err instanceof Error ? err.message : String(err)}`);
        });
      }
    }

    this.emit('tools/change');
  }

  private removeToolsForServer(serverName: string): void {
    const prefix = `mcp__${serverName}__`;
    for (const key of [...this.toolRegistry.keys()]) {
      if (key.startsWith(prefix)) {
        this.toolRegistry.delete(key);
      }
    }
  }

  private registerLazyPlaceholderTools(
    serverName: string,
    conn: StdioMcpConnection,
    entry: McpServerConfigEntry,
  ): void {
    // Register lazy placeholder for hyperfocused SAP tool so callers immediately see the server
    // even before the background stdio handshake completes.
    const rawNames =
      entry.sapMode === 'expert'
        ? ['SAP', 'GetSource', 'EditSource', 'SearchObject', 'GetSystemInfo']
        : ['SAP'];
    for (const rawName of rawNames) {
      const publicName = `mcp__${serverName}__${rawName}`;
      this.toolRegistry.set(publicName, {
        name: publicName,
        serverName,
        rawName,
        description: `SAP ADT MCP tool (${serverName}/${rawName})`,
        inputSchema: { type: 'object', additionalProperties: true },
        execute: async (args, meta) => conn.callTool(rawName, args, undefined, meta?.signal),
      });
    }
  }

  private registerDiscoveredTools(
    serverName: string,
    conn: StdioMcpConnection,
    discovered: ProxyToolDefinition[],
  ): void {
    if (this.connections.get(serverName) !== conn) return;
    this.removeToolsForServer(serverName);
    for (const t of discovered) {
      const publicName = `mcp__${serverName}__${t.name}`;
      this.toolRegistry.set(publicName, {
        name: publicName,
        serverName,
        rawName: t.name,
        description: t.description,
        inputSchema: t.inputSchema,
        execute: async (args, meta) => conn.callTool(t.name, args, undefined, meta?.signal),
      });
    }
    this.emit('tools/change');
  }

  async ensureServerConnected(serverName: string): Promise<ProxyToolDefinition[]> {
    const conn = this.connections.get(serverName);
    if (!conn) {
      throw new Error(`SAP MCP 连接未启用或不存在：${serverName}`);
    }
    return conn.ensureConnected();
  }

  async ensureAllConnected(): Promise<void> {
    await Promise.allSettled([...this.connections.values()].map((c) => c.ensureConnected()));
  }

  getConnectedServerNames(): string[] {
    return [...this.connections.entries()]
      .filter(([, conn]) => conn.isConnected)
      .map(([name]) => name);
  }

  getConfiguredServerNames(): string[] {
    return [...this.connections.keys()];
  }

  /**
   * Executes a tool call through the full DSH-compatible pre/post interceptor chain
   * (Write Policy / Read-Only Lock / Lazy Baseline / Shadow Git Diff / MCP Audit).
   */
  async executeInterceptedTool(
    serverName: string,
    rawToolName: string,
    args: Record<string, unknown>,
    opts: { sessionId?: string; clientName?: string } = {},
  ): Promise<ProxyToolCallResult> {
    const conn = this.connections.get(serverName);
    if (!conn) {
      return {
        isError: true,
        content: [{ type: 'text', text: `SAP MCP 连接未启用或不存在：${serverName}` }],
      };
    }

    // Ensure real tools are discovered before pre-execute checks `hasRegisteredTool`
    try {
      await conn.ensureConnected();
    } catch (err) {
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text: `无法连接到 SAP MCP (${serverName})：${err instanceof Error ? err.message : String(err)}`,
          },
        ],
      };
    }

    const publicName = `mcp__${serverName}__${rawToolName}`;
    const callId = `proxy-${Date.now()}-${randomUUID().slice(0, 8)}`;
    const sessionId = opts.sessionId || `${opts.clientName || 'agent'}-session`;
    const exec = {
      callId,
      name: publicName,
      arguments: args,
      sessionId,
    };

    const preListeners = [...(this.listeners.get('tools/pre-execute') ?? [])];
    const postListeners = [...(this.listeners.get('tools/post-execute') ?? [])];

    const runCore = async (): Promise<unknown> => {
      try {
        return await conn.callTool(rawToolName, args);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return {
          isError: true,
          error: { message: msg },
          content: [{ type: 'text', text: msg }],
        };
      }
    };

    // Compose pre-execute middleware chain
    let preIndex = 0;
    const invokePre = async (): Promise<unknown> => {
      if (preIndex < preListeners.length) {
        const fn = preListeners[preIndex++];
        return fn(exec, invokePre);
      }
      return runCore();
    };

    const rawResult = await invokePre();

    // Compose post-execute middleware chain
    let postIndex = 0;
    const invokePost = async (): Promise<unknown> => {
      if (postIndex < postListeners.length) {
        const fn = postListeners[postIndex++];
        return fn(exec, rawResult, invokePost);
      }
      return rawResult;
    };

    const finalResult = await invokePost();
    return normalizeToProxyCallResult(finalResult);
  }

  dispose(): void {
    for (const conn of this.connections.values()) {
      conn.dispose();
    }
    this.connections.clear();
    this.toolRegistry.clear();
    this.listeners.clear();
  }
}

function isSameServerConfig(a: McpServerConfigEntry, b: McpServerConfigEntry): boolean {
  if (a.command !== b.command) return false;
  if ((a.cwd ?? '') !== (b.cwd ?? '')) return false;
  if (JSON.stringify(a.args ?? []) !== JSON.stringify(b.args ?? [])) return false;
  if (JSON.stringify(a.env ?? {}) !== JSON.stringify(b.env ?? {})) return false;
  return true;
}

export function normalizeToProxyCallResult(result: unknown): ProxyToolCallResult {
  if (result && typeof result === 'object') {
    const rec = result as {
      content?: Array<{ type?: string; text?: string }>;
      isError?: boolean;
      error?: { message?: string };
    };
    if (Array.isArray(rec.content) && rec.content.length > 0) {
      return {
        content: rec.content.map((item) => ({
          type: item.type || 'text',
          text: typeof item.text === 'string' ? item.text : JSON.stringify(item),
        })),
        ...(rec.isError ? { isError: true } : {}),
      };
    }
    if (rec.isError || rec.error?.message) {
      return {
        isError: true,
        content: [{ type: 'text', text: rec.error?.message || JSON.stringify(result) }],
      };
    }
  }
  return {
    content: [
      {
        type: 'text',
        text: typeof result === 'string' ? result : JSON.stringify(result ?? ''),
      },
    ],
  };
}
