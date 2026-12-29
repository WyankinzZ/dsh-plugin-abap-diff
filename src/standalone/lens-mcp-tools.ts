import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  diagnoseSapMissingDoc,
  inspectSapBapi,
  investigateSapError,
  querySapTableData,
} from '../host/sap-business.ts';
import {
  runSapInterfaceXray,
  runSapTrPreFlightRadar,
} from '../host/sap-advanced-diagnostics.ts';
import { readSapObjectSource } from '../host/sap-explorer.ts';
import { analyzeAbapLogicFlow, generateAbapFlowMermaid } from '../shared/abap-flow-analyzer.ts';
import type { ProxyToolCallResult, ProxyToolDefinition } from '../shared/types.ts';
import { readUniversalServersRaw, resolveDaemonStatePath } from './universal-config.ts';

export const SAP_LENS_SUPER_TOOLS: ProxyToolDefinition[] = [
  {
    name: 'sap_lens_open_workbench',
    description:
      'SAP Lens: Launch (or reuse) the full local SAP Lens visual web workbench (Logic Canvas, Missing-Doc Funnel, BAPI Verifier, Web SE16N & ER Canvas, Shadow Git Diff, Connection Manager) and open it in the browser.',
    inputSchema: {
      type: 'object',
      properties: {
        port: { type: 'number', description: 'Optional local port (default 4390)' },
        openBrowser: { type: 'boolean', description: 'Open in default browser automatically (default true)' },
      },
    },
  },
  {
    name: 'sap_lens_list_servers',
    description:
      'SAP Lens: List all configured SAP systems (serverName, client, URL, read-only status) available for SAP Lens tools.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'sap_lens_query_table',
    description:
      'SAP Lens: Read-only SE16N table query with DDIC Chinese/English labels, ALPHA zero-padding, and safe row cap.',
    inputSchema: {
      type: 'object',
      properties: {
        serverName: { type: 'string', description: 'SAP MCP server identifier (e.g. abap-adt-cspc)' },
        tableName: { type: 'string', description: 'SAP transparent table name (e.g. EKKO, MARA, BKPF)' },
        whereClause: { type: 'string', description: 'Optional OpenSQL WHERE clause without WHERE keyword' },
        fields: { type: 'array', items: { type: 'string' }, description: 'Optional column list' },
        maxRows: { type: 'number', description: 'Max rows (1-200, default 50)' },
      },
      required: ['serverName', 'tableName'],
    },
  },
  {
    name: 'sap_lens_missing_doc',
    description:
      'SAP Lens: Stage-by-stage missing-document funnel diagnosis — pinpoints exact SQL/JOIN/WHERE/post-SELECT line where a record was filtered out in any ABAP program/FM/class.',
    inputSchema: {
      type: 'object',
      properties: {
        serverName: { type: 'string', description: 'SAP MCP server identifier' },
        objectType: { type: 'string', description: 'ABAP object type: PROG, FUNC, CLAS, INCL (default PROG)' },
        objectName: { type: 'string', description: 'ABAP object name (e.g. ZMMC0019)' },
        docValue: { type: 'string', description: 'Target document/key value to diagnose' },
        baseTable: { type: 'string', description: 'Optional driver table override' },
        keyField: { type: 'string', description: 'Optional lookup field override (leave empty for auto DD03L PK)' },
        inputs: { type: 'object', additionalProperties: { type: 'string' }, description: 'Selection-screen parameter values' },
      },
      required: ['serverName', 'objectName', 'docValue'],
    },
  },
  {
    name: 'sap_lens_error_detective',
    description:
      'SAP Lens: 4-track read-only SAP error root-cause detective (T100 + Where-Used source + live DB checks + ST22/SM37 correlation).',
    inputSchema: {
      type: 'object',
      properties: {
        serverName: { type: 'string', description: 'SAP MCP server identifier' },
        messageInput: { type: 'string', description: 'SAP message class/number (e.g. M7 021, F5 201) or error text' },
        docNumber: { type: 'string', description: 'Optional related document number' },
        companyCode: { type: 'string', description: 'Optional BUKRS company code' },
        plant: { type: 'string', description: 'Optional WERKS plant' },
      },
      required: ['serverName', 'messageInput'],
    },
  },
  {
    name: 'sap_lens_inspect_bapi',
    description:
      'SAP Lens: Inspect any SAP BAPI/RFC signature, DDIC structures, *X update flag pairings, and pre-flight silent-failure hazards.',
    inputSchema: {
      type: 'object',
      properties: {
        serverName: { type: 'string', description: 'SAP MCP server identifier' },
        functionName: { type: 'string', description: 'BAPI or RFC function module name (e.g. BAPI_PO_CHANGE)' },
      },
      required: ['serverName', 'functionName'],
    },
  },
  {
    name: 'sap_lens_analyze_logic',
    description:
      'SAP Lens: Analyze an ABAP program/FM/class into structured module flow, table reads/writes, BAPI calls, and static performance/risk flags.',
    inputSchema: {
      type: 'object',
      properties: {
        serverName: { type: 'string', description: 'SAP MCP server identifier' },
        objectType: { type: 'string', description: 'ABAP object type: PROG, FUNC, CLAS, INCL (default PROG)' },
        objectName: { type: 'string', description: 'ABAP object name' },
      },
      required: ['serverName', 'objectName'],
    },
  },
  {
    name: 'sap_lens_interface_xray',
    description:
      'SAP Lens: 4-Stage External Interface Payload X-Ray — aligns JSON/XML payload fields to SAP RFC parameters, traces ABAP transformations/ALPHA/truncation, checks live SAP DB landing values, and compiles ready-to-run RFC arguments.',
    inputSchema: {
      type: 'object',
      properties: {
        serverName: { type: 'string', description: 'SAP MCP server identifier' },
        functionName: { type: 'string', description: 'Target RFC function module name (e.g. ZFN_BP_MAINTAIN)' },
        payloadText: { type: 'string', description: 'External JSON or XML interface payload' },
      },
      required: ['serverName', 'functionName', 'payloadText'],
    },
  },
  {
    name: 'sap_lens_tr_radar',
    description:
      'SAP Lens: Pre-flight Transport Request (TR) go-live collision & missing-dependency radar — detects $TMP bombs, custom DDIC/FM/Class/T100 dependencies missing in QAS (with DEV locking TR owner), inactive edits, and DEV vs QAS source overwrite diffs.',
    inputSchema: {
      type: 'object',
      properties: {
        serverName: { type: 'string', description: 'Source SAP MCP server identifier (e.g. abap-adt-cspc DEV)' },
        targetServer: { type: 'string', description: 'Optional target SAP MCP server identifier (e.g. abap-adt-cspc-qas)' },
        trkorr: { type: 'string', description: 'Transport request number (e.g. DEVK904812)' },
      },
      required: ['serverName', 'trkorr'],
    },
  },
];

export function isSapLensSuperTool(toolName: string): boolean {
  return SAP_LENS_SUPER_TOOLS.some((t) => t.name === toolName);
}

function openUrlInSystemBrowser(url: string): void {
  try {
    if (process.platform === 'win32') {
      const child = spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true });
      child.unref();
    } else if (process.platform === 'darwin') {
      const child = spawn('open', [url], { detached: true, stdio: 'ignore' });
      child.unref();
    } else {
      const child = spawn('xdg-open', [url], { detached: true, stdio: 'ignore' });
      child.unref();
    }
  } catch {
    // ignore headless open error
  }
}

async function readLiveDaemonUrl(homeDir?: string): Promise<string | null> {
  const daemonFile = resolveDaemonStatePath(homeDir);
  if (!existsSync(daemonFile)) return null;
  try {
    const raw = await fs.readFile(daemonFile, 'utf8');
    const state = JSON.parse(raw) as { url?: string; token?: string };
    if (!state.url || !state.token) return null;
    const res = await fetch(`${state.url}/dsh-abap-diff/health`, {
      headers: { 'x-sap-lens-token': state.token },
      signal: AbortSignal.timeout(1200),
    });
    return res.ok ? state.url : null;
  } catch {
    return null;
  }
}

export async function executeSapLensSuperTool(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  toolName: string,
  args: Record<string, unknown>,
  opts: { homeDir?: string; cliEntryPath?: string } = {},
): Promise<ProxyToolCallResult> {
  if (toolName === 'sap_lens_list_servers') {
    const servers = await readUniversalServersRaw({ homeDir: opts.homeDir });
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              count: servers.length,
              servers: servers.map((s) => ({
                serverName: s.serverName,
                disabled: Boolean(s.disabled),
                sapUrl: s.sapUrl || '',
                sapClient: s.sapClient || '',
                sapUser: s.sapUser || '',
                sapMode: s.sapMode || 'hyperfocused',
                cliReadOnly: Boolean(s.cliReadOnly),
              })),
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  if (toolName === 'sap_lens_open_workbench') {
    const openBrowser = args.openBrowser !== false;
    const port = typeof args.port === 'number' && Number.isFinite(args.port) && args.port > 0 ? Math.floor(args.port) : 4390;
    const existingUrl = await readLiveDaemonUrl(opts.homeDir);
    if (existingUrl) {
      if (openBrowser) openUrlInSystemBrowser(existingUrl);
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({ status: 'already_running', url: existingUrl, opened: openBrowser }, null, 2),
          },
        ],
      };
    }

    const cliPath = opts.cliEntryPath || path.resolve(fileURLToPath(import.meta.url));
    const cliArgs = [cliPath, 'start', '--port', String(port), ...(openBrowser ? [] : ['--no-open'])];
    if (opts.homeDir) cliArgs.push('--home', opts.homeDir);

    const child = spawn(process.execPath, cliArgs, {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.unref();

    let liveUrl: string | null = null;
    for (let i = 0; i < 12; i++) {
      await new Promise((r) => setTimeout(r, 250));
      liveUrl = await readLiveDaemonUrl(opts.homeDir);
      if (liveUrl) break;
    }

    const finalUrl = liveUrl || `http://127.0.0.1:${port}`;
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({ status: liveUrl ? 'started' : 'starting', url: finalUrl, opened: openBrowser }, null, 2),
        },
      ],
    };
  }

  const serverName = String(args.serverName ?? '').trim();
  if (!serverName) {
    return {
      isError: true,
      content: [{ type: 'text', text: 'Missing required argument: serverName (call sap_lens_list_servers to inspect configured systems)' }],
    };
  }

  try {
    if (toolName === 'sap_lens_query_table') {
      const res = await querySapTableData(ctx, {
        serverName,
        tableName: String(args.tableName ?? '').trim().toUpperCase(),
        whereClause: typeof args.whereClause === 'string' ? args.whereClause : undefined,
        fields: Array.isArray(args.fields) ? args.fields.map(String) : undefined,
        maxRows: typeof args.maxRows === 'number' ? args.maxRows : 50,
      });
      return { content: [{ type: 'text', text: JSON.stringify(res, null, 2) }] };
    }

    if (toolName === 'sap_lens_missing_doc') {
      const objectName = String(args.objectName ?? '').trim().toUpperCase();
      const objectType = String(args.objectType ?? 'PROG').trim().toUpperCase();
      const docValue = String(args.docValue ?? '').trim();
      const src = await readSapObjectSource(ctx, {
        serverName,
        objectType,
        objectName,
      });
      const res = await diagnoseSapMissingDoc(ctx, {
        serverName,
        objectName,
        sourceText: src.sourceText,
        docValue,
        baseTable: typeof args.baseTable === 'string' ? args.baseTable : undefined,
        keyField: typeof args.keyField === 'string' ? args.keyField : undefined,
        inputs:
          args.inputs && typeof args.inputs === 'object' && !Array.isArray(args.inputs)
            ? Object.fromEntries(Object.entries(args.inputs as Record<string, unknown>).map(([k, v]) => [k, String(v ?? '')]))
            : {},
      });
      return { content: [{ type: 'text', text: JSON.stringify(res, null, 2) }] };
    }

    if (toolName === 'sap_lens_error_detective') {
      const res = await investigateSapError(ctx, {
        serverName,
        messageInput: String(args.messageInput ?? ''),
        docNumber: typeof args.docNumber === 'string' ? args.docNumber : undefined,
        companyCode: typeof args.companyCode === 'string' ? args.companyCode : undefined,
        plant: typeof args.plant === 'string' ? args.plant : undefined,
      });
      return { content: [{ type: 'text', text: JSON.stringify(res, null, 2) }] };
    }

    if (toolName === 'sap_lens_inspect_bapi') {
      const res = await inspectSapBapi(ctx, {
        serverName,
        functionName: String(args.functionName ?? '').trim().toUpperCase(),
      });
      return { content: [{ type: 'text', text: JSON.stringify(res, null, 2) }] };
    }

    if (toolName === 'sap_lens_analyze_logic') {
      const objectName = String(args.objectName ?? '').trim().toUpperCase();
      const objectType = String(args.objectType ?? 'PROG').trim().toUpperCase();
      const src = await readSapObjectSource(ctx, { serverName, objectType, objectName });
      const graph = analyzeAbapLogicFlow(src.sourceText, { objectName, objectType, serverName });
      const mermaid = generateAbapFlowMermaid(graph);
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                objectName,
                objectType,
                totalLines: graph.totalLines,
                stats: graph.stats,
                units: graph.units,
                risks: graph.risks,
                mermaid,
              },
              null,
              2,
            ),
          },
        ],
      };
    }

    if (toolName === 'sap_lens_interface_xray') {
      const res = await runSapInterfaceXray(ctx, {
        serverName,
        functionName: String(args.functionName ?? '').trim().toUpperCase(),
        payloadText: String(args.payloadText ?? ''),
      });
      return { content: [{ type: 'text', text: JSON.stringify(res, null, 2) }] };
    }

    if (toolName === 'sap_lens_tr_radar') {
      const res = await runSapTrPreFlightRadar(ctx, {
        sourceServer: serverName,
        targetServer: typeof args.targetServer === 'string' ? args.targetServer : undefined,
        trkorr: String(args.trkorr ?? '').trim().toUpperCase(),
      });
      return { content: [{ type: 'text', text: JSON.stringify(res, null, 2) }] };
    }

    return {
      isError: true,
      content: [{ type: 'text', text: `Unknown SAP Lens tool: ${toolName}` }],
    };
  } catch (err) {
    return {
      isError: true,
      content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }],
    };
  }
}
