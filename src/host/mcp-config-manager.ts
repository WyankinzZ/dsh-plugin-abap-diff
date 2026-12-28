import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import type {
  McpConnectionsListResult,
  McpConnectionTestResult,
  McpServerConfigEntry,
  McpServerUpsertInput,
} from '../shared/types.ts';
import type { SessionStore } from './session-store.ts';

const SAFE_SERVER_RE = /^[A-Za-z0-9_.-]+$/;
const SAFE_ID_RE = /^[A-Za-z0-9_.-]+$/;
const MCP_CLIENT_PACKAGE = '@deepseek-ai/dsh-mcp-client';

export interface McpConfigManagerOptions {
  dshHomeDir: string;
  configPath?: string;
  profileName?: string;
}

interface ParsedBlock {
  startLine: number;
  endLine: number;
  itemIndent: number;
  isMcpClient: boolean;
  entry: McpServerConfigEntry;
}

function unquoteYamlScalar(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  if (s.startsWith("'") && s.endsWith("'") && s.length >= 2) {
    return s.slice(1, -1).replace(/''/g, "'");
  }
  if (s.startsWith('"') && s.endsWith('"') && s.length >= 2) {
    try {
      return JSON.parse(s);
    } catch {
      return s.slice(1, -1);
    }
  }
  // Strip inline comment only when unquoted and preceded by space
  const commentIdx = s.search(/\s+#/);
  return commentIdx >= 0 ? s.slice(0, commentIdx).trim() : s;
}

function yamlSingleQuote(value: string): string {
  return `'${String(value ?? '').replace(/'/g, "''")}'`;
}

function extractEntryFromLines(lines: string[], itemIndent: number): { isMcpClient: boolean; entry: McpServerConfigEntry } {
  let id = '';
  let name = '';
  let disabled: boolean | undefined;
  let serverName = '';
  let transport = 'stdio';
  let command = '';
  const args: string[] = [];
  let cwd = '';
  let toolCallTimeoutMs: number | undefined;
  let reconnectEnabled: boolean | undefined;
  let reconnectMaxAttempts: number | undefined;
  const env: Record<string, string> = {};

  let section: 'root' | 'config' | 'args' | 'reconnect' | 'env' = 'root';
  let configIndent = -1;
  let subKeyIndent = 999;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const indent = rawLine.length - rawLine.trimStart().length;

    if (i === 0 && trimmed.startsWith('-')) {
      const rest = trimmed.slice(1).trim();
      const kv = /^([A-Za-z0-9_.-]+)\s*:\s*(.*)$/.exec(rest);
      if (kv) {
        const k = kv[1];
        const v = unquoteYamlScalar(kv[2]);
        if (k === 'id') id = v;
        else if (k === 'name') name = v;
      }
      continue;
    }

    if (section === 'args' && trimmed.startsWith('- ') && indent >= subKeyIndent) {
      args.push(unquoteYamlScalar(trimmed.slice(2)));
      continue;
    }

    if (!trimmed.startsWith('-')) {
      if (indent <= itemIndent + 2 && (configIndent < 0 || indent <= configIndent)) {
        section = 'root';
      } else if (section !== 'root' && indent <= subKeyIndent) {
        section = 'config';
      }
    }

    const kv = /^([A-Za-z0-9_.-]+)\s*:\s*(.*)$/.exec(trimmed);
    if (!kv) continue;
    const key = kv[1];
    const valRaw = kv[2];
    const val = unquoteYamlScalar(valRaw);

    if (section === 'root') {
      if (key === 'id') id = val;
      else if (key === 'name') name = val;
      else if (key === 'disabled') disabled = val.toLowerCase() === 'true';
      else if (key === 'config') {
        section = 'config';
        configIndent = indent;
        subKeyIndent = 999;
      }
      continue;
    }

    if (section === 'config') {
      if (key === 'serverName') serverName = val;
      else if (key === 'transport') transport = val || 'stdio';
      else if (key === 'command') command = val;
      else if (key === 'cwd') cwd = val;
      else if (key === 'toolCallTimeoutMs') {
        const n = Number.parseInt(val, 10);
        if (Number.isFinite(n) && n > 0) toolCallTimeoutMs = n;
      } else if (key === 'args') {
        section = 'args';
        subKeyIndent = indent;
        if (valRaw.trim().startsWith('[') && valRaw.trim().endsWith(']')) {
          try {
            const arr = JSON.parse(valRaw.trim().replace(/'/g, '"'));
            if (Array.isArray(arr)) {
              for (const a of arr) args.push(String(a));
            }
          } catch {
            // ignore inline array fallback
          }
        }
      } else if (key === 'reconnect') {
        section = 'reconnect';
        subKeyIndent = indent;
      } else if (key === 'env') {
        section = 'env';
        subKeyIndent = indent;
      }
      continue;
    }

    if (section === 'reconnect') {
      if (key === 'enabled') reconnectEnabled = val.toLowerCase() === 'true';
      else if (key === 'maxAttempts') {
        const n = Number.parseInt(val, 10);
        if (Number.isFinite(n) && n > 0) reconnectMaxAttempts = n;
      }
      continue;
    }

    if (section === 'env') {
      env[key] = val;
    }
  }

  const isMcpClient =
    name === MCP_CLIENT_PACKAGE ||
    (Boolean(serverName) && Boolean(command || env.SAP_URL));

  const mirrorArg = args.find((a) => /sap-mcp-mirror\.mjs$/i.test(a));
  const vspArg =
    args.find((a) => /vsp[^\\/]*\.exe$/i.test(a) || (!a.startsWith('-') && a !== mirrorArg)) ||
    (/vsp[^\\/]*\.exe$/i.test(command) ? command : undefined);

  const entry: McpServerConfigEntry = {
    id: id || `mcp-${serverName || 'sap'}`,
    serverName: serverName || id.replace(/^mcp-/, ''),
    ...(disabled !== undefined ? { disabled } : {}),
    transport,
    command,
    args,
    ...(cwd ? { cwd } : {}),
    ...(toolCallTimeoutMs !== undefined ? { toolCallTimeoutMs } : {}),
    ...(reconnectEnabled !== undefined ? { reconnectEnabled } : {}),
    ...(reconnectMaxAttempts !== undefined ? { reconnectMaxAttempts } : {}),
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

  return { isMcpClient, entry };
}

export function parseCordisPatchMcpBlocks(content: string): {
  lines: string[];
  blocks: ParsedBlock[];
  insertLineIndex: number;
  defaultItemIndent: number;
} {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: ParsedBlock[] = [];
  let insertLineIndex = -1;
  let activeInsertIndent = -1;

  // First pass: find list items starting with `- id:` at top-level or inside `- insert:`
  const starts: Array<{ lineIdx: number; indent: number }> = [];
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const indent = raw.length - raw.trimStart().length;

    if (indent === 0 && /^-\s+insert\s*:/.test(trimmed)) {
      insertLineIndex = i;
      activeInsertIndent = 0;
      continue;
    }

    if (activeInsertIndent >= 0 && indent === 0 && /^-\s+(?!insert\s*:)/.test(trimmed)) {
      activeInsertIndent = -1;
    }

    if (/^-\s+(?:id|name)\s*:/.test(trimmed)) {
      if (indent === 0 || (activeInsertIndent >= 0 && indent > activeInsertIndent)) {
        starts.push({ lineIdx: i, indent });
      }
    }
  }

  for (let sIdx = 0; sIdx < starts.length; sIdx++) {
    const cur = starts[sIdx];
    let endLine = lines.length;
    for (let j = cur.lineIdx + 1; j < lines.length; j++) {
      const raw = lines[j];
      const trimmed = raw.trim();
      if (!trimmed) continue;
      if (trimmed.startsWith('#')) {
        // Stop before a trailing comment that sits at or shallower than itemIndent
        const cIndent = raw.length - raw.trimStart().length;
        if (cIndent <= cur.indent) {
          endLine = j;
          break;
        }
        continue;
      }
      const indent = raw.length - raw.trimStart().length;
      if (indent < cur.indent || (indent === cur.indent && trimmed.startsWith('-'))) {
        endLine = j;
        break;
      }
    }
    // Trim trailing blank lines from the block
    while (endLine > cur.lineIdx + 1 && !lines[endLine - 1].trim()) {
      endLine -= 1;
    }
    const { isMcpClient, entry } = extractEntryFromLines(lines.slice(cur.lineIdx, endLine), cur.indent);
    if (isMcpClient) {
      blocks.push({
        startLine: cur.lineIdx,
        endLine,
        itemIndent: cur.indent,
        isMcpClient,
        entry,
      });
    }
  }

  const lastMcpBlock = blocks[blocks.length - 1];
  const defaultItemIndent = lastMcpBlock ? lastMcpBlock.itemIndent : insertLineIndex >= 0 ? 4 : 4;
  return { lines, blocks, insertLineIndex, defaultItemIndent };
}

function serializeMcpEntry(
  entry: {
    id: string;
    serverName: string;
    disabled?: boolean;
    command: string;
    args: string[];
    cwd?: string;
    toolCallTimeoutMs?: number;
    reconnectEnabled?: boolean;
    reconnectMaxAttempts?: number;
    env: Record<string, string>;
  },
  indent: number,
): string[] {
  const p = ' '.repeat(indent);
  const p2 = ' '.repeat(indent + 2);
  const p4 = ' '.repeat(indent + 4);
  const p6 = ' '.repeat(indent + 6);
  const out: string[] = [];

  out.push(`${p}- id: ${entry.id}`);
  out.push(`${p2}name: ${yamlSingleQuote(MCP_CLIENT_PACKAGE)}`);
  if (entry.disabled) {
    out.push(`${p2}disabled: true`);
  }
  out.push(`${p2}config:`);
  out.push(`${p4}serverName: ${entry.serverName}`);
  out.push(`${p4}transport: stdio`);
  out.push(`${p4}command: ${entry.command}`);
  if (entry.args.length > 0) {
    out.push(`${p4}args:`);
    for (const a of entry.args) {
      out.push(`${p6}- ${a}`);
    }
  } else {
    out.push(`${p4}args: []`);
  }
  if (entry.cwd) {
    out.push(`${p4}cwd: ${entry.cwd}`);
  }
  out.push(`${p4}toolCallTimeoutMs: ${entry.toolCallTimeoutMs ?? 600000}`);
  out.push(`${p4}reconnect:`);
  out.push(`${p6}enabled: ${entry.reconnectEnabled !== false ? 'true' : 'false'}`);
  out.push(`${p6}maxAttempts: ${entry.reconnectMaxAttempts ?? 30}`);
  out.push(`${p4}env:`);
  for (const [k, v] of Object.entries(entry.env)) {
    out.push(`${p6}${k}: ${yamlSingleQuote(v)}`);
  }
  return out;
}

function sanitizeEntryForClient(entry: McpServerConfigEntry, liveServers: Set<string>): McpServerConfigEntry {
  const { SAP_PASSWORD: _omit, ...safeEnv } = entry.env;
  return {
    ...entry,
    env: safeEnv,
    liveConnected: liveServers.has(entry.serverName),
  };
}

export function resolveCordisPatchPath(opts: McpConfigManagerOptions): { profileName: string; configPath: string } {
  if (opts.configPath) {
    return { profileName: opts.profileName || 'custom', configPath: opts.configPath };
  }
  const envCfg = process.env.DSH_CONFIG_PATH || process.env.CORDIS_CONFIG;
  if (envCfg && envCfg.trim()) {
    return { profileName: opts.profileName || 'active', configPath: path.resolve(envCfg.trim()) };
  }
  const profileName = (opts.profileName || process.env.DSH_PROFILE || 'desktop').trim() || 'desktop';
  const candidate = path.join(opts.dshHomeDir, 'profiles', profileName, 'cordis.patch.yml');
  return { profileName, configPath: candidate };
}

function resolveDefaultPaths(
  dshHomeDir: string,
  existing: McpServerConfigEntry[],
): McpConnectionsListResult['defaults'] {
  const existingNode = existing.find((s) => /node(\.exe)?$/i.test(s.command))?.command;
  const existingMirror = existing.find((s) => s.mirrorScriptPath)?.mirrorScriptPath;
  const existingVsp = existing.find((s) => s.vspBinaryPath)?.vspBinaryPath;
  const existingCwd = existing.find((s) => s.cwd)?.cwd;

  const defaultMirror = existingMirror || path.join(dshHomeDir, 'mcp-servers', 'sap-mcp-mirror.mjs');
  const defaultVsp =
    existingVsp ||
    path.join(os.homedir(), '.gemini', 'mcp-servers', process.platform === 'win32' ? 'vsp-windows-amd64.exe' : 'vsp');
  const defaultNode = existingNode || process.execPath;
  const defaultCwd = existingCwd || path.join(dshHomeDir, 'workspace');

  return {
    nodePath: defaultNode,
    vspBinaryPath: defaultVsp,
    mirrorScriptPath: defaultMirror,
    cwd: defaultCwd,
    mirrorAvailable: existsSync(defaultMirror),
    vspAvailable: existsSync(defaultVsp),
  };
}

async function backupAndWriteAtomic(filePath: string, content: string): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  if (existsSync(filePath)) {
    const bakPath = `${filePath}.bak-lens`;
    if (!existsSync(bakPath)) {
      await fs.copyFile(filePath, bakPath).catch(() => {});
    }
  }
  const tmpPath = `${filePath}.${Date.now()}.tmp`;
  await fs.writeFile(tmpPath, content, 'utf8');
  await fs.rename(tmpPath, filePath);
}

export async function listMcpConnections(
  store: SessionStore,
  opts: McpConfigManagerOptions,
): Promise<McpConnectionsListResult> {
  const { profileName, configPath } = resolveCordisPatchPath(opts);
  const configExists = existsSync(configPath);
  const raw = configExists ? await fs.readFile(configPath, 'utf8') : '[]\n';
  const parsed = parseCordisPatchMcpBlocks(raw);
  const state = await store.getStateSummary();
  const liveSet = new Set(state.serversDetected);

  const rawEntries = parsed.blocks.map((b) => b.entry);
  return {
    profileName,
    configPath,
    configExists,
    defaults: resolveDefaultPaths(opts.dshHomeDir, rawEntries),
    servers: rawEntries.map((e) => sanitizeEntryForClient(e, liveSet)),
  };
}

export async function upsertMcpConnection(
  store: SessionStore,
  input: McpServerUpsertInput,
  opts: McpConfigManagerOptions,
): Promise<McpConnectionsListResult> {
  const serverName = String(input.serverName ?? '').trim();
  if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
    throw new Error('serverName 不合法，仅允许字母、数字、下划线或短横线');
  }
  const sapUrl = String(input.sapUrl ?? '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\/\S+$/i.test(sapUrl)) {
    throw new Error('SAP 连接地址（SAP_URL）必须以 http:// 或 https:// 开头');
  }
  const sapUser = String(input.sapUser ?? '').trim();
  const sapClient = String(input.sapClient ?? '').trim();
  if (!sapUser || !sapClient) {
    throw new Error('SAP 用户名（SAP_USER）与客户端（SAP_CLIENT）不能为空');
  }

  const { configPath } = resolveCordisPatchPath(opts);
  const raw = existsSync(configPath) ? await fs.readFile(configPath, 'utf8') : '[]\n';
  const parsed = parseCordisPatchMcpBlocks(raw);
  const rawEntries = parsed.blocks.map((b) => b.entry);
  const defaults = resolveDefaultPaths(opts.dshHomeDir, rawEntries);

  const lookupId = (input.originalId || input.id || '').trim();
  const existingBlock = parsed.blocks.find(
    (b) => (lookupId && b.entry.id === lookupId) || b.entry.serverName === serverName,
  );
  const targetId = (input.id || existingBlock?.entry.id || `mcp-${serverName}`).trim();
  if (!SAFE_ID_RE.test(targetId)) {
    throw new Error('连接 ID 仅允许字母、数字、下划线或短横线');
  }

  const conflictBlock = parsed.blocks.find(
    (b) =>
      b !== existingBlock &&
      (b.entry.id === targetId || b.entry.serverName === serverName),
  );
  if (conflictBlock) {
    throw new Error(`已存在同名的连接（${conflictBlock.entry.serverName}）`);
  }

  const passwordToSave =
    input.sapPassword && input.sapPassword.length > 0
      ? input.sapPassword
      : existingBlock?.entry.env.SAP_PASSWORD ?? '';
  if (!passwordToSave) {
    throw new Error('新建连接时必须填写 SAP 登录密码（SAP_PASSWORD）');
  }

  const useMirror = input.useMirror !== undefined ? input.useMirror : Boolean(existingBlock?.entry.useMirror ?? defaults.mirrorAvailable);
  const vspBinary = (input.vspBinaryPath || existingBlock?.entry.vspBinaryPath || defaults.vspBinaryPath).trim();
  const mirrorScript = (input.mirrorScriptPath || existingBlock?.entry.mirrorScriptPath || defaults.mirrorScriptPath).trim();
  const nodeBin = (input.command || existingBlock?.entry.command || defaults.nodePath).trim();

  const cliFlags: string[] = [];
  if (input.cliReadOnly) cliFlags.push('--read-only');
  if (input.cliBlockFreeSql) cliFlags.push('--block-free-sql');

  const finalCommand = useMirror ? nodeBin : vspBinary;
  const finalArgs = useMirror ? [mirrorScript, vspBinary, ...cliFlags] : [...cliFlags];
  const finalCwd = (input.cwd ?? existingBlock?.entry.cwd ?? defaults.cwd).trim() || undefined;

  const baseEnv = { ...(existingBlock?.entry.env ?? {}) };
  baseEnv.SAP_URL = sapUrl;
  baseEnv.SAP_USER = sapUser;
  baseEnv.SAP_CLIENT = sapClient;
  baseEnv.SAP_LANGUAGE = (input.sapLanguage || existingBlock?.entry.sapLanguage || 'ZH').trim().toUpperCase();
  baseEnv.SAP_INSECURE = input.sapInsecure === false ? 'false' : 'true';
  baseEnv.SAP_PASSWORD = passwordToSave;
  baseEnv.SAP_ENABLE_TRANSPORTS = input.sapEnableTransports ? 'true' : 'false';
  baseEnv.SAP_ALLOW_TRANSPORTABLE_EDITS = input.sapAllowTransportableEdits ? 'true' : 'false';
  if (input.sapAllowedPackages !== undefined) {
    const pkgClean = input.sapAllowedPackages.trim();
    if (pkgClean) baseEnv.SAP_ALLOWED_PACKAGES = pkgClean;
    else delete baseEnv.SAP_ALLOWED_PACKAGES;
  } else if (!baseEnv.SAP_ALLOWED_PACKAGES) {
    baseEnv.SAP_ALLOWED_PACKAGES = 'Z*,$*';
  }
  baseEnv.SAP_MODE = input.sapMode === 'expert' ? 'expert' : 'hyperfocused';
  baseEnv.SAP_SERVER_TAG = serverName;

  const nextLines = [...parsed.lines];
  if (existingBlock) {
    const blockLines = serializeMcpEntry(
      {
        id: targetId,
        serverName,
        disabled: input.disabled ?? existingBlock.entry.disabled,
        command: finalCommand,
        args: finalArgs,
        cwd: finalCwd,
        toolCallTimeoutMs: input.toolCallTimeoutMs ?? existingBlock.entry.toolCallTimeoutMs ?? 600000,
        reconnectEnabled: existingBlock.entry.reconnectEnabled,
        reconnectMaxAttempts: existingBlock.entry.reconnectMaxAttempts,
        env: baseEnv,
      },
      existingBlock.itemIndent,
    );
    nextLines.splice(
      existingBlock.startLine,
      existingBlock.endLine - existingBlock.startLine,
      ...blockLines,
    );
  } else if (parsed.blocks.length > 0 || parsed.insertLineIndex >= 0) {
    const indent = parsed.defaultItemIndent;
    const blockLines = serializeMcpEntry(
      {
        id: targetId,
        serverName,
        disabled: Boolean(input.disabled),
        command: finalCommand,
        args: finalArgs,
        cwd: finalCwd,
        toolCallTimeoutMs: input.toolCallTimeoutMs ?? 600000,
        env: baseEnv,
      },
      indent,
    );
    const anchorLine =
      parsed.blocks.length > 0
        ? parsed.blocks[parsed.blocks.length - 1].endLine
        : parsed.insertLineIndex + 1;
    nextLines.splice(anchorLine, 0, '', ...blockLines);
  } else {
    // No `- insert:` section exists yet (e.g. empty `[]` cordis.patch.yml)
    if (nextLines.length === 1 && nextLines[0].trim() === '[]') {
      nextLines.length = 0;
    } else if (nextLines.length > 0 && nextLines[nextLines.length - 1].trim() === '[]') {
      nextLines.pop();
    }
    const blockLines = serializeMcpEntry(
      {
        id: targetId,
        serverName,
        disabled: Boolean(input.disabled),
        command: finalCommand,
        args: finalArgs,
        cwd: finalCwd,
        toolCallTimeoutMs: input.toolCallTimeoutMs ?? 600000,
        env: baseEnv,
      },
      4,
    );
    nextLines.push('# ===== SAP ABAP ADT MCP servers =====', '- insert:', ...blockLines, '');
  }

  await backupAndWriteAtomic(configPath, `${nextLines.join('\n').replace(/\n*$/, '\n')}`);
  return listMcpConnections(store, opts);
}

export async function toggleMcpConnectionDisabled(
  store: SessionStore,
  id: string,
  disabled: boolean,
  opts: McpConfigManagerOptions,
): Promise<McpConnectionsListResult> {
  const { configPath } = resolveCordisPatchPath(opts);
  if (!existsSync(configPath)) {
    throw new Error('未找到 cordis.patch.yml 配置文件');
  }
  const raw = await fs.readFile(configPath, 'utf8');
  const parsed = parseCordisPatchMcpBlocks(raw);
  const block = parsed.blocks.find((b) => b.entry.id === id || b.entry.serverName === id);
  if (!block) {
    throw new Error(`未找到连接配置：${id}`);
  }
  const blockLines = serializeMcpEntry(
    {
      id: block.entry.id,
      serverName: block.entry.serverName,
      disabled,
      command: block.entry.command,
      args: block.entry.args,
      cwd: block.entry.cwd,
      toolCallTimeoutMs: block.entry.toolCallTimeoutMs,
      reconnectEnabled: block.entry.reconnectEnabled,
      reconnectMaxAttempts: block.entry.reconnectMaxAttempts,
      env: block.entry.env,
    },
    block.itemIndent,
  );
  const nextLines = [...parsed.lines];
  nextLines.splice(block.startLine, block.endLine - block.startLine, ...blockLines);
  await backupAndWriteAtomic(configPath, `${nextLines.join('\n').replace(/\n*$/, '\n')}`);
  return listMcpConnections(store, opts);
}

export async function deleteMcpConnection(
  store: SessionStore,
  id: string,
  opts: McpConfigManagerOptions,
): Promise<McpConnectionsListResult> {
  const { configPath } = resolveCordisPatchPath(opts);
  if (!existsSync(configPath)) {
    throw new Error('未找到 cordis.patch.yml 配置文件');
  }
  const raw = await fs.readFile(configPath, 'utf8');
  const parsed = parseCordisPatchMcpBlocks(raw);
  const block = parsed.blocks.find((b) => b.entry.id === id || b.entry.serverName === id);
  if (!block) {
    throw new Error(`未找到连接配置：${id}`);
  }
  const nextLines = [...parsed.lines];
  let removeStart = block.startLine;
  while (removeStart > 0 && !nextLines[removeStart - 1].trim()) {
    removeStart -= 1;
  }
  nextLines.splice(removeStart, block.endLine - removeStart);
  await backupAndWriteAtomic(configPath, `${nextLines.join('\n').replace(/\n*$/, '\n')}`);
  return listMcpConnections(store, opts);
}

export async function testSapConnectionReachability(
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
  opts: McpConfigManagerOptions,
): Promise<McpConnectionTestResult> {
  const { configPath } = resolveCordisPatchPath(opts);
  let stored: McpServerConfigEntry | undefined;
  if (existsSync(configPath) && (input.id || input.serverName)) {
    const raw = await fs.readFile(configPath, 'utf8');
    const parsed = parseCordisPatchMcpBlocks(raw);
    stored = parsed.blocks.find(
      (b) =>
        (input.id && b.entry.id === input.id) ||
        (input.serverName && b.entry.serverName === input.serverName),
    )?.entry;
  }

  const sapUrl = (input.sapUrl || stored?.sapUrl || '').trim().replace(/\/+$/, '');
  const sapUser = (input.sapUser || stored?.sapUser || '').trim();
  const sapClient = (input.sapClient || stored?.sapClient || '100').trim();
  const sapLanguage = (input.sapLanguage || stored?.sapLanguage || 'ZH').trim();
  const sapPassword = input.sapPassword && input.sapPassword.length > 0
    ? input.sapPassword
    : stored?.env.SAP_PASSWORD ?? '';
  const insecure = input.sapInsecure ?? stored?.sapInsecure ?? true;

  if (!sapUrl || !/^https?:\/\/\S+$/i.test(sapUrl)) {
    return { reachable: false, latencyMs: 0, message: '缺少有效的 SAP_URL 地址' };
  }

  const targetUrl = new URL(`${sapUrl}/sap/bc/adt/core/discovery`);
  if (sapClient) targetUrl.searchParams.set('sap-client', sapClient);
  if (sapLanguage) targetUrl.searchParams.set('sap-language', sapLanguage);

  const authHeader =
    sapUser && sapPassword
      ? `Basic ${Buffer.from(`${sapUser}:${sapPassword}`, 'utf8').toString('base64')}`
      : undefined;

  const startedAt = Date.now();
  return new Promise<McpConnectionTestResult>((resolve) => {
    const mod = targetUrl.protocol === 'https:' ? https : http;
    const req = mod.request(
      targetUrl,
      {
        method: 'GET',
        timeout: 6500,
        ...(targetUrl.protocol === 'https:' ? { rejectUnauthorized: !insecure } : {}),
        headers: {
          Accept: 'application/atomsvc+xml, application/xml, */*',
          ...(authHeader ? { Authorization: authHeader } : {}),
        },
      },
      (res) => {
        res.resume();
        const latencyMs = Date.now() - startedAt;
        const code = res.statusCode ?? 0;
        if (code >= 200 && code < 300) {
          resolve({
            reachable: true,
            authOk: true,
            statusCode: code,
            latencyMs,
            message: `连接与账号认证通过（HTTP ${code}，${latencyMs}ms）`,
          });
        } else if (code === 401) {
          resolve({
            reachable: true,
            authOk: false,
            statusCode: code,
            latencyMs,
            message: `网络可达（${latencyMs}ms），但账号密码或 Client (${sapClient}) 认证未通过（HTTP 401）`,
          });
        } else if (code === 403) {
          resolve({
            reachable: true,
            authOk: false,
            statusCode: code,
            latencyMs,
            message: `网络可达（${latencyMs}ms），但当前账号缺少 ADT 访问权限（HTTP 403）`,
          });
        } else {
          resolve({
            reachable: true,
            statusCode: code,
            latencyMs,
            message: `服务器已响应（HTTP ${code}，${latencyMs}ms）`,
          });
        }
      },
    );
    req.on('timeout', () => {
      req.destroy(new Error('连接超时（6.5s 未响应，请检查 VPN、IP 或端口 44300）'));
    });
    req.on('error', (err) => {
      const latencyMs = Date.now() - startedAt;
      resolve({
        reachable: false,
        latencyMs,
        message: `无法连接到 ${targetUrl.host}：${err.message}`,
      });
    });
    req.end();
  });
}
