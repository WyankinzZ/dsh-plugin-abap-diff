import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { explainSapError } from '../shared/sap-error-hints.ts';
import type {
  ConversationSummary,
  DiffDetailResponse,
  QualityCheckBadge,
  QualityCheckKind,
  SapEnvTag,
  SapObjectRef,
  ServerProfile,
  StorageStats,
  TouchedObjectRecord,
  TrackingSession,
  TrackingSessionSummary,
} from '../shared/types.ts';
import {
  countEmptyClosedSessions,
  filterVisibleSessions,
  resolveSelectedSessionId,
} from '../shared/session-filter.ts';
import {
  abapDiffApi,
  consumePendingConversationFocus,
  getTrackerSnapshot,
  refreshTrackerState,
  subscribeConversationFocus,
  subscribeTrackerState,
} from './api.ts';
import { AbapFlowStudio, type AbapFlowExternalTarget } from './AbapFlowStudio.tsx';
import {
  BusinessWorkbenchPanel,
  type BizSubView,
  type BusinessExternalNavTarget,
} from './BusinessWorkbenchPanel.tsx';
import { sendToCopilotChat } from './copilot-bridge.ts';
import { CustomSelect, type CustomSelectOption } from './CustomSelect.tsx';
import { DiffViewer } from './DiffViewer.tsx';
import { McpMonitorPanel } from './McpMonitorPanel.tsx';
import {
  buildAddUnitTestsPrompt,
  buildBatchActivatePrompt,
  buildBusinessUatChecklistPrompt,
  buildFixQualityPrompt,
  buildTsChecklistPrompt,
  readDefaultTransportPref,
  writeDefaultTransportPref,
} from './prompt-templates.ts';
import { SapConnectionsPanel } from './SapConnectionsPanel.tsx';
import {
  SapExplorerPanel,
  type ExplorerRadarNavTarget,
  type ExplorerSubView,
} from './SapExplorerPanel.tsx';
import { ensureAbapDiffStyles } from './styles.ts';

interface SelectionKey {
  filePath: string;
  turn: string; // 'all' | String(turnIndex)
}

type GroupMode = 'turns' | 'server' | 'transport' | 'type';
type WorkbenchTab = 'diff' | 'explorer' | 'flow' | 'business' | 'mcp' | 'connections';

interface SapLensExternalNavPayload {
  tab?: WorkbenchTab;
  bizSubView?: BizSubView;
  explorerSubView?: ExplorerSubView;
  flowMode?: 'macro' | 'micro' | 'missing' | 'field_trace';
  serverName?: string;
  targetServerName?: string;
  objectType?: string;
  objectName?: string;
  highlightLine?: number;
  tableName?: string;
  functionName?: string;
  trkorr?: string;
  demoId?: string;
}

const VALID_WORKBENCH_TABS = new Set<WorkbenchTab>([
  'diff',
  'explorer',
  'flow',
  'business',
  'mcp',
  'connections',
]);

function readInitialWorkbenchTab(): WorkbenchTab {
  if (typeof window !== 'undefined') {
    const win = window as unknown as {
      __SAP_LENS_MODE__?: string;
      __SAP_LENS_INITIAL_NAV__?: SapLensExternalNavPayload;
    };
    const navTab = win.__SAP_LENS_INITIAL_NAV__?.tab;
    if (navTab && VALID_WORKBENCH_TABS.has(navTab)) return navTab;
    if (win.__SAP_LENS_MODE__ === 'antigravity') return 'flow';
  }
  return 'diff';
}

const ONLY_CHANGED_STORAGE_KEY = 'abap-diff:only-changed-sessions';

function readInitialOnlyChanged(): boolean {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(ONLY_CHANGED_STORAGE_KEY) !== 'false';
    }
  } catch {
    // ignore storage errors
  }
  return true;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function triggerBrowserDownload(filename: string, content: string, contentType: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const blob = new Blob([content], { type: contentType });
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

function ToggleSwitch({
  checked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="abap-diff-switch-row">
      <span>{label}</span>
      <span className="abap-diff-switch">
        <input
          type="checkbox"
          disabled={disabled}
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="abap-diff-switch-track" />
      </span>
    </label>
  );
}

function DiffRatioBlocks({ additions, deletions }: { additions: number; deletions: number }) {
  const total = additions + deletions;
  if (total === 0) return null;
  const slots = 5;
  const addCount = total > 0 ? Math.max(additions > 0 ? 1 : 0, Math.round((additions / total) * slots)) : 0;
  const delCount = Math.min(slots - addCount, deletions > 0 ? Math.max(1, slots - addCount) : 0);
  const blocks: Array<'add' | 'del' | 'neutral'> = [];
  for (let i = 0; i < slots; i++) {
    if (i < addCount) blocks.push('add');
    else if (i < addCount + delCount) blocks.push('del');
    else blocks.push('neutral');
  }
  return (
    <span className="abap-diff-blocks" aria-hidden="true">
      {blocks.map((kind, idx) => (
        <span
          key={idx}
          className={`abap-diff-block-unit ${kind === 'add' ? 'add' : kind === 'del' ? 'del' : ''}`}
        />
      ))}
    </span>
  );
}

export function AbapDiffWorkbench() {
  ensureAbapDiffStyles();

  const [snapshot, setSnapshot] = useState(getTrackerSnapshot);
  const [activeTab, setActiveTab] = useState<WorkbenchTab>(readInitialWorkbenchTab);
  const [sessions, setSessions] = useState<TrackingSessionSummary[]>([]);
  const [onlyChangedSessions, setOnlyChangedSessions] = useState<boolean>(readInitialOnlyChanged);
  const [onlyInactive, setOnlyInactive] = useState(false);
  const [onlyQualityIssue, setOnlyQualityIssue] = useState(false);
  const [focusMcpEventId, setFocusMcpEventId] = useState<string | null>(null);
  const [explorerTarget, setExplorerTarget] = useState<(SapObjectRef & { serverName?: string; jumpLine?: number }) | null>(null);
  const [explorerRadarNav, setExplorerRadarNav] = useState<ExplorerRadarNavTarget | null>(null);
  const [flowTarget, setFlowTarget] = useState<AbapFlowExternalTarget | null>(null);
  const [bizTableTarget, setBizTableTarget] = useState<{ serverName?: string; tableName: string } | null>(null);
  const [bizExternalNav, setBizExternalNav] = useState<BusinessExternalNavTarget | null>(null);
  const [defaultTransport, setDefaultTransport] = useState<string>(readDefaultTransportPref);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [sessionDetail, setSessionDetail] = useState<TrackingSession | null>(null);
  const [selectedConversationId, setSelectedConversationId] = useState<string>('all');
  const [groupMode, setGroupMode] = useState<GroupMode>('turns');
  const [filterText, setFilterText] = useState('');
  const [selection, setSelection] = useState<SelectionKey | null>(null);
  const [diffDetail, setDiffDetail] = useState<DiffDetailResponse | null>(null);
  const [diffLoading, setDiffLoading] = useState(false);
  const [diffError, setDiffError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [reconciling, setReconciling] = useState(false);
  const [reconcileNotice, setReconcileNotice] = useState<string | null>(null);
  const [qualityBusy, setQualityBusy] = useState(false);
  const [qualityMenuOpen, setQualityMenuOpen] = useState(false);
  const [promptMenuOpen, setPromptMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [confirmDeleteSession, setConfirmDeleteSession] = useState(false);
  const [copiedRepo, setCopiedRepo] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const qualityMenuRef = useRef<HTMLDivElement | null>(null);
  const promptMenuRef = useRef<HTMLDivElement | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  const [showSettings, setShowSettings] = useState(false);
  const [maxSessionsInput, setMaxSessionsInput] = useState('50');
  const [maxMcpEventsInput, setMaxMcpEventsInput] = useState('300');
  const [probingServers, setProbingServers] = useState(false);
  const [storageStats, setStorageStats] = useState<StorageStats | null>(null);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [settingsNotice, setSettingsNotice] = useState<string | null>(null);

  const pendingFocusRef = useRef<string | null>(null);
  const pendingJumpRef = useRef<{
    trackingSessionId?: string;
    filePath: string;
    turnIndex?: number;
  } | null>(null);

  useEffect(() => {
    if (!confirmDeleteSession) return;
    const t = setTimeout(() => setConfirmDeleteSession(false), 3000);
    return () => clearTimeout(t);
  }, [confirmDeleteSession]);

  useEffect(() => {
    setConfirmDeleteSession(false);
  }, [selectedSessionId]);

  useEffect(() => {
    setSnapshot(getTrackerSnapshot());
    return subscribeTrackerState(() => {
      setSnapshot(getTrackerSnapshot());
    });
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const applyNav = (payload?: SapLensExternalNavPayload | null) => {
      if (!payload || typeof payload !== 'object') return;
      const srv = typeof payload.serverName === 'string' && payload.serverName.trim() ? payload.serverName.trim() : undefined;
      const tgtSrv =
        typeof payload.targetServerName === 'string' && payload.targetServerName.trim()
          ? payload.targetServerName.trim()
          : undefined;
      const tbl = typeof payload.tableName === 'string' && payload.tableName.trim() ? payload.tableName.trim().toUpperCase() : undefined;
      const obj = typeof payload.objectName === 'string' && payload.objectName.trim() ? payload.objectName.trim().toUpperCase() : undefined;
      const objType = typeof payload.objectType === 'string' && payload.objectType.trim() ? payload.objectType.trim().toUpperCase() : 'PROG';
      const fn = typeof payload.functionName === 'string' && payload.functionName.trim() ? payload.functionName.trim().toUpperCase() : undefined;
      const tr = typeof payload.trkorr === 'string' && payload.trkorr.trim() ? payload.trkorr.trim().toUpperCase() : undefined;
      const line = typeof payload.highlightLine === 'number' && payload.highlightLine > 0 ? payload.highlightLine : undefined;

      if (tbl) {
        setBizTableTarget({ tableName: tbl, ...(srv ? { serverName: srv } : {}) });
      }
      if (payload.bizSubView || fn || (payload.tab === 'business' && payload.demoId)) {
        setBizExternalNav({
          ...(payload.bizSubView ? { subView: payload.bizSubView } : fn ? { subView: 'payload' } : {}),
          ...(srv ? { serverName: srv } : {}),
          ...(fn ? { functionName: fn } : {}),
          ...(payload.demoId ? { demoId: payload.demoId } : {}),
        });
      }
      if (payload.explorerSubView || tr || (payload.tab === 'explorer' && payload.demoId)) {
        setExplorerRadarNav({
          ...(payload.explorerSubView ? { subView: payload.explorerSubView } : tr ? { subView: 'tr_radar' } : {}),
          ...(srv ? { serverName: srv } : {}),
          ...(tgtSrv ? { targetServerName: tgtSrv } : {}),
          ...(tr ? { trkorr: tr } : {}),
          ...(payload.demoId ? { demoId: payload.demoId } : {}),
        });
      }
      if (obj && (payload.tab === 'flow' || payload.flowMode)) {
        setFlowTarget({
          objectType: objType,
          objectName: obj,
          ...(srv ? { serverName: srv } : {}),
          ...(line ? { highlightLine: line } : {}),
          ...(payload.flowMode ? { flowMode: payload.flowMode } : {}),
        });
      } else if (obj && (payload.tab === 'explorer' || (!payload.tab && !tbl && !tr && !fn))) {
        setExplorerTarget({
          objectType: objType,
          objectName: obj,
          ...(srv ? { serverName: srv } : {}),
          ...(line ? { jumpLine: line } : {}),
        });
      }

      if (payload.tab && VALID_WORKBENCH_TABS.has(payload.tab)) {
        setActiveTab(payload.tab);
      } else if (payload.bizSubView || tbl || fn) {
        setActiveTab('business');
      } else if (payload.explorerSubView || tr) {
        setActiveTab('explorer');
      } else if (payload.flowMode) {
        setActiveTab('flow');
      } else if (obj) {
        setActiveTab('explorer');
      }
    };

    const win = window as unknown as { __SAP_LENS_INITIAL_NAV__?: SapLensExternalNavPayload | null };
    if (win.__SAP_LENS_INITIAL_NAV__) {
      const initial = win.__SAP_LENS_INITIAL_NAV__;
      win.__SAP_LENS_INITIAL_NAV__ = null;
      applyNav(initial);
    }

    const onNav = (ev: Event) => {
      applyNav((ev as CustomEvent<SapLensExternalNavPayload>).detail);
    };
    window.addEventListener('sap-lens:navigate', onNav);
    return () => window.removeEventListener('sap-lens:navigate', onNav);
  }, []);

  const state = snapshot.state;
  const version = state?.version ?? 0;
  const diffVersion = state?.diffVersion ?? version;
  const mcpVersion = state?.mcpVersion ?? version;

  useEffect(() => {
    if (state?.settings) {
      setMaxSessionsInput(String(state.settings.maxSessions));
      setMaxMcpEventsInput(String(state.settings.maxMcpEvents ?? 300));
    }
  }, [state?.settings?.maxSessions, state?.settings?.maxMcpEvents]);

  const loadStorageStats = useCallback(async () => {
    try {
      const res = await abapDiffApi.getStorageStats();
      setStorageStats(res.stats);
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    if (showSettings) {
      void loadStorageStats();
    }
  }, [showSettings, diffVersion, loadStorageStats]);

  useEffect(() => {
    const initial = consumePendingConversationFocus();
    if (initial) {
      pendingFocusRef.current = initial;
    }
    return subscribeConversationFocus(() => {
      const next = consumePendingConversationFocus();
      if (next) {
        pendingFocusRef.current = next;
        if (sessionDetail?.conversations?.some((c) => c.dshSessionId === next)) {
          setSelectedConversationId(next);
          pendingFocusRef.current = null;
        }
      }
    });
  }, [sessionDetail]);

  const visibleSessions = useMemo(
    () => filterVisibleSessions(sessions, onlyChangedSessions),
    [sessions, onlyChangedSessions],
  );
  const emptyClosedCount = useMemo(() => countEmptyClosedSessions(sessions), [sessions]);

  const reloadSessions = useCallback(async () => {
    try {
      const res = await abapDiffApi.listSessions();
      setSessions(res.sessions);
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    setSelectedSessionId((prev) =>
      resolveSelectedSessionId(visibleSessions, prev, state?.activeSessionId),
    );
  }, [visibleSessions, state?.activeSessionId]);

  useEffect(() => {
    void reloadSessions();
  }, [diffVersion, reloadSessions]);

  useEffect(() => {
    if (!selectedSessionId) {
      setSessionDetail(null);
      return;
    }
    let cancelled = false;
    void abapDiffApi
      .getSession(selectedSessionId)
      .then((res) => {
        if (!cancelled) setSessionDetail(res.session);
      })
      .catch(() => {
        if (!cancelled) setSessionDetail(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedSessionId, diffVersion]);

  useEffect(() => {
    if (!sessionDetail) {
      setSelectedConversationId('all');
      return;
    }
    const convs = sessionDetail.conversations ?? [];
    const pending = pendingFocusRef.current;
    if (pending) {
      if (convs.some((c) => c.dshSessionId === pending)) {
        setSelectedConversationId(pending);
      } else {
        setSelectedConversationId('all');
      }
      pendingFocusRef.current = null;
      return;
    }
    if (
      selectedConversationId !== 'all' &&
      !convs.some((c) => c.dshSessionId === selectedConversationId)
    ) {
      setSelectedConversationId('all');
    }
  }, [sessionDetail, selectedConversationId]);

  const conversations: ConversationSummary[] = sessionDetail?.conversations ?? [];

  const conversationLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of conversations) {
      map.set(c.dshSessionId, c.title);
    }
    return map;
  }, [conversations]);

  const activeConversation = useMemo(() => {
    if (selectedConversationId === 'all') return null;
    return conversations.find((c) => c.dshSessionId === selectedConversationId) ?? null;
  }, [conversations, selectedConversationId]);

  const effectiveSessionFiles = useMemo(() => {
    if (!sessionDetail) return [];
    if (selectedConversationId === 'all') return sessionDetail.files;
    return activeConversation?.files ?? [];
  }, [sessionDetail, selectedConversationId, activeConversation]);

  const inactiveCount = useMemo(
    () => effectiveSessionFiles.filter((f) => f.active === false).length,
    [effectiveSessionFiles],
  );

  const qualityIssueCount = useMemo(
    () =>
      effectiveSessionFiles.filter((f) => {
        const badges = [f.quality?.syntax, f.quality?.atc, f.quality?.unitTest];
        return badges.some((b) => b && (b.status === 'fail' || b.status === 'error' || b.status === 'warn' || b.stale));
      }).length,
    [effectiveSessionFiles],
  );

  useEffect(() => {
    if (inactiveCount === 0 && onlyInactive) {
      setOnlyInactive(false);
    }
  }, [inactiveCount, onlyInactive]);

  useEffect(() => {
    if (qualityIssueCount === 0 && onlyQualityIssue) {
      setOnlyQualityIssue(false);
    }
  }, [qualityIssueCount, onlyQualityIssue]);

  useEffect(() => {
    if (!sessionDetail) {
      setSelection(null);
      return;
    }

    const pendingJump = pendingJumpRef.current;
    if (
      pendingJump &&
      (!pendingJump.trackingSessionId || pendingJump.trackingSessionId === sessionDetail.id)
    ) {
      pendingJumpRef.current = null;
      const turnStr = pendingJump.turnIndex ? String(pendingJump.turnIndex) : 'all';
      const hasExactTurnFile =
        turnStr !== 'all' &&
        sessionDetail.turns.some(
          (t) => String(t.turnIndex) === turnStr && t.files.some((f) => f.filePath === pendingJump.filePath),
        );
      if (hasExactTurnFile) {
        setGroupMode('turns');
        setSelection({ filePath: pendingJump.filePath, turn: turnStr });
        return;
      }
      if (sessionDetail.files.some((f) => f.filePath === pendingJump.filePath)) {
        setGroupMode('server');
        setSelection({ filePath: pendingJump.filePath, turn: 'all' });
        return;
      }
    }

    if (groupMode !== 'turns') {
      const exists =
        selection &&
        selection.turn === 'all' &&
        effectiveSessionFiles.some((f) => f.filePath === selection.filePath);
      if (!exists) {
        const first = effectiveSessionFiles[0];
        setSelection(first ? { filePath: first.filePath, turn: 'all' } : null);
      }
    } else {
      const turnsDesc = [...sessionDetail.turns]
        .filter((t) =>
          selectedConversationId === 'all'
            ? true
            : (t.dshSessionId || '__unscoped__') === selectedConversationId,
        )
        .reverse();
      const exists =
        selection &&
        selection.turn !== 'all' &&
        turnsDesc.some(
          (t) =>
            String(t.turnIndex) === selection.turn &&
            t.files.some((f) => f.filePath === selection.filePath),
        );
      if (!exists) {
        for (const t of turnsDesc) {
          if (t.files.length > 0) {
            setSelection({ filePath: t.files[0].filePath, turn: String(t.turnIndex) });
            return;
          }
        }
        const first = effectiveSessionFiles[0];
        setSelection(first ? { filePath: first.filePath, turn: 'all' } : null);
      }
    }
  }, [sessionDetail, groupMode, selectedConversationId, effectiveSessionFiles]);

  useEffect(() => {
    if (!selectedSessionId || !selection) {
      setDiffDetail(null);
      setDiffError(null);
      return;
    }
    let cancelled = false;
    setDiffLoading(true);
    setDiffError(null);
    const convParam =
      selection.turn === 'all' && selectedConversationId !== 'all'
        ? selectedConversationId
        : undefined;
    void abapDiffApi
      .getDiff(selectedSessionId, selection.filePath, selection.turn, convParam)
      .then((res) => {
        if (!cancelled) {
          setDiffDetail(res.diff);
          setDiffLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setDiffError(err instanceof Error ? err.message : String(err));
          setDiffLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedSessionId, selection?.filePath, selection?.turn, selectedConversationId, diffVersion]);

  const handleToggleTracking = async () => {
    setBusyAction(true);
    try {
      if (state?.recording) {
        const res = await abapDiffApi.stopSession();
        if (res.session && (!onlyChangedSessions || res.session.files.length > 0)) {
          setSelectedSessionId(res.session.id);
        } else {
          setSelectedSessionId(null);
        }
      } else {
        const res = await abapDiffApi.startSession();
        setSelectedSessionId(res.session.id);
      }
      await refreshTrackerState();
      await reloadSessions();
    } finally {
      setBusyAction(false);
    }
  };

  const handleToggleOnlyChanged = (checked: boolean) => {
    setOnlyChangedSessions(checked);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(ONLY_CHANGED_STORAGE_KEY, checked ? 'true' : 'false');
      }
    } catch {
      // ignore storage errors
    }
  };

  const handlePurgeEmptySessions = async () => {
    setSettingsBusy(true);
    setSettingsNotice(null);
    try {
      const res = await abapDiffApi.purgeEmptySessions();
      await refreshTrackerState();
      await reloadSessions();
      await loadStorageStats();
      setSettingsNotice(res.removed > 0 ? `已清理 ${res.removed} 条空记录` : '没有可清理的空记录');
    } catch (err) {
      setSettingsNotice(err instanceof Error ? err.message : '清理失败');
    } finally {
      setSettingsBusy(false);
    }
  };

  const handleRunRepoGc = async () => {
    setSettingsBusy(true);
    setSettingsNotice(null);
    try {
      const res = await abapDiffApi.runRepoGc();
      setStorageStats(res.stats);
      setSettingsNotice(
        `已压缩仓库：${formatBytes(res.beforeBytes)} → ${formatBytes(res.afterBytes)}`,
      );
    } catch (err) {
      setSettingsNotice(err instanceof Error ? err.message : 'Git GC 失败');
    } finally {
      setSettingsBusy(false);
    }
  };

  const handleDeleteSession = async () => {
    if (!sessionDetail || sessionDetail.status === 'recording') return;
    if (!confirmDeleteSession) {
      setConfirmDeleteSession(true);
      return;
    }
    setConfirmDeleteSession(false);
    setBusyAction(true);
    try {
      await abapDiffApi.deleteSession(sessionDetail.id);
      setSelectedSessionId(null);
      await refreshTrackerState();
      await reloadSessions();
    } finally {
      setBusyAction(false);
    }
  };

  const handleReconcile = async (filePath?: string) => {
    if (!sessionDetail || reconciling) return;
    setReconciling(true);
    setReconcileNotice(null);
    try {
      const res = await abapDiffApi.reconcileSession(sessionDetail.id, {
        checkInactive: true,
        checkDrift: true,
        ...(filePath ? { filePath } : {}),
      });
      setSessionDetail(res.session);
      const s = res.summary;
      const parts: string[] = [];
      if (s.activatedUpdated > 0) parts.push(`${s.activatedUpdated} 已激活`);
      if (s.deactivatedUpdated > 0) parts.push(`${s.deactivatedUpdated} 仍未激活`);
      if (s.driftedCount > 0) parts.push(`${s.driftedCount} 处有线上改动`);
      else if (s.driftChecked > 0) parts.push(`${s.driftChecked} 源码一致`);
      if (s.errors.length > 0) parts.push(`${s.errors.length} 项读取失败`);
      setReconcileNotice(`线上校验：${parts.join('，') || '无变更'}`);
      setTimeout(() => setReconcileNotice(null), 4500);
      await refreshTrackerState();
      await reloadSessions();
    } catch (err) {
      setReconcileNotice(`校验失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setReconciling(false);
    }
  };

  const handleExport = async (format: 'markdown' | 'patch') => {
    if (!sessionDetail) return;
    setExportMenuOpen(false);
    setBusyAction(true);
    setExportNotice(null);
    try {
      const convParam = selectedConversationId !== 'all' ? selectedConversationId : undefined;
      const res = await abapDiffApi.exportSession(sessionDetail.id, format, 'all', convParam);
      triggerBrowserDownload(res.filename, res.content, res.contentType);
      setExportNotice(`已导出 ${res.filename}`);
      setTimeout(() => setExportNotice(null), 2000);
    } catch (err) {
      setExportNotice(err instanceof Error ? err.message : '导出失败');
    } finally {
      setBusyAction(false);
    }
  };

  useEffect(() => {
    if (!qualityMenuOpen && !promptMenuOpen && !exportMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (qualityMenuOpen && qualityMenuRef.current && !qualityMenuRef.current.contains(e.target as Node)) {
        setQualityMenuOpen(false);
      }
      if (promptMenuOpen && promptMenuRef.current && !promptMenuRef.current.contains(e.target as Node)) {
        setPromptMenuOpen(false);
      }
      if (exportMenuOpen && exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [qualityMenuOpen, promptMenuOpen, exportMenuOpen]);

  const handleQualityCheck = async (kinds: QualityCheckKind[], filePath?: string) => {
    if (!sessionDetail || qualityBusy) return;
    setQualityBusy(true);
    setQualityMenuOpen(false);
    setReconcileNotice(null);
    try {
      const res = await abapDiffApi.runQualityCheck(sessionDetail.id, {
        kinds,
        ...(filePath ? { filePath } : {}),
      });
      setSessionDetail(res.session);
      const s = res.summary;
      setReconcileNotice(
        `质检完成：${s.checkedCount} 项（通过 ${s.passedCount}，告警 ${s.warnCount}，失败 ${s.failCount}${s.skippedCount ? `，跳过 ${s.skippedCount}` : ''}）`,
      );
      setTimeout(() => setReconcileNotice(null), 5000);
      await refreshTrackerState();
      await reloadSessions();
    } catch (err) {
      setReconcileNotice(`质检失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setQualityBusy(false);
    }
  };

  const copyPromptTemplate = (label: string, text: string) => {
    setPromptMenuOpen(false);
    void sendToCopilotChat(text).then((outcome) => {
      if (outcome === 'sent') {
        setExportNotice(`已发送到左侧对话：${label}`);
      } else {
        setExportNotice(`已复制：${label}`);
      }
      setTimeout(() => setExportNotice(null), 2200);
    });
  };

  const handleToggleAutoStart = async (checked: boolean) => {
    setSettingsBusy(true);
    setSettingsNotice(null);
    try {
      await abapDiffApi.updateSettings({ autoStart: checked });
      await refreshTrackerState();
      setSettingsNotice('已保存');
    } catch (err) {
      setSettingsNotice(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSettingsBusy(false);
    }
  };

  const handleToggleMonitorMcp = async (checked: boolean) => {
    setSettingsBusy(true);
    setSettingsNotice(null);
    try {
      await abapDiffApi.updateSettings({ monitorMcp: checked });
      await refreshTrackerState();
      setSettingsNotice('已保存');
    } catch (err) {
      setSettingsNotice(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSettingsBusy(false);
    }
  };

  const handleSaveServerProfile = async (
    serverName: string,
    patch: Partial<ServerProfile>,
  ) => {
    setSettingsBusy(true);
    setSettingsNotice(null);
    try {
      const current = state?.settings?.serverProfiles ?? {};
      const nextProfiles: Record<string, ServerProfile> = {
        ...current,
        [serverName]: {
          ...(current[serverName] ?? {}),
          ...patch,
        },
      };
      await abapDiffApi.updateSettings({ serverProfiles: nextProfiles });
      await refreshTrackerState();
      setSettingsNotice('已更新系统策略');
    } catch (err) {
      setSettingsNotice(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSettingsBusy(false);
    }
  };

  const handleProbeServers = async () => {
    setProbingServers(true);
    setSettingsNotice(null);
    try {
      await abapDiffApi.probeServers();
      await refreshTrackerState();
      setSettingsNotice('已完成 SAP 系统探测');
    } catch (err) {
      setSettingsNotice(err instanceof Error ? err.message : '探测失败');
    } finally {
      setProbingServers(false);
    }
  };

  const handleSaveLimits = async () => {
    const parsedSessions = Number.parseInt(maxSessionsInput, 10);
    const parsedMcp = Number.parseInt(maxMcpEventsInput, 10);
    if (!Number.isFinite(parsedSessions) || parsedSessions < 0 || parsedSessions > 500) {
      setSettingsNotice('最大会话数请输入 0~500 之间的整数');
      return;
    }
    if (!Number.isFinite(parsedMcp) || parsedMcp < 10 || parsedMcp > 2000) {
      setSettingsNotice('MCP 日志上限请输入 10~2000 之间的整数');
      return;
    }
    setSettingsBusy(true);
    setSettingsNotice(null);
    try {
      await abapDiffApi.updateSettings({
        maxSessions: parsedSessions,
        maxMcpEvents: parsedMcp,
      });
      await refreshTrackerState();
      await reloadSessions();
      await loadStorageStats();
      setSettingsNotice('已保存');
    } catch (err) {
      setSettingsNotice(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSettingsBusy(false);
    }
  };

  const matchesFilter = useCallback(
    (f: TouchedObjectRecord) => {
      if (onlyInactive && f.active !== false) return false;
      const badges = [f.quality?.syntax, f.quality?.atc, f.quality?.unitTest];
      if (
        onlyQualityIssue &&
        !badges.some((b) => b && (b.status === 'fail' || b.status === 'error' || b.status === 'warn' || b.stale))
      ) {
        return false;
      }
      const q = filterText.trim().toLowerCase();
      if (!q) return true;
      if (q === 'drift' && f.syncStatus?.drifted === true) return true;
      if (q === 'fail' && badges.some((b) => b && (b.status === 'fail' || b.status === 'error'))) return true;
      if (q === 'stale' && badges.some((b) => b?.stale)) return true;
      return (
        f.objectName.toLowerCase().includes(q) ||
        f.objectType.toLowerCase().includes(q) ||
        f.serverName.toLowerCase().includes(q) ||
        f.filePath.toLowerCase().includes(q) ||
        (f.transport?.toLowerCase().includes(q) ?? false)
      );
    },
    [filterText, onlyInactive, onlyQualityIssue],
  );

  const selectedRecord: TouchedObjectRecord | null = useMemo(() => {
    if (!sessionDetail || !selection) return null;
    if (selection.turn !== 'all') {
      const turn = sessionDetail.turns.find((t) => String(t.turnIndex) === selection.turn);
      const found = turn?.files.find((f) => f.filePath === selection.filePath);
      if (found) return found;
    }
    return effectiveSessionFiles.find((f) => f.filePath === selection.filePath) ?? null;
  }, [sessionDetail, selection, effectiveSessionFiles]);

  const groupedSessionFiles = useMemo(() => {
    if (!sessionDetail || groupMode === 'turns') return [];
    const map = new Map<string, TouchedObjectRecord[]>();
    for (const f of effectiveSessionFiles) {
      if (!matchesFilter(f)) continue;
      const key =
        groupMode === 'server'
          ? f.serverName
          : groupMode === 'transport'
            ? f.transport || '未指定 TR / 本地对象 ($TMP)'
            : f.objectType;
      const list = map.get(key) ?? [];
      list.push(f);
      map.set(key, list);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [sessionDetail, groupMode, effectiveSessionFiles, matchesFilter]);

  const turnGroups = useMemo(() => {
    if (!sessionDetail) return [];
    return [...sessionDetail.turns]
      .filter((t) =>
        selectedConversationId === 'all'
          ? true
          : (t.dshSessionId || '__unscoped__') === selectedConversationId,
      )
      .reverse()
      .map((t) => ({
        ...t,
        files: t.files.filter(matchesFilter),
      }))
      .filter((t) => t.files.length > 0);
  }, [sessionDetail, selectedConversationId, matchesFilter]);

  const visibleFailedCalls = useMemo(() => {
    if (!sessionDetail) return [];
    if (selectedConversationId === 'all') return sessionDetail.failedCalls;
    return sessionDetail.failedCalls.filter(
      (fc) => (fc.dshSessionId || '__unscoped__') === selectedConversationId,
    );
  }, [sessionDetail, selectedConversationId]);

  const handleJumpToDiff = (
    trackingSessionId: string | undefined,
    filePath: string,
    turnIndex?: number,
  ) => {
    setFilterText('');
    setOnlyInactive(false);
    setOnlyQualityIssue(false);
    setSelectedConversationId('all');
    pendingJumpRef.current = { trackingSessionId, filePath, turnIndex };
    if (trackingSessionId && trackingSessionId !== selectedSessionId) {
      setSelectedSessionId(trackingSessionId);
    } else if (sessionDetail && (!trackingSessionId || trackingSessionId === sessionDetail.id)) {
      pendingJumpRef.current = null;
      const turnStr = turnIndex ? String(turnIndex) : 'all';
      setGroupMode(turnIndex ? 'turns' : 'server');
      setSelection({ filePath, turn: turnStr });
    }
    setActiveTab('diff');
  };

  const handleInspectMcpEvent = (mcpEventId: string) => {
    setFocusMcpEventId(mcpEventId);
    setActiveTab('mcp');
  };

  const handleConsumeFocusEvent = useCallback(() => {
    setFocusMcpEventId(null);
  }, []);

  const handleOpenInExplorer = useCallback(
    (ref: SapObjectRef, serverName?: string) => {
      setExplorerTarget({ ...ref, ...(serverName ? { serverName } : {}) });
      setActiveTab('explorer');
    },
    [],
  );

  const handleConsumeExplorerTarget = useCallback(() => {
    setExplorerTarget(null);
  }, []);

  const handleSetDefaultTransport = useCallback((tr: string) => {
    writeDefaultTransportPref(tr);
    const cleaned = tr.trim().toUpperCase();
    setDefaultTransport(cleaned);
    setExportNotice(cleaned ? `✓ 已设为默认 TR：${cleaned}` : '✓ 已清除默认 TR');
    setTimeout(() => setExportNotice(null), 2200);
  }, []);

  const totalAdds = effectiveSessionFiles.reduce((s, f) => s + f.additions, 0);
  const totalDels = effectiveSessionFiles.reduce((s, f) => s + f.deletions, 0);
  const visibleTurnsCount =
    selectedConversationId === 'all'
      ? (sessionDetail?.turns.length ?? 0)
      : (activeConversation?.turnsCount ?? 0);

  const sessionOptions = useMemo<CustomSelectOption[]>(
    () =>
      visibleSessions.map((s) => ({
        value: s.id,
        label: s.title,
        badge: `${s.filesCount} · +${s.additions}/-${s.deletions}`,
        dotColor: s.status === 'recording' ? '#16a34a' : undefined,
      })),
    [visibleSessions],
  );

  const conversationOptions = useMemo<CustomSelectOption[]>(
    () => [
      {
        value: 'all',
        label: '全部对话',
        badge: `${conversations.length}`,
      },
      ...conversations.map((c) => ({
        value: c.dshSessionId,
        label: c.title,
        badge: `${c.filesCount} · +${c.additions}/-${c.deletions}`,
      })),
    ],
    [conversations],
  );

  return (
    <div className="abap-diff-root">
      {/* Primary Top Header */}
      <div className="abap-diff-topbar">
        <div className="abap-diff-topbar-left">
          <div className="abap-diff-brand">
            <span className="abap-diff-brand-icon" aria-hidden="true">
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6">
                <circle cx="4" cy="4" r="1.75" />
                <circle cx="4" cy="12" r="1.75" />
                <circle cx="12" cy="6" r="1.75" />
                <path d="M4 5.75v4.5M12 7.75c0 2.5-2.5 2.75-8 2.75" />
              </svg>
            </span>
            <span className="abap-diff-brand-title">SAP Lens</span>
            <span
              className={`abap-diff-status-badge ${
                state?.recording ? 'recording' : state?.settings?.autoStart ? 'auto' : 'idle'
              }`}
            >
              <span className={`abap-diff-dot ${state?.recording ? 'pulse' : ''}`} />
              {state?.recording
                ? '追踪中'
                : state?.settings?.autoStart
                  ? '自动'
                  : '未启动'}
            </span>
          </div>

          <div className="abap-diff-segmented">
            <button
              type="button"
              className={`abap-diff-seg-btn ${activeTab === 'diff' ? 'active' : ''}`}
              onClick={() => setActiveTab('diff')}
            >
              <span>Diff</span>
              {effectiveSessionFiles.length > 0 && (
                <span className="abap-diff-count-pill">{effectiveSessionFiles.length}</span>
              )}
            </button>
            <button
              type="button"
              className={`abap-diff-seg-btn ${activeTab === 'explorer' ? 'active' : ''}`}
              onClick={() => setActiveTab('explorer')}
            >
              <span>速查</span>
            </button>
            <button
              type="button"
              className={`abap-diff-seg-btn ${activeTab === 'flow' ? 'active' : ''}`}
              onClick={() => setActiveTab('flow')}
            >
              <span>逻辑</span>
            </button>
            <button
              type="button"
              className={`abap-diff-seg-btn ${activeTab === 'business' ? 'active' : ''}`}
              onClick={() => setActiveTab('business')}
            >
              <span>业务</span>
            </button>
            <button
              type="button"
              className={`abap-diff-seg-btn ${activeTab === 'mcp' ? 'active' : ''}`}
              onClick={() => setActiveTab('mcp')}
            >
              {(state?.runningMcpCount ?? 0) > 0 && (
                <span className="abap-diff-dot pulse" style={{ color: '#2563eb' }} />
              )}
              <span>MCP</span>
              <span className="abap-diff-count-pill">{state?.mcpEventsCount ?? 0}</span>
            </button>
            <button
              type="button"
              className={`abap-diff-seg-btn ${activeTab === 'connections' ? 'active' : ''}`}
              onClick={() => setActiveTab('connections')}
            >
              <span>连接</span>
            </button>
          </div>
        </div>

        <div className="abap-diff-topbar-right">
          <button
            type="button"
            disabled={busyAction}
            className={`abap-diff-btn ${state?.recording ? 'danger' : 'primary'}`}
            onClick={() => void handleToggleTracking()}
          >
            {state?.recording ? '停止追踪' : '启动追踪'}
          </button>

          {activeTab === 'diff' && visibleSessions.length > 0 ? (
            <CustomSelect
              options={sessionOptions}
              value={selectedSessionId ?? ''}
              onChange={(val) => setSelectedSessionId(val || null)}
              align="right"
              maxTriggerWidth={260}
              menuMinWidth={300}
              title={
                onlyChangedSessions && emptyClosedCount > 0
                  ? `切换追踪会话（已隐藏 ${emptyClosedCount} 条空记录）`
                  : '切换追踪会话'
              }
            />
          ) : activeTab === 'diff' && emptyClosedCount > 0 ? (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--abap-text-3)' }}>
              <span>已隐藏 {emptyClosedCount} 条空记录</span>
              <button
                type="button"
                className="abap-diff-btn sm"
                onClick={() => handleToggleOnlyChanged(false)}
              >
                显示全部
              </button>
            </span>
          ) : null}

          {activeTab !== 'diff' && exportNotice && (
            <span style={{ fontSize: 11.5, color: 'var(--abap-ok)', fontWeight: 500 }}>{exportNotice}</span>
          )}

          {activeTab === 'diff' && sessionDetail && sessionDetail.status === 'closed' && (
            <button
              type="button"
              disabled={busyAction}
              className={`abap-diff-btn ${confirmDeleteSession ? 'danger' : 'ghost'}`}
              onClick={() => void handleDeleteSession()}
              title="删除此历史记录"
            >
              {confirmDeleteSession ? '确认删除?' : '删除'}
            </button>
          )}

          <button
            type="button"
            className={`abap-diff-btn ${showSettings ? 'active' : 'ghost'}`}
            onClick={() => {
              setSettingsNotice(null);
              setShowSettings((v) => !v);
            }}
            title="插件设置"
          >
            {(state?.settings?.autoStart || state?.settings?.monitorMcp) && (
              <span className="abap-diff-settings-dot" />
            )}
            <span>设置</span>
          </button>

          <button
            type="button"
            className="abap-diff-btn ghost"
            onClick={() => {
              void refreshTrackerState();
              void reloadSessions();
            }}
            title="刷新会话与状态"
          >
            刷新
          </button>
        </div>
      </div>

      {/* Secondary Diff Subbar */}
      {activeTab === 'diff' && (
        <div className="abap-diff-subbar">
          <div className="abap-diff-subbar-left">
            <div className="abap-diff-segmented">
              <button
                type="button"
                className={`abap-diff-seg-btn ${groupMode === 'turns' ? 'active' : ''}`}
                onClick={() => setGroupMode('turns')}
              >
                轮次
              </button>
              <button
                type="button"
                className={`abap-diff-seg-btn ${groupMode === 'server' ? 'active' : ''}`}
                onClick={() => setGroupMode('server')}
              >
                系统
              </button>
              <button
                type="button"
                className={`abap-diff-seg-btn ${groupMode === 'transport' ? 'active' : ''}`}
                onClick={() => setGroupMode('transport')}
              >
                TR
              </button>
              <button
                type="button"
                className={`abap-diff-seg-btn ${groupMode === 'type' ? 'active' : ''}`}
                onClick={() => setGroupMode('type')}
              >
                类型
              </button>
            </div>

            {sessionDetail && (
              <span style={{ fontSize: 11.5, color: 'var(--abap-text-2)', fontVariantNumeric: 'tabular-nums' }}>
                {visibleTurnsCount} 轮 · {effectiveSessionFiles.length} 对象 ·{' '}
                <span className="abap-diff-stats">
                  <span className="abap-diff-stat-add">+{totalAdds}</span>
                  <span className="abap-diff-stat-del">-{totalDels}</span>
                </span>
              </span>
            )}
          </div>

          <div className="abap-diff-subbar-right">
            {reconcileNotice && (
              <span
                style={{
                  fontSize: 11.5,
                  color: reconcileNotice.startsWith('校验失败') || reconcileNotice.startsWith('质检失败') ? 'var(--abap-err)' : 'var(--abap-accent)',
                  fontWeight: 500,
                }}
              >
                {reconcileNotice}
              </span>
            )}
            {exportNotice && (
              <span style={{ fontSize: 11.5, color: 'var(--abap-ok)', fontWeight: 500 }}>{exportNotice}</span>
            )}
            {sessionDetail && effectiveSessionFiles.length > 0 && (
              <>
                <button
                  type="button"
                  disabled={reconciling}
                  className="abap-diff-btn sm"
                  onClick={() => void handleReconcile()}
                  title="拉取 SAP 线上激活状态与最新源码，检查差异"
                >
                  <svg
                    width="11.5"
                    height="11.5"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    className={reconciling ? 'abap-spin' : undefined}
                    aria-hidden="true"
                  >
                    <path d="M13.5 8a5.5 5.5 0 1 1-1.4-3.7" strokeLinecap="round" />
                    <path d="M13.5 2.5v3h-3" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <span>{reconciling ? '同步中…' : '同步线上'}</span>
                </button>
                <div ref={qualityMenuRef} className="abap-diff-menu-wrap">
                  <button
                    type="button"
                    disabled={qualityBusy}
                    className="abap-diff-btn sm"
                    onClick={() => setQualityMenuOpen((v) => !v)}
                    title="运行 Syntax / ATC / ABAP Unit 检查"
                  >
                    <span>{qualityBusy ? '质检中…' : '质检'}</span>
                    <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                      <path d="M4 6l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                  {qualityMenuOpen && (
                    <div className="abap-diff-menu-popover">
                      <button
                        type="button"
                        className="abap-diff-menu-item"
                        onClick={() => void handleQualityCheck(['syntax', 'atc', 'unitTest'])}
                      >
                        <span>全量质检</span>
                        <span className="abap-diff-menu-hint">All</span>
                      </button>
                      <button
                        type="button"
                        className="abap-diff-menu-item"
                        onClick={() => void handleQualityCheck(['syntax'])}
                      >
                        <span>语法检查</span>
                        <span className="abap-diff-menu-hint">Syntax</span>
                      </button>
                      <button
                        type="button"
                        className="abap-diff-menu-item"
                        onClick={() => void handleQualityCheck(['atc'])}
                      >
                        <span>ATC 检查</span>
                        <span className="abap-diff-menu-hint">ATC</span>
                      </button>
                      <button
                        type="button"
                        className="abap-diff-menu-item"
                        onClick={() => void handleQualityCheck(['unitTest'])}
                      >
                        <span>ABAP Unit</span>
                        <span className="abap-diff-menu-hint">Unit</span>
                      </button>
                    </div>
                  )}
                </div>
                <div ref={promptMenuRef} className="abap-diff-menu-wrap">
                  <button
                    type="button"
                    className="abap-diff-btn sm"
                    onClick={() => setPromptMenuOpen((v) => !v)}
                    title="复制常用指令模板发给 AI"
                  >
                    <span>指令</span>
                    <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                      <path d="M4 6l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                  {promptMenuOpen && (
                    <div className="abap-diff-menu-popover" style={{ minWidth: 190 }}>
                      <button
                        type="button"
                        className="abap-diff-menu-item"
                        onClick={() =>
                          copyPromptTemplate(
                            '批量激活指令',
                            buildBatchActivatePrompt(effectiveSessionFiles, defaultTransport),
                          )
                        }
                      >
                        <span>激活未激活对象</span>
                        <span className="abap-diff-menu-hint">Activate</span>
                      </button>
                      <button
                        type="button"
                        className="abap-diff-menu-item"
                        onClick={() =>
                          copyPromptTemplate(
                            '修复质检问题',
                            buildFixQualityPrompt(effectiveSessionFiles),
                          )
                        }
                      >
                        <span>修复质检问题</span>
                        <span className="abap-diff-menu-hint">Fix</span>
                      </button>
                      <button
                        type="button"
                        className="abap-diff-menu-item"
                        onClick={() =>
                          copyPromptTemplate(
                            '补写单元测试',
                            buildAddUnitTestsPrompt(effectiveSessionFiles),
                          )
                        }
                      >
                        <span>补写单元测试</span>
                        <span className="abap-diff-menu-hint">Unit</span>
                      </button>
                      <button
                        type="button"
                        className="abap-diff-menu-item"
                        onClick={() =>
                          copyPromptTemplate(
                            'TS 变更清单',
                            buildTsChecklistPrompt(sessionDetail.title, effectiveSessionFiles, defaultTransport),
                          )
                        }
                      >
                        <span>生成 TS 清单</span>
                        <span className="abap-diff-menu-hint">TS</span>
                      </button>
                      <button
                        type="button"
                        className="abap-diff-menu-item"
                        onClick={() =>
                          copyPromptTemplate(
                            'UAT 业务验收清单',
                            buildBusinessUatChecklistPrompt(sessionDetail.title, effectiveSessionFiles, defaultTransport),
                          )
                        }
                      >
                        <span>生成 UAT 验收清单</span>
                        <span className="abap-diff-menu-hint">UAT</span>
                      </button>
                    </div>
                  )}
                </div>
                <div ref={exportMenuRef} className="abap-diff-menu-wrap">
                  <button
                    type="button"
                    disabled={busyAction}
                    className="abap-diff-btn sm"
                    onClick={() => setExportMenuOpen((v) => !v)}
                    title="导出变更报告或 Patch"
                  >
                    <span>导出</span>
                    <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                      <path d="M4 6l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                  {exportMenuOpen && (
                    <div className="abap-diff-menu-popover">
                      <button
                        type="button"
                        className="abap-diff-menu-item"
                        onClick={() => void handleExport('markdown')}
                      >
                        <span>变更报告</span>
                        <span className="abap-diff-menu-hint">.md</span>
                      </button>
                      <button
                        type="button"
                        className="abap-diff-menu-item"
                        onClick={() => void handleExport('patch')}
                      >
                        <span>Unified Patch</span>
                        <span className="abap-diff-menu-hint">.patch</span>
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Card-Based Settings Drawer */}
      {showSettings && (
        <div className="abap-diff-settings-drawer">
          <div className="abap-diff-settings-card">
            <div className="abap-diff-settings-card-title">追踪与监控策略</div>
            <ToggleSwitch
              checked={Boolean(state?.settings?.autoStart)}
              disabled={settingsBusy}
              label="写入 ABAP 时自动开启追踪"
              onChange={(v) => void handleToggleAutoStart(v)}
            />
            <ToggleSwitch
              checked={state?.settings?.monitorMcp !== false}
              disabled={settingsBusy}
              label="实时监控 AI 的 MCP 调用行为与目的"
              onChange={(v) => void handleToggleMonitorMcp(v)}
            />
            <ToggleSwitch
              checked={onlyChangedSessions}
              label="隐藏 0 修改的历史空会话"
              onChange={handleToggleOnlyChanged}
            />
          </div>

          <div className="abap-diff-settings-card">
            <div className="abap-diff-settings-card-title">历史保留与清理</div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span>最大会话数 (0 = 不限)</span>
              <input
                type="number"
                min={0}
                max={500}
                className="abap-diff-settings-number"
                value={maxSessionsInput}
                onChange={(e) => setMaxSessionsInput(e.target.value)}
              />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span>MCP 日志上限 (10~2000)</span>
              <input
                type="number"
                min={10}
                max={2000}
                className="abap-diff-settings-number"
                value={maxMcpEventsInput}
                onChange={(e) => setMaxMcpEventsInput(e.target.value)}
              />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }}>
              <button
                type="button"
                disabled={settingsBusy}
                className="abap-diff-btn sm primary"
                onClick={() => void handleSaveLimits()}
              >
                保存上限
              </button>
              <button
                type="button"
                disabled={settingsBusy || emptyClosedCount === 0}
                className="abap-diff-btn sm"
                onClick={() => void handlePurgeEmptySessions()}
              >
                清理空记录 ({emptyClosedCount})
              </button>
            </div>
          </div>

          <div className="abap-diff-settings-card">
            <div className="abap-diff-settings-card-title">本地影子 Git 仓库</div>
            {storageStats ? (
              <div style={{ fontSize: 12, lineHeight: 1.6, opacity: 0.88 }}>
                <div>
                  占用空间：<strong>{formatBytes(storageStats.repoBytes)}</strong>
                </div>
                <div>
                  提交次数：<strong>{storageStats.commitsCount}</strong> · 跟踪文件：<strong>{storageStats.objectsCount}</strong>
                </div>
              </div>
            ) : (
              <div style={{ fontSize: 12, opacity: 0.65 }}>正在统计仓库大小…</div>
            )}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 'auto' }}>
              <button
                type="button"
                disabled={settingsBusy}
                className="abap-diff-btn sm"
                onClick={() => void handleRunRepoGc()}
                title="执行 git gc --prune=now 清理无用对象并压缩仓库"
              >
                压缩仓库 (Git GC)
              </button>
              {settingsNotice && (
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 500,
                    color: settingsNotice.startsWith('已') ? '#22c55e' : '#ef4444',
                  }}
                >
                  {settingsNotice}
                </span>
              )}
            </div>
          </div>

          <div className="abap-diff-settings-card" style={{ gridColumn: '1 / -1' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <div className="abap-diff-settings-card-title" style={{ marginBottom: 0 }}>
                SAP 系统标识与只读保护
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="abap-diff-btn sm"
                  onClick={() => {
                    setShowSettings(false);
                    setActiveTab('connections');
                  }}
                >
                  SAP 权限连接管理 →
                </button>
                <button
                  type="button"
                  disabled={probingServers || settingsBusy}
                  className="abap-diff-btn sm"
                  onClick={() => void handleProbeServers()}
                  title="拉取各系统 SID 与 Client"
                >
                  {probingServers ? '探测中…' : '探测 SID'}
                </button>
              </div>
            </div>
            {(() => {
              const allServers = [...new Set([
                ...(state?.serversDetected ?? []),
                ...Object.keys(state?.settings?.serverProfiles ?? {}),
              ])].sort();
              if (allServers.length === 0) {
                return (
                  <div style={{ fontSize: 11.5, color: 'var(--abap-text-3)' }}>
                    未检测到 SAP MCP Server。
                  </div>
                );
              }
              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {allServers.map((srv) => {
                    const prof = state?.settings?.serverProfiles?.[srv] ?? {};
                    const info = state?.serverInfos?.[srv];
                    return (
                      <div
                        key={srv}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          flexWrap: 'wrap',
                          padding: '6px 10px',
                          borderRadius: 6,
                          border: '1px solid var(--abap-border)',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: 12, fontFamily: 'var(--abap-mono)' }}>{srv}</strong>
                          {prof.envTag && (
                            <span className={`abap-env-badge ${prof.envTag}`}>
                              {prof.envTag.toUpperCase()}
                            </span>
                          )}
                          {info?.sid && (
                            <span className="abap-tr-pill muted">
                              {info.sid}
                              {info.client ? `/${info.client}` : ''}
                              {info.user ? ` · ${info.user}` : ''}
                            </span>
                          )}
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                          <select
                            className="abap-diff-settings-number"
                            style={{ width: 92 }}
                            disabled={settingsBusy}
                            value={prof.envTag ?? ''}
                            onChange={(e) =>
                              void handleSaveServerProfile(srv, {
                                envTag: (e.target.value || undefined) as SapEnvTag | undefined,
                              })
                            }
                          >
                            <option value="">未分类</option>
                            <option value="dev">DEV</option>
                            <option value="qas">QAS</option>
                            <option value="prd">PRD</option>
                            <option value="sandbox">SANDBOX</option>
                            <option value="custom">自定义</option>
                          </select>
                          <input
                            type="text"
                            className="abap-diff-search"
                            style={{ width: 118, height: 24, padding: '0 8px' }}
                            disabled={settingsBusy}
                            placeholder="备注名"
                            defaultValue={prof.label ?? ''}
                            onBlur={(e) => {
                              const nextLabel = e.target.value.trim();
                              if (nextLabel !== (prof.label ?? '')) {
                                void handleSaveServerProfile(srv, {
                                  label: nextLabel || undefined,
                                });
                              }
                            }}
                          />
                          <ToggleSwitch
                            checked={Boolean(prof.readOnlyLock)}
                            disabled={settingsBusy}
                            label="只读锁"
                            onChange={(checked) =>
                              void handleSaveServerProfile(srv, { readOnlyLock: checked })
                            }
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Main Workspace */}
      {activeTab === 'mcp' ? (
        <McpMonitorPanel
          mcpVersion={mcpVersion}
          maxMcpEvents={state?.settings?.maxMcpEvents ?? 300}
          monitorEnabled={state?.settings?.monitorMcp !== false}
          selectedConversationId={selectedConversationId}
          focusEventId={focusMcpEventId}
          onConsumeFocusEvent={handleConsumeFocusEvent}
          onJumpToDiff={handleJumpToDiff}
        />
      ) : activeTab === 'explorer' ? (
        <SapExplorerPanel
          servers={state?.serversDetected ?? []}
          serverProfiles={state?.settings?.serverProfiles}
          serverInfos={state?.serverInfos}
          touchedObjects={effectiveSessionFiles}
          initialTarget={explorerTarget}
          onConsumeInitialTarget={handleConsumeExplorerTarget}
          externalRadarNav={explorerRadarNav}
          onConsumeExternalRadarNav={() => setExplorerRadarNav(null)}
          defaultTransport={defaultTransport}
          onSetDefaultTransport={handleSetDefaultTransport}
          onCopyPrompt={(text, label) => copyPromptTemplate(label, text)}
          onOpenFlowCanvas={(payload) => {
            setFlowTarget(payload);
            setActiveTab('flow');
          }}
        />
      ) : activeTab === 'flow' ? (
        <AbapFlowStudio
          servers={state?.serversDetected ?? []}
          serverProfiles={state?.settings?.serverProfiles}
          serverInfos={state?.serverInfos}
          externalTarget={flowTarget}
          onConsumeExternalTarget={() => setFlowTarget(null)}
          onOpenTableInBusiness={(tableName, serverName) => {
            setBizTableTarget({ tableName, serverName });
            setActiveTab('business');
          }}
          onCopyPrompt={(text, label) => copyPromptTemplate(label, text)}
        />
      ) : activeTab === 'business' ? (
        <BusinessWorkbenchPanel
          servers={state?.serversDetected ?? []}
          serverProfiles={state?.settings?.serverProfiles}
          serverInfos={state?.serverInfos}
          sessionTitle={sessionDetail?.title}
          touchedObjects={effectiveSessionFiles}
          defaultTransport={defaultTransport}
          initialTableTarget={bizTableTarget}
          onConsumeInitialTableTarget={() => setBizTableTarget(null)}
          externalNav={bizExternalNav}
          onConsumeExternalNav={() => setBizExternalNav(null)}
          onOpenObjectInExplorer={(srv, objType, objName, line) => {
            setExplorerTarget({
              serverName: srv,
              objectType: objType,
              objectName: objName,
              ...(line ? { jumpLine: line } : {}),
            });
            setActiveTab('explorer');
          }}
          onCopyPrompt={(text, label) => copyPromptTemplate(label, text)}
        />
      ) : activeTab === 'connections' ? (
        <SapConnectionsPanel
          serverProfiles={state?.settings?.serverProfiles}
          serverInfos={state?.serverInfos}
          onSaveServerProfile={handleSaveServerProfile}
          onProbeServers={handleProbeServers}
          probingServers={probingServers}
        />
      ) : (
        <div className="abap-diff-body">
          {/* Left Navigation */}
          <div className="abap-diff-sidebar">
            <div className="abap-diff-sidebar-top">
              {conversations.length > 0 && (
                <CustomSelect
                  options={conversationOptions}
                  value={selectedConversationId}
                  onChange={setSelectedConversationId}
                  fullWidth
                  menuMinWidth={340}
                  title="按 DSH 对话筛选 ABAP 变更"
                />
              )}

              <div className="abap-diff-search-wrap">
                <span className="abap-diff-search-icon">
                  <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                    <circle cx="7" cy="7" r="4.5" />
                    <path d="M10.5 10.5L14 14" strokeLinecap="round" />
                  </svg>
                </span>
                <input
                  type="text"
                  className="abap-diff-search"
                  placeholder="搜索对象名 / 系统 / TR..."
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                />
                {filterText && (
                  <button
                    type="button"
                    className="abap-diff-search-clear"
                    onClick={() => setFilterText('')}
                    title="清空搜索"
                  >
                    ×
                  </button>
                )}
              </div>

              {(inactiveCount > 0 || qualityIssueCount > 0) && (
                <div className="abap-diff-filter-chips">
                  <button
                    type="button"
                    className={`abap-diff-filter-chip ${!onlyInactive && !onlyQualityIssue ? 'active' : ''}`}
                    onClick={() => {
                      setOnlyInactive(false);
                      setOnlyQualityIssue(false);
                    }}
                  >
                    全部 {effectiveSessionFiles.length}
                  </button>
                  {inactiveCount > 0 && (
                    <button
                      type="button"
                      className={`abap-diff-filter-chip warn ${onlyInactive ? 'active' : ''}`}
                      onClick={() => setOnlyInactive((v) => !v)}
                      title="仅显示未激活的 ABAP 对象"
                    >
                      <span className="abap-diff-dot" style={{ color: 'var(--abap-warn)' }} />
                      <span>未激活 {inactiveCount}</span>
                    </button>
                  )}
                  {qualityIssueCount > 0 && (
                    <button
                      type="button"
                      className={`abap-diff-filter-chip err ${onlyQualityIssue ? 'active' : ''}`}
                      onClick={() => setOnlyQualityIssue((v) => !v)}
                      title="仅显示存在语法/ATC/单测风险或待重检的对象"
                    >
                      <span className="abap-diff-dot" style={{ color: 'var(--abap-err)' }} />
                      <span>待处理 {qualityIssueCount}</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="abap-diff-tree">
              {!sessionDetail ? (
                <div className="abap-diff-empty" style={{ padding: 20 }}>
                  <span>暂无追踪会话</span>
                  <span style={{ fontSize: 12 }}>点击右上角「启动追踪」后让 AI 修改 ABAP 代码即可在此查看 Diff。</span>
                </div>
              ) : groupMode === 'turns' ? (
                turnGroups.length === 0 ? (
                  <div className="abap-diff-empty" style={{ padding: 20 }}>
                    {sessionDetail.status === 'recording'
                      ? '追踪已开启，等待 AI 执行 ABAP 写操作…'
                      : '当前筛选下没有匹配的 ABAP 代码修改。'}
                  </div>
                ) : (
                  turnGroups.map((turn) => {
                    const convKey = turn.dshSessionId || '__unscoped__';
                    const convTitle = conversationLabelMap.get(convKey);
                    return (
                      <div key={turn.turnIndex} className="abap-diff-group-card">
                        <div className="abap-diff-group-header" title={turn.promptSummary}>
                          <span className="abap-diff-group-prompt">
                            <span className="abap-diff-turn-badge">T{turn.turnIndex}</span>
                            {turn.promptSummary}
                          </span>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            {selectedConversationId === 'all' && conversations.length > 1 && convTitle && (
                              <span className="abap-diff-conv-badge" title={convTitle}>
                                {convTitle}
                              </span>
                            )}
                            <span>{turn.files.length}</span>
                          </span>
                        </div>
                        {turn.files.map((f) => {
                          const isSel =
                            selection?.filePath === f.filePath &&
                            selection?.turn === String(turn.turnIndex);
                          return (
                            <FileRow
                              key={`${turn.turnIndex}:${f.filePath}`}
                              record={f}
                              selected={isSel}
                              onSelect={() =>
                                setSelection({ filePath: f.filePath, turn: String(turn.turnIndex) })
                              }
                            />
                          );
                        })}
                      </div>
                    );
                  })
                )
              ) : groupedSessionFiles.length === 0 ? (
                <div className="abap-diff-empty" style={{ padding: 20 }}>
                  {sessionDetail.status === 'recording'
                    ? '追踪已开启，等待 AI 执行 ABAP 写操作…'
                    : '当前筛选下没有匹配的 ABAP 代码修改。'}
                </div>
              ) : (
                groupedSessionFiles.map(([grp, files]) => {
                  const isTrMode = groupMode === 'transport';
                  const inactiveN = files.filter((f) => f.active === false).length;
                  const driftN = files.filter((f) => f.syncStatus?.drifted === true).length;
                  const riskN = files.filter((f) => {
                    const q = f.quality;
                    if (!q) return false;
                    return [q.syntax, q.atc, q.unitTest].some(
                      (b) => b && (b.status === 'fail' || b.status === 'error' || b.status === 'warn'),
                    );
                  }).length;
                  const staleN = files.filter((f) => {
                    const q = f.quality;
                    if (!q) return false;
                    return Boolean(q.syntax?.stale || q.atc?.stale || q.unitTest?.stale);
                  }).length;
                  const anyChecked = files.some((f) => f.quality && (f.quality.syntax || f.quality.atc || f.quality.unitTest));
                  const isLocalOrUnassigned = isTrMode && (grp === '$TMP' || grp.includes('未指定'));

                  return (
                    <div key={grp} className="abap-diff-group-card">
                      <div className="abap-diff-group-header" style={{ flexWrap: 'wrap', gap: 6 }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                          <span>{grp}</span>
                          {groupMode === 'server' && (() => {
                            const prof = state?.settings?.serverProfiles?.[grp];
                            const info = state?.serverInfos?.[grp];
                            return (
                              <>
                                {prof?.envTag && (
                                  <span className={`abap-env-badge ${prof.envTag}`}>
                                    {prof.envTag.toUpperCase()}
                                  </span>
                                )}
                                {info?.sid && (
                                  <span className="abap-tr-pill muted">
                                    {info.sid}
                                    {info.client ? `/${info.client}` : ''}
                                  </span>
                                )}
                                {prof?.readOnlyLock && (
                                  <span className="abap-env-badge prd">只读</span>
                                )}
                              </>
                            );
                          })()}
                        </span>
                        {isTrMode && (
                          <span className="abap-tr-gate-row">
                            <span className={`abap-tr-pill ${inactiveN === 0 ? 'ok' : 'warn'}`}>
                              {inactiveN === 0 ? '已激活' : `${inactiveN} 未激活`}
                            </span>
                            <span
                              className={`abap-tr-pill ${
                                riskN > 0 ? 'fail' : staleN > 0 ? 'warn' : anyChecked ? 'ok' : 'muted'
                              }`}
                            >
                              {riskN > 0
                                ? `${riskN} 风险`
                                : staleN > 0
                                  ? `${staleN} 待重检`
                                  : anyChecked
                                    ? '质检通过'
                                    : '待检'}
                            </span>
                            {driftN > 0 && <span className="abap-tr-pill warn">{driftN} 线上变更</span>}
                            {isLocalOrUnassigned && (
                              <span className="abap-tr-pill warn" title="本地或未指定 TR，上线前需挂入传输请求">
                                本地 $TMP
                              </span>
                            )}
                          </span>
                        )}
                        <span>{files.length}</span>
                      </div>
                      {files.map((f) => {
                        const isSel =
                          selection?.filePath === f.filePath && selection?.turn === 'all';
                        return (
                          <FileRow
                            key={f.filePath}
                            record={f}
                            selected={isSel}
                            onSelect={() => setSelection({ filePath: f.filePath, turn: 'all' })}
                          />
                        );
                      })}
                    </div>
                  );
                })
              )}

              {visibleFailedCalls.length > 0 && (
                <div className="abap-diff-failed-box">
                  <div className="abap-diff-failed-title">
                    <span>写入失败</span>
                    <span>{visibleFailedCalls.length}</span>
                  </div>
                  {visibleFailedCalls.slice(-5).map((fc, idx) => {
                    const hint = explainSapError(fc.error);
                    const shortKey = fc.objectKey.split('/').slice(-1)[0] || fc.objectKey;
                    return (
                      <div key={idx} className="abap-diff-failed-item" title={`${fc.toolName} ${fc.objectKey}\n${fc.error}`}>
                        <div className="abap-diff-failed-head">
                          <strong>{shortKey}</strong>
                          <span style={{ color: 'var(--abap-text-3)' }}>· {fc.toolName}</span>
                        </div>
                        <div className="abap-diff-failed-msg">{fc.error}</div>
                        {hint && (
                          <div className="abap-sap-hint-inline">
                            <strong>{hint.title}</strong>
                            <span>{hint.advice}</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right Diff Pane */}
          {selectedRecord ? (
            <DiffViewer
              sessionId={selectedSessionId}
              record={selectedRecord}
              diff={diffDetail}
              loading={diffLoading}
              error={diffError}
              onReconcileFile={(fp) => handleReconcile(fp)}
              onQualityCheckFile={(fp) => handleQualityCheck(['syntax', 'atc', 'unitTest'], fp)}
              onInspectMcpEvent={handleInspectMcpEvent}
              onOpenInExplorer={(ref) => handleOpenInExplorer(ref, selectedRecord.serverName)}
            />
          ) : (
            <div className="abap-diff-empty">
              <div className="abap-diff-empty-icon">
                <svg width="24" height="24" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                  <circle cx="4" cy="4" r="1.75" />
                  <circle cx="4" cy="12" r="1.75" />
                  <circle cx="12" cy="6" r="1.75" />
                  <path d="M4 5.75v4.5M12 7.75c0 2.5-2.5 2.75-8 2.75" />
                </svg>
              </div>
              <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--abap-text)' }}>
                {state?.recording
                  ? '追踪运行中'
                  : state?.settings?.autoStart
                    ? '自动追踪已就绪'
                    : '未启动追踪'}
              </div>
              <div style={{ maxWidth: 380, lineHeight: 1.6, fontSize: 12 }}>
                {state?.recording
                  ? '等待 AI 修改或激活 ABAP 对象，变更将自动生成 Diff。'
                  : state?.settings?.autoStart
                    ? '检测到 ABAP MCP 写操作时将自动开始记录。'
                    : '点击右上角「启动追踪」开始记录代码变更。'}
              </div>
              {!state?.recording && (
                <button
                  type="button"
                  className="abap-diff-btn primary"
                  onClick={() => void handleToggleTracking()}
                >
                  启动追踪
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Footer Info Bar */}
      <div className="abap-diff-footer-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, overflow: 'hidden' }}>
          <span style={{ whiteSpace: 'nowrap' }}>
            MCP:{' '}
            {state?.serversDetected?.length
              ? state.serversDetected.join(', ')
              : '未连接'}
          </span>
        </div>
        {state?.repoPath && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <span
              style={{
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                maxWidth: 320,
                fontFamily: 'var(--abap-mono)',
                fontSize: 10.5,
              }}
              title={state.repoPath}
            >
              {state.repoPath}
            </span>
            <button
              type="button"
              className="abap-diff-btn sm ghost"
              style={{ height: 20, padding: '0 6px', fontSize: 10.5 }}
              onClick={() => {
                void navigator.clipboard?.writeText(state.repoPath).then(() => {
                  setCopiedRepo(true);
                  setTimeout(() => setCopiedRepo(false), 1500);
                });
              }}
            >
              {copiedRepo ? '已复制' : '复制'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function FileRow({
  record,
  selected,
  onSelect,
}: {
  record: TouchedObjectRecord;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      className={`abap-diff-file-row ${selected ? 'selected' : ''}`}
      onClick={onSelect}
      title={record.filePath}
    >
      <span className={`abap-diff-kind-tag abap-diff-kind-${record.changeKind}`}>
        {record.changeKind}
      </span>
      <div className="abap-diff-file-main">
        <div className="abap-diff-file-name">
          {record.objectName}
          {record.includeType ? `.${record.includeType}` : ''}
        </div>
        <div className="abap-diff-file-sub">
          <span>{record.objectType}</span>
          <span>·</span>
          <span>{record.serverName}</span>
          {record.transport && <span>· {record.transport}</span>}
          {record.active === false && (
            <span style={{ color: '#f59e0b', fontWeight: 600 }}>· 未激活</span>
          )}
          {record.syncStatus?.drifted === true && (
            <span className="abap-diff-drift-tag">线上变更</span>
          )}
        </div>
        {record.quality && (
          <div className="abap-diff-file-quality-row">
            {(
              [
                ['syntax', '语法'],
                ['atc', 'ATC'],
                ['unitTest', '单测'],
              ] as Array<[QualityCheckKind, string]>
            ).map(([kind, label]) => {
              const badge: QualityCheckBadge | undefined = record.quality?.[kind];
              if (!badge) return null;
              const icon = badge.status === 'pass' ? '✓' : badge.status === 'warn' ? '!' : '✗';
              return (
                <span
                  key={kind}
                  className={`abap-quality-mini status-${badge.status} ${badge.stale ? 'stale' : ''}`}
                  title={
                    badge.stale
                      ? `${label}: ${badge.summary}（检查后已再次修改）`
                      : `${label}: ${badge.summary}`
                  }
                >
                  {label}
                  {icon}
                  {badge.stale ? '·已改' : ''}
                </span>
              );
            })}
          </div>
        )}
      </div>
      <div className="abap-diff-file-right">
        <span className="abap-diff-stats">
          <span className="abap-diff-stat-add">+{record.additions}</span>
          <span className="abap-diff-stat-del">-{record.deletions}</span>
        </span>
        <DiffRatioBlocks additions={record.additions} deletions={record.deletions} />
      </div>
    </button>
  );
}
