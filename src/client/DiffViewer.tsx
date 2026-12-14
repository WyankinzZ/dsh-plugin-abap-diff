import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  DiffDetailResponse,
  QualityCheckBadge,
  QualityCheckKind,
  TouchedObjectRecord,
} from '../shared/types.ts';
import {
  buildRawDiffLines,
  buildSplitRowsFromRaw,
  buildUnifiedRowsFromRaw,
  detectDiffLanguage,
  mergeTokensWithHighlights,
  type DiffLanguage,
  type InlineSpan,
} from './diff-engine.ts';

import { abapDiffApi } from './api.ts';

interface DiffViewerProps {
  sessionId?: string | null;
  record: TouchedObjectRecord;
  diff: DiffDetailResponse | null;
  loading: boolean;
  error: string | null;
  onReconcileFile?: (filePath: string) => Promise<void>;
  onInspectMcpEvent?: (mcpEventId: string) => void;
}

const VIEW_MODE_KEY = 'abap-diff:view-mode';
const WRAP_LINES_KEY = 'abap-diff:wrap-lines';
const INITIAL_RENDER_LIMIT = 400;
const RENDER_CHUNK_STEP = 400;

function readViewModePref(): 'split' | 'unified' {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(VIEW_MODE_KEY) === 'unified' ? 'unified' : 'split';
    }
  } catch {
    // ignore storage errors
  }
  return 'split';
}

function readWrapLinesPref(): boolean {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(WRAP_LINES_KEY) !== 'false';
    }
  } catch {
    // ignore storage errors
  }
  return true;
}

function renderWithSearchHits(
  text: string,
  queryLower: string,
): React.ReactNode {
  if (!queryLower) return text;
  const lower = text.toLowerCase();
  const parts: React.ReactNode[] = [];
  let pos = 0;
  let idx = lower.indexOf(queryLower, pos);
  if (idx === -1) return text;
  while (idx !== -1) {
    if (idx > pos) parts.push(text.slice(pos, idx));
    parts.push(
      <mark key={`${idx}-${pos}`} className="abap-diff-find-hit">
        {text.slice(idx, idx + queryLower.length)}
      </mark>,
    );
    pos = idx + queryLower.length;
    idx = lower.indexOf(queryLower, pos);
  }
  if (pos < text.length) parts.push(text.slice(pos));
  return parts;
}

function AbapHighlightedText({
  text,
  highlights,
  sideKind,
  searchQueryLower,
  language,
}: {
  text: string;
  highlights?: InlineSpan[];
  sideKind?: 'add' | 'del' | 'context';
  searchQueryLower?: string;
  language: DiffLanguage;
}) {
  const segments = useMemo(
    () => mergeTokensWithHighlights(text, highlights, language),
    [text, highlights, language],
  );
  if (segments.length === 0) return <>&nbsp;</>;
  const inlineCls =
    sideKind === 'add'
      ? 'abap-diff-inline-add'
      : sideKind === 'del'
        ? 'abap-diff-inline-del'
        : '';

  return (
    <>
      {segments.map((seg, idx) => {
        const clsParts: string[] = [];
        if (seg.kind !== 'plain') clsParts.push(`abap-tok-${seg.kind}`);
        if (seg.changed && inlineCls) clsParts.push(inlineCls);
        const content = searchQueryLower
          ? renderWithSearchHits(seg.text, searchQueryLower)
          : seg.text;
        if (clsParts.length === 0) {
          return <React.Fragment key={idx}>{content}</React.Fragment>;
        }
        return (
          <span key={idx} className={clsParts.join(' ')}>
            {content}
          </span>
        );
      })}
    </>
  );
}

export function DiffViewer({
  sessionId,
  record,
  diff,
  loading,
  error,
  onReconcileFile,
  onInspectMcpEvent,
}: DiffViewerProps) {
  const [viewMode, setViewMode] = useState<'split' | 'unified'>(readViewModePref);
  const [wrapLines, setWrapLines] = useState<boolean>(readWrapLinesPref);
  const [showAll, setShowAll] = useState(false);
  const [expandedGapIds, setExpandedGapIds] = useState<Set<string>>(() => new Set());
  const [renderLimit, setRenderLimit] = useState(INITIAL_RENDER_LIMIT);
  const [activeHunk, setActiveHunk] = useState(0);
  const [copiedLabel, setCopiedLabel] = useState<string | null>(null);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [activeFindIdx, setActiveFindIdx] = useState(0);
  const [liveDriftMode, setLiveDriftMode] = useState(false);
  const [liveDriftDiff, setLiveDriftDiff] = useState<DiffDetailResponse | null>(null);
  const [liveDriftLoading, setLiveDriftLoading] = useState(false);
  const [liveDriftError, setLiveDriftError] = useState<string | null>(null);
  const [reconcilingFile, setReconcilingFile] = useState(false);
  const [copyMenuOpen, setCopyMenuOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const findInputRef = useRef<HTMLInputElement | null>(null);
  const copyMenuRef = useRef<HTMLDivElement | null>(null);
  const pendingScrollHunkRef = useRef<number | null>(null);
  const language = useMemo(() => detectDiffLanguage(record.filePath), [record.filePath]);

  useEffect(() => {
    if (!copyMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (copyMenuRef.current && !copyMenuRef.current.contains(e.target as Node)) {
        setCopyMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [copyMenuOpen]);

  const activeDiff = liveDriftMode ? liveDriftDiff : diff;
  const activeLoading = liveDriftMode ? liveDriftLoading : loading;
  const activeError = liveDriftMode ? liveDriftError : error;

  const diffIdentity = `${record.filePath}:${liveDriftMode ? 'live' : 'session'}:${activeDiff?.baseCommit ?? ''}:${activeDiff?.headCommit ?? ''}`;
  useEffect(() => {
    setExpandedGapIds(new Set());
    setRenderLimit(INITIAL_RENDER_LIMIT);
    setActiveHunk(0);
    setActiveFindIdx(0);
    pendingScrollHunkRef.current = null;
  }, [diffIdentity]);

  useEffect(() => {
    setLiveDriftMode(false);
    setLiveDriftDiff(null);
    setLiveDriftError(null);
  }, [sessionId, record.filePath]);

  const toggleLiveDrift = async () => {
    if (liveDriftMode) {
      setLiveDriftMode(false);
      return;
    }
    if (!sessionId) return;
    setLiveDriftMode(true);
    setLiveDriftLoading(true);
    setLiveDriftError(null);
    try {
      const res = await abapDiffApi.getLiveDrift(sessionId, record.filePath);
      setLiveDriftDiff(res.diff);
    } catch (err) {
      setLiveDriftError(err instanceof Error ? err.message : String(err));
    } finally {
      setLiveDriftLoading(false);
    }
  };

  const handleReconcileSingle = async () => {
    if (!onReconcileFile || reconcilingFile) return;
    setReconcilingFile(true);
    try {
      await onReconcileFile(record.filePath);
      if (liveDriftMode && sessionId) {
        const res = await abapDiffApi.getLiveDrift(sessionId, record.filePath);
        setLiveDriftDiff(res.diff);
      }
    } finally {
      setReconcilingFile(false);
    }
  };

  const changeViewMode = (mode: 'split' | 'unified') => {
    setViewMode(mode);
    setActiveFindIdx(0);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(VIEW_MODE_KEY, mode);
      }
    } catch {
      // ignore storage errors
    }
  };

  const toggleWrapLines = () => {
    setWrapLines((prev) => {
      const next = !prev;
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(WRAP_LINES_KEY, next ? 'true' : 'false');
        }
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const rawLines = useMemo(() => {
    if (!activeDiff) return [];
    return buildRawDiffLines(activeDiff.beforeText, activeDiff.afterText);
  }, [activeDiff]);

  const splitRows = useMemo(() => {
    if (!activeDiff || viewMode !== 'split') return [];
    return buildSplitRowsFromRaw(rawLines, {
      contextLines: 3,
      showAll,
      expandedGapIds,
    });
  }, [activeDiff, viewMode, rawLines, showAll, expandedGapIds]);

  const unifiedRows = useMemo(() => {
    if (!activeDiff || viewMode !== 'unified') return [];
    return buildUnifiedRowsFromRaw(rawLines, {
      contextLines: 3,
      showAll,
      expandedGapIds,
    });
  }, [activeDiff, viewMode, rawLines, showAll, expandedGapIds]);

  const activeRows = viewMode === 'split' ? splitRows : unifiedRows;
  const searchQueryLower = findOpen ? findQuery.trim().toLowerCase() : '';

  // If searching in a huge file, auto-expand render window so matches aren't hidden
  const effectiveLimit = searchQueryLower ? activeRows.length : renderLimit;
  const visibleSplitRows = useMemo(
    () => splitRows.slice(0, effectiveLimit),
    [splitRows, effectiveLimit],
  );
  const visibleUnifiedRows = useMemo(
    () => unifiedRows.slice(0, effectiveLimit),
    [unifiedRows, effectiveLimit],
  );
  const hiddenRowCount = Math.max(0, activeRows.length - effectiveLimit);

  const totalHunks = useMemo(() => {
    let maxHunk = 0;
    for (const row of activeRows) {
      if (row.hunkStart && row.hunkStart > maxHunk) maxHunk = row.hunkStart;
    }
    return maxHunk;
  }, [activeRows]);

  const expandGap = (gapId?: string) => {
    if (!gapId) {
      setShowAll(true);
      return;
    }
    setExpandedGapIds((prev) => {
      const next = new Set(prev);
      next.add(gapId);
      return next;
    });
  };

  const jumpToHunk = (direction: -1 | 1) => {
    if (totalHunks === 0) return;
    const next =
      activeHunk === 0
        ? direction > 0
          ? 1
          : totalHunks
        : ((activeHunk - 1 + direction + totalHunks) % totalHunks) + 1;
    setActiveHunk(next);
    pendingScrollHunkRef.current = next;

    const targetRowIdx = activeRows.findIndex((r) => r.hunkStart === next);
    if (targetRowIdx >= effectiveLimit) {
      setRenderLimit(targetRowIdx + 120);
      return;
    }

    const container = scrollRef.current;
    if (!container) return;
    const el = container.querySelector(`[data-hunk="${next}"]`);
    if (el && typeof (el as HTMLElement).scrollIntoView === 'function') {
      pendingScrollHunkRef.current = null;
      (el as HTMLElement).scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  };

  useEffect(() => {
    const targetHunk = pendingScrollHunkRef.current;
    if (targetHunk === null) return;
    const container = scrollRef.current;
    if (!container) return;
    const el = container.querySelector(`[data-hunk="${targetHunk}"]`);
    if (el && typeof (el as HTMLElement).scrollIntoView === 'function') {
      pendingScrollHunkRef.current = null;
      (el as HTMLElement).scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [visibleSplitRows, visibleUnifiedRows, activeHunk]);

  const findHitsCount = useMemo(() => {
    if (!searchQueryLower) return 0;
    let count = 0;
    if (viewMode === 'split') {
      for (const r of visibleSplitRows) {
        if (r.kind === 'gap') continue;
        if (r.leftText.toLowerCase().includes(searchQueryLower)) count++;
        if (r.rightText.toLowerCase().includes(searchQueryLower)) count++;
      }
    } else {
      for (const r of visibleUnifiedRows) {
        if (r.kind === 'gap') continue;
        if (r.text.toLowerCase().includes(searchQueryLower)) count++;
      }
    }
    return count;
  }, [searchQueryLower, viewMode, visibleSplitRows, visibleUnifiedRows]);

  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;
    const marks = container.querySelectorAll('mark.abap-diff-find-hit');
    marks.forEach((m, i) => {
      if (i === activeFindIdx) m.classList.add('active');
      else m.classList.remove('active');
    });
  }, [activeFindIdx, searchQueryLower, visibleSplitRows, visibleUnifiedRows]);

  const jumpToFindHit = (direction: -1 | 1) => {
    const container = scrollRef.current;
    if (!container) return;
    const marks = container.querySelectorAll('mark.abap-diff-find-hit');
    if (marks.length === 0) return;
    const nextIdx = (activeFindIdx + direction + marks.length) % marks.length;
    setActiveFindIdx(nextIdx);
    const el = marks[nextIdx] as HTMLElement | undefined;
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };

  const copyText = (text: string, label: string) => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopiedLabel(label);
      setTimeout(() => setCopiedLabel(null), 1500);
    });
  };

  const buildReviewPrompt = () => {
    if (!activeDiff) return '';
    const activeLabel =
      record.active === true ? '已激活' : record.active === false ? '未激活' : '未知';
    return [
      `请帮我 Code Review 以下 SAP ABAP 对象变更，检查语法规范、潜在 Bug、性能与漏激活风险：`,
      `- 系统：${record.serverName}`,
      `- 对象：${record.objectType} ${record.objectName}${record.includeType ? ` (${record.includeType})` : ''}`,
      `- 变更类型：${record.changeKind} (+${activeDiff.additions} / -${activeDiff.deletions})`,
      `- 激活状态：${activeLabel}${record.transport ? ` · TR: ${record.transport}` : ''}`,
      ``,
      '```diff',
      activeDiff.unifiedPatch.trim(),
      '```',
    ].join('\n');
  };

  return (
    <div
      className="abap-diff-viewer"
      tabIndex={-1}
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
          e.preventDefault();
          setFindOpen(true);
          setTimeout(() => findInputRef.current?.focus(), 20);
        }
      }}
    >
      <div className="abap-diff-viewer-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className={`abap-diff-kind-tag abap-diff-kind-${record.changeKind}`}>
            {record.changeKind}
          </span>
          <span className="abap-diff-viewer-title">
            {record.objectType} {record.objectName}
            {record.includeType ? ` (${record.includeType})` : ''}
          </span>
          <span className="abap-diff-meta-pill">{record.serverName}</span>
          {record.active === true && (
            <span className="abap-diff-meta-pill active-ok">● 已激活</span>
          )}
          {record.active === false && (
            <span className="abap-diff-meta-pill active-warn">⚠ 未激活</span>
          )}
          {record.transport && (
            <span className="abap-diff-meta-pill">TR: {record.transport}</span>
          )}
          {record.externalPreEdit && (
            <span
              className="abap-diff-meta-pill external"
              title="修改前检测到 SAP 服务器上有未同步的人工改动，已自动分离基线"
            >
              含外部基线
            </span>
          )}
          {record.syncStatus?.drifted === true && (
            <span
              className="abap-diff-meta-pill drift"
              title={`上次校验: ${record.syncStatus.checkedAt}，SAP 线上源码与 AI 终版存在差异`}
            >
              ⚠ SAP 线上已变 (+{record.syncStatus.driftAdditions ?? 0}/-{record.syncStatus.driftDeletions ?? 0})
            </span>
          )}
          {record.syncStatus?.drifted === false && (
            <span
              className="abap-diff-meta-pill active-ok"
              title={`上次校验: ${record.syncStatus.checkedAt}，与 SAP 线上版本完全一致`}
            >
              ✓ 与线上一致
            </span>
          )}
          {(
            [
              ['syntax', '语法'],
              ['atc', 'ATC'],
              ['unitTest', '单测'],
            ] as Array<[QualityCheckKind, string]>
          ).map(([kind, label]) => {
            const badge: QualityCheckBadge | undefined = record.quality?.[kind];
            if (!badge) return null;
            const icon = badge.status === 'pass' ? '✓' : badge.status === 'warn' ? '⚠' : '✗';
            const clickable = Boolean(badge.mcpEventId && onInspectMcpEvent);
            return (
              <button
                key={kind}
                type="button"
                disabled={!clickable}
                className={`abap-quality-pill status-${badge.status} ${badge.stale ? 'stale' : ''}`}
                onClick={() => {
                  if (badge.mcpEventId && onInspectMcpEvent) {
                    onInspectMcpEvent(badge.mcpEventId);
                  }
                }}
                title={
                  badge.stale
                    ? `${label}: ${badge.summary}（检查后代码已再次修改，结果可能已过期）${clickable ? ' — 点击查看 MCP 详情' : ''}`
                    : `${label}: ${badge.summary} (${badge.checkedAt})${clickable ? ' — 点击查看 MCP 详情' : ''}`
                }
              >
                <span>
                  {label} {icon} {badge.summary}
                </span>
                {badge.stale && <span className="abap-quality-stale-tag">已改</span>}
              </button>
            );
          })}
          <span className="abap-diff-stats">
            <span className="abap-diff-stat-add">+{activeDiff?.additions ?? record.additions}</span>
            <span className="abap-diff-stat-del">-{activeDiff?.deletions ?? record.deletions}</span>
          </span>
        </div>

        <div className="abap-diff-toolbar-right">
          {sessionId && record.changeKind !== 'D' && (
            <div className="abap-diff-pill-group">
              <button
                type="button"
                className={`abap-diff-group-btn ${liveDriftMode ? 'active' : ''}`}
                onClick={() => void toggleLiveDrift()}
                title="只读拉取 SAP 线上实时源码，对比 AI 终版 vs SAP 当前线上版本"
              >
                <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                  <circle cx="8" cy="8" r="5.5" />
                  <path d="M5.5 8h5M8 5.5v5" strokeLinecap="round" />
                </svg>
                <span>{liveDriftMode ? '返回改动' : '线上对比'}</span>
              </button>
              {onReconcileFile && (
                <button
                  type="button"
                  disabled={reconcilingFile}
                  className="abap-diff-group-btn icon-only"
                  onClick={() => void handleReconcileSingle()}
                  title="刷新此对象的 SAP 线上激活状态与差异"
                >
                  <svg
                    width="12"
                    height="12"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    className={reconcilingFile ? 'abap-spin' : undefined}
                    aria-hidden="true"
                  >
                    <path d="M13.5 8a5.5 5.5 0 1 1-1.4-3.7" strokeLinecap="round" />
                    <path d="M13.5 2.5v3h-3" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              )}
            </div>
          )}

          {totalHunks > 0 && (
            <div className="abap-diff-hunk-nav">
              <button
                type="button"
                className="abap-diff-hunk-btn"
                onClick={() => jumpToHunk(-1)}
                title="上一处变更"
              >
                ↑
              </button>
              <span className="abap-diff-hunk-counter">
                {activeHunk > 0 ? `${activeHunk}/${totalHunks}` : `${totalHunks} 处`}
              </span>
              <button
                type="button"
                className="abap-diff-hunk-btn"
                onClick={() => jumpToHunk(1)}
                title="下一处变更"
              >
                ↓
              </button>
            </div>
          )}

          <div className="abap-diff-segmented">
            <button
              type="button"
              className={`abap-diff-seg-btn ${viewMode === 'split' ? 'active' : ''}`}
              onClick={() => changeViewMode('split')}
              title="左右分栏对比"
            >
              分栏
            </button>
            <button
              type="button"
              className={`abap-diff-seg-btn ${viewMode === 'unified' ? 'active' : ''}`}
              onClick={() => changeViewMode('unified')}
              title="行内合并对比"
            >
              行内
            </button>
          </div>

          <div className="abap-diff-pill-group">
            <button
              type="button"
              className={`abap-diff-group-btn ${!wrapLines ? 'active' : ''}`}
              onClick={toggleWrapLines}
              title={wrapLines ? '当前自动折行，点击切换横向滚动' : '当前横向滚动，点击切换自动折行'}
            >
              {wrapLines ? '折行' : '不折行'}
            </button>
            <button
              type="button"
              className={`abap-diff-group-btn ${showAll ? 'active' : ''}`}
              onClick={() => {
                setShowAll((v) => !v);
                setExpandedGapIds(new Set());
                setRenderLimit(INITIAL_RENDER_LIMIT);
              }}
              title={showAll ? '切换回仅显示变更附近上下文' : '展开全部未修改上下文代码'}
            >
              {showAll ? '仅变更' : '全览'}
            </button>
            <button
              type="button"
              className={`abap-diff-group-btn ${findOpen ? 'active' : ''}`}
              onClick={() => {
                setFindOpen((v) => {
                  const next = !v;
                  if (next) setTimeout(() => findInputRef.current?.focus(), 20);
                  return next;
                });
              }}
              title="在当前代码中查找 (Ctrl+F)"
            >
              <svg width="11.5" height="11.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                <circle cx="7" cy="7" r="4.5" />
                <path d="M10.5 10.5L14 14" strokeLinecap="round" />
              </svg>
              <span>查找</span>
            </button>
          </div>

          {(activeDiff?.beforeText || activeDiff?.afterText || activeDiff?.unifiedPatch) && (
            <div ref={copyMenuRef} className="abap-diff-menu-wrap">
              <button
                type="button"
                className={`abap-diff-btn sm ${
                  copiedLabel && copiedLabel !== 'review' ? 'copied' : ''
                }`}
                onClick={() => setCopyMenuOpen((v) => !v)}
                title="复制旧源码、新源码或 Unified Patch"
              >
                <span>
                  {copiedLabel === 'before'
                    ? '✓ 旧源码'
                    : copiedLabel === 'after'
                      ? '✓ 新源码'
                      : copiedLabel === 'patch'
                        ? '✓ Patch'
                        : '复制'}
                </span>
                <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                  <path d="M4 6l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              {copyMenuOpen && (
                <div className="abap-diff-menu-popover">
                  {activeDiff?.beforeText && (
                    <button
                      type="button"
                      className="abap-diff-menu-item"
                      onClick={() => {
                        copyText(activeDiff.beforeText, 'before');
                        setCopyMenuOpen(false);
                      }}
                    >
                      <span>复制旧源码</span>
                      <span className="abap-diff-menu-hint">Baseline</span>
                    </button>
                  )}
                  {activeDiff?.afterText && (
                    <button
                      type="button"
                      className="abap-diff-menu-item"
                      onClick={() => {
                        copyText(activeDiff.afterText, 'after');
                        setCopyMenuOpen(false);
                      }}
                    >
                      <span>复制新源码</span>
                      <span className="abap-diff-menu-hint">Latest</span>
                    </button>
                  )}
                  {activeDiff?.unifiedPatch && (
                    <button
                      type="button"
                      className="abap-diff-menu-item"
                      onClick={() => {
                        copyText(activeDiff.unifiedPatch, 'patch');
                        setCopyMenuOpen(false);
                      }}
                    >
                      <span>复制变更补丁</span>
                      <span className="abap-diff-menu-hint">.patch</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {activeDiff?.unifiedPatch && (
            <button
              type="button"
              className={`abap-diff-btn sm ${copiedLabel === 'review' ? 'copied' : 'accent'}`}
              onClick={() => copyText(buildReviewPrompt(), 'review')}
              title="复制包含上下文与 Diff 的 AI Code Review 提示词"
            >
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <path d="M8 2l1.4 3.6L13 7l-3.6 1.4L8 12l-1.4-3.6L3 7l3.6-1.4L8 2z" strokeLinejoin="round" />
              </svg>
              <span>{copiedLabel === 'review' ? '✓ 已复制' : 'AI Review'}</span>
            </button>
          )}
        </div>
      </div>

      {findOpen && (
        <div className="abap-diff-findbar">
          <div className="abap-diff-search-wrap" style={{ width: 240 }}>
            <span className="abap-diff-search-icon">
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <circle cx="7" cy="7" r="4.5" />
                <path d="M10.5 10.5L14 14" strokeLinecap="round" />
              </svg>
            </span>
            <input
              ref={findInputRef}
              type="text"
              className="abap-diff-search"
              placeholder="在当前代码对比中查找…"
              value={findQuery}
              onChange={(e) => {
                setFindQuery(e.target.value);
                setActiveFindIdx(0);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  jumpToFindHit(e.shiftKey ? -1 : 1);
                } else if (e.key === 'Escape') {
                  setFindOpen(false);
                }
              }}
            />
          </div>
          {searchQueryLower && (
            <span style={{ fontSize: 11, opacity: 0.78 }}>
              命中 {findHitsCount} 行
            </span>
          )}
          <button
            type="button"
            className="abap-diff-btn sm"
            disabled={findHitsCount === 0}
            onClick={() => jumpToFindHit(-1)}
          >
            上一个
          </button>
          <button
            type="button"
            className="abap-diff-btn sm"
            disabled={findHitsCount === 0}
            onClick={() => jumpToFindHit(1)}
          >
            下一个
          </button>
          <button
            type="button"
            className="abap-diff-btn sm"
            onClick={() => setFindOpen(false)}
          >
            关闭
          </button>
        </div>
      )}

      {liveDriftMode &&
        activeDiff &&
        !activeLoading &&
        !activeError &&
        activeDiff.additions === 0 &&
        activeDiff.deletions === 0 && (
          <div
            className="abap-diff-findbar"
            style={{
              background: 'rgba(16, 185, 129, 0.08)',
              borderColor: 'rgba(16, 185, 129, 0.25)',
              color: '#047857',
              justifyContent: 'space-between',
            }}
          >
            <span>✓ 与 SAP 线上源码完全一致，无外部修改</span>
            <button
              type="button"
              className="abap-diff-btn sm"
              onClick={() => setLiveDriftMode(false)}
            >
              返回改动
            </button>
          </div>
        )}

      {activeLoading && !activeDiff ? (
        <div className="abap-diff-empty">
          {liveDriftMode ? '正在只读拉取 SAP 线上源码…' : '正在读取本地 Git Diff…'}
        </div>
      ) : activeError ? (
        <div className="abap-diff-empty" style={{ color: '#ef4444' }}>
          {liveDriftMode ? `读取 SAP 线上源码失败：${activeError}` : `读取 Diff 失败：${activeError}`}
        </div>
      ) : !activeDiff ? (
        <div className="abap-diff-empty">未找到变更内容。</div>
      ) : viewMode === 'split' ? (
        <div
          ref={scrollRef}
          className={`abap-diff-code-scroll ${wrapLines ? 'wrap-on' : 'wrap-off'}`}
        >
          <table className={`abap-diff-table ${wrapLines ? 'wrap-on' : 'wrap-off'}`}>
            <colgroup>
              <col style={{ width: 52 }} />
              <col style={wrapLines ? { width: 'calc(50% - 52px)' } : undefined} />
              <col style={{ width: 52 }} />
              <col style={wrapLines ? { width: 'calc(50% - 52px)' } : undefined} />
            </colgroup>
            <thead>
              <tr className="abap-diff-colhead">
                <th style={{ textAlign: 'center' }}>旧</th>
                <th className="abap-diff-split-divider">
                  {liveDriftMode ? 'AI 终版 · Shadow Git' : '变更前 · Baseline'}
                </th>
                <th style={{ textAlign: 'center' }}>新</th>
                <th>{liveDriftMode ? 'SAP 线上版本 · Live' : '变更后 · Latest'}</th>
              </tr>
            </thead>
            <tbody>
              {visibleSplitRows.map((row, idx) => {
                if (row.kind === 'gap') {
                  return (
                    <tr key={row.gapId ?? idx} className="abap-diff-gap-row">
                      <td colSpan={4}>
                        <button
                          type="button"
                          className="abap-diff-gap-pill"
                          onClick={() => expandGap(row.gapId)}
                        >
                          <span>⋯ {row.leftText}（点击展开）</span>
                          {row.contextLabel && (
                            <span style={{ opacity: 0.85, fontFamily: 'ui-monospace, monospace' }}>
                              · {row.contextLabel}
                            </span>
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                }

                const leftCls =
                  row.leftKind === 'del'
                    ? 'abap-diff-line-del'
                    : row.leftKind === 'empty'
                      ? 'abap-diff-line-empty'
                      : '';
                const rightCls =
                  row.rightKind === 'add'
                    ? 'abap-diff-line-add'
                    : row.rightKind === 'empty'
                      ? 'abap-diff-line-empty'
                      : '';

                return (
                  <tr key={idx} data-hunk={row.hunkStart ?? undefined}>
                    <td className={`abap-diff-ln ${leftCls}`}>{row.leftLineNo ?? ''}</td>
                    <td className={`abap-diff-code-cell abap-diff-split-divider ${leftCls}`}>
                      {row.leftKind === 'empty' ? (
                        <>&nbsp;</>
                      ) : (
                        <AbapHighlightedText
                          text={row.leftText}
                          highlights={row.leftHighlights}
                          sideKind={row.leftKind === 'del' ? 'del' : 'context'}
                          searchQueryLower={searchQueryLower}
                          language={language}
                        />
                      )}
                    </td>
                    <td className={`abap-diff-ln ${rightCls}`}>{row.rightLineNo ?? ''}</td>
                    <td className={`abap-diff-code-cell ${rightCls}`}>
                      {row.rightKind === 'empty' ? (
                        <>&nbsp;</>
                      ) : (
                        <AbapHighlightedText
                          text={row.rightText}
                          highlights={row.rightHighlights}
                          sideKind={row.rightKind === 'add' ? 'add' : 'context'}
                          searchQueryLower={searchQueryLower}
                          language={language}
                        />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {hiddenRowCount > 0 && (
            <div className="abap-diff-chunk-bar">
              <span>
                已渲染前 {effectiveLimit} 行，还有 {hiddenRowCount} 行未渲染（大文件性能优化）
              </span>
              <button
                type="button"
                className="abap-diff-btn sm"
                onClick={() => setRenderLimit((n) => n + RENDER_CHUNK_STEP)}
              >
                再加载 {Math.min(RENDER_CHUNK_STEP, hiddenRowCount)} 行
              </button>
              <button
                type="button"
                className="abap-diff-btn sm"
                onClick={() => setRenderLimit(activeRows.length)}
              >
                全部渲染
              </button>
            </div>
          )}
        </div>
      ) : (
        <div
          ref={scrollRef}
          className={`abap-diff-code-scroll ${wrapLines ? 'wrap-on' : 'wrap-off'}`}
        >
          <table className={`abap-diff-table ${wrapLines ? 'wrap-on' : 'wrap-off'}`}>
            <colgroup>
              <col style={{ width: 52 }} />
              <col style={{ width: 52 }} />
              <col style={{ width: 22 }} />
              <col />
            </colgroup>
            <thead>
              <tr className="abap-diff-colhead">
                <th style={{ textAlign: 'center' }}>旧</th>
                <th style={{ textAlign: 'center' }}>新</th>
                <th />
                <th>{liveDriftMode ? '线上对比 · SAP Live' : '行内对比 · Unified Diff'}</th>
              </tr>
            </thead>
            <tbody>
              {visibleUnifiedRows.map((row, idx) => {
                if (row.kind === 'gap') {
                  return (
                    <tr key={row.gapId ?? idx} className="abap-diff-gap-row">
                      <td colSpan={4}>
                        <button
                          type="button"
                          className="abap-diff-gap-pill"
                          onClick={() => expandGap(row.gapId)}
                        >
                          <span>⋯ {row.text}（点击展开）</span>
                          {row.contextLabel && (
                            <span style={{ opacity: 0.85, fontFamily: 'ui-monospace, monospace' }}>
                              · {row.contextLabel}
                            </span>
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                }

                const rowCls =
                  row.kind === 'add'
                    ? 'abap-diff-line-add'
                    : row.kind === 'del'
                      ? 'abap-diff-line-del'
                      : '';
                const sign = row.kind === 'add' ? '+' : row.kind === 'del' ? '-' : ' ';

                return (
                  <tr key={idx} className={rowCls} data-hunk={row.hunkStart ?? undefined}>
                    <td className={`abap-diff-ln ${rowCls}`}>{row.oldLineNo ?? ''}</td>
                    <td className={`abap-diff-ln ${rowCls}`}>{row.newLineNo ?? ''}</td>
                    <td className="abap-diff-sign">{sign}</td>
                    <td className="abap-diff-code-cell">
                      <AbapHighlightedText
                        text={row.text}
                        highlights={row.highlights}
                        sideKind={row.kind}
                        searchQueryLower={searchQueryLower}
                        language={language}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {hiddenRowCount > 0 && (
            <div className="abap-diff-chunk-bar">
              <span>
                已渲染前 {effectiveLimit} 行，还有 {hiddenRowCount} 行未渲染（大文件性能优化）
              </span>
              <button
                type="button"
                className="abap-diff-btn sm"
                onClick={() => setRenderLimit((n) => n + RENDER_CHUNK_STEP)}
              >
                再加载 {Math.min(RENDER_CHUNK_STEP, hiddenRowCount)} 行
              </button>
              <button
                type="button"
                className="abap-diff-btn sm"
                onClick={() => setRenderLimit(activeRows.length)}
              >
                全部渲染
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
