import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AgentMcpSnippet,
  McpConnectionsListResult,
  McpConnectionTestResult,
  McpServerConfigEntry,
  McpServerUpsertInput,
  SapEnvTag,
  SapLensPlatformInfo,
  SapSystemInfoSnapshot,
  ServerProfile,
  ServerWritePolicy,
} from '../shared/types.ts';
import { abapDiffApi, refreshTrackerState } from './api.ts';

interface SapConnectionsPanelProps {
  serverProfiles?: Record<string, ServerProfile>;
  serverInfos?: Record<string, SapSystemInfoSnapshot>;
  onSaveServerProfile: (serverName: string, patch: Partial<ServerProfile>) => Promise<void>;
  onProbeServers: () => Promise<void>;
  probingServers?: boolean;
}

interface EditorFormState {
  originalId?: string;
  serverName: string;
  label: string;
  envTag: SapEnvTag | '';
  sapUrl: string;
  sapClient: string;
  sapUser: string;
  sapPassword: string;
  sapLanguage: string;
  sapMode: 'hyperfocused' | 'expert';
  sapAllowedPackages: string;
  sapInsecure: boolean;
  sapEnableTransports: boolean;
  sapAllowTransportableEdits: boolean;
  cliReadOnly: boolean;
  cliBlockFreeSql: boolean;
  useMirror: boolean;
  vspBinaryPath: string;
  mirrorScriptPath: string;
  command: string;
  cwd: string;
  toolCallTimeoutMs: number;
  disabled: boolean;
}

const DEFAULT_WRITE_POLICY: Required<ServerWritePolicy> = {
  allowEditSource: true,
  allowCreateObject: true,
  allowDeleteObject: true,
  allowActivate: true,
  allowTransport: true,
  allowQualityRun: true,
  allowBusinessExec: true,
};

const POLICY_ITEMS: Array<{ key: keyof ServerWritePolicy; label: string }> = [
  { key: 'allowEditSource', label: '改代码' },
  { key: 'allowCreateObject', label: '新建对象' },
  { key: 'allowDeleteObject', label: '删对象' },
  { key: 'allowActivate', label: '激活' },
  { key: 'allowTransport', label: '传输 TR' },
  { key: 'allowQualityRun', label: '质检 / 单测' },
  { key: 'allowBusinessExec', label: '业务造数' },
];

export function SapConnectionsPanel({
  serverProfiles = {},
  serverInfos = {},
  onSaveServerProfile,
  onProbeServers,
  probingServers = false,
}: SapConnectionsPanelProps) {
  const [connList, setConnList] = useState<McpConnectionsListResult | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [restartNeeded, setRestartNeeded] = useState(false);
  const [testResults, setTestResults] = useState<Record<string, McpConnectionTestResult & { testing?: boolean }>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [platformInfo, setPlatformInfo] = useState<SapLensPlatformInfo | null>(null);
  const [importingLocal, setImportingLocal] = useState(false);
  const [agentModalOpen, setAgentModalOpen] = useState(false);
  const [activeAgentId, setActiveAgentId] = useState<AgentMcpSnippet['agentId']>('qoder');
  const [agentSnippetMode, setAgentSnippetMode] = useState<'single' | 'hub'>('single');
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  // Add/Edit Modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [showAdvancedPaths, setShowAdvancedPaths] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [savingForm, setSavingForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formTestResult, setFormTestResult] = useState<McpConnectionTestResult | null>(null);
  const [formTesting, setFormTesting] = useState(false);
  const [form, setForm] = useState<EditorFormState | null>(null);

  const loadConnections = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await abapDiffApi.listMcpConnections();
      setConnList(res);
      setSelectedId((prev) => {
        if (prev && res.servers.some((s) => s.id === prev)) return prev;
        return res.servers[0]?.id ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadPlatformInfo = useCallback(async () => {
    try {
      const info = await abapDiffApi.getPlatformInfo();
      setPlatformInfo(info);
    } catch {
      // ignore on older DSH host builds
    }
  }, []);

  useEffect(() => {
    void loadConnections();
    void loadPlatformInfo();
  }, [loadConnections, loadPlatformInfo]);

  const selectedServerEntry = useMemo(
    () => connList?.servers.find((s) => s.id === selectedId) ?? connList?.servers[0] ?? null,
    [connList, selectedId],
  );

  const openNewEditor = (template: 'dev' | 'test' | 'qas' = 'dev') => {
    const d = connList?.defaults;
    const isQas = template === 'qas';
    const isTest = template === 'test';
    setForm({
      serverName: isQas ? 'abap-adt-qas' : isTest ? 'abap-adt-test' : 'abap-adt-dev',
      label: isQas ? 'QAS 只读' : isTest ? '测试端' : '开发端',
      envTag: isQas ? 'qas' : isTest ? 'sandbox' : 'dev',
      sapUrl: 'https://192.168.1.100:44300',
      sapClient: isQas ? '100' : '200',
      sapUser: '',
      sapPassword: '',
      sapLanguage: 'ZH',
      sapMode: 'hyperfocused',
      sapAllowedPackages: 'Z*,$*',
      sapInsecure: true,
      sapEnableTransports: !isQas,
      sapAllowTransportableEdits: !isQas,
      cliReadOnly: isQas,
      cliBlockFreeSql: false,
      useMirror: Boolean(d?.mirrorAvailable),
      vspBinaryPath: d?.vspBinaryPath ?? '',
      mirrorScriptPath: d?.mirrorScriptPath ?? '',
      command: d?.nodePath ?? 'node',
      cwd: d?.cwd ?? '',
      toolCallTimeoutMs: 600000,
      disabled: false,
    });
    setFormError(null);
    setFormTestResult(null);
    setShowAdvancedPaths(false);
    setShowPassword(false);
    setEditorOpen(true);
  };

  const openEditEditor = (srv: McpServerConfigEntry, asClone = false) => {
    const prof = serverProfiles[srv.serverName];
    const d = connList?.defaults;
    setForm({
      originalId: asClone ? undefined : srv.id,
      serverName: asClone ? `${srv.serverName}-copy` : srv.serverName,
      label: asClone ? `${prof?.label || srv.serverName} 副本` : (prof?.label ?? ''),
      envTag: prof?.envTag ?? (srv.cliReadOnly ? 'qas' : 'dev'),
      sapUrl: srv.sapUrl ?? '',
      sapClient: asClone ? '' : (srv.sapClient ?? '100'),
      sapUser: srv.sapUser ?? '',
      sapPassword: '',
      sapLanguage: srv.sapLanguage ?? 'ZH',
      sapMode: srv.sapMode === 'expert' ? 'expert' : 'hyperfocused',
      sapAllowedPackages: srv.sapAllowedPackages ?? 'Z*,$*',
      sapInsecure: srv.sapInsecure !== false,
      sapEnableTransports: Boolean(srv.sapEnableTransports),
      sapAllowTransportableEdits: Boolean(srv.sapAllowTransportableEdits),
      cliReadOnly: Boolean(srv.cliReadOnly),
      cliBlockFreeSql: Boolean(srv.cliBlockFreeSql),
      useMirror: Boolean(srv.useMirror),
      vspBinaryPath: srv.vspBinaryPath ?? d?.vspBinaryPath ?? '',
      mirrorScriptPath: srv.mirrorScriptPath ?? d?.mirrorScriptPath ?? '',
      command: srv.command || d?.nodePath || 'node',
      cwd: srv.cwd ?? d?.cwd ?? '',
      toolCallTimeoutMs: srv.toolCallTimeoutMs ?? 600000,
      disabled: asClone ? false : Boolean(srv.disabled),
    });
    setFormError(null);
    setFormTestResult(null);
    setShowAdvancedPaths(false);
    setShowPassword(false);
    setEditorOpen(true);
  };

  const handleSaveEditor = async () => {
    if (!form) return;
    setSavingForm(true);
    setFormError(null);
    try {
      const payload: McpServerUpsertInput = {
        ...(form.originalId ? { originalId: form.originalId } : {}),
        serverName: form.serverName.trim(),
        disabled: form.disabled,
        command: form.command.trim(),
        cwd: form.cwd.trim(),
        toolCallTimeoutMs: form.toolCallTimeoutMs,
        sapUrl: form.sapUrl.trim(),
        sapUser: form.sapUser.trim(),
        sapClient: form.sapClient.trim(),
        sapLanguage: form.sapLanguage.trim() || 'ZH',
        ...(form.sapPassword ? { sapPassword: form.sapPassword } : {}),
        sapMode: form.sapMode,
        sapAllowedPackages: form.sapAllowedPackages.trim(),
        sapInsecure: form.sapInsecure,
        sapEnableTransports: form.sapEnableTransports,
        sapAllowTransportableEdits: form.sapAllowTransportableEdits,
        cliReadOnly: form.cliReadOnly,
        cliBlockFreeSql: form.cliBlockFreeSql,
        useMirror: form.useMirror,
        vspBinaryPath: form.vspBinaryPath.trim(),
        mirrorScriptPath: form.mirrorScriptPath.trim(),
      };
      const updated = await abapDiffApi.upsertMcpConnection(payload);
      setConnList(updated);

      const srvKey = form.serverName.trim();
      const created = updated.servers.find((s) => s.serverName === srvKey);
      if (created) setSelectedId(created.id);

      const existingProf = serverProfiles[srvKey];
      await onSaveServerProfile(srvKey, {
        label: form.label.trim() || undefined,
        envTag: (form.envTag || undefined) as SapEnvTag | undefined,
        ...(form.cliReadOnly
          ? { readOnlyLock: true }
          : existingProf?.readOnlyLock === undefined
            ? { readOnlyLock: false }
            : {}),
      });
      await refreshTrackerState();
      void loadPlatformInfo();
      setEditorOpen(false);
      if (platformInfo?.hotReloadSupported) {
        setRestartNeeded(false);
        setNotice(`已保存 ${srvKey} 并即时生效`);
      } else {
        setRestartNeeded(true);
        setNotice(`已保存 ${srvKey}`);
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingForm(false);
    }
  };

  const handleTestCard = async (srv: McpServerConfigEntry) => {
    setTestResults((prev) => ({
      ...prev,
      [srv.id]: { reachable: false, latencyMs: 0, message: '测试中…', testing: true },
    }));
    try {
      const res = await abapDiffApi.testMcpConnection({ id: srv.id, serverName: srv.serverName });
      setTestResults((prev) => ({ ...prev, [srv.id]: res }));
    } catch (err) {
      setTestResults((prev) => ({
        ...prev,
        [srv.id]: {
          reachable: false,
          latencyMs: 0,
          message: err instanceof Error ? err.message : String(err),
        },
      }));
    }
  };

  const handleTestInModal = async () => {
    if (!form) return;
    setFormTesting(true);
    setFormTestResult(null);
    try {
      const res = await abapDiffApi.testMcpConnection({
        ...(form.originalId ? { id: form.originalId } : {}),
        serverName: form.serverName.trim(),
        sapUrl: form.sapUrl.trim(),
        sapUser: form.sapUser.trim(),
        sapClient: form.sapClient.trim(),
        sapLanguage: form.sapLanguage.trim() || 'ZH',
        ...(form.sapPassword ? { sapPassword: form.sapPassword } : {}),
        sapInsecure: form.sapInsecure,
      });
      setFormTestResult(res);
    } catch (err) {
      setFormTestResult({
        reachable: false,
        latencyMs: 0,
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setFormTesting(false);
    }
  };

  const handleToggleDisabled = async (srv: McpServerConfigEntry) => {
    setBusyId(srv.id);
    try {
      const updated = await abapDiffApi.toggleMcpConnection(srv.id, !srv.disabled);
      setConnList(updated);
      void loadPlatformInfo();
      if (platformInfo?.hotReloadSupported) {
        setRestartNeeded(false);
        setNotice(`已${srv.disabled ? '启用' : '停用'} ${srv.serverName} 并即时生效`);
      } else {
        setRestartNeeded(true);
        setNotice(`已${srv.disabled ? '启用' : '停用'} ${srv.serverName}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (srv: McpServerConfigEntry) => {
    if (confirmDeleteId !== srv.id) {
      setConfirmDeleteId(srv.id);
      return;
    }
    setBusyId(srv.id);
    try {
      const updated = await abapDiffApi.deleteMcpConnection(srv.id);
      setConnList(updated);
      setConfirmDeleteId(null);
      void loadPlatformInfo();
      if (platformInfo?.hotReloadSupported) {
        setRestartNeeded(false);
        setNotice(`已删除 ${srv.serverName}`);
      } else {
        setRestartNeeded(true);
        setNotice(`已删除 ${srv.serverName}`);
      }
      setSelectedId(updated.servers[0]?.id ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  const applyRolePreset = async (srv: McpServerConfigEntry, role: 'rw' | 'code_only' | 'ro') => {
    setBusyId(srv.id);
    try {
      if (role === 'rw') {
        await onSaveServerProfile(srv.serverName, {
          readOnlyLock: false,
          writePolicy: { ...DEFAULT_WRITE_POLICY },
        });
        setNotice(`${srv.serverName} 已切为读写模式`);
      } else if (role === 'code_only') {
        await onSaveServerProfile(srv.serverName, {
          readOnlyLock: false,
          writePolicy: {
            allowEditSource: true,
            allowCreateObject: true,
            allowDeleteObject: false,
            allowActivate: false,
            allowTransport: true,
            allowQualityRun: true,
            allowBusinessExec: false,
          },
        });
        setNotice(`${srv.serverName} 已切为仅改码模式`);
      } else {
        await onSaveServerProfile(srv.serverName, {
          readOnlyLock: true,
          writePolicy: {
            allowEditSource: false,
            allowCreateObject: false,
            allowDeleteObject: false,
            allowActivate: false,
            allowTransport: false,
            allowQualityRun: true,
            allowBusinessExec: false,
          },
        });
        setNotice(`${srv.serverName} 已设为只读`);
      }
      await refreshTrackerState();
    } finally {
      setBusyId(null);
    }
  };

  const togglePolicyBit = async (srvName: string, key: keyof ServerWritePolicy) => {
    const prof = serverProfiles[srvName] ?? {};
    const curVal = prof.writePolicy?.[key] !== false;
    await onSaveServerProfile(srvName, {
      writePolicy: {
        ...(prof.writePolicy ?? {}),
        [key]: !curVal,
      },
    });
    await refreshTrackerState();
  };

  const handleImportLocal = async () => {
    setImportingLocal(true);
    setError(null);
    try {
      const res = await abapDiffApi.importDetectedMcpConnections();
      setConnList(res.list);
      if (res.list.servers.length > 0 && !selectedId) {
        setSelectedId(res.list.servers[0].id);
      }
      await refreshTrackerState();
      await loadPlatformInfo();
      setNotice(
        res.imported > 0
          ? `已导入 ${res.imported} 个连接（来源：${res.sources.join(' / ')}）`
          : res.sources.length > 0
            ? `未发现新增连接（已跳过 ${res.skipped} 个同名项）`
            : '未在本机检测到其他 Agent 的 SAP MCP 配置',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setImportingLocal(false);
    }
  };

  const activeAgentSnippet = useMemo(
    () =>
      platformInfo?.agentSnippets?.find((s) => s.agentId === activeAgentId) ??
      platformInfo?.agentSnippets?.[0] ??
      null,
    [platformInfo, activeAgentId],
  );

  const handleCopyAgentJson = async () => {
    if (!activeAgentSnippet) return;
    const text =
      agentSnippetMode === 'hub'
        ? activeAgentSnippet.hubJson
        : activeAgentSnippet.singleServerJson;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSnippet(true);
      setTimeout(() => setCopiedSnippet(false), 1800);
    } catch {
      // ignore clipboard denial
    }
  };

  const activeSrv = selectedServerEntry;
  const activeProf = activeSrv ? serverProfiles[activeSrv.serverName] ?? {} : {};
  const activeInfo = activeSrv ? serverInfos[activeSrv.serverName] : undefined;
  const activeTest = activeSrv ? testResults[activeSrv.id] : undefined;
  const activeRoLocked = Boolean(activeProf.readOnlyLock);

  return (
    <div className="abap-explorer-wrap">
      {/* Header Toolbar */}
      <div className="abap-diff-subbar" style={{ gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <strong style={{ fontSize: 12.5 }}>SAP 权限连接管理</strong>
          {restartNeeded && (
            <span style={{ fontSize: 11.5, color: 'var(--abap-warn)' }}>
              配置已保存，重启 DSH NEXT 后重连生效（下方权限开关已即时生效）
            </span>
          )}
          {!restartNeeded && notice && (
            <span style={{ fontSize: 11.5, color: 'var(--abap-ok)' }}>{notice}</span>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button type="button" className="abap-diff-btn sm primary" onClick={() => openNewEditor('dev')}>
            + 新建连接
          </button>
          {platformInfo && platformInfo.runtimeMode !== 'dsh' && (
            <>
              <button
                type="button"
                className="abap-diff-btn sm"
                disabled={importingLocal}
                onClick={() => void handleImportLocal()}
              >
                {importingLocal ? '导入中…' : '导入本机配置'}
              </button>
              <button
                type="button"
                className="abap-diff-btn sm"
                onClick={() => {
                  setCopiedSnippet(false);
                  setAgentModalOpen(true);
                }}
              >
                接入 Agent
              </button>
            </>
          )}
          <button
            type="button"
            className="abap-diff-btn sm"
            disabled={probingServers}
            onClick={() => void onProbeServers()}
          >
            {probingServers ? '探测中…' : '刷新 SID'}
          </button>
          <button
            type="button"
            className="abap-diff-btn sm ghost"
            disabled={loading}
            onClick={() => void loadConnections()}
          >
            {loading ? '刷新中…' : '刷新'}
          </button>
        </div>
      </div>

      {error && (
        <div className="abap-diff-error" style={{ margin: '8px 14px 0' }}>
          {error}
        </div>
      )}

      {/* Clean Split Master-Detail Layout matching Diff & 速查 */}
      <div className="abap-diff-body">
        {/* Left System List */}
        <div className="abap-diff-sidebar" style={{ width: 290 }}>
          <div style={{ padding: 8, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
            {!connList && loading ? (
              <div style={{ padding: 12, fontSize: 12, color: 'var(--abap-text-3)' }}>加载中…</div>
            ) : !connList || connList.servers.length === 0 ? (
              <div style={{ padding: 12, fontSize: 12, color: 'var(--abap-text-3)' }}>暂无 SAP 连接</div>
            ) : (
              connList.servers.map((srv) => {
                const prof = serverProfiles[srv.serverName] ?? {};
                const info = serverInfos[srv.serverName];
                const isSelected = activeSrv?.id === srv.id;
                const ro = Boolean(prof.readOnlyLock) || Boolean(srv.cliReadOnly);
                const env = (prof.envTag || (srv.cliReadOnly ? 'qas' : 'dev')).toUpperCase();
                return (
                  <button
                    key={srv.id}
                    type="button"
                    className={`abap-diff-file-row explorer-item ${isSelected ? 'selected' : ''}`}
                    style={srv.disabled ? { opacity: 0.55 } : undefined}
                    onClick={() => {
                      setSelectedId(srv.id);
                      setConfirmDeleteId(null);
                    }}
                  >
                    <div className="abap-diff-file-main">
                      <span
                        className="abap-diff-dot"
                        style={{
                          color: srv.disabled
                            ? 'var(--abap-text-3)'
                            : srv.liveConnected
                              ? 'var(--abap-ok)'
                              : 'var(--abap-warn)',
                        }}
                      />
                      <span className="abap-diff-file-name">{srv.serverName}</span>
                      <span className={`abap-tr-pill ${ro ? 'warn' : 'muted'}`} style={{ marginLeft: 'auto' }}>
                        {ro ? '只读' : '读写'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10.5, color: 'var(--abap-text-3)', paddingLeft: 12 }}>
                      <span>{env}</span>
                      <span>·</span>
                      <span>Client {srv.sapClient || '-'}</span>
                      {info?.sid && (
                        <>
                          <span>·</span>
                          <span>{info.sid}</span>
                        </>
                      )}
                      {prof.label && (
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          · {prof.label}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Detail & Permissions Pane */}
        <div style={{ flex: 1, minWidth: 0, overflow: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
          {!activeSrv ? (
            <div className="abap-diff-empty">选择左侧连接或点击「+ 新建连接」。</div>
          ) : (
            <>
              {/* Title + Actions */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', paddingBottom: 10, borderBottom: '1px solid var(--abap-border)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: 15, fontFamily: 'var(--abap-mono)' }}>{activeSrv.serverName}</strong>
                  {activeProf.label && (
                    <span style={{ fontSize: 12.5, color: 'var(--abap-text-2)' }}>{activeProf.label}</span>
                  )}
                  <span className={`abap-env-badge ${activeProf.envTag ?? (activeSrv.cliReadOnly ? 'qas' : 'dev')}`}>
                    {(activeProf.envTag || (activeSrv.cliReadOnly ? 'qas' : 'dev')).toUpperCase()}
                  </span>
                  <span className={`abap-tr-pill ${activeSrv.disabled ? 'muted' : activeSrv.liveConnected ? 'ok' : 'warn'}`}>
                    {activeSrv.disabled ? '已停用' : activeSrv.liveConnected ? '已连接' : '待重启'}
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="abap-diff-btn sm"
                    disabled={Boolean(activeTest?.testing)}
                    onClick={() => void handleTestCard(activeSrv)}
                  >
                    {activeTest?.testing ? '测试中…' : '测试'}
                  </button>
                  <button type="button" className="abap-diff-btn sm" onClick={() => openEditEditor(activeSrv, false)}>
                    编辑
                  </button>
                  <button type="button" className="abap-diff-btn sm" onClick={() => openEditEditor(activeSrv, true)}>
                    复制
                  </button>
                  <button
                    type="button"
                    className="abap-diff-btn sm"
                    disabled={busyId === activeSrv.id}
                    onClick={() => void handleToggleDisabled(activeSrv)}
                  >
                    {activeSrv.disabled ? '启用' : '停用'}
                  </button>
                  <button
                    type="button"
                    className={`abap-diff-btn sm ${confirmDeleteId === activeSrv.id ? 'danger' : 'ghost'}`}
                    disabled={busyId === activeSrv.id}
                    onClick={() => void handleDelete(activeSrv)}
                  >
                    {confirmDeleteId === activeSrv.id ? '确认删除?' : '删除'}
                  </button>
                </div>
              </div>

              {activeTest && (
                <div
                  style={{
                    fontSize: 12,
                    padding: '6px 10px',
                    borderRadius: 6,
                    border: '1px solid var(--abap-border)',
                    color: activeTest.testing
                      ? 'var(--abap-text-2)'
                      : activeTest.reachable && activeTest.authOk !== false
                        ? 'var(--abap-ok)'
                        : 'var(--abap-err)',
                    background: 'var(--abap-surface-subtle)',
                  }}
                >
                  {activeTest.message}
                </div>
              )}

              {/* Aligned Property Table */}
              <table className="abap-conn-table">
                <tbody>
                  <tr>
                    <th>SAP 地址</th>
                    <td className="mono">{activeSrv.sapUrl || '-'}</td>
                    <th>Client / SID</th>
                    <td className="mono">
                      {activeSrv.sapClient || '-'}
                      {activeInfo?.sid ? ` · ${activeInfo.sid}` : ''}
                    </td>
                  </tr>
                  <tr>
                    <th>登录账号</th>
                    <td className="mono">
                      {activeSrv.sapUser || '-'} ({activeSrv.sapLanguage || 'ZH'})
                    </td>
                    <th>工具模式</th>
                    <td className="mono">{activeSrv.sapMode || 'hyperfocused'}</td>
                  </tr>
                  <tr>
                    <th>开发包</th>
                    <td className="mono">{activeSrv.sapAllowedPackages || '不限'}</td>
                    <th>进程权限</th>
                    <td>
                      {activeSrv.cliReadOnly ? '只读' : '读写'}
                      {activeSrv.sapEnableTransports ? ' · 允许传输' : ''}
                      {activeSrv.cliBlockFreeSql ? ' · 禁用自由 SQL' : ''}
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* Clean Permissions Panel */}
              <div className="abap-conn-perm-box">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <strong style={{ fontSize: 12.5 }}>权限控制</strong>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={activeRoLocked}
                        onChange={() => void onSaveServerProfile(activeSrv.serverName, { readOnlyLock: !activeRoLocked })}
                      />
                      <span>只读锁定（即时拦截写操作）</span>
                    </label>
                  </div>

                  <div className="abap-diff-segmented">
                    <button
                      type="button"
                      className={`abap-diff-seg-btn ${!activeRoLocked && !POLICY_ITEMS.some((p) => activeProf.writePolicy?.[p.key] === false) ? 'active' : ''}`}
                      disabled={busyId === activeSrv.id}
                      onClick={() => void applyRolePreset(activeSrv, 'rw')}
                    >
                      读写
                    </button>
                    <button
                      type="button"
                      className={`abap-diff-seg-btn ${!activeRoLocked && activeProf.writePolicy?.allowEditSource !== false && activeProf.writePolicy?.allowActivate === false ? 'active' : ''}`}
                      disabled={busyId === activeSrv.id}
                      onClick={() => void applyRolePreset(activeSrv, 'code_only')}
                    >
                      仅改码
                    </button>
                    <button
                      type="button"
                      className={`abap-diff-seg-btn ${activeRoLocked ? 'active' : ''}`}
                      disabled={busyId === activeSrv.id}
                      onClick={() => void applyRolePreset(activeSrv, 'ro')}
                    >
                      只读
                    </button>
                  </div>
                </div>

                {!activeRoLocked && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: 6, paddingTop: 4 }}>
                    {POLICY_ITEMS.map((item) => {
                      const allowed = activeProf.writePolicy?.[item.key] !== false;
                      return (
                        <label
                          key={item.key}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            padding: '6px 9px',
                            borderRadius: 6,
                            border: '1px solid var(--abap-border)',
                            background: 'var(--abap-surface)',
                            fontSize: 12,
                            cursor: 'pointer',
                            color: allowed ? 'var(--abap-text)' : 'var(--abap-text-3)',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={allowed}
                            onChange={() => void togglePolicyBit(activeSrv.serverName, item.key)}
                          />
                          <span>{item.label}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Add / Edit / Clone Connection Modal */}
      {editorOpen && form && (
        <div className="abap-conn-modal-backdrop" onMouseDown={() => setEditorOpen(false)}>
          <div className="abap-conn-modal" onMouseDown={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <strong style={{ fontSize: 14 }}>
                {form.originalId ? `编辑连接 · ${form.serverName}` : '新建 SAP 连接'}
              </strong>
              {!form.originalId && (
                <div style={{ display: 'flex', gap: 4 }}>
                  <button type="button" className="abap-diff-btn sm" onClick={() => openNewEditor('dev')}>
                    开发读写
                  </button>
                  <button type="button" className="abap-diff-btn sm" onClick={() => openNewEditor('test')}>
                    测试端
                  </button>
                  <button type="button" className="abap-diff-btn sm" onClick={() => openNewEditor('qas')}>
                    只读
                  </button>
                </div>
              )}
            </div>

            {formError && <div className="abap-diff-error">{formError}</div>}

            <div className="abap-conn-form-grid">
              <label className="abap-conn-field">
                <span>连接名 *</span>
                <input
                  type="text"
                  className="abap-diff-search"
                  style={{ fontFamily: 'var(--abap-mono)', paddingLeft: 9 }}
                  placeholder="abap-adt-dev"
                  value={form.serverName}
                  onChange={(e) => setForm({ ...form, serverName: e.target.value.trim() })}
                />
              </label>

              <label className="abap-conn-field">
                <span>环境与备注</span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <select
                    className="abap-diff-btn sm"
                    value={form.envTag}
                    onChange={(e) => setForm({ ...form, envTag: e.target.value as SapEnvTag | '' })}
                  >
                    <option value="dev">DEV</option>
                    <option value="sandbox">SANDBOX</option>
                    <option value="qas">QAS</option>
                    <option value="prd">PRD</option>
                    <option value="custom">自定义</option>
                  </select>
                  <input
                    type="text"
                    className="abap-diff-search"
                    style={{ flex: 1, paddingLeft: 9 }}
                    placeholder="备注名称"
                    value={form.label}
                    onChange={(e) => setForm({ ...form, label: e.target.value })}
                  />
                </div>
              </label>

              <label className="abap-conn-field" style={{ gridColumn: '1 / -1' }}>
                <span>SAP 地址 *</span>
                <input
                  type="text"
                  className="abap-diff-search"
                  style={{ fontFamily: 'var(--abap-mono)', paddingLeft: 9 }}
                  placeholder="https://host:44300"
                  value={form.sapUrl}
                  onChange={(e) => setForm({ ...form, sapUrl: e.target.value })}
                />
              </label>

              <label className="abap-conn-field">
                <span>Client *</span>
                <input
                  type="text"
                  className="abap-diff-search"
                  style={{ fontFamily: 'var(--abap-mono)', paddingLeft: 9 }}
                  placeholder="200"
                  value={form.sapClient}
                  onChange={(e) => setForm({ ...form, sapClient: e.target.value.trim() })}
                />
              </label>

              <label className="abap-conn-field">
                <span>语言</span>
                <input
                  type="text"
                  className="abap-diff-search"
                  style={{ fontFamily: 'var(--abap-mono)', paddingLeft: 9 }}
                  placeholder="ZH"
                  value={form.sapLanguage}
                  onChange={(e) => setForm({ ...form, sapLanguage: e.target.value.toUpperCase() })}
                />
              </label>

              <label className="abap-conn-field">
                <span>用户名 *</span>
                <input
                  type="text"
                  className="abap-diff-search"
                  style={{ fontFamily: 'var(--abap-mono)', paddingLeft: 9 }}
                  value={form.sapUser}
                  onChange={(e) => setForm({ ...form, sapUser: e.target.value })}
                />
              </label>

              <label className="abap-conn-field">
                <span>{form.originalId ? '密码（留空不改）' : '密码 *'}</span>
                <div style={{ display: 'flex', gap: 4 }}>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    className="abap-diff-search"
                    style={{ flex: 1, fontFamily: 'var(--abap-mono)', paddingLeft: 9 }}
                    placeholder={form.originalId ? '留空保持原密码' : '输入密码'}
                    value={form.sapPassword}
                    onChange={(e) => setForm({ ...form, sapPassword: e.target.value })}
                  />
                  <button type="button" className="abap-diff-btn sm" onClick={() => setShowPassword((v) => !v)}>
                    {showPassword ? '隐藏' : '显示'}
                  </button>
                </div>
              </label>

              <label className="abap-conn-field">
                <span>模式</span>
                <select
                  className="abap-diff-btn sm"
                  value={form.sapMode}
                  onChange={(e) => setForm({ ...form, sapMode: e.target.value as 'hyperfocused' | 'expert' })}
                >
                  <option value="hyperfocused">hyperfocused</option>
                  <option value="expert">expert</option>
                </select>
              </label>

              <label className="abap-conn-field">
                <span>允许开发包</span>
                <input
                  type="text"
                  className="abap-diff-search"
                  style={{ fontFamily: 'var(--abap-mono)', paddingLeft: 9 }}
                  placeholder="Z*,$*"
                  value={form.sapAllowedPackages}
                  onChange={(e) => setForm({ ...form, sapAllowedPackages: e.target.value })}
                />
              </label>
            </div>

            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', padding: '4px 0', fontSize: 12 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={form.cliReadOnly}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      cliReadOnly: e.target.checked,
                      ...(e.target.checked ? { sapEnableTransports: false, sapAllowTransportableEdits: false } : {}),
                    })
                  }
                />
                <span>进程只读 (--read-only)</span>
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={form.sapEnableTransports}
                  disabled={form.cliReadOnly}
                  onChange={(e) => setForm({ ...form, sapEnableTransports: e.target.checked })}
                />
                <span>允许传输</span>
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={form.sapAllowTransportableEdits}
                  disabled={form.cliReadOnly}
                  onChange={(e) => setForm({ ...form, sapAllowTransportableEdits: e.target.checked })}
                />
                <span>允许修改传输对象</span>
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={form.cliBlockFreeSql}
                  onChange={(e) => setForm({ ...form, cliBlockFreeSql: e.target.checked })}
                />
                <span>禁用自由 SQL</span>
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={form.sapInsecure}
                  onChange={(e) => setForm({ ...form, sapInsecure: e.target.checked })}
                />
                <span>忽略自签名证书</span>
              </label>
            </div>

            <div>
              <button
                type="button"
                className="abap-diff-btn sm ghost"
                onClick={() => setShowAdvancedPaths((v) => !v)}
              >
                {showAdvancedPaths ? '收起路径 ▴' : '高级路径 ▾'}
              </button>
              {showAdvancedPaths && (
                <div className="abap-conn-form-grid" style={{ marginTop: 8 }}>
                  <label className="abap-conn-field" style={{ gridColumn: '1 / -1' }}>
                    <span>vsp 路径 *</span>
                    <input
                      type="text"
                      className="abap-diff-search"
                      style={{ fontFamily: 'var(--abap-mono)', paddingLeft: 9 }}
                      value={form.vspBinaryPath}
                      onChange={(e) => setForm({ ...form, vspBinaryPath: e.target.value })}
                    />
                  </label>
                  <label className="abap-conn-field">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <input
                        type="checkbox"
                        checked={form.useMirror}
                        onChange={(e) => setForm({ ...form, useMirror: e.target.checked })}
                      />
                      Mirror 脚本路径
                    </span>
                    <input
                      type="text"
                      className="abap-diff-search"
                      style={{ fontFamily: 'var(--abap-mono)', paddingLeft: 9 }}
                      disabled={!form.useMirror}
                      value={form.mirrorScriptPath}
                      onChange={(e) => setForm({ ...form, mirrorScriptPath: e.target.value })}
                    />
                  </label>
                  <label className="abap-conn-field">
                    <span>工作目录</span>
                    <input
                      type="text"
                      className="abap-diff-search"
                      style={{ fontFamily: 'var(--abap-mono)', paddingLeft: 9 }}
                      value={form.cwd}
                      onChange={(e) => setForm({ ...form, cwd: e.target.value })}
                    />
                  </label>
                </div>
              )}
            </div>

            {formTestResult && (
              <div
                style={{
                  fontSize: 12,
                  padding: '6px 10px',
                  borderRadius: 6,
                  border: '1px solid var(--abap-border)',
                  background: 'var(--abap-surface-subtle)',
                  color: formTestResult.reachable && formTestResult.authOk !== false ? 'var(--abap-ok)' : 'var(--abap-err)',
                }}
              >
                {formTestResult.message}
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 4 }}>
              <button type="button" className="abap-diff-btn" disabled={formTesting} onClick={() => void handleTestInModal()}>
                {formTesting ? '测试中…' : '测试连接'}
              </button>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="abap-diff-btn ghost" onClick={() => setEditorOpen(false)}>
                  取消
                </button>
                <button type="button" className="abap-diff-btn primary" disabled={savingForm} onClick={() => void handleSaveEditor()}>
                  {savingForm ? '保存中…' : '保存'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Agent MCP Proxy Snippet Modal (Qoder / Cursor / Claude / VS Code / Antigravity / Windsurf) */}
      {agentModalOpen && platformInfo?.agentSnippets && (
        <div
          className="abap-conn-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAgentModalOpen(false);
          }}
        >
          <div className="abap-conn-modal" style={{ maxWidth: 680 }}>
            <div className="abap-conn-modal-header">
              <strong>接入外部 AI Agent（MCP 代理）</strong>
              <button type="button" className="abap-diff-btn sm ghost" onClick={() => setAgentModalOpen(false)}>
                ×
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <div className="abap-diff-seg">
                {platformInfo.agentSnippets.map((item) => (
                  <button
                    key={item.agentId}
                    type="button"
                    className={activeAgentId === item.agentId ? 'active' : ''}
                    onClick={() => {
                      setActiveAgentId(item.agentId);
                      setCopiedSnippet(false);
                    }}
                  >
                    {item.agentLabel}
                  </button>
                ))}
              </div>
              <div className="abap-diff-seg">
                <button
                  type="button"
                  className={agentSnippetMode === 'single' ? 'active' : ''}
                  onClick={() => {
                    setAgentSnippetMode('single');
                    setCopiedSnippet(false);
                  }}
                >
                  透明代理
                </button>
                <button
                  type="button"
                  className={agentSnippetMode === 'hub' ? 'active' : ''}
                  onClick={() => {
                    setAgentSnippetMode('hub');
                    setCopiedSnippet(false);
                  }}
                >
                  聚合 + 诊断工具
                </button>
              </div>
            </div>

            {activeAgentSnippet && (
              <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: 11.5, color: 'var(--abap-text-2)' }}>
                  <span>{activeAgentSnippet.configPathHint}</span>
                  <button type="button" className="abap-diff-btn sm primary" onClick={() => void handleCopyAgentJson()}>
                    {copiedSnippet ? '已复制' : '复制 JSON'}
                  </button>
                </div>
                <pre className="abap-agent-code">
                  {agentSnippetMode === 'hub'
                    ? activeAgentSnippet.hubJson
                    : activeAgentSnippet.singleServerJson}
                </pre>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
