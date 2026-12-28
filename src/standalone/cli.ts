#!/usr/bin/env node
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { SapLensRuntimeMode } from '../shared/types.ts';
import { runStdioMcpProxy } from './mcp-proxy.ts';
import { SAP_LENS_VERSION, startStandaloneServer } from './server.ts';
import {
  buildAgentMcpSnippets,
  ensureUniversalServersInitialized,
  readUniversalServersRaw,
  resolveSapLensHomeDir,
  resolveUniversalServersPath,
  scanLocalAgentSapServers,
  writeUniversalServersRaw,
} from './universal-config.ts';

function parseCliArgs(argv: string[]) {
  const positionals: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      if (eq > 0) {
        flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      } else {
        const key = arg.slice(2);
        const next = argv[i + 1];
        if (next && !next.startsWith('--')) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else if (arg === '-h') {
      flags.help = true;
    } else if (arg === '-v') {
      flags.version = true;
    } else {
      positionals.push(arg);
    }
  }
  return { command: positionals[0] || 'start', positionals, flags };
}

function openBrowserUrl(url: string): void {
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
    // ignore headless open failure
  }
}

function printHelp(): void {
  process.stdout.write(
    [
      `SAP Lens v${SAP_LENS_VERSION} — 全平台 SAP 开发与业务工作台 (DSH / Qoder / Cursor / VS Code / Claude / Web)`,
      '',
      '用法:',
      '  sap-lens [start] [--port 4390] [--no-open] [--home <dir>] [--data-dir <dir>]',
      '      启动本地 Web 工作台与后台守护进程，支持浏览器、Qoder、Cursor、VS Code 直接访问',
      '',
      '  sap-lens proxy [--server <name> | --all] [--with-lens-tools] [--client <qoder|cursor|claude|vscode|antigravity>]',
      '      启动通用 Stdio MCP 代理，接入 Qoder / Cursor / Claude Code / Antigravity 后自动获得:',
      '      - 只读保护锁与细粒度写权限拦截',
      '      - 影子 Git 自动留痕与实时红绿 Diff',
      '      - MCP 行为审计与可选 SAP Lens 诊断工具 (--with-lens-tools)',
      '',
      '  sap-lens config [--agent qoder|cursor|claude|vscode|antigravity|windsurf] [--hub]',
      '      输出对应 Agent 可直接粘贴的 MCP 代理配置 JSON',
      '',
      '  sap-lens import',
      '      从本机已安装的 DSH / Antigravity / Qoder / Cursor / Claude 配置中只读导入 SAP MCP 连接',
      '',
    ].join('\n'),
  );
}

async function main(): Promise<void> {
  const { command, flags } = parseCliArgs(process.argv.slice(2));

  if (flags.help || command === 'help') {
    printHelp();
    return;
  }
  if (flags.version || command === 'version') {
    process.stdout.write(`${SAP_LENS_VERSION}\n`);
    return;
  }

  const homeDir = typeof flags.home === 'string' ? flags.home : undefined;
  const dataDir = typeof flags['data-dir'] === 'string' ? flags['data-dir'] : undefined;
  const configPath = typeof flags.config === 'string' ? flags.config : undefined;
  const selfScript = path.resolve(fileURLToPath(import.meta.url));

  if (command === 'proxy' || command === 'mcp') {
    await runStdioMcpProxy({
      serverName: typeof flags.server === 'string' ? flags.server : undefined,
      allServers: flags.all === true || command === 'mcp' || !flags.server,
      withLensTools: flags['with-lens-tools'] === true || command === 'mcp',
      clientName: typeof flags.client === 'string' ? flags.client : 'agent',
      homeDir,
      dataDir,
      configPath,
    });
    return;
  }

  if (command === 'import') {
    const existing = await readUniversalServersRaw({ homeDir, configPath });
    const existingNames = new Set(existing.map((s) => s.serverName));
    const scan = await scanLocalAgentSapServers();
    let added = 0;
    const merged = [...existing];
    for (const item of scan.entries) {
      if (!existingNames.has(item.serverName)) {
        existingNames.add(item.serverName);
        merged.push(item);
        added++;
      }
    }
    if (added > 0) {
      await writeUniversalServersRaw(merged, { homeDir, configPath });
    }
    const targetPath = resolveUniversalServersPath({ homeDir, configPath });
    process.stdout.write(
      `[SAP Lens] 扫描来源：${scan.sources.map((s) => `${s.source}(${s.count})`).join(', ') || '未发现'}\n` +
        `[SAP Lens] 新增导入 ${added} 个 SAP 连接，当前共 ${merged.length} 个（配置文件：${targetPath}）\n`,
    );
    return;
  }

  if (command === 'config') {
    const init = await ensureUniversalServersInitialized({ homeDir, configPath });
    const snippets = buildAgentMcpSnippets(init.servers, selfScript);
    const agent = typeof flags.agent === 'string' ? flags.agent.trim().toLowerCase() : 'qoder';
    const picked = snippets.find((s) => s.agentId === agent) ?? snippets[0];
    const useHub = flags.hub === true;
    process.stdout.write(`// ${picked.agentLabel} (${picked.configPathHint})\n`);
    process.stdout.write(`${useHub ? picked.hubJson : picked.singleServerJson}\n`);
    return;
  }

  // Default command: start standalone Web UI + Daemon
  const modeRaw = typeof flags.mode === 'string' ? flags.mode.trim().toLowerCase() : 'standalone';
  const mode: SapLensRuntimeMode = modeRaw === 'vscode' ? 'vscode' : 'standalone';
  const portRaw = typeof flags.port === 'string' ? Number.parseInt(flags.port, 10) : 4390;
  const port = Number.isFinite(portRaw) && portRaw >= 0 ? portRaw : 4390;
  const token = typeof flags.token === 'string' ? flags.token : undefined;
  const noOpen = flags['no-open'] === true || mode === 'vscode';

  const handle = await startStandaloneServer({
    port,
    token,
    mode,
    homeDir,
    dataDir,
    configPath,
    cliEntryPath: selfScript,
    writeDaemonFile: flags['no-daemon-file'] !== true,
  });

  if (mode === 'vscode') {
    // Machine-readable readiness line for VS Code / Qoder / Cursor extension host
    process.stdout.write(
      `${JSON.stringify({
        ready: true,
        port: handle.port,
        url: handle.url,
        token: handle.token,
        homeDir: resolveSapLensHomeDir(homeDir),
      })}\n`,
    );
  } else {
    process.stdout.write(
      [
        `[SAP Lens v${SAP_LENS_VERSION}] 本地工作台已启动：${handle.url}`,
        `[SAP Lens] 配置文件：${resolveUniversalServersPath({ homeDir, configPath })}`,
        `[SAP Lens] 获取 Qoder/Cursor MCP 代理配置：node "${selfScript}" config --agent qoder`,
        '',
      ].join('\n'),
    );
    if (!noOpen) {
      openBrowserUrl(handle.url);
    }
  }

  const gracefulExit = () => {
    void handle.close().finally(() => process.exit(0));
  };
  process.once('SIGINT', gracefulExit);
  process.once('SIGTERM', gracefulExit);
}

void main().catch((err) => {
  process.stderr.write(`[SAP Lens] Fatal error: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
