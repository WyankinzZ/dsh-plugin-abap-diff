import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { McpBehaviorCategory, McpBehaviorEvent } from '../shared/types.ts';
import { abapDiffApi, refreshTrackerState } from './api.ts';
import { CustomSelect, type CustomSelectOption } from './CustomSelect.tsx';

interface McpMonitorPanelProps {
  mcpVersion: number;
  maxMcpEvents?: number;
  monitorEnabled: boolean;
  selectedConversationId: string;
  focusEventId?: string | null;
  onConsumeFocusEvent?: () => void;
  onJumpToDiff?: (trackingSessionId: string | undefined, filePath: string, turnIndex?: number) => void;
}

const CATEGORY_LABEL: Record<McpBehaviorCategory, string> = {
  read: '读取',
  write: '修改',
  create: '新建',
  delete: '删除',
  activate: '激活',
  search: '检索/分析',
  test: '检查/单测',
  transport: '传输 TR',
  debug: '运行/调试',
  system: '系统/锁',
  other: '其他',
};

const SLOW_CALL_THRESHOLD_MS = 1000;

function formatTime(iso: string): string {
  try {
    const d = new Date(iso);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  } catch {
    return iso;
  }
}

interface HotspotTarget {
  key: string;
  label: string;
  totalCalls: number;
  errorCalls: number;
}

interface WaterfallGroup {
  key: string;
  title: string;
  turnLabel: string;
  totalDurationMs: number;
  errorCount: number;
  events: McpBehaviorEvent[];
}

export function McpMonitorPanel({
  mcpVersion,
  maxMcpEvents = 300,
  monitorEnabled,
  selectedConversationId,
  focusEventId,
  onConsumeFocusEvent,
  onJumpToDiff,
}: McpMonitorPanelProps) {
  const [events, setEvents] = useState<McpBehaviorEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadedOnce, setLoadedOnce] = useState(false);
  const [layoutMode, setLayoutMode] = useState<'timeline' | 'waterfall'>('timeline');
  const [convFilter, setConvFilter] = useState<string>(selectedConversationId || 'all');
  const [serverFilter, setServerFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [onlySlow, setOnlySlow] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!confirmClear) return;
    const t = setTimeout(() => setConfirmClear(false), 3000);
    return () => clearTimeout(t);
  }, [confirmClear]);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await abapDiffApi.listMcpEvents({ limit: maxMcpEvents });
      setEvents(res.events);
    } catch {
      // ignore transient errors
    } finally {
      setLoading(false);
      setLoadedOnce(true);
    }
  }, [maxMcpEvents]);

  useEffect(() => {
    void loadEvents();
  }, [mcpVersion, loadEvents]);

  useEffect(() => {
    if (!focusEventId) return;
    setLayoutMode('timeline');
    setConvFilter('all');
    setServerFilter('all');
    setCategoryFilter('all');
    setStatusFilter('all');
    setOnlySlow(false);
    setSearchText('');
    setExpandedId(focusEventId);

    const hasEvent = events.some((ev) => ev.id === focusEventId);
    if (!hasEvent) {
      if (loadedOnce && !loading) {
        onConsumeFocusEvent?.();
      }
      return;
    }

    const t = setTimeout(() => {
      if (typeof document !== 'undefined') {
        const el = document.querySelector(`[data-mcp-event-id="${focusEventId}"]`);
        el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
      onConsumeFocusEvent?.();
    }, 60);
    return () => clearTimeout(t);
  }, [focusEventId, events, loading, loadedOnce, onConsumeFocusEvent]);

  const servers = useMemo(() => {
    const set = new Set<string>();
    for (const ev of events) set.add(ev.serverName);
    return [...set].sort();
  }, [events]);

  const conversationOptions = useMemo<CustomSelectOption[]>(() => {
    const convMap = new Map<string, { title: string; count: number }>();
    for (const ev of events) {
      const cid = ev.dshSessionId || '__unscoped__';
      const cur = convMap.get(cid);
      if (cur) {
        cur.count++;
      } else {
        convMap.set(cid, {
          title:
            cid === '__unscoped__'
              ? '未关联对话'
              : ev.promptSummary || cid.slice(0, 12),
          count: 1,
        });
      }
    }
    return [
      { value: 'all', label: '全部对话', badge: String(convMap.size) },
      ...[...convMap.entries()].map(([cid, info]) => ({
        value: cid,
        label: info.title,
        badge: `${info.count} 条`,
      })),
    ];
  }, [events]);

  const convScopedEvents = useMemo(() => {
    if (convFilter === 'all') return events;
    return events.filter((ev) => (ev.dshSessionId || '__unscoped__') === convFilter);
  }, [events, convFilter]);

  // Detect hotspot / potential AI retry-loop targets within conversation scope
  const hotspots = useMemo<HotspotTarget[]>(() => {
    const map = new Map<string, { label: string; writesOrTests: number; errors: number; total: number }>();
    for (const ev of convScopedEvents) {
      if (!ev.targetLabel) continue;
      const key = `${ev.serverName}:${ev.targetLabel}`;
      const cur = map.get(key) ?? { label: ev.targetLabel, writesOrTests: 0, errors: 0, total: 0 };
      cur.total++;
      if (!ev.readOnly || ev.category === 'test') cur.writesOrTests++;
      if (ev.status === 'error') cur.errors++;
      map.set(key, cur);
    }
    const flagged: HotspotTarget[] = [];
    for (const [key, item] of map.entries()) {
      if (item.errors >= 2 || item.writesOrTests >= 4) {
        flagged.push({
          key,
          label: item.label,
          totalCalls: item.total,
          errorCalls: item.errors,
        });
      }
    }
    return flagged.sort((a, b) => b.errorCalls - a.errorCalls || b.totalCalls - a.totalCalls);
  }, [convScopedEvents]);

  const filteredEvents = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return convScopedEvents.filter((ev) => {
      if (serverFilter !== 'all' && ev.serverName !== serverFilter) return false;
      if (categoryFilter !== 'all' && ev.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && ev.status !== statusFilter) return false;
      if (onlySlow && (ev.durationMs ?? 0) < SLOW_CALL_THRESHOLD_MS) return false;
      if (q) {
        const hay = [
          ev.serverName,
          ev.rawToolName,
          ev.purpose,
          ev.targetLabel ?? '',
          ev.promptSummary ?? '',
          ev.argsSummary,
          ev.resultSummary ?? '',
          ev.errorMessage ?? '',
        ]
          .join('\n')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    convScopedEvents,
    serverFilter,
    categoryFilter,
    statusFilter,
    onlySlow,
    searchText,
  ]);

  const stats = useMemo(() => {
    let running = 0;
    let writes = 0;
    let errors = 0;
    let reads = 0;
    let slow = 0;
    for (const ev of filteredEvents) {
      if (ev.status === 'running') running++;
      if (ev.status === 'error') errors++;
      if ((ev.durationMs ?? 0) >= SLOW_CALL_THRESHOLD_MS) slow++;
      if (ev.readOnly) reads++;
      else writes++;
    }
    return { total: filteredEvents.length, running, writes, reads, errors, slow };
  }, [filteredEvents]);

  const waterfallGroups = useMemo<WaterfallGroup[]>(() => {
    if (layoutMode !== 'waterfall') return [];
    const map = new Map<string, WaterfallGroup>();
    // Put chronological order inside each turn group so step 1 -> 2 -> 3 flows naturally
    const chronological = [...filteredEvents].reverse();
    for (const ev of chronological) {
      const turnNum = ev.turnIndex;
      const key = turnNum
        ? `${ev.trackingSessionId ?? 'live'}:T${turnNum}`
        : `prompt:${ev.dshSessionId ?? 'unscoped'}:${ev.promptSummary ?? '无关联提问'}`;
      let grp = map.get(key);
      if (!grp) {
        grp = {
          key,
          title: ev.promptSummary || '未关联用户提问',
          turnLabel: turnNum ? `T${turnNum}` : '即时',
          totalDurationMs: 0,
          errorCount: 0,
          events: [],
        };
        map.set(key, grp);
      }
      grp.events.push(ev);
      grp.totalDurationMs += ev.durationMs ?? 0;
      if (ev.status === 'error') grp.errorCount++;
    }
    // Latest groups on top
    return [...map.values()].reverse();
  }, [filteredEvents, layoutMode]);

  const serverOptions = useMemo<CustomSelectOption[]>(
    () => [
      { value: 'all', label: `全部 MCP 服务`, badge: String(servers.length) },
      ...servers.map((srv) => ({ value: srv, label: srv })),
    ],
    [servers],
  );

  const categoryOptions = useMemo<CustomSelectOption[]>(
    () => [
      { value: 'all', label: '全部目的类别' },
      ...Object.entries(CATEGORY_LABEL).map(([key, label]) => ({ value: key, label })),
    ],
    [],
  );

  const statusOptions = useMemo<CustomSelectOption[]>(
    () => [
      { value: 'all', label: '全部状态' },
      { value: 'running', label: '执行中', dotColor: '#3b82f6' },
      { value: 'success', label: '成功', dotColor: '#22c55e' },
      { value: 'error', label: '失败', dotColor: '#ef4444' },
    ],
    [],
  );

  const handleToggleMonitor = async () => {
    setBusy(true);
    try {
      await abapDiffApi.updateSettings({ monitorMcp: !monitorEnabled });
      await refreshTrackerState();
    } finally {
      setBusy(false);
    }
  };

  const handleClear = async () => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setConfirmClear(false);
    setBusy(true);
    try {
      await abapDiffApi.clearMcpEvents();
      await refreshTrackerState();
      await loadEvents();
    } finally {
      setBusy(false);
    }
  };

  const renderEventCard = (ev: McpBehaviorEvent, stepNumber?: number) => {
    const expanded = expandedId === ev.id;
    const isSlow = (ev.durationMs ?? 0) >= SLOW_CALL_THRESHOLD_MS;
    return (
      <div
        key={ev.id}
        data-mcp-event-id={ev.id}
        className={`abap-mcp-item status-${ev.status}`}
      >
        <div
          className="abap-mcp-item-main"
          onClick={() => setExpandedId(expanded ? null : ev.id)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setExpandedId(expanded ? null : ev.id);
            }
          }}
        >
          <div className="abap-mcp-item-top">
            {stepNumber !== undefined && (
              <span className="abap-mcp-step-num">#{stepNumber}</span>
            )}
            <span className={`abap-mcp-status-pill ${ev.status}`}>
              <span className={`abap-diff-dot ${ev.status === 'running' ? 'pulse' : ''}`} />
              {ev.status === 'running' ? '执行中' : ev.status === 'success' ? '成功' : '失败'}
            </span>

            <span className={`abap-mcp-cat-pill cat-${ev.category}`}>
              {CATEGORY_LABEL[ev.category] ?? ev.category}
            </span>

            <strong className="abap-mcp-purpose">{ev.purpose}</strong>

            <div className="abap-mcp-right-meta">
              {ev.diffChanged && ev.linkedFilePath && onJumpToDiff && (
                <button
                  type="button"
                  className="abap-diff-btn sm active"
                  onClick={(e) => {
                    e.stopPropagation();
                    onJumpToDiff(ev.trackingSessionId, ev.linkedFilePath!, ev.turnIndex);
                  }}
                >
                  查看代码 Diff →
                </button>
              )}
              {ev.durationMs !== undefined && (
                <span className={`abap-diff-meta-pill ${isSlow ? 'active-warn' : ''}`}>
                  {isSlow ? '🐢 ' : ''}
                  {ev.durationMs} ms
                </span>
              )}
              <span style={{ fontSize: 11, opacity: 0.65 }}>{formatTime(ev.startedAt)}</span>
              <span style={{ fontSize: 10, opacity: 0.55 }}>{expanded ? '▲' : '▼'}</span>
            </div>
          </div>

          <div className="abap-mcp-item-sub">
            <span className="abap-mcp-tool-badge">
              {ev.serverName} · <strong>{ev.rawToolName}</strong>
            </span>
            {ev.targetLabel && (
              <span className="abap-diff-meta-pill">目标: {ev.targetLabel}</span>
            )}
            {ev.transport && (
              <span className="abap-diff-meta-pill">TR: {ev.transport}</span>
            )}
            {layoutMode === 'timeline' && ev.promptSummary && (
              <span className="abap-mcp-prompt-ref" title={ev.promptSummary}>
                触发提问: {ev.promptSummary}
              </span>
            )}
          </div>
        </div>

        {expanded && (
          <div className="abap-mcp-item-detail">
            <div>
              <div className="abap-mcp-detail-title">
                调用参数（已自动脱敏与长源码摘要）· <code>{ev.publicName}</code>
              </div>
              <pre className="abap-mcp-pre">{ev.argsSummary}</pre>
            </div>
            {(ev.errorMessage || ev.resultSummary) && (
              <div>
                <div className="abap-mcp-detail-title">
                  {ev.errorMessage ? '错误信息' : '返回摘要'}
                </div>
                <pre className={`abap-mcp-pre ${ev.errorMessage ? 'is-error' : ''}`}>
                  {ev.errorMessage || ev.resultSummary}
                </pre>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="abap-mcp-root">
      {/* Summary & Filters Bar */}
      <div className="abap-mcp-header">
        <div className="abap-mcp-stats-row">
          <div className="abap-mcp-stat-card">
            <span className="abap-mcp-stat-label">监控调用</span>
            <span className="abap-mcp-stat-num">{stats.total}</span>
          </div>
          <div className="abap-mcp-stat-card">
            <span className="abap-mcp-stat-label">只读检索</span>
            <span className="abap-mcp-stat-num" style={{ color: '#3b82f6' }}>{stats.reads}</span>
          </div>
          <div className="abap-mcp-stat-card">
            <span className="abap-mcp-stat-label">写入 / 激活</span>
            <span className="abap-mcp-stat-num" style={{ color: '#f59e0b' }}>{stats.writes}</span>
          </div>
          <div className="abap-mcp-stat-card">
            <span className="abap-mcp-stat-label">慢调用 (&ge;1s)</span>
            <span className="abap-mcp-stat-num" style={{ color: '#a855f7' }}>{stats.slow}</span>
          </div>
          <div className="abap-mcp-stat-card">
            <span className="abap-mcp-stat-label">失败</span>
            <span className="abap-mcp-stat-num" style={{ color: '#ef4444' }}>{stats.errors}</span>
          </div>
        </div>

        {hotspots.length > 0 && (
          <div className="abap-mcp-hotspot-bar">
            <span style={{ fontWeight: 600, fontSize: 11.5 }}>
              ⚠ 疑似高频试错 / 反复失败对象：
            </span>
            {hotspots.slice(0, 4).map((h) => (
              <button
                key={h.key}
                type="button"
                className="abap-mcp-hotspot-chip"
                onClick={() => setSearchText(h.label)}
                title="点击筛选此对象的调用链路"
              >
                <span>{h.label}</span>
                <span style={{ opacity: 0.8 }}>
                  {h.totalCalls}次{h.errorCalls > 0 ? ` · ${h.errorCalls}错` : ''}
                </span>
              </button>
            ))}
          </div>
        )}

        <div className="abap-mcp-filters-row">
          <div className="abap-diff-segmented">
            <button
              type="button"
              className={`abap-diff-seg-btn ${layoutMode === 'timeline' ? 'active' : ''}`}
              onClick={() => setLayoutMode('timeline')}
            >
              时间线列表
            </button>
            <button
              type="button"
              className={`abap-diff-seg-btn ${layoutMode === 'waterfall' ? 'active' : ''}`}
              onClick={() => setLayoutMode('waterfall')}
            >
              按 Turn 瀑布流
            </button>
          </div>

          <div className="abap-diff-search-wrap" style={{ width: 215 }}>
            <span className="abap-diff-search-icon">
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <circle cx="7" cy="7" r="4.5" />
                <path d="M10.5 10.5L14 14" strokeLinecap="round" />
              </svg>
            </span>
            <input
              type="text"
              className="abap-diff-search"
              placeholder="搜索工具名 / 调用目的 / 对象…"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />
            {searchText && (
              <button
                type="button"
                className="abap-diff-search-clear"
                onClick={() => setSearchText('')}
                title="清空搜索"
              >
                ×
              </button>
            )}
          </div>

          {conversationOptions.length > 1 && (
            <CustomSelect
              options={conversationOptions}
              value={convFilter}
              onChange={setConvFilter}
              maxTriggerWidth={210}
              menuMinWidth={280}
              title="按对话筛选 MCP 监控日志"
            />
          )}

          <CustomSelect
            options={serverOptions}
            value={serverFilter}
            onChange={setServerFilter}
            menuMinWidth={200}
          />

          <CustomSelect
            options={categoryOptions}
            value={categoryFilter}
            onChange={setCategoryFilter}
            menuMinWidth={160}
          />

          <CustomSelect
            options={statusOptions}
            value={statusFilter}
            onChange={setStatusFilter}
            menuMinWidth={140}
          />

          <button
            type="button"
            className={`abap-diff-btn sm ${onlySlow ? 'active' : ''}`}
            onClick={() => setOnlySlow((v) => !v)}
            title="仅显示耗时 >= 1000ms 的调用"
          >
            仅慢调用
          </button>

          <div style={{ marginLeft: 'auto', display: 'inline-flex', gap: 6, alignItems: 'center' }}>
            <button
              type="button"
              disabled={busy}
              className={`abap-diff-btn sm ${monitorEnabled ? '' : 'primary'}`}
              onClick={() => void handleToggleMonitor()}
            >
              {monitorEnabled ? '暂停监控' : '开启监控'}
            </button>
            <button
              type="button"
              disabled={busy || events.length === 0}
              className={`abap-diff-btn sm ${confirmClear ? 'danger' : ''}`}
              onClick={() => void handleClear()}
            >
              {confirmClear ? '确认清空?' : '清空日志'}
            </button>
          </div>
        </div>
      </div>

      {/* Events List */}
      <div className="abap-mcp-list">
        {!monitorEnabled && events.length === 0 ? (
          <div className="abap-diff-empty">
            <div className="abap-diff-empty-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d="M12 20h9M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div style={{ fontSize: 14, fontWeight: 600 }}>MCP 行为监控当前已暂停</div>
            <div>点击右上角「开启监控」后，AI 调用的每个 MCP 工具、意图与结果都会实时记录在此。</div>
          </div>
        ) : loading && events.length === 0 ? (
          <div className="abap-diff-empty">正在加载 MCP 调用行为记录…</div>
        ) : filteredEvents.length === 0 ? (
          <div className="abap-diff-empty">
            <div className="abap-diff-empty-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="M21 21l-4.35-4.35" strokeLinecap="round" />
              </svg>
            </div>
            <div style={{ fontSize: 14, fontWeight: 600 }}>暂无匹配的 MCP 调用记录</div>
            <div>当 AI 调用任何 abap-adt 或其他 MCP 工具时，这里会实时展示调用工具、目的、目标对象与参数结果。</div>
          </div>
        ) : layoutMode === 'waterfall' ? (
          waterfallGroups.map((grp) => (
            <div key={grp.key} className="abap-mcp-waterfall-group">
              <div className="abap-mcp-waterfall-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <span className="abap-diff-turn-badge">{grp.turnLabel}</span>
                  <strong className="abap-mcp-waterfall-title" title={grp.title}>
                    {grp.title}
                  </strong>
                </div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                  <span className="abap-diff-meta-pill">{grp.events.length} 步</span>
                  <span className="abap-diff-meta-pill">累计 {grp.totalDurationMs} ms</span>
                  {grp.errorCount > 0 && (
                    <span className="abap-mcp-status-pill error">{grp.errorCount} 失败</span>
                  )}
                </div>
              </div>
              <div className="abap-mcp-waterfall-steps">
                {grp.events.map((ev, idx) => renderEventCard(ev, idx + 1))}
              </div>
            </div>
          ))
        ) : (
          filteredEvents.map((ev) => renderEventCard(ev))
        )}
      </div>
    </div>
  );
}
