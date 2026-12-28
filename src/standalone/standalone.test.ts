import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { createStdioMcpProxyHandler } from './mcp-proxy.ts';
import { JsonRpcFrameParser } from './mcp-stdio-pool.ts';
import { startStandaloneServer } from './server.ts';
import {
  buildAgentMcpSnippets,
  writeUniversalServersRaw,
} from './universal-config.ts';

/**
 * Tiny mock SAP ADT MCP server script (newline-delimited JSON-RPC 2.0 over stdio)
 * that tracks in-memory ABAP program source and echoes edit writes so we can verify
 * real Shadow Git Diff + Read-Only Lock + SE16N query end-to-end across processes.
 */
const MOCK_SAP_MCP_SCRIPT = `
const readline = require('node:readline');
let progSource = "REPORT ztest_lens.\\nWRITE / 'BEFORE'.\\n";
let editCount = 0;

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let req;
  try { req = JSON.parse(trimmed); } catch { return; }
  if (req.id === undefined || req.id === null) return;

  if (req.method === 'initialize') {
    process.stdout.write(JSON.stringify({
      jsonrpc: '2.0',
      id: req.id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'mock-vsp', version: '1.0.0' },
      },
    }) + '\\n');
    return;
  }

  if (req.method === 'tools/list') {
    process.stdout.write(JSON.stringify({
      jsonrpc: '2.0',
      id: req.id,
      result: {
        tools: [
          {
            name: 'SAP',
            description: 'Mock hyperfocused SAP ADT tool',
            inputSchema: { type: 'object', additionalProperties: true },
          },
        ],
      },
    }) + '\\n');
    return;
  }

  if (req.method === 'tools/call') {
    const args = (req.params && req.params.arguments) || {};
    const action = String(args.action || '').toLowerCase();
    const params = args.params || {};
    let text = '';

    if (action === 'read') {
      text = progSource;
    } else if (action === 'edit') {
      editCount += 1;
      if (typeof params.source === 'string') {
        progSource = params.source;
      } else if (typeof params.old_string === 'string' && typeof params.new_string === 'string') {
        progSource = progSource.replace(params.old_string, params.new_string);
      }
      text = 'Updated successfully (edit #' + editCount + ')';
    } else if (action === 'query') {
      const q = String(params.sql_query || params.query || '').toUpperCase();
      if (q.includes('DD02T')) {
        text = JSON.stringify({ columns: ['DDTEXT'], rows: [{ DDTEXT: '采购订单抬头' }] });
      } else if (q.includes('DD03L')) {
        text = JSON.stringify({
          columns: ['FIELDNAME', 'KEYFLAG', 'POSITION', 'DATATYPE', 'LENG', 'ROLLNAME'],
          rows: [
            { FIELDNAME: 'EBELN', KEYFLAG: 'X', POSITION: '0001', DATATYPE: 'CHAR', LENG: '000010', ROLLNAME: 'EBELN' },
            { FIELDNAME: 'BUKRS', KEYFLAG: '', POSITION: '0002', DATATYPE: 'CHAR', LENG: '000004', ROLLNAME: 'BUKRS' },
          ],
        });
      } else if (q.includes('EKKO')) {
        text = JSON.stringify({
          columns: ['EBELN', 'BUKRS'],
          rows: [{ EBELN: '4500000001', BUKRS: 'CN01' }],
        });
      } else {
        text = JSON.stringify({ columns: [], rows: [] });
      }
    } else {
      text = JSON.stringify({ ok: true, action, editCount });
    }

    process.stdout.write(JSON.stringify({
      jsonrpc: '2.0',
      id: req.id,
      result: { content: [{ type: 'text', text }] },
    }) + '\\n');
    return;
  }

  process.stdout.write(JSON.stringify({
    jsonrpc: '2.0',
    id: req.id,
    error: { code: -32601, message: 'Method not found' },
  }) + '\\n');
});
`;

describe('all-platform standalone runtime, MCP proxy & agent snippets (P1-P4)', () => {
  it('P1: JsonRpcFrameParser handles newline-delimited, Content-Length, split chunks, and stray logs', () => {
    const parser = new JsonRpcFrameParser();
    const received: unknown[] = [];

    const body = JSON.stringify({ jsonrpc: '2.0', id: 2, result: { ok: true } });
    const clFrame = `Content-Length: ${Buffer.byteLength(body, 'utf8')}\r\n\r\n${body}`;
    const raw = `non-json debug log\n{"jsonrpc":"2.0","id":1,"result":"hello"}\n${clFrame}\n{"jsonrpc":"2.0","id":3,"result":42}\n`;

    // Feed in awkward 7-byte slices to test cross-chunk framing
    const bytes = Buffer.from(raw, 'utf8');
    for (let i = 0; i < bytes.length; i += 7) {
      parser.feed(bytes.subarray(i, i + 7), (msg) => received.push(msg));
    }

    assert.equal(received.length, 3);
    assert.equal((received[0] as { id: number }).id, 1);
    assert.equal((received[1] as { id: number }).id, 2);
    assert.equal((received[2] as { id: number }).id, 3);
  });

  it('P2 & P3: standalone server, native stdio MCP pool, daemon-bridged proxy Diff + read-only lock, and embedded fallback work E2E', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sap-lens-allplatform-'));
    const mockScriptPath = path.join(tmpDir, 'mock-sap-mcp.cjs');
    await fs.writeFile(mockScriptPath, MOCK_SAP_MCP_SCRIPT, 'utf8');

    const homeDir = path.join(tmpDir, 'home');
    await writeUniversalServersRaw(
      [
        {
          id: 'mcp-abap-adt-mock',
          serverName: 'abap-adt-mock',
          transport: 'stdio',
          command: process.execPath,
          args: [mockScriptPath],
          env: {
            SAP_URL: 'https://mock.sap.local:44300',
            SAP_USER: 'TESTUSER',
            SAP_CLIENT: '100',
            SAP_PASSWORD: 'secret-password',
            SAP_MODE: 'hyperfocused',
          },
          sapUrl: 'https://mock.sap.local:44300',
          sapUser: 'TESTUSER',
          sapClient: '100',
          sapMode: 'hyperfocused',
          hasPassword: true,
        },
      ],
      { homeDir },
    );

    const handle = await startStandaloneServer({
      port: 0,
      homeDir,
      mode: 'vscode',
      warmUpMcp: true,
    });

    try {
      // 1. Security gate: missing token -> 401; bad external origin -> 403
      const unauth = await fetch(`${handle.url}/dsh-abap-diff/state`);
      assert.equal(unauth.status, 401);

      const badOrigin = await fetch(`${handle.url}/dsh-abap-diff/state`, {
        headers: {
          'x-sap-lens-token': handle.token,
          origin: 'https://evil.example.com',
        },
      });
      assert.equal(badOrigin.status, 403);

      // 2. Authorized vscode-webview origin passes + gets CORS + platform/info returns all 6 agent snippets
      const infoRes = await fetch(`${handle.url}/dsh-abap-diff/platform/info`, {
        headers: {
          'x-sap-lens-token': handle.token,
          origin: 'vscode-webview://sap-lens-test',
        },
      });
      assert.equal(infoRes.status, 200);
      assert.equal(infoRes.headers.get('access-control-allow-origin'), 'vscode-webview://sap-lens-test');
      const info = (await infoRes.json()) as {
        runtimeMode: string;
        hotReloadSupported: boolean;
        agentSnippets: Array<{ agentId: string; singleServerJson: string; hubJson: string }>;
      };
      assert.equal(info.runtimeMode, 'vscode');
      assert.equal(info.hotReloadSupported, true);
      const agentIds = info.agentSnippets.map((s) => s.agentId);
      assert.deepEqual(agentIds, ['qoder', 'cursor', 'claude', 'vscode', 'antigravity', 'windsurf']);

      // 3. Passwords are masked in mcp/connections
      const connRes = await fetch(`${handle.url}/dsh-abap-diff/mcp/connections`, {
        headers: { 'x-sap-lens-token': handle.token },
      });
      assert.equal(connRes.status, 200);
      const connData = (await connRes.json()) as { servers: Array<{ serverName: string; env: Record<string, string> }> };
      assert.equal(connData.servers.length, 1);
      assert.equal(connData.servers[0].env.SAP_PASSWORD, '********');

      // 4. Native stdio MCP pool serves live SE16N query end-to-end
      const queryRes = await fetch(`${handle.url}/dsh-abap-diff/sap/biz/query`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-sap-lens-token': handle.token,
        },
        body: JSON.stringify({
          serverName: 'abap-adt-mock',
          tableName: 'EKKO',
          maxRows: 10,
        }),
      });
      assert.equal(queryRes.status, 200);
      const queryJson = (await queryRes.json()) as { rows: Array<Record<string, unknown>> };
      assert.equal(queryJson.rows.length, 1);
      assert.equal(queryJson.rows[0].EBELN, '4500000001');

      // 5. Daemon-bridged Universal MCP Proxy (Qoder/Cursor mode): tools/list + edit -> Shadow Git Diff!
      const qoderProxy = createStdioMcpProxyHandler({
        serverName: 'abap-adt-mock',
        clientName: 'qoder',
        homeDir,
      });
      try {
        const initResp = (await qoderProxy.handleRequest({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: { protocolVersion: '2024-11-05' },
        })) as { result: { serverInfo: { name: string } } };
        assert.equal(initResp.result.serverInfo.name, 'sap-lens-proxy-abap-adt-mock');

        const listResp = (await qoderProxy.handleRequest({
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/list',
        })) as { result: { tools: Array<{ name: string }> } };
        assert.equal(listResp.result.tools.some((t) => t.name === 'SAP'), true);

        const editResp = (await qoderProxy.handleRequest({
          jsonrpc: '2.0',
          id: 3,
          method: 'tools/call',
          params: {
            name: 'SAP',
            arguments: {
              action: 'edit',
              target: 'PROG ZTEST_LENS',
              params: {
                old_string: "WRITE / 'BEFORE'.",
                new_string: "WRITE / 'AFTER_FROM_QODER'.",
              },
            },
          },
        })) as { result: { isError?: boolean; content: Array<{ text: string }> } };
        assert.notEqual(editResp.result.isError, true);
        assert.match(editResp.result.content[0].text, /Updated successfully/);

        // Verify daemon captured the edit into a Shadow Git tracking session + red/green diff!
        const sessionsRes = await fetch(`${handle.url}/dsh-abap-diff/sessions`, {
          headers: { 'x-sap-lens-token': handle.token },
        });
        const { sessions } = (await sessionsRes.json()) as {
          sessions: Array<{ id: string; filesCount: number; additions: number; deletions: number }>;
        };
        assert.equal(sessions.length >= 1, true);
        assert.equal(sessions[0].filesCount, 1);
        assert.equal(sessions[0].additions >= 1, true);
        assert.equal(sessions[0].deletions >= 1, true);

        // 6. Enable Read-Only Lock via API -> Qoder proxy edit MUST be blocked!
        await fetch(`${handle.url}/dsh-abap-diff/settings`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-sap-lens-token': handle.token,
          },
          body: JSON.stringify({
            serverProfiles: {
              'abap-adt-mock': { readOnlyLock: true, envTag: 'qas' },
            },
          }),
        });

        const blockedResp = (await qoderProxy.handleRequest({
          jsonrpc: '2.0',
          id: 4,
          method: 'tools/call',
          params: {
            name: 'SAP',
            arguments: {
              action: 'edit',
              target: 'PROG ZTEST_LENS',
              params: {
                old_string: 'AFTER_FROM_QODER',
                new_string: 'SHOULD_BE_BLOCKED',
              },
            },
          },
        })) as { result: { isError?: boolean; content: Array<{ text: string }> } };
        assert.equal(blockedResp.result.isError, true);
        assert.match(blockedResp.result.content[0].text, /READONLY_LOCKED/);
      } finally {
        await qoderProxy.dispose();
      }

      // 7. Hub mode (--all --with-lens-tools) exposes both prefixed server tools and sap_lens_* super-tools
      const hubProxy = createStdioMcpProxyHandler({
        allServers: true,
        withLensTools: true,
        clientName: 'cursor',
        homeDir,
      });
      try {
        const hubList = (await hubProxy.handleRequest({
          jsonrpc: '2.0',
          id: 10,
          method: 'tools/list',
        })) as { result: { tools: Array<{ name: string }> } };
        const toolNames = hubList.result.tools.map((t) => t.name);
        assert.equal(toolNames.includes('abap-adt-mock__SAP'), true);
        assert.equal(toolNames.includes('sap_lens_open_workbench'), true);
        assert.equal(toolNames.includes('sap_lens_list_servers'), true);
        assert.equal(toolNames.includes('sap_lens_missing_doc'), true);
        assert.equal(toolNames.includes('sap_lens_query_table'), true);

        const listSrvResp = (await hubProxy.handleRequest({
          jsonrpc: '2.0',
          id: 101,
          method: 'tools/call',
          params: {
            name: 'sap_lens_list_servers',
            arguments: {},
          },
        })) as { result: { isError?: boolean; content: Array<{ text: string }> } };
        assert.notEqual(listSrvResp.result.isError, true);
        assert.match(listSrvResp.result.content[0].text, /abap-adt-mock/);

        const lensQuery = (await hubProxy.handleRequest({
          jsonrpc: '2.0',
          id: 11,
          method: 'tools/call',
          params: {
            name: 'sap_lens_query_table',
            arguments: {
              serverName: 'abap-adt-mock',
              tableName: 'EKKO',
              maxRows: 5,
            },
          },
        })) as { result: { isError?: boolean; content: Array<{ text: string }> } };
        assert.notEqual(lensQuery.result.isError, true);
        assert.match(lensQuery.result.content[0].text, /4500000001/);
      } finally {
        await hubProxy.dispose();
      }
    } finally {
      await handle.close();
    }

    // 8. Embedded fallback proxy (when daemon is closed) still works independently!
    const embeddedProxy = createStdioMcpProxyHandler({
      serverName: 'abap-adt-mock',
      clientName: 'claude',
      homeDir,
      disableDaemonDiscovery: true,
    });
    try {
      const readResp = (await embeddedProxy.handleRequest({
        jsonrpc: '2.0',
        id: 20,
        method: 'tools/call',
        params: {
          name: 'SAP',
          arguments: { action: 'read', target: 'PROG ZTEST_LENS' },
        },
      })) as { result: { isError?: boolean; content: Array<{ text: string }> } };
      assert.notEqual(readResp.result.isError, true);
      assert.match(readResp.result.content[0].text, /REPORT ztest_lens/);
    } finally {
      await embeddedProxy.dispose();
    }

    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('P4: buildAgentMcpSnippets emits valid JSON for Qoder, Cursor, Claude, VS Code, Antigravity, and Windsurf', () => {
    const snippets = buildAgentMcpSnippets(
      [
        {
          id: 'mcp-abap-adt-cspc',
          serverName: 'abap-adt-cspc',
          transport: 'stdio',
          command: 'vsp',
          args: [],
          env: {},
        },
      ],
      'D:/AI/add/lib/standalone-cli.js',
    );
    assert.equal(snippets.length, 6);
    for (const s of snippets) {
      const single = JSON.parse(s.singleServerJson) as Record<string, Record<string, { args: string[]; type?: string }>>;
      const hub = JSON.parse(s.hubJson) as Record<string, Record<string, { args: string[]; type?: string }>>;
      if (s.agentId === 'vscode') {
        assert.equal(single.servers['abap-adt-cspc'].type, 'stdio');
        assert.equal(hub.servers['sap-lens'].type, 'stdio');
      } else {
        assert.equal(single.mcpServers['abap-adt-cspc'].args.includes('--server'), true);
        assert.equal(hub.mcpServers['sap-lens'].args.includes('--with-lens-tools'), true);
      }
    }
  });
});
