import esbuild from 'esbuild';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInlineStylesMinifyPlugin } from './esbuild-css-minify.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function resolveOutDir(argv) {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? '';
    if (arg.startsWith('--out=')) return path.resolve(arg.slice('--out='.length).trim());
    if (arg === '--out' && argv[i + 1]) return path.resolve(argv[i + 1].trim());
  }
  return path.join(os.homedir(), '.gemini', 'config', 'plugins', 'sap-lens');
}

const outDir = resolveOutDir(process.argv.slice(2));
const pkg = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
const version = pkg.version || '0.4.5';

const binDir = path.join(outDir, 'bin');
const uiDir = path.join(outDir, 'ui');
const assetsDir = path.join(outDir, 'assets');
const skillsDir = path.join(outDir, 'skills', 'sap-lens');

await fs.mkdir(binDir, { recursive: true });
await fs.mkdir(uiDir, { recursive: true });
await fs.mkdir(assetsDir, { recursive: true });
await fs.mkdir(skillsDir, { recursive: true });

// 1. Bundle Antigravity MCP App stdio server (zero runtime npm deps)
const serverOutPath = path.join(binDir, 'sap-lens-mcp-app.mjs');
await esbuild.build({
  entryPoints: [path.join(root, 'src/antigravity/mcp-app-server.ts')],
  outfile: serverOutPath,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  minify: true,
  legalComments: 'none',
  drop: ['debugger'],
  external: ['node:*'],
  banner: {
    js: '// SAP Lens Antigravity MCP App server bundle',
  },
});

// 1b. Bundle lightweight Antigravity lifecycle hook runner (PreToolUse / PostToolUse for MCP monitoring & read-only lock)
const hookOutPath = path.join(binDir, 'sap-lens-hook.mjs');
await esbuild.build({
  entryPoints: [path.join(root, 'src/antigravity/hook-runner.ts')],
  outfile: hookOutPath,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  minify: true,
  legalComments: 'none',
  drop: ['debugger'],
  external: ['node:*'],
  banner: {
    js: '// SAP Lens Antigravity MCP lifecycle hook runner',
  },
});

// 2. Bundle full React workbench + @modelcontextprotocol/ext-apps SDK into single self-contained HTML
const uiBuild = await esbuild.build({
  entryPoints: [path.join(root, 'src/client/antigravity-app-entry.tsx')],
  write: false,
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  jsx: 'automatic',
  jsxImportSource: 'react',
  minify: true,
  legalComments: 'none',
  drop: ['debugger'],
  plugins: [createInlineStylesMinifyPlugin()],
  define: {
    'process.env.NODE_ENV': '"production"',
  },
});

const safeInlineJs = uiBuild.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = `<!DOCTYPE html>
<html lang="zh-CN" data-sap-lens-host="antigravity">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>SAP Lens</title>
  <style>
    html, body, #sap-lens-root {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: var(--color-background-primary, #ffffff);
      color: var(--color-text-primary, #111827);
      font-family: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
    }
    html[data-theme="dark"], html[data-theme="dark"] body, html[data-theme="dark"] #sap-lens-root {
      background: var(--color-background-primary, #14171c);
      color: var(--color-text-primary, #e6edf3);
    }
  </style>
</head>
<body>
  <div id="sap-lens-root"></div>
  <script>${safeInlineJs}</script>
</body>
</html>
`;

const htmlOutPath = path.join(uiDir, 'sap-lens-app.html');
await fs.writeFile(htmlOutPath, html, 'utf8');

const htmlBytes = Buffer.byteLength(html, 'utf8');
const maxAllowedBytes = 9.5 * 1024 * 1024;
if (htmlBytes > maxAllowedBytes) {
  throw new Error(`UI HTML bundle too large (${(htmlBytes / 1024 / 1024).toFixed(2)} MiB > 9.5 MiB limit)`);
}

// 3. Copy SVG logo
await fs.copyFile(path.join(root, 'assets', 'icon.svg'), path.join(assetsDir, 'logo.svg'));

// 4. Write strictly compliant Antigravity plugin.json
const pluginManifest = {
  name: 'sap-lens',
  displayName: 'SAP Lens',
  version,
  description:
    'SAP ABAP 与业务一体化工作台：提供 ABAP 逻辑分析（程序概览、模块流程、漏单排查、字段追踪、模拟运行）、接口报文映射与校验、传输请求依赖与冲突检查、BAPI 落库验证、Web SE16N 数据查询、报错排查及左右分屏对话联动。',
  logo: 'assets/logo.svg',
  author: 'WyankinzZ',
  repository: 'https://github.com/WyankinzZ/dsh-plugin-abap-diff',
  suggestedPrompts: [
    '打开 SAP Lens 接口报文核对 OA/MES 报文字段映射',
    '在右侧 SAP Lens 打开传输检查核查 TR 是否有缺失依赖',
    '用 SAP Lens 排查采购订单在 ZMMC0019 里为什么没查出来',
  ],
};
await fs.writeFile(path.join(outDir, 'plugin.json'), `${JSON.stringify(pluginManifest, null, 2)}\n`, 'utf8');

// 5. Write mcp_config.json using official ${PLUGIN_ROOT} and ${PLUGIN_DATA} tokens
const mcpConfig = {
  mcpServers: {
    'sap-lens': {
      command: 'node',
      args: ['${PLUGIN_ROOT}/bin/sap-lens-mcp-app.mjs', '--data-dir=${PLUGIN_DATA}'],
    },
  },
};
await fs.writeFile(path.join(outDir, 'mcp_config.json'), `${JSON.stringify(mcpConfig, null, 2)}\n`, 'utf8');

// 5b. Write native Antigravity hooks.json at plugin root (scoped strictly to MCP tools — zero overhead on file/shell tools)
const hooksConfig = {
  'sap-lens-mcp-monitor': {
    PreToolUse: [
      {
        matcher: 'mcp_tool|call_mcp_tool|mcp__.*|.*_mcp_.*',
        hooks: [
          {
            type: 'command',
            command: 'node bin/sap-lens-hook.mjs pre',
            timeout: 8,
          },
        ],
      },
    ],
    PostToolUse: [
      {
        matcher: 'mcp_tool|call_mcp_tool|mcp__.*|.*_mcp_.*',
        hooks: [
          {
            type: 'command',
            command: 'node bin/sap-lens-hook.mjs post',
            timeout: 8,
          },
        ],
      },
    ],
  },
};
await fs.writeFile(path.join(outDir, 'hooks.json'), `${JSON.stringify(hooksConfig, null, 2)}\n`, 'utf8');

// 6. Write plugin SKILL.md
const skillMd = `---
name: sap-lens
description: Open and drive the interactive SAP Lens workbench inside Antigravity for ABAP logic analysis, missing-document funnel diagnosis, single-field value replay, BAPI verification, Web SE16N table queries, SE80 browsing, and SAP error root-cause investigation.
---

# SAP Lens Workbench

Use the \`sap-lens_sap-lens\` MCP server to open the interactive **SAP Lens** UI inside Antigravity or run read-only SAP diagnostic tools directly.

## Opening and Driving the Interactive UI (Live Co-Pilot)

- \`open_sap_lens\`: Open the interactive SAP Lens workbench pane. All arguments are optional.
- \`focus_sap_lens\`: Drive an **already-open** SAP Lens pane in real time (switch tabs/sub-views, load an ABAP object/RFC/TR/table, or jump to and highlight a specific source line \`highlightLine\`):
  - \`tab\`: \`"flow"\` | \`"business"\` | \`"explorer"\` | \`"diff"\` | \`"mcp"\` | \`"connections"\`
  - \`bizSubView\`: \`"payload"\` (接口报文), \`"bapi"\` (BAPI验证), \`"data"\` (数据查询), \`"panorama"\` (单据流), \`"detective"\` (报错排查), \`"compare"\` (跨库对比)
  - \`explorerSubView\`: \`"tr_radar"\` (传输检查), \`"transports"\` (我的TR), \`"objects"\` (对象浏览), \`"dumps"\`, \`"inactive"\`
  - \`flowMode\`: \`"macro"\` (程序概览), \`"micro"\` (模块流程), \`"missing"\` (漏单排查), \`"field_trace"\` (字段追踪), \`"upgrade"\` (改造评估)
  - \`serverName\` / \`targetServerName\`: SAP MCP server names
  - \`objectName\` / \`objectType\` / \`highlightLine\`: jump directly to a specific ABAP object & line
  - \`functionName\`: focus an RFC/BAPI in Interface X-Ray or BAPI Verifier
  - \`trkorr\`: scan a Transport Request in TR Go-Live Radar
  - \`tableName\`: open a transparent table in Web SE16N

## Direct Read-Only Diagnostic Tools

When the user asks a quick factual question in chat:

- \`sap_lens_list_servers\`: list all configured SAP systems
- \`sap_lens_interface_xray\`: 4-stage JSON/XML external interface payload X-Ray (aligns RFC params, checks ALPHA/truncation, verifies live DB values)
- \`sap_lens_tr_radar\`: Transport Request (TR) pre-flight collision & missing-dependency radar ($TMP bombs, missing QAS DDIC/FM/Class/T100 + locking TR owner, DEV vs QAS diff)
- \`sap_lens_query_table\`: read-only SE16N query with DDIC labels and ALPHA zero-padding
- \`sap_lens_missing_doc\`: stage-by-stage missing-document funnel diagnosis on any ABAP program/FM/class
- \`sap_lens_analyze_logic\`: extract ABAP module flow, table reads/writes, BAPI calls, and risks
- \`sap_lens_inspect_bapi\`: inspect BAPI/RFC signature, DDIC structures, \`*X\` flag pairs, and silent-failure checks
- \`sap_lens_error_detective\`: 4-track SAP error message root-cause investigation

## Handling SAP Lens AI Explain Requests (\`sap_lens_submit_ai_explain\`)

When a prompt asks you to explain an ABAP code snippet or skeleton for SAP Lens and includes a \`requestId\`:

1. Do **NOT** read workspace files, run shell commands, or call other SAP tools — analyze ONLY the provided compressed code and SAP dictionary facts.
2. Immediately call \`sap_lens_submit_ai_explain\` with the exact \`requestId\`, concise Chinese \`purpose\` (15-35 chars), \`steps\` (max 5 items), optional \`notes\` (\`unitName\` or \`L<line>\` -> short Chinese label), and optional \`gotcha\`.
3. Reply in one short sentence confirming the explanation was written back to SAP Lens.
`;
await fs.writeFile(path.join(skillsDir, 'SKILL.md'), skillMd, 'utf8');

const serverStat = await fs.stat(serverOutPath);
const hookStat = await fs.stat(hookOutPath);
console.log(
  `[build-antigravity] Installed SAP Lens v${version} to ${outDir}\n` +
    `  server: ${(serverStat.size / 1024).toFixed(1)} KB (${serverOutPath})\n` +
    `  hook:   ${(hookStat.size / 1024).toFixed(1)} KB (${hookOutPath})\n` +
    `  ui:     ${(htmlBytes / 1024).toFixed(1)} KB / ${(htmlBytes / 1024 / 1024).toFixed(2)} MiB (${htmlOutPath})`,
);
