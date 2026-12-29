import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  SapDumpDetail,
  SapDumpSummary,
  SapFunctionGroupMembers,
  SapInactiveItem,
  SapObjectRef,
  SapPackageInventory,
  SapSearchHit,
  SapSourceResponse,
  SapSystemInfoSnapshot,
  SapTransportDetail,
  SapTransportItem,
  ServerProfile,
  TouchedObjectRecord,
} from '../shared/types.ts';
import { abapDiffApi } from './api.ts';
import { CodeOutlineBar } from './CodeOutlineBar.tsx';
import { syncCopilotModelContext } from './copilot-bridge.ts';
import { CustomSelect, type CustomSelectOption } from './CustomSelect.tsx';
import { SapTrRadarPanel } from './SapTrRadarPanel.tsx';
import {
  extractCodeOutline,
  tokenizeCodeLine,
  type DiffLanguage,
} from './diff-engine.ts';
import {
  extractIncludesFromSource,
  extractLineNavTargets,
  groupObjectsBySe80Category,
  parseSe11Fields,
} from './se80-helpers.ts';

export type ExplorerSubView = 'objects' | 'transports' | 'tr_radar' | 'dumps' | 'inactive';

interface RecentExplorerItem {
  serverName: string;
  objectType: string;
  objectName: string;
  includeType?: string;
  parent?: string;
  objectUrl?: string;
  packageName?: string;
}

interface Se80ProgCache {
  includes: string[];
  loading?: boolean;
  error?: string;
}

interface Se80PkgCache {
  data?: SapPackageInventory;
  loading?: boolean;
  error?: string;
}

interface Se80FugrCache {
  data?: SapFunctionGroupMembers;
  loading?: boolean;
  error?: string;
}

interface Se80TrDetailCache {
  data?: SapTransportDetail;
  loading?: boolean;
  error?: string;
}

const VIEWABLE_TR_TYPES = new Set([
  'PROG',
  'INCL',
  'CLAS',
  'INTF',
  'FUGR',
  'FUNC',
  'TABL',
  'STRU',
  'DDLS',
  'VIEW',
]);

function getTrReleaseBadge(status?: string, statusText?: string, bucket?: string): { label: string; cls: string } {
  const s = String(status ?? '').trim().toUpperCase();
  const st = String(statusText ?? '').trim().toLowerCase();
  const b = String(bucket ?? '').trim().toLowerCase();
  if (s === 'R' || s === 'O' || s === 'N' || b === 'released' || st.includes('released')) {
    return { label: '已释放', cls: 'ok' };
  }
  if (s === 'D' || s === 'L' || b === 'modifiable' || st.includes('modifiable')) {
    return { label: '未释放', cls: 'warn' };
  }
  return { label: statusText || status || '未知状态', cls: 'muted' };
}

export interface ExplorerRadarNavTarget {
  subView?: ExplorerSubView;
  serverName?: string;
  targetServerName?: string;
  trkorr?: string;
  demoId?: string;
}

interface SapExplorerPanelProps {
  servers: string[];
  serverProfiles?: Record<string, ServerProfile>;
  serverInfos?: Record<string, SapSystemInfoSnapshot>;
  touchedObjects?: TouchedObjectRecord[];
  initialTarget?: (SapObjectRef & { serverName?: string; jumpLine?: number }) | null;
  onConsumeInitialTarget?: () => void;
  externalRadarNav?: ExplorerRadarNavTarget | null;
  onConsumeExternalRadarNav?: () => void;
  defaultTransport?: string;
  onSetDefaultTransport?: (tr: string) => void;
  onCopyPrompt?: (text: string, label: string) => void;
  onOpenFlowCanvas?: (payload: {
    serverName: string;
    objectType: string;
    objectName: string;
    sourceText: string;
  }) => void;
}

const RECENT_STORAGE_KEY = 'abap-diff:explorer-recent';
const MAX_RECENT_ITEMS = 20;
const MAX_OPEN_TABS = 12;
const INITIAL_SOURCE_LIMIT = 400;
const SOURCE_CHUNK_STEP = 400;
const CLAS_INCLUDES = [
  { id: 'main', label: 'main', title: '主实现' },
  { id: 'definitions', label: 'definitions', title: '本地定义' },
  { id: 'implementations', label: 'implementations', title: '本地实现' },
  { id: 'testclasses', label: 'testclasses', title: '单元测试' },
  { id: 'macros', label: 'macros', title: '宏定义' },
];

const SE80_TYPE_OPTIONS: CustomSelectOption[] = [
  { value: 'ALL', label: '全部对象' },
  { value: 'DEVC', label: '开发包 (DEVC)' },
  { value: 'PROG', label: '程序 (PROG)' },
  { value: 'INCL', label: '包含程序 (INCL)' },
  { value: 'CLAS', label: '类 (CLAS)' },
  { value: 'INTF', label: '接口 (INTF)' },
  { value: 'FUGR', label: '函数组 (FUGR)' },
  { value: 'FUNC', label: '函数模块 (FUNC)' },
  { value: 'TABL', label: '透明表 (TABL)' },
  { value: 'STRU', label: '结构 (STRU)' },
  { value: 'DDLS', label: 'CDS 视图 (DDLS)' },
  { value: 'TRAN', label: '事务码 (TRAN)' },
];

function makeTargetKey(item: Pick<RecentExplorerItem, 'serverName' | 'objectType' | 'objectName' | 'includeType' | 'parent'>): string {
  return `${item.serverName}:${item.objectType}:${item.objectName}:${item.includeType ?? ''}:${item.parent ?? ''}`;
}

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
  externalRadarNav,
  onConsumeExternalRadarNav,
  defaultTransport = '',
  onSetDefaultTransport,
  onCopyPrompt,
  onOpenFlowCanvas,
}: SapExplorerPanelProps) {
  const [subView, setSubView] = useState<ExplorerSubView>('objects');
  const [selectedServer, setSelectedServer] = useState<string>(servers[0] ?? 'abap-adt');
  const [radarTrkorr, setRadarTrkorr] = useState<string | undefined>(undefined);
  const [radarTargetSrv, setRadarTargetSrv] = useState<string | undefined>(undefined);
  const [radarDemoId, setRadarDemoId] = useState<string | undefined>(undefined);

  // SE80 Navigator Search & Tree state
  const [searchType, setSearchType] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchHits, setSearchHits] = useState<SapSearchHit[]>([]);
  const [recentItems, setRecentItems] = useState<RecentExplorerItem[]>(() => readRecentItems());

  // Expandable SE80 tree caches
  const [expandedNodes, setExpandedNodes] = useState<Record<string, boolean>>({});
  const [expandedPkgGroups, setExpandedPkgGroups] = useState<Record<string, boolean>>({});
  const [progIncludesCache, setProgIncludesCache] = useState<Record<string, Se80ProgCache>>({});
  const [pkgCache, setPkgCache] = useState<Record<string, Se80PkgCache>>({});
  const [fugrCache, setFugrCache] = useState<Record<string, Se80FugrCache>>({});
  const [activePackageName, setActivePackageName] = useState<string | null>(null);

  // Source viewer, tabs & forward/back navigation state
  const [activeTarget, setActiveTarget] = useState<RecentExplorerItem | null>(null);
  const [openTabs, setOpenTabs] = useState<RecentExplorerItem[]>([]);
  const [navHistory, setNavHistory] = useState<RecentExplorerItem[]>([]);
  const [navIndex, setNavIndex] = useState<number>(-1);
  const sourceCacheRef = useRef<Map<string, SapSourceResponse>>(new Map());
  const [sourceResp, setSourceResp] = useState<SapSourceResponse | null>(null);
  const [sourceLoading, setSourceLoading] = useState(false);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [tablePreviewOn, setTablePreviewOn] = useState(false);
  const [se11Mode, setSe11Mode] = useState<'fields' | 'source'>('fields');
  const [wrapLines, setWrapLines] = useState(true);
  const [renderLimit, setRenderLimit] = useState(INITIAL_SOURCE_LIMIT);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [findMatchIdx, setFindMatchIdx] = useState(0);
  const [highlightedLineNo, setHighlightedLineNo] = useState<number | null>(null);

  // Where-Used drawer state
  const [impactOpen, setImpactOpen] = useState(false);
  const [impactLoading, setImpactLoading] = useState(false);
  const [impactError, setImpactError] = useState<string | null>(null);
  const [impactRefs, setImpactRefs] = useState<SapObjectRef[]>([]);
  const [impactToolUsed, setImpactToolUsed] = useState<string>('');

  // Multi-tab context menu state
  const [tabContextMenu, setTabContextMenu] = useState<{
    x: number;
    y: number;
    tabKey: string;
  } | null>(null);

  // Transports state
  const [trUserFilter, setTrUserFilter] = useState('');
  const [trServer, setTrServer] = useState<string | null>(null);
  const [transports, setTransports] = useState<SapTransportItem[]>([]);
  const [trLoading, setTrLoading] = useState(false);
  const [trError, setTrError] = useState<string | null>(null);
  const [expandedTrs, setExpandedTrs] = useState<Record<string, boolean>>({});
  const [trDetailCache, setTrDetailCache] = useState<Record<string, Se80TrDetailCache>>({});

  // Dumps state
  const [dumpUserFilter, setDumpUserFilter] = useState('');
  const [dumpProgramFilter, setDumpProgramFilter] = useState('');
  const [dumpsServer, setDumpsServer] = useState<string | null>(null);
  const [dumps, setDumps] = useState<SapDumpSummary[]>([]);
  const [dumpsLoading, setDumpsLoading] = useState(false);
  const [dumpsError, setDumpsError] = useState<string | null>(null);
  const [selectedDumpId, setSelectedDumpId] = useState<string | null>(null);
  const [dumpDetail, setDumpDetail] = useState<SapDumpDetail | null>(null);
  const [dumpDetailLoading, setDumpDetailLoading] = useState(false);
  const [dumpDetailError, setDumpDetailError] = useState<string | null>(null);

  // Inactive objects state
  const [inactiveServer, setInactiveServer] = useState<string | null>(null);
  const [inactiveItems, setInactiveItems] = useState<SapInactiveItem[]>([]);
  const [inactiveLoading, setInactiveLoading] = useState(false);
  const [inactiveError, setInactiveError] = useState<string | null>(null);

  const sourceScrollRef = useRef<HTMLDivElement>(null);
  const findInputRef = useRef<HTMLInputElement>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingScrollLineRef = useRef<number | null>(null);
  const searchReqSeqRef = useRef(0);
  const trReqSeqRef = useRef(0);
  const dumpsReqSeqRef = useRef(0);
  const inactiveReqSeqRef = useRef(0);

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
        packageName: r.packageName,
      });
    }
    return out;
  }, [touchedObjects]);

  const recordRecent = useCallback((item: RecentExplorerItem) => {
    setRecentItems((prev) => {
      const key = makeTargetKey(item);
      const next = [
        item,
        ...prev.filter((x) => makeTargetKey(x) !== key),
      ].slice(0, MAX_RECENT_ITEMS);
      writeRecentItems(next);
      return next;
    });
  }, []);

  const ensurePackageLoaded = useCallback(
    async (serverName: string, rawPkg: string) => {
      const pkg = rawPkg.trim().toUpperCase();
      if (!pkg) return;
      const cacheKey = `${serverName}:DEVC:${pkg}`;
      setActivePackageName(pkg);
      setExpandedNodes((prev) => ({ ...prev, [cacheKey]: true }));
      setPkgCache((prev) => {
        if (prev[cacheKey]?.data || prev[cacheKey]?.loading) return prev;
        return { ...prev, [cacheKey]: { loading: true } };
      });
      try {
        const data = await abapDiffApi.getSapPackageInventory(serverName, pkg);
        setPkgCache((prev) => ({ ...prev, [cacheKey]: { data, loading: false } }));
        // Auto-expand non-empty buckets on first load for immediate SE80 feel
        setExpandedPkgGroups((prev) => {
          const next = { ...prev };
          for (const grp of groupObjectsBySe80Category(data.objects)) {
            const gk = `${cacheKey}:${grp.id}`;
            if (next[gk] === undefined) next[gk] = grp.items.length <= 20;
          }
          return next;
        });
      } catch (err) {
        setPkgCache((prev) => ({
          ...prev,
          [cacheKey]: {
            loading: false,
            error: err instanceof Error ? err.message : String(err),
          },
        }));
      }
    },
    [],
  );

  const ensureProgExpanded = useCallback(
    async (serverName: string, progName: string, cachedText?: string) => {
      const upper = progName.trim().toUpperCase();
      const key = `${serverName}:PROG:${upper}`;
      if (cachedText) {
        const incs = extractIncludesFromSource(cachedText);
        setProgIncludesCache((prev) => ({ ...prev, [key]: { includes: incs, loading: false } }));
        return;
      }
      setProgIncludesCache((prev) => {
        if (prev[key]?.loading || prev[key]?.includes) return prev;
        return { ...prev, [key]: { includes: [], loading: true } };
      });
      try {
        const resp = await abapDiffApi.readSapObjectSource({
          serverName,
          objectType: 'PROG',
          objectName: upper,
        });
        sourceCacheRef.current.set(
          makeTargetKey({ serverName, objectType: 'PROG', objectName: upper }),
          resp,
        );
        const incs = extractIncludesFromSource(resp.sourceText);
        setProgIncludesCache((prev) => ({ ...prev, [key]: { includes: incs, loading: false } }));
      } catch (err) {
        setProgIncludesCache((prev) => ({
          ...prev,
          [key]: {
            includes: [],
            loading: false,
            error: err instanceof Error ? err.message : String(err),
          },
        }));
      }
    },
    [],
  );

  const ensureFugrExpanded = useCallback(async (serverName: string, fugrName: string) => {
    const upper = fugrName.trim().toUpperCase();
    const key = `${serverName}:FUGR:${upper}`;
    setFugrCache((prev) => {
      if (prev[key]?.loading || prev[key]?.data) return prev;
      return { ...prev, [key]: { loading: true } };
    });
    try {
      const data = await abapDiffApi.getSapFunctionGroupMembers(serverName, upper);
      setFugrCache((prev) => ({ ...prev, [key]: { data, loading: false } }));
    } catch (err) {
      setFugrCache((prev) => ({
        ...prev,
        [key]: { loading: false, error: err instanceof Error ? err.message : String(err) },
      }));
    }
  }, []);

  const loadObjectSource = useCallback(
    async (
      target: RecentExplorerItem,
      opts: {
        includeType?: string;
        previewRows?: number;
        skipHistory?: boolean;
        forceRefresh?: boolean;
        jumpLine?: number;
      } = {},
    ) => {
      const nextInclude = opts.includeType ?? target.includeType;
      const normalizedTarget: RecentExplorerItem = {
        ...target,
        objectType: String(target.objectType || 'OBJ').toUpperCase(),
        objectName: String(target.objectName || '').toUpperCase(),
        includeType: nextInclude && nextInclude !== 'main' ? nextInclude : undefined,
      };
      const tKey = makeTargetKey(normalizedTarget);

      setSubView('objects');
      setSelectedServer(normalizedTarget.serverName);
      setActiveTarget(normalizedTarget);
      setRenderLimit(INITIAL_SOURCE_LIMIT);
      setHighlightedLineNo(opts.jumpLine ?? null);
      pendingScrollLineRef.current = opts.jumpLine ?? null;
      setImpactOpen(false);
      setImpactRefs([]);
      setImpactError(null);

      // Update open tabs
      setOpenTabs((prev) => {
        if (prev.some((t) => makeTargetKey(t) === tKey)) {
          return prev.map((t) => (makeTargetKey(t) === tKey ? { ...t, ...normalizedTarget } : t));
        }
        return [normalizedTarget, ...prev].slice(0, MAX_OPEN_TABS);
      });

      // Push onto F3 back/forward navigation stack unless stepping through history
      if (!opts.skipHistory) {
        setNavHistory((prev) => {
          const cur = navIndex >= 0 && navIndex < prev.length ? prev[navIndex] : null;
          if (cur && makeTargetKey(cur) === tKey) return prev;
          const next = [...prev.slice(0, navIndex + 1), normalizedTarget].slice(-40);
          setNavIndex(next.length - 1);
          return next;
        });
      }

      const cached = !opts.forceRefresh && !(opts.previewRows && opts.previewRows > 0)
        ? sourceCacheRef.current.get(tKey)
        : undefined;
      if (cached) {
        setSourceResp(cached);
        setSourceError(null);
        setSourceLoading(false);
        recordRecent(normalizedTarget);
        return;
      }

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
        sourceCacheRef.current.set(tKey, resp);
        setSourceResp(resp);
        recordRecent(normalizedTarget);
        if (normalizedTarget.objectType === 'PROG' && !normalizedTarget.includeType) {
          void ensureProgExpanded(normalizedTarget.serverName, normalizedTarget.objectName, resp.sourceText);
        }
      } catch (err) {
        setSourceResp(null);
        setSourceError(err instanceof Error ? err.message : String(err));
      } finally {
        setSourceLoading(false);
      }
    },
    [ensureProgExpanded, navIndex, recordRecent],
  );

  useEffect(() => {
    if (!initialTarget) return;
    const srv = initialTarget.serverName || selectedServer || servers[0] || 'abap-adt';
    setTablePreviewOn(false);
    void loadObjectSource(
      {
        serverName: srv,
        objectType: initialTarget.objectType,
        objectName: initialTarget.objectName,
        parent: initialTarget.parent,
        objectUrl: initialTarget.objectUrl,
        packageName: initialTarget.packageName,
      },
      { jumpLine: initialTarget.jumpLine },
    );
    onConsumeInitialTarget?.();
  }, [initialTarget, loadObjectSource, onConsumeInitialTarget, selectedServer, servers]);

  useEffect(() => {
    if (!externalRadarNav) return;
    if (externalRadarNav.serverName) setSelectedServer(externalRadarNav.serverName);
    if (externalRadarNav.targetServerName) setRadarTargetSrv(externalRadarNav.targetServerName);
    if (externalRadarNav.trkorr) setRadarTrkorr(externalRadarNav.trkorr);
    if (externalRadarNav.demoId) setRadarDemoId(externalRadarNav.demoId);
    if (externalRadarNav.subView) {
      setSubView(externalRadarNav.subView);
    } else if (externalRadarNav.trkorr || externalRadarNav.demoId) {
      setSubView('tr_radar');
    }
    onConsumeExternalRadarNav?.();
  }, [externalRadarNav, onConsumeExternalRadarNav]);

  useEffect(() => {
    if (subView === 'objects' && activeTarget) {
      syncCopilotModelContext({
        view: 'explorer/object',
        serverName: activeTarget.serverName,
        objectType: activeTarget.objectType,
        objectName: activeTarget.objectName,
        ...(highlightedLineNo ? { line: highlightedLineNo } : {}),
      });
    }
  }, [activeTarget, highlightedLineNo, subView]);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    };
  }, []);

  const handleSearch = useCallback(async () => {
    const q = searchQuery.trim();
    const targetServer = selectedServer;
    if (!q || !targetServer) return;
    const reqSeq = ++searchReqSeqRef.current;
    setSearching(true);
    setSearchError(null);
    try {
      // If user explicitly picked DEVC and typed an exact package name (no wildcards), open its tree directly too
      if (searchType === 'DEVC' && !q.includes('*') && !q.includes('?')) {
        void ensurePackageLoaded(targetServer, q);
      }
      const res = await abapDiffApi.searchSapObjects(
        targetServer,
        q,
        40,
        searchType === 'ALL' ? undefined : searchType,
      );
      if (searchReqSeqRef.current !== reqSeq) return;
      setSearchHits(res.hits);
      // If DEVC search returns a single package hit, auto-open package browser for it
      if (searchType === 'DEVC' && res.hits.length === 1 && res.hits[0].objectType === 'DEVC') {
        void ensurePackageLoaded(targetServer, res.hits[0].objectName);
      }
    } catch (err) {
      if (searchReqSeqRef.current !== reqSeq) return;
      setSearchHits([]);
      setSearchError(err instanceof Error ? err.message : String(err));
    } finally {
      if (searchReqSeqRef.current === reqSeq) setSearching(false);
    }
  }, [ensurePackageLoaded, searchQuery, searchType, selectedServer]);

  const toggleTreeExpand = useCallback(
    (item: { serverName: string; objectType: string; objectName: string }) => {
      const nodeKey = `${item.serverName}:${item.objectType}:${item.objectName}`;
      const nextOpen = !expandedNodes[nodeKey];
      setExpandedNodes((prev) => ({ ...prev, [nodeKey]: nextOpen }));
      if (nextOpen) {
        if (item.objectType === 'DEVC') {
          void ensurePackageLoaded(item.serverName, item.objectName);
        } else if (item.objectType === 'PROG') {
          const cached = sourceCacheRef.current.get(
            makeTargetKey({ serverName: item.serverName, objectType: 'PROG', objectName: item.objectName }),
          );
          void ensureProgExpanded(item.serverName, item.objectName, cached?.sourceText);
        } else if (item.objectType === 'FUGR') {
          void ensureFugrExpanded(item.serverName, item.objectName);
        }
      }
    },
    [ensureFugrExpanded, ensurePackageLoaded, ensureProgExpanded, expandedNodes],
  );

  const loadWhereUsed = useCallback(async () => {
    if (!activeTarget) return;
    setImpactOpen(true);
    setImpactLoading(true);
    setImpactError(null);
    try {
      const res = await abapDiffApi.getObjectImpact({
        serverName: activeTarget.serverName,
        objectType: activeTarget.includeType ? 'INCL' : activeTarget.objectType,
        objectName: activeTarget.objectName,
        objectUrl: activeTarget.objectUrl,
        parent: activeTarget.parent,
      });
      setImpactRefs(res.references);
      setImpactToolUsed(res.toolUsed);
    } catch (err) {
      setImpactRefs([]);
      setImpactError(err instanceof Error ? err.message : String(err));
    } finally {
      setImpactLoading(false);
    }
  }, [activeTarget]);

  const loadTransports = useCallback(
    async (serverOverride?: string) => {
      const targetServer = serverOverride ?? selectedServer;
      if (!targetServer) return;
      const reqSeq = ++trReqSeqRef.current;
      if (trServer !== targetServer) {
        setTransports([]);
        setTrServer(null);
      }
      setTrLoading(true);
      setTrError(null);
      try {
        const res = await abapDiffApi.listSapTransports(targetServer, trUserFilter.trim() || undefined);
        if (trReqSeqRef.current !== reqSeq) return;
        setTransports(res.transports);
        setTrServer(targetServer);
      } catch (err) {
        if (trReqSeqRef.current !== reqSeq) return;
        setTransports([]);
        setTrServer(targetServer);
        setTrError(err instanceof Error ? err.message : String(err));
      } finally {
        if (trReqSeqRef.current === reqSeq) setTrLoading(false);
      }
    },
    [selectedServer, trServer, trUserFilter],
  );

  const toggleTransportDetail = useCallback(
    async (trkorr: string) => {
      const targetServer = trServer || selectedServer;
      if (!targetServer) return;
      const upper = trkorr.trim().toUpperCase();
      const cacheKey = `${targetServer}:${upper}`;
      const opening = !expandedTrs[cacheKey];
      setExpandedTrs((prev) => ({ ...prev, [cacheKey]: opening }));
      if (!opening) return;
      if (trDetailCache[cacheKey]?.data || trDetailCache[cacheKey]?.loading) return;
      setTrDetailCache((prev) => ({ ...prev, [cacheKey]: { loading: true } }));
      try {
        const data = await abapDiffApi.getSapTransportDetail(targetServer, upper);
        setTrDetailCache((prev) => ({ ...prev, [cacheKey]: { data, loading: false } }));
      } catch (err) {
        setTrDetailCache((prev) => ({
          ...prev,
          [cacheKey]: {
            loading: false,
            error: err instanceof Error ? err.message : String(err),
          },
        }));
      }
    },
    [expandedTrs, selectedServer, trDetailCache, trServer],
  );

  const loadDumps = useCallback(
    async (serverOverride?: string) => {
      const targetServer = serverOverride ?? selectedServer;
      if (!targetServer) return;
      const reqSeq = ++dumpsReqSeqRef.current;
      if (dumpsServer !== targetServer) {
        setDumps([]);
        setSelectedDumpId(null);
        setDumpDetail(null);
        setDumpsServer(null);
      }
      setDumpsLoading(true);
      setDumpsError(null);
      try {
        const res = await abapDiffApi.listSapDumps(targetServer, {
          user: dumpUserFilter.trim() || undefined,
          program: dumpProgramFilter.trim() || undefined,
          limit: 15,
        });
        if (dumpsReqSeqRef.current !== reqSeq) return;
        setDumps(res.dumps);
        setDumpsServer(targetServer);
        if (res.dumps.length > 0 && !res.dumps.some((d) => d.dumpId === selectedDumpId)) {
          setSelectedDumpId(res.dumps[0].dumpId);
        }
      } catch (err) {
        if (dumpsReqSeqRef.current !== reqSeq) return;
        setDumps([]);
        setDumpsServer(targetServer);
        setDumpsError(err instanceof Error ? err.message : String(err));
      } finally {
        if (dumpsReqSeqRef.current === reqSeq) setDumpsLoading(false);
      }
    },
    [dumpProgramFilter, dumpUserFilter, dumpsServer, selectedDumpId, selectedServer],
  );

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

  const loadInactive = useCallback(
    async (serverOverride?: string) => {
      const targetServer = serverOverride ?? selectedServer;
      if (!targetServer) return;
      const reqSeq = ++inactiveReqSeqRef.current;
      if (inactiveServer !== targetServer) {
        setInactiveItems([]);
        setInactiveServer(null);
      }
      setInactiveLoading(true);
      setInactiveError(null);
      try {
        const res = await abapDiffApi.listSapInactiveObjects(targetServer);
        if (inactiveReqSeqRef.current !== reqSeq) return;
        setInactiveItems(res.items);
        setInactiveServer(targetServer);
      } catch (err) {
        if (inactiveReqSeqRef.current !== reqSeq) return;
        setInactiveItems([]);
        setInactiveServer(targetServer);
        setInactiveError(err instanceof Error ? err.message : String(err));
      } finally {
        if (inactiveReqSeqRef.current === reqSeq) setInactiveLoading(false);
      }
    },
    [inactiveServer, selectedServer],
  );

  const handleSubViewChange = (next: ExplorerSubView) => {
    setSubView(next);
    if ((next === 'transports' || next === 'tr_radar') && trServer !== selectedServer) void loadTransports(selectedServer);
    if (next === 'dumps' && dumpsServer !== selectedServer) void loadDumps(selectedServer);
    if (next === 'inactive' && inactiveServer !== selectedServer) void loadInactive(selectedServer);
  };

  const sourceLines = useMemo(() => splitLinesSafe(sourceResp?.sourceText ?? ''), [sourceResp?.sourceText]);
  const outlineItems = useMemo(
    () => (sourceResp?.sourceText ? extractCodeOutline(sourceResp.sourceText) : []),
    [sourceResp?.sourceText],
  );
  const se11Rows = useMemo(
    () =>
      activeTarget && (activeTarget.objectType === 'TABL' || activeTarget.objectType === 'STRU') && sourceResp?.sourceText
        ? parseSe11Fields(sourceResp.sourceText)
        : [],
    [activeTarget, sourceResp?.sourceText],
  );
  const searchQueryLower = findOpen ? findQuery.trim().toLowerCase() : '';
  const findMatchingLines = useMemo(() => {
    if (!searchQueryLower) return [];
    const lines: number[] = [];
    for (let i = 0; i < sourceLines.length; i++) {
      if (sourceLines[i].toLowerCase().includes(searchQueryLower)) {
        lines.push(i + 1);
      }
    }
    return lines;
  }, [searchQueryLower, sourceLines]);

  useEffect(() => {
    setFindMatchIdx(0);
  }, [searchQueryLower, sourceResp?.objectName, sourceResp?.includeType]);

  const effectiveLimit = searchQueryLower
    ? sourceLines.length
    : Math.min(renderLimit, sourceLines.length);
  const visibleSourceLines = sourceLines.slice(0, effectiveLimit);
  const hiddenLineCount = Math.max(0, sourceLines.length - effectiveLimit);

  useEffect(() => {
    searchReqSeqRef.current += 1;
    trReqSeqRef.current += 1;
    dumpsReqSeqRef.current += 1;
    inactiveReqSeqRef.current += 1;

    setTransports([]);
    setTrError(null);
    setTrLoading(false);
    setTrServer(null);

    setDumps([]);
    setDumpsError(null);
    setDumpsLoading(false);
    setDumpsServer(null);
    setSelectedDumpId(null);
    setDumpDetail(null);
    setDumpDetailError(null);

    setInactiveItems([]);
    setInactiveError(null);
    setInactiveLoading(false);
    setInactiveServer(null);

    if (subView === 'transports') void loadTransports(selectedServer);
    else if (subView === 'dumps') void loadDumps(selectedServer);
    else if (subView === 'inactive') void loadInactive(selectedServer);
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

  useEffect(() => {
    if (!tabContextMenu) return;
    const close = () => setTabContextMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTabContextMenu(null);
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [tabContextMenu]);

  const closeTabByKey = useCallback(
    (tabKey: string) => {
      const remaining = openTabs.filter((x) => makeTargetKey(x) !== tabKey);
      setOpenTabs(remaining);
      if (activeTarget && makeTargetKey(activeTarget) === tabKey) {
        if (remaining.length > 0) {
          setTablePreviewOn(false);
          void loadObjectSource(remaining[0], { skipHistory: true });
        } else {
          setActiveTarget(null);
          setSourceResp(null);
          setSourceError(null);
        }
      }
    },
    [activeTarget, loadObjectSource, openTabs],
  );

  const closeOtherTabs = useCallback(
    (keepKey: string) => {
      const kept = openTabs.find((x) => makeTargetKey(x) === keepKey);
      if (!kept) return;
      setOpenTabs([kept]);
      if (!activeTarget || makeTargetKey(activeTarget) !== keepKey) {
        setTablePreviewOn(false);
        void loadObjectSource(kept, { skipHistory: true });
      }
    },
    [activeTarget, loadObjectSource, openTabs],
  );

  const closeAllTabs = useCallback(() => {
    setOpenTabs([]);
    setActiveTarget(null);
    setSourceResp(null);
    setSourceError(null);
    setImpactOpen(false);
  }, []);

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

  const stepFindMatch = useCallback(
    (delta: number) => {
      if (findMatchingLines.length === 0) return;
      const nextIdx = (findMatchIdx + delta + findMatchingLines.length) % findMatchingLines.length;
      setFindMatchIdx(nextIdx);
      jumpToLine(findMatchingLines[nextIdx]);
    },
    [findMatchIdx, findMatchingLines, jumpToLine],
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
  const groupedSearchHits = useMemo(() => groupObjectsBySe80Category(searchHits), [searchHits]);

  const activePkgKey = activePackageName ? `${selectedServer}:DEVC:${activePackageName}` : null;
  const activePkgEntry = activePkgKey ? pkgCache[activePkgKey] : undefined;
  const activePkgGroups = useMemo(
    () => (activePkgEntry?.data ? groupObjectsBySe80Category(activePkgEntry.data.objects) : []),
    [activePkgEntry?.data],
  );

  const canBack = navIndex > 0;
  const canForward = navIndex >= 0 && navIndex < navHistory.length - 1;

  const renderTreeNode = (hit: RecentExplorerItem, keyPrefix: string, desc?: string, depth = 0): React.ReactNode => {
    const objType = String(hit.objectType || 'OBJ').toUpperCase();
    const isExpandable =
      depth < 4 && (objType === 'DEVC' || objType === 'PROG' || objType === 'CLAS' || objType === 'FUGR');
    const expandKey = `${hit.serverName}:${objType}:${hit.objectName}`;
    const isExpanded = Boolean(expandedNodes[expandKey]);
    const isSelected =
      activeTarget?.serverName === hit.serverName &&
      activeTarget?.objectType === objType &&
      activeTarget?.objectName === hit.objectName &&
      activeTarget?.includeType === hit.includeType;

    const devcEntry = objType === 'DEVC' ? pkgCache[expandKey] : undefined;
    const devcGroups = devcEntry?.data ? groupObjectsBySe80Category(devcEntry.data.objects) : [];
    const progEntry = objType === 'PROG' ? progIncludesCache[expandKey] : undefined;
    const fugrEntry = objType === 'FUGR' ? fugrCache[expandKey] : undefined;
    const clasLoadedMethods =
      objType === 'CLAS' && isSelected && !activeTarget?.includeType
        ? outlineItems.filter((o) => o.kind === 'method' || o.kind === 'section').slice(0, 40)
        : [];

    return (
      <div key={`${keyPrefix}:${makeTargetKey(hit)}`}>
        <div className="abap-se80-row">
          {isExpandable ? (
            <button
              type="button"
              className="abap-se80-expand"
              onClick={() => toggleTreeExpand({ serverName: hit.serverName, objectType: objType, objectName: hit.objectName })}
              title={isExpanded ? '折叠结构' : '展开子节点 (SE80)'}
            >
              {isExpanded ? '▾' : '▸'}
            </button>
          ) : (
            <span style={{ width: 18, flexShrink: 0 }} />
          )}
          <button
            type="button"
            className={`abap-diff-file-row explorer-item ${isSelected ? 'selected' : ''}`}
            style={{ flex: 1, minWidth: 0 }}
            onClick={() => {
              setTablePreviewOn(false);
              if (objType === 'DEVC') {
                void ensurePackageLoaded(hit.serverName, hit.objectName);
              } else {
                void loadObjectSource(hit);
              }
            }}
            title={desc || `${objType} ${hit.objectName}`}
          >
            <div className="abap-diff-file-main">
              <span className="abap-diff-type-chip">{objType}</span>
              <span className="abap-diff-file-name">
                {hit.objectName}
                {hit.includeType ? `.${hit.includeType}` : ''}
              </span>
            </div>
            {desc && (
              <div style={{ fontSize: 10.5, opacity: 0.68, paddingLeft: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {desc}
              </div>
            )}
          </button>
        </div>

        {isExpanded && objType === 'DEVC' && (
          <div className="abap-se80-children">
            {devcEntry?.loading && (
              <div style={{ fontSize: 11, color: 'var(--abap-text-3)', padding: '2px 6px' }}>正在加载包对象树…</div>
            )}
            {devcEntry?.error && (
              <div style={{ fontSize: 11, color: 'var(--abap-err)', padding: '2px 6px' }}>{devcEntry.error}</div>
            )}
            {devcEntry?.data?.subpackages.map((sub) =>
              renderTreeNode(
                { serverName: hit.serverName, objectType: 'DEVC', objectName: sub.name },
                `${keyPrefix}:sub:${hit.objectName}`,
                sub.description,
                depth + 1,
              ),
            )}
            {devcGroups.map((grp) => {
              const gk = `inline:${expandKey}:${grp.id}`;
              const open = expandedPkgGroups[gk] ?? grp.items.length <= 15;
              return (
                <div key={grp.id}>
                  <button
                    type="button"
                    className="abap-se80-child-btn"
                    style={{ fontWeight: 600 }}
                    onClick={() => setExpandedPkgGroups((prev) => ({ ...prev, [gk]: !open }))}
                  >
                    <span style={{ width: 12 }}>{open ? '▾' : '▸'}</span>
                    <span>{grp.label}</span>
                    <span style={{ marginLeft: 'auto', fontSize: 10.5, color: 'var(--abap-text-3)' }}>
                      {grp.items.length}
                    </span>
                  </button>
                  {open && (
                    <div className="abap-se80-children">
                      {grp.items.map((it) =>
                        renderTreeNode(it, `${keyPrefix}:${hit.objectName}`, it.description, depth + 1),
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            {!devcEntry?.loading &&
              devcEntry?.data &&
              devcEntry.data.objects.length === 0 &&
              devcEntry.data.subpackages.length === 0 &&
              !devcEntry.error && (
                <div style={{ fontSize: 11, color: 'var(--abap-text-3)', padding: '2px 6px' }}>该开发包暂无对象</div>
              )}
          </div>
        )}

        {isExpanded && objType === 'PROG' && (
          <div className="abap-se80-children">
            {progEntry?.loading && <div style={{ fontSize: 11, color: 'var(--abap-text-3)', padding: '2px 6px' }}>解析 Include…</div>}
            {progEntry?.error && <div style={{ fontSize: 11, color: 'var(--abap-err)', padding: '2px 6px' }}>{progEntry.error}</div>}
            {!progEntry?.loading && progEntry && progEntry.includes.length === 0 && !progEntry.error && (
              <div style={{ fontSize: 11, color: 'var(--abap-text-3)', padding: '2px 6px' }}>无 INCLUDE 子程序</div>
            )}
            {progEntry?.includes.map((incName) => {
              const incSel =
                activeTarget?.objectName === incName &&
                (activeTarget.objectType === 'INCL' || activeTarget.objectType === 'PROG');
              return (
                <button
                  key={incName}
                  type="button"
                  className={`abap-se80-child-btn ${incSel ? 'selected' : ''}`}
                  onClick={() => {
                    setTablePreviewOn(false);
                    void loadObjectSource({
                      serverName: hit.serverName,
                      objectType: 'INCL',
                      objectName: incName,
                    });
                  }}
                >
                  <span className="abap-diff-type-chip">INCL</span>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{incName}</span>
                </button>
              );
            })}
          </div>
        )}

        {isExpanded && objType === 'CLAS' && (
          <div className="abap-se80-children">
            {CLAS_INCLUDES.map((inc) => {
              const incSel =
                isSelected && (activeTarget?.includeType || 'main') === inc.id;
              return (
                <button
                  key={inc.id}
                  type="button"
                  className={`abap-se80-child-btn ${incSel ? 'selected' : ''}`}
                  onClick={() => {
                    setTablePreviewOn(false);
                    void loadObjectSource(
                      { ...hit, objectType: 'CLAS' },
                      { includeType: inc.id },
                    );
                  }}
                  title={inc.title}
                >
                  <span className="abap-diff-type-chip">INC</span>
                  <span>{inc.label}</span>
                  <span style={{ fontSize: 10.5, color: 'var(--abap-text-3)' }}>· {inc.title}</span>
                </button>
              );
            })}
            {clasLoadedMethods.map((m) => (
              <button
                key={`${m.kind}:${m.lineNo}:${m.label}`}
                type="button"
                className="abap-se80-child-btn"
                onClick={() => jumpToLine(m.lineNo)}
                title={`跳转至第 ${m.lineNo} 行`}
              >
                <span className="abap-diff-type-chip">{m.kind === 'method' ? 'METH' : 'SEC'}</span>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.label}</span>
                <span style={{ marginLeft: 'auto', fontSize: 10, color: 'var(--abap-text-3)' }}>L{m.lineNo}</span>
              </button>
            ))}
          </div>
        )}

        {isExpanded && objType === 'FUGR' && (
          <div className="abap-se80-children">
            {fugrEntry?.loading && <div style={{ fontSize: 11, color: 'var(--abap-text-3)', padding: '2px 6px' }}>读取函数模块…</div>}
            {fugrEntry?.error && <div style={{ fontSize: 11, color: 'var(--abap-err)', padding: '2px 6px' }}>{fugrEntry.error}</div>}
            {fugrEntry?.data?.includes.map((incName) => {
              const incSel = activeTarget?.objectName === incName && activeTarget?.objectType === 'INCL';
              return (
                <button
                  key={`inc:${incName}`}
                  type="button"
                  className={`abap-se80-child-btn ${incSel ? 'selected' : ''}`}
                  onClick={() => {
                    setTablePreviewOn(false);
                    void loadObjectSource({
                      serverName: hit.serverName,
                      objectType: 'INCL',
                      objectName: incName,
                    });
                  }}
                >
                  <span className="abap-diff-type-chip">INCL</span>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{incName}</span>
                </button>
              );
            })}
            {fugrEntry?.data?.functions.map((fm) => {
              const fmSel =
                activeTarget?.objectType === 'FUNC' && activeTarget?.objectName === fm.name;
              return (
                <button
                  key={`fm:${fm.name}`}
                  type="button"
                  className={`abap-se80-child-btn ${fmSel ? 'selected' : ''}`}
                  onClick={() => {
                    setTablePreviewOn(false);
                    void loadObjectSource({
                      serverName: hit.serverName,
                      objectType: 'FUNC',
                      objectName: fm.name,
                      parent: hit.objectName,
                    });
                  }}
                  title={fm.description || fm.name}
                >
                  <span className="abap-diff-type-chip">FUNC</span>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{fm.name}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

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
              setSearchHits([]);
              setActivePackageName(null);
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
        {/* Left Navigation (SE80 Object Navigator + Subviews) */}
        <div className="abap-diff-sidebar" style={{ width: subView === 'objects' ? 320 : undefined }}>
          <div className="abap-explorer-subnav">
            <button
              type="button"
              className={`abap-explorer-tab ${subView === 'objects' ? 'active' : ''}`}
              onClick={() => handleSubViewChange('objects')}
            >
              <span>对象浏览</span>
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
              className={`abap-explorer-tab ${subView === 'tr_radar' ? 'active' : ''}`}
              onClick={() => handleSubViewChange('tr_radar')}
            >
              <span>传输检查</span>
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
            <>
              {/* SE80 Object Type + Name Search Box */}
              <form
                className="abap-se80-search-box"
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSearch();
                }}
              >
                <CustomSelect
                  options={SE80_TYPE_OPTIONS}
                  value={searchType}
                  onChange={setSearchType}
                  menuMinWidth={190}
                  title="SE80 对象类别"
                />
                <div style={{ display: 'flex', gap: 5 }}>
                  <div className="abap-diff-search-wrap" style={{ flex: 1 }}>
                    <span className="abap-diff-search-icon">
                      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                        <circle cx="7" cy="7" r="4.5" />
                        <path d="M10.5 10.5L14 14" strokeLinecap="round" />
                      </svg>
                    </span>
                    <input
                      type="text"
                      className="abap-diff-search"
                      placeholder={searchType === 'DEVC' ? '包名，如 ZC3PC_FICO' : '对象名或通配符，如 ZFIC*'}
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                    />
                  </div>
                  <button type="submit" className="abap-diff-btn sm primary" disabled={searching || !searchQuery.trim()}>
                    {searching ? '…' : '查找'}
                  </button>
                </div>
              </form>

              <div className="abap-diff-tree">
                {/* Active Package Browser Tree (DEVC) */}
                {activePackageName && (
                  <div className="abap-diff-group-card">
                    <div className="abap-diff-group-header" style={{ justifyContent: 'space-between' }}>
                      <span>开发包 {activePackageName}</span>
                      <button
                        type="button"
                        className="abap-diff-btn sm"
                        onClick={() => setActivePackageName(null)}
                        title="收起当前包"
                      >
                        关闭
                      </button>
                    </div>
                    {activePkgEntry?.loading && (
                      <div style={{ fontSize: 11.5, color: 'var(--abap-text-3)', padding: '6px 8px' }}>
                        正在加载包对象树…
                      </div>
                    )}
                    {activePkgEntry?.error && (
                      <div style={{ fontSize: 11.5, color: 'var(--abap-err)', padding: '6px 8px' }}>
                        {activePkgEntry.error}
                      </div>
                    )}
                    {activePkgEntry?.data && (
                      <>
                        {activePkgEntry.data.subpackages.map((sub) => (
                          <button
                            key={`subpkg:${sub.name}`}
                            type="button"
                            className="abap-se80-child-btn"
                            onClick={() => void ensurePackageLoaded(selectedServer, sub.name)}
                          >
                            <span className="abap-diff-type-chip">DEVC</span>
                            <span>{sub.name}</span>
                          </button>
                        ))}
                        {activePkgGroups.map((grp) => {
                          const gk = `${activePkgKey}:${grp.id}`;
                          const open = Boolean(expandedPkgGroups[gk]);
                          return (
                            <div key={grp.id} style={{ marginTop: 2 }}>
                              <button
                                type="button"
                                className="abap-se80-child-btn"
                                style={{ fontWeight: 600 }}
                                onClick={() => setExpandedPkgGroups((prev) => ({ ...prev, [gk]: !prev[gk] }))}
                              >
                                <span style={{ width: 12 }}>{open ? '▾' : '▸'}</span>
                                <span>{grp.label}</span>
                                <span style={{ marginLeft: 'auto', fontSize: 10.5, color: 'var(--abap-text-3)' }}>
                                  {grp.items.length}
                                </span>
                              </button>
                              {open && (
                                <div className="abap-se80-children">
                                  {grp.items.map((it) => renderTreeNode(it, `pkg:${activePackageName}`, it.description))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                        {activePkgEntry.data.objects.length === 0 && activePkgEntry.data.subpackages.length === 0 && (
                          <div style={{ fontSize: 11.5, color: 'var(--abap-text-3)', padding: '6px 8px' }}>
                            该开发包暂无可展示对象
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {/* Grouped SE80 Search Results */}
                {groupedSearchHits.length > 0 && (
                  <div className="abap-diff-group-card">
                    <div className="abap-diff-group-header">
                      <span>搜索结果 ({searchHits.length})</span>
                    </div>
                    {groupedSearchHits.map((grp) => (
                      <div key={grp.id} style={{ marginBottom: 4 }}>
                        <div style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--abap-text-3)', padding: '4px 6px 2px' }}>
                          {grp.label} ({grp.items.length})
                        </div>
                        {grp.items.map((hit) => renderTreeNode(hit, 'search', hit.description || hit.packageName))}
                      </div>
                    ))}
                  </div>
                )}

                {touchedShortcuts.length > 0 && (
                  <div className="abap-diff-group-card">
                    <div className="abap-diff-group-header">
                      <span>AI 接触过 ({touchedShortcuts.length})</span>
                    </div>
                    {touchedShortcuts.map((item) => renderTreeNode(item, 'touched', item.packageName))}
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
                    recentItems.map((item) => renderTreeNode(item, 'recent', item.packageName))
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Right Detail Content */}
        <div className="abap-diff-viewer">
          {subView === 'objects' && (
            <>
              {/* SE80 Multi-Object Tabs */}
              {openTabs.length > 0 && (
                <div className="abap-se80-tabs">
                  {openTabs.map((tab) => {
                    const key = makeTargetKey(tab);
                    const isAct = activeTarget && makeTargetKey(activeTarget) === key;
                    return (
                      <div
                        key={key}
                        className={`abap-se80-tab ${isAct ? 'active' : ''}`}
                        onClick={() => {
                          setTablePreviewOn(false);
                          void loadObjectSource(tab);
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setTabContextMenu({ x: e.clientX, y: e.clientY, tabKey: key });
                        }}
                        title={`${tab.objectType} ${tab.objectName}${tab.includeType ? `.${tab.includeType}` : ''}（右键可关闭其他/全部）`}
                      >
                        <span className="abap-diff-type-chip" style={{ fontSize: 9.5, padding: '0 4px' }}>
                          {tab.objectType}
                        </span>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', fontFamily: 'var(--abap-mono)' }}>
                          {tab.objectName}
                          {tab.includeType ? `.${tab.includeType}` : ''}
                        </span>
                        <button
                          type="button"
                          className="abap-se80-tab-close"
                          onClick={(e) => {
                            e.stopPropagation();
                            closeTabByKey(key);
                          }}
                          title="关闭标签"
                        >
                          ×
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* SE80 Navigation & Action Header */}
              <div className="abap-diff-viewer-header" style={{ flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="abap-diff-btn sm"
                    disabled={!canBack}
                    onClick={() => {
                      if (!canBack) return;
                      const nextIdx = navIndex - 1;
                      setNavIndex(nextIdx);
                      setTablePreviewOn(false);
                      void loadObjectSource(navHistory[nextIdx], { skipHistory: true });
                    }}
                    title="后退 (F3)"
                  >
                    ←
                  </button>
                  <button
                    type="button"
                    className="abap-diff-btn sm"
                    disabled={!canForward}
                    onClick={() => {
                      if (!canForward) return;
                      const nextIdx = navIndex + 1;
                      setNavIndex(nextIdx);
                      setTablePreviewOn(false);
                      void loadObjectSource(navHistory[nextIdx], { skipHistory: true });
                    }}
                    title="前进"
                  >
                    →
                  </button>

                  {activeTarget ? (
                    <>
                      <span className="abap-diff-type-chip">{activeTarget.objectType}</span>
                      <strong style={{ fontSize: 12.5, fontFamily: 'var(--abap-mono)' }}>{activeTarget.objectName}</strong>
                      {activeTarget.includeType && (
                        <span style={{ fontSize: 11, color: 'var(--abap-text-3)' }}>.{activeTarget.includeType}</span>
                      )}
                      {activeTarget.parent && (
                        <span style={{ fontSize: 11, color: 'var(--abap-text-3)' }}>({activeTarget.parent})</span>
                      )}
                      {activeTarget.packageName && (
                        <button
                          type="button"
                          className="abap-diff-btn sm"
                          onClick={() => void ensurePackageLoaded(activeTarget.serverName, activeTarget.packageName!)}
                          title="在左侧打开所属开发包对象树"
                        >
                          {activeTarget.packageName}
                        </button>
                      )}
                    </>
                  ) : (
                    <span style={{ fontSize: 12, color: 'var(--abap-text-3)' }}>
                      在左侧搜索对象或包名即可展开 SE80 对象树并查看源码
                    </span>
                  )}
                </div>

                {activeTarget && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    {(activeTarget.objectType === 'TABL' || activeTarget.objectType === 'STRU') && se11Rows.length > 0 && (
                      <div className="abap-diff-segmented">
                        <button
                          type="button"
                          className={`abap-diff-seg-btn ${se11Mode === 'fields' ? 'active' : ''}`}
                          onClick={() => setSe11Mode('fields')}
                        >
                          SE11 字段 ({se11Rows.length})
                        </button>
                        <button
                          type="button"
                          className={`abap-diff-seg-btn ${se11Mode === 'source' ? 'active' : ''}`}
                          onClick={() => setSe11Mode('source')}
                        >
                          DDL/源码
                        </button>
                      </div>
                    )}
                    {activeTarget.objectType === 'TABL' && (
                      <button
                        type="button"
                        className={`abap-diff-btn sm ${tablePreviewOn ? 'active' : ''}`}
                        onClick={() => {
                          const next = !tablePreviewOn;
                          setTablePreviewOn(next);
                          void loadObjectSource(activeTarget, {
                            previewRows: next ? 20 : 0,
                            skipHistory: true,
                          });
                        }}
                      >
                        {tablePreviewOn ? '隐藏数据' : '数据预览'}
                      </button>
                    )}
                    {sourceResp?.sourceText && onOpenFlowCanvas && (
                      <button
                        type="button"
                        className="abap-diff-btn sm primary"
                        onClick={() =>
                          onOpenFlowCanvas({
                            serverName: activeTarget.serverName,
                            objectType: sourceResp.objectType || activeTarget.objectType,
                            objectName: sourceResp.objectName || activeTarget.objectName,
                            sourceText: sourceResp.sourceText,
                          })
                        }
                        title="在逻辑视图中查看该源码的数据流、分支与依赖"
                      >
                        逻辑
                      </button>
                    )}
                    <button
                      type="button"
                      className={`abap-diff-btn sm ${impactOpen ? 'active' : ''}`}
                      disabled={impactLoading}
                      onClick={() => {
                        if (impactOpen && !impactLoading) {
                          setImpactOpen(false);
                        } else {
                          void loadWhereUsed();
                        }
                      }}
                      title="查看被哪些程序 / 类 / CDS 引用 (Where-Used)"
                    >
                      {impactLoading ? '检索引用…' : 'Where-Used'}
                    </button>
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
                          forceRefresh: true,
                          skipHistory: true,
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
                <div className="abap-diff-subbar" style={{ gap: 6, padding: '6px 14px' }}>
                  <input
                    ref={findInputRef}
                    type="text"
                    className="abap-diff-search"
                    style={{ maxWidth: 260 }}
                    placeholder="在当前源码中查找关键字…"
                    value={findQuery}
                    onChange={(e) => setFindQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        stepFindMatch(e.shiftKey ? -1 : 1);
                      }
                    }}
                  />
                  {searchQueryLower && (
                    <>
                      <span style={{ fontSize: 11, color: 'var(--abap-text-3)', minWidth: 48 }}>
                        {findMatchingLines.length > 0
                          ? `${findMatchIdx + 1} / ${findMatchingLines.length}`
                          : '0 命中'}
                      </span>
                      <button
                        type="button"
                        className="abap-diff-btn sm"
                        disabled={findMatchingLines.length === 0}
                        onClick={() => stepFindMatch(-1)}
                      >
                        ↑ 上一处
                      </button>
                      <button
                        type="button"
                        className="abap-diff-btn sm"
                        disabled={findMatchingLines.length === 0}
                        onClick={() => stepFindMatch(1)}
                      >
                        ↓ 下一处
                      </button>
                      <button type="button" className="abap-diff-btn sm" onClick={() => setFindQuery('')}>
                        清除
                      </button>
                    </>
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

              {outlineItems.length > 0 && !(se11Rows.length > 0 && se11Mode === 'fields') && (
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
                (activeTarget?.objectType === 'TABL' || activeTarget?.objectType === 'STRU') &&
                se11Rows.length > 0 &&
                se11Mode === 'fields' ? (
                  <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '8px 14px' }}>
                    <table className="abap-se11-table">
                      <thead>
                        <tr>
                          <th style={{ width: 48 }}>#</th>
                          <th style={{ width: 48 }}>Key</th>
                          <th>字段名</th>
                          <th>类型 / 数据元素</th>
                          <th style={{ width: 70 }}>非空</th>
                          <th>说明</th>
                        </tr>
                      </thead>
                      <tbody>
                        {se11Rows.map((row, idx) => (
                          <tr key={`${idx}:${row.fieldName}`}>
                            <td style={{ color: 'var(--abap-text-3)' }}>{idx + 1}</td>
                            <td>{row.isKey ? <span className="abap-tr-pill ok">KEY</span> : ''}</td>
                            <td style={{ fontWeight: row.isKey ? 600 : 400 }}>{row.fieldName}</td>
                            <td>{row.dataType}</td>
                            <td>{row.notNull ? '✓' : ''}</td>
                            <td style={{ fontFamily: 'inherit', color: 'var(--abap-text-2)' }}>
                              {row.description ?? ''}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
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
                          const navTargets =
                            sourceResp.language === 'abap' ? extractLineNavTargets(line) : [];
                          return (
                            <tr
                              key={lineNo}
                              data-line-no={lineNo}
                              className={highlightedLineNo === lineNo ? 'abap-diff-line-flash' : undefined}
                            >
                              <td className="abap-diff-ln">{lineNo}</td>
                              <td className="abap-diff-code-cell">
                                {renderSearchHighlightedText(line, searchQueryLower, sourceResp.language)}
                                {navTargets.map((nt) => (
                                  <button
                                    key={`${nt.objectType}:${nt.objectName}`}
                                    type="button"
                                    className="abap-se80-nav-pill"
                                    onClick={() => {
                                      setTablePreviewOn(false);
                                      void loadObjectSource({
                                        serverName: sourceResp.serverName,
                                        objectType: nt.objectType,
                                        objectName: nt.objectName,
                                      });
                                    }}
                                    title={`SE80 前向导航：打开 ${nt.label}`}
                                  >
                                    ↗ {nt.label}
                                  </button>
                                ))}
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
                )
              ) : (
                !sourceLoading && (
                  <div className="abap-diff-empty">
                    <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--abap-text)' }}>
                      SE80 SAP 对象浏览器
                    </div>
                    <div style={{ maxWidth: 420, fontSize: 12, lineHeight: 1.6 }}>
                      在左侧按类别搜索（如选择「开发包」输入 <code>ZC3PC_FICO</code>，或输入 <code>ZFIC*</code> 搜程序/类），展开树节点即可浏览 Include、方法与函数模块；源码内支持点击 <code>↗</code> 前向跳转与前进/后退。
                    </div>
                  </div>
                )
              )}

              {/* SE80 Where-Used Drawer */}
              {impactOpen && activeTarget && (
                <div className="abap-se80-impact-drawer">
                  <div className="abap-diff-subbar" style={{ justifyContent: 'space-between', padding: '5px 12px' }}>
                    <span style={{ fontSize: 11.5, fontWeight: 600 }}>
                      Where-Used 引用清单 · {activeTarget.objectType} {activeTarget.objectName}
                      {impactToolUsed ? ` (${impactToolUsed})` : ''}
                    </span>
                    <button type="button" className="abap-diff-btn sm" onClick={() => setImpactOpen(false)}>
                      收起
                    </button>
                  </div>
                  <div style={{ flex: 1, overflow: 'auto', padding: '6px 12px' }}>
                    {impactLoading && <div style={{ fontSize: 12, color: 'var(--abap-text-3)' }}>查询引用关系中…</div>}
                    {impactError && <div className="abap-diff-error">{impactError}</div>}
                    {!impactLoading && !impactError && impactRefs.length === 0 && (
                      <div style={{ fontSize: 12, color: 'var(--abap-text-3)', padding: '6px 0' }}>
                        未找到引用该对象的程序或类。
                      </div>
                    )}
                    {impactRefs.map((ref) => (
                      <button
                        key={`${ref.objectType}:${ref.objectName}:${ref.parent ?? ''}`}
                        type="button"
                        className="abap-se80-child-btn"
                        onClick={() => {
                          setTablePreviewOn(false);
                          void loadObjectSource({
                            serverName: activeTarget.serverName,
                            objectType: ref.objectType,
                            objectName: ref.objectName,
                            parent: ref.parent,
                            objectUrl: ref.objectUrl,
                            packageName: ref.packageName,
                          });
                        }}
                      >
                        <span className="abap-diff-type-chip">{ref.objectType}</span>
                        <span style={{ fontFamily: 'var(--abap-mono)' }}>{ref.objectName}</span>
                        {ref.packageName && (
                          <span style={{ fontSize: 10.5, color: 'var(--abap-text-3)' }}>· {ref.packageName}</span>
                        )}
                        {ref.description && (
                          <span style={{ fontSize: 11, color: 'var(--abap-text-2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {ref.description}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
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
                <span style={{ fontSize: 11, color: 'var(--abap-text-3)', fontFamily: 'var(--abap-mono)' }}>
                  当前系统: {selectedServer}
                </span>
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

              {trLoading && transports.length === 0 ? (
                <div className="abap-diff-empty">正在从 {selectedServer} 拉取传输请求…</div>
              ) : transports.length === 0 ? (
                <div className="abap-diff-empty">暂无传输请求，点击「刷新」拉取。</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {transports.map((tr) => {
                    const isDefault = defaultTransport === tr.trkorr;
                    const badge = getTrReleaseBadge(tr.status, tr.statusText, tr.bucket);
                    const trKey = `${selectedServer}:${tr.trkorr.trim().toUpperCase()}`;
                    const isExpanded = Boolean(expandedTrs[trKey]);
                    const trDetail = trDetailCache[trKey];
                    const allObjects = trDetail?.data
                      ? [
                          ...trDetail.data.objects.map((o) => ({ ...o, taskNo: '' })),
                          ...trDetail.data.tasks.flatMap((t) =>
                            t.objects.map((o) => ({ ...o, taskNo: t.trkorr })),
                          ),
                        ]
                      : [];
                    return (
                      <div
                        key={tr.trkorr}
                        className={`abap-explorer-card ${isDefault ? 'active' : ''}`}
                      >
                        <div
                          style={{ display: 'flex', flexDirection: 'column', gap: 3, flex: 1, minWidth: 220, cursor: 'pointer' }}
                          onClick={() => void toggleTransportDetail(tr.trkorr)}
                          title="点击展开查看此 TR 包含的任务与对象"
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span style={{ fontSize: 11, color: 'var(--abap-text-3)', width: 12 }}>
                              {isExpanded ? '▾' : '▸'}
                            </span>
                            <strong style={{ fontFamily: 'var(--abap-mono)', fontSize: 12.5 }}>{tr.trkorr}</strong>
                            <span className={`abap-tr-pill ${badge.cls}`}>{badge.label}</span>
                            {tr.type && <span className="abap-diff-type-chip">{tr.type}</span>}
                            {tr.owner && <span style={{ fontSize: 11, color: 'var(--abap-text-3)' }}>{tr.owner}</span>}
                            {tr.targetSystem && <span style={{ fontSize: 11, color: 'var(--abap-text-3)' }}>→ {tr.targetSystem}</span>}
                            {typeof tr.tasksCount === 'number' && (
                              <span style={{ fontSize: 11, color: 'var(--abap-text-3)' }}>{tr.tasksCount} 任务</span>
                            )}
                          </div>
                          {tr.description && <div style={{ fontSize: 12, color: 'var(--abap-text-2)', paddingLeft: 18 }}>{tr.description}</div>}
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                          <button
                            type="button"
                            className="abap-diff-btn sm primary"
                            onClick={() => {
                              setRadarTrkorr(tr.trkorr);
                              setSubView('tr_radar');
                            }}
                          >
                            传输检查
                          </button>
                          <button
                            type="button"
                            className={`abap-diff-btn sm ${isExpanded ? 'active' : ''}`}
                            onClick={() => void toggleTransportDetail(tr.trkorr)}
                          >
                            {isExpanded ? '收起内容' : '包含对象'}
                          </button>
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

                        {isExpanded && (
                          <div className="abap-tr-detail-box">
                            {(!trDetail || trDetail.loading) && (
                              <div style={{ fontSize: 11.5, color: 'var(--abap-text-3)' }}>正在拉取 TR 任务与对象明细…</div>
                            )}
                            {trDetail?.error && (
                              <div className="abap-diff-error">{trDetail.error}</div>
                            )}
                            {trDetail?.data && (
                              <>
                                {trDetail.data.tasks.length > 0 && (
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                    <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--abap-text-2)' }}>
                                      子任务 ({trDetail.data.tasks.length})
                                    </div>
                                    {trDetail.data.tasks.map((t) => {
                                      const tb = getTrReleaseBadge(t.status, t.statusText);
                                      return (
                                        <div
                                          key={t.trkorr}
                                          style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 11.5 }}
                                        >
                                          <code style={{ fontFamily: 'var(--abap-mono)' }}>{t.trkorr}</code>
                                          <span className={`abap-tr-pill ${tb.cls}`}>{tb.label}</span>
                                          {t.owner && <span style={{ color: 'var(--abap-text-3)' }}>{t.owner}</span>}
                                          {t.description && <span style={{ color: 'var(--abap-text-2)' }}>{t.description}</span>}
                                          <span style={{ color: 'var(--abap-text-3)', marginLeft: 'auto' }}>
                                            {t.objects.length} 对象
                                          </span>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}

                                <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--abap-text-2)' }}>
                                    包含对象 ({allObjects.length})
                                  </div>
                                  {allObjects.length === 0 ? (
                                    <div style={{ fontSize: 11.5, color: 'var(--abap-text-3)' }}>此 TR 暂未包含对象条目</div>
                                  ) : (
                                    allObjects.map((obj, idx) => {
                                      const canView = VIEWABLE_TR_TYPES.has(obj.objectType);
                                      return (
                                        <div
                                          key={`${idx}:${obj.taskNo}:${obj.objectType}:${obj.objectName}`}
                                          style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, padding: '2px 0' }}
                                        >
                                          {obj.pgmid && (
                                            <span style={{ fontSize: 10, color: 'var(--abap-text-3)', fontFamily: 'var(--abap-mono)' }}>
                                              {obj.pgmid}
                                            </span>
                                          )}
                                          <span className="abap-diff-type-chip">{obj.objectType}</span>
                                          <span style={{ fontFamily: 'var(--abap-mono)' }}>{obj.objectName}</span>
                                          {obj.info && (
                                            <span style={{ fontSize: 11, color: 'var(--abap-text-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                              · {obj.info}
                                            </span>
                                          )}
                                          {canView && (
                                            <button
                                              type="button"
                                              className="abap-diff-btn sm"
                                              style={{ marginLeft: 'auto' }}
                                              onClick={() => {
                                                setTablePreviewOn(false);
                                                void loadObjectSource({
                                                  serverName: selectedServer,
                                                  objectType: obj.objectType,
                                                  objectName: obj.objectName,
                                                });
                                              }}
                                            >
                                              查看源码
                                            </button>
                                          )}
                                        </div>
                                      );
                                    })
                                  )}
                                </div>
                              </>
                            )}
                          </div>
                        )}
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

          {subView === 'tr_radar' && (
            <SapTrRadarPanel
              sourceServer={selectedServer}
              servers={servers}
              serverProfiles={serverProfiles}
              serverInfos={serverInfos}
              transports={transports}
              initialTrkorr={radarTrkorr}
              initialTargetServer={radarTargetSrv}
              initialDemoId={radarDemoId}
              onOpenObjectSource={(srv, objType, objName, line) => {
                setTablePreviewOn(false);
                void loadObjectSource(
                  {
                    serverName: srv,
                    objectType: objType,
                    objectName: objName,
                  },
                  { jumpLine: line },
                );
              }}
            />
          )}
        </div>
      </div>

      {tabContextMenu && (
        <div
          className="abap-tab-ctx-menu"
          style={{ left: tabContextMenu.x, top: tabContextMenu.y }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="abap-tab-ctx-item"
            onClick={() => {
              closeTabByKey(tabContextMenu.tabKey);
              setTabContextMenu(null);
            }}
          >
            关闭当前
          </button>
          <button
            type="button"
            className="abap-tab-ctx-item"
            disabled={openTabs.length <= 1}
            onClick={() => {
              closeOtherTabs(tabContextMenu.tabKey);
              setTabContextMenu(null);
            }}
          >
            关闭其他
          </button>
          <button
            type="button"
            className="abap-tab-ctx-item"
            onClick={() => {
              closeAllTabs();
              setTabContextMenu(null);
            }}
          >
            全部关闭
          </button>
        </div>
      )}
    </div>
  );
}
