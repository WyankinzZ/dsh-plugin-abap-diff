import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  SapDumpDetail,
  SapDumpSummary,
  SapInactiveItem,
  SapObjectRef,
  SapSearchHit,
  SapSourceResponse,
  SapSystemInfoSnapshot,
  SapTransportItem,
  ServerProfile,
  TouchedObjectRecord,
} from '../shared/types.ts';
import { abapDiffApi } from './api.ts';
import { CodeOutlineBar } from './CodeOutlineBar.tsx';
import { CustomSelect, type CustomSelectOption } from './CustomSelect.tsx';
import {
  extractCodeOutline,
  tokenizeCodeLine,
  type DiffLanguage,
} from './diff-engine.ts';

type ExplorerSubView = 'objects' | 'transports' | 'dumps' | 'inactive';

interface RecentExplorerItem {
  serverName: string;
  objectType: string;
  objectName: string;
  includeType?: string;
  parent?: string;
  objectUrl?: string;
}

interface SapExplorerPanelProps {
  servers: string[];
  serverProfiles?: Record<string, ServerProfile>;
  serverInfos?: Record<string, SapSystemInfoSnapshot>;
  touchedObjects?: TouchedObjectRecord[];
  initialTarget?: (SapObjectRef & { serverName?: string }) | null;
  onConsumeInitialTarget?: () => void;
  defaultTransport?: string;
  onSetDefaultTransport?: (tr: string) => void;
  onCopyPrompt?: (text: string, label: string) => void;
}

const RECENT_STORAGE_KEY = 'abap-diff:explorer-recent';
const MAX_RECENT_ITEMS = 20;
const INITIAL_SOURCE_LIMIT = 400;
const SOURCE_CHUNK_STEP = 400;
const CLAS_INCLUDES = [
  { id: 'main', label: 'main', title: '主实现' },
  { id: 'definitions', label: 'definitions', title: '本地定义' },
  { id: 'implementations', label: 'implementations', title: '本地实现' },
  { id: 'testclasses', label: 'testclasses', title: '单元测试' },
  { id: 'macros', label: 'macros', title: '宏定义' },
];

function readRecentItems(): RecentExplorerItem[] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(RECENT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.slice(0, MAX_RECENT_ITEMS);
      }
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

function writeRecentItems(items: RecentExplorerItem[]): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(items.slice(0, MAX_RECENT_ITEMS)));
    }
  } catch {
    // ignore storage errors
  }
}

function splitLinesSafe(text: string): string[] {
  if (!text) return [];
  const normalized = text.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

function renderSearchHighlightedText(text: string, queryLower: string, language: DiffLanguage): React.ReactNode {
  const tokens = tokenizeCodeLine(text, language);
  if (tokens.length === 0) return ' ';
  return tokens.map((tok, idx) => {
    const cls = tok.kind === 'plain' ? undefined : `abap-tok-${tok.kind}`;
    if (!queryLower) {
      return cls ? (
        <span key={idx} className={cls}>
          {tok.text}
        </span>
      ) : (
        tok.text
      );
    }
    const lower = tok.text.toLowerCase();
    const parts: React.ReactNode[] = [];
    let pos = 0;
    let hit = lower.indexOf(queryLower, pos);
    if (hit === -1) {
      return cls ? (
        <span key={idx} className={cls}>
          {tok.text}
        </span>
      ) : (
        tok.text
      );
    }
    while (hit !== -1) {
      if (hit > pos) parts.push(tok.text.slice(pos, hit));
      parts.push(
        <mark key={`${idx}-${hit}`} className="abap-diff-find-hit">
          {tok.text.slice(hit, hit + queryLower.length)}
        </mark>,
      );
      pos = hit + queryLower.length;
      hit = lower.indexOf(queryLower, pos);
    }
    if (pos < tok.text.length) parts.push(tok.text.slice(pos));
    return cls ? (
      <span key={idx} className={cls}>
        {parts}
      </span>
    ) : (
      <React.Fragment key={idx}>{parts}</React.Fragment>
    );
  });
}

export function SapExplorerPanel({
  servers,
  serverProfiles,
  serverInfos,
  touchedObjects = [],
  initialTarget,
  onConsumeInitialTarget,
  defaultTransport = '',
  onSetDefaultTransport,
  onCopyPrompt,
}: SapExplorerPanelProps) {
  const [subView, setSubView] = useState<ExplorerSubView>('objects');
  const [selectedServer, setSelectedServer] = useState<string>(servers[0] ?? 'abap-adt');

  // Object Search & Source Viewer state
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchHits, setSearchHits] = useState<SapSearchHit[]>([]);
  const [recentItems, setRecentItems] = useState<RecentExplorerItem[]>(() => readRecentItems());

  const [activeTarget, setActiveTarget] = useState<RecentExplorerItem | null>(null);
  const [sourceResp, setSourceResp] = useState<SapSourceResponse | null>(null);
  const [sourceLoading, setSourceLoading] = useState(false);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [tablePreviewOn, setTablePreviewOn] = useState(false);
  const [wrapLines, setWrapLines] = useState(true);
  const [renderLimit, setRenderLimit] = useState(INITIAL_SOURCE_LIMIT);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [highlightedLineNo, setHighlightedLineNo] = useState<number | null>(null);

  // Transports state
  const [trUserFilter, setTrUserFilter] = useState('');
  const [transports, setTransports] = useState<SapTransportItem[]>([]);
  const [trLoading, setTrLoading] = useState(false);
  const [trError, setTrError] = useState<string | null>(null);

  // Dumps state
  const [dumpUserFilter, setDumpUserFilter] = useState('');
  const [dumpProgramFilter, setDumpProgramFilter] = useState('');
  const [dumps, setDumps] = useState<SapDumpSummary[]>([]);
  const [dumpsLoading, setDumpsLoading] = useState(false);
  const [dumpsError, setDumpsError] = useState<string | null>(null);
  const [selectedDumpId, setSelectedDumpId] = useState<string | null>(null);
  const [dumpDetail, setDumpDetail] = useState<SapDumpDetail | null>(null);
  const [dumpDetailLoading, setDumpDetailLoading] = useState(false);
  const [dumpDetailError, setDumpDetailError] = useState<string | null>(null);

  // Inactive objects state
  const [inactiveItems, setInactiveItems] = useState<SapInactiveItem[]>([]);
  const [inactiveLoading, setInactiveLoading] = useState(false);
  const [inactiveError, setInactiveError] = useState<string | null>(null);

  const sourceScrollRef = useRef<HTMLDivElement>(null);
  const findInputRef = useRef<HTMLInputElement>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingScrollLineRef = useRef<number | null>(null);

  useEffect(() => {
    if (servers.length > 0 && !servers.includes(selectedServer)) {
      setSelectedServer(servers[0]);
    }
  }, [servers, selectedServer]);

  const serverOptions = useMemo<CustomSelectOption[]>(() => {
    const list = servers.length > 0 ? servers : ['abap-adt'];
    return list.map((srv) => {
      const prof = serverProfiles?.[srv];
      const info = serverInfos?.[srv];
      const sidText = info?.sid ? `${info.sid}${info.client ? `/${info.client}` : ''}` : '';
      const envText = prof?.envTag ? `[${prof.envTag}] ` : '';
      const label = prof?.label || srv;
      return {
        value: srv,
        label: `${envText}${label}${sidText ? ` · ${sidText}` : ''}`,
      };
    });
  }, [servers, serverProfiles, serverInfos]);

  const touchedShortcuts = useMemo<RecentExplorerItem[]>(() => {
    const out: RecentExplorerItem[] = [];
    const seen = new Set<string>();
    for (const r of touchedObjects) {
      let parent: string | undefined;
      if (r.objectUrl) {
        const fugrM = /\/functions\/groups\/([^/]+)\/fmodules\//i.exec(r.objectUrl);
        if (fugrM?.[1]) parent = decodeURIComponent(fugrM[1]).toUpperCase();
      }
      if (!parent && r.filePath) {
        const pathM = /^[^/]+\/FUGR\/([^/]+)\//i.exec(r.filePath);
        if (pathM?.[1]) parent = pathM[1].toUpperCase();
      }
      const key = `${r.serverName}:${r.objectType}:${r.objectName}:${r.includeType ?? ''}:${parent ?? ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        serverName: r.serverName,
        objectType: r.objectType,
        objectName: r.objectName,
        includeType: r.includeType,
        ...(parent ? { parent } : {}),
        objectUrl: r.objectUrl,
      });
    }
    return out;
  }, [touchedObjects]);

  const recordRecent = useCallback((item: RecentExplorerItem) => {
    setRecentItems((prev) => {
      const key = `${item.serverName}:${item.objectType}:${item.objectName}:${item.includeType ?? ''}`;
      const next = [
        item,
        ...prev.filter(
          (x) => `${x.serverName}:${x.objectType}:${x.objectName}:${x.includeType ?? ''}` !== key,
        ),
      ].slice(0, MAX_RECENT_ITEMS);
      writeRecentItems(next);
      return next;
    });
  }, []);

  const loadObjectSource = useCallback(
    async (
      target: RecentExplorerItem,
      opts: { includeType?: string; previewRows?: number } = {},
    ) => {
      const nextInclude = opts.includeType ?? target.includeType;
      const normalizedTarget: RecentExplorerItem = {
        ...target,
        includeType: nextInclude && nextInclude !== 'main' ? nextInclude : undefined,
      };
      setSubView('objects');
      setSelectedServer(normalizedTarget.serverName);
      setActiveTarget(normalizedTarget);
      setRenderLimit(INITIAL_SOURCE_LIMIT);
      setHighlightedLineNo(null);
      setSourceLoading(true);
      setSourceError(null);
      try {
        const resp = await abapDiffApi.readSapObjectSource({
          serverName: normalizedTarget.serverName,
          objectType: normalizedTarget.objectType,
          objectName: normalizedTarget.objectName,
          includeType: normalizedTarget.includeType,
          parent: normalizedTarget.parent,
          objectUrl: normalizedTarget.objectUrl,
          previewRows: opts.previewRows ?? 0,
        });
        setSourceResp(resp);
        recordRecent(normalizedTarget);
      } catch (err) {
        setSourceResp(null);
        setSourceError(err instanceof Error ? err.message : String(err));
      } finally {
        setSourceLoading(false);
      }
    },
    [recordRecent],
  );

  useEffect(() => {
    if (!initialTarget) return;
    const srv = initialTarget.serverName || selectedServer || servers[0] || 'abap-adt';
    setTablePreviewOn(false);
    void loadObjectSource({
      serverName: srv,
      objectType: initialTarget.objectType,
      objectName: initialTarget.objectName,
      parent: initialTarget.parent,
      objectUrl: initialTarget.objectUrl,
    });
    onConsumeInitialTarget?.();
  }, [initialTarget, loadObjectSource, onConsumeInitialTarget, selectedServer, servers]);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    };
  }, []);

  const handleSearch = useCallback(async () => {
    const q = searchQuery.trim();
    if (!q || !selectedServer) return;
    setSearching(true);
    setSearchError(null);
    try {
      const res = await abapDiffApi.searchSapObjects(selectedServer, q, 30);
      setSearchHits(res.hits);
    } catch (err) {
      setSearchHits([]);
      setSearchError(err instanceof Error ? err.message : String(err));
    } finally {
      setSearching(false);
    }
  }, [searchQuery, selectedServer]);

  const loadTransports = useCallback(async () => {
    if (!selectedServer) return;
    setTrLoading(true);
    setTrError(null);
    try {
      const res = await abapDiffApi.listSapTransports(selectedServer, trUserFilter.trim() || undefined);
      setTransports(res.transports);
    } catch (err) {
      setTransports([]);
      setTrError(err instanceof Error ? err.message : String(err));
    } finally {
      setTrLoading(false);
    }
  }, [selectedServer, trUserFilter]);

  const loadDumps = useCallback(async () => {
    if (!selectedServer) return;
    setDumpsLoading(true);
    setDumpsError(null);
    try {
      const res = await abapDiffApi.listSapDumps(selectedServer, {
        user: dumpUserFilter.trim() || undefined,
        program: dumpProgramFilter.trim() || undefined,
        limit: 15,
      });
      setDumps(res.dumps);
      if (res.dumps.length > 0 && !res.dumps.some((d) => d.dumpId === selectedDumpId)) {
        setSelectedDumpId(res.dumps[0].dumpId);
      }
    } catch (err) {
      setDumps([]);
      setDumpsError(err instanceof Error ? err.message : String(err));
    } finally {
      setDumpsLoading(false);
    }
  }, [selectedServer, dumpUserFilter, dumpProgramFilter, selectedDumpId]);

  useEffect(() => {
    if (subView !== 'dumps' || !selectedDumpId || !selectedServer) return;
    let cancelled = false;
    setDumpDetailLoading(true);
    setDumpDetailError(null);
    void abapDiffApi
      .getSapDumpDetail(selectedServer, selectedDumpId)
      .then((detail) => {
        if (!cancelled) setDumpDetail(detail);
      })
      .catch((err) => {
        if (!cancelled) {
          setDumpDetail(null);
          setDumpDetailError(err instanceof Error ? err.message : String(err));
        }
      })
      .finally(() => {
        if (!cancelled) setDumpDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [subView, selectedDumpId, selectedServer]);

  const loadInactive = useCallback(async () => {
    if (!selectedServer) return;
    setInactiveLoading(true);
    setInactiveError(null);
    try {
      const res = await abapDiffApi.listSapInactiveObjects(selectedServer);
      setInactiveItems(res.items);
    } catch (err) {
      setInactiveItems([]);
      setInactiveError(err instanceof Error ? err.message : String(err));
    } finally {
      setInactiveLoading(false);
    }
  }, [selectedServer]);

  const handleSubViewChange = (next: ExplorerSubView) => {
    setSubView(next);
    if (next === 'transports' && transports.length === 0 && !trLoading) void loadTransports();
    if (next === 'dumps' && dumps.length === 0 && !dumpsLoading) void loadDumps();
    if (next === 'inactive' && inactiveItems.length === 0 && !inactiveLoading) void loadInactive();
  };

  const sourceLines = useMemo(() => splitLinesSafe(sourceResp?.sourceText ?? ''), [sourceResp?.sourceText]);
  const outlineItems = useMemo(
    () => (sourceResp?.sourceText ? extractCodeOutline(sourceResp.sourceText) : []),
    [sourceResp?.sourceText],
  );
  const searchQueryLower = findOpen ? findQuery.trim().toLowerCase() : '';
  const effectiveLimit = searchQueryLower
    ? sourceLines.length
    : Math.min(renderLimit, sourceLines.length);
  const visibleSourceLines = sourceLines.slice(0, effectiveLimit);
  const hiddenLineCount = Math.max(0, sourceLines.length - effectiveLimit);

  useEffect(() => {
    if (subView === 'transports') void loadTransports();
    else if (subView === 'dumps') void loadDumps();
    else if (subView === 'inactive') void loadInactive();
    // Auto-load sub-view data cleanly whenever switching server while inside a sub-view
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedServer]);

  useEffect(() => {
    if (subView !== 'objects' || !sourceResp) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setFindOpen(true);
        setTimeout(() => findInputRef.current?.focus(), 20);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [subView, sourceResp]);

  const jumpToLine = useCallback(
    (lineNo: number) => {
      setHighlightedLineNo(lineNo);
      pendingScrollLineRef.current = lineNo;
      if (lineNo > effectiveLimit) {
        setRenderLimit(Math.max(lineNo + 120, renderLimit));
      }
    },
    [effectiveLimit, renderLimit],
  );

  useEffect(() => {
    const targetLine = pendingScrollLineRef.current;
    if (targetLine === null) return;
    const container = sourceScrollRef.current;
    if (!container) return;
    const row = container.querySelector<HTMLElement>(`tr[data-line-no="${targetLine}"]`);
    if (row) {
      pendingScrollLineRef.current = null;
      row.scrollIntoView({ block: 'center', behavior: 'smooth' });
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      flashTimerRef.current = setTimeout(() => {
        setHighlightedLineNo((cur) => (cur === targetLine ? null : cur));
      }, 1300);
    } else if (targetLine > effectiveLimit) {
      setRenderLimit(Math.min(sourceLines.length, targetLine + 120));
    }
  }, [visibleSourceLines.length, highlightedLineNo, effectiveLimit, sourceLines.length]);

  const activeProfile = serverProfiles?.[selectedServer];
  const activeInfo = serverInfos?.[selectedServer];

  return (
    <div className="abap-explorer-wrap">
      {/* Explorer Subbar */}
      <div className="abap-diff-subbar" style={{ gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <CustomSelect
            options={serverOptions}
            value={selectedServer}
            onChange={(val) => {
              setSelectedServer(val);
              setTransports([]);
              setTrError(null);
              setDumps([]);
              setDumpsError(null);
              setSelectedDumpId(null);
              setDumpDetail(null);
              setDumpDetailError(null);
              setInactiveItems([]);
              setInactiveError(null);
            }}
            menuMinWidth={220}
            title="选择 SAP 系统"
          />
          {activeProfile?.readOnlyLock && (
            <span className="abap-env-badge prd" title="该系统已开启只读保护，禁止写操作">
              只读
            </span>
          )}
          {activeInfo?.release && (
            <span style={{ fontSize: 11, color: 'var(--abap-text-3)' }}>
              SAP {activeInfo.release}{activeInfo.user ? ` · ${activeInfo.user}` : ''}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {defaultTransport && (
            <span className="abap-tr-pill ok" title="当前默认传输请求">
              TR {defaultTransport}
            </span>
          )}
        </div>
      </div>

      <div className="abap-diff-body">
        {/* Left Navigation */}
        <div className="abap-diff-sidebar">
          <div className="abap-explorer-subnav">
            <button
              type="button"
              className={`abap-explorer-tab ${subView === 'objects' ? 'active' : ''}`}
              onClick={() => handleSubViewChange('objects')}
            >
              <span>对象源码</span>
              <span className="abap-diff-count-pill">{recentItems.length}</span>
            </button>
            <button
              type="button"
              className={`abap-explorer-tab ${subView === 'transports' ? 'active' : ''}`}
              onClick={() => handleSubViewChange('transports')}
            >
              <span>我的 TR</span>
              {transports.length > 0 && (
                <span className="abap-diff-count-pill">{transports.length}</span>
              )}
            </button>
            <button
              type="button"
              className={`abap-explorer-tab ${subView === 'dumps' ? 'active' : ''}`}
              onClick={() => handleSubViewChange('dumps')}
            >
              <span>ST22 Dump</span>
              {dumps.length > 0 && (
                <span className="abap-diff-count-pill">{dumps.length}</span>
              )}
            </button>
            <button
              type="button"
              className={`abap-explorer-tab ${subView === 'inactive' ? 'active' : ''}`}
              onClick={() => handleSubViewChange('inactive')}
            >
              <span>未激活对象</span>
              {inactiveItems.length > 0 && (
                <span className="abap-diff-count-pill warn">{inactiveItems.length}</span>
              )}
            </button>
          </div>

          {subView === 'objects' && (
            <div className="abap-diff-tree" style={{ borderTop: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.16))' }}>
              {searchHits.length > 0 && (
                <div className="abap-diff-group-card">
                  <div className="abap-diff-group-header">
                    <span>搜索结果 ({searchHits.length})</span>
                  </div>
                  {searchHits.map((hit) => {
                    const active =
                      activeTarget?.objectName === hit.objectName &&
                      activeTarget?.objectType === hit.objectType;
                    return (
                      <button
                        key={`${hit.objectType}:${hit.objectName}:${hit.parent ?? ''}`}
                        type="button"
                        className={`abap-diff-file-row explorer-item ${active ? 'selected' : ''}`}
                        onClick={() => {
                          setTablePreviewOn(false);
                          void loadObjectSource(hit);
                        }}
                      >
                        <div className="abap-diff-file-main">
                          <span className="abap-diff-type-chip">{hit.objectType}</span>
                          <span className="abap-diff-file-name">{hit.objectName}</span>
                        </div>
                        {hit.description && (
                          <div style={{ fontSize: 11, opacity: 0.68, paddingLeft: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {hit.description}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {touchedShortcuts.length > 0 && (
                <div className="abap-diff-group-card">
                  <div className="abap-diff-group-header">
                    <span>AI 接触过 ({touchedShortcuts.length})</span>
                  </div>
                  {touchedShortcuts.map((item) => {
                    const active =
                      activeTarget?.objectName === item.objectName &&
                      activeTarget?.objectType === item.objectType &&
                      activeTarget?.includeType === item.includeType;
                    return (
                      <button
                        key={`touched:${item.serverName}:${item.objectType}:${item.objectName}:${item.includeType ?? ''}`}
                        type="button"
                        className={`abap-diff-file-row explorer-item ${active ? 'selected' : ''}`}
                        onClick={() => {
                          setTablePreviewOn(false);
                          void loadObjectSource(item);
                        }}
                      >
                        <div className="abap-diff-file-main">
                          <span className="abap-diff-type-chip">{item.objectType}</span>
                          <span className="abap-diff-file-name">
                            {item.objectName}
                            {item.includeType ? `.${item.includeType}` : ''}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="abap-diff-group-card">
                <div className="abap-diff-group-header" style={{ justifyContent: 'space-between' }}>
                  <span>最近查看 ({recentItems.length})</span>
                  {recentItems.length > 0 && (
                    <button
                      type="button"
                      className="abap-diff-btn sm"
                      onClick={() => {
                        setRecentItems([]);
                        writeRecentItems([]);
                      }}
                    >
                      清空
                    </button>
                  )}
                </div>
                {recentItems.length === 0 ? (
                  <div style={{ fontSize: 11.5, color: 'var(--abap-text-3)', padding: '6px 8px' }}>
                    暂无查看记录
                  </div>
                ) : (
                  recentItems.map((item) => (
                    <button
                      key={`recent:${item.serverName}:${item.objectType}:${item.objectName}:${item.includeType ?? ''}`}
                      type="button"
                      className={`abap-diff-file-row explorer-item ${
                        activeTarget?.objectName === item.objectName &&
                        activeTarget?.objectType === item.objectType
                          ? 'selected'
                          : ''
                      }`}
                      onClick={() => {
                        setTablePreviewOn(false);
                        void loadObjectSource(item);
                      }}
                    >
                      <div className="abap-diff-file-main">
                        <span className="abap-diff-type-chip">{item.objectType}</span>
                        <span className="abap-diff-file-name">
                          {item.objectName}
                          {item.includeType ? `.${item.includeType}` : ''}
                        </span>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right Detail Content */}
        <div className="abap-diff-viewer">
          {subView === 'objects' && (
            <>
              <div className="abap-diff-viewer-header" style={{ flexWrap: 'wrap', gap: 8 }}>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSearch();
                  }}
                  style={{ display: 'flex', alignItems: 'center', gap: 6, flex: '1 1 260px' }}
                >
                  <div className="abap-diff-search-wrap" style={{ flex: 1, maxWidth: 280 }}>
                    <span className="abap-diff-search-icon">
                      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                        <circle cx="7" cy="7" r="4.5" />
                        <path d="M10.5 10.5L14 14" strokeLinecap="round" />
                      </svg>
                    </span>
                    <input
                      type="text"
                      className="abap-diff-search"
                      placeholder="搜索对象，如 Z*PO*"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                    />
                  </div>
                  <button type="submit" className="abap-diff-btn sm primary" disabled={searching || !searchQuery.trim()}>
                    {searching ? '搜索中…' : '搜索'}
                  </button>
                </form>

                {activeTarget && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span className="abap-diff-type-chip">{activeTarget.objectType}</span>
                    <strong style={{ fontSize: 12.5, fontFamily: 'var(--abap-mono)' }}>{activeTarget.objectName}</strong>
                    {activeTarget.parent && (
                      <span style={{ fontSize: 11, color: 'var(--abap-text-3)' }}>({activeTarget.parent})</span>
                    )}
                    {activeTarget.objectType === 'TABL' && (
                      <button
                        type="button"
                        className={`abap-diff-btn sm ${tablePreviewOn ? 'active' : ''}`}
                        onClick={() => {
                          const next = !tablePreviewOn;
                          setTablePreviewOn(next);
                          void loadObjectSource(activeTarget, { previewRows: next ? 20 : 0 });
                        }}
                      >
                        {tablePreviewOn ? '隐藏数据' : '数据预览'}
                      </button>
                    )}
                    <button
                      type="button"
                      className="abap-diff-btn sm"
                      onClick={() => onCopyPrompt?.(`${activeTarget.objectType} ${activeTarget.objectName}`, '对象名')}
                    >
                      复制名称
                    </button>
                    {sourceResp?.sourceText && (
                      <button
                        type="button"
                        className="abap-diff-btn sm"
                        onClick={() =>
                          onCopyPrompt?.(
                            sourceResp.sourceText,
                            `${sourceResp.objectType} ${sourceResp.objectName} 源码`,
                          )
                        }
                      >
                        复制源码
                      </button>
                    )}
                    <button
                      type="button"
                      className={`abap-diff-btn sm ${wrapLines ? 'active' : ''}`}
                      onClick={() => setWrapLines((w) => !w)}
                    >
                      折行
                    </button>
                    <button
                      type="button"
                      className={`abap-diff-btn sm ${findOpen ? 'active' : ''}`}
                      onClick={() => {
                        setFindOpen((f) => {
                          const next = !f;
                          if (next) setTimeout(() => findInputRef.current?.focus(), 20);
                          return next;
                        });
                      }}
                    >
                      查找
                    </button>
                    <button
                      type="button"
                      className="abap-diff-btn sm"
                      disabled={sourceLoading}
                      onClick={() =>
                        void loadObjectSource(activeTarget, {
                          previewRows: tablePreviewOn ? 20 : 0,
                        })
                      }
                    >
                      {sourceLoading ? '读取中…' : '刷新'}
                    </button>
                  </div>
                )}
              </div>

              {activeTarget?.objectType === 'CLAS' && (
                <div className="abap-diff-subbar" style={{ gap: 6, padding: '5px 14px' }}>
                  <div className="abap-diff-segmented">
                    {CLAS_INCLUDES.map((inc) => {
                      const current = activeTarget.includeType || 'main';
                      return (
                        <button
                          key={inc.id}
                          type="button"
                          title={inc.title}
                          className={`abap-diff-seg-btn ${current === inc.id ? 'active' : ''}`}
                          onClick={() => void loadObjectSource(activeTarget, { includeType: inc.id })}
                        >
                          {inc.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {findOpen && (
                <div className="abap-diff-subbar" style={{ gap: 8, padding: '6px 14px' }}>
                  <input
                    ref={findInputRef}
                    type="text"
                    className="abap-diff-search"
                    style={{ maxWidth: 280 }}
                    placeholder="在当前源码中查找关键字…"
                    value={findQuery}
                    onChange={(e) => setFindQuery(e.target.value)}
                  />
                  {findQuery && (
                    <button type="button" className="abap-diff-btn sm" onClick={() => setFindQuery('')}>
                      清除
                    </button>
                  )}
                </div>
              )}

              {searchError && (
                <div className="abap-diff-error" style={{ margin: '8px 14px' }}>
                  搜索失败：{searchError}
                </div>
              )}
              {sourceError && (
                <div className="abap-diff-error" style={{ margin: '8px 14px' }}>
                  读取源码失败：{sourceError}
                </div>
              )}

              {outlineItems.length > 0 && (
                <CodeOutlineBar
                  items={outlineItems}
                  isDiffMode={false}
                  highlightedLineNo={highlightedLineNo}
                  onJumpToLine={jumpToLine}
                />
              )}

              {sourceResp?.tablePreviewText && (
                <div style={{ margin: '8px 14px 0', padding: 10, borderRadius: 8, border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.2))', maxHeight: 220, overflow: 'auto', fontSize: 11.5 }}>
                  <div style={{ fontWeight: 600, marginBottom: 6 }}>
                    表数据预览 · {sourceResp.objectName} (上限 20 行)
                  </div>
                  <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontFamily: 'ui-monospace, monospace' }}>
                    {sourceResp.tablePreviewText}
                  </pre>
                </div>
              )}

              {sourceResp ? (
                <div
                  ref={sourceScrollRef}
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
                          {sourceResp.objectType} {sourceResp.objectName}
                          {sourceResp.includeType ? `.${sourceResp.includeType}` : ''} · {sourceResp.serverName}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleSourceLines.map((line, idx) => {
                        const lineNo = idx + 1;
                        return (
                          <tr
                            key={lineNo}
                            data-line-no={lineNo}
                            className={highlightedLineNo === lineNo ? 'abap-diff-line-flash' : undefined}
                          >
                            <td className="abap-diff-ln">{lineNo}</td>
                            <td className="abap-diff-code-cell">
                              {renderSearchHighlightedText(line, searchQueryLower, sourceResp.language)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>

                  {hiddenLineCount > 0 && (
                    <div className="abap-diff-chunk-bar">
                      <span>已渲染前 {effectiveLimit} 行，还有 {hiddenLineCount} 行未渲染</span>
                      <button
                        type="button"
                        className="abap-diff-btn sm"
                        onClick={() => setRenderLimit((n) => n + SOURCE_CHUNK_STEP)}
                      >
                        再加载 {Math.min(SOURCE_CHUNK_STEP, hiddenLineCount)} 行
                      </button>
                      <button
                        type="button"
                        className="abap-diff-btn sm"
                        onClick={() => setRenderLimit(sourceLines.length)}
                      >
                        全部渲染
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                !sourceLoading && (
                  <div className="abap-diff-empty">
                    <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--abap-text)' }}>SAP 对象源码</div>
                    <div style={{ maxWidth: 360, fontSize: 12, lineHeight: 1.6 }}>
                      输入对象名搜索，或从左侧选择对象查看最新源码。
                    </div>
                  </div>
                )
              )}
            </>
          )}

          {subView === 'transports' && (
            <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', padding: 14, gap: 10, overflow: 'auto' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <input
                  type="text"
                  className="abap-diff-search"
                  style={{ maxWidth: 180, paddingLeft: 9 }}
                  placeholder="按用户名筛选"
                  value={trUserFilter}
                  onChange={(e) => setTrUserFilter(e.target.value)}
                />
                <button type="button" className="abap-diff-btn sm primary" disabled={trLoading} onClick={() => void loadTransports()}>
                  {trLoading ? '查询中…' : '刷新'}
                </button>
                {defaultTransport && (
                  <button
                    type="button"
                    className="abap-diff-btn sm ghost"
                    onClick={() => onSetDefaultTransport?.('')}
                  >
                    清除默认 ({defaultTransport})
                  </button>
                )}
              </div>

              {trError && <div className="abap-diff-error">{trError}</div>}

              {transports.length === 0 && !trLoading ? (
                <div className="abap-diff-empty">暂无传输请求，点击「刷新」拉取。</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {transports.map((tr) => {
                    const isDefault = defaultTransport === tr.trkorr;
                    return (
                      <div
                        key={tr.trkorr}
                        className={`abap-explorer-card ${isDefault ? 'active' : ''}`}
                      >
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <strong style={{ fontFamily: 'var(--abap-mono)', fontSize: 12.5 }}>{tr.trkorr}</strong>
                            {tr.type && <span className="abap-diff-type-chip">{tr.type}</span>}
                            {tr.status && <span className="abap-tr-pill muted">{tr.status}</span>}
                            {tr.owner && <span style={{ fontSize: 11, color: 'var(--abap-text-3)' }}>{tr.owner}</span>}
                            {tr.targetSystem && <span style={{ fontSize: 11, color: 'var(--abap-text-3)' }}>→ {tr.targetSystem}</span>}
                            {typeof tr.tasksCount === 'number' && (
                              <span style={{ fontSize: 11, color: 'var(--abap-text-3)' }}>{tr.tasksCount} 任务</span>
                            )}
                          </div>
                          {tr.description && <div style={{ fontSize: 12, color: 'var(--abap-text-2)' }}>{tr.description}</div>}
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                          <button
                            type="button"
                            className={`abap-diff-btn sm ${isDefault ? 'active' : ''}`}
                            onClick={() => onSetDefaultTransport?.(tr.trkorr)}
                          >
                            {isDefault ? '当前默认' : '设为默认'}
                          </button>
                          <button
                            type="button"
                            className="abap-diff-btn sm"
                            onClick={() =>
                              onCopyPrompt?.(
                                `后续在 ${selectedServer} 修改或创建 ABAP 对象时，请优先使用传输请求（TR）：${tr.trkorr}${tr.description ? `（${tr.description}）` : ''}。`,
                                `TR ${tr.trkorr} 约束`,
                              )
                            }
                          >
                            复制约束
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {subView === 'dumps' && (
            <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
              <div className="abap-diff-subbar" style={{ gap: 6 }}>
                <input
                  type="text"
                  className="abap-diff-search"
                  style={{ maxWidth: 150, paddingLeft: 9 }}
                  placeholder="用户名"
                  value={dumpUserFilter}
                  onChange={(e) => setDumpUserFilter(e.target.value)}
                />
                <input
                  type="text"
                  className="abap-diff-search"
                  style={{ maxWidth: 180, paddingLeft: 9 }}
                  placeholder="程序 / 类名"
                  value={dumpProgramFilter}
                  onChange={(e) => setDumpProgramFilter(e.target.value)}
                />
                <button type="button" className="abap-diff-btn sm primary" disabled={dumpsLoading} onClick={() => void loadDumps()}>
                  {dumpsLoading ? '拉取中…' : '刷新'}
                </button>
              </div>

              {dumpsError && <div className="abap-diff-error" style={{ margin: '8px 14px' }}>{dumpsError}</div>}

              <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: '300px 1fr' }}>
                <div style={{ borderRight: '1px solid var(--abap-border)', overflow: 'auto', padding: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {dumps.length === 0 && !dumpsLoading ? (
                    <div style={{ fontSize: 12, color: 'var(--abap-text-3)', padding: 12 }}>暂无 ST22 Dump</div>
                  ) : (
                    dumps.map((d) => (
                      <button
                        key={d.dumpId}
                        type="button"
                        className={`abap-diff-file-row explorer-item ${selectedDumpId === d.dumpId ? 'selected' : ''}`}
                        onClick={() => setSelectedDumpId(d.dumpId)}
                      >
                        <div className="abap-diff-file-main">
                          <span className="abap-diff-type-chip" style={{ color: 'var(--abap-err)' }}>
                            {d.exceptionType || 'DUMP'}
                          </span>
                          <span className="abap-diff-file-name">{d.program || d.dumpId}</span>
                        </div>
                        <div style={{ fontSize: 10.5, color: 'var(--abap-text-3)', paddingLeft: 2 }}>
                          {[d.user, d.date, d.time].filter(Boolean).join(' · ') || d.summary}
                        </div>
                      </button>
                    ))
                  )}
                </div>

                <div style={{ overflow: 'auto', padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {dumpDetailLoading ? (
                    <div style={{ fontSize: 12, color: 'var(--abap-text-3)' }}>加载中…</div>
                  ) : dumpDetailError ? (
                    <div className="abap-diff-error">{dumpDetailError}</div>
                  ) : dumpDetail ? (
                    <>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 12.5, fontFamily: 'var(--abap-mono)' }}>{dumpDetail.dumpId}</strong>
                        <button
                          type="button"
                          className="abap-diff-btn sm primary"
                          onClick={() =>
                            onCopyPrompt?.(
                              `请帮我分析以下 SAP ST22 Short Dump（系统 ${selectedServer}，ID: ${dumpDetail.dumpId}）的根本原因并给出修复方案：\n\n\`\`\`\n${dumpDetail.rawText.slice(0, 4500)}\n\`\`\``,
                              'Dump 排查 Prompt',
                            )
                          }
                        >
                          复制排查 Prompt
                        </button>
                      </div>
                      <pre className="abap-mcp-pre" style={{ maxHeight: 'none', flex: 1 }}>
                        {dumpDetail.rawText}
                      </pre>
                    </>
                  ) : (
                    <div className="abap-diff-empty">选择左侧 Dump 查看调用栈</div>
                  )}
                </div>
              </div>
            </div>
          )}

          {subView === 'inactive' && (
            <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', padding: 14, gap: 10, overflow: 'auto' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button type="button" className="abap-diff-btn sm primary" disabled={inactiveLoading} onClick={() => void loadInactive()}>
                    {inactiveLoading ? '拉取中…' : '刷新'}
                  </button>
                  <span style={{ fontSize: 12, color: 'var(--abap-text-2)' }}>{inactiveItems.length} 个未激活</span>
                </div>
                {inactiveItems.length > 0 && (
                  <button
                    type="button"
                    className="abap-diff-btn sm"
                    onClick={() =>
                      onCopyPrompt?.(
                        `请帮我在 SAP 系统 ${selectedServer} 中按依赖顺序激活以下未激活对象，并确认激活后无语法错误：\n\n${inactiveItems
                          .map((it) => `- ${it.objectType} ${it.objectName}`)
                          .join('\n')}`,
                        '批量激活指令',
                      )
                    }
                  >
                    复制激活指令
                  </button>
                )}
              </div>

              {inactiveError && <div className="abap-diff-error">{inactiveError}</div>}

              {inactiveItems.length === 0 && !inactiveLoading ? (
                <div className="abap-diff-empty">暂无未激活对象</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {inactiveItems.map((it) => (
                    <div key={`${it.objectType}:${it.objectName}`} className="abap-explorer-card">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className="abap-diff-type-chip">{it.objectType}</span>
                        <strong style={{ fontSize: 12, fontFamily: 'var(--abap-mono)' }}>{it.objectName}</strong>
                      </div>
                      <button
                        type="button"
                        className="abap-diff-btn sm"
                        onClick={() => {
                          setTablePreviewOn(false);
                          void loadObjectSource({
                            serverName: it.serverName,
                            objectType: it.objectType,
                            objectName: it.objectName,
                            parent: it.parent,
                            objectUrl: it.objectUrl,
                          });
                        }}
                      >
                        查看源码
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
