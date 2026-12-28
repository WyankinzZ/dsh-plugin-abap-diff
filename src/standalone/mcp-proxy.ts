import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import type { ProxyToolCallResult, ProxyToolDefinition } from '../shared/types.ts';
import { JsonRpcFrameParser } from './mcp-stdio-pool.ts';
import {
  createStandaloneCore,
  SAP_LENS_VERSION,
  type DaemonStateFile,
  type StandaloneCoreInstance,
} from './server.ts';
import { resolveDaemonStatePath } from './universal-config.ts';

export interface McpProxyOptions {
  serverName?: string;
  allServers?: boolean;
  withLensTools?: boolean;
  clientName?: string;
  homeDir?: string;
  dataDir?: string;
  configPath?: string;
  disableDaemonDiscovery?: boolean;
}

interface IncomingRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

async function discoverLiveDaemon(homeDir?: string): Promise<DaemonStateFile | null> {
  const daemonFile = resolveDaemonStatePath(homeDir);
  if (!existsSync(daemonFile)) return null;
  try {
    const raw = await fs.readFile(daemonFile, 'utf8');
    const state = JSON.parse(raw) as DaemonStateFile;
    if (!state?.url || !state?.token) return null;
    const res = await fetch(`${state.url}/dsh-abap-diff/health`, {
      headers: { 'x-sap-lens-token': state.token },
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) return null;
    return state;
  } catch {
    return null;
  }
}

async function daemonListTools(
  daemon: DaemonStateFile,
  opts: { serverName?: string; includeLensTools?: boolean },
): Promise<ProxyToolDefinition[]> {
  const qs = new URLSearchParams();
  if (opts.serverName) qs.set('server', opts.serverName);
  if (opts.includeLensTools) qs.set('lens', '1');
  const res = await fetch(`${daemon.url}/dsh-abap-diff/proxy/tools?${qs.toString()}`, {
    headers: { 'x-sap-lens-token': daemon.token },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Daemon proxy/tools failed (${res.status}): ${txt}`);
  }
  const data = (await res.json()) as { tools?: ProxyToolDefinition[] };
  return Array.isArray(data.tools) ? data.tools : [];
}

async function daemonCallTool(
  daemon: DaemonStateFile,
  payload: {
    serverName?: string;
    toolName: string;
    args: Record<string, unknown>;
    sessionId: string;
    clientName: string;
  },
): Promise<ProxyToolCallResult> {
  const res = await fetch(`${daemon.url}/dsh-abap-diff/proxy/call`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-sap-lens-token': daemon.token,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(300_000),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    return {
      isError: true,
      content: [{ type: 'text', text: `SAP Lens Daemon call failed (${res.status}): ${txt}` }],
    };
  }
  return (await res.json()) as ProxyToolCallResult;
}

/**
 * Creates a universal stdio MCP Server/Proxy handler compatible with Qoder, Cursor,
 * Claude Code, Antigravity, Windsurf, and VS Code Copilot.
 *
 * Automatically bridges to a running SAP Lens UI daemon (live Diff + SSE + shared MCP pool),
 * or transparently falls back to an embedded in-process runtime sharing ~/.sap-lens/data.
 */
export function createStdioMcpProxyHandler(opts: McpProxyOptions = {}) {
  const clientName = (opts.clientName || 'agent').trim();
  const sessionId = `${clientName}-${process.pid}-${Date.now().toString(36)}`;
  const targetServer = opts.allServers ? undefined : opts.serverName?.trim() || undefined;
  const includeLensTools = Boolean(opts.withLensTools);

  let embeddedCore: StandaloneCoreInstance | null = null;
  let embeddedBootPromise: Promise<StandaloneCoreInstance> | null = null;

  const getEmbeddedCore = async (): Promise<StandaloneCoreInstance> => {
    if (embeddedCore) return embeddedCore;
    if (!embeddedBootPromise) {
      embeddedBootPromise = createStandaloneCore({
        homeDir: opts.homeDir,
        dataDir: opts.dataDir,
        configPath: opts.configPath,
        mode: 'standalone',
        warmUpMcp: false,
      }).then((core) => {
        embeddedCore = core;
        return core;
      });
    }
    return embeddedBootPromise;
  };

  const handleRequest = async (req: IncomingRpcRequest): Promise<Record<string, unknown> | null> => {
    const method = String(req.method ?? '');
    const id = req.id;

    // Notifications have no id and expect no reply
    if (id === undefined || id === null) {
      return null;
    }

    try {
      if (method === 'initialize') {
        const requestedProtocol =
          typeof req.params?.protocolVersion === 'string' && req.params.protocolVersion.trim()
            ? req.params.protocolVersion.trim()
            : '2024-11-05';
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: requestedProtocol,
            capabilities: {
              tools: { listChanged: false },
            },
            serverInfo: {
              name: targetServer ? `sap-lens-proxy-${targetServer}` : 'sap-lens-hub',
              version: SAP_LENS_VERSION,
            },
          },
        };
      }

      if (method === 'ping') {
        return { jsonrpc: '2.0', id, result: {} };
      }

      if (method === 'tools/list') {
        const daemon = opts.disableDaemonDiscovery ? null : await discoverLiveDaemon(opts.homeDir);
        const tools = daemon
          ? await daemonListTools(daemon, { serverName: targetServer, includeLensTools })
          : await (await getEmbeddedCore()).listProxyTools({ serverName: targetServer, includeLensTools });
        return {
          jsonrpc: '2.0',
          id,
          result: {
            tools: tools.map((t) => ({
              name: t.name,
              description: t.description || t.name,
              inputSchema: t.inputSchema ?? { type: 'object', additionalProperties: true },
            })),
          },
        };
      }

      if (method === 'tools/call') {
        const toolName = typeof req.params?.name === 'string' ? req.params.name.trim() : '';
        const args =
          req.params?.arguments && typeof req.params.arguments === 'object' && !Array.isArray(req.params.arguments)
            ? (req.params.arguments as Record<string, unknown>)
            : {};
        if (!toolName) {
          return {
            jsonrpc: '2.0',
            id,
            error: { code: -32602, message: 'Missing required params.name' },
          };
        }

        const daemon = opts.disableDaemonDiscovery ? null : await discoverLiveDaemon(opts.homeDir);
        const result = daemon
          ? await daemonCallTool(daemon, {
              serverName: targetServer,
              toolName,
              args,
              sessionId,
              clientName,
            })
          : await (await getEmbeddedCore()).callProxyTool({
              serverName: targetServer,
              toolName,
              args,
              sessionId,
              clientName,
            });

        return {
          jsonrpc: '2.0',
          id,
          result,
        };
      }

      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
      };
    } catch (err) {
      return {
        jsonrpc: '2.0',
        id,
        error: {
          code: -32603,
          message: err instanceof Error ? err.message : String(err),
        },
      };
    }
  };

  const dispose = async () => {
    if (embeddedCore) {
      await embeddedCore.dispose();
      embeddedCore = null;
    }
  };

  return { handleRequest, dispose };
}

/**
 * Starts the stdio MCP Proxy loop reading JSON-RPC from stdin and writing strictly JSON-RPC to stdout.
 */
export async function runStdioMcpProxy(opts: McpProxyOptions = {}): Promise<void> {
  const proxy = createStdioMcpProxyHandler(opts);
  const parser = new JsonRpcFrameParser();

  const writeResponse = (msg: Record<string, unknown>) => {
    try {
      process.stdout.write(`${JSON.stringify(msg)}\n`);
    } catch {
      // ignore closed pipe
    }
  };

  process.stdin.on('data', (chunk: Buffer) => {
    parser.feed(chunk, (rawMsg) => {
      void proxy.handleRequest(rawMsg as IncomingRpcRequest).then((resp) => {
        if (resp) writeResponse(resp);
      });
    });
  });

  await new Promise<void>((resolve) => {
    const shutdown = () => {
      void proxy.dispose().finally(() => resolve());
    };
    process.stdin.once('end', shutdown);
    process.stdin.once('close', shutdown);
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  });
}
