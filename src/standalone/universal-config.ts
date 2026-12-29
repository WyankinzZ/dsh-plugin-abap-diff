import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseCordisPatchMcpBlocks, testSapConnectionReachability } from '../host/mcp-config-manager.ts';
import type { SessionStore } from '../host/session-store.ts';
import type {
  AgentMcpSnippet,
  McpConnectionsImportResult,
  McpConnectionsListResult,
  McpConnectionTestResult,
  McpServerConfigEntry,
  McpServerUpsertInput,
} from '../shared/types.ts';

const SAFE_SERVER_RE = /^[A-Za-z0-9_.-]+$/;

export interface UniversalConfigOptions {
  homeDir?: string;
  configPath?: string;
  cliEntryPath?: string;
  preferSource?: 'antigravity' | 'dsh';
}

export interface DetectedSourceSummary {
  source: string;
  path: string;
  count: number;
}

interface PersistedServersFile {
  version: 1;
  updatedAt: string;
  servers: McpServerConfigEntry[];
}

export function resolveSapLensHomeDir(overrideDir?: string): string {
  const raw = (overrideDir || process.env.SAP_LENS_HOME || '').trim();
  if (raw) {
    if (raw === '~') return os.homedir();
    if (raw.startsWith('~/') || raw.startsWith('~\\')) {
      return path.join(os.homedir(), raw.slice(2));
    }
    return path.resolve(raw);
  }
  return path.join(os.homedir(), '.sap-lens');
}

export function resolveUniversalServersPath(opts: UniversalConfigOptions = {}): string {
  if (opts.configPath?.trim()) return path.resolve(opts.configPath.trim());
  return path.join(resolveSapLensHomeDir(opts.homeDir), 'servers.json');
}

export function resolveDaemonStatePath(homeDir?: string): string {
  return path.join(resolveSapLensHomeDir(homeDir), 'daemon.json');
}

function isSelfProxyCommand(command: string, args: string[]): boolean {
  const joined = `${command} ${args.join(' ')}`.toLowerCase();
  return (
    joined.includes('standalone-cli') ||
    joined.includes('sap-lens-mcp-app') ||
    /(?:^|[\s\\/])sap-lens(?:\.m?js|\.cmd|\.exe)?(?:\s|$)/i.test(joined)
  );
}

function isSapAdtServerCandidate(
  serverName: string,
  command: string,
  args: string[],
  env: Record<string, string>,
): boolean {
  if (isSelfProxyCommand(command, args)) return false;
  if (env.SAP_URL && /^https?:\/\//i.test(env.SAP_URL)) return true;
  if (/abap[-_]?adt|sap[-_]?adt/i.test(serverName)) return true;
  const joined = `${command} ${args.join(' ')}`;
  if (/vsp[^\\/]*\.exe|vsp-mcp-shim|abap-adt/i.test(joined)) return true;
  return false;
}

function normalizeServerEntry(raw: Partial<McpServerConfigEntry>, fallbackName: string): McpServerConfigEntry {
  const serverName = (raw.serverName || fallbackName || 'abap-adt').trim();
  const id = (raw.id || `mcp-${serverName}`).trim();
  const env: Record<string, string> = {};
  if (raw.env && typeof raw.env === 'object') {
    for (const [k, v] of Object.entries(raw.env)) {
      if (typeof v === 'string') env[k] = v;
      else if (v !== undefined && v !== null) env[k] = String(v);
    }
  }
  const command = String(raw.command ?? '').trim();
  const args = Array.isArray(raw.args) ? raw.args.map((a) => String(a)) : [];
  const mirrorArg = args.find((a) => /(?:sap-mcp-mirror|vsp-mcp-shim)\.mjs$/i.test(a));
  const vspArg =
    args.find((a) => /vsp[^\\/]*\.exe$/i.test(a) || (!a.startsWith('-') && a !== mirrorArg)) ||
    (/vsp[^\\/]*\.exe$/i.test(command) ? command : undefined);

  return {
    id,
    serverName,
    ...(raw.disabled ? { disabled: true } : {}),
    transport: raw.transport || 'stdio',
    command,
    args,
    ...(raw.cwd ? { cwd: raw.cwd } : {}),
    ...(raw.toolCallTimeoutMs ? { toolCallTimeoutMs: raw.toolCallTimeoutMs } : {}),
    env,
    ...(env.SAP_URL ? { sapUrl: env.SAP_URL } : {}),
    ...(env.SAP_USER ? { sapUser: env.SAP_USER } : {}),
    ...(env.SAP_CLIENT ? { sapClient: env.SAP_CLIENT } : {}),
    ...(env.SAP_LANGUAGE ? { sapLanguage: env.SAP_LANGUAGE } : {}),
    ...(env.SAP_MODE ? { sapMode: env.SAP_MODE } : {}),
    ...(env.SAP_ALLOWED_PACKAGES ? { sapAllowedPackages: env.SAP_ALLOWED_PACKAGES } : {}),
    sapInsecure: env.SAP_INSECURE !== 'false',
    sapEnableTransports: env.SAP_ENABLE_TRANSPORTS === 'true',
    sapAllowTransportableEdits: env.SAP_ALLOW_TRANSPORTABLE_EDITS === 'true',
    hasPassword: Boolean(env.SAP_PASSWORD),
    cliReadOnly: args.includes('--read-only'),
    cliBlockFreeSql: args.includes('--block-free-sql'),
    useMirror: Boolean(mirrorArg),
    ...(vspArg ? { vspBinaryPath: vspArg } : {}),
    ...(mirrorArg ? { mirrorScriptPath: mirrorArg } : {}),
  };
}

function parseJsonMcpServers(rawText: string): McpServerConfigEntry[] {
  const parsed = JSON.parse(rawText) as Record<string, unknown>;
  const containers: Array<Record<string, unknown>> = [];
  if (parsed.mcpServers && typeof parsed.mcpServers === 'object' && !Array.isArray(parsed.mcpServers)) {
    containers.push(parsed.mcpServers as Record<string, unknown>);
  }
  if (parsed.servers && typeof parsed.servers === 'object' && !Array.isArray(parsed.servers)) {
    containers.push(parsed.servers as Record<string, unknown>);
  }
  const out: McpServerConfigEntry[] = [];
  for (const map of containers) {
    for (const [serverName, cfgRaw] of Object.entries(map)) {
      if (!cfgRaw || typeof cfgRaw !== 'object' || Array.isArray(cfgRaw)) continue;
      const cfg = cfgRaw as Record<string, unknown>;
      const command = typeof cfg.command === 'string' ? cfg.command.trim() : '';
      const args = Array.isArray(cfg.args) ? cfg.args.map((a) => String(a)) : [];
      const env: Record<string, string> = {};
      if (cfg.env && typeof cfg.env === 'object' && !Array.isArray(cfg.env)) {
        for (const [k, v] of Object.entries(cfg.env as Record<string, unknown>)) {
          if (v !== undefined && v !== null) env[k] = String(v);
        }
      }
      if (!isSapAdtServerCandidate(serverName, command, args, env)) continue;
      out.push(
        normalizeServerEntry(
          {
            id: `mcp-${serverName}`,
            serverName,
            disabled: cfg.disabled === true,
            transport: typeof cfg.type === 'string' ? cfg.type : 'stdio',
            command,
            args,
            cwd: typeof cfg.cwd === 'string' ? cfg.cwd : undefined,
            env,
          },
          serverName,
        ),
      );
    }
  }
  return out;
}

function getKnownAgentConfigLocations(
  preferSource?: 'antigravity' | 'dsh',
): Array<{ source: string; path: string; kind: 'cordis' | 'json' }> {
  const home = os.homedir();
  const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
  const macAppSupport = path.join(home, 'Library', 'Application Support');
  const dshHome = process.env.DSH_HOME || path.join(home, '.dsh');

  const antigravityLoc = {
    source: 'Antigravity',
    path: path.join(home, '.gemini', 'antigravity', 'mcp_config.json'),
    kind: 'json' as const,
  };
  const dshLocs = [
    { source: 'DSH NEXT (desktop)', path: path.join(dshHome, 'profiles', 'desktop', 'cordis.patch.yml'), kind: 'cordis' as const },
    { source: 'DSH NEXT (web)', path: path.join(dshHome, 'profiles', 'web', 'cordis.patch.yml'), kind: 'cordis' as const },
  ];

  const primary = preferSource === 'antigravity' ? [antigravityLoc, ...dshLocs] : [...dshLocs, antigravityLoc];

  return [
    ...primary,
    { source: 'Qoder', path: path.join(home, '.qoder', 'mcp.json'), kind: 'json' },
    { source: 'Qoder (User)', path: path.join(appData, 'Qoder', 'User', 'mcp.json'), kind: 'json' },
    { source: 'Qoder (macOS)', path: path.join(macAppSupport, 'Qoder', 'User', 'mcp.json'), kind: 'json' },
    { source: 'Cursor', path: path.join(home, '.cursor', 'mcp.json'), kind: 'json' },
    { source: 'Claude Code', path: path.join(home, '.claude.json'), kind: 'json' },
    { source: 'Claude Desktop', path: path.join(appData, 'Claude', 'claude_desktop_config.json'), kind: 'json' },
    { source: 'Claude Desktop (macOS)', path: path.join(macAppSupport, 'Claude', 'claude_desktop_config.json'), kind: 'json' },
    { source: 'Windsurf', path: path.join(home, '.codeium', 'windsurf', 'mcp_config.json'), kind: 'json' },
    { source: 'VS Code', path: path.join(appData, 'Code', 'User', 'mcp.json'), kind: 'json' },
    { source: 'VS Code (macOS)', path: path.join(macAppSupport, 'Code', 'User', 'mcp.json'), kind: 'json' },
  ];
}

/**
 * Scans known local AI client configurations (DSH, Qoder, Cursor, Antigravity, Claude, VS Code, Windsurf)
 * in strictly read-only mode to discover existing SAP ADT MCP server definitions.
 */
export async function scanLocalAgentSapServers(opts?: {
  preferSource?: 'antigravity' | 'dsh';
}): Promise<{
  entries: McpServerConfigEntry[];
  sources: DetectedSourceSummary[];
}> {
  const seenNames = new Set<string>();
  const entries: McpServerConfigEntry[] = [];
  const sources: DetectedSourceSummary[] = [];

  for (const loc of getKnownAgentConfigLocations(opts?.preferSource)) {
    if (!existsSync(loc.path)) continue;
    try {
      const raw = await fs.readFile(loc.path, 'utf8');
      let found: McpServerConfigEntry[] = [];
      if (loc.kind === 'cordis') {
        const parsed = parseCordisPatchMcpBlocks(raw);
        found = parsed.blocks
          .map((b) => b.entry)
          .filter((e) => isSapAdtServerCandidate(e.serverName, e.command, e.args, e.env));
      } else {
        found = parseJsonMcpServers(raw);
      }
      if (found.length > 0) {
        sources.push({ source: loc.source, path: loc.path, count: found.length });
        for (const item of found) {
          if (!seenNames.has(item.serverName)) {
            seenNames.add(item.serverName);
            entries.push(item);
          }
        }
      }
    } catch {
      // ignore malformed third-party config files
    }
  }

  return { entries, sources };
}

export async function readUniversalServersRaw(opts: UniversalConfigOptions = {}): Promise<McpServerConfigEntry[]> {
  const cfgPath = resolveUniversalServersPath(opts);
  if (!existsSync(cfgPath)) return [];
  try {
    const raw = await fs.readFile(cfgPath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedServersFile> | McpServerConfigEntry[];
    const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed.servers) ? parsed.servers : [];
    return list.map((item) => normalizeServerEntry(item, item.serverName || 'abap-adt'));
  } catch {
    return [];
  }
}

export async function writeUniversalServersRaw(
  servers: McpServerConfigEntry[],
  opts: UniversalConfigOptions = {},
): Promise<string> {
  const cfgPath = resolveUniversalServersPath(opts);
  await fs.mkdir(path.dirname(cfgPath), { recursive: true });
  if (existsSync(cfgPath)) {
    const bakPath = `${cfgPath}.bak`;
    await fs.copyFile(cfgPath, bakPath).catch(() => {});
  }
  const payload: PersistedServersFile = {
    version: 1,
    updatedAt: new Date().toISOString(),
    servers,
  };
  const tmpPath = `${cfgPath}.tmp-${process.pid}-${Date.now()}`;
  await fs.writeFile(tmpPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  await fs.rename(tmpPath, cfgPath);
  if (process.platform !== 'win32') {
    await fs.chmod(cfgPath, 0o600).catch(() => {});
  }
  return cfgPath;
}

/**
 * Ensures servers.json exists; on first launch without a servers.json file, automatically
 * imports detected SAP MCP servers from DSH / Antigravity / Cursor / Qoder / Claude (read-only).
 */
export async function ensureUniversalServersInitialized(
  opts: UniversalConfigOptions = {},
): Promise<{ servers: McpServerConfigEntry[]; autoImported: number; sources: DetectedSourceSummary[] }> {
  const cfgPath = resolveUniversalServersPath(opts);
  const scan = await scanLocalAgentSapServers({ preferSource: opts.preferSource });
  if (existsSync(cfgPath)) {
    const existing = await readUniversalServersRaw(opts);
    return { servers: existing, autoImported: 0, sources: scan.sources };
  }
  if (scan.entries.length > 0) {
    await writeUniversalServersRaw(scan.entries, opts);
    return { servers: scan.entries, autoImported: scan.entries.length, sources: scan.sources };
  }
  return { servers: [], autoImported: 0, sources: scan.sources };
}

function detectUniversalDefaults(servers: McpServerConfigEntry[]): McpConnectionsListResult['defaults'] {
  const home = os.homedir();
  const sample = servers.find((s) => s.vspBinaryPath || s.mirrorScriptPath);
  const candidateVspPaths = [
    sample?.vspBinaryPath,
    path.join(home, '.gemini', 'mcp-servers', process.platform === 'win32' ? 'vsp-windows-amd64.exe' : 'vsp'),
    path.join(home, '.dsh', 'mcp-servers', 'vsp.exe'),
    'D:\\AI\\abap-adt\\vsp.exe',
  ].filter((p): p is string => Boolean(p));

  const candidateMirrorPaths = [
    sample?.mirrorScriptPath,
    path.join(home, '.gemini', 'mcp-servers', 'vsp-mcp-shim.mjs'),
    path.join(home, '.dsh', 'mcp-servers', 'sap-mcp-mirror.mjs'),
  ].filter((p): p is string => Boolean(p));

  const vspBinaryPath = candidateVspPaths.find((p) => existsSync(p)) || candidateVspPaths[0] || 'vsp';
  const mirrorScriptPath = candidateMirrorPaths.find((p) => existsSync(p)) || '';
  const cwd = sample?.cwd || path.dirname(vspBinaryPath) || home;

  return {
    nodePath: process.execPath,
    vspBinaryPath,
    mirrorScriptPath,
    cwd,
    mirrorAvailable: Boolean(mirrorScriptPath && existsSync(mirrorScriptPath)),
    vspAvailable: existsSync(vspBinaryPath),
  };
}

function maskEntryForClient(
  entry: McpServerConfigEntry,
  liveSet: Set<string>,
): McpServerConfigEntry {
  const maskedEnv: Record<string, string> = {};
  for (const [k, v] of Object.entries(entry.env)) {
    maskedEnv[k] = /PASS|SECRET|TOKEN/i.test(k) && v ? '********' : v;
  }
  return {
    ...entry,
    env: maskedEnv,
    hasPassword: Boolean(entry.env.SAP_PASSWORD),
    liveConnected: !entry.disabled && liveSet.has(entry.serverName),
  };
}

export async function listUniversalConnections(
  store: SessionStore,
  opts: UniversalConfigOptions = {},
  connectedNames: string[] = [],
): Promise<McpConnectionsListResult> {
  const cfgPath = resolveUniversalServersPath(opts);
  const rawList = await readUniversalServersRaw(opts);
  const liveSet = new Set<string>([...store.getDetectedServers(), ...connectedNames]);
  const defaults = detectUniversalDefaults(rawList);

  return {
    profileName: 'universal',
    configPath: cfgPath,
    configExists: existsSync(cfgPath),
    defaults,
    servers: rawList.map((e) => maskEntryForClient(e, liveSet)),
  };
}

export async function upsertUniversalConnection(
  store: SessionStore,
  input: McpServerUpsertInput,
  opts: UniversalConfigOptions = {},
  connectedNames: string[] = [],
): Promise<{ list: McpConnectionsListResult; rawServers: McpServerConfigEntry[] }> {
  const serverName = String(input.serverName ?? '').trim();
  if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
    throw new Error('服务器标识仅允许字母、数字、点、横杠或下划线（如 abap-adt-dev）');
  }
  const sapUrl = String(input.sapUrl ?? '').trim().replace(/\/+$/, '');
  if (!sapUrl || !/^https?:\/\/\S+$/i.test(sapUrl)) {
    throw new Error('请输入有效的 SAP_URL（如 https://10.x.x.x:44300）');
  }
  const sapUser = String(input.sapUser ?? '').trim();
  if (!sapUser) throw new Error('请输入 SAP 登录用户名（SAP_USER）');
  const sapClient = String(input.sapClient ?? '').trim();
  if (!sapClient || !/^\d{3}$/.test(sapClient)) {
    throw new Error('SAP Client 须为 3 位数字（如 100 / 200 / 800）');
  }

  const rawList = await readUniversalServersRaw(opts);
  const matchKey = (input.originalId || input.id || '').trim();
  const existingIdx = rawList.findIndex(
    (e) =>
      (matchKey && (e.id === matchKey || e.serverName === matchKey)) ||
      (!matchKey && e.serverName === serverName),
  );
  const existing = existingIdx >= 0 ? rawList[existingIdx] : undefined;

  if (existingIdx < 0 && rawList.some((e) => e.serverName === serverName)) {
    throw new Error(`已存在同名连接标识：${serverName}`);
  }

  const defaults = detectUniversalDefaults(rawList);
  const baseEnv: Record<string, string> = { ...(existing?.env ?? {}) };
  baseEnv.SAP_URL = sapUrl;
  baseEnv.SAP_USER = sapUser;
  baseEnv.SAP_CLIENT = sapClient;
  baseEnv.SAP_LANGUAGE = (input.sapLanguage ?? existing?.sapLanguage ?? 'ZH').trim().toUpperCase() || 'ZH';
  baseEnv.SAP_INSECURE = (input.sapInsecure ?? existing?.sapInsecure ?? true) ? 'true' : 'false';
  baseEnv.SAP_MODE = (input.sapMode ?? existing?.sapMode ?? 'hyperfocused') as string;
  baseEnv.SAP_ENABLE_TRANSPORTS = (input.sapEnableTransports ?? existing?.sapEnableTransports ?? false) ? 'true' : 'false';
  baseEnv.SAP_ALLOW_TRANSPORTABLE_EDITS = (input.sapAllowTransportableEdits ?? existing?.sapAllowTransportableEdits ?? false)
    ? 'true'
    : 'false';

  const pkg = (input.sapAllowedPackages ?? existing?.sapAllowedPackages ?? '').trim();
  if (pkg) baseEnv.SAP_ALLOWED_PACKAGES = pkg;
  else delete baseEnv.SAP_ALLOWED_PACKAGES;

  if (typeof input.sapPassword === 'string' && input.sapPassword.length > 0 && input.sapPassword !== '********') {
    baseEnv.SAP_PASSWORD = input.sapPassword;
  } else if (!baseEnv.SAP_PASSWORD) {
    throw new Error('新建连接必须填写 SAP 登录密码（SAP_PASSWORD）');
  }

  const useMirror = input.useMirror ?? existing?.useMirror ?? defaults.mirrorAvailable;
  const vspPath = (input.vspBinaryPath || existing?.vspBinaryPath || defaults.vspBinaryPath).trim();
  const mirrorPath = (input.mirrorScriptPath || existing?.mirrorScriptPath || defaults.mirrorScriptPath).trim();
  const cliReadOnly = Boolean(input.cliReadOnly ?? existing?.cliReadOnly ?? false);
  const cliBlockFreeSql = Boolean(input.cliBlockFreeSql ?? existing?.cliBlockFreeSql ?? false);

  const finalArgs: string[] = [];
  let finalCommand: string;
  if (useMirror && mirrorPath) {
    finalCommand = (input.command || defaults.nodePath).trim();
    finalArgs.push(mirrorPath, vspPath);
  } else {
    finalCommand = (input.command && !/node(\.exe)?$/i.test(input.command) ? input.command : vspPath).trim();
  }
  if (cliReadOnly) finalArgs.push('--read-only');
  if (cliBlockFreeSql) finalArgs.push('--block-free-sql');

  const nextEntry = normalizeServerEntry(
    {
      id: (input.id || existing?.id || `mcp-${serverName}`).trim(),
      serverName,
      disabled: Boolean(input.disabled),
      transport: 'stdio',
      command: finalCommand,
      args: finalArgs,
      cwd: (input.cwd || existing?.cwd || defaults.cwd).trim(),
      toolCallTimeoutMs: input.toolCallTimeoutMs ?? existing?.toolCallTimeoutMs ?? 600_000,
      env: baseEnv,
    },
    serverName,
  );

  const nextServers = [...rawList];
  if (existingIdx >= 0) {
    nextServers[existingIdx] = nextEntry;
  } else {
    nextServers.push(nextEntry);
  }

  await writeUniversalServersRaw(nextServers, opts);
  const list = await listUniversalConnections(store, opts, connectedNames);
  return { list, rawServers: nextServers };
}

export async function toggleUniversalConnection(
  store: SessionStore,
  id: string,
  disabled: boolean,
  opts: UniversalConfigOptions = {},
  connectedNames: string[] = [],
): Promise<{ list: McpConnectionsListResult; rawServers: McpServerConfigEntry[] }> {
  const rawList = await readUniversalServersRaw(opts);
  const idx = rawList.findIndex((e) => e.id === id || e.serverName === id);
  if (idx < 0) throw new Error(`未找到连接配置：${id}`);
  const nextServers = rawList.map((e, i) => (i === idx ? { ...e, disabled } : e));
  await writeUniversalServersRaw(nextServers, opts);
  const list = await listUniversalConnections(store, opts, connectedNames);
  return { list, rawServers: nextServers };
}

export async function deleteUniversalConnection(
  store: SessionStore,
  id: string,
  opts: UniversalConfigOptions = {},
  connectedNames: string[] = [],
): Promise<{ list: McpConnectionsListResult; rawServers: McpServerConfigEntry[] }> {
  const rawList = await readUniversalServersRaw(opts);
  const nextServers = rawList.filter((e) => e.id !== id && e.serverName !== id);
  if (nextServers.length === rawList.length) {
    throw new Error(`未找到连接配置：${id}`);
  }
  await writeUniversalServersRaw(nextServers, opts);
  const list = await listUniversalConnections(store, opts, connectedNames);
  return { list, rawServers: nextServers };
}

export async function importDetectedServersIntoUniversal(
  store: SessionStore,
  opts: UniversalConfigOptions = {},
  connectedNames: string[] = [],
): Promise<{ result: McpConnectionsImportResult; rawServers: McpServerConfigEntry[] }> {
  const existing = await readUniversalServersRaw(opts);
  const existingNames = new Set(existing.map((e) => e.serverName));
  const scan = await scanLocalAgentSapServers();

  let imported = 0;
  let skipped = 0;
  const merged = [...existing];
  for (const cand of scan.entries) {
    if (existingNames.has(cand.serverName)) {
      skipped++;
      continue;
    }
    existingNames.add(cand.serverName);
    merged.push(cand);
    imported++;
  }

  if (imported > 0) {
    await writeUniversalServersRaw(merged, opts);
  }
  const list = await listUniversalConnections(store, opts, connectedNames);
  return {
    result: {
      imported,
      skipped,
      sources: scan.sources.map((s) => `${s.source} (${s.count})`),
      list,
    },
    rawServers: merged,
  };
}

export async function testUniversalConnectionReachability(
  input: {
    id?: string;
    serverName?: string;
    sapUrl?: string;
    sapUser?: string;
    sapClient?: string;
    sapLanguage?: string;
    sapPassword?: string;
    sapInsecure?: boolean;
  },
  opts: UniversalConfigOptions = {},
): Promise<McpConnectionTestResult> {
  const rawList = await readUniversalServersRaw(opts);
  const stored = rawList.find(
    (e) =>
      (input.id && e.id === input.id) ||
      (input.serverName && e.serverName === input.serverName),
  );
  const effectivePassword =
    input.sapPassword && input.sapPassword.length > 0 && input.sapPassword !== '********'
      ? input.sapPassword
      : stored?.env.SAP_PASSWORD ?? '';

  return testSapConnectionReachability(
    {
      sapUrl: input.sapUrl || stored?.sapUrl,
      sapUser: input.sapUser || stored?.sapUser,
      sapClient: input.sapClient || stored?.sapClient,
      sapLanguage: input.sapLanguage || stored?.sapLanguage,
      sapPassword: effectivePassword,
      sapInsecure: input.sapInsecure ?? stored?.sapInsecure ?? true,
    },
    { dshHomeDir: resolveSapLensHomeDir(opts.homeDir), configPath: path.join(resolveSapLensHomeDir(opts.homeDir), '__unused__') },
  );
}

/**
 * Generates ready-to-paste MCP Proxy configuration JSON snippets for Qoder, Cursor,
 * Claude Code, VS Code, Antigravity, and Windsurf.
 */
export function buildAgentMcpSnippets(
  servers: McpServerConfigEntry[],
  cliEntryPath: string,
): AgentMcpSnippet[] {
  const enabled = servers.filter((s) => !s.disabled);
  const sampleServer = enabled[0]?.serverName || 'abap-adt-dev';
  const nodeExec = process.execPath;
  const resolvedCli = path.resolve(cliEntryPath);

  const makeEntry = (args: string[], includeType = false) => ({
    ...(includeType ? { type: 'stdio' } : {}),
    command: nodeExec,
    args: [resolvedCli, ...args],
  });

  const buildStandardPair = (clientId: string) => {
    const perServer: Record<string, unknown> = {};
    for (const srv of enabled.length > 0 ? enabled : [{ serverName: sampleServer }]) {
      perServer[srv.serverName] = makeEntry(['proxy', '--server', srv.serverName, '--client', clientId]);
    }
    const hub = {
      'sap-lens': makeEntry(['proxy', '--all', '--with-lens-tools', '--client', clientId]),
    };
    return {
      singleServerJson: JSON.stringify({ mcpServers: perServer }, null, 2),
      hubJson: JSON.stringify({ mcpServers: hub }, null, 2),
    };
  };

  const buildVsCodePair = () => {
    const perServer: Record<string, unknown> = {};
    for (const srv of enabled.length > 0 ? enabled : [{ serverName: sampleServer }]) {
      perServer[srv.serverName] = makeEntry(['proxy', '--server', srv.serverName, '--client', 'vscode'], true);
    }
    const hub = {
      'sap-lens': makeEntry(['proxy', '--all', '--with-lens-tools', '--client', 'vscode'], true),
    };
    return {
      singleServerJson: JSON.stringify({ servers: perServer }, null, 2),
      hubJson: JSON.stringify({ servers: hub }, null, 2),
    };
  };

  const qoder = buildStandardPair('qoder');
  const cursor = buildStandardPair('cursor');
  const claude = buildStandardPair('claude');
  const antigravity = buildStandardPair('antigravity');
  const windsurf = buildStandardPair('windsurf');
  const vscode = buildVsCodePair();

  return [
    {
      agentId: 'qoder',
      agentLabel: 'Qoder',
      configPathHint: 'Qoder 设置 -> MCP -> 添加 / 导入 JSON',
      ...qoder,
    },
    {
      agentId: 'cursor',
      agentLabel: 'Cursor',
      configPathHint: '~/.cursor/mcp.json',
      ...cursor,
    },
    {
      agentId: 'claude',
      agentLabel: 'Claude Code',
      configPathHint: '~/.claude.json 或项目根目录 .mcp.json',
      ...claude,
    },
    {
      agentId: 'vscode',
      agentLabel: 'VS Code',
      configPathHint: '.vscode/mcp.json 或用户 mcp.json',
      ...vscode,
    },
    {
      agentId: 'antigravity',
      agentLabel: 'Antigravity',
      configPathHint: '~/.gemini/antigravity/mcp_config.json',
      ...antigravity,
    },
    {
      agentId: 'windsurf',
      agentLabel: 'Windsurf',
      configPathHint: '~/.codeium/windsurf/mcp_config.json',
      ...windsurf,
    },
  ];
}
