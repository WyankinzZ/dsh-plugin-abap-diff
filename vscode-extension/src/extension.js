'use strict';

const vscode = require('vscode');
const { spawn, execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const path = require('node:path');

/** @type {{ proc: import('node:child_process').ChildProcess; port: number; url: string; token: string } | null} */
let daemonState = null;
/** @type {Promise<{ proc: import('node:child_process').ChildProcess; port: number; url: string; token: string }> | null} */
let daemonStarting = null;
/** @type {vscode.WebviewPanel | null} */
let workbenchPanel = null;
/** @type {vscode.OutputChannel | null} */
let outputChannel = null;

function log(msg) {
  if (!outputChannel) {
    outputChannel = vscode.window.createOutputChannel('SAP Lens');
  }
  outputChannel.appendLine(`[${new Date().toISOString()}] ${msg}`);
}

function resolveNodeSpawnSpec() {
  const cfg = vscode.workspace.getConfiguration('sapLens');
  const configured = String(cfg.get('nodePath') || '').trim();
  if (configured) {
    return { command: configured, extraEnv: {} };
  }
  // Prefer system Node >= 20 if present on PATH; otherwise safely fall back to IDE's Electron binary in Node mode
  try {
    const ver = execFileSync('node', ['-v'], { encoding: 'utf8', timeout: 2500, windowsHide: true }).trim();
    const major = Number.parseInt(ver.replace(/^v/i, '').split('.')[0], 10);
    if (Number.isFinite(major) && major >= 20) {
      return { command: 'node', extraEnv: {} };
    }
  } catch {
    // fallback to IDE Electron runtime
  }
  return {
    command: process.execPath,
    extraEnv: { ELECTRON_RUN_AS_NODE: '1' },
  };
}

function stopDaemon() {
  const cur = daemonState;
  daemonState = null;
  daemonStarting = null;
  if (cur && cur.proc && !cur.proc.killed) {
    try {
      cur.proc.kill();
    } catch {
      // ignore
    }
  }
}

/**
 * Spawns the bundled standalone-cli.js daemon on an ephemeral loopback port (127.0.0.1:0)
 * with per-session random bearer token authentication.
 * @param {vscode.ExtensionContext} context
 */
async function ensureDaemon(context) {
  if (daemonState && daemonState.proc && daemonState.proc.exitCode === null && !daemonState.proc.killed) {
    return daemonState;
  }
  if (daemonStarting) {
    return daemonStarting;
  }

  daemonStarting = new Promise((resolve, reject) => {
    const cliScript = path.join(context.extensionPath, 'runtime', 'standalone-cli.js');
    const cfg = vscode.workspace.getConfiguration('sapLens');
    const customHome = String(cfg.get('homeDir') || '').trim();
    const token = randomBytes(24).toString('hex');
    const { command, extraEnv } = resolveNodeSpawnSpec();

    const args = [cliScript, 'start', '--mode', 'vscode', '--port', '0', '--token', token];
    if (customHome) {
      args.push('--home', customHome);
    }

    log(`Starting SAP Lens daemon via ${command} (${cliScript})`);
    const proc = spawn(command, args, {
      env: { ...process.env, ...extraEnv },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    let settled = false;
    let stdoutBuf = '';
    let stderrTail = '';

    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        proc.kill();
      } catch {
        // ignore
      }
      reject(new Error(`SAP Lens 后台服务启动超时（15s）${stderrTail ? `: ${stderrTail.slice(-300)}` : ''}`));
    }, 15000);

    proc.stderr?.on('data', (chunk) => {
      const txt = chunk.toString('utf8');
      stderrTail = (stderrTail + txt).slice(-1200);
      log(`[daemon stderr] ${txt.trim()}`);
    });

    proc.stdout?.on('data', (chunk) => {
      stdoutBuf += chunk.toString('utf8');
      const lines = stdoutBuf.split(/\r?\n/);
      stdoutBuf = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('{')) continue;
        try {
          const parsed = JSON.parse(trimmed);
          if (parsed && parsed.ready && parsed.port && parsed.url) {
            if (!settled) {
              settled = true;
              clearTimeout(timeout);
              daemonState = {
                proc,
                port: Number(parsed.port),
                url: String(parsed.url),
                token: String(parsed.token || token),
              };
              log(`SAP Lens daemon ready at ${daemonState.url}`);
              resolve(daemonState);
            }
          }
        } catch {
          // ignore non-JSON line
        }
      }
    });

    proc.once('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timeout);
        reject(new Error(`无法启动 SAP Lens 后台服务：${err.message}`));
      }
    });

    proc.once('exit', (code, signal) => {
      if (daemonState && daemonState.proc === proc) {
        daemonState = null;
      }
      log(`SAP Lens daemon exited (code=${code}, signal=${signal})`);
      if (!settled) {
        settled = true;
        clearTimeout(timeout);
        reject(new Error(`SAP Lens 后台服务提前退出（code=${code}）${stderrTail ? `: ${stderrTail.slice(-300)}` : ''}`));
      }
    });
  }).finally(() => {
    daemonStarting = null;
  });

  return daemonStarting;
}

/**
 * @param {vscode.Webview} webview
 * @param {vscode.ExtensionContext} context
 * @param {{ port: number; url: string; token: string }} daemon
 */
function buildWorkbenchWebviewHtml(webview, context, daemon) {
  const clientUri = webview.asWebviewUri(
    vscode.Uri.file(path.join(context.extensionPath, 'runtime', 'standalone-client.js')),
  );
  const nonce = randomBytes(16).toString('hex');
  const apiBase = `${daemon.url}/dsh-abap-diff`;

  return `<!DOCTYPE html>
<html lang="zh-CN" data-sap-lens-host="vscode">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource} data: blob: http://127.0.0.1:${daemon.port}; style-src ${webview.cspSource} 'unsafe-inline'; font-src ${webview.cspSource} data:; script-src ${webview.cspSource} 'nonce-${nonce}'; connect-src http://127.0.0.1:${daemon.port} http://localhost:${daemon.port};" />
  <title>SAP Lens</title>
  <style>
    html, body, #sap-lens-root {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: var(--vscode-editor-background, #ffffff);
      color: var(--vscode-editor-foreground, #111827);
    }
  </style>
  <script nonce="${nonce}">
    window.__SAP_LENS_API_BASE__ = ${JSON.stringify(apiBase)};
    window.__SAP_LENS_TOKEN__ = ${JSON.stringify(daemon.token)};
    window.__SAP_LENS_MODE__ = "vscode";
  </script>
</head>
<body>
  <div id="sap-lens-root"></div>
  <script nonce="${nonce}" src="${clientUri}"></script>
</body>
</html>`;
}

/**
 * @param {vscode.ExtensionContext} context
 */
async function openWorkbench(context) {
  try {
    const daemon = await ensureDaemon(context);
    if (workbenchPanel) {
      workbenchPanel.reveal(vscode.ViewColumn.One);
      return;
    }

    const panel = vscode.window.createWebviewPanel(
      'sapLens.workbench',
      'SAP Lens',
      vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [
          vscode.Uri.file(path.join(context.extensionPath, 'runtime')),
          vscode.Uri.file(path.join(context.extensionPath, 'assets')),
        ],
      },
    );
    panel.iconPath = vscode.Uri.file(path.join(context.extensionPath, 'assets', 'icon.png'));
    panel.webview.html = buildWorkbenchWebviewHtml(panel.webview, context, daemon);
    panel.onDidDispose(() => {
      if (workbenchPanel === panel) workbenchPanel = null;
    });
    workbenchPanel = panel;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    log(`openWorkbench failed: ${msg}`);
    vscode.window.showErrorMessage(`SAP Lens 启动失败：${msg}`);
  }
}

/**
 * @param {vscode.ExtensionContext} context
 */
async function copyAgentConfig(context) {
  try {
    const daemon = await ensureDaemon(context);
    const res = await fetch(`${daemon.url}/dsh-abap-diff/platform/info`, {
      headers: { 'x-sap-lens-token': daemon.token },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const info = await res.json();
    const snippets = Array.isArray(info.agentSnippets) ? info.agentSnippets : [];
    if (snippets.length === 0) {
      vscode.window.showWarningMessage('暂无可复制的 MCP 配置，请先在 SAP Lens 中添加或导入 SAP 连接。');
      return;
    }

    const pickedAgent = await vscode.window.showQuickPick(
      snippets.map((s) => ({ label: s.agentLabel, description: s.configPathHint, snippet: s })),
      { placeHolder: '选择要接入的目标 AI Agent / IDE' },
    );
    if (!pickedAgent) return;

    const pickedMode = await vscode.window.showQuickPick(
      [
        { label: '透明代理（按系统映射）', description: '保持原工具名，自动启用只读锁与影子 Git Diff', mode: 'single' },
        { label: '多系统聚合 + SAP Lens 诊断工具', description: '单入口接入全部 SAP 系统与漏单排查/BAPI验证工具', mode: 'hub' },
      ],
      { placeHolder: '选择 MCP 代理模式' },
    );
    if (!pickedMode) return;

    const json = pickedMode.mode === 'hub' ? pickedAgent.snippet.hubJson : pickedAgent.snippet.singleServerJson;
    await vscode.env.clipboard.writeText(json);
    vscode.window.showInformationMessage(`已复制 ${pickedAgent.label} MCP 代理配置，粘贴到 ${pickedAgent.description} 即可。`);
  } catch (err) {
    vscode.window.showErrorMessage(`复制配置失败：${err instanceof Error ? err.message : String(err)}`);
  }
}

class SapLensSidebarProvider {
  /** @param {vscode.ExtensionContext} context */
  constructor(context) {
    this.context = context;
  }

  /** @param {vscode.WebviewView} webviewView */
  resolveWebviewView(webviewView) {
    webviewView.webview.options = { enableScripts: true };
    const nonce = randomBytes(12).toString('hex');
    webviewView.webview.html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';" />
<style>
  body {
    margin: 0;
    padding: 12px;
    font-family: var(--vscode-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
    font-size: 12.5px;
    color: var(--vscode-foreground);
    background: transparent;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .btn {
    width: 100%;
    padding: 7px 10px;
    border-radius: 5px;
    border: 1px solid var(--vscode-button-border, transparent);
    background: var(--vscode-button-background, #2563eb);
    color: var(--vscode-button-foreground, #ffffff);
    cursor: pointer;
    font-size: 12px;
    font-weight: 500;
    text-align: center;
  }
  .btn:hover { background: var(--vscode-button-hoverBackground, #1d4ed8); }
  .btn.sec {
    background: var(--vscode-button-secondaryBackground, rgba(128,128,128,0.16));
    color: var(--vscode-button-secondaryForeground, var(--vscode-foreground));
  }
  .btn.sec:hover {
    background: var(--vscode-button-secondaryHoverBackground, rgba(128,128,128,0.26));
  }
  .meta {
    font-size: 11px;
    color: var(--vscode-descriptionForeground);
    line-height: 1.5;
  }
</style>
</head>
<body>
  <button class="btn" id="open">打开 SAP Lens 工作台</button>
  <button class="btn sec" id="copy">复制 Agent MCP 代理配置</button>
  <button class="btn sec" id="browser">在浏览器中打开</button>
  <button class="btn sec" id="restart">重启后台服务</button>
  <div class="meta">支持 Qoder · VS Code · Cursor · Trae。内置只读保护锁、ABAP 逻辑模拟、漏单排查、BAPI 验证与 SE16N 查数。</div>
  <script nonce="${nonce}">
    const api = acquireVsCodeApi();
    document.getElementById('open').addEventListener('click', () => api.postMessage({ type: 'open' }));
    document.getElementById('copy').addEventListener('click', () => api.postMessage({ type: 'copy' }));
    document.getElementById('browser').addEventListener('click', () => api.postMessage({ type: 'browser' }));
    document.getElementById('restart').addEventListener('click', () => api.postMessage({ type: 'restart' }));
  </script>
</body>
</html>`;

    webviewView.webview.onDidReceiveMessage((msg) => {
      if (msg?.type === 'open') void vscode.commands.executeCommand('sapLens.openWorkbench');
      else if (msg?.type === 'copy') void vscode.commands.executeCommand('sapLens.copyAgentConfig');
      else if (msg?.type === 'browser') void vscode.commands.executeCommand('sapLens.openInBrowser');
      else if (msg?.type === 'restart') void vscode.commands.executeCommand('sapLens.restartDaemon');
    });

    // Auto-open full workbench when user clicks the Activity Bar icon for the first time
    if (!workbenchPanel) {
      void openWorkbench(this.context);
    }
  }
}

/** @param {vscode.ExtensionContext} context */
function activate(context) {
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('sapLens.sidebar', new SapLensSidebarProvider(context)),
    vscode.commands.registerCommand('sapLens.openWorkbench', () => openWorkbench(context)),
    vscode.commands.registerCommand('sapLens.copyAgentConfig', () => copyAgentConfig(context)),
    vscode.commands.registerCommand('sapLens.openInBrowser', async () => {
      try {
        const daemon = await ensureDaemon(context);
        await vscode.env.openExternal(vscode.Uri.parse(daemon.url));
      } catch (err) {
        vscode.window.showErrorMessage(`打开浏览器失败：${err instanceof Error ? err.message : String(err)}`);
      }
    }),
    vscode.commands.registerCommand('sapLens.restartDaemon', async () => {
      stopDaemon();
      if (workbenchPanel) {
        workbenchPanel.dispose();
        workbenchPanel = null;
      }
      await openWorkbench(context);
      vscode.window.showInformationMessage('SAP Lens 后台服务已重启。');
    }),
    { dispose: () => stopDaemon() },
  );
}

function deactivate() {
  stopDaemon();
}

module.exports = { activate, deactivate };
