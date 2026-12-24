import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  DiffDetailResponse,
  QualityCheckBadge,
  QualityCheckKind,
  SapObjectRef,
  TouchedObjectRecord,
} from '../shared/types.ts';
import { CodeOutlineBar } from './CodeOutlineBar.tsx';
import {
  buildRawDiffLines,
  buildSplitRowsFromRaw,
  buildUnifiedRowsFromRaw,
  detectDiffLanguage,
  extractCodeOutline,
  mergeTokensWithHighlights,
  type DiffLanguage,
  type InlineSpan,
} from './diff-engine.ts';
import { ObjectHistoryDrawer } from './ObjectHistoryDrawer.tsx';
import {
  buildAddUnitTestsPrompt,
  buildFixQualityPrompt,
} from './prompt-templates.ts';

import { abapDiffApi } from './api.ts';

interface DiffViewerProps {
  sessionId?: string | null;
  record: TouchedObjectRecord;
  diff: DiffDetailResponse | null;
  loading: boolean;
  error: string | null;
  onReconcileFile?: (filePath: string) => Promise<void>;
  onQualityCheckFile?: (filePath: string) => Promise<void>;
  onInspectMcpEvent?: (mcpEventId: string) => void;
  onOpenInExplorer?: (ref: SapObjectRef) => void;
}

type ViewerMode = 'split' | 'unified' | 'source';

const VIEW_MODE_KEY = 'abap-diff:view-mode';
const WRAP_LINES_KEY = 'abap-diff:wrap-lines';
const INITIAL_RENDER_LIMIT = 400;
const RENDER_CHUNK_STEP = 400;

function readViewModePref(): ViewerMode {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(VIEW_MODE_KEY);
      if (saved === 'unified' || saved === 'source' || saved === 'split') return saved;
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
  onQualityCheckFile,
  onInspectMcpEvent,
  onOpenInExplorer,
}: DiffViewerProps) {
  const [viewMode, setViewMode] = useState<ViewerMode>(readViewModePref);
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
  const [checkingQuality, setCheckingQuality] = useState(false);
  const [copyMenuOpen, setCopyMenuOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyPair, setHistoryPair] = useState<{ from: string; to: string; label: string } | null>(null);
  const [historyDiff, setHistoryDiff] = useState<DiffDetailResponse | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [impactOpen, setImpactOpen] = useState(false);
  const [impactLoading, setImpactLoading] = useState(false);
  const [impactError, setImpactError] = useState<string | null>(null);
  const [impactData, setImpactData] = useState<{
    references: SapObjectRef[];
    rawText: string;
    toolUsed: string;
  } | null>(null);
  const [highlightedLineNo, setHighlightedLineNo] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const findInputRef = useRef<HTMLInputElement | null>(null);
  const copyMenuRef = useRef<HTMLDivElement | null>(null);
  const impactMenuRef = useRef<HTMLDivElement | null>(null);
  const pendingScrollHunkRef = useRef<number | null>(null);
  const pendingScrollLineRef = useRef<number | null>(null);
  const language = useMemo(() => detectDiffLanguage(record.filePath), [record.filePath]);

  useEffect(() => {
    if (!copyMenuOpen && !impactOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (copyMenuOpen && copyMenuRef.current && !copyMenuRef.current.contains(e.target as Node)) {
        setCopyMenuOpen(false);
      }
      if (impactOpen && impactMenuRef.current && !impactMenuRef.current.contains(e.target as Node)) {
        setImpactOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [copyMenuOpen, impactOpen]);

  const activeDiff = liveDriftMode ? liveDriftDiff : historyPair ? historyDiff : diff;
  const activeLoading = liveDriftMode
    ? liveDriftLoading
    : historyPair
      ? historyLoading
      : loading;
  const activeError = liveDriftMode ? liveDriftError : historyPair ? historyError : error;

  const diffIdentity = `${record.filePath}:${liveDriftMode ? 'live' : historyPair ? `hist-${historyPair.from}-${historyPair.to}` : 'session'}:${activeDiff?.baseCommit ?? ''}:${activeDiff?.headCommit ?? ''}`;
  useEffect(() => {
    setExpandedGapIds(new Set());
    setRenderLimit(INITIAL_RENDER_LIMIT);
    setActiveHunk(0);
    setActiveFindIdx(0);
    setHighlightedLineNo(null);
    pendingScrollHunkRef.current = null;
    pendingScrollLineRef.current = null;
  }, [diffIdentity]);

  useEffect(() => {
    setLiveDriftMode(false);
    setLiveDriftDiff(null);
    setLiveDriftError(null);
    setHistoryOpen(false);
    setHistoryPair(null);
    setHistoryDiff(null);
    setHistoryError(null);
    setImpactOpen(false);
    setImpactData(null);
    setImpactError(null);
  }, [sessionId, record.filePath]);

  const handleSelectHistoryPair = async (fromCommit: string, toCommit: string, label: string) => {
    setLiveDriftMode(false);
    setHistoryPair({ from: fromCommit, to: toCommit, label });
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const res = await abapDiffApi.getHistoryDiff(record.filePath, fromCommit, toCommit);
      setHistoryDiff(res.diff);
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : String(err));
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleClearHistoryDiff = () => {
    setHistoryPair(null);
    setHistoryDiff(null);
    setHistoryError(null);
  };

  const handleToggleImpact = async () => {
    if (impactOpen) {
      setImpactOpen(false);
      return;
    }
    setImpactOpen(true);
    if (impactData || impactLoading) return;
    setImpactLoading(true);
    setImpactError(null);
    try {
      const parentMatch = /^[^/]+\/FUGR\/([^/]+)\/[^/]+\.func\.abap$/i.exec(record.filePath);
      const res = await abapDiffApi.getObjectImpact({
        serverName: record.serverName,
        objectType: record.objectType,
        objectName: record.objectName,
        objectUrl: record.objectUrl,
        parent: parentMatch ? decodeURIComponent(parentMatch[1]) : undefined,
      });
      setImpactData(res);
    } catch (err) {
      setImpactError(err instanceof Error ? err.message : String(err));
    } finally {
      setImpactLoading(false);
    }
  };

  const handleQualitySingle = async () => {
    if (!onQualityCheckFile || checkingQuality) return;
    setCheckingQuality(true);
    try {
      await onQualityCheckFile(record.filePath);
    } finally {
      setCheckingQuality(false);
    }
  };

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

  const changeViewMode = (mode: ViewerMode) => {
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

  const isDeletedSourceFallback = Boolean(activeDiff?.changeKind === 'D' && !liveDriftMode);
  const pureSourceText = useMemo(() => {
    if (!activeDiff) return '';
    return isDeletedSourceFallback ? activeDiff.beforeText : activeDiff.afterText;
  }, [activeDiff, isDeletedSourceFallback]);

  const sourceLines = useMemo(() => {
    if (!pureSourceText) return [];
    const normalized = pureSourceText.replace(/\r\n/g, '\n');
    const arr = normalized.split('\n');
    if (arr.length > 0 && arr[arr.length - 1] === '') arr.pop();
    return arr;
  }, [pureSourceText]);

  const outlineItems = useMemo(() => {
    if (!pureSourceText) return [];
    return extractCodeOutline(
      pureSourceText,
      viewMode === 'source' || isDeletedSourceFallback ? undefined : rawLines,
    );
  }, [pureSourceText, viewMode, isDeletedSourceFallback, rawLines]);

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

  const activeRowsCount =
    viewMode === 'source'
      ? sourceLines.length
      : viewMode === 'split'
        ? splitRows.length
        : unifiedRows.length;
  const searchQueryLower = findOpen ? findQuery.trim().toLowerCase() : '';

  // If searching in a huge file, auto-expand render window so matches aren't hidden
  const effectiveLimit = searchQueryLower ? activeRowsCount : renderLimit;
  const visibleSplitRows = useMemo(
    () => splitRows.slice(0, effectiveLimit),
    [splitRows, effectiveLimit],
  );
  const visibleUnifiedRows = useMemo(
    () => unifiedRows.slice(0, effectiveLimit),
    [unifiedRows, effectiveLimit],
  );
  const visibleSourceLines = useMemo(
    () => sourceLines.slice(0, effectiveLimit),
    [sourceLines, effectiveLimit],
  );
  const hiddenRowCount = Math.max(0, activeRowsCount - effectiveLimit);

  const totalHunks = useMemo(() => {
    if (viewMode === 'source') return 0;
    const rows = viewMode === 'split' ? splitRows : unifiedRows;
    let maxHunk = 0;
    for (const row of rows) {
      if (row.hunkStart && row.hunkStart > maxHunk) maxHunk = row.hunkStart;
    }
    return maxHunk;
  }, [viewMode, splitRows, unifiedRows]);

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

  const jumpToLine = (lineNo: number) => {
    setHighlightedLineNo(lineNo);
    pendingScrollLineRef.current = lineNo;
    if (viewMode !== 'source' && !showAll) {
      setShowAll(true);
    }
    if (viewMode === 'source') {
      if (lineNo > effectiveLimit) setRenderLimit(lineNo + 120);
    } else if (viewMode === 'split') {
      const idx = splitRows.findIndex(
        (r) => r.kind === 'row' && (r.rightLineNo === lineNo || r.leftLineNo === lineNo),
      );
      if (idx >= effectiveLimit) setRenderLimit(idx + 120);
      else if (idx === -1 && lineNo > effectiveLimit) setRenderLimit(lineNo + 120);
    } else {
      const idx = unifiedRows.findIndex(
        (r) => r.kind !== 'gap' && (r.newLineNo === lineNo || r.oldLineNo === lineNo),
      );
      if (idx >= effectiveLimit) setRenderLimit(idx + 120);
      else if (idx === -1 && lineNo > effectiveLimit) setRenderLimit(lineNo + 120);
    }
  };

  useEffect(() => {
    const targetLine = pendingScrollLineRef.current;
    if (targetLine === null) return;
    const container = scrollRef.current;
    if (!container) return;
    const el = container.querySelector(`[data-line-no="${targetLine}"]`);
    if (el && typeof (el as HTMLElement).scrollIntoView === 'function') {
      pendingScrollLineRef.current = null;
      (el as HTMLElement).scrollIntoView({ block: 'center', behavior: 'smooth' });
      const timer = setTimeout(() => {
        setHighlightedLineNo((cur) => (cur === targetLine ? null : cur));
      }, 1300);
      return () => clearTimeout(timer);
    }
    if (viewMode === 'split' && showAll) {
      const idx = splitRows.findIndex(
        (r) => r.kind === 'row' && (r.rightLineNo === targetLine || r.leftLineNo === targetLine),
      );
      if (idx >= renderLimit) setRenderLimit(idx + 120);
    } else if (viewMode === 'unified' && showAll) {
      const idx = unifiedRows.findIndex(
        (r) => r.kind !== 'gap' && (r.newLineNo === targetLine || r.oldLineNo === targetLine),
      );
      if (idx >= renderLimit) setRenderLimit(idx + 120);
    } else if (viewMode === 'source' && targetLine > renderLimit) {
      setRenderLimit(targetLine + 120);
    }
  }, [
    visibleSplitRows,
    visibleUnifiedRows,
    visibleSourceLines,
    splitRows,
    unifiedRows,
    viewMode,
    renderLimit,
    showAll,
    highlightedLineNo,
  ]);

  const jumpToHunk = (direction: -1 | 1) => {
    if (totalHunks === 0) return;
    const activeRows = viewMode === 'split' ? splitRows : unifiedRows;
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
    if (viewMode === 'source') {
      for (const line of visibleSourceLines) {
        if (line.toLowerCase().includes(searchQueryLower)) count++;
      }
    } else if (viewMode === 'split') {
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
  }, [searchQueryLower, viewMode, visibleSplitRows, visibleUnifiedRows, visibleSourceLines]);

  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;
    const marks = container.querySelectorAll('mark.abap-diff-find-hit');
    marks.forEach((m, i) => {
      if (i === activeFindIdx) m.classList.add('active');
      else m.classList.remove('active');
    });
  }, [activeFindIdx, searchQueryLower, visibleSplitRows, visibleUnifiedRows, visibleSourceLines]);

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
            <span className="abap-diff-meta-pill active-ok">已激活</span>
          )}
          {record.active === false && (
            <span className="abap-diff-meta-pill active-warn">未激活</span>
          )}
          {record.transport && (
            <span className="abap-diff-meta-pill">{record.transport}</span>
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
              线上已变 (+{record.syncStatus.driftAdditions ?? 0}/-{record.syncStatus.driftDeletions ?? 0})
            </span>
          )}
          {record.syncStatus?.drifted === false && (
            <span
              className="abap-diff-meta-pill active-ok"
              title={`上次校验: ${record.syncStatus.checkedAt}，与 SAP 线上版本一致`}
            >
              与线上一致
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
            const icon = badge.status === 'pass' ? '✓' : badge.status === 'warn' ? '!' : '✗';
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
            <button
              type="button"
              className={`abap-diff-seg-btn ${viewMode === 'source' ? 'active' : ''}`}
              onClick={() => changeViewMode('source')}
              title="纯净查看最新源码"
            >
              源码
            </button>
          </div>

          <div className="abap-diff-pill-group">
            <button
              type="button"
              className={`abap-diff-group-btn ${historyOpen ? 'active' : ''}`}
              onClick={() => setHistoryOpen((v) => !v)}
              title="查看该对象的跨会话版本变更编年史与历史对比"
            >
              历史
            </button>
            {sessionId && record.changeKind !== 'D' && onQualityCheckFile && (
              <button
                type="button"
                disabled={checkingQuality}
                className="abap-diff-group-btn"
                onClick={() => void handleQualitySingle()}
                title="原地只读重跑 Syntax / ATC / ABAP Unit 检查"
              >
                {checkingQuality ? '重检中…' : '重检'}
              </button>
            )}
            <div ref={impactMenuRef} className="abap-diff-menu-wrap">
              <button
                type="button"
                className={`abap-diff-group-btn ${impactOpen ? 'active' : ''}`}
                onClick={() => void handleToggleImpact()}
                title="只读查询 SAP Where-Used / CDS 依赖影响面"
              >
                影响面
              </button>
              {impactOpen && (
                <div className="abap-diff-menu-popover" style={{ minWidth: 270, maxWidth: 360, padding: 8 }}>
                  <div style={{ fontSize: 11.5, fontWeight: 700, marginBottom: 6, display: 'flex', justifyContent: 'space-between' }}>
                    <span>影响面与依赖 ({impactData?.references.length ?? 0})</span>
                    {impactData?.toolUsed && (
                      <span style={{ opacity: 0.6, fontWeight: 400 }}>{impactData.toolUsed}</span>
                    )}
                  </div>
                  {impactLoading ? (
                    <div style={{ fontSize: 12, opacity: 0.72, padding: '6px 2px' }}>正在查询 SAP 引用关系…</div>
                  ) : impactError ? (
                    <div style={{ fontSize: 12, color: '#ef4444', padding: '4px 2px' }}>{impactError}</div>
                  ) : !impactData || impactData.references.length === 0 ? (
                    <div style={{ fontSize: 12, opacity: 0.72, padding: '4px 2px' }}>
                      {impactData?.rawText?.trim() ? impactData.rawText.slice(0, 240) : '未检索到外部引用对象。'}
                    </div>
                  ) : (
                    <div style={{ maxHeight: 240, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 3 }}>
                      {impactData.references.map((r, i) => (
                        <button
                          key={`${r.objectType}:${r.objectName}:${i}`}
                          type="button"
                          className="abap-diff-menu-item"
                          onClick={() => {
                            onOpenInExplorer?.(r);
                            setImpactOpen(false);
                          }}
                          title="在「SAP 速查」中打开查看源码"
                        >
                          <span style={{ fontFamily: 'ui-monospace, monospace', fontWeight: 600 }}>
                            {r.objectType} {r.objectName}
                          </span>
                          <span className="abap-diff-menu-hint">
                            {r.description ? r.description.slice(0, 22) : r.packageName || '查看'}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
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
            {viewMode !== 'source' && (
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
            )}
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
                title="复制旧源码、新源码、Patch 或质量修复指令"
              >
                <span>
                  {copiedLabel === 'before'
                    ? '✓ 旧源码'
                    : copiedLabel === 'after'
                      ? '✓ 新源码'
                      : copiedLabel === 'patch'
                        ? '✓ Patch'
                        : copiedLabel === 'unit'
                          ? '✓ 单测指令'
                          : copiedLabel === 'fix'
                            ? '✓ 修复指令'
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
                  <button
                    type="button"
                    className="abap-diff-menu-item"
                    onClick={() => {
                      const changedMethods = outlineItems
                        .filter((it) => it.additions > 0 || it.deletions > 0)
                        .map((it) => it.label);
                      copyText(
                        buildAddUnitTestsPrompt([record], {
                          methodNames: changedMethods,
                          unifiedPatch: activeDiff?.unifiedPatch,
                        }),
                        'unit',
                      );
                      setCopyMenuOpen(false);
                    }}
                  >
                    <span>补写单测指令</span>
                    <span className="abap-diff-menu-hint">Prompt</span>
                  </button>
                  <button
                    type="button"
                    className="abap-diff-menu-item"
                    onClick={() => {
                      copyText(buildFixQualityPrompt([record]), 'fix');
                      setCopyMenuOpen(false);
                    }}
                  >
                    <span>修复质检指令</span>
                    <span className="abap-diff-menu-hint">Prompt</span>
                  </button>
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

      {historyOpen && (
        <ObjectHistoryDrawer
          filePath={record.filePath}
          activePair={historyPair ? { from: historyPair.from, to: historyPair.to } : null}
          onSelectDiffPair={(from, to, label) => void handleSelectHistoryPair(from, to, label)}
          onClearHistoryDiff={handleClearHistoryDiff}
          onClose={() => setHistoryOpen(false)}
        />
      )}

      {historyPair && (
        <div
          className="abap-diff-findbar"
          style={{
            justifyContent: 'space-between',
          }}
        >
          <span style={{ color: 'var(--abap-accent)', fontWeight: 500 }}>
            历史对比 · {historyPair.label}
          </span>
          <button
            type="button"
            className="abap-diff-btn sm"
            onClick={handleClearHistoryDiff}
          >
            返回当前
          </button>
        </div>
      )}

      {outlineItems.length > 0 && (
        <CodeOutlineBar
          items={outlineItems}
          isDiffMode={viewMode !== 'source'}
          highlightedLineNo={highlightedLineNo}
          onJumpToLine={jumpToLine}
        />
      )}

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
              justifyContent: 'space-between',
            }}
          >
            <span style={{ color: 'var(--abap-ok)', fontWeight: 500 }}>
              与 SAP 线上版本一致，无外部差异
            </span>
            <button
              type="button"
              className="abap-diff-btn sm"
              onClick={() => setLiveDriftMode(false)}
            >
              返回改动
            </button>
          </div>
        )}

      {viewMode === 'source' && activeDiff && !activeLoading && !activeError && (
        <div
          className="abap-diff-findbar"
          style={{ justifyContent: 'space-between' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className={`abap-diff-meta-pill ${liveDriftMode ? 'active-ok' : ''}`}>
              {liveDriftMode ? 'SAP 线上最新' : '本地追踪版'}
            </span>
            {isDeletedSourceFallback && (
              <span style={{ fontSize: 11.5, color: 'var(--abap-warn)', fontWeight: 500 }}>
                对象已删除，当前展示删除前源码
              </span>
            )}
          </div>
          {sessionId && record.changeKind !== 'D' && (
            <button
              type="button"
              className={`abap-diff-btn sm ${liveDriftMode ? 'active' : ''}`}
              onClick={() => void toggleLiveDrift()}
            >
              {liveDriftMode ? '切回本地版' : '同步 SAP 最新'}
            </button>
          )}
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
      ) : viewMode === 'source' ? (
        <div
          ref={scrollRef}
          className={`abap-diff-code-scroll ${wrapLines ? 'wrap-on' : 'wrap-off'}`}
        >
          <table className={`abap-diff-table ${wrapLines ? 'wrap-on' : 'wrap-off'}`}>
            <colgroup>
              <col style={{ width: 54 }} />
              <col />
            </colgroup>
            <thead>
              <tr className="abap-diff-colhead">
                <th style={{ textAlign: 'center' }}>行号</th>
                <th>
                  {liveDriftMode
                    ? `${record.objectType} ${record.objectName} · SAP 实时最新源码`
                    : `${record.objectType} ${record.objectName} · 纯净源码视图`}
                </th>
              </tr>
            </thead>
            <tbody>
              {visibleSourceLines.map((line, idx) => {
                const lineNo = idx + 1;
                const isFlashed = highlightedLineNo === lineNo;
                return (
                  <tr
                    key={lineNo}
                    data-line-no={lineNo}
                    className={isFlashed ? 'abap-diff-line-flash' : undefined}
                  >
                    <td className="abap-diff-ln">{lineNo}</td>
                    <td className="abap-diff-code-cell">
                      <AbapHighlightedText
                        text={line}
                        sideKind="context"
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
                onClick={() => setRenderLimit(activeRowsCount)}
              >
                全部渲染
              </button>
            </div>
          )}
        </div>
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

                const targetLn = row.rightLineNo ?? row.leftLineNo ?? undefined;
                const isFlashed = Boolean(targetLn && highlightedLineNo === targetLn);

                return (
                  <tr
                    key={idx}
                    data-hunk={row.hunkStart ?? undefined}
                    data-line-no={targetLn}
                    className={isFlashed ? 'abap-diff-line-flash' : undefined}
                  >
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
                onClick={() => setRenderLimit(activeRowsCount)}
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

                const targetLn = row.newLineNo ?? row.oldLineNo ?? undefined;
                const isFlashed = Boolean(targetLn && highlightedLineNo === targetLn);

                return (
                  <tr
                    key={idx}
                    className={`${rowCls}${isFlashed ? ' abap-diff-line-flash' : ''}`}
                    data-hunk={row.hunkStart ?? undefined}
                    data-line-no={targetLn}
                  >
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
                onClick={() => setRenderLimit(activeRowsCount)}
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
