import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ConversationSummary,
  DiffDetailResponse,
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
import { DiffViewer } from './DiffViewer.tsx';
import { ensureAbapDiffStyles } from './styles.ts';

interface SelectionKey {
  filePath: string;
  turn: string; // 'all' | String(turnIndex)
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

export function AbapDiffWorkbench() {
  ensureAbapDiffStyles();

  const [snapshot, setSnapshot] = useState(getTrackerSnapshot);
  const [sessions, setSessions] = useState<TrackingSessionSummary[]>([]);
  const [onlyChangedSessions, setOnlyChangedSessions] = useState<boolean>(readInitialOnlyChanged);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [sessionDetail, setSessionDetail] = useState<TrackingSession | null>(null);
  const [selectedConversationId, setSelectedConversationId] = useState<string>('all');
  const [groupMode, setGroupMode] = useState<'session' | 'turns'>('turns');
  const [filterText, setFilterText] = useState('');
  const [selection, setSelection] = useState<SelectionKey | null>(null);
  const [diffDetail, setDiffDetail] = useState<DiffDetailResponse | null>(null);
  const [diffLoading, setDiffLoading] = useState(false);
  const [diffError, setDiffError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [copiedRepo, setCopiedRepo] = useState(false);

  const [showSettings, setShowSettings] = useState(false);
  const [maxSessionsInput, setMaxSessionsInput] = useState('50');
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [settingsNotice, setSettingsNotice] = useState<string | null>(null);

  const pendingFocusRef = useRef<string | null>(null);

  useEffect(() => {
    setSnapshot(getTrackerSnapshot());
    return subscribeTrackerState(() => {
      setSnapshot(getTrackerSnapshot());
    });
  }, []);

  const state = snapshot.state;
  const version = state?.version ?? 0;

  useEffect(() => {
    if (state?.settings) {
      setMaxSessionsInput(String(state.settings.maxSessions));
    }
  }, [state?.settings?.maxSessions]);

  // Listen for conversation focus handoffs from HeaderPill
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

  // Fetch session summaries whenever version changes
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
  }, [version, reloadSessions]);

  // Fetch active/selected session detail whenever selectedSessionId or version changes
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
  }, [selectedSessionId, version]);

  // Reconcile selectedConversationId & pending focus whenever sessionDetail updates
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

  // Auto-select first touched file when session, conversation, or group mode changes
  useEffect(() => {
    if (!sessionDetail) {
      setSelection(null);
      return;
    }
    if (groupMode === 'session') {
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

  // Fetch file diff whenever selection, conversation filter, or version changes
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
  }, [selectedSessionId, selection?.filePath, selection?.turn, selectedConversationId, version]);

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
      setSettingsNotice(res.removed > 0 ? `已清理 ${res.removed} 条空记录` : '没有可清理的空记录');
    } catch (err) {
      setSettingsNotice(err instanceof Error ? err.message : '清理失败');
    } finally {
      setSettingsBusy(false);
    }
  };

  const handleDeleteSession = async () => {
    if (!sessionDetail || sessionDetail.status === 'recording') return;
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

  const handleSaveMaxSessions = async () => {
    const parsed = Number.parseInt(maxSessionsInput, 10);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 500) {
      setSettingsNotice('请输入 0~500 之间的整数');
      return;
    }
    setSettingsBusy(true);
    setSettingsNotice(null);
    try {
      await abapDiffApi.updateSettings({ maxSessions: parsed });
      await refreshTrackerState();
      await reloadSessions();
      setSettingsNotice('已保存');
    } catch (err) {
      setSettingsNotice(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSettingsBusy(false);
    }
  };

  const matchesFilter = useCallback(
    (f: TouchedObjectRecord) => {
      const q = filterText.trim().toLowerCase();
      if (!q) return true;
      return (
        f.objectName.toLowerCase().includes(q) ||
        f.objectType.toLowerCase().includes(q) ||
        f.serverName.toLowerCase().includes(q) ||
        f.filePath.toLowerCase().includes(q) ||
        (f.transport?.toLowerCase().includes(q) ?? false)
      );
    },
    [filterText],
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

  const serverGroups = useMemo(() => {
    if (!sessionDetail) return [];
    const map = new Map<string, TouchedObjectRecord[]>();
    for (const f of effectiveSessionFiles) {
      if (!matchesFilter(f)) continue;
      const list = map.get(f.serverName) ?? [];
      list.push(f);
      map.set(f.serverName, list);
    }
    return [...map.entries()];
  }, [sessionDetail, effectiveSessionFiles, matchesFilter]);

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

  const totalAdds = effectiveSessionFiles.reduce((s, f) => s + f.additions, 0);
  const totalDels = effectiveSessionFiles.reduce((s, f) => s + f.deletions, 0);
  const visibleTurnsCount =
    selectedConversationId === 'all'
      ? (sessionDetail?.turns.length ?? 0)
      : (activeConversation?.turnsCount ?? 0);

  return (
    <div className="abap-diff-root">
      {/* Top Toolbar */}
      <div className="abap-diff-toolbar">
        <div className="abap-diff-toolbar-left">
          <div className="abap-diff-title">
            <span>ABAP 代码变更追踪</span>
            <span className={`abap-diff-status-badge ${state?.recording ? 'recording' : 'idle'}`}>
              <span className={`abap-diff-dot ${state?.recording ? 'pulse' : ''}`} />
              {state?.recording
                ? '追踪中'
                : state?.settings?.autoStart
                  ? '自动待命'
                  : '未启动'}
            </span>
          </div>

          <button
            type="button"
            disabled={busyAction}
            className={`abap-diff-btn ${state?.recording ? 'danger' : 'primary'}`}
            onClick={() => void handleToggleTracking()}
          >
            {state?.recording ? '关闭追踪' : '启动追踪'}
          </button>

          {visibleSessions.length > 0 ? (
            <select
              className="abap-diff-select"
              value={selectedSessionId ?? ''}
              onChange={(e) => setSelectedSessionId(e.target.value || null)}
              title={
                onlyChangedSessions && emptyClosedCount > 0
                  ? `切换查看追踪会话（已隐藏 ${emptyClosedCount} 条 0 修改空记录）`
                  : '切换查看当前或历史追踪会话'
              }
            >
              {visibleSessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.status === 'recording' ? '● ' : ''}
                  {s.title} ({s.filesCount} 对象, +{s.additions}/-{s.deletions})
                </option>
              ))}
            </select>
          ) : emptyClosedCount > 0 ? (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, opacity: 0.78 }}>
              <span>暂无含修改记录 (已隐藏 {emptyClosedCount} 条空记录)</span>
              <button
                type="button"
                className="abap-diff-btn"
                style={{ height: 24, padding: '0 8px', fontSize: 11 }}
                onClick={() => handleToggleOnlyChanged(false)}
              >
                显示全部
              </button>
            </span>
          ) : null}

          {sessionDetail && sessionDetail.status === 'closed' && (
            <button
              type="button"
              disabled={busyAction}
              className="abap-diff-btn"
              onClick={() => void handleDeleteSession()}
              title="删除此历史记录"
            >
              删除记录
            </button>
          )}
        </div>

        <div className="abap-diff-toolbar-right">
          <div className="abap-diff-segmented">
            <button
              type="button"
              className={`abap-diff-seg-btn ${groupMode === 'turns' ? 'active' : ''}`}
              onClick={() => setGroupMode('turns')}
            >
              按轮次 (Turn)
            </button>
            <button
              type="button"
              className={`abap-diff-seg-btn ${groupMode === 'session' ? 'active' : ''}`}
              onClick={() => setGroupMode('session')}
            >
              按整次会话
            </button>
          </div>

          <button
            type="button"
            className="abap-diff-btn"
            onClick={() => {
              setSettingsNotice(null);
              setShowSettings((v) => !v);
            }}
            title="插件设置（自动追踪与历史会话保留）"
          >
            {state?.settings?.autoStart && <span className="abap-diff-settings-dot" />}
            <span>设置</span>
          </button>

          <button
            type="button"
            className="abap-diff-btn"
            onClick={() => {
              void refreshTrackerState();
              void reloadSessions();
            }}
          >
            刷新
          </button>
        </div>
      </div>

      {/* Collapsible Settings Bar */}
      {showSettings && (
        <div className="abap-diff-settings-bar">
          <label className="abap-diff-settings-toggle">
            <input
              type="checkbox"
              disabled={settingsBusy}
              checked={Boolean(state?.settings?.autoStart)}
              onChange={(e) => void handleToggleAutoStart(e.target.checked)}
            />
            <span>检测到 ABAP MCP 写操作时自动开启追踪</span>
          </label>

          <label className="abap-diff-settings-toggle">
            <input
              type="checkbox"
              checked={onlyChangedSessions}
              onChange={(e) => handleToggleOnlyChanged(e.target.checked)}
            />
            <span>仅显示有修改的追踪记录（当前追踪中除外）</span>
          </label>

          <button
            type="button"
            disabled={settingsBusy || emptyClosedCount === 0}
            className="abap-diff-btn"
            style={{ height: 26, padding: '0 9px' }}
            onClick={() => void handlePurgeEmptySessions()}
            title="永久删除所有已关闭且无任何 ABAP 修改的历史空记录"
          >
            清理空记录 ({emptyClosedCount})
          </button>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span>最大保留历史会话数 (0 = 不限):</span>
            <input
              type="number"
              min={0}
              max={500}
              className="abap-diff-settings-number"
              value={maxSessionsInput}
              onChange={(e) => setMaxSessionsInput(e.target.value)}
            />
            <button
              type="button"
              disabled={settingsBusy}
              className="abap-diff-btn"
              style={{ height: 26, padding: '0 9px' }}
              onClick={() => void handleSaveMaxSessions()}
            >
              保存
            </button>
          </div>

          {settingsNotice && (
            <span
              style={{
                color: settingsNotice.startsWith('已') ? '#16a34a' : '#dc2626',
              }}
            >
              {settingsNotice}
            </span>
          )}
        </div>
      )}

      {/* Main Split Body */}
      <div className="abap-diff-body">
        {/* Left Navigation */}
        <div className="abap-diff-sidebar">
          <div className="abap-diff-sidebar-top">
            {conversations.length > 0 && (
              <select
                className="abap-diff-select"
                style={{ width: '100%', maxWidth: 'none' }}
                value={selectedConversationId}
                onChange={(e) => setSelectedConversationId(e.target.value)}
                title="按 DSH 对话筛选 ABAP 变更"
              >
                <option value="all">全部对话 ({conversations.length})</option>
                {conversations.map((c) => (
                  <option key={c.dshSessionId} value={c.dshSessionId}>
                    {c.title} ({c.filesCount} 对象, +{c.additions}/-{c.deletions})
                  </option>
                ))}
              </select>
            )}

            <input
              type="text"
              className="abap-diff-search"
              placeholder="搜索对象名 / 系统 / TR..."
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
            />
            {sessionDetail && (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, opacity: 0.8 }}>
                <span>
                  {visibleTurnsCount} 轮对话 · {effectiveSessionFiles.length} 个对象
                </span>
                <span className="abap-diff-stats">
                  <span className="abap-diff-stat-add">+{totalAdds}</span>
                  <span className="abap-diff-stat-del">-{totalDels}</span>
                </span>
              </div>
            )}
          </div>

          <div className="abap-diff-tree">
            {!sessionDetail ? (
              <div className="abap-diff-empty" style={{ padding: 20 }}>
                <span>暂无追踪会话</span>
                <span style={{ fontSize: 12 }}>点击左上角「启动追踪」后让 AI 修改 ABAP 代码即可在此查看 Diff。</span>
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
                    <div key={turn.turnIndex} style={{ marginBottom: 6 }}>
                      <div className="abap-diff-group-header" title={turn.promptSummary}>
                        <span className="abap-diff-group-prompt">
                          Turn #{turn.turnIndex}: {turn.promptSummary}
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
            ) : serverGroups.length === 0 ? (
              <div className="abap-diff-empty" style={{ padding: 20 }}>
                {sessionDetail.status === 'recording'
                  ? '追踪已开启，等待 AI 执行 ABAP 写操作…'
                  : '当前筛选下没有匹配的 ABAP 代码修改。'}
              </div>
            ) : (
              serverGroups.map(([srv, files]) => (
                <div key={srv} style={{ marginBottom: 6 }}>
                  <div className="abap-diff-group-header">
                    <span>{srv}</span>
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
              ))
            )}

            {visibleFailedCalls.length > 0 && (
              <div style={{ padding: '10px 12px', borderTop: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.18))' }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: '#dc2626', marginBottom: 4 }}>
                  失败写入记录 ({visibleFailedCalls.length})
                </div>
                {visibleFailedCalls.slice(-5).map((fc, idx) => (
                  <div key={idx} style={{ fontSize: 11, opacity: 0.8, marginBottom: 4 }}>
                    <code>{fc.toolName}</code> {fc.objectKey}: {fc.error}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Diff Pane */}
        {selectedRecord ? (
          <DiffViewer
            record={selectedRecord}
            diff={diffDetail}
            loading={diffLoading}
            error={diffError}
          />
        ) : (
          <div className="abap-diff-empty">
            <div style={{ fontSize: 15, fontWeight: 600 }}>
              {state?.recording
                ? 'ABAP 变更追踪运行中'
                : state?.settings?.autoStart
                  ? 'ABAP 自动追踪已就绪'
                  : '准备好追踪 AI 对 SAP ABAP 的修改'}
            </div>
            <div style={{ maxWidth: 460, lineHeight: 1.6 }}>
              {state?.recording
                ? '插件正在只读监听所有 abap-adt* / SAP MCP 写操作。每当 AI 修改、创建、删除或激活 ABAP 对象时，会自动拉取 SAP 基线并生成本地 Git Diff。'
                : state?.settings?.autoStart
                  ? '当前已启用「自动开启追踪」。只要 AI 开始执行 ABAP 修改、创建或删除工具，插件会自动创建追踪会话并记录完整对比。'
                  : '点击「启动追踪」开始录制。你可以随时关闭追踪，并在本地安全查看每一轮对话、每一个对象的精确代码改动对比。'}
            </div>
            {!state?.recording && (
              <button
                type="button"
                className="abap-diff-btn primary"
                onClick={() => void handleToggleTracking()}
              >
                立即启动追踪
              </button>
            )}
          </div>
        )}
      </div>

      {/* Footer Info Bar */}
      <div className="abap-diff-footer-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, overflow: 'hidden' }}>
          <span style={{ whiteSpace: 'nowrap' }}>
            已识别 MCP:{' '}
            {state?.serversDetected?.length
              ? state.serversDetected.join(', ')
              : '等待 abap-adt 工具注册'}
          </span>
        </div>
        {state?.repoPath && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 360 }}>
              本地影子 Git: <code>{state.repoPath}</code>
            </span>
            <button
              type="button"
              className="abap-diff-btn"
              style={{ height: 22, padding: '0 8px', fontSize: 11 }}
              onClick={() => {
                void navigator.clipboard?.writeText(state.repoPath).then(() => {
                  setCopiedRepo(true);
                  setTimeout(() => setCopiedRepo(false), 1500);
                });
              }}
            >
              {copiedRepo ? '已复制' : '复制路径'}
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
          {record.active === false && (
            <span style={{ color: '#d97706' }}>· 未激活</span>
          )}
        </div>
      </div>
      <span className="abap-diff-stats">
        <span className="abap-diff-stat-add">+{record.additions}</span>
        <span className="abap-diff-stat-del">-{record.deletions}</span>
      </span>
    </button>
  );
}
