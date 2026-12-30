import { randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  listStandaloneLlmModels,
  resolveEffectiveDirectLlmConfig,
  runDirectOpenAiAbapExplain,
} from '../host/standalone-llm-bridge.ts';
import { analyzeMcpBehavior, summarizeToolResult } from '../host/mcp-monitor.ts';
import { buildCompactAiExplainPrompts } from '../shared/abap-flow-ai-prompt.ts';
import type {
  AbapAiExplainRequest,
  AbapAiExplainResult,
  SapLensUiCommand,
} from '../shared/types.ts';
import {
  executeSapLensSuperTool,
  SAP_LENS_SUPER_TOOLS,
} from '../standalone/lens-mcp-tools.ts';
import { JsonRpcFrameParser } from '../standalone/mcp-stdio-pool.ts';
import {
  createStandaloneApiHandler,
  createStandaloneCore,
  SAP_LENS_VERSION,
  type StandaloneCoreInstance,
} from '../standalone/server.ts';
import { AntigravityHookIngestor } from './hook-bridge.ts';

export const SAP_LENS_UI_RESOURCE_URI = 'ui://sap-lens/app.html';
export const SAP_LENS_UI_MIME_TYPE = 'text/html;profile=mcp-app';

const MAX_KV_BYTES = 512 * 1024;
const ALLOWED_NAV_TABS = new Set(['diff', 'explorer', 'flow', 'business', 'mcp', 'connections']);
const ALLOWED_BIZ_VIEWS = new Set(['data', 'payload', 'bapi', 'panorama', 'detective', 'compare', 'logs', 'sandbox']);
const ALLOWED_EXPLORER_VIEWS = new Set(['objects', 'transports', 'tr_radar', 'dumps', 'inactive']);
const ALLOWED_FLOW_MODES = new Set(['macro', 'micro', 'missing', 'field_trace', 'upgrade']);

export interface AntigravityMcpAppOptions {
  dataDir?: string;
  htmlPath?: string;
  configPath?: string;
}

interface IncomingRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

interface InMemoryHttpResponse {
  status: number;
  data: unknown;
}

const ANTIGRAVITY_MODEL_TOOLS = SAP_LENS_SUPER_TOOLS.filter(
  (tool) => tool.name !== 'sap_lens_open_workbench',
);

const ANTIGRAVITY_MODEL_TOOL_NAMES = new Set(ANTIGRAVITY_MODEL_TOOLS.map((t) => t.name));

function logStderr(level: 'info' | 'warn' | 'error', msg: string): void {
  try {
    process.stderr.write(`[sap-lens-mcp-app] [${level}] ${msg}\n`);
  } catch {
    // ignore broken stderr
  }
}

function defaultHtmlPath(): string {
  if (process.env.SAP_LENS_APP_HTML && process.env.SAP_LENS_APP_HTML.trim()) {
    return path.resolve(process.env.SAP_LENS_APP_HTML.trim());
  }
  try {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const candidatePlugin = path.resolve(here, '..', 'ui', 'sap-lens-app.html');
    if (existsSync(candidatePlugin)) return candidatePlugin;
    const candidateDist = path.resolve(here, '..', '..', 'dist-antigravity', 'ui', 'sap-lens-app.html');
    if (existsSync(candidateDist)) return candidateDist;
  } catch {
    // ignore
  }
  return path.resolve(process.cwd(), 'ui', 'sap-lens-app.html');
}

/**
 * Dispatches a virtual HTTP request directly into `createAbapDiffHttpHandler` strictly in-memory
 * without opening any TCP socket or local port.
 */
export async function invokeApiHandlerInMemory(
  handler: (req: IncomingMessage, res: ServerResponse) => Promise<void>,
  input: { method: string; path: string; body?: string },
): Promise<InMemoryHttpResponse> {
  const method = (input.method || 'GET').toUpperCase();
  const normalizedPath = input.path.startsWith('/') ? input.path : `/${input.path}`;

  const reqStream = new PassThrough();
  if (typeof input.body === 'string' && input.body.length > 0) {
    reqStream.end(Buffer.from(input.body, 'utf8'));
  } else {
    reqStream.end();
  }

  const fakeReq = Object.assign(reqStream, {
    method,
    url: normalizedPath,
    headers: {
      host: 'localhost',
      ...(input.body ? { 'content-type': 'application/json' } : {}),
    } as Record<string, string>,
    socket: { encrypted: false },
  }) as unknown as IncomingMessage;

  let statusCode = 200;
  const responseHeaders = new Map<string, string | number | readonly string[]>();
  const chunks: Buffer[] = [];
  let ended = false;
  let resolveEnd: (() => void) | null = null;
  const endPromise = new Promise<void>((resolve) => {
    resolveEnd = resolve;
  });

  const resEmitter = new EventEmitter();
  const fakeRes = Object.assign(resEmitter, {
    get statusCode() {
      return statusCode;
    },
    set statusCode(code: number) {
      statusCode = code;
    },
    destroyed: false,
    get writableEnded() {
      return ended;
    },
    setHeader(name: string, value: string | number | readonly string[]) {
      responseHeaders.set(name.toLowerCase(), value);
      return fakeRes;
    },
    getHeader(name: string) {
      return responseHeaders.get(name.toLowerCase());
    },
    removeHeader(name: string) {
      responseHeaders.delete(name.toLowerCase());
    },
    writeHead(code: number, headers?: Record<string, string | number | readonly string[]>) {
      statusCode = code;
      if (headers && typeof headers === 'object') {
        for (const [k, v] of Object.entries(headers)) {
          responseHeaders.set(k.toLowerCase(), v);
        }
      }
      return fakeRes;
    },
    write(chunk: string | Buffer | Uint8Array) {
      if (chunk !== undefined && chunk !== null) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      return true;
    },
    end(chunk?: string | Buffer | Uint8Array) {
      if (chunk !== undefined && chunk !== null) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      if (!ended) {
        ended = true;
        resEmitter.emit('finish');
        resolveEnd?.();
      }
      return fakeRes;
    },
  }) as unknown as ServerResponse;

  await handler(fakeReq, fakeRes);
  if (!ended) {
    await Promise.race([
      endPromise,
      new Promise<void>((resolve) => setTimeout(resolve, 100)),
    ]);
  }

  const rawText = Buffer.concat(chunks).toString('utf8');
  if (!rawText) {
    return { status: statusCode, data: {} };
  }
  try {
    return { status: statusCode, data: JSON.parse(rawText) };
  } catch {
    return { status: statusCode, data: { text: rawText } };
  }
}

async function readKvStore(kvFilePath: string): Promise<Record<string, string>> {
  if (!existsSync(kvFilePath)) return {};
  try {
    const raw = await fs.readFile(kvFilePath, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string') out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

async function writeKvStore(
  kvFilePath: string,
  entries: Record<string, string>,
  lastSerialized?: { value: string | null },
): Promise<void> {
  const sanitized: Record<string, string> = {};
  for (const [k, v] of Object.entries(entries)) {
    if (typeof k === 'string' && typeof v === 'string') {
      sanitized[k] = v;
    }
  }
  const serialized = `${JSON.stringify(sanitized, null, 2)}\n`;
  if (lastSerialized && lastSerialized.value === serialized) {
    return;
  }
  if (Buffer.byteLength(serialized, 'utf8') > MAX_KV_BYTES) {
    throw new Error('UI state payload exceeds 512 KB limit');
  }
  await fs.mkdir(path.dirname(kvFilePath), { recursive: true });
  const tmpPath = `${kvFilePath}.tmp-${process.pid}-${Date.now()}`;
  await fs.writeFile(tmpPath, serialized, 'utf8');
  await fs.rename(tmpPath, kvFilePath);
  if (lastSerialized) {
    lastSerialized.value = serialized;
  }
}

/**
 * Creates the Antigravity MCP App JSON-RPC handler implementing SEP-1865 + `com.google.antigravity/ui`
 * (`aux_pane` + `global` entrypoints, zero-port in-memory RPC bridge, persistent UI KV store,
 * and read-only SAP Lens tools).
 */
export function createAntigravityMcpAppHandler(opts: AntigravityMcpAppOptions = {}) {
  const htmlPath = opts.htmlPath ? path.resolve(opts.htmlPath) : defaultHtmlPath();
  const dataRoot = opts.dataDir ? path.resolve(opts.dataDir) : undefined;
  const kvFilePath = path.join(dataRoot || path.resolve(process.cwd(), '.sap-lens-data'), 'ui-state.json');

  let core: StandaloneCoreInstance | null = null;
  let coreBootPromise: Promise<StandaloneCoreInstance> | null = null;
  let apiHandler: ((req: IncomingMessage, res: ServerResponse) => Promise<void>) | null = null;
  let hookIngestor: AntigravityHookIngestor | null = null;
  let cachedHtml: { path: string; mtimeMs: number; size: number; text: string } | null = null;
  const lastKvSerialized: { value: string | null } = { value: null };

  let uiCmdSeq = 0;
  let latestUiCommand: SapLensUiCommand | null = null;

  interface PendingAiExplainJob {
    requestId: string;
    req: AbapAiExplainRequest;
    estimatedPromptTokens: number;
    startedAt: number;
    provider: string;
    model: string;
    result?: AbapAiExplainResult;
    error?: string;
    backgroundConvId?: string;
  }

  const aiExplainJobs = new Map<string, PendingAiExplainJob>();

  const pruneOldAiJobs = () => {
    const cutoff = Date.now() - 10 * 60_000;
    for (const [k, job] of aiExplainJobs.entries()) {
      if (job.startedAt < cutoff) aiExplainJobs.delete(k);
    }
  };

  const prepareAntigravityAiExplainJob = (req: AbapAiExplainRequest) => {
    pruneOldAiJobs();
    const requestId = `ai_${randomBytes(6).toString('hex')}`;
    const { user, estimatedPromptTokens } = buildCompactAiExplainPrompts(req);
    const provider = req.provider?.trim() || 'antigravity';
    const model = req.model?.trim() || 'background';

    const promptText = [
      `请直接基于下方压缩后的 ABAP 代码片段与 SAP 字典，立即调用工具 \`sap_lens_submit_ai_explain\` 回填中文业务解读（无需读取工作区其他文件，回填完成后用一句话确认即可）：`,
      `- requestId: "${requestId}"`,
      '- purpose: 15-35字说明核心业务作用',
      '- steps: 最多5条、每条10-25字关键步骤数组',
      '- notes: 可选对象，模块名或 L行号 -> 12字内简短标注',
      '- gotcha: 可选，1句关键校验或注意点',
      '',
      user,
    ].join('\n');

    const job: PendingAiExplainJob = {
      requestId,
      req,
      estimatedPromptTokens,
      startedAt: Date.now(),
      provider,
      model,
    };
    aiExplainJobs.set(requestId, job);
    return { requestId, promptText, estimatedPromptTokens, job };
  };

  const archiveHelperConversationIfPossible = async (conversationId?: string) => {
    const addr = (process.env.ANTIGRAVITY_LS_ADDRESS || '').trim();
    const csrf = (process.env.ANTIGRAVITY_CSRF_TOKEN || '').trim();
    if (!conversationId || !addr || !csrf) return;
    try {
      await fetch(`http://${addr}/product.v1.ConversationService/UpdateConversation`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Connect-Protocol-Version': '1',
          'x-antigravity-csrf-token': csrf,
        },
        body: JSON.stringify({
          conversationId,
          annotations: { archived: true },
        }),
        signal: AbortSignal.timeout(3000),
      });
    } catch {
      // ignore non-fatal archive failure
    }
  };

  const runViaAntigravityConversationService = async (
    req: AbapAiExplainRequest,
  ): Promise<AbapAiExplainResult | null> => {
    const addr = (process.env.ANTIGRAVITY_LS_ADDRESS || '').trim();
    const csrf = (process.env.ANTIGRAVITY_CSRF_TOKEN || '').trim();
    if (!addr || !csrf) return null;

    const { requestId, promptText, job } = prepareAntigravityAiExplainJob(req);
    const projectId = (process.env.ANTIGRAVITY_PROJECT_ID || '').trim();
    const createBody: Record<string, unknown> = {
      title: `SAP Lens AI 解读 · ${req.objectName}${req.targetName && req.targetName !== '__OVERVIEW__' ? ` (${req.targetName})` : ''}`,
      model: 'flash',
      tags: ['sap-lens-ai'],
      prompt: [{ text: promptText }],
      ...(projectId ? { projectId } : {}),
    };

    const createRes = await fetch(`http://${addr}/product.v1.ConversationService/CreateConversation`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Connect-Protocol-Version': '1',
        'x-antigravity-csrf-token': csrf,
      },
      body: JSON.stringify(createBody),
      signal: AbortSignal.timeout(10_000),
    });
    if (!createRes.ok) {
      aiExplainJobs.delete(requestId);
      return null;
    }
    const created = (await createRes.json().catch(() => ({}))) as { conversation?: { id?: string } };
    job.backgroundConvId = created.conversation?.id;

    const deadline = Date.now() + 90_000;
    while (Date.now() < deadline) {
      const cur = aiExplainJobs.get(requestId);
      if (cur?.result) {
        void archiveHelperConversationIfPossible(cur.backgroundConvId);
        return cur.result;
      }
      if (cur?.error) {
        void archiveHelperConversationIfPossible(cur.backgroundConvId);
        throw new Error(cur.error);
      }
      await new Promise((r) => setTimeout(r, 350));
    }
    void archiveHelperConversationIfPossible(job.backgroundConvId);
    throw new Error('Antigravity 后台解读超时（90s），请重试或切换直连模型');
  };

  const enqueueUiCommand = (args: Record<string, unknown>): SapLensUiCommand | null => {
    const rawTab = typeof args.tab === 'string' ? args.tab.trim().toLowerCase() : '';
    const tab = ALLOWED_NAV_TABS.has(rawTab) ? (rawTab as SapLensUiCommand['tab']) : undefined;
    const rawBiz = typeof args.bizSubView === 'string' ? args.bizSubView.trim().toLowerCase() : '';
    const bizSubView = ALLOWED_BIZ_VIEWS.has(rawBiz) ? (rawBiz as SapLensUiCommand['bizSubView']) : undefined;
    const rawExp = typeof args.explorerSubView === 'string' ? args.explorerSubView.trim().toLowerCase() : '';
    const explorerSubView = ALLOWED_EXPLORER_VIEWS.has(rawExp)
      ? (rawExp as SapLensUiCommand['explorerSubView'])
      : undefined;
    const rawFlow = typeof args.flowMode === 'string' ? args.flowMode.trim().toLowerCase() : '';
    const flowMode = ALLOWED_FLOW_MODES.has(rawFlow) ? (rawFlow as SapLensUiCommand['flowMode']) : undefined;
    const serverName = typeof args.serverName === 'string' && args.serverName.trim() ? args.serverName.trim() : undefined;
    const targetServerName =
      typeof args.targetServerName === 'string' && args.targetServerName.trim()
        ? args.targetServerName.trim()
        : undefined;
    const objectType =
      typeof args.objectType === 'string' && args.objectType.trim()
        ? args.objectType.trim().toUpperCase()
        : undefined;
    const objectName =
      typeof args.objectName === 'string' && args.objectName.trim()
        ? args.objectName.trim().toUpperCase()
        : undefined;
    const highlightLine =
      typeof args.highlightLine === 'number' && Number.isFinite(args.highlightLine) && args.highlightLine > 0
        ? Math.floor(args.highlightLine)
        : undefined;
    const tableName =
      typeof args.tableName === 'string' && args.tableName.trim() ? args.tableName.trim().toUpperCase() : undefined;
    const functionName =
      typeof args.functionName === 'string' && args.functionName.trim()
        ? args.functionName.trim().toUpperCase()
        : undefined;
    const trkorr =
      typeof args.trkorr === 'string' && args.trkorr.trim() ? args.trkorr.trim().toUpperCase() : undefined;
    const demoId = typeof args.demoId === 'string' && args.demoId.trim() ? args.demoId.trim() : undefined;

    if (
      !tab &&
      !bizSubView &&
      !explorerSubView &&
      !flowMode &&
      !serverName &&
      !objectName &&
      !highlightLine &&
      !tableName &&
      !functionName &&
      !trkorr &&
      !demoId
    ) {
      return null;
    }

    const cmd: SapLensUiCommand = {
      seq: ++uiCmdSeq,
      issuedAt: new Date().toISOString(),
      ...(tab ? { tab } : {}),
      ...(bizSubView ? { bizSubView } : {}),
      ...(explorerSubView ? { explorerSubView } : {}),
      ...(flowMode ? { flowMode } : {}),
      ...(serverName ? { serverName } : {}),
      ...(targetServerName ? { targetServerName } : {}),
      ...(objectType ? { objectType } : {}),
      ...(objectName ? { objectName } : {}),
      ...(highlightLine ? { highlightLine } : {}),
      ...(tableName ? { tableName } : {}),
      ...(functionName ? { functionName } : {}),
      ...(trkorr ? { trkorr } : {}),
      ...(demoId ? { demoId } : {}),
    };
    latestUiCommand = cmd;
    return cmd;
  };

  const ensureCoreAndHandler = async () => {
    if (core && apiHandler) return { core, apiHandler };
    if (!coreBootPromise) {
      coreBootPromise = createStandaloneCore({
        homeDir: dataRoot,
        configPath: opts.configPath,
        mode: 'antigravity',
        warmUpMcp: false,
      })
        .then(async (instance) => {
          core = instance;
          hookIngestor = new AntigravityHookIngestor({
            dataRoot: instance.homeDir,
            store: instance.store,
            git: instance.git,
            ctx: instance.runtime.ctx,
          });
          hookIngestor.startWatching();
          await hookIngestor.sync().catch(() => {});
          apiHandler = createStandaloneApiHandler(instance, {
            admitRequest: () => undefined,
            mode: 'antigravity',
            warmUpOnMutation: false,
            listLlmModelsOverride: () =>
              listStandaloneLlmModels({
                dataDir: instance.homeDir,
                includeAntigravity: true,
              }),
            runAbapAiExplainOverride: async (explainReq) => {
              const directCfg = await resolveEffectiveDirectLlmConfig(instance.homeDir);
              const wantsDirect =
                Boolean(directCfg) &&
                Boolean(explainReq.provider) &&
                explainReq.provider !== 'antigravity';

              if (wantsDirect) {
                return runDirectOpenAiAbapExplain(instance.homeDir, explainReq);
              }

              // Try Antigravity ConversationService when running in global full-page view
              const agyRes = await runViaAntigravityConversationService(explainReq).catch(() => null);
              if (agyRes) return agyRes;

              // Fallback to configured direct API if present
              if (directCfg) {
                return runDirectOpenAiAbapExplain(instance.homeDir, explainReq);
              }

              throw new Error(
                '当前位于左侧全屏边栏（无关联对话），请在右侧分屏「+ → SAP Lens」中免配置使用 Antigravity AI 解读，或点击上方「模型设置」配置直连模型 API。',
              );
            },
          });
          return instance;
        })
        .catch((err) => {
          coreBootPromise = null;
          throw err;
        });
    }
    const instance = await coreBootPromise;
    return { core: instance, apiHandler: apiHandler! };
  };

  const navSchemaProperties = {
    tab: {
      type: 'string',
      enum: ['flow', 'business', 'explorer', 'diff', 'mcp', 'connections'],
      description: 'Optional workbench tab',
    },
    bizSubView: {
      type: 'string',
      enum: ['data', 'payload', 'bapi', 'panorama', 'detective', 'compare', 'logs', 'sandbox'],
      description: 'Optional sub-view inside Business tab (e.g. payload for Interface X-Ray, bapi for BAPI Verifier)',
    },
    explorerSubView: {
      type: 'string',
      enum: ['objects', 'transports', 'tr_radar', 'dumps', 'inactive'],
      description: 'Optional sub-view inside Explorer tab (e.g. tr_radar for TR Go-Live Radar)',
    },
    flowMode: {
      type: 'string',
      enum: ['macro', 'micro', 'missing', 'field_trace', 'upgrade'],
      description: 'Optional sub-mode inside Flow tab',
    },
    serverName: {
      type: 'string',
      description: 'Optional SAP system identifier (e.g. abap-adt-cspc)',
    },
    targetServerName: {
      type: 'string',
      description: 'Optional target SAP system for TR Radar or Compare (e.g. abap-adt-cspc-qas)',
    },
    objectType: {
      type: 'string',
      description: 'Optional ABAP object type (PROG, FUNC, CLAS, INCL, TABL)',
    },
    objectName: {
      type: 'string',
      description: 'Optional ABAP object name (e.g. ZMMC0019)',
    },
    highlightLine: {
      type: 'number',
      description: 'Optional 1-based source line number to jump to and highlight on the canvas',
    },
    tableName: {
      type: 'string',
      description: 'Optional SAP table name to open in Web SE16N (e.g. EKKO)',
    },
    functionName: {
      type: 'string',
      description: 'Optional RFC / BAPI function name to focus in Interface X-Ray or BAPI Verifier',
    },
    trkorr: {
      type: 'string',
      description: 'Optional Transport Request number to scan in TR Go-Live Radar (e.g. DEVK904812)',
    },
    demoId: {
      type: 'string',
      description: 'Optional built-in demo scenario ID to load',
    },
  };

  const listTools = () => [
    {
      name: 'open_sap_lens',
      description:
        'Open the interactive SAP Lens workbench in Antigravity (Logic Canvas, Interface Payload X-Ray, TR Go-Live Radar, Missing-Doc Funnel, Field Value Replay, BAPI Verifier, Web SE16N, SE80 Explorer, Shadow Git Diff, Connections). All arguments are optional.',
      inputSchema: {
        type: 'object',
        properties: navSchemaProperties,
        additionalProperties: false,
      },
      annotations: {
        readOnlyHint: true,
        openWorldHint: false,
      },
      _meta: {
        ui: {
          resourceUri: SAP_LENS_UI_RESOURCE_URI,
        },
        'com.google.antigravity/ui': {
          entrypoints: [
            { type: 'aux_pane', title: 'SAP Lens' },
            { type: 'global', title: 'SAP Lens' },
          ],
        },
      },
    },
    {
      name: 'focus_sap_lens',
      description:
        'Drive an already-open SAP Lens workbench pane in real time: switch tabs/sub-views, load an ABAP object/TR/RFC/table, or jump to and highlight a specific source line.',
      inputSchema: {
        type: 'object',
        properties: navSchemaProperties,
        additionalProperties: false,
      },
      annotations: {
        readOnlyHint: true,
        openWorldHint: false,
      },
      _meta: {
        ui: {
          visibility: ['model', 'app'],
        },
      },
    },
    {
      name: 'sap_lens_poll_cmd',
      description: 'Internal app-only reverse-control command poller.',
      inputSchema: {
        type: 'object',
        properties: {
          afterSeq: { type: 'number' },
        },
        additionalProperties: false,
      },
      _meta: {
        ui: {
          visibility: ['app'],
        },
      },
    },
    {
      name: 'sap_lens_rpc',
      description: 'Internal app-only in-memory API transport for SAP Lens UI.',
      inputSchema: {
        type: 'object',
        properties: {
          method: { type: 'string', description: 'HTTP method (GET, POST, PUT, PATCH, DELETE)' },
          path: { type: 'string', description: 'API route path starting with /dsh-abap-diff/' },
          body: { type: 'string', description: 'Optional JSON request body string' },
          afterSeq: { type: 'number', description: 'Last applied UI command sequence' },
        },
        required: ['method', 'path'],
        additionalProperties: false,
      },
      _meta: {
        ui: {
          visibility: ['app'],
        },
      },
    },
    {
      name: 'sap_lens_kv_load',
      description: 'Internal app-only persistent UI preference loader.',
      inputSchema: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
      _meta: {
        ui: {
          visibility: ['app'],
        },
      },
    },
    {
      name: 'sap_lens_submit_ai_explain',
      description:
        'Write back a concise Chinese ABAP business explanation to the SAP Lens Logic Canvas UI and cache it locally. Call this immediately when asked to explain an ABAP snippet with a requestId.',
      inputSchema: {
        type: 'object',
        properties: {
          requestId: { type: 'string', description: 'Exact requestId provided in the explain prompt' },
          purpose: { type: 'string', description: '15-35 Chinese characters summarizing the core business purpose' },
          steps: {
            type: 'array',
            items: { type: 'string' },
            description: 'Up to 5 concise Chinese bullet points (10-25 chars each)',
          },
          notes: {
            type: 'object',
            additionalProperties: { type: 'string' },
            description: 'Optional map of unit name or L<line> -> short Chinese annotation (<= 12 chars)',
          },
          gotcha: { type: 'string', description: 'Optional single-sentence warning or key validation note' },
        },
        required: ['requestId', 'purpose'],
        additionalProperties: false,
      },
      annotations: {
        readOnlyHint: false,
        openWorldHint: false,
      },
      _meta: {
        ui: {
          visibility: ['model', 'app'],
        },
      },
    },
    {
      name: 'sap_lens_ai_explain_prepare',
      description: 'Internal app-only helper that builds a minified ABAP explain prompt and registers a pending requestId.',
      inputSchema: {
        type: 'object',
        properties: {
          request: { type: 'object', additionalProperties: true },
        },
        required: ['request'],
        additionalProperties: false,
      },
      _meta: {
        ui: {
          visibility: ['app'],
        },
      },
    },
    {
      name: 'sap_lens_ai_explain_poll',
      description: 'Internal app-only helper that polls a pending Antigravity AI explain requestId.',
      inputSchema: {
        type: 'object',
        properties: {
          requestId: { type: 'string' },
          backgroundConvId: { type: 'string' },
        },
        required: ['requestId'],
        additionalProperties: false,
      },
      _meta: {
        ui: {
          visibility: ['app'],
        },
      },
    },
    {
      name: 'sap_lens_kv_save',
      description: 'Internal app-only persistent UI preference writer.',
      inputSchema: {
        type: 'object',
        properties: {
          entries: {
            type: 'object',
            additionalProperties: { type: 'string' },
            description: 'Full UI key-value dictionary to persist',
          },
        },
        required: ['entries'],
        additionalProperties: false,
      },
      _meta: {
        ui: {
          visibility: ['app'],
        },
      },
    },
    ...ANTIGRAVITY_MODEL_TOOLS.map((tool) => ({
      name: tool.name,
      description: tool.description || tool.name,
      inputSchema: tool.inputSchema ?? { type: 'object', additionalProperties: true },
      annotations: {
        readOnlyHint: true,
        openWorldHint: false,
      },
      _meta: {
        ui: {
          visibility: ['model', 'app'],
        },
      },
    })),
  ];

  const handleRequest = async (req: IncomingRpcRequest): Promise<Record<string, unknown> | null> => {
    const method = String(req.method ?? '');
    const id = req.id;

    // Notifications carry no id and expect no response.
    if (id === undefined || id === null) {
      return null;
    }

    try {
      if (method === 'initialize') {
        const requestedProtocol =
          typeof req.params?.protocolVersion === 'string' && req.params.protocolVersion.trim()
            ? req.params.protocolVersion.trim()
            : '2025-03-26';
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: requestedProtocol,
            capabilities: {
              tools: { listChanged: false },
              resources: { listChanged: false },
            },
            serverInfo: {
              name: 'sap-lens',
              version: SAP_LENS_VERSION,
            },
          },
        };
      }

      if (method === 'ping') {
        return { jsonrpc: '2.0', id, result: {} };
      }

      if (method === 'resources/list') {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            resources: [
              {
                uri: SAP_LENS_UI_RESOURCE_URI,
                name: 'SAP Lens Workbench',
                description:
                  'Interactive SAP ABAP & Business Workbench (Logic Canvas, Missing-Doc Funnel, Field Value Replay, BAPI Verifier, Web SE16N, SE80 Explorer, Shadow Git Diff, Connections)',
                mimeType: SAP_LENS_UI_MIME_TYPE,
                _meta: {
                  ui: {
                    prefersBorder: false,
                  },
                },
              },
            ],
          },
        };
      }

      if (method === 'resources/read') {
        const uri = typeof req.params?.uri === 'string' ? req.params.uri.trim() : '';
        if (uri !== SAP_LENS_UI_RESOURCE_URI) {
          return {
            jsonrpc: '2.0',
            id,
            error: { code: -32602, message: `Unknown resource URI: ${uri}` },
          };
        }
        if (!existsSync(htmlPath)) {
          return {
            jsonrpc: '2.0',
            id,
            error: { code: -32603, message: `SAP Lens UI bundle not found at ${htmlPath}` },
          };
        }
        const st = await fs.stat(htmlPath);
        let html: string;
        if (
          cachedHtml &&
          cachedHtml.path === htmlPath &&
          cachedHtml.mtimeMs === st.mtimeMs &&
          cachedHtml.size === st.size
        ) {
          html = cachedHtml.text;
        } else {
          html = await fs.readFile(htmlPath, 'utf8');
          cachedHtml = { path: htmlPath, mtimeMs: st.mtimeMs, size: st.size, text: html };
        }
        return {
          jsonrpc: '2.0',
          id,
          result: {
            contents: [
              {
                uri: SAP_LENS_UI_RESOURCE_URI,
                mimeType: SAP_LENS_UI_MIME_TYPE,
                text: html,
                _meta: {
                  ui: {
                    prefersBorder: false,
                  },
                },
              },
            ],
          },
        };
      }

      if (method === 'tools/list') {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            tools: listTools(),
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

        if (toolName === 'open_sap_lens' || toolName === 'focus_sap_lens') {
          const cmd = enqueueUiCommand(args);
          const structuredContent = {
            version: SAP_LENS_VERSION,
            ...(cmd ?? {}),
          };

          const focusParts = [
            cmd?.tab ? `tab=${cmd.tab}` : null,
            cmd?.bizSubView ? `biz=${cmd.bizSubView}` : null,
            cmd?.explorerSubView ? `explorer=${cmd.explorerSubView}` : null,
            cmd?.flowMode ? `flow=${cmd.flowMode}` : null,
            cmd?.serverName ? `server=${cmd.serverName}` : null,
            cmd?.objectName ? `object=${cmd.objectName}` : null,
            cmd?.highlightLine ? `L${cmd.highlightLine}` : null,
            cmd?.tableName ? `table=${cmd.tableName}` : null,
            cmd?.functionName ? `fm=${cmd.functionName}` : null,
            cmd?.trkorr ? `tr=${cmd.trkorr}` : null,
          ].filter(Boolean);

          return {
            jsonrpc: '2.0',
            id,
            result: {
              content: [
                {
                  type: 'text',
                  text:
                    focusParts.length > 0
                      ? `SAP Lens workbench focused (${focusParts.join(', ')}).`
                      : 'SAP Lens workbench opened.',
                },
              ],
              structuredContent,
            },
          };
        }

        if (toolName === 'sap_lens_poll_cmd') {
          const afterSeq = typeof args.afterSeq === 'number' && Number.isFinite(args.afterSeq) ? args.afterSeq : 0;
          const cmd = latestUiCommand && latestUiCommand.seq > afterSeq ? latestUiCommand : null;
          return {
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: cmd ? 'cmd' : 'idle' }],
              structuredContent: { cmd },
            },
          };
        }

        if (toolName === 'sap_lens_kv_load') {
          const entries = await readKvStore(kvFilePath);
          lastKvSerialized.value = `${JSON.stringify(entries, null, 2)}\n`;
          return {
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: 'ok' }],
              structuredContent: { entries, latestCmdSeq: uiCmdSeq },
            },
          };
        }

        if (toolName === 'sap_lens_ai_explain_prepare') {
          const reqObj =
            args.request && typeof args.request === 'object' && !Array.isArray(args.request)
              ? (args.request as unknown as AbapAiExplainRequest)
              : null;
          if (!reqObj || !reqObj.objectName || !reqObj.codeSlice) {
            return {
              jsonrpc: '2.0',
              id,
              result: {
                isError: true,
                content: [{ type: 'text', text: 'Missing request.objectName or request.codeSlice' }],
              },
            };
          }
          const prepared = prepareAntigravityAiExplainJob(reqObj);
          return {
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: 'ok' }],
              structuredContent: {
                requestId: prepared.requestId,
                promptText: prepared.promptText,
                estimatedPromptTokens: prepared.estimatedPromptTokens,
              },
            },
          };
        }

        if (toolName === 'sap_lens_ai_explain_poll') {
          const requestId = typeof args.requestId === 'string' ? args.requestId.trim() : '';
          const bgConvId = typeof args.backgroundConvId === 'string' ? args.backgroundConvId.trim() : '';
          const job = aiExplainJobs.get(requestId);
          if (!job) {
            return {
              jsonrpc: '2.0',
              id,
              result: {
                content: [{ type: 'text', text: 'not_found' }],
                structuredContent: { status: 'error', error: '解读任务已过期，请重新点击解读' },
              },
            };
          }
          if (bgConvId && !job.backgroundConvId) {
            job.backgroundConvId = bgConvId;
          }
          if (job.result) {
            return {
              jsonrpc: '2.0',
              id,
              result: {
                content: [{ type: 'text', text: 'done' }],
                structuredContent: { status: 'done', result: job.result },
              },
            };
          }
          if (job.error) {
            return {
              jsonrpc: '2.0',
              id,
              result: {
                content: [{ type: 'text', text: 'error' }],
                structuredContent: { status: 'error', error: job.error },
              },
            };
          }
          return {
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: 'pending' }],
              structuredContent: { status: 'pending' },
            },
          };
        }

        if (toolName === 'sap_lens_submit_ai_explain') {
          const requestId = typeof args.requestId === 'string' ? args.requestId.trim() : '';
          const purpose = typeof args.purpose === 'string' ? args.purpose.trim() : '';
          const steps = Array.isArray(args.steps)
            ? args.steps.map((s) => String(s ?? '').trim()).filter(Boolean).slice(0, 6)
            : [];
          const notes: Record<string, string> = {};
          if (args.notes && typeof args.notes === 'object' && !Array.isArray(args.notes)) {
            for (const [k, v] of Object.entries(args.notes as Record<string, unknown>)) {
              const kk = k.trim().toUpperCase();
              const vv = String(v ?? '').trim();
              if (kk && vv) notes[kk] = vv.slice(0, 36);
            }
          }
          const gotcha = typeof args.gotcha === 'string' && args.gotcha.trim() ? args.gotcha.trim() : undefined;

          const job = aiExplainJobs.get(requestId);
          if (!job) {
            return {
              jsonrpc: '2.0',
              id,
              result: {
                content: [{ type: 'text', text: `未找到对应的解读请求 ${requestId}（可能已超时），已忽略。` }],
              },
            };
          }

          job.result = {
            scope: job.req.scope,
            ...(job.req.targetId ? { targetId: job.req.targetId } : {}),
            ...(job.req.targetName ? { targetName: job.req.targetName } : {}),
            purpose: purpose || '已完成业务语义解读',
            steps,
            ...(Object.keys(notes).length > 0 ? { notes } : {}),
            ...(gotcha ? { gotcha } : {}),
            provider: job.provider,
            model: job.model === 'current' ? 'Antigravity 当前对话' : 'Antigravity AI',
            usage: {
              estimatedPromptTokens: job.estimatedPromptTokens,
            },
            durationMs: Date.now() - job.startedAt,
            generatedAt: new Date().toISOString(),
          };
          void archiveHelperConversationIfPossible(job.backgroundConvId);

          return {
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: `已将 ${job.req.objectName} 的 AI 解读结果回填至 SAP Lens 面板并写入缓存。` }],
              structuredContent: { ok: true, requestId },
            },
          };
        }

        if (toolName === 'sap_lens_kv_save') {
          const entries =
            args.entries && typeof args.entries === 'object' && !Array.isArray(args.entries)
              ? (args.entries as Record<string, string>)
              : {};
          await writeKvStore(kvFilePath, entries, lastKvSerialized);
          return {
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: 'ok' }],
              structuredContent: { ok: true },
            },
          };
        }

        if (toolName === 'sap_lens_rpc') {
          const httpMethod = typeof args.method === 'string' ? args.method.trim().toUpperCase() : 'GET';
          const reqPath = typeof args.path === 'string' ? args.path.trim() : '';
          const body = typeof args.body === 'string' ? args.body : undefined;
          if (!reqPath || !reqPath.startsWith('/dsh-abap-diff')) {
            return {
              jsonrpc: '2.0',
              id,
              result: {
                isError: true,
                content: [{ type: 'text', text: `Invalid RPC path: ${reqPath}` }],
                structuredContent: { status: 400, data: { error: `Invalid RPC path: ${reqPath}` } },
              },
            };
          }

          const { apiHandler: handler } = await ensureCoreAndHandler();
          if (
            hookIngestor &&
            (reqPath.includes('/state') ||
              reqPath.includes('/mcp-events') ||
              reqPath.includes('/sessions') ||
              reqPath.includes('/export'))
          ) {
            await hookIngestor.sync().catch(() => {});
          }
          const rpcRes = await invokeApiHandlerInMemory(handler, {
            method: httpMethod,
            path: reqPath,
            ...(body !== undefined ? { body } : {}),
          });
          const afterSeq = typeof args.afterSeq === 'number' && Number.isFinite(args.afterSeq) ? args.afterSeq : 0;
          const pendingCmd = latestUiCommand && latestUiCommand.seq > afterSeq ? latestUiCommand : undefined;

          return {
            jsonrpc: '2.0',
            id,
            result: {
              content: [
                {
                  type: 'text',
                  text:
                    rpcRes.status >= 200 && rpcRes.status < 300
                      ? 'ok'
                      : String((rpcRes.data as { error?: string })?.error || `HTTP ${rpcRes.status}`),
                },
              ],
              structuredContent: pendingCmd ? { ...rpcRes, _uiCommand: pendingCmd } : rpcRes,
            },
          };
        }

        if (ANTIGRAVITY_MODEL_TOOL_NAMES.has(toolName)) {
          const { core: activeCore } = await ensureCoreAndHandler();
          if (hookIngestor) {
            await hookIngestor.sync().catch(() => {});
          }
          const startedAtMs = Date.now();
          const startedAtIso = new Date(startedAtMs).toISOString();
          const eventId = `mcp-self-${startedAtMs}-${randomBytes(3).toString('hex')}`;
          const monitorEnabled = activeCore.store.getSettings().monitorMcp;
          const hookOwnsEvent = Boolean(hookIngestor?.hasPendingSelfHook(toolName));
          if (monitorEnabled && !hookOwnsEvent) {
            const analyzed = analyzeMcpBehavior({
              serverName: 'sap-lens_sap-lens',
              rawToolName: toolName,
              args,
              isAbapServer: false,
              writeIntent: null,
            });
            await activeCore.store.recordMcpCallStart({
              id: eventId,
              callId: eventId,
              serverName: 'sap-lens_sap-lens',
              rawToolName: toolName,
              publicName: `mcp__sap-lens_sap-lens__${toolName}`,
              isAbapServer: false,
              category: analyzed.category,
              readOnly: true,
              purpose: analyzed.purpose,
              targetLabel: analyzed.targetLabel,
              objectType: analyzed.objectType,
              objectName: analyzed.objectName,
              transport: analyzed.transport,
              argsSummary: analyzed.argsSummary,
              status: 'running',
              startedAt: startedAtIso,
              trackingSessionId: activeCore.store.getActiveSessionId() ?? undefined,
            });
          }
          const targetSrv = typeof args.serverName === 'string' ? args.serverName.trim() : '';
          if (targetSrv) {
            await activeCore.runtime.ensureServerConnected(targetSrv).catch(() => {});
          }
          try {
            const result = await executeSapLensSuperTool(activeCore.runtime.ctx, toolName, args, {
              homeDir: activeCore.homeDir,
              cliEntryPath: activeCore.configOpts.cliEntryPath,
            });
            if (monitorEnabled) {
              const outText = Array.isArray((result as { content?: unknown[] })?.content)
                ? ((result as { content: Array<{ type?: string; text?: string }> }).content
                    .filter((b) => b?.type === 'text' && typeof b.text === 'string')
                    .map((b) => b.text)
                    .join('\n'))
                : null;
              const isErr = Boolean((result as { isError?: boolean })?.isError);
              const summary = summarizeToolResult(outText, isErr ? outText : null);
              if (hookOwnsEvent) {
                hookIngestor?.attachSelfResultSummary(toolName, summary);
              } else {
                await activeCore.store.recordMcpCallEnd(eventId, {
                  status: isErr ? 'error' : 'success',
                  endedAt: new Date().toISOString(),
                  durationMs: Date.now() - startedAtMs,
                  resultSummary: summary,
                  ...(isErr && outText ? { errorMessage: outText.slice(0, 400) } : {}),
                });
              }
            }
            return {
              jsonrpc: '2.0',
              id,
              result,
            };
          } catch (toolErr) {
            if (monitorEnabled && !hookOwnsEvent) {
              const errMsg = toolErr instanceof Error ? toolErr.message : String(toolErr);
              await activeCore.store.recordMcpCallEnd(eventId, {
                status: 'error',
                endedAt: new Date().toISOString(),
                durationMs: Date.now() - startedAtMs,
                errorMessage: errMsg,
                resultSummary: summarizeToolResult(null, errMsg),
              });
            }
            throw toolErr;
          }
        }

        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: `Unknown tool: ${toolName}` },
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
    if (hookIngestor) {
      hookIngestor.stopWatching();
      hookIngestor = null;
    }
    if (core) {
      await core.dispose();
      core = null;
      apiHandler = null;
      coreBootPromise = null;
    }
  };

  return { handleRequest, dispose };
}

function parseCliArgs(argv: string[]): AntigravityMcpAppOptions {
  const opts: AntigravityMcpAppOptions = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? '';
    if (arg.startsWith('--data-dir=')) {
      opts.dataDir = arg.slice('--data-dir='.length).trim();
    } else if (arg === '--data-dir' && argv[i + 1]) {
      opts.dataDir = argv[++i].trim();
    } else if (arg.startsWith('--html=')) {
      opts.htmlPath = arg.slice('--html='.length).trim();
    } else if (arg === '--html' && argv[i + 1]) {
      opts.htmlPath = argv[++i].trim();
    } else if (arg.startsWith('--config=')) {
      opts.configPath = arg.slice('--config='.length).trim();
    } else if (arg === '--config' && argv[i + 1]) {
      opts.configPath = argv[++i].trim();
    }
  }
  return opts;
}

export async function runAntigravityMcpAppServer(opts: AntigravityMcpAppOptions = {}): Promise<void> {
  const server = createAntigravityMcpAppHandler(opts);
  const parser = new JsonRpcFrameParser();

  const writeResponse = (msg: Record<string, unknown>) => {
    try {
      process.stdout.write(`${JSON.stringify(msg)}\n`);
    } catch {
      // ignore broken stdout pipe
    }
  };

  process.stdin.on('data', (chunk: Buffer) => {
    parser.feed(chunk, (rawMsg) => {
      void server
        .handleRequest(rawMsg as IncomingRpcRequest)
        .then((resp) => {
          if (resp) writeResponse(resp);
        })
        .catch((err) => {
          logStderr('error', err instanceof Error ? err.message : String(err));
        });
    });
  });

  await new Promise<void>((resolve) => {
    let settled = false;
    const shutdown = () => {
      if (settled) return;
      settled = true;
      void server.dispose().finally(() => resolve());
    };
    process.stdin.once('end', shutdown);
    process.stdin.once('close', shutdown);
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  });
}

function isDirectCliRun(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return pathToFileURL(path.resolve(entry)).href === import.meta.url;
  } catch {
    return false;
  }
}

if (isDirectCliRun()) {
  const cliOpts = parseCliArgs(process.argv.slice(2));
  void runAntigravityMcpAppServer(cliOpts);
}
