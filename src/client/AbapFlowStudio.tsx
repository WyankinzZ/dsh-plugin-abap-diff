import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  analyzeAbapDataModel,
  analyzeAbapSelectionScreen,
  applyProgramTextPoolToSelectionScreen,
} from '../shared/abap-declarative-analyzer.ts';
import {
  buildCompactAiExplainPrompts,
  buildCompactProgramSkeleton,
  synthesizeUnitBehaviorSummary,
} from '../shared/abap-flow-ai-prompt.ts';
import {
  analyzeAbapLogicFlow,
  buildAbapFlowAiSpecPrompt,
  computeAbapFlowLayout,
  computeAbapMacroLayout,
  formatQueriesAsMarkdownTable,
  generateAbapFlowMermaid,
  generateAbapFlowSvg,
  traceAbapFieldLineage,
  type AbapCallDetail,
  type AbapErrorExitDetail,
  type AbapFlowEdge,
  type AbapFlowLayoutNode,
  type AbapTableQueryDetail,
  type AbapWriteDetail,
} from '../shared/abap-flow-analyzer.ts';
import {
  extractFlowTraceParams,
  traceAbapLogicFlow,
} from '../shared/abap-flow-tracer.ts';
import type {
  AbapAiExplainResult,
  AbapAiExplainScope,
  AbapFlowTraceNodeResult,
  AbapFlowTraceNodeStatus,
  AbapFlowTraceResult,
  DshLlmModelsResponse,
  SapFlowEnrichResult,
  SapLensLlmConfigStatus,
  SapProgramTextPool,
  SapSearchHit,
  SapSystemInfoSnapshot,
  ServerProfile,
} from '../shared/types.ts';
import {
  classifyIncludeRole,
  deleteFlowFavorite,
  isLogicInclude,
  mergeAbapProgramBundle,
  normalizeFlowSearchQuery,
  rankFlowSearchHits,
  readFlowFavorites,
  upsertFlowFavorite,
  writeFlowFavorites,
  type MergedSourceLineOrigin,
  type SavedFlowFavorite,
} from './abap-flow-favorites.ts';
import {
  AbapDataModelCanvas,
  AbapSelectionScreenPreview,
} from './AbapDeclarativeViews.tsx';
import { AbapFieldValueTraceView } from './AbapFieldValueTraceView.tsx';
import { AbapMissingDocFunnelView } from './AbapMissingDocFunnelView.tsx';
import { AbapUpgradeAuditView } from './AbapUpgradeAuditView.tsx';
import {
  ABAP_FLOW_DEMO_SAMPLES,
  ABAP_FLOW_TRACE_DEMO_SCENARIOS,
  createDemoFlowSqlExecutor,
  type AbapFlowDemoSample,
} from './abap-flow-samples.ts';
import { abapDiffApi } from './api.ts';
import { syncCopilotModelContext } from './copilot-bridge.ts';
import { CustomSelect, type CustomSelectOption } from './CustomSelect.tsx';
import { tokenizeCodeLine } from './diff-engine.ts';
import { extractIncludesFromSource } from './se80-helpers.ts';

export interface AbapFlowExternalTarget {
  serverName?: string;
  objectType: string;
  objectName: string;
  sourceText?: string;
  highlightLine?: number;
  flowMode?: 'macro' | 'micro' | 'missing' | 'field_trace' | 'upgrade';
}

interface AbapFlowStudioProps {
  servers: string[];
  serverProfiles?: Record<string, ServerProfile>;
  serverInfos?: Record<string, SapSystemInfoSnapshot>;
  externalTarget?: AbapFlowExternalTarget | null;
  onConsumeExternalTarget?: () => void;
  onOpenTableInBusiness?: (tableName: string, serverName?: string) => void;
  onCopyPrompt?: (text: string, label: string) => void;
}

interface ProgramBundleState {
  kind: 'PROG';
  serverName?: string;
  isDemo?: boolean;
  mainName: string;
  mainSource: string;
  includeNames: string[];
  includeSources: Record<string, string>;
  /** '__MERGED__' | '__MAIN__' | <includeName> */
  activeScope: string;
  loadingIncludes?: boolean;
}

interface FugrBundleState {
  kind: 'FUGR';
  serverName?: string;
  isDemo?: boolean;
  fugrName: string;
  functions: Array<{ name: string; description?: string }>;
  includes: string[];
  memberSources: Record<string, string>;
  /** 'FUNC:<name>' | 'FUNC_MERGED:<name>' | 'INCL:<name>' */
  activeMemberKey: string;
  loadingMember?: boolean;
}

type ActiveBundleState = ProgramBundleState | FugrBundleState | null;

const EDGE_COLORS: Record<AbapFlowEdge['kind'], string> = {
  flow: '#64748b',
  read: '#2563eb',
  write: '#16a34a',
  error: '#dc2626',
  call: '#7c3aed',
  branch_false: '#d97706',
};

const SOURCE_WINDOW_HALF = 140;
const FLOW_DRAWER_WIDTH_KEY = 'abap-diff:flow-drawer-width';
const FLOW_INSPECTOR_HEIGHT_KEY = 'abap-diff:flow-inspector-height';
const AI_EXPLAIN_CACHE_KEY = 'abap-diff:ai-explain-cache:v1';
const DEFAULT_DRAWER_WIDTH = 420;
const MIN_DRAWER_WIDTH = 220;
const DEFAULT_INSPECTOR_HEIGHT = 320;
const MIN_INSPECTOR_HEIGHT = 110;
const MAX_INSPECTOR_HEIGHT = 640;

function formatBytesCompact(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function estimateJsonUtf8Bytes(val: unknown): number {
  try {
    const s = JSON.stringify(val);
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s).length;
    return s.length * 2;
  } catch {
    return 0;
  }
}

function readSavedInspectorHeight(): number {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const n = Number(window.localStorage.getItem(FLOW_INSPECTOR_HEIGHT_KEY));
      if (Number.isFinite(n) && n >= MIN_INSPECTOR_HEIGHT && n <= MAX_INSPECTOR_HEIGHT) return Math.round(n);
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_INSPECTOR_HEIGHT;
}

interface CachedAiExplainEntry {
  result: AbapAiExplainResult;
  cachedAt: number;
}

function hashTextFast(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function readAiExplainStorage(): Record<string, CachedAiExplainEntry> {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(AI_EXPLAIN_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, CachedAiExplainEntry>;
        }
      }
    }
  } catch {
    // ignore storage parse errors
  }
  return {};
}

function writeAiExplainStorage(map: Record<string, CachedAiExplainEntry>) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const entries = Object.entries(map)
        .sort((a, b) => (b[1]?.cachedAt ?? 0) - (a[1]?.cachedAt ?? 0))
        .slice(0, 100);
      window.localStorage.setItem(AI_EXPLAIN_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
    }
  } catch {
    // ignore storage quota errors
  }
}

function parseAbapMessageCode(raw?: string): { msgClass: string; msgNo: string; key: string } | null {
  if (!raw) return null;
  const m = /\b[EAXWIS](\d{3})\(([A-Za-z0-9_\/]+)\)/i.exec(raw);
  if (!m) return null;
  const msgNo = m[1].padStart(3, '0');
  const msgClass = m[2].toUpperCase();
  return { msgClass, msgNo, key: `${msgClass}:${msgNo}` };
}

function readSavedDrawerWidth(): number {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const n = Number(window.localStorage.getItem(FLOW_DRAWER_WIDTH_KEY));
      if (Number.isFinite(n) && n >= MIN_DRAWER_WIDTH && n <= 1400) return Math.round(n);
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_DRAWER_WIDTH;
}

function downloadTextFile(filename: string, content: string, mime: string) {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const SyncedSourceCodeList = React.memo(function SyncedSourceCodeList({
  lines,
  lineOrigins,
  selectedStart,
  selectedEnd,
  isThrow,
  showFullSource,
  onExpandFull,
  onLineClick,
}: {
  lines: string[];
  lineOrigins: MergedSourceLineOrigin[] | null;
  selectedStart: number | null;
  selectedEnd: number | null;
  isThrow: boolean;
  showFullSource: boolean;
  onExpandFull: () => void;
  onLineClick: (lineNo: number) => void;
}) {
  const lineRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const { sliceStart, sliceEnd, isWindowed } = useMemo(() => {
    const total = lines.length;
    if (showFullSource || total <= 380) {
      return { sliceStart: 1, sliceEnd: total, isWindowed: false };
    }
    const anchor = selectedStart ?? 1;
    const start = Math.max(1, anchor - SOURCE_WINDOW_HALF);
    const end = Math.min(total, Math.max(selectedEnd ?? anchor, anchor) + SOURCE_WINDOW_HALF);
    return { sliceStart: start, sliceEnd: end, isWindowed: true };
  }, [lines.length, selectedEnd, selectedStart, showFullSource]);

  useEffect(() => {
    if (!selectedStart) return;
    const el = lineRefs.current[selectedStart];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'auto', block: 'center' });
    }
  }, [selectedStart, sliceStart]);

  const visibleSlice = useMemo(
    () => lines.slice(sliceStart - 1, sliceEnd),
    [lines, sliceEnd, sliceStart],
  );

  return (
    <div className="abap-flow-code-body">
      {isWindowed && sliceStart > 1 && (
        <div className="abap-flow-code-window-bar">
          <span>已定位 L{sliceStart}-L{sliceEnd}（共 {lines.length} 行）</span>
          <button type="button" className="abap-diff-btn sm ghost" onClick={onExpandFull}>
            展开全文
          </button>
        </div>
      )}
      {visibleSlice.map((line, offset) => {
        const ln = sliceStart + offset;
        const origin = lineOrigins?.[ln - 1];
        const inRange =
          selectedStart !== null &&
          selectedEnd !== null &&
          ln >= selectedStart &&
          ln <= selectedEnd;
        const tokens = tokenizeCodeLine(line, 'abap');
        return (
          <div
            key={ln}
            ref={(el) => {
              lineRefs.current[ln] = el;
            }}
            className={`abap-flow-code-line ${inRange ? (isThrow ? 'hit-err' : 'hit') : ''}`}
            title={origin ? `${origin.file} : L${origin.originalLine}` : undefined}
            onClick={() => onLineClick(ln)}
          >
            <span className="abap-flow-code-ln">{origin ? origin.originalLine : ln}</span>
            <span className="abap-flow-code-src">
              {tokens.length > 0
                ? tokens.map((tk, ti) => (
                    <span key={ti} className={tk.kind !== 'plain' ? `abap-tok-${tk.kind}` : undefined}>
                      {tk.text}
                    </span>
                  ))
                : ' '}
            </span>
          </div>
        );
      })}
      {isWindowed && sliceEnd < lines.length && (
        <div className="abap-flow-code-window-bar">
          <span>下方还有 {lines.length - sliceEnd} 行</span>
          <button type="button" className="abap-diff-btn sm ghost" onClick={onExpandFull}>
            展开全文
          </button>
        </div>
      )}
    </div>
  );
});

function buildInitialDemoState(sample: AbapFlowDemoSample): {
  meta: { objectName: string; objectType: string; serverName?: string; isDemo?: boolean };
  sourceText: string;
  lineOrigins: MergedSourceLineOrigin[] | null;
  bundle: ActiveBundleState;
} {
  if (sample.objectType === 'PROG' && sample.includes && sample.includes.length > 0) {
    const incMap: Record<string, string> = {};
    for (const inc of sample.includes) incMap[inc.name] = inc.source;
    const logicIncs = sample.includes.filter((i) => isLogicInclude(i.name));
    const merged = mergeAbapProgramBundle(sample.objectName, sample.sourceText, logicIncs);
    return {
      meta: { objectName: sample.objectName, objectType: 'PROG', isDemo: true },
      sourceText: merged.mergedSource,
      lineOrigins: merged.lineOrigins,
      bundle: {
        kind: 'PROG',
        isDemo: true,
        mainName: sample.objectName,
        mainSource: sample.sourceText,
        includeNames: sample.includes.map((i) => i.name),
        includeSources: incMap,
        activeScope: '__MERGED__',
      },
    };
  }
  if (sample.objectType === 'FUGR' && sample.fugrMembers) {
    const memberSources: Record<string, string> = {};
    for (const f of sample.fugrMembers.functions) memberSources[`FUNC:${f.name}`] = f.source;
    for (const i of sample.fugrMembers.includes) memberSources[`INCL:${i.name}`] = i.source;
    const firstFm = sample.fugrMembers.functions[0];
    const logicIncs = sample.fugrMembers.includes.filter((i) => isLogicInclude(i.name));
    const merged = firstFm
      ? mergeAbapProgramBundle(firstFm.name, firstFm.source, logicIncs)
      : { mergedSource: '', lineOrigins: [], includedFiles: [] };
    return {
      meta: { objectName: firstFm?.name || sample.objectName, objectType: 'FUNC', isDemo: true },
      sourceText: merged.mergedSource,
      lineOrigins: merged.lineOrigins.length > 0 ? merged.lineOrigins : null,
      bundle: {
        kind: 'FUGR',
        isDemo: true,
        fugrName: sample.objectName,
        functions: sample.fugrMembers.functions.map((f) => ({ name: f.name, description: f.description })),
        includes: sample.fugrMembers.includes.map((i) => i.name),
        memberSources,
        activeMemberKey: firstFm ? `FUNC_MERGED:${firstFm.name}` : '',
      },
    };
  }
  return {
    meta: { objectName: sample.objectName, objectType: sample.objectType, isDemo: true },
    sourceText: sample.sourceText,
    lineOrigins: null,
    bundle: null,
  };
}

export const AbapFlowStudio: React.FC<AbapFlowStudioProps> = ({
  servers,
  serverProfiles,
  serverInfos,
  externalTarget,
  onConsumeExternalTarget,
  onOpenTableInBusiness,
  onCopyPrompt,
}) => {
  const initialDemo = useMemo(() => buildInitialDemoState(ABAP_FLOW_DEMO_SAMPLES[0]), []);

  const [selectedServer, setSelectedServer] = useState<string>(servers[0] ?? 'abap-adt');
  const [activeSampleId, setActiveSampleId] = useState<string>(ABAP_FLOW_DEMO_SAMPLES[0].id);
  const [sourceMeta, setSourceMeta] = useState(initialDemo.meta);
  const [sourceText, setSourceText] = useState<string>(initialDemo.sourceText);
  const [lineOrigins, setLineOrigins] = useState<MergedSourceLineOrigin[] | null>(initialDemo.lineOrigins);
  const [bundle, setBundle] = useState<ActiveBundleState>(initialDemo.bundle);

  // Favorites state
  const [favorites, setFavorites] = useState<SavedFlowFavorite[]>(() => readFlowFavorites());
  const [favModalOpen, setFavModalOpen] = useState(false);
  const [favSearch, setFavSearch] = useState('');
  const [favDraft, setFavDraft] = useState<{
    id?: string;
    label: string;
    objectType: string;
    objectName: string;
    parent: string;
    note: string;
    pinned: boolean;
  } | null>(null);

  // Live SAP object search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchHits, setSearchHits] = useState<SapSearchHit[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingSource, setLoadingSource] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  // Paste modal state
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteName, setPasteName] = useState('ZCUSTOM_PROGRAM');
  const [pasteCode, setPasteCode] = useState('');

  // Multi-view navigation: macro | detail | funnel | value_trace | upgrade | screen (*_SEL) | datamodel (*_TOP)
  const [viewMode, setViewMode] = useState<'macro' | 'detail' | 'funnel' | 'value_trace' | 'upgrade' | 'screen' | 'datamodel'>('macro');
  const [valueTraceInitialField, setValueTraceInitialField] = useState<string>('');
  const [coreOnly, setCoreOnly] = useState(true);
  const [activeUnitId, setActiveUnitId] = useState<string>('ALL');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [inspectorFocusRange, setInspectorFocusRange] = useState<{
    startLine: number;
    endLine: number;
  } | null>(null);
  const [drawerOverviewTab, setDrawerOverviewTab] = useState<
    null | 'queries' | 'calls' | 'errors' | 'hardcodes' | 'risks'
  >(null);
  const [lineageQuery, setLineageQuery] = useState('');
  const [flowEnrichCache, setFlowEnrichCache] = useState<Record<string, SapFlowEnrichResult>>({});
  // DSH LLM direct explain state (Layer 3 — selective, ultra-low-token, content-hash cached)
  const [llmCatalog, setLlmCatalog] = useState<DshLlmModelsResponse>({ available: false, models: [] });
  const [selectedLlmKey, setSelectedLlmKey] = useState<string>('');
  const [aiExplainCache, setAiExplainCache] = useState<Record<string, CachedAiExplainEntry>>(() =>
    readAiExplainStorage(),
  );
  const [aiExplainRunningKey, setAiExplainRunningKey] = useState<string | null>(null);
  const [aiExplainError, setAiExplainError] = useState<string | null>(null);
  const [lastAiExplainReq, setLastAiExplainReq] = useState<{
    scope: AbapAiExplainScope;
    targetName: string;
    codeSlice: string;
    tables?: string[];
    functions?: string[];
  } | null>(null);
  const [aiHitCacheKey, setAiHitCacheKey] = useState<string | null>(null);
  const [aiCacheModalOpen, setAiCacheModalOpen] = useState(false);
  const isNonDshRuntime =
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { __SAP_LENS_MODE__?: string }).__SAP_LENS_MODE__);
  const [llmConfigModalOpen, setLlmConfigModalOpen] = useState(false);
  const [llmConfigStatus, setLlmConfigStatus] = useState<SapLensLlmConfigStatus | null>(null);
  const [llmCfgProvider, setLlmCfgProvider] = useState('deepseek');
  const [llmCfgBaseUrl, setLlmCfgBaseUrl] = useState('https://api.deepseek.com/v1');
  const [llmCfgModel, setLlmCfgModel] = useState('deepseek-chat');
  const [llmCfgApiKey, setLlmCfgApiKey] = useState('');
  const [llmCfgSaving, setLlmCfgSaving] = useState(false);
  const [llmCfgError, setLlmCfgError] = useState<string | null>(null);
  const [drillHistory, setDrillHistory] = useState<
    Array<{
      objectName: string;
      objectType: string;
      serverName?: string;
      isDemo?: boolean;
      sourceText: string;
      bundle: ActiveBundleState;
      lineOrigins: MergedSourceLineOrigin[] | null;
      activeSampleId: string;
    }>
  >([]);
  const [declSelection, setDeclSelection] = useState<{
    startLine: number;
    endLine: number;
    title: string;
    detail?: string;
  } | null>(null);
  const [showSourceDrawer, setShowSourceDrawer] = useState(true);
  const [drawerWidth, setDrawerWidth] = useState<number>(() => readSavedDrawerWidth());
  const [resizingDrawer, setResizingDrawer] = useState(false);
  const [inspectorHeight, setInspectorHeight] = useState<number>(() => readSavedInspectorHeight());
  const [resizingInspector, setResizingInspector] = useState(false);
  const [inspectorCollapsed, setInspectorCollapsed] = useState(false);
  const [activeDetailTab, setActiveDetailTab] = useState<string | null>(null);
  const mainSplitRef = useRef<HTMLDivElement>(null);
  const drawerElRef = useRef<HTMLDivElement>(null);
  const drawerWidthRef = useRef<number>(drawerWidth);
  drawerWidthRef.current = drawerWidth;
  const inspectorHeightRef = useRef<number>(inspectorHeight);
  inspectorHeightRef.current = inspectorHeight;
  const [showFullSource, setShowFullSource] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ mx: number; my: number; px: number; py: number } | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Data-driven path tracer state
  const [traceOpen, setTraceOpen] = useState(false);
  const [traceInputs, setTraceInputs] = useState<Record<string, string>>({});
  const [traceRunning, setTraceRunning] = useState(false);
  const [traceError, setTraceError] = useState<string | null>(null);
  const [traceResult, setTraceResult] = useState<AbapFlowTraceResult | null>(null);
  const [traceIterIdx, setTraceIterIdx] = useState<number>(0);
  const [traceScenarioId, setTraceScenarioId] = useState<string>('');
  const [traceStepsExpanded, setTraceStepsExpanded] = useState(true);

  useEffect(() => {
    if (servers.length > 0 && !servers.includes(selectedServer)) {
      setSelectedServer(servers[0]);
    }
  }, [servers, selectedServer]);

  const persistFavorites = useCallback((next: SavedFlowFavorite[]) => {
    setFavorites(next);
    writeFlowFavorites(next);
  }, []);

  const flashToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 2200);
  }, []);

  const graph = useMemo(
    () => analyzeAbapLogicFlow(sourceText, sourceMeta),
    [sourceMeta, sourceText],
  );

  const reloadLlmCatalog = useCallback(async () => {
    try {
      const res = await abapDiffApi.listDshLlmModels();
      setLlmCatalog(res);
      if (res.recommended) {
        setSelectedLlmKey(`${res.recommended.provider}::${res.recommended.model}`);
      } else if (res.models[0]) {
        setSelectedLlmKey(`${res.models[0].provider}::${res.models[0].model}`);
      }
    } catch {
      // Non-fatal: Layer 1 & Layer 2 work with zero LLM dependency
    }
  }, []);

  // Discover available AI models once on mount (DSH ctx.llm / Antigravity / Direct API)
  useEffect(() => {
    void reloadLlmCatalog();
  }, [reloadLlmCatalog]);

  const openLlmConfigModal = useCallback(async () => {
    setLlmCfgError(null);
    setLlmCfgApiKey('');
    setLlmConfigModalOpen(true);
    try {
      const st = await abapDiffApi.getLlmConfig();
      setLlmConfigStatus(st);
      setLlmCfgProvider(st.provider || 'deepseek');
      setLlmCfgBaseUrl(st.baseUrl || 'https://api.deepseek.com/v1');
      setLlmCfgModel(st.model || 'deepseek-chat');
    } catch {
      // keep defaults
    }
  }, []);

  const handleSaveLlmConfig = useCallback(async (clear = false) => {
    setLlmCfgSaving(true);
    setLlmCfgError(null);
    try {
      const st = await abapDiffApi.saveLlmConfig(
        clear
          ? { clear: true }
          : {
              provider: llmCfgProvider,
              label: `${llmCfgModel} (直连 API)`,
              baseUrl: llmCfgBaseUrl,
              model: llmCfgModel,
              ...(llmCfgApiKey.trim() ? { apiKey: llmCfgApiKey.trim() } : {}),
            },
      );
      setLlmConfigStatus(st);
      setLlmCfgApiKey('');
      await reloadLlmCatalog();
      setAiExplainError(null);
      if (!clear) {
        setSelectedLlmKey(`${st.provider}::${st.model}`);
      }
      setLlmConfigModalOpen(false);
      flashToast(clear ? '已清除直连模型配置' : `已保存直连模型 ${st.model}`);
    } catch (err) {
      setLlmCfgError(err instanceof Error ? err.message : String(err));
    } finally {
      setLlmCfgSaving(false);
    }
  }, [flashToast, llmCfgApiKey, llmCfgBaseUrl, llmCfgModel, llmCfgProvider, reloadLlmCatalog]);

  // Silent background SAP live metadata enrichment (Layer 1: DD02T + TRDIRT + TSTC + TFTIT + T100 + TEXT-*)
  const enrichServer = sourceMeta.serverName || selectedServer;
  const enrichFugr = bundle?.kind === 'FUGR' ? bundle.fugrName : undefined;
  const enrichCacheKey = `${enrichServer}::${sourceMeta.objectType}::${sourceMeta.objectName}::${enrichFugr || ''}`;
  const liveEnrich = !sourceMeta.isDemo ? flowEnrichCache[enrichCacheKey] ?? null : null;

  useEffect(() => {
    if (sourceMeta.isDemo || !enrichServer || !sourceText.trim()) return;
    if (flowEnrichCache[enrichCacheKey]) return;
    const unknownTables = graph.nodes
      .filter(
        (n) =>
          (n.kind === 'table_read' || n.kind === 'table_write') &&
          (n.subtitle?.startsWith('自定义 Z* 表') || n.subtitle?.startsWith('SAP 数据表') || /^(Z|Y)/i.test(n.title)),
      )
      .map((n) => n.title);
    const calledFunctions = [...new Set(graph.calls.map((c) => c.targetName).filter(Boolean))];
    const msgRefsMap = new Map<string, { msgClass: string; msgNo: string }>();
    for (const err of graph.errors) {
      const parsed = parseAbapMessageCode(err.code);
      if (parsed) msgRefsMap.set(parsed.key, { msgClass: parsed.msgClass, msgNo: parsed.msgNo });
    }
    for (const nd of graph.nodes) {
      const parsed = parseAbapMessageCode(nd.messageCode || nd.title);
      if (parsed) msgRefsMap.set(parsed.key, { msgClass: parsed.msgClass, msgNo: parsed.msgNo });
    }
    const wantedSymbols = graph.textSymbols ?? [];

    let cancelled = false;
    void abapDiffApi
      .enrichSapFlowMetadata({
        serverName: enrichServer,
        tables: unknownTables,
        functions: calledFunctions,
        messages: [...msgRefsMap.values()],
        programName: sourceMeta.objectName,
        ...(enrichFugr ? { functionGroup: enrichFugr } : {}),
        textSymbols: wantedSymbols,
      })
      .then((res) => {
        if (!cancelled) {
          setFlowEnrichCache((prev) => ({ ...prev, [enrichCacheKey]: res }));
        }
      })
      .catch(() => {
        // Non-fatal: keep static metadata
      });
    return () => {
      cancelled = true;
    };
  }, [
    enrichCacheKey,
    enrichFugr,
    enrichServer,
    flowEnrichCache,
    graph.calls,
    graph.errors,
    graph.nodes,
    graph.textSymbols,
    sourceMeta.isDemo,
    sourceMeta.objectName,
    sourceText,
  ]);

  const llmModelOptions = useMemo<CustomSelectOption[]>(
    () =>
      llmCatalog.models.map((m) => ({
        value: `${m.provider}::${m.model}`,
        label: m.label,
        description: m.provider,
        ...(m.isFast ? { badge: '省Token' } : {}),
      })),
    [llmCatalog.models],
  );

  const activeLlmSelection = useMemo(() => {
    if (selectedLlmKey && selectedLlmKey.includes('::')) {
      const idx = selectedLlmKey.indexOf('::');
      return {
        provider: selectedLlmKey.slice(0, idx),
        model: selectedLlmKey.slice(idx + 2),
      };
    }
    return llmCatalog.recommended ?? (llmCatalog.models[0] ? { provider: llmCatalog.models[0].provider, model: llmCatalog.models[0].model } : undefined);
  }, [llmCatalog.models, llmCatalog.recommended, selectedLlmKey]);

  const buildAiGlossary = useCallback(
    (tableNames?: string[], fnNames?: string[]) => {
      const tables: Record<string, string> = {};
      const wantTables = tableNames ?? [...new Set(graph.queries.map((q) => q.table))];
      for (const t of wantTables.slice(0, 12)) {
        const lbl =
          liveEnrich?.tableLabels?.[t] ||
          graph.nodes.find((n) => (n.kind === 'table_read' || n.kind === 'table_write') && n.title === t)?.subtitle;
        if (lbl && !lbl.startsWith('自定义 Z* 表') && !lbl.startsWith('SAP 数据表')) {
          tables[t] = lbl;
        }
      }
      const functions: Record<string, string> = {};
      const wantFns = fnNames ?? [...new Set(graph.calls.map((c) => c.targetName))];
      for (const fn of wantFns.slice(0, 10)) {
        const lbl = liveEnrich?.fmLabels?.[fn];
        if (lbl) functions[fn] = lbl;
      }
      return {
        ...(liveEnrich?.programTitle ? { programTitle: liveEnrich.programTitle } : {}),
        ...(liveEnrich?.tcodes?.length
          ? { tcodes: liveEnrich.tcodes.map((t) => (t.text ? `${t.tcode}(${t.text})` : t.tcode)) }
          : {}),
        ...(Object.keys(tables).length > 0 ? { tables } : {}),
        ...(Object.keys(functions).length > 0 ? { functions } : {}),
        ...(liveEnrich?.messageTexts && Object.keys(liveEnrich.messageTexts).length > 0
          ? { messages: liveEnrich.messageTexts }
          : {}),
        ...(liveEnrich?.textSymbols && Object.keys(liveEnrich.textSymbols).length > 0
          ? { textSymbols: liveEnrich.textSymbols }
          : {}),
      };
    },
    [graph.calls, graph.nodes, graph.queries, liveEnrich],
  );

  const sourceLines = useMemo(() => (sourceText || '').split(/\r?\n/), [sourceText]);

  const computeAiCacheKey = useCallback(
    (scope: AbapAiExplainScope, targetName: string, codeSlice: string) => {
      const mKey = activeLlmSelection ? `${activeLlmSelection.provider}/${activeLlmSelection.model}` : 'auto';
      return `${scope}::${graph.objectName}::${targetName}::${hashTextFast(codeSlice)}::${mKey}`;
    },
    [activeLlmSelection, graph.objectName],
  );

  const aiCacheList = useMemo(() => {
    return Object.entries(aiExplainCache)
      .map(([key, entry]) => {
        const parts = key.split('::');
        const objectName = parts[1] || entry.result.targetName || '-';
        return {
          key,
          objectName,
          entry,
          bytes: estimateJsonUtf8Bytes(entry),
        };
      })
      .sort((a, b) => (b.entry.cachedAt ?? 0) - (a.entry.cachedAt ?? 0));
  }, [aiExplainCache]);

  const aiCacheTotalBytes = useMemo(
    () => estimateJsonUtf8Bytes(aiExplainCache),
    [aiExplainCache],
  );

  const deleteAiCacheEntry = useCallback(
    (key: string) => {
      setAiExplainCache((prev) => {
        if (!(key in prev)) return prev;
        const next = { ...prev };
        delete next[key];
        writeAiExplainStorage(next);
        return next;
      });
      if (aiHitCacheKey === key) setAiHitCacheKey(null);
    },
    [aiHitCacheKey],
  );

  const clearAiCacheForCurrentObject = useCallback(() => {
    const curObj = graph.objectName;
    setAiExplainCache((prev) => {
      const next: Record<string, CachedAiExplainEntry> = {};
      for (const [k, v] of Object.entries(prev)) {
        const obj = k.split('::')[1];
        if (obj !== curObj) next[k] = v;
      }
      writeAiExplainStorage(next);
      return next;
    });
    setAiHitCacheKey(null);
    flashToast(`已清理 ${curObj} 的 AI 缓存`);
  }, [flashToast, graph.objectName]);

  const clearAllAiCache = useCallback(() => {
    setAiExplainCache({});
    writeAiExplainStorage({});
    setAiHitCacheKey(null);
    setAiCacheModalOpen(false);
    flashToast('已清空全部 AI 解读缓存');
  }, [flashToast]);

  const overviewSkeleton = useMemo(
    () => buildCompactProgramSkeleton(graph, liveEnrich),
    [graph, liveEnrich],
  );
  const overviewAiKey = useMemo(
    () => computeAiCacheKey('overview', '__OVERVIEW__', overviewSkeleton),
    [computeAiCacheKey, overviewSkeleton],
  );
  const overviewAi = aiExplainCache[overviewAiKey]?.result ?? null;

  const unitAiMap = useMemo(() => {
    const map = new Map<string, AbapAiExplainResult>();
    for (const u of graph.units) {
      const slice = sourceLines.slice(Math.max(0, u.startLine - 1), u.endLine).join('\n');
      const k = computeAiCacheKey('unit', u.name, slice);
      const hit = aiExplainCache[k]?.result;
      if (hit) map.set(u.name.toUpperCase(), hit);
    }
    return map;
  }, [aiExplainCache, computeAiCacheKey, graph.units, sourceLines]);

  const getAiTargetForNode = useCallback(
    (node: AbapFlowLayoutNode) => {
      if (node.kind === 'unit_card' && node.targetUnitId) {
        const unit = graph.units.find((u) => u.id === node.targetUnitId);
        if (unit) {
          const codeSlice = sourceLines.slice(Math.max(0, unit.startLine - 1), unit.endLine).join('\n');
          return {
            scope: 'unit' as AbapAiExplainScope,
            targetId: unit.id,
            targetName: unit.name,
            codeSlice,
            tables: [...unit.readTables, ...unit.writeTables],
            functions: unit.bapiCalls,
          };
        }
      }
      // Focused node slice: only ±10 lines around selected node (ultra-low token!)
      const startIdx = Math.max(0, node.startLine - 7);
      const endIdx = Math.min(sourceLines.length, Math.max(node.endLine, node.startLine) + 12);
      const codeSlice = sourceLines.slice(startIdx, endIdx).join('\n');
      return {
        scope: 'node' as AbapAiExplainScope,
        targetId: node.id,
        targetName: `${node.title}@L${node.startLine}`,
        codeSlice,
        tables: node.tables,
        functions: node.callDetails?.map((c) => c.targetName),
      };
    },
    [graph.units, sourceLines],
  );

  const runAiExplain = useCallback(
    async (
      params: {
        scope: AbapAiExplainScope;
        targetId?: string;
        targetName: string;
        codeSlice: string;
        tables?: string[];
        functions?: string[];
      },
      forceRefresh = false,
    ) => {
      const cacheKey = computeAiCacheKey(params.scope, params.targetName, params.codeSlice);
      setAiExplainError(null);
      if (!forceRefresh && aiExplainCache[cacheKey]) {
        setAiHitCacheKey(cacheKey);
        if (!showSourceDrawer) setShowSourceDrawer(true);
        return;
      }
      setAiHitCacheKey(null);
      setLastAiExplainReq(params);
      setAiExplainRunningKey(cacheKey);
      if (!showSourceDrawer) setShowSourceDrawer(true);
      try {
        const res = await abapDiffApi.explainAbapWithAi({
          scope: params.scope,
          objectName: graph.objectName,
          objectType: graph.objectType,
          ...(params.targetId ? { targetId: params.targetId } : {}),
          targetName: params.targetName,
          codeSlice: params.codeSlice,
          glossary: buildAiGlossary(params.tables, params.functions),
          ...(activeLlmSelection ? activeLlmSelection : {}),
        });
        setAiExplainCache((prev) => {
          const next = { ...prev, [cacheKey]: { result: res, cachedAt: Date.now() } };
          writeAiExplainStorage(next);
          return next;
        });
        const tok = res.usage?.totalTokens ?? res.usage?.estimatedPromptTokens;
        flashToast(tok ? `AI 解读完成 (${tok} tok)` : 'AI 解读完成');
      } catch (err) {
        setAiExplainError(err instanceof Error ? err.message : String(err));
      } finally {
        setAiExplainRunningKey((cur) => (cur === cacheKey ? null : cur));
      }
    },
    [
      activeLlmSelection,
      aiExplainCache,
      buildAiGlossary,
      computeAiCacheKey,
      flashToast,
      graph.objectName,
      graph.objectType,
      showSourceDrawer,
    ],
  );

  const lineageResult = useMemo(() => {
    const clean = lineageQuery.trim();
    if (!clean) return null;
    return traceAbapFieldLineage(sourceText, graph, clean);
  }, [graph, lineageQuery, sourceText]);

  const lineageFieldOptions = useMemo<CustomSelectOption[]>(
    () =>
      (graph.suggestedLineageFields ?? []).map((f) => ({
        value: f,
        label: f,
      })),
    [graph.suggestedLineageFields],
  );

  const [textPoolCache, setTextPoolCache] = useState<Record<string, SapProgramTextPool>>({});
  const [textPoolLoading, setTextPoolLoading] = useState(false);

  const rawSelModel = useMemo(() => analyzeAbapSelectionScreen(sourceText), [sourceText]);
  const dataModel = useMemo(() => analyzeAbapDataModel(sourceText), [sourceText]);
  const hasFlowLogic = useMemo(
    () => graph.nodes.some((n) => n.lane === 'center'),
    [graph.nodes],
  );

  // Extract runnable trace parameters from main source + *_SEL / *_TOP includes in the active program bundle
  const traceParamSpecs = useMemo(() => {
    const extraSelSources: string[] = [];
    const extraTopSources: string[] = [];
    if (bundle?.kind === 'PROG') {
      for (const [incName, incSrc] of Object.entries(bundle.includeSources)) {
        if (!incSrc) continue;
        const kind = classifyIncludeRole(incName).kind;
        if (kind === 'sel') {
          extraSelSources.push(incSrc);
        } else if (kind === 'top') {
          extraTopSources.push(incSrc);
        }
      }
    }
    return extractFlowTraceParams(sourceText, [...extraSelSources, ...extraTopSources]);
  }, [bundle, sourceText]);

  const demoTraceScenarios = useMemo(
    () => (sourceMeta.isDemo ? ABAP_FLOW_TRACE_DEMO_SCENARIOS.filter((s) => s.sampleId === activeSampleId) : []),
    [activeSampleId, sourceMeta.isDemo],
  );

  // Keep trace inputs cleanly initialized when switching program / sample
  useEffect(() => {
    setTraceResult(null);
    setTraceError(null);
    setTraceScenarioId('');
    const defaults: Record<string, string> = {};
    for (const p of traceParamSpecs) {
      if (p.defaultValue !== undefined) defaults[p.name] = p.defaultValue;
    }
    if (sourceMeta.isDemo) {
      const firstScen = ABAP_FLOW_TRACE_DEMO_SCENARIOS.find((s) => s.sampleId === activeSampleId);
      if (firstScen) {
        Object.assign(defaults, firstScen.inputs);
        setTraceScenarioId(firstScen.id);
      }
    }
    setTraceInputs(defaults);
  }, [activeSampleId, sourceMeta.isDemo, sourceMeta.objectName, traceParamSpecs]);

  const handleRunTrace = useCallback(
    async (inputsOverride?: Record<string, string>, scenarioIdOverride?: string) => {
      const effectiveInputs = inputsOverride ?? traceInputs;
      if (inputsOverride) setTraceInputs(inputsOverride);
      if (scenarioIdOverride !== undefined) setTraceScenarioId(scenarioIdOverride);
      setTraceRunning(true);
      setTraceError(null);
      try {
        let res: AbapFlowTraceResult;
        if (sourceMeta.isDemo) {
          res = await traceAbapLogicFlow(sourceText, graph, {
            inputs: effectiveInputs,
            querySql: createDemoFlowSqlExecutor(),
            entryUnitId: viewMode === 'detail' && activeUnitId !== 'ALL' ? activeUnitId : undefined,
            isDemo: true,
          });
        } else {
          res = await abapDiffApi.traceSapAbapFlow({
            serverName: sourceMeta.serverName || selectedServer,
            objectName: sourceMeta.objectName,
            objectType: sourceMeta.objectType,
            sourceText,
            inputs: effectiveInputs,
            entryUnitId: viewMode === 'detail' && activeUnitId !== 'ALL' ? activeUnitId : undefined,
          });
        }
        setTraceResult(res);
        setTraceIterIdx(res.activeIterationIndex ?? 0);
        setTraceStepsExpanded(true);
        if (res.blockedNodeId && viewMode === 'detail' && res.blockedUnitId === activeUnitId) {
          setSelectedNodeId(res.blockedNodeId);
          setShowSourceDrawer(true);
        }
      } catch (err) {
        setTraceError(err instanceof Error ? err.message : String(err));
      } finally {
        setTraceRunning(false);
      }
    },
    [activeUnitId, graph, selectedServer, sourceMeta, sourceText, traceInputs, viewMode],
  );

  const handleJumpToTraceTarget = useCallback(
    (unitId?: string, nodeId?: string) => {
      if (unitId) {
        setViewMode('detail');
        setActiveUnitId(unitId);
        setPan({ x: 0, y: 0 });
      }
      if (nodeId) {
        setSelectedNodeId(nodeId);
        setShowSourceDrawer(true);
      }
    },
    [],
  );

  // Active view projection: switches instantaneously across scanned loop rows with zero re-querying!
  const activeTraceView = useMemo(() => {
    if (!traceResult) return null;
    const iters = traceResult.loopIterations;
    if (iters && iters.length > 0) {
      const picked = iters[traceIterIdx] ?? iters[0];
      return {
        outcome: picked.outcome,
        headline: picked.headline,
        blockedLine: picked.blockedLine,
        blockedMessage: picked.blockedMessage,
        blockedNodeId: picked.blockedNodeId,
        blockedUnitId: picked.blockedUnitId,
        nodeResults: picked.nodeResults,
        unitStatuses: picked.unitStatuses,
        hitTableNames: picked.hitTableNames,
        hitOutputNames: picked.hitOutputNames,
        steps: picked.steps,
      };
    }
    return {
      outcome: traceResult.outcome,
      headline: traceResult.headline,
      blockedLine: traceResult.blockedLine,
      blockedMessage: traceResult.blockedMessage,
      blockedNodeId: traceResult.blockedNodeId,
      blockedUnitId: traceResult.blockedUnitId,
      nodeResults: traceResult.nodeResults,
      unitStatuses: traceResult.unitStatuses,
      hitTableNames: traceResult.hitTableNames,
      hitOutputNames: traceResult.hitOutputNames,
      steps: traceResult.steps,
    };
  }, [traceIterIdx, traceResult]);

  const resolveNodeTrace = useCallback(
    (node: AbapFlowLayoutNode): { status: AbapFlowTraceNodeStatus; badgeText?: string; detail?: AbapFlowTraceNodeResult } | null => {
      if (!activeTraceView) return null;
      if (node.kind === 'unit_card' && node.unitId) {
        const st = activeTraceView.unitStatuses[node.unitId] ?? 'skipped';
        const badgeText = st === 'blocked' ? '内部阻断' : st === 'hit' ? '已执行' : '未走到';
        return { status: st, badgeText };
      }
      if (node.kind === 'input') {
        return { status: 'hit', badgeText: '已代入' };
      }
      if (node.kind === 'table_read') {
        const hit = activeTraceView.hitTableNames.includes(node.title.toUpperCase());
        return { status: hit ? 'hit' : 'skipped', badgeText: hit ? '已查表' : undefined };
      }
      if (node.kind === 'table_write' || node.kind === 'bapi_out' || node.kind === 'alv_out') {
        const hit = activeTraceView.hitOutputNames.includes(node.title.toUpperCase()) || activeTraceView.hitOutputNames.includes(node.title);
        return {
          status: hit ? (node.kind === 'alv_out' ? 'hit' : 'simulated') : 'skipped',
          badgeText: hit ? (node.kind === 'alv_out' ? '已触达' : '触达(不写库)') : undefined,
        };
      }
      if (node.kind === 'error_out') {
        const hit =
          activeTraceView.hitOutputNames.includes(node.title) ||
          Boolean(activeTraceView.blockedMessage && activeTraceView.blockedMessage.toUpperCase().includes(node.title.toUpperCase()));
        return { status: hit ? 'blocked' : 'skipped', badgeText: hit ? '触发阻断' : undefined };
      }
      const direct = activeTraceView.nodeResults[node.id];
      if (!direct) return { status: 'skipped' };
      return { status: direct.status, badgeText: direct.badgeText, detail: direct };
    },
    [activeTraceView],
  );

  const textPoolMasterProg = useMemo(() => {
    if (bundle?.kind === 'PROG') return bundle.mainName;
    if (bundle?.kind === 'FUGR') return `SAPL${bundle.fugrName}`;
    return undefined;
  }, [bundle]);

  const textPoolServer = sourceMeta.serverName || selectedServer;
  const textPoolCacheKey = `${textPoolServer}::${textPoolMasterProg || ''}::${sourceMeta.objectName}`;
  const activeTextPool = !sourceMeta.isDemo ? textPoolCache[textPoolCacheKey] ?? null : null;

  const selModel = useMemo(
    () => applyProgramTextPoolToSelectionScreen(rawSelModel, activeTextPool),
    [activeTextPool, rawSelModel],
  );

  const fetchProgramTexts = useCallback(
    async (forceRefresh = false) => {
      if (sourceMeta.isDemo || !textPoolServer || (rawSelModel.totalControls === 0 && traceParamSpecs.length === 0)) {
        return;
      }
      if (!forceRefresh && textPoolCache[textPoolCacheKey]) return;
      const fieldRefs = [
        ...new Set(
          [
            ...rawSelModel.blocks.flatMap((b) => b.items).map((it) => it.typeRef || ''),
            ...traceParamSpecs.map((p) => p.fieldRef || ''),
            ...traceParamSpecs.map((p) => p.name.replace(/^[SP]_/i, '')),
          ].filter((r) => /^[A-Z0-9_\/]+(?:-[A-Z0-9_\/]+)?$/i.test(r)),
        ),
      ];
      setTextPoolLoading(true);
      try {
        const pool = await abapDiffApi.getSapProgramTexts(textPoolServer, {
          programName: sourceMeta.objectName,
          ...(textPoolMasterProg ? { masterProgram: textPoolMasterProg } : {}),
          ...(fieldRefs.length > 0 ? { fieldRefs } : {}),
        });
        setTextPoolCache((prev) => ({ ...prev, [textPoolCacheKey]: pool }));
      } catch {
        // Ignore offline/auth errors cleanly; screen still renders with code labels
      } finally {
        setTextPoolLoading(false);
      }
    },
    [
      rawSelModel.blocks,
      rawSelModel.totalControls,
      sourceMeta.isDemo,
      sourceMeta.objectName,
      textPoolCache,
      textPoolCacheKey,
      textPoolMasterProg,
      textPoolServer,
      traceParamSpecs,
    ],
  );

  useEffect(() => {
    if (
      !sourceMeta.isDemo &&
      ((viewMode === 'screen' && rawSelModel.totalControls > 0) ||
        ((traceOpen || viewMode === 'funnel' || viewMode === 'value_trace') && traceParamSpecs.length > 0))
    ) {
      void fetchProgramTexts(false);
    }
  }, [fetchProgramTexts, rawSelModel.totalControls, sourceMeta.isDemo, traceOpen, traceParamSpecs.length, viewMode]);

  const resolveTraceParamLabel = useCallback(
    (p: { name: string; label?: string; fieldRef?: string }): string => {
      const selRaw = activeTextPool?.selections?.[p.name]?.trim() || '';
      if (selRaw && !/^D\s*\.?$/i.test(selRaw)) return selRaw;
      const ref = p.fieldRef?.toUpperCase();
      if (ref && activeTextPool?.ddicLabels?.[ref]) return activeTextPool.ddicLabels[ref];
      const bare = p.name.replace(/^[SP]_/i, '').toUpperCase();
      if (bare && activeTextPool?.ddicLabels?.[bare]) return activeTextPool.ddicLabels[bare];
      if (p.label && p.label.toUpperCase() !== p.name.toUpperCase()) return p.label;
      return '';
    },
    [activeTextPool],
  );

  const applySmartDefaultsForSource = useCallback(
    (nextSource: string, nextMeta: { objectName: string; objectType: string; serverName?: string; isDemo?: boolean }) => {
      const previewGraph = analyzeAbapLogicFlow(nextSource, nextMeta);
      const centerCount = previewGraph.nodes.filter((n) => n.lane === 'center').length;
      const role = classifyIncludeRole(nextMeta.objectName).kind;

      if (centerCount === 0) {
        const nextSel = analyzeAbapSelectionScreen(nextSource);
        const nextDm = analyzeAbapDataModel(nextSource);
        if (role === 'sel' || (nextSel.totalControls > 0 && (nextDm.types.length === 0 || role !== 'top'))) {
          setViewMode('screen');
        } else if (nextDm.totalItems > 0) {
          setViewMode('datamodel');
        } else {
          setViewMode('detail');
        }
      } else {
        const isLargeMultiModule = previewGraph.units.length >= 3 || centerCount > 32;
        setViewMode(isLargeMultiModule ? 'macro' : 'detail');
      }
      setActiveUnitId('ALL');
      setCoreOnly(true);
      setSelectedNodeId(null);
      setDeclSelection(null);
      setShowFullSource(false);
      setZoom(1);
      setPan({ x: 0, y: 0 });
    },
    [],
  );

  // Load a live SAP Program and automatically detect & bundle its custom INCLUDEs (e.g. ZMMC0019 -> _F01/_SEL/_TOP)
  const loadLiveProgramWithIncludes = useCallback(
    async (
      server: string,
      progName: string,
      opts: { objectUrl?: string; preferMerged?: boolean } = {},
    ) => {
      setLoadingSource(true);
      setLoadError(null);
      try {
        const resp = await abapDiffApi.readSapObjectSource({
          serverName: server,
          objectType: 'PROG',
          objectName: progName,
          ...(opts.objectUrl ? { objectUrl: opts.objectUrl } : {}),
        });
        const mainCode = resp.sourceText || '';
        const cleanName = (resp.objectName || progName).trim().toUpperCase();
        const declaredIncs = extractIncludesFromSource(mainCode).filter((inc) =>
          /^(?:Z|Y|\/[A-Z0-9]+\/)/i.test(inc) || inc.startsWith(cleanName),
        );

        if (declaredIncs.length === 0) {
          const nextMeta = { objectName: cleanName, objectType: 'PROG', serverName: server, isDemo: false };
          setActiveSampleId('');
          setBundle(null);
          setLineOrigins(null);
          setSourceMeta(nextMeta);
          setSourceText(mainCode);
          applySmartDefaultsForSource(mainCode, nextMeta);
          return;
        }

        // Auto-fetch logic includes (e.g. _F01, _FRM) in parallel (cap 6) when main shell is thin or preferMerged=true
        const logicIncs = declaredIncs.filter((inc) => isLogicInclude(inc)).slice(0, 6);
        const mainPreview = analyzeAbapLogicFlow(mainCode, { objectName: cleanName, objectType: 'PROG' });
        const mainCoreSteps = mainPreview.nodes.filter((n) => n.lane === 'center' && !n.isNoise).length;
        const shouldAutoMerge = opts.preferMerged !== false && logicIncs.length > 0 && (opts.preferMerged || mainCoreSteps <= 8);

        const includeSources: Record<string, string> = {};
        if (shouldAutoMerge) {
          await Promise.all(
            logicIncs.map(async (incName) => {
              try {
                const ir = await abapDiffApi.readSapObjectSource({
                  serverName: server,
                  objectType: 'INCL',
                  objectName: incName,
                });
                if (ir.sourceText) includeSources[incName] = ir.sourceText;
              } catch {
                // ignore unreadable include
              }
            }),
          );
        }

        const loadedList = logicIncs
          .filter((name) => Boolean(includeSources[name]))
          .map((name) => ({ name, source: includeSources[name] }));

        setActiveSampleId('');
        if (loadedList.length > 0) {
          const merged = mergeAbapProgramBundle(cleanName, mainCode, loadedList);
          const nextMeta = { objectName: cleanName, objectType: 'PROG', serverName: server, isDemo: false };
          setBundle({
            kind: 'PROG',
            serverName: server,
            mainName: cleanName,
            mainSource: mainCode,
            includeNames: declaredIncs,
            includeSources,
            activeScope: '__MERGED__',
          });
          setLineOrigins(merged.lineOrigins);
          setSourceMeta(nextMeta);
          setSourceText(merged.mergedSource);
          applySmartDefaultsForSource(merged.mergedSource, nextMeta);
        } else {
          const nextMeta = { objectName: cleanName, objectType: 'PROG', serverName: server, isDemo: false };
          setBundle({
            kind: 'PROG',
            serverName: server,
            mainName: cleanName,
            mainSource: mainCode,
            includeNames: declaredIncs,
            includeSources,
            activeScope: '__MAIN__',
          });
          setLineOrigins(null);
          setSourceMeta(nextMeta);
          setSourceText(mainCode);
          applySmartDefaultsForSource(mainCode, nextMeta);
        }
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoadingSource(false);
      }
    },
    [applySmartDefaultsForSource],
  );

  // Load a live SAP Function Group (e.g. ZFG_XXXX) -> expand its FMs + Includes & auto-open first FM (merged with F01 if available)
  const loadLiveFunctionGroup = useCallback(
    async (server: string, fugrName: string, initialFmName?: string) => {
      setLoadingSource(true);
      setLoadError(null);
      try {
        const cleanFugr = fugrName.trim().toUpperCase();
        const members = await abapDiffApi.getSapFunctionGroupMembers(server, cleanFugr);
        const fns = members.functions ?? [];
        const incs = members.includes ?? [];

        if (fns.length === 0 && incs.length === 0) {
          setLoadError(`函数组 ${cleanFugr} 下未找到可读的函数模块或包含程序`);
          return;
        }

        const targetFm =
          (initialFmName
            ? fns.find((f) => f.name.toUpperCase() === initialFmName.trim().toUpperCase())
            : null) ?? fns[0];

        const memberSources: Record<string, string> = {};
        const logicIncs = incs.filter((i) => isLogicInclude(i)).slice(0, 4);

        if (targetFm) {
          const [fmRes] = await Promise.all([
            abapDiffApi.readSapObjectSource({
              serverName: server,
              objectType: 'FUNC',
              objectName: targetFm.name,
              parent: cleanFugr,
            }),
            ...logicIncs.map(async (incName) => {
              try {
                const ir = await abapDiffApi.readSapObjectSource({
                  serverName: server,
                  objectType: 'INCL',
                  objectName: incName,
                  parent: cleanFugr,
                });
                if (ir.sourceText) memberSources[`INCL:${incName}`] = ir.sourceText;
              } catch {
                // ignore
              }
            }),
          ]);
          const fmSource = fmRes.sourceText || '';
          memberSources[`FUNC:${targetFm.name}`] = fmSource;
          const incList = logicIncs
            .filter((name) => Boolean(memberSources[`INCL:${name}`]))
            .map((name) => ({ name, source: memberSources[`INCL:${name}`] }));

          const useMerged = incList.length > 0 && /\bPERFORM\b/i.test(fmSource);
          const merged = useMerged ? mergeAbapProgramBundle(targetFm.name, fmSource, incList) : null;
          const nextCode = merged ? merged.mergedSource : fmSource;
          const nextMeta = {
            objectName: targetFm.name,
            objectType: 'FUNC',
            serverName: server,
            isDemo: false,
          };

          setActiveSampleId('');
          setBundle({
            kind: 'FUGR',
            serverName: server,
            fugrName: cleanFugr,
            functions: fns,
            includes: incs,
            memberSources,
            activeMemberKey: useMerged ? `FUNC_MERGED:${targetFm.name}` : `FUNC:${targetFm.name}`,
          });
          setLineOrigins(merged ? merged.lineOrigins : null);
          setSourceMeta(nextMeta);
          setSourceText(nextCode);
          applySmartDefaultsForSource(nextCode, nextMeta);
        } else {
          // Only includes available
          const firstInc = incs[0];
          const ir = await abapDiffApi.readSapObjectSource({
            serverName: server,
            objectType: 'INCL',
            objectName: firstInc,
            parent: cleanFugr,
          });
          memberSources[`INCL:${firstInc}`] = ir.sourceText || '';
          const nextMeta = { objectName: firstInc, objectType: 'INCL', serverName: server, isDemo: false };
          setActiveSampleId('');
          setBundle({
            kind: 'FUGR',
            serverName: server,
            fugrName: cleanFugr,
            functions: fns,
            includes: incs,
            memberSources,
            activeMemberKey: `INCL:${firstInc}`,
          });
          setLineOrigins(null);
          setSourceMeta(nextMeta);
          setSourceText(ir.sourceText || '');
          applySmartDefaultsForSource(ir.sourceText || '', nextMeta);
        }
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoadingSource(false);
      }
    },
    [applySmartDefaultsForSource],
  );

  // Unified loader for any live object (from search dropdown, favorites, or external handoff)
  const loadLiveObjectUnified = useCallback(
    async (target: {
      serverName: string;
      objectType: string;
      objectName: string;
      objectUrl?: string;
      parent?: string;
      preferMerged?: boolean;
    }) => {
      const t = (target.objectType || 'PROG').trim().toUpperCase();
      const name = target.objectName.trim().toUpperCase();
      setSearchOpen(false);
      if (t === 'FUGR') {
        await loadLiveFunctionGroup(target.serverName, name);
        return;
      }
      if (t === 'FUNC' && target.parent) {
        await loadLiveFunctionGroup(target.serverName, target.parent, name);
        return;
      }
      if (t === 'PROG') {
        await loadLiveProgramWithIncludes(target.serverName, name, {
          objectUrl: target.objectUrl,
          preferMerged: target.preferMerged,
        });
        return;
      }

      setLoadingSource(true);
      setLoadError(null);
      try {
        const resp = await abapDiffApi.readSapObjectSource({
          serverName: target.serverName,
          objectType: t,
          objectName: name,
          ...(target.objectUrl ? { objectUrl: target.objectUrl } : {}),
          ...(target.parent ? { parent: target.parent } : {}),
        });
        const nextMeta = {
          objectName: resp.objectName || name,
          objectType: resp.objectType || t,
          serverName: target.serverName,
          isDemo: false,
        };
        const nextCode = resp.sourceText || '';
        setActiveSampleId('');
        setBundle(null);
        setLineOrigins(null);
        setSourceMeta(nextMeta);
        setSourceText(nextCode);
        applySmartDefaultsForSource(nextCode, nextMeta);
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoadingSource(false);
      }
    },
    [applySmartDefaultsForSource, loadLiveFunctionGroup, loadLiveProgramWithIncludes],
  );

  // Switch scope inside an active PROG bundle (__MERGED__ | __MAIN__ | <includeName>)
  const handleSwitchProgScope = async (scope: string) => {
    if (!bundle || bundle.kind !== 'PROG') return;
    if (scope === '__MAIN__') {
      const nextMeta = {
        objectName: bundle.mainName,
        objectType: 'PROG',
        serverName: bundle.serverName,
        isDemo: bundle.isDemo,
      };
      setBundle({ ...bundle, activeScope: '__MAIN__' });
      setLineOrigins(null);
      setSourceMeta(nextMeta);
      setSourceText(bundle.mainSource);
      applySmartDefaultsForSource(bundle.mainSource, nextMeta);
      return;
    }

    if (scope === '__MERGED__') {
      const logicIncs = bundle.includeNames.filter((i) => isLogicInclude(i)).slice(0, 6);
      const targetIncs = logicIncs.length > 0 ? logicIncs : bundle.includeNames.slice(0, 4);
      const nextSources = { ...bundle.includeSources };
      const missing = targetIncs.filter((name) => !nextSources[name]);
      if (missing.length > 0 && bundle.serverName && !bundle.isDemo) {
        setBundle({ ...bundle, loadingIncludes: true });
        await Promise.all(
          missing.map(async (incName) => {
            try {
              const ir = await abapDiffApi.readSapObjectSource({
                serverName: bundle.serverName!,
                objectType: 'INCL',
                objectName: incName,
              });
              if (ir.sourceText) nextSources[incName] = ir.sourceText;
            } catch {
              // ignore
            }
          }),
        );
      }
      const incList = targetIncs
        .filter((n) => Boolean(nextSources[n]))
        .map((n) => ({ name: n, source: nextSources[n] }));
      const merged = mergeAbapProgramBundle(bundle.mainName, bundle.mainSource, incList);
      const nextMeta = {
        objectName: bundle.mainName,
        objectType: 'PROG',
        serverName: bundle.serverName,
        isDemo: bundle.isDemo,
      };
      setBundle({ ...bundle, includeSources: nextSources, activeScope: '__MERGED__', loadingIncludes: false });
      setLineOrigins(merged.lineOrigins);
      setSourceMeta(nextMeta);
      setSourceText(merged.mergedSource);
      applySmartDefaultsForSource(merged.mergedSource, nextMeta);
      return;
    }

    // Single INCLUDE scope
    let incCode = bundle.includeSources[scope];
    if (!incCode && bundle.serverName && !bundle.isDemo) {
      setBundle({ ...bundle, loadingIncludes: true });
      try {
        const ir = await abapDiffApi.readSapObjectSource({
          serverName: bundle.serverName,
          objectType: 'INCL',
          objectName: scope,
        });
        incCode = ir.sourceText || '';
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : String(err));
        setBundle({ ...bundle, loadingIncludes: false });
        return;
      }
    }
    const nextSources = { ...bundle.includeSources, [scope]: incCode || '' };
    const nextMeta = {
      objectName: scope,
      objectType: 'INCL',
      serverName: bundle.serverName,
      isDemo: bundle.isDemo,
    };
    setBundle({ ...bundle, includeSources: nextSources, activeScope: scope, loadingIncludes: false });
    setLineOrigins(null);
    setSourceMeta(nextMeta);
    setSourceText(incCode || '');
    applySmartDefaultsForSource(incCode || '', nextMeta);
  };

  // Switch member inside an active FUGR bundle (FUNC:<name> | FUNC_MERGED:<name> | INCL:<name>)
  const handleSwitchFugrMember = async (memberKey: string) => {
    if (!bundle || bundle.kind !== 'FUGR' || !memberKey) return;
    const isMergedFm = memberKey.startsWith('FUNC_MERGED:');
    const isFm = memberKey.startsWith('FUNC:') || isMergedFm;
    const memberName = memberKey.replace(/^(?:FUNC_MERGED|FUNC|INCL):/, '');
    const baseCacheKey = isFm ? `FUNC:${memberName}` : `INCL:${memberName}`;

    const nextSources = { ...bundle.memberSources };
    const loadIfMissing = async (type: 'FUNC' | 'INCL', name: string) => {
      const ck = `${type}:${name}`;
      if (nextSources[ck] !== undefined || !bundle.serverName || bundle.isDemo) return;
      const resp = await abapDiffApi.readSapObjectSource({
        serverName: bundle.serverName,
        objectType: type,
        objectName: name,
        parent: bundle.fugrName,
      });
      nextSources[ck] = resp.sourceText || '';
    };

    try {
      setBundle({ ...bundle, loadingMember: true });
      await loadIfMissing(isFm ? 'FUNC' : 'INCL', memberName);
      if (isMergedFm) {
        const logicIncs = bundle.includes.filter((i) => isLogicInclude(i)).slice(0, 4);
        await Promise.all(logicIncs.map((i) => loadIfMissing('INCL', i).catch(() => undefined)));
        const incList = logicIncs
          .filter((i) => Boolean(nextSources[`INCL:${i}`]))
          .map((i) => ({ name: i, source: nextSources[`INCL:${i}`] }));
        const merged = mergeAbapProgramBundle(memberName, nextSources[baseCacheKey] || '', incList);
        const nextMeta = {
          objectName: memberName,
          objectType: 'FUNC',
          serverName: bundle.serverName,
          isDemo: bundle.isDemo,
        };
        setBundle({ ...bundle, memberSources: nextSources, activeMemberKey: memberKey, loadingMember: false });
        setLineOrigins(merged.lineOrigins);
        setSourceMeta(nextMeta);
        setSourceText(merged.mergedSource);
        applySmartDefaultsForSource(merged.mergedSource, nextMeta);
      } else {
        const code = nextSources[baseCacheKey] || '';
        const nextMeta = {
          objectName: memberName,
          objectType: isFm ? 'FUNC' : 'INCL',
          serverName: bundle.serverName,
          isDemo: bundle.isDemo,
        };
        setBundle({ ...bundle, memberSources: nextSources, activeMemberKey: memberKey, loadingMember: false });
        setLineOrigins(null);
        setSourceMeta(nextMeta);
        setSourceText(code);
        applySmartDefaultsForSource(code, nextMeta);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
      setBundle({ ...bundle, loadingMember: false });
    }
  };

  // Consume external handoff from 速查 (SapExplorerPanel) or Antigravity AI reverse control
  useEffect(() => {
    if (!externalTarget) return;
    const targetSrv = externalTarget.serverName || selectedServer;
    if (externalTarget.serverName) setSelectedServer(externalTarget.serverName);

    const applyPostLoadFocus = () => {
      if (externalTarget.flowMode) {
        const modeMap = {
          macro: 'macro',
          micro: 'detail',
          missing: 'funnel',
          field_trace: 'value_trace',
          upgrade: 'upgrade',
        } as const;
        setViewMode(modeMap[externalTarget.flowMode]);
      }
      if (externalTarget.highlightLine && externalTarget.highlightLine > 0) {
        setShowSourceDrawer(true);
        setInspectorFocusRange({
          startLine: externalTarget.highlightLine,
          endLine: externalTarget.highlightLine,
        });
      }
    };

    if (!externalTarget.sourceText) {
      onConsumeExternalTarget?.();
      void loadLiveObjectUnified({
        serverName: targetSrv,
        objectType: externalTarget.objectType || 'PROG',
        objectName: externalTarget.objectName,
        preferMerged: true,
      }).then(() => {
        applyPostLoadFocus();
      });
      return;
    }

    const nextMeta = {
      objectName: externalTarget.objectName,
      objectType: externalTarget.objectType || 'PROG',
      serverName: externalTarget.serverName,
      isDemo: false,
    };
    const incs =
      nextMeta.objectType.toUpperCase() === 'PROG'
        ? extractIncludesFromSource(externalTarget.sourceText).filter(
            (i) => /^(?:Z|Y|\/[A-Z0-9]+\/)/i.test(i) || i.startsWith(nextMeta.objectName.toUpperCase()),
          )
        : [];
    setActiveSampleId('');
    setLineOrigins(null);
    setSourceMeta(nextMeta);
    setSourceText(externalTarget.sourceText);
    setBundle(
      incs.length > 0
        ? {
            kind: 'PROG',
            serverName: externalTarget.serverName,
            mainName: nextMeta.objectName.toUpperCase(),
            mainSource: externalTarget.sourceText,
            includeNames: incs,
            includeSources: {},
            activeScope: '__MAIN__',
          }
        : null,
    );
    applySmartDefaultsForSource(externalTarget.sourceText, nextMeta);
    applyPostLoadFocus();
    setLoadError(null);
    onConsumeExternalTarget?.();
  }, [applySmartDefaultsForSource, externalTarget, loadLiveObjectUnified, onConsumeExternalTarget, selectedServer]);

  // Sync active Logic Canvas focus to Antigravity model context
  useEffect(() => {
    if (viewMode === 'funnel' || viewMode === 'value_trace') return;
    syncCopilotModelContext({
      view: `flow/${viewMode}`,
      serverName: sourceMeta.isDemo ? `${selectedServer} (demo)` : sourceMeta.serverName || selectedServer,
      objectType: sourceMeta.objectType,
      objectName: sourceMeta.objectName,
      ...(inspectorFocusRange?.startLine ? { line: inspectorFocusRange.startLine } : {}),
      headline: `${sourceMeta.objectType} ${sourceMeta.objectName} (${graph.totalLines} lines, ${graph.stats.readTables} reads, ${graph.stats.writeTables} writes, ${graph.stats.calls} calls)`,
    });
  }, [
    graph.stats.calls,
    graph.stats.readTables,
    graph.stats.writeTables,
    graph.totalLines,
    inspectorFocusRange?.startLine,
    selectedServer,
    sourceMeta.isDemo,
    sourceMeta.objectName,
    sourceMeta.objectType,
    sourceMeta.serverName,
    viewMode,
  ]);

  // Close search dropdown on outside click
  useEffect(() => {
    if (!searchOpen) return;
    const onDown = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [searchOpen]);

  const serverOptions = useMemo<CustomSelectOption[]>(() => {
    const list = servers.length > 0 ? servers : ['abap-adt'];
    return list.map((s) => {
      const env = serverProfiles?.[s]?.envTag;
      const info = serverInfos?.[s];
      const badge = info?.sid ? `${info.sid}/${info.client || ''}` : env?.toUpperCase();
      return { value: s, label: s, ...(badge ? { badge } : {}) };
    });
  }, [serverInfos, serverProfiles, servers]);

  const sampleOptions = useMemo<CustomSelectOption[]>(
    () => [
      { value: '', label: '演示示例' },
      ...ABAP_FLOW_DEMO_SAMPLES.map((s) => ({
        value: s.id,
        label: s.label,
        badge: s.objectType,
        description: s.description,
      })),
    ],
    [],
  );

  // Favorite dropdown options (scoped to current server or global)
  const visibleFavorites = useMemo(
    () =>
      favorites.filter(
        (f) => !f.serverName || f.serverName === '*' || f.serverName === selectedServer,
      ),
    [favorites, selectedServer],
  );

  const favoriteSelectOptions = useMemo<CustomSelectOption[]>(() => {
    const opts: CustomSelectOption[] = [
      { value: '', label: visibleFavorites.length > 0 ? `收藏夹 (${visibleFavorites.length})` : '收藏夹 (空)' },
    ];
    for (const f of visibleFavorites) {
      opts.push({
        value: f.id,
        label: `${f.pinned ? '★ ' : ''}${f.label}`,
        badge: f.objectType,
        description: [f.objectName, f.parent ? `组:${f.parent}` : '', f.note].filter(Boolean).join(' · '),
      });
    }
    return opts;
  }, [visibleFavorites]);

  // Current object identity for star/favorite button (uses root PROG / FUGR when inside a bundle!)
  const currentFavoriteIdentity = useMemo(() => {
    if (bundle?.kind === 'PROG') {
      return { objectType: 'PROG', objectName: bundle.mainName, serverName: bundle.serverName || selectedServer };
    }
    if (bundle?.kind === 'FUGR') {
      return { objectType: 'FUGR', objectName: bundle.fugrName, serverName: bundle.serverName || selectedServer };
    }
    return {
      objectType: sourceMeta.objectType,
      objectName: sourceMeta.objectName,
      serverName: sourceMeta.serverName || selectedServer,
    };
  }, [bundle, selectedServer, sourceMeta]);

  const existingFavorite = useMemo(
    () =>
      favorites.find(
        (f) =>
          f.objectType === currentFavoriteIdentity.objectType.toUpperCase() &&
          f.objectName === currentFavoriteIdentity.objectName.toUpperCase() &&
          (!f.serverName || f.serverName === currentFavoriteIdentity.serverName),
      ) ?? null,
    [currentFavoriteIdentity, favorites],
  );

  const handleToggleFavoriteCurrent = () => {
    if (existingFavorite) {
      persistFavorites(deleteFlowFavorite(favorites, existingFavorite.id));
      flashToast(`已取消收藏 ${existingFavorite.objectName}`);
      return;
    }
    const created: SavedFlowFavorite = {
      id: `flow-fav-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label: currentFavoriteIdentity.objectName,
      objectType: currentFavoriteIdentity.objectType,
      objectName: currentFavoriteIdentity.objectName,
      serverName: currentFavoriteIdentity.serverName,
    };
    persistFavorites(upsertFlowFavorite(favorites, created));
    flashToast(`已收藏 ${created.objectType} ${created.objectName}`);
  };

  const handleOpenFavoriteById = (favId: string) => {
    const fav = favorites.find((f) => f.id === favId);
    if (!fav) return;
    const srv = fav.serverName && fav.serverName !== '*' ? fav.serverName : selectedServer;
    if (servers.includes(srv)) setSelectedServer(srv);
    // Check if matches built-in demo name when server isn't live
    const matchedDemo = ABAP_FLOW_DEMO_SAMPLES.find(
      (s) => s.objectName === fav.objectName && s.objectType === fav.objectType && !servers.length,
    );
    if (matchedDemo) {
      handlePickSample(matchedDemo.id);
      return;
    }
    void loadLiveObjectUnified({
      serverName: srv,
      objectType: fav.objectType,
      objectName: fav.objectName,
      parent: fav.parent,
      preferMerged: true,
    });
  };

  // Searchable unit picker
  const unitPickerOptions = useMemo<CustomSelectOption[]>(() => {
    const opts: CustomSelectOption[] = [
      {
        value: '__MACRO__',
        label: `程序概览 (${graph.stats.businessUnits}/${graph.units.length})`,
        badge: '概览',
        dotColor: '#2563eb',
      },
    ];
    const sortedUnits = [...graph.units].sort((a, b) => {
      if (a.category !== b.category) return a.category === 'business' ? -1 : 1;
      return a.startLine - b.startLine;
    });
    for (const u of sortedUnits) {
      const descParts: string[] = [];
      if (u.comment) descParts.push(u.comment);
      if (u.readTables.length > 0) descParts.push(`读表 ${u.readTables.length}`);
      if (u.writeTables.length > 0) descParts.push(`写表 ${u.writeTables.length}`);
      if (u.bapiCalls.length > 0) descParts.push(`接口 ${u.bapiCalls.length}`);
      if (u.throws.length > 0) descParts.push(`报错 ${u.throws.length}`);
      opts.push({
        value: u.id,
        label: u.name,
        badge: u.category === 'business' ? `${u.coreNodeCount}步` : '辅助',
        dotColor: u.category === 'business' ? '#16a34a' : '#94a3b8',
        ...(descParts.length > 0 ? { description: descParts.join(' · ') } : {}),
      });
    }
    return opts;
  }, [graph.stats.businessUnits, graph.units]);

  // Function Group member select options
  const fugrMemberOptions = useMemo<CustomSelectOption[]>(() => {
    if (!bundle || bundle.kind !== 'FUGR') return [];
    const opts: CustomSelectOption[] = [];
    for (const fn of bundle.functions) {
      opts.push({
        value: `FUNC_MERGED:${fn.name}`,
        label: `${fn.name}${fn.description ? ` · ${fn.description}` : ''}`,
        badge: bundle.includes.some((i) => isLogicInclude(i)) ? 'FM+F01' : 'FUNC',
        dotColor: '#2563eb',
      });
    }
    for (const inc of bundle.includes) {
      const role = classifyIncludeRole(inc);
      opts.push({
        value: `INCL:${inc}`,
        label: `${inc} · ${role.label}`,
        badge: 'INCL',
        dotColor: role.kind === 'logic' ? '#16a34a' : '#94a3b8',
      });
    }
    return opts;
  }, [bundle]);

  const layout = useMemo(() => {
    if (viewMode === 'macro') {
      return computeAbapMacroLayout(graph, { coreOnly });
    }
    return computeAbapFlowLayout(graph, activeUnitId, { coreOnly });
  }, [activeUnitId, coreOnly, graph, viewMode]);

  const layoutNodeMap = useMemo(() => {
    const m = new Map<string, AbapFlowLayoutNode>();
    for (const n of layout.nodes) m.set(n.id, n);
    return m;
  }, [layout.nodes]);

  const selectedNode = useMemo(
    () => layout.nodes.find((n) => n.id === selectedNodeId) ?? null,
    [layout.nodes, selectedNodeId],
  );

  const selectedOriginFile = useMemo(() => {
    if (!selectedNode || !lineOrigins) return null;
    return lineOrigins[selectedNode.startLine - 1]?.file ?? null;
  }, [lineOrigins, selectedNode]);

  const { activeNodeIds, activeEdgeIds } = useMemo(() => {
    if (lineageResult && lineageResult.matchedNodeIds.length > 0) {
      const nSet = new Set<string>(lineageResult.matchedNodeIds);
      const eSet = new Set<string>();
      for (const e of layout.edges) {
        if (nSet.has(e.from) && nSet.has(e.to)) {
          eSet.add(e.id);
        }
      }
      return { activeNodeIds: nSet, activeEdgeIds: eSet };
    }
    if (!selectedNodeId) return { activeNodeIds: null, activeEdgeIds: null };
    const nSet = new Set<string>([selectedNodeId]);
    const eSet = new Set<string>();
    for (const e of layout.edges) {
      if (e.from === selectedNodeId || e.to === selectedNodeId) {
        eSet.add(e.id);
        nSet.add(e.from);
        nSet.add(e.to);
      }
    }
    return { activeNodeIds: nSet, activeEdgeIds: eSet };
  }, [layout.edges, lineageResult, selectedNodeId]);

  // Drill into a called Function Module / BAPI directly in SAP with breadcrumb return
  const handleDrillIntoFunction = useCallback(
    async (fnName: string) => {
      const srv = sourceMeta.serverName || selectedServer;
      if (!srv || sourceMeta.isDemo) {
        flashToast('演示模式不支持跨函数跳转，请先选择在线 SAP 系统');
        return;
      }
      const cleanName = fnName.trim().toUpperCase();
      setDrillHistory((prev) => [
        ...prev.slice(-5),
        {
          objectName: sourceMeta.objectName,
          objectType: sourceMeta.objectType,
          serverName: sourceMeta.serverName,
          isDemo: sourceMeta.isDemo,
          sourceText,
          bundle,
          lineOrigins,
          activeSampleId,
        },
      ]);
      setLineageQuery('');
      setSelectedNodeId(null);
      setInspectorFocusRange(null);
      try {
        const searchRes = await abapDiffApi.searchSapObjects(srv, cleanName, 10);
        const exact = (searchRes.hits ?? []).find(
          (h) => h.objectName.toUpperCase() === cleanName && /^FUNC/i.test(h.objectType || ''),
        );
        await loadLiveObjectUnified({
          serverName: srv,
          objectType: 'FUNC',
          objectName: cleanName,
          ...(exact?.objectUrl ? { objectUrl: exact.objectUrl } : {}),
          ...(exact?.parent ? { parent: exact.parent } : {}),
        });
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : String(err));
      }
    },
    [
      activeSampleId,
      bundle,
      flashToast,
      lineOrigins,
      loadLiveObjectUnified,
      selectedServer,
      sourceMeta,
      sourceText,
    ],
  );

  const handlePopDrillHistory = useCallback(() => {
    setDrillHistory((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setActiveSampleId(last.activeSampleId);
      setBundle(last.bundle);
      setLineOrigins(last.lineOrigins);
      setSourceMeta({
        objectName: last.objectName,
        objectType: last.objectType,
        serverName: last.serverName,
        isDemo: last.isDemo,
      });
      setSourceText(last.sourceText);
      setLineageQuery('');
      setSelectedNodeId(null);
      setInspectorFocusRange(null);
      return prev.slice(0, -1);
    });
  }, []);

  const handleExpandExternalPerforms = useCallback(() => {
    if (bundle?.kind === 'FUGR' && bundle.activeMemberKey.startsWith('FUNC:')) {
      const fnName = bundle.activeMemberKey.replace(/^FUNC:/, '');
      void handleSwitchFugrMember(`FUNC_MERGED:${fnName}`);
    } else if (bundle?.kind === 'PROG' && bundle.activeScope !== '__MERGED__') {
      void handleSwitchProgScope('__MERGED__');
    }
  }, [bundle, handleSwitchFugrMember, handleSwitchProgScope]);

  const handleDrillIntoUnit = useCallback((unitId: string) => {
    setViewMode('detail');
    setActiveUnitId(unitId);
    setSelectedNodeId(null);
    setPan({ x: 0, y: 0 });
    setZoom(1);
  }, []);

  const handleUnitSelectChange = (val: string) => {
    if (val === '__MACRO__') {
      setViewMode('macro');
      setActiveUnitId('ALL');
      setSelectedNodeId(null);
      setPan({ x: 0, y: 0 });
      return;
    }
    handleDrillIntoUnit(val);
  };

  const handlePickSample = (sampleId: string) => {
    const found = ABAP_FLOW_DEMO_SAMPLES.find((s) => s.id === sampleId);
    if (!found) return;
    const built = buildInitialDemoState(found);
    setActiveSampleId(found.id);
    setBundle(built.bundle);
    setLineOrigins(built.lineOrigins);
    setSourceMeta(built.meta);
    setSourceText(built.sourceText);
    applySmartDefaultsForSource(built.sourceText, built.meta);
    setLoadError(null);
  };

  const handleLiveSearch = async () => {
    const raw = searchQuery.trim();
    if (!raw || !selectedServer) return;
    const normalized = normalizeFlowSearchQuery(raw);
    setSearching(true);
    setLoadError(null);
    setSearchOpen(true);
    try {
      const res = await abapDiffApi.searchSapObjects(selectedServer, normalized, 30);
      setSearchHits(rankFlowSearchHits(res.hits ?? [], raw));
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
      setSearchHits([]);
    } finally {
      setSearching(false);
    }
  };

  const handleApplyPaste = () => {
    const clean = pasteCode.trim();
    if (!clean) return;
    const nextMeta = {
      objectName: pasteName.trim().toUpperCase() || 'ZCUSTOM_ABAP',
      objectType: 'PROG',
      isDemo: false,
    };
    setActiveSampleId('');
    setBundle(null);
    setLineOrigins(null);
    setSourceMeta(nextMeta);
    setSourceText(clean);
    applySmartDefaultsForSource(clean, nextMeta);
    setPasteOpen(false);
    setLoadError(null);
  };

  const handleCopyMermaid = async () => {
    const flowMode = viewMode === 'macro' ? 'macro' : 'detail';
    const mmd = generateAbapFlowMermaid(graph, activeUnitId, { mode: flowMode, coreOnly });
    try {
      await navigator.clipboard.writeText(mmd);
      flashToast('已复制 Mermaid 流程图代码');
    } catch {
      onCopyPrompt?.(mmd, 'Mermaid 流程图');
    }
  };

  const handleDownloadSvg = () => {
    const flowMode = viewMode === 'macro' ? 'macro' : 'detail';
    const svg = generateAbapFlowSvg(graph, activeUnitId, { mode: flowMode, coreOnly });
    downloadTextFile(`${graph.objectName.toLowerCase()}-flow.svg`, svg, 'image/svg+xml;charset=utf-8');
    flashToast(`已下载 ${graph.objectName}-flow.svg`);
  };

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest?.('.abap-flow-node')) return;
    setDragging(true);
    dragStartRef.current = { mx: e.clientX, my: e.clientY, px: pan.x, py: pan.y };
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.mx;
    const dy = e.clientY - dragStartRef.current.my;
    setPan({ x: dragStartRef.current.px + dx, y: dragStartRef.current.py + dy });
  };

  const handleCanvasMouseUp = () => {
    setDragging(false);
    dragStartRef.current = null;
  };

  const handleCanvasWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    setZoom((z) => Math.max(0.55, Math.min(1.6, Number((z + delta).toFixed(2)))));
  };

  const handleDrawerResizeStart = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startWidth = drawerWidthRef.current;
    const containerWidth = mainSplitRef.current?.getBoundingClientRect().width ?? window.innerWidth;
    const maxWidth = Math.max(320, Math.min(containerWidth - 200, Math.round(containerWidth * 0.82)));

    setResizingDrawer(true);
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onMove = (ev: MouseEvent) => {
      const delta = startX - ev.clientX;
      const next = Math.max(MIN_DRAWER_WIDTH, Math.min(maxWidth, Math.round(startWidth + delta)));
      setDrawerWidth(next);
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      setResizingDrawer(false);
      try {
        window.localStorage?.setItem(FLOW_DRAWER_WIDTH_KEY, String(drawerWidthRef.current));
      } catch {
        // ignore storage errors
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, []);

  const handleDrawerWidthReset = useCallback(() => {
    setDrawerWidth(DEFAULT_DRAWER_WIDTH);
    try {
      window.localStorage?.setItem(FLOW_DRAWER_WIDTH_KEY, String(DEFAULT_DRAWER_WIDTH));
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleInspectorResizeStart = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const startY = e.clientY;
    const startHeight = inspectorHeightRef.current;
    const drawerH = drawerElRef.current?.clientHeight ?? 720;
    const maxHeight = Math.min(MAX_INSPECTOR_HEIGHT, Math.max(MIN_INSPECTOR_HEIGHT + 40, Math.round(drawerH * 0.72)));

    setResizingInspector(true);
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = 'row-resize';
    document.body.style.userSelect = 'none';

    const onMove = (ev: MouseEvent) => {
      const delta = ev.clientY - startY;
      const next = Math.max(MIN_INSPECTOR_HEIGHT, Math.min(maxHeight, Math.round(startHeight + delta)));
      setInspectorHeight(next);
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      setResizingInspector(false);
      try {
        window.localStorage?.setItem(FLOW_INSPECTOR_HEIGHT_KEY, String(inspectorHeightRef.current));
      } catch {
        // ignore storage errors
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, []);

  const handleInspectorHeightReset = useCallback(() => {
    setInspectorHeight(DEFAULT_INSPECTOR_HEIGHT);
    try {
      window.localStorage?.setItem(FLOW_INSPECTOR_HEIGHT_KEY, String(DEFAULT_INSPECTOR_HEIGHT));
    } catch {
      // ignore storage errors
    }
  }, []);

  // Auto-select the first available detail tab when user clicks a different node (clean single-row tabs, zero clipping)
  useEffect(() => {
    if (!selectedNode) {
      setActiveDetailTab(null);
      return;
    }
    if (selectedNode.queryDetails && selectedNode.queryDetails.length > 0) setActiveDetailTab('queries');
    else if (selectedNode.interfaceParams && selectedNode.interfaceParams.length > 0) setActiveDetailTab('params');
    else if (selectedNode.callDetails && selectedNode.callDetails.length > 0) setActiveDetailTab('calls');
    else if (selectedNode.writeDetails && selectedNode.writeDetails.length > 0) setActiveDetailTab('writes');
    else if (selectedNode.errorDetails && selectedNode.errorDetails.length > 0) setActiveDetailTab('errors');
    else if (selectedNode.externalPerforms && selectedNode.externalPerforms.length > 0) setActiveDetailTab('extPerforms');
    else setActiveDetailTab(null);
  }, [selectedNode]);

  const toggleDetailTab = useCallback((key: string) => {
    setActiveDetailTab((cur) => (cur === key ? null : key));
  }, []);

  const handleSourceLineClick = useCallback(
    (lineNo: number) => {
      const matched = layout.nodes.find(
        (n) => n.lane === 'center' && lineNo >= n.startLine && lineNo <= n.endLine,
      );
      if (matched) {
        setSelectedNodeId(matched.id);
      }
    },
    [layout.nodes],
  );

  const renderNodeCard = (node: AbapFlowLayoutNode) => {
    const isSelected = selectedNodeId === node.id;
    const traceInfo = resolveNodeTrace(node);
    const isDimmedBySelection = Boolean(activeNodeIds && !activeNodeIds.has(node.id));
    const isDimmedByTrace = Boolean(traceInfo && traceInfo.status === 'skipped' && !isSelected);
    const isDimmed = isDimmedBySelection || isDimmedByTrace;
    const isHighlighted = Boolean(activeNodeIds && activeNodeIds.has(node.id) && !isSelected);
    const isMacroCard = node.kind === 'unit_card';
    const originInfo = lineOrigins?.[node.startLine - 1];
    const traceCls = traceInfo ? `trace-${traceInfo.status}` : '';

    return (
      <div
        key={node.id}
        className={`abap-flow-node kind-${node.kind} ${traceCls} ${isSelected ? 'selected' : ''} ${isHighlighted ? 'connected' : ''} ${isDimmed ? 'dimmed' : ''}`}
        style={{
          left: node.x,
          top: node.y,
          width: node.width,
          minHeight: node.height,
        }}
        onClick={(e) => {
          e.stopPropagation();
          setInspectorFocusRange(null);
          setSelectedNodeId((cur) => (cur === node.id ? null : node.id));
          if (!showSourceDrawer) setShowSourceDrawer(true);
        }}
        onDoubleClick={(e) => {
          if (node.targetUnitId) {
            e.stopPropagation();
            handleDrillIntoUnit(node.targetUnitId);
          }
        }}
      >
        <div className="abap-flow-node-top">
          <span className="abap-flow-node-title" title={node.title}>
            {node.title}
          </span>
          {traceInfo?.badgeText && traceInfo.status !== 'skipped' ? (
            <span className={`abap-flow-trace-pill st-${traceInfo.status}`}>
              {traceInfo.badgeText}
            </span>
          ) : (
            node.badge && (
              <span
                className={`abap-flow-node-badge kind-${node.kind}${
                  node.queryDetails?.[0] ? ` purpose-${node.queryDetails[0].purposeKind}` : ''
                }`}
              >
                {node.badge}
              </span>
            )
          )}
        </div>
        {(() => {
          let displaySub = traceInfo?.detail?.resolvedMessage || node.subtitle || '';
          let isAiSub = false;

          // Layer 1: Live DD02T table names
          if ((node.kind === 'table_read' || node.kind === 'table_write') && liveEnrich?.tableLabels?.[node.title]) {
            const liveLbl = liveEnrich.tableLabels[node.title];
            displaySub = displaySub
              ? displaySub.replace(/^(?:自定义 Z\* 表|SAP 数据表)/, liveLbl)
              : liveLbl;
          }
          // Layer 1: Live TFTIT Function Module descriptions
          if (node.kind === 'bapi_out' && liveEnrich?.fmLabels?.[node.title]) {
            displaySub = liveEnrich.fmLabels[node.title];
          }
          // Layer 1: Live T100 error message texts & TEXT-* symbols
          if (node.kind === 'error_out') {
            const parsedMsg = parseAbapMessageCode(node.messageCode || node.title);
            if (parsedMsg && liveEnrich?.messageTexts?.[parsedMsg.key]) {
              displaySub = liveEnrich.messageTexts[parsedMsg.key];
            } else if (
              node.errorDetails?.[0]?.textSymbolId &&
              liveEnrich?.textSymbols?.[node.errorDetails[0].textSymbolId]
            ) {
              const symTxt = liveEnrich.textSymbols[node.errorDetails[0].textSymbolId];
              displaySub = `${symTxt}${node.errorDetails[0].triggerCondition ? ` · ${node.errorDetails[0].triggerCondition}` : ''}`;
            }
          }
          // Layer 3 (AI) -> Layer 2 (Behavior Fingerprint) for macro module cards
          if (isMacroCard && node.targetUnitId) {
            const unit = graph.units.find((u) => u.id === node.targetUnitId);
            if (unit) {
              const unitAi = unitAiMap.get(unit.name.toUpperCase());
              const overviewNote = overviewAi?.notes?.[unit.name.toUpperCase()];
              if (unitAi?.purpose) {
                displaySub = unitAi.purpose;
                isAiSub = true;
              } else if (overviewNote) {
                displaySub = overviewNote;
                isAiSub = true;
              } else if (!unit.comment) {
                const autoSummary = synthesizeUnitBehaviorSummary(unit, graph, liveEnrich);
                if (autoSummary) displaySub = autoSummary;
              }
            }
          }
          // Layer 3 (AI line note) for detail flow nodes
          if (!isMacroCard && node.lane === 'center' && node.unitId) {
            const unit = graph.units.find((u) => u.id === node.unitId);
            const unitAi = unit ? unitAiMap.get(unit.name.toUpperCase()) : undefined;
            const lineNote = unitAi?.notes?.[`L${node.startLine}`];
            if (lineNote) {
              displaySub = lineNote;
              isAiSub = true;
            }
          }

          if (!displaySub) return null;
          return (
            <div className={`abap-flow-node-sub ${isAiSub ? 'ai-annotated' : ''}`} title={displaySub}>
              {isAiSub && <span className="abap-flow-ai-tag">AI</span>}
              {displaySub}
            </div>
          );
        })()}
        {node.tags && node.tags.length > 0 && (
          <div className="abap-flow-node-tags">
            {node.tags.map((tg) => (
              <span
                key={tg}
                className={`abap-flow-mini-tag ${
                  tg.startsWith('报错') || tg === '未检返回' || tg === '未见 COMMIT' || tg === '接口软报错'
                    ? 'err'
                    : tg.startsWith('写表') || tg === '含 COMMIT'
                      ? 'ok'
                      : ''
                }`}
              >
                {tg}
              </span>
            ))}
          </div>
        )}
        <div className="abap-flow-node-foot">
          <span className="abap-flow-node-line">
            {node.kind === 'table_read' && node.queryDetails && node.queryDetails.length > 1
              ? (() => {
                  const uniqueLines = [...new Set(node.queryDetails.map((q) => q.startLine))];
                  const fmt = (ln: number) => {
                    const o = lineOrigins?.[ln - 1];
                    return o ? `L${o.originalLine}` : `L${ln}`;
                  };
                  return uniqueLines.length <= 2
                    ? uniqueLines.map(fmt).join(', ')
                    : `${fmt(uniqueLines[0])} +${uniqueLines.length - 1}`;
                })()
              : originInfo
                ? `${originInfo.file}:L${originInfo.originalLine}`
                : `L${node.startLine}${node.endLine > node.startLine ? `-${node.endLine}` : ''}`}
          </span>
          {node.riskHint && <span className="abap-flow-node-risk">{node.riskHint}</span>}
          {node.targetUnitId && (
            <button
              type="button"
              className="abap-flow-inline-act"
              onClick={(e) => {
                e.stopPropagation();
                handleDrillIntoUnit(node.targetUnitId!);
              }}
            >
              {isMacroCard ? '深入流程 →' : '进入子流程 →'}
            </button>
          )}
          {(node.kind === 'table_read' || node.kind === 'table_write') && onOpenTableInBusiness && (
            <button
              type="button"
              className="abap-flow-inline-act"
              onClick={(e) => {
                e.stopPropagation();
                onOpenTableInBusiness(node.title, sourceMeta.serverName || selectedServer);
              }}
            >
              查表
            </button>
          )}
          {node.kind === 'bapi_out' &&
            !sourceMeta.isDemo &&
            !/^BAPI_TRANSACTION_/i.test(node.title) && (
              <button
                type="button"
                className="abap-flow-inline-act"
                title={`查看 ${node.title} 内部源码逻辑`}
                onClick={(e) => {
                  e.stopPropagation();
                  void handleDrillIntoFunction(node.title);
                }}
              >
                进入函数 →
              </button>
            )}
        </div>
      </div>
    );
  };

  const activeUnitObj = useMemo(
    () => graph.units.find((u) => u.id === activeUnitId) ?? null,
    [activeUnitId, graph.units],
  );

  const filteredModalFavs = useMemo(() => {
    const q = favSearch.trim().toLowerCase();
    return favorites.filter((f) => {
      if (!q) return true;
      return `${f.label} ${f.objectName} ${f.objectType} ${f.parent ?? ''} ${f.note ?? ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [favSearch, favorites]);

  return (
    <div className="abap-flow-wrap">
      {/* Row 1: Server + Favorites + Smart Search + Demo + Export */}
      <div className="abap-flow-toolbar">
        <div className="abap-flow-toolbar-left">
          <CustomSelect
            options={serverOptions}
            value={selectedServer}
            onChange={(val) => setSelectedServer(val)}
            minTriggerWidth={136}
            maxTriggerWidth={190}
            menuMinWidth={240}
            title="选择目标 SAP 系统"
          />

          <CustomSelect
            searchable
            searchPlaceholder="搜索已收藏的程序 / 函数组..."
            minTriggerWidth={130}
            maxTriggerWidth={210}
            menuMinWidth={300}
            options={favoriteSelectOptions}
            value=""
            onChange={(id) => {
              if (id) handleOpenFavoriteById(id);
            }}
            title="从收藏夹一键直开，无需重新输入"
          />

          <div ref={searchBoxRef} className="abap-flow-search-box">
            <input
              type="text"
              className="abap-diff-search"
              style={{ width: 196, paddingLeft: 10, fontFamily: 'var(--abap-mono)' }}
              placeholder="对象名"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleLiveSearch();
              }}
            />
            <button
              type="button"
              className="abap-diff-btn sm"
              disabled={searching || !searchQuery.trim()}
              onClick={() => void handleLiveSearch()}
            >
              {searching ? '检索中...' : '拉取'}
            </button>

            {searchOpen && (
              <div className="abap-flow-search-dropdown">
                {searching ? (
                  <div className="abap-flow-search-empty">正在检索 SAP 对象...</div>
                ) : searchHits.length === 0 ? (
                  <div className="abap-flow-search-empty">未找到匹配对象（已自动补全前缀通配符）</div>
                ) : (
                  searchHits.map((h) => {
                    const t = String(h.objectType || '').toUpperCase();
                    const incRole = t === 'INCL' ? classifyIncludeRole(h.objectName) : null;
                    return (
                      <div
                        key={`${h.objectType}-${h.objectName}-${h.objectUrl || ''}`}
                        className="abap-flow-search-row"
                      >
                        <button
                          type="button"
                          className="abap-flow-search-item"
                          onClick={() =>
                            void loadLiveObjectUnified({
                              serverName: selectedServer,
                              objectType: t,
                              objectName: h.objectName,
                              objectUrl: h.objectUrl,
                              parent: h.parent,
                              preferMerged: true,
                            })
                          }
                        >
                          <span className="abap-detective-chip-mono">{t}</span>
                          <strong style={{ fontFamily: 'var(--abap-mono)' }}>{h.objectName}</strong>
                          {t === 'FUGR' && <span className="abap-flow-search-tag">展开成员</span>}
                          {t === 'PROG' && <span className="abap-flow-search-tag">主程序+包含</span>}
                          {incRole && <span className="abap-flow-search-tag muted">{incRole.label}</span>}
                          {h.description && (
                            <span className="abap-flow-search-desc">{h.description}</span>
                          )}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            className={`abap-diff-btn sm ${existingFavorite ? 'active' : 'ghost'}`}
            onClick={handleToggleFavoriteCurrent}
            title={existingFavorite ? '取消收藏当前对象' : '将当前程序/函数组加入收藏夹'}
          >
            {existingFavorite ? '★ 已收藏' : '☆ 收藏'}
          </button>

          <button
            type="button"
            className="abap-diff-btn sm ghost"
            onClick={() => {
              setFavDraft(null);
              setFavModalOpen(true);
            }}
          >
            管理收藏
          </button>

          <CustomSelect
            options={sampleOptions}
            value={activeSampleId}
            onChange={handlePickSample}
            placeholder="演示示例"
            minTriggerWidth={170}
            maxTriggerWidth={280}
            menuMinWidth={300}
            title="切换内置演示（含程序族与函数组示例）"
          />

          <button
            type="button"
            className="abap-diff-btn sm ghost"
            onClick={() => {
              setPasteCode(sourceText);
              setPasteName(sourceMeta.objectName);
              setPasteOpen(true);
            }}
          >
            粘贴
          </button>
        </div>

        <div className="abap-flow-toolbar-right">
          {toastMsg && <span className="abap-flow-toast">{toastMsg}</span>}
          {llmModelOptions.length > 1 && (
            <CustomSelect
              minTriggerWidth={118}
              maxTriggerWidth={195}
              menuMinWidth={230}
              options={llmModelOptions}
              value={selectedLlmKey}
              onChange={setSelectedLlmKey}
              title="选择用于按需解读的 AI 模型"
            />
          )}
          <button
            type="button"
            className={`abap-diff-btn sm ${overviewAi ? 'active' : 'primary'}`}
            disabled={aiExplainRunningKey === overviewAiKey}
            title="发送精简程序骨架（约 400 Token）生成程序总览与各模块标注"
            onClick={() =>
              void runAiExplain(
                {
                  scope: 'overview',
                  targetName: '__OVERVIEW__',
                  codeSlice: overviewSkeleton,
                },
                Boolean(overviewAi),
              )
            }
          >
            {aiExplainRunningKey === overviewAiKey
              ? '解读中...'
              : overviewAi
                ? '刷新 AI 概览'
                : 'AI 概览'}
          </button>
          {isNonDshRuntime && (
            <button
              type="button"
              className="abap-diff-btn sm ghost"
              title="配置直连模型 API（全屏边栏与独立模式均可秒级解读）"
              onClick={() => void openLlmConfigModal()}
            >
              模型设置
            </button>
          )}
          {aiCacheList.length > 0 && (
            <button
              type="button"
              className="abap-diff-btn sm ghost"
              title={`已缓存 ${aiCacheList.length} 条 AI 解读（约 ${formatBytesCompact(aiCacheTotalBytes)}），点击管理或清理`}
              onClick={() => setAiCacheModalOpen(true)}
            >
              AI 缓存 ({aiCacheList.length})
            </button>
          )}
          <button type="button" className="abap-diff-btn sm" onClick={() => void handleCopyMermaid()}>
            Mermaid
          </button>
          <button type="button" className="abap-diff-btn sm" onClick={handleDownloadSvg}>
            SVG
          </button>
          {onCopyPrompt && (
            <button
              type="button"
              className="abap-diff-btn sm"
              onClick={() =>
                onCopyPrompt(
                  buildAbapFlowAiSpecPrompt(graph, sourceText),
                  `${graph.objectName} 业务说明书指令`,
                )
              }
            >
              复制说明指令
            </button>
          )}
        </div>
      </div>

      {/* Contextual Structure Bar: Program Include Family (ZMMC0019 + F01/SEL/TOP) OR Function Group Members (ZFG_XXXX) */}
      {bundle?.kind === 'PROG' && (
        <div className="abap-flow-bundlebar">
          <span className="abap-flow-bundle-label">程序族 {bundle.mainName}</span>
          <button
            type="button"
            className={`abap-biz-preset-chip ${bundle.activeScope === '__MERGED__' ? 'active' : ''}`}
            disabled={bundle.loadingIncludes}
            onClick={() => void handleSwitchProgScope('__MERGED__')}
          >
            合并逻辑 ({1 + bundle.includeNames.filter((i) => isLogicInclude(i)).length} 文件)
          </button>
          <button
            type="button"
            className={`abap-biz-preset-chip ${bundle.activeScope === '__MAIN__' ? 'active' : ''}`}
            disabled={bundle.loadingIncludes}
            onClick={() => void handleSwitchProgScope('__MAIN__')}
          >
            仅主程序
          </button>
          <span className="abap-flow-divider" />
          {bundle.includeNames.map((inc) => {
            const role = classifyIncludeRole(inc);
            return (
              <button
                key={inc}
                type="button"
                className={`abap-biz-preset-chip ${bundle.activeScope === inc ? 'active' : ''}`}
                disabled={bundle.loadingIncludes}
                onClick={() => void handleSwitchProgScope(inc)}
                title={`单独查看包含程序 ${inc} (${role.label})`}
              >
                <span style={{ fontFamily: 'var(--abap-mono)' }}>{inc}</span>
                <span style={{ opacity: 0.7 }}>{role.label}</span>
              </button>
            );
          })}
          {bundle.loadingIncludes && <span className="abap-detective-chip-mono">加载包含中...</span>}
        </div>
      )}

      {bundle?.kind === 'FUGR' && (
        <div className="abap-flow-bundlebar">
          <span className="abap-flow-bundle-label">函数组 {bundle.fugrName}</span>
          <CustomSelect
            searchable
            searchPlaceholder="搜索组内函数模块或包含程序..."
            minTriggerWidth={240}
            maxTriggerWidth={360}
            menuMinWidth={380}
            options={fugrMemberOptions}
            value={bundle.activeMemberKey}
            onChange={(val) => void handleSwitchFugrMember(val)}
            title="切换函数组内的函数模块或公用包含程序"
          />
          {bundle.activeMemberKey.startsWith('FUNC') && bundle.includes.some((i) => isLogicInclude(i)) && (
            <button
              type="button"
              className={`abap-biz-preset-chip ${bundle.activeMemberKey.startsWith('FUNC_MERGED:') ? 'active' : ''}`}
              disabled={bundle.loadingMember}
              onClick={() => {
                const fnName = bundle.activeMemberKey.replace(/^(?:FUNC_MERGED|FUNC):/, '');
                const nextKey = bundle.activeMemberKey.startsWith('FUNC_MERGED:')
                  ? `FUNC:${fnName}`
                  : `FUNC_MERGED:${fnName}`;
                void handleSwitchFugrMember(nextKey);
              }}
            >
              {bundle.activeMemberKey.startsWith('FUNC_MERGED:') ? '已合并组内 F01' : '+ 合并组内 F01'}
            </button>
          )}
          <span style={{ fontSize: 11, color: 'var(--abap-text-3)' }}>
            共 {bundle.functions.length} 个函数 · {bundle.includes.length} 个包含
          </span>
          {bundle.loadingMember && <span className="abap-detective-chip-mono">加载成员中...</span>}
        </div>
      )}

      {/* Row 2: Single-Row Clean Navigation Bar */}
      <div className="abap-flow-subbar">
        <div className="abap-flow-unit-tabs">
          {drillHistory.length > 0 && (
            <button
              type="button"
              className="abap-diff-btn sm"
              onClick={handlePopDrillHistory}
              title="返回上一层调用方对象"
            >
              ← 返回 {drillHistory[drillHistory.length - 1].objectName}
            </button>
          )}
          <strong className="abap-flow-obj-title">
            {graph.objectType} {graph.objectName}
          </strong>
          {liveEnrich?.programTitle && (
            <span className="abap-flow-obj-desc" title={liveEnrich.programTitle}>
              {liveEnrich.programTitle}
            </span>
          )}
          {liveEnrich?.tcodes && liveEnrich.tcodes.length > 0 && (
            <span
              className="abap-detective-chip-mono"
              title={liveEnrich.tcodes.map((t) => (t.text ? `${t.tcode} · ${t.text}` : t.tcode)).join('\n')}
            >
              {liveEnrich.tcodes.slice(0, 2).map((t) => t.tcode).join(' / ')}
            </span>
          )}
          {graph.isDemo && <span className="abap-detective-badge demo">演示</span>}
          {loadingSource && <span className="abap-detective-chip-mono">加载中...</span>}

          <span className="abap-flow-divider" />

          <div className="abap-diff-segmented">
            {hasFlowLogic && (
              <>
                <button
                  type="button"
                  className={`abap-diff-seg-btn ${viewMode === 'macro' ? 'active' : ''}`}
                  onClick={() => {
                    setViewMode('macro');
                    setActiveUnitId('ALL');
                    setSelectedNodeId(null);
                    setDeclSelection(null);
                    setPan({ x: 0, y: 0 });
                  }}
                >
                  程序概览
                </button>
                <button
                  type="button"
                  className={`abap-diff-seg-btn ${viewMode === 'detail' ? 'active' : ''}`}
                  onClick={() => {
                    setViewMode('detail');
                    if (activeUnitId === 'ALL' && graph.units.length > 1) {
                      const firstBiz = graph.units.find((u) => u.category === 'business') ?? graph.units[0];
                      if (firstBiz) setActiveUnitId(firstBiz.id);
                    }
                    setSelectedNodeId(null);
                    setDeclSelection(null);
                    setPan({ x: 0, y: 0 });
                  }}
                >
                  模块流程
                </button>
                <button
                  type="button"
                  className={`abap-diff-seg-btn ${viewMode === 'funnel' ? 'active' : ''}`}
                  onClick={() => {
                    setViewMode('funnel');
                    setSelectedNodeId(null);
                    setDeclSelection(null);
                  }}
                >
                  漏单排查
                </button>
                <button
                  type="button"
                  className={`abap-diff-seg-btn ${viewMode === 'value_trace' ? 'active' : ''}`}
                  onClick={() => {
                    setViewMode('value_trace');
                    setSelectedNodeId(null);
                    setDeclSelection(null);
                  }}
                >
                  字段追踪
                </button>
              </>
            )}
            <button
              type="button"
              className={`abap-diff-seg-btn ${viewMode === 'upgrade' ? 'active' : ''}`}
              onClick={() => {
                setViewMode('upgrade');
                setSelectedNodeId(null);
                setDeclSelection(null);
              }}
              title="通用字段赋值拆解、自定义映射规则自动标黄与 Excel 导出"
            >
              改造评估
            </button>
            {selModel.totalControls > 0 && (
              <button
                type="button"
                className={`abap-diff-seg-btn ${viewMode === 'screen' ? 'active' : ''}`}
                onClick={() => {
                  setViewMode('screen');
                  setSelectedNodeId(null);
                  setDeclSelection(null);
                }}
              >
                选择屏幕
              </button>
            )}
            {dataModel.totalItems > 0 && (
              <button
                type="button"
                className={`abap-diff-seg-btn ${viewMode === 'datamodel' ? 'active' : ''}`}
                onClick={() => {
                  setViewMode('datamodel');
                  setSelectedNodeId(null);
                  setDeclSelection(null);
                }}
              >
                数据模型
              </button>
            )}
          </div>

          {(viewMode === 'macro' || viewMode === 'detail') && hasFlowLogic && (
            <>
              <CustomSelect
                searchable
                searchPlaceholder="搜索 FORM / METHOD 名或功能..."
                minTriggerWidth={185}
                maxTriggerWidth={255}
                menuMinWidth={320}
                options={unitPickerOptions}
                value={viewMode === 'macro' ? '__MACRO__' : activeUnitId}
                onChange={handleUnitSelectChange}
                title="快速切换到任意模块或返回程序概览"
              />

              {viewMode === 'detail' && activeUnitObj && (
                <button
                  type="button"
                  className="abap-diff-btn sm ghost"
                  onClick={() => {
                    setViewMode('macro');
                    setActiveUnitId('ALL');
                    setSelectedNodeId(null);
                    setPan({ x: 0, y: 0 });
                  }}
                >
                  ← 返回概览
                </button>
              )}

              <div className="abap-diff-segmented">
                <button
                  type="button"
                  className={`abap-diff-seg-btn ${coreOnly ? 'active' : ''}`}
                  onClick={() => {
                    setCoreOnly(true);
                    setSelectedNodeId(null);
                  }}
                >
                  核心业务
                </button>
                <button
                  type="button"
                  className={`abap-diff-seg-btn ${!coreOnly ? 'active' : ''}`}
                  onClick={() => {
                    setCoreOnly(false);
                    setSelectedNodeId(null);
                  }}
                >
                  全量
                </button>
              </div>

              <button
                type="button"
                className={`abap-diff-btn sm ${traceOpen || traceResult ? 'primary' : ''}`}
                onClick={() => setTraceOpen((v) => !v)}
              >
                模拟运行
              </button>

              <div className="abap-flow-lineage-bar">
                <input
                  type="text"
                  className="abap-diff-search"
                  style={{ width: 108, height: 26, paddingLeft: 8, fontSize: 11.5, fontFamily: 'var(--abap-mono)' }}
                  placeholder="字段追踪"
                  value={lineageQuery}
                  onChange={(e) => {
                    setLineageQuery(e.target.value.toUpperCase());
                    if (e.target.value.trim()) {
                      setSelectedNodeId(null);
                      setShowSourceDrawer(true);
                    }
                  }}
                />
                {lineageFieldOptions.length > 0 && (
                  <CustomSelect
                    minTriggerWidth={56}
                    menuMinWidth={160}
                    placeholder="字段"
                    options={lineageFieldOptions}
                    value={lineageFieldOptions.some((o) => o.value === lineageQuery.trim().toUpperCase()) ? lineageQuery.trim().toUpperCase() : ''}
                    onChange={(v) => {
                      if (v) {
                        setLineageQuery(v);
                        setSelectedNodeId(null);
                        setShowSourceDrawer(true);
                      }
                    }}
                  />
                )}
                {lineageQuery && (
                  <button
                    type="button"
                    className="abap-diff-btn sm ghost"
                    style={{ padding: '0 5px' }}
                    onClick={() => {
                      setLineageQuery('');
                      setInspectorFocusRange(null);
                    }}
                    title="清除字段高亮"
                  >
                    ×
                  </button>
                )}
              </div>
            </>
          )}
        </div>

        <div className="abap-flow-metrics">
          {graph.externalPerforms.length > 0 &&
            ((bundle?.kind === 'FUGR' && bundle.activeMemberKey.startsWith('FUNC:') && bundle.includes.some((i) => isLogicInclude(i))) ||
              (bundle?.kind === 'PROG' && bundle.activeScope !== '__MERGED__')) && (
              <button
                type="button"
                className="abap-flow-risk-pill warn"
                title={`发现 ${graph.externalPerforms.length} 个未展开外部子例程：${graph.externalPerforms.map((e) => e.formName).join(', ')}`}
                onClick={handleExpandExternalPerforms}
              >
                + 展开 {graph.externalPerforms.length} 个外部 FORM
              </button>
            )}
          <span className="abap-flow-stat">读表 {graph.stats.readTables}</span>
          {graph.stats.writeTables > 0 && (
            <span className="abap-flow-stat">写表 {graph.stats.writeTables}</span>
          )}
          <span className="abap-flow-stat">调用 {graph.stats.calls}</span>
          <span className={`abap-flow-stat ${graph.stats.throws > 0 ? 'err' : ''}`}>
            报错 {graph.stats.throws}
          </span>

          {graph.risks.slice(0, 2).map((rk) => (
            <button
              key={rk.id}
              type="button"
              className={`abap-flow-risk-pill ${rk.severity}`}
              title={rk.detail}
              onClick={() => {
                if (rk.unitId) {
                  setViewMode('detail');
                  setActiveUnitId(rk.unitId);
                }
                if (rk.nodeId) setSelectedNodeId(rk.nodeId);
                setShowSourceDrawer(true);
              }}
            >
              风险: {rk.title}
            </button>
          ))}

          <span className="abap-flow-divider" />

          <div className="abap-flow-zoom-group">
            <button
              type="button"
              className="abap-diff-btn sm ghost"
              onClick={() => setZoom((z) => Math.max(0.55, Number((z - 0.1).toFixed(2))))}
            >
              −
            </button>
            <span className="abap-flow-zoom-val">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              className="abap-diff-btn sm ghost"
              onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.1).toFixed(2))))}
            >
              +
            </button>
            <button
              type="button"
              className="abap-diff-btn sm ghost"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
                setSelectedNodeId(null);
              }}
            >
              复位
            </button>
          </div>

          <button
            type="button"
            className={`abap-diff-btn sm ${showSourceDrawer ? 'active' : ''}`}
            onClick={() => setShowSourceDrawer((v) => !v)}
          >
            源码
          </button>
        </div>
      </div>

      {loadError && (
        <div
          className="abap-biz-guard-banner"
          style={{ margin: '6px 12px 0', borderColor: 'rgba(220,38,38,0.35)', color: 'var(--abap-err, #dc2626)' }}
        >
          {loadError}
        </div>
      )}

      {/* Data-Driven Path Tracer Control Strip */}
      {traceOpen && (viewMode === 'macro' || viewMode === 'detail') && hasFlowLogic && (
        <div className="abap-flow-tracebar">
          <div className="abap-flow-tracebar-row">
            <div className="abap-flow-trace-inputs">
              {traceParamSpecs.length > 0 ? (
                traceParamSpecs.map((p) => {
                  const zhLabel = resolveTraceParamLabel(p);
                  return (
                    <label
                      key={p.name}
                      className="abap-flow-trace-field"
                      title={zhLabel ? `${p.name} · ${zhLabel}` : p.fieldRef || p.name}
                    >
                      <span className="abap-flow-trace-fname">{zhLabel || p.name}</span>
                      {p.kind === 'CHECKBOX' ? (
                        <input
                          type="checkbox"
                          checked={traceInputs[p.name] === 'X'}
                          onChange={(e) =>
                            setTraceInputs((prev) => ({ ...prev, [p.name]: e.target.checked ? 'X' : '' }))
                          }
                        />
                      ) : (
                        <input
                          type="text"
                          className="abap-diff-search"
                          style={{ width: p.kind === 'SELOPT' ? 116 : 84, height: 24, paddingLeft: 7, fontFamily: 'var(--abap-mono)', fontSize: 11.5 }}
                          placeholder={zhLabel ? p.name : ''}
                          value={traceInputs[p.name] ?? ''}
                          onChange={(e) =>
                            setTraceInputs((prev) => ({ ...prev, [p.name]: e.target.value.toUpperCase() }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleRunTrace();
                          }}
                        />
                      )}
                    </label>
                  );
                })
              ) : (
                <span style={{ fontSize: 11.5, color: 'var(--abap-text-3)' }}>
                  无入口参数，可直接运行
                </span>
              )}
            </div>

            <div className="abap-flow-trace-actions">
              {demoTraceScenarios.length > 0 && (
                <div className="abap-flow-trace-scenarios">
                  {demoTraceScenarios.map((sc) => (
                    <button
                      key={sc.id}
                      type="button"
                      className={`abap-biz-preset-chip ${traceScenarioId === sc.id ? 'active' : ''}`}
                      onClick={() => void handleRunTrace(sc.inputs, sc.id)}
                    >
                      {sc.label}
                    </button>
                  ))}
                </div>
              )}

              <button
                type="button"
                className="abap-diff-btn sm primary"
                disabled={traceRunning}
                onClick={() => void handleRunTrace()}
              >
                {traceRunning ? '运行中...' : '运行'}
              </button>

              {traceResult && (
                <button
                  type="button"
                  className="abap-diff-btn sm ghost"
                  onClick={() => {
                    setTraceResult(null);
                    setTraceError(null);
                  }}
                >
                  清除
                </button>
              )}
            </div>
          </div>

          {traceError && (
            <div style={{ fontSize: 11.5, color: 'var(--abap-err, #dc2626)' }}>{traceError}</div>
          )}

          {traceResult && activeTraceView && (
            <div className="abap-flow-trace-summary">
              <span className={`abap-flow-trace-pill st-${activeTraceView.outcome === 'blocked' ? 'blocked' : 'hit'}`}>
                {activeTraceView.outcome === 'blocked' ? '阻断' : '通过'}
              </span>
              <strong style={{ fontSize: 12 }}>
                {traceResult.loopIterations && traceResult.loopIterations.length > 1
                  ? activeTraceView.headline
                  : traceResult.headline}
              </strong>
              <span style={{ fontSize: 11, color: 'var(--abap-text-3)', fontFamily: 'var(--abap-mono)' }}>
                {traceResult.durationMs}ms
              </span>
              {activeTraceView.blockedUnitId && (
                <button
                  type="button"
                  className="abap-diff-btn sm"
                  onClick={() =>
                    handleJumpToTraceTarget(activeTraceView.blockedUnitId, activeTraceView.blockedNodeId)
                  }
                >
                  定位阻断点 →
                </button>
              )}
              {activeTraceView.steps.length > 0 && (
                <button
                  type="button"
                  className="abap-diff-btn sm ghost"
                  style={{ marginLeft: 'auto' }}
                  onClick={() => setTraceStepsExpanded((v) => !v)}
                >
                  {traceStepsExpanded ? `收起轨迹 (${activeTraceView.steps.length})` : `展开轨迹 (${activeTraceView.steps.length})`}
                </button>
              )}
            </div>
          )}

          {traceResult?.loopIterations && traceResult.loopIterations.length > 1 && (
            <div className="abap-flow-trace-iters">
              <span className="abap-flow-trace-iter-title">
                循环行 ({traceResult.loopIterations.length}/{traceResult.loopTotalRows ?? traceResult.loopIterations.length})
              </span>
              {traceResult.loopIterations.map((it) => {
                const isAct = it.rowIndex === traceIterIdx;
                return (
                  <button
                    key={it.rowIndex}
                    type="button"
                    className={`abap-flow-trace-iter-btn st-${it.outcome === 'blocked' ? 'blocked' : 'hit'} ${isAct ? 'active' : ''}`}
                    title={it.headline}
                    onClick={() => {
                      setTraceIterIdx(it.rowIndex);
                      if (it.blockedNodeId && viewMode === 'detail' && it.blockedUnitId === activeUnitId) {
                        setSelectedNodeId(it.blockedNodeId);
                      }
                    }}
                  >
                    <span className={`abap-biz-dot ${it.outcome === 'blocked' ? 'err' : 'ok'}`} />
                    <span>{it.label}</span>
                    {it.outcome === 'blocked' && it.blockedMessage && (
                      <span className="abap-flow-trace-iter-err">{it.blockedMessage.split(' (')[0]}</span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {traceResult && activeTraceView && traceStepsExpanded && activeTraceView.steps.length > 0 && (
            <div className="abap-flow-trace-steps">
              {activeTraceView.steps.map((st) => (
                <button
                  key={st.seq}
                  type="button"
                  className={`abap-flow-trace-step st-${st.status}`}
                  title={`${st.unitName || ''} L${st.line} · ${st.detail}`}
                  onClick={() => handleJumpToTraceTarget(st.unitId, st.nodeId)}
                >
                  <span className="abap-flow-trace-seq">{st.seq}</span>
                  <span>{st.title}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Split: Flow Canvas / Selection-Screen Simulator / Data Model Canvas + Synced Source Drawer */}
      <div ref={mainSplitRef} className="abap-flow-main">
        {viewMode === 'funnel' ? (
          <AbapMissingDocFunnelView
            serverName={sourceMeta.serverName || selectedServer}
            objectName={graph.objectName}
            sourceText={sourceText}
            isDemo={sourceMeta.isDemo}
            lineOrigins={lineOrigins}
            paramSpecs={traceParamSpecs}
            inputs={traceInputs}
            onChangeInputs={setTraceInputs}
            selectedLine={declSelection?.startLine ?? null}
            onSelectRange={(startLine, endLine, title, detail) => {
              setDeclSelection({ startLine, endLine, title, detail });
              if (!showSourceDrawer) setShowSourceDrawer(true);
            }}
            onOpenTable={onOpenTableInBusiness}
            textPool={activeTextPool}
            tableLabels={liveEnrich?.tableLabels}
          />
        ) : viewMode === 'value_trace' ? (
          <AbapFieldValueTraceView
            serverName={sourceMeta.serverName || selectedServer}
            objectName={graph.objectName}
            sourceText={sourceText}
            isDemo={sourceMeta.isDemo}
            lineOrigins={lineOrigins}
            inputs={traceInputs}
            initialField={valueTraceInitialField}
            selectedLine={declSelection?.startLine ?? null}
            onSelectRange={(startLine, endLine, title, detail) => {
              setDeclSelection({ startLine, endLine, title, detail });
              if (!showSourceDrawer) setShowSourceDrawer(true);
            }}
            onOpenTable={onOpenTableInBusiness}
            textPool={activeTextPool}
            tableLabels={liveEnrich?.tableLabels}
          />
        ) : viewMode === 'upgrade' ? (
          <AbapUpgradeAuditView
            serverName={sourceMeta.serverName || selectedServer}
            objectName={graph.objectName}
            sourceText={sourceText}
            isDemo={sourceMeta.isDemo}
            lineOrigins={lineOrigins}
            selectedLine={declSelection?.startLine ?? null}
            onSelectRange={(startLine, endLine, title, detail) => {
              setDeclSelection({ startLine, endLine, title, detail });
              if (!showSourceDrawer) setShowSourceDrawer(true);
            }}
            textPool={activeTextPool}
            tableLabels={liveEnrich?.tableLabels}
            aiProvider={activeLlmSelection?.provider}
            aiModel={activeLlmSelection?.model}
            onCopyPrompt={onCopyPrompt}
          />
        ) : viewMode === 'screen' ? (
          <AbapSelectionScreenPreview
            objectName={graph.objectName}
            model={selModel}
            selectedLine={declSelection?.startLine ?? null}
            textPoolMeta={
              !sourceMeta.isDemo
                ? {
                    loading: textPoolLoading,
                    resolvedFrom: activeTextPool?.resolvedFrom || activeTextPool?.programName,
                    language: activeTextPool?.language,
                    hasTexts: Boolean(
                      activeTextPool &&
                        (Object.keys(activeTextPool.selections).length > 0 ||
                          Object.keys(activeTextPool.symbols).length > 0 ||
                          Object.keys(activeTextPool.ddicLabels ?? {}).length > 0),
                    ),
                  }
                : null
            }
            onRefreshTexts={!sourceMeta.isDemo ? () => void fetchProgramTexts(true) : undefined}
            onSelectRange={(startLine, endLine, title, detail) => {
              setDeclSelection({ startLine, endLine, title, detail });
              if (!showSourceDrawer) setShowSourceDrawer(true);
            }}
            onCopyMarkdown={async (md, label) => {
              try {
                await navigator.clipboard.writeText(md);
                flashToast(`已复制 ${label}`);
              } catch {
                onCopyPrompt?.(md, label);
              }
            }}
          />
        ) : viewMode === 'datamodel' ? (
          <AbapDataModelCanvas
            objectName={graph.objectName}
            model={dataModel}
            selectedLine={declSelection?.startLine ?? null}
            onSelectRange={(startLine, endLine, title, detail) => {
              setDeclSelection({ startLine, endLine, title, detail });
              if (!showSourceDrawer) setShowSourceDrawer(true);
            }}
            onOpenTable={
              onOpenTableInBusiness
                ? (tbl) => onOpenTableInBusiness(tbl, sourceMeta.serverName || selectedServer)
                : undefined
            }
            onCopyMarkdown={async (md, label) => {
              try {
                await navigator.clipboard.writeText(md);
                flashToast(`已复制 ${label}`);
              } catch {
                onCopyPrompt?.(md, label);
              }
            }}
          />
        ) : (
        <div
          className={`abap-flow-viewport ${dragging ? 'dragging' : ''}`}
          onMouseDown={handleCanvasMouseDown}
          onMouseMove={handleCanvasMouseMove}
          onMouseUp={handleCanvasMouseUp}
          onMouseLeave={handleCanvasMouseUp}
          onWheel={handleCanvasWheel}
          onClick={() => {
            setSelectedNodeId(null);
            setInspectorFocusRange(null);
          }}
        >
          <div
            className="abap-flow-stage"
            style={{
              width: layout.width,
              height: layout.height,
              transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
              transformOrigin: '0 0',
            }}
          >
            {layout.lanes.map((lane) => (
              <div
                key={lane.id}
                className={`abap-flow-lane lane-${lane.id}`}
                style={{
                  left: lane.x - 10,
                  top: 12,
                  width: lane.width + 20,
                  height: layout.height - 24,
                }}
              >
                <div className="abap-flow-lane-head">
                  <span>{lane.title}</span>
                  <span className="abap-flow-lane-cnt">{lane.count}</span>
                </div>
              </div>
            ))}

            <svg
              className="abap-flow-svg"
              width={layout.width}
              height={layout.height}
              viewBox={`0 0 ${layout.width} ${layout.height}`}
            >
              <defs>
                {(Object.entries(EDGE_COLORS) as Array<[AbapFlowEdge['kind'], string]>).map(
                  ([k, color]) => (
                    <marker
                      key={k}
                      id={`flow-arr-${k}`}
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 1 L 10 5 L 0 9 z" fill={color} />
                    </marker>
                  ),
                )}
                <marker id="flow-arr-trace-hit" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#16a34a" />
                </marker>
                <marker id="flow-arr-trace-blocked" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#dc2626" />
                </marker>
                <marker id="flow-arr-trace-sim" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#7c3aed" />
                </marker>
              </defs>

              {layout.edges.map((e) => {
                const isAct = activeEdgeIds ? activeEdgeIds.has(e.id) : false;
                const isDimBySel = Boolean(activeEdgeIds && !isAct);
                let strokeColor = EDGE_COLORS[e.kind] || '#64748b';
                let markerId = `flow-arr-${e.kind}`;
                let strokeW = isAct ? 2.4 : 1.4;
                let opacity = isDimBySel ? 0.14 : isAct ? 1 : 0.65;
                let dashed = e.kind === 'error' || e.kind === 'branch_false';

                if (traceResult) {
                  const fromNode = layoutNodeMap.get(e.from);
                  const toNode = layoutNodeMap.get(e.to);
                  const ft = fromNode ? resolveNodeTrace(fromNode) : null;
                  const tt = toNode ? resolveNodeTrace(toNode) : null;
                  const bothLive = Boolean(ft && tt && ft.status !== 'skipped' && tt.status !== 'skipped');
                  if (bothLive && !isDimBySel) {
                    if (tt!.status === 'blocked' || e.kind === 'error') {
                      strokeColor = '#dc2626';
                      markerId = 'flow-arr-trace-blocked';
                      strokeW = 2.6;
                      dashed = false;
                    } else if (tt!.status === 'simulated' || ft!.status === 'simulated') {
                      strokeColor = '#7c3aed';
                      markerId = 'flow-arr-trace-sim';
                      strokeW = 2.2;
                      dashed = false;
                    } else {
                      strokeColor = '#16a34a';
                      markerId = 'flow-arr-trace-hit';
                      strokeW = 2.4;
                      dashed = false;
                    }
                    opacity = 1;
                  } else {
                    opacity = 0.12;
                  }
                }

                return (
                  <g key={e.id} style={{ opacity }}>
                    <path
                      d={e.path}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={strokeW}
                      strokeDasharray={dashed ? '5 3' : undefined}
                      markerEnd={`url(#${markerId})`}
                    />
                    {e.label && (
                      <text x={e.labelX} y={e.labelY} fontSize="10" fontWeight="600" fill={strokeColor}>
                        {e.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>

            {layout.nodes.map(renderNodeCard)}
          </div>
        </div>
        )}

        {/* Right Synced Windowed ABAP Source Drawer */}
        {showSourceDrawer && (
          <>
            <div
              className={`abap-flow-resizer ${resizingDrawer ? 'active' : ''}`}
              role="separator"
              aria-orientation="vertical"
              title="左右拖动调整源码宽度，双击恢复默认"
              onMouseDown={handleDrawerResizeStart}
              onDoubleClick={handleDrawerWidthReset}
            />
            <div ref={drawerElRef} className="abap-flow-drawer" style={{ width: drawerWidth }}>
            <div className="abap-flow-drawer-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                <strong style={{ fontFamily: 'var(--abap-mono)', fontSize: 12 }}>
                  {selectedOriginFile || graph.objectName}
                </strong>
                <span className="abap-detective-chip-mono">{graph.totalLines} 行</span>
                {(inspectorFocusRange || selectedNode || declSelection) && (
                  <span className="abap-detective-parsed-pill">
                    L
                    {inspectorFocusRange
                      ? (lineOrigins?.[inspectorFocusRange.startLine - 1]?.originalLine ??
                        inspectorFocusRange.startLine)
                      : selectedNode
                        ? (lineOrigins?.[selectedNode.startLine - 1]?.originalLine ?? selectedNode.startLine)
                        : declSelection!.startLine}
                  </span>
                )}
              </div>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                {(selectedNode || lineageResult || declSelection || overviewAi || graph.queries.length > 0 || graph.calls.length > 0 || graph.errors.length > 0) && (
                  <button
                    type="button"
                    className="abap-diff-btn sm ghost"
                    onClick={() => setInspectorCollapsed((v) => !v)}
                    title={inspectorCollapsed ? '展开上方明细区' : '收起上方明细区，放大源码视图'}
                  >
                    {inspectorCollapsed ? '展开明细' : '收起明细'}
                  </button>
                )}
                <button
                  type="button"
                  className="abap-diff-btn sm ghost"
                  onClick={() => setShowSourceDrawer(false)}
                >
                  ✕
                </button>
              </div>
            </div>

            {inspectorCollapsed ? (
              selectedNode && (
                <div className="abap-flow-inspector-slim" onClick={() => setInspectorCollapsed(false)}>
                  <strong style={{ fontSize: 11.5 }}>{selectedNode.title}</strong>
                  <span className="abap-flow-slim-stats">
                    {[
                      selectedNode.queryDetails?.length ? `取数 ${selectedNode.queryDetails.length}` : '',
                      selectedNode.callDetails?.length ? `接口 ${selectedNode.callDetails.length}` : '',
                      selectedNode.writeDetails?.length ? `写库 ${selectedNode.writeDetails.length}` : '',
                      selectedNode.errorDetails?.length ? `报错 ${selectedNode.errorDetails.length}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ') || '点击展开明细'}
                  </span>
                </div>
              )
            ) : selectedNode ? (
              <div
                className={`abap-flow-inspector kind-${selectedNode.kind}`}
                style={{ maxHeight: inspectorHeight }}
              >
                {(() => {
                  const aiTarget = getAiTargetForNode(selectedNode);
                  const nodeAiKey = computeAiCacheKey(aiTarget.scope, aiTarget.targetName, aiTarget.codeSlice);
                  const nodeAi = aiExplainCache[nodeAiKey]?.result ?? null;
                  const isRunningThis = aiExplainRunningKey === nodeAiKey;
                  const fromCache = aiHitCacheKey === nodeAiKey;
                  const detailTabs = [
                    selectedNode.queryDetails?.length
                      ? { key: 'queries', label: `取数 ${selectedNode.queryDetails.length}`, tone: '' }
                      : null,
                    selectedNode.interfaceParams?.length
                      ? { key: 'params', label: `参数 ${selectedNode.interfaceParams.length}`, tone: '' }
                      : null,
                    selectedNode.callDetails?.length
                      ? { key: 'calls', label: `接口 ${selectedNode.callDetails.length}`, tone: '' }
                      : null,
                    selectedNode.writeDetails?.length
                      ? { key: 'writes', label: `写库 ${selectedNode.writeDetails.length}`, tone: '' }
                      : null,
                    selectedNode.errorDetails?.length
                      ? { key: 'errors', label: `报错 ${selectedNode.errorDetails.length}`, tone: 'err' }
                      : null,
                    selectedNode.externalPerforms?.length
                      ? { key: 'extPerforms', label: `外部 FORM ${selectedNode.externalPerforms.length}`, tone: 'warn' }
                      : null,
                  ].filter((x): x is { key: string; label: string; tone: string } => Boolean(x));

                  return (
                    <>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                        <strong style={{ fontSize: 12 }}>{selectedNode.title}</strong>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          <button
                            type="button"
                            className={`abap-flow-inline-act ${nodeAi ? 'active' : ''}`}
                            disabled={isRunningThis}
                            title="只发送当前选中模块/片段的精简代码给 DSH 模型，极省 Token"
                            onClick={() => void runAiExplain(aiTarget, Boolean(nodeAi))}
                          >
                            {isRunningThis ? '解读中...' : nodeAi ? '重析' : 'AI 解读'}
                          </button>
                          {selectedNode.badge && (
                            <span className={`abap-flow-node-badge kind-${selectedNode.kind}`}>
                              {selectedNode.badge}
                            </span>
                          )}
                        </div>
                      </div>
                      {aiExplainError && (
                        <div className="abap-flow-ai-err" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          <span>{aiExplainError}</span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            {isNonDshRuntime && (
                              <button
                                type="button"
                                className="abap-diff-btn sm"
                                onClick={() => void openLlmConfigModal()}
                              >
                                模型设置
                              </button>
                            )}
                            {lastAiExplainReq && (
                              <button
                                type="button"
                                className="abap-diff-btn sm ghost"
                                onClick={() => {
                                  const p = buildCompactAiExplainPrompts({
                                    scope: lastAiExplainReq.scope,
                                    objectName: graph.objectName,
                                    objectType: graph.objectType,
                                    targetName: lastAiExplainReq.targetName,
                                    codeSlice: lastAiExplainReq.codeSlice,
                                    glossary: buildAiGlossary(lastAiExplainReq.tables, lastAiExplainReq.functions),
                                  });
                                  void navigator.clipboard?.writeText(p.user);
                                  flashToast(`已复制精简片段 (~${p.estimatedPromptTokens} tok)`);
                                }}
                              >
                                复制精简片段
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                      {nodeAi && (
                        <div className="abap-flow-ai-card">
                          <div className="abap-flow-ai-head">
                            <span className="abap-flow-ai-tag">AI 解读</span>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                              <span className="abap-flow-ai-meta">
                                {nodeAi.model}
                                {' · '}
                                {fromCache
                                  ? '命中缓存 0 tok'
                                  : `${nodeAi.usage?.totalTokens ?? nodeAi.usage?.estimatedPromptTokens ?? '-'} tok`}
                              </span>
                              <button
                                type="button"
                                className="abap-flow-inline-act"
                                title="清除此条 AI 缓存"
                                onClick={() => deleteAiCacheEntry(nodeAiKey)}
                              >
                                ×
                              </button>
                            </div>
                          </div>
                          <div className="abap-flow-ai-purpose">{nodeAi.purpose}</div>
                          {nodeAi.steps.length > 0 && (
                            <ol className="abap-flow-ai-steps">
                              {nodeAi.steps.map((s, si) => (
                                <li key={si}>{s}</li>
                              ))}
                            </ol>
                          )}
                          {nodeAi.gotcha && (
                            <div className="abap-flow-ai-gotcha">注意：{nodeAi.gotcha}</div>
                          )}
                        </div>
                      )}
                      {selectedNode.subtitle && (
                        <div style={{ fontSize: 11.5, color: 'var(--abap-text-2)' }}>
                          {selectedNode.subtitle}
                        </div>
                      )}
                      {selectedNode.riskHint && (
                        <div style={{ fontSize: 11, color: 'var(--abap-warn, #d97706)', fontWeight: 600 }}>
                          {selectedNode.riskHint}
                        </div>
                      )}
                      {detailTabs.length > 0 && (
                        <div className="abap-flow-detail-tabbar">
                          <div className="abap-flow-overview-tabs">
                            {detailTabs.map((tb) => (
                              <button
                                key={tb.key}
                                type="button"
                                className={`abap-flow-ov-tab ${tb.tone} ${activeDetailTab === tb.key ? 'active' : ''}`}
                                onClick={() => toggleDetailTab(tb.key)}
                                title={activeDetailTab === tb.key ? '再次点击收起' : `查看 ${tb.label}`}
                              >
                                {tb.label}
                              </button>
                            ))}
                          </div>
                          {activeDetailTab === 'queries' && selectedNode.queryDetails && selectedNode.queryDetails.length > 0 && (
                            <button
                              type="button"
                              className="abap-flow-inline-act"
                              onClick={() => {
                                void (async () => {
                                  try {
                                    await navigator.clipboard.writeText(
                                      formatQueriesAsMarkdownTable(
                                        `${graph.objectName} · ${selectedNode.title}`,
                                        selectedNode.queryDetails!,
                                      ),
                                    );
                                    flashToast('已复制取数表');
                                  } catch {
                                    // ignore clipboard error
                                  }
                                })();
                              }}
                            >
                              复制取数表
                            </button>
                          )}
                          {activeDetailTab === 'extPerforms' &&
                            ((bundle?.kind === 'FUGR' && bundle.activeMemberKey.startsWith('FUNC:')) ||
                              (bundle?.kind === 'PROG' && bundle.activeScope !== '__MERGED__')) && (
                              <button
                                type="button"
                                className="abap-flow-inline-act"
                                onClick={() => void handleExpandExternalPerforms()}
                              >
                                + 合并 F01
                              </button>
                            )}
                        </div>
                      )}
                    </>
                  );
                })()}
                {activeDetailTab === 'queries' && selectedNode.queryDetails && selectedNode.queryDetails.length > 0 && (() => {
                  const qList: AbapTableQueryDetail[] = selectedNode.queryDetails;
                  const showTableTag = selectedNode.kind !== 'table_read';
                  return (
                    <div className="abap-flow-qdet-list" style={{ marginTop: 2 }}>
                        {qList.map((q) => {
                          const dispLine = lineOrigins?.[q.startLine - 1]?.originalLine ?? q.startLine;
                          const isFocused = inspectorFocusRange?.startLine === q.startLine;
                          const resolvedTblLbl = liveEnrich?.tableLabels?.[q.table] || q.tableLabel;
                          return (
                            <div
                              key={q.id}
                              className={`abap-flow-qdet-item ${isFocused ? 'active' : ''}`}
                              onClick={() =>
                                setInspectorFocusRange({ startLine: q.startLine, endLine: q.endLine })
                              }
                            >
                              <div className="abap-flow-qdet-top">
                                {showTableTag && (
                                  <span className="abap-flow-qdet-tbl" title={resolvedTblLbl}>
                                    {q.table}
                                  </span>
                                )}
                                <span className="abap-detective-chip-mono">L{dispLine}</span>
                                <span className={`abap-flow-node-badge purpose-${q.purposeKind}`}>
                                  {q.purposeLabel}
                                </span>
                                <span className="abap-flow-qdet-mode">
                                  {q.mode === 'SINGLE'
                                    ? '单条'
                                    : q.mode === 'JOIN'
                                      ? `JOIN ${q.joinedTables.join('+')}`
                                      : q.mode === 'FAE'
                                        ? `FAE ${q.forAllEntries || ''}`
                                        : '批量'}
                                </span>
                              </div>
                              <div className="abap-flow-qdet-row">
                                <span className="abap-flow-qdet-k">取数</span>
                                <span className="abap-flow-qdet-v mono">
                                  {q.fieldsSummary}
                                  {q.intoTarget ? (
                                    <>
                                      {' → '}
                                      <button
                                        type="button"
                                        className="abap-flow-inline-act"
                                        style={{ fontFamily: 'var(--abap-mono)' }}
                                        title={`追踪 ${q.intoTarget} 全链路`}
                                        onClick={(ev) => {
                                          ev.stopPropagation();
                                          setLineageQuery(q.intoTarget!.split(',')[0].trim());
                                          setSelectedNodeId(null);
                                        }}
                                      >
                                        {q.intoTarget}
                                      </button>
                                    </>
                                  ) : null}
                                </span>
                              </div>
                              {q.whereClause && (
                                <div className="abap-flow-qdet-row">
                                  <span className="abap-flow-qdet-k">条件</span>
                                  <span className="abap-flow-qdet-v mono">{q.whereClause}</span>
                                </div>
                              )}
                              <div className="abap-flow-qdet-row">
                                <span className="abap-flow-qdet-k">目的</span>
                                <span className="abap-flow-qdet-v">{q.purposeReason}</span>
                              </div>
                              {q.usages.length > 0 && (
                                <div className="abap-flow-qdet-usages">
                                  <span className="abap-flow-qdet-k">去向</span>
                                  <div className="abap-flow-qdet-chips">
                                    {q.usages.map((u, uIdx) => {
                                      const uDispLine = lineOrigins?.[u.line - 1]?.originalLine ?? u.line;
                                      return (
                                        <button
                                          key={`${q.id}-u-${uIdx}`}
                                          type="button"
                                          className={`abap-flow-qdet-chip u-${u.kind}`}
                                          onClick={(ev) => {
                                            ev.stopPropagation();
                                            setInspectorFocusRange({ startLine: u.line, endLine: u.line });
                                          }}
                                          title={`定位到 L${uDispLine}`}
                                        >
                                          L{uDispLine} {u.summary}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                    </div>
                  );
                })()}
                {activeDetailTab === 'params' && selectedNode.interfaceParams && selectedNode.interfaceParams.length > 0 && (
                  <div className="abap-flow-qdet-list" style={{ marginTop: 2 }}>
                      {selectedNode.interfaceParams.map((ip) => (
                        <div
                          key={`${ip.direction}-${ip.name}`}
                          className="abap-flow-qdet-item"
                          onClick={() => setInspectorFocusRange({ startLine: ip.line, endLine: ip.line })}
                        >
                          <div className="abap-flow-qdet-top">
                            <span className="abap-flow-qdet-tbl">{ip.name}</span>
                            <span className="abap-detective-chip-mono">{ip.direction}</span>
                            {ip.typeName && <span className="abap-flow-qdet-mode">{ip.typeName}</span>}
                            <button
                              type="button"
                              className="abap-flow-inline-act"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                setLineageQuery(ip.name);
                                setSelectedNodeId(null);
                              }}
                            >
                              追踪
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>
                )}
                {activeDetailTab === 'calls' && selectedNode.callDetails && selectedNode.callDetails.length > 0 && (
                  <div className="abap-flow-qdet-list" style={{ marginTop: 2 }}>
                      {selectedNode.callDetails.map((c: AbapCallDetail) => {
                        const dispLine = lineOrigins?.[c.startLine - 1]?.originalLine ?? c.startLine;
                        const isFocused = inspectorFocusRange?.startLine === c.startLine;
                        return (
                          <div
                            key={c.id}
                            className={`abap-flow-qdet-item ${isFocused ? 'active' : ''}`}
                            onClick={() =>
                              setInspectorFocusRange({ startLine: c.startLine, endLine: c.endLine })
                            }
                          >
                            <div className="abap-flow-qdet-top">
                              <span className="abap-flow-qdet-tbl">{c.targetName}</span>
                              <span className="abap-detective-chip-mono">L{dispLine}</span>
                              {c.destination && (
                                <span className="abap-flow-node-badge purpose-interface_payload">
                                  RFC:{c.destination}
                                </span>
                              )}
                              <span
                                className={`abap-flow-node-badge ${c.hasErrorCheck ? 'purpose-enrichment' : 'purpose-validation'}`}
                              >
                                {c.errorHandling}
                              </span>
                              {!sourceMeta.isDemo && !/^BAPI_TRANSACTION_/i.test(c.targetName) && (
                                <button
                                  type="button"
                                  className="abap-flow-inline-act"
                                  style={{ marginLeft: 'auto' }}
                                  onClick={(ev) => {
                                    ev.stopPropagation();
                                    void handleDrillIntoFunction(c.targetName);
                                  }}
                                >
                                  查看源码 →
                                </button>
                              )}
                            </div>
                            {c.exporting.length > 0 && (
                              <div className="abap-flow-qdet-row">
                                <span className="abap-flow-qdet-k">传入</span>
                                <span className="abap-flow-qdet-v mono">
                                  {c.exporting.map((b) => `${b.param}=${b.value}`).join(', ')}
                                </span>
                              </div>
                            )}
                            {c.tables.length > 0 && (
                              <div className="abap-flow-qdet-row">
                                <span className="abap-flow-qdet-k">表参</span>
                                <span className="abap-flow-qdet-v mono">
                                  {c.tables.map((b) => `${b.param}=${b.value}`).join(', ')}
                                </span>
                              </div>
                            )}
                            {c.importing.length > 0 && (
                              <div className="abap-flow-qdet-row">
                                <span className="abap-flow-qdet-k">回传</span>
                                <span className="abap-flow-qdet-v mono">
                                  {c.importing.map((b) => `${b.param}=${b.value}`).join(', ')}
                                </span>
                              </div>
                            )}
                            {c.changing.length > 0 && (
                              <div className="abap-flow-qdet-row">
                                <span className="abap-flow-qdet-k">变更</span>
                                <span className="abap-flow-qdet-v mono">
                                  {c.changing.map((b) => `${b.param}=${b.value}`).join(', ')}
                                </span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                  </div>
                )}
                {activeDetailTab === 'writes' && selectedNode.writeDetails && selectedNode.writeDetails.length > 0 && (
                  <div className="abap-flow-qdet-list" style={{ marginTop: 2 }}>
                      {selectedNode.writeDetails.map((w: AbapWriteDetail) => {
                        const dispLine = lineOrigins?.[w.startLine - 1]?.originalLine ?? w.startLine;
                        return (
                          <div
                            key={w.id}
                            className="abap-flow-qdet-item"
                            onClick={() => setInspectorFocusRange({ startLine: w.startLine, endLine: w.endLine })}
                          >
                            <div className="abap-flow-qdet-top">
                              <span className="abap-flow-qdet-tbl">{w.op} {w.table}</span>
                              <span className="abap-detective-chip-mono">L{dispLine}</span>
                              <span className={`abap-flow-node-badge ${w.hasCommitAfter ? 'purpose-enrichment' : 'purpose-validation'}`}>
                                {w.hasCommitAfter ? '含 COMMIT' : '未见 COMMIT'}
                              </span>
                            </div>
                            {w.sourceVar && (
                              <div className="abap-flow-qdet-row">
                                <span className="abap-flow-qdet-k">来源</span>
                                <span className="abap-flow-qdet-v mono">FROM {w.sourceVar}</span>
                              </div>
                            )}
                            {w.setClause && (
                              <div className="abap-flow-qdet-row">
                                <span className="abap-flow-qdet-k">更新</span>
                                <span className="abap-flow-qdet-v mono">SET {w.setClause}</span>
                              </div>
                            )}
                            {w.whereClause && (
                              <div className="abap-flow-qdet-row">
                                <span className="abap-flow-qdet-k">条件</span>
                                <span className="abap-flow-qdet-v mono">{w.whereClause}</span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                  </div>
                )}
                {activeDetailTab === 'errors' && selectedNode.errorDetails && selectedNode.errorDetails.length > 0 && (
                  <div className="abap-flow-qdet-list" style={{ marginTop: 2 }}>
                      {selectedNode.errorDetails.map((er: AbapErrorExitDetail) => {
                        const dispLine = lineOrigins?.[er.startLine - 1]?.originalLine ?? er.startLine;
                        const resolvedSym = er.textSymbolId ? liveEnrich?.textSymbols?.[er.textSymbolId] : undefined;
                        return (
                          <div
                            key={er.id}
                            className="abap-flow-qdet-item"
                            onClick={() => setInspectorFocusRange({ startLine: er.startLine, endLine: er.endLine })}
                          >
                            <div className="abap-flow-qdet-top">
                              <span className="abap-flow-qdet-tbl">{er.code}</span>
                              <span className="abap-detective-chip-mono">L{dispLine}</span>
                              <span className="abap-flow-node-badge purpose-validation">
                                {er.kind === 'SOFT_RETURN' ? '接口软报错' : er.kind === 'EXCEPTION' ? '类异常' : '阻断消息'}
                              </span>
                            </div>
                            {er.triggerCondition && (
                              <div className="abap-flow-qdet-row">
                                <span className="abap-flow-qdet-k">触发</span>
                                <span className="abap-flow-qdet-v mono">{er.triggerCondition}</span>
                              </div>
                            )}
                            <div className="abap-flow-qdet-row">
                              <span className="abap-flow-qdet-k">说明</span>
                              <span className="abap-flow-qdet-v">
                                {resolvedSym ? `${resolvedSym}（${er.detail}）` : er.detail}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
                {activeDetailTab === 'extPerforms' && selectedNode.externalPerforms && selectedNode.externalPerforms.length > 0 && (
                  <div className="abap-flow-qdet-chips" style={{ marginTop: 2 }}>
                    {selectedNode.externalPerforms.map((ep) => (
                      <button
                        key={`${ep.formName}-${ep.line}`}
                        type="button"
                        className="abap-flow-qdet-chip u-call"
                        onClick={() => setInspectorFocusRange({ startLine: ep.line, endLine: ep.line })}
                      >
                        L{ep.line} PERFORM {ep.formName}
                      </button>
                    ))}
                  </div>
                )}
                {(() => {
                  const selTrace = resolveNodeTrace(selectedNode);
                  const d = selTrace?.detail;
                  if (!selTrace) return null;
                  const sampleCols = d?.sampleRows?.[0] ? Object.keys(d.sampleRows[0]).slice(0, 6) : [];
                  return (
                    <div className="abap-flow-trace-inspect">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span className={`abap-flow-trace-pill st-${selTrace.status}`}>
                          {selTrace.badgeText || selTrace.status}
                        </span>
                        {d?.detail && (
                          <span style={{ fontSize: 11.5, color: 'var(--abap-text-2)' }}>{d.detail}</span>
                        )}
                      </div>
                      {d?.sql && (
                        <code className="abap-flow-trace-sql">{d.sql}</code>
                      )}
                      {d?.sampleRows && d.sampleRows.length > 0 && sampleCols.length > 0 && (
                        <div className="abap-flow-trace-tbl-wrap">
                          <table className="abap-flow-trace-tbl">
                            <thead>
                              <tr>
                                {sampleCols.map((col) => (
                                  <th key={col}>{col}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {d.sampleRows.map((row, rIdx) => (
                                <tr key={rIdx}>
                                  {sampleCols.map((col) => (
                                    <td key={col}>{String(row[col] ?? '')}</td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                      {d?.variablesSnapshot && Object.keys(d.variablesSnapshot).length > 0 && (
                        <div className="abap-flow-trace-vars">
                          {Object.entries(d.variablesSnapshot)
                            .slice(0, 8)
                            .map(([k, v]) => (
                              <span key={k} className="abap-detective-chip-mono">
                                {k}={v}
                              </span>
                            ))}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            ) : lineageResult ? (
              <div className="abap-flow-inspector" style={{ maxHeight: inspectorHeight }}>
                <div className="abap-flow-qdet-head">
                  <span>
                    字段追踪 · <code style={{ fontFamily: 'var(--abap-mono)' }}>{lineageResult.field}</code> ({lineageResult.steps.length} 处)
                  </span>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <button
                      type="button"
                      className="abap-flow-inline-act"
                      onClick={() => {
                        setValueTraceInitialField(lineageResult.field);
                        setViewMode('value_trace');
                        setSelectedNodeId(null);
                        setDeclSelection(null);
                      }}
                    >
                      实值溯源 →
                    </button>
                    <button
                      type="button"
                      className="abap-flow-inline-act"
                      onClick={() => {
                        setLineageQuery('');
                        setInspectorFocusRange(null);
                      }}
                    >
                      清除
                    </button>
                  </div>
                </div>
                {lineageResult.steps.length === 0 ? (
                  <div style={{ fontSize: 11.5, color: 'var(--abap-text-3)', marginTop: 4 }}>
                    未在当前源码中检索到 {lineageResult.field}
                  </div>
                ) : (
                  <div className="abap-flow-qdet-list" style={{ marginTop: 6 }}>
                    {lineageResult.steps.map((st, idx) => {
                      const dispLine = lineOrigins?.[st.line - 1]?.originalLine ?? st.line;
                      const isFocused = inspectorFocusRange?.startLine === st.line;
                      return (
                        <div
                          key={`lin-${st.line}-${idx}`}
                          className={`abap-flow-qdet-item ${isFocused ? 'active' : ''}`}
                          onClick={() => setInspectorFocusRange({ startLine: st.line, endLine: st.line })}
                        >
                          <div className="abap-flow-qdet-top">
                            <span className="abap-detective-chip-mono">L{dispLine}</span>
                            <span
                              className={`abap-flow-node-badge ${
                                st.stage === 'source'
                                  ? 'purpose-driver_loop'
                                  : st.stage === 'output'
                                    ? 'purpose-interface_payload'
                                    : st.stage === 'error'
                                      ? 'purpose-validation'
                                      : 'purpose-enrichment'
                              }`}
                            >
                              {st.stageLabel}
                            </span>
                            {st.unitName && <span className="abap-flow-qdet-mode">{st.unitName}</span>}
                          </div>
                          <div className="abap-flow-qdet-v mono">{st.summary}</div>
                        </div>
                      );
                    })}
                  </div>
                )}
                {lineageResult.suggestedNextFields.length > 0 && (
                  <div className="abap-flow-qdet-usages" style={{ marginTop: 6 }}>
                    <span className="abap-flow-qdet-k">关联</span>
                    <div className="abap-flow-qdet-chips">
                      {lineageResult.suggestedNextFields.map((nf) => (
                        <button
                          key={nf}
                          type="button"
                          className="abap-flow-qdet-chip"
                          onClick={() => setLineageQuery(nf)}
                        >
                          {nf}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : declSelection ? (
              <div className="abap-flow-inspector">
                <strong style={{ fontSize: 12 }}>{declSelection.title}</strong>
                {declSelection.detail && (
                  <div style={{ fontSize: 11.5, color: 'var(--abap-text-2)' }}>{declSelection.detail}</div>
                )}
              </div>
            ) : (overviewAi || aiExplainError || graph.queries.length > 0 || graph.calls.length > 0 || graph.errors.length > 0 || graph.hardcodes.length > 0 || graph.risks.length > 0) ? (
              <div className="abap-flow-inspector" style={{ maxHeight: inspectorHeight }}>
                {aiExplainError && (
                  <div className="abap-flow-ai-err" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <span>{aiExplainError}</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      {isNonDshRuntime && (
                        <button
                          type="button"
                          className="abap-diff-btn sm"
                          onClick={() => void openLlmConfigModal()}
                        >
                          模型设置
                        </button>
                      )}
                      {lastAiExplainReq && (
                        <button
                          type="button"
                          className="abap-diff-btn sm ghost"
                          onClick={() => {
                            const p = buildCompactAiExplainPrompts({
                              scope: lastAiExplainReq.scope,
                              objectName: graph.objectName,
                              objectType: graph.objectType,
                              targetName: lastAiExplainReq.targetName,
                              codeSlice: lastAiExplainReq.codeSlice,
                              glossary: buildAiGlossary(lastAiExplainReq.tables, lastAiExplainReq.functions),
                            });
                            void navigator.clipboard?.writeText(p.user);
                            flashToast(`已复制精简片段 (~${p.estimatedPromptTokens} tok)`);
                          }}
                        >
                          复制精简片段
                        </button>
                      )}
                    </div>
                  </div>
                )}
                {overviewAi && (
                  <div className="abap-flow-ai-card" style={{ marginBottom: 6 }}>
                    <div className="abap-flow-ai-head">
                      <span className="abap-flow-ai-tag">程序 AI 概览</span>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <span className="abap-flow-ai-meta">
                          {overviewAi.model}
                          {' · '}
                          {aiHitCacheKey === overviewAiKey
                            ? '命中缓存 0 tok'
                            : `${overviewAi.usage?.totalTokens ?? overviewAi.usage?.estimatedPromptTokens ?? '-'} tok`}
                        </span>
                        <button
                          type="button"
                          className="abap-flow-inline-act"
                          title="清除程序 AI 概览缓存"
                          onClick={() => deleteAiCacheEntry(overviewAiKey)}
                        >
                          ×
                        </button>
                      </div>
                    </div>
                    <div className="abap-flow-ai-purpose">{overviewAi.purpose}</div>
                    {overviewAi.steps.length > 0 && (
                      <ol className="abap-flow-ai-steps">
                        {overviewAi.steps.map((s, si) => (
                          <li key={si}>{s}</li>
                        ))}
                      </ol>
                    )}
                    {overviewAi.gotcha && (
                      <div className="abap-flow-ai-gotcha">注意：{overviewAi.gotcha}</div>
                    )}
                  </div>
                )}
                <div className="abap-flow-overview-tabs">
                  <button
                    type="button"
                    className={`abap-flow-ov-tab ${drawerOverviewTab === 'queries' ? 'active' : ''}`}
                    onClick={() => setDrawerOverviewTab((t) => (t === 'queries' ? null : 'queries'))}
                  >
                    取数 {graph.queries.length}
                  </button>
                  <button
                    type="button"
                    className={`abap-flow-ov-tab ${drawerOverviewTab === 'calls' ? 'active' : ''}`}
                    onClick={() => setDrawerOverviewTab((t) => (t === 'calls' ? null : 'calls'))}
                  >
                    接口/写库 {graph.calls.length + graph.writes.length}
                  </button>
                  <button
                    type="button"
                    className={`abap-flow-ov-tab ${drawerOverviewTab === 'errors' ? 'active' : ''} ${graph.errors.length > 0 ? 'err' : ''}`}
                    onClick={() => setDrawerOverviewTab((t) => (t === 'errors' ? null : 'errors'))}
                  >
                    报错 {graph.errors.length}
                  </button>
                  <button
                    type="button"
                    className={`abap-flow-ov-tab ${drawerOverviewTab === 'hardcodes' ? 'active' : ''}`}
                    onClick={() => setDrawerOverviewTab((t) => (t === 'hardcodes' ? null : 'hardcodes'))}
                  >
                    常量/硬编码 {graph.hardcodes.length}
                  </button>
                  <button
                    type="button"
                    className={`abap-flow-ov-tab ${drawerOverviewTab === 'risks' ? 'active' : ''} ${graph.risks.length > 0 ? 'warn' : ''}`}
                    onClick={() => setDrawerOverviewTab((t) => (t === 'risks' ? null : 'risks'))}
                  >
                    风险 {graph.risks.length}
                  </button>
                </div>

                {drawerOverviewTab === 'queries' && (
                  <div className="abap-flow-qdet-wrap">
                    <div className="abap-flow-qdet-head">
                      <span>全部取数清单 ({graph.queries.length})</span>
                      {graph.queries.length > 0 && (
                        <button
                          type="button"
                          className="abap-flow-inline-act"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(
                                formatQueriesAsMarkdownTable(graph.objectName, graph.queries),
                              );
                              setToastMsg('已复制全部取数表');
                              setTimeout(() => setToastMsg(null), 1800);
                            } catch {
                              // ignore
                            }
                          }}
                        >
                          复制取数表
                        </button>
                      )}
                    </div>
                    <div className="abap-flow-qdet-list">
                      {graph.queries.map((q) => {
                        const dispLine = lineOrigins?.[q.startLine - 1]?.originalLine ?? q.startLine;
                        return (
                          <div
                            key={q.id}
                            className={`abap-flow-qdet-item ${inspectorFocusRange?.startLine === q.startLine ? 'active' : ''}`}
                            onClick={() => setInspectorFocusRange({ startLine: q.startLine, endLine: q.endLine })}
                          >
                            <div className="abap-flow-qdet-top">
                              <span className="abap-flow-qdet-tbl">{q.table}</span>
                              <span className="abap-detective-chip-mono">L{dispLine}</span>
                              <span className={`abap-flow-node-badge purpose-${q.purposeKind}`}>{q.purposeLabel}</span>
                            </div>
                            <div className="abap-flow-qdet-row">
                              <span className="abap-flow-qdet-k">取数</span>
                              <span className="abap-flow-qdet-v mono">
                                {q.fieldsSummary}
                                {q.intoTarget ? ` → ${q.intoTarget}` : ''}
                              </span>
                            </div>
                            <div className="abap-flow-qdet-row">
                              <span className="abap-flow-qdet-k">目的</span>
                              <span className="abap-flow-qdet-v">{q.purposeReason}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {drawerOverviewTab === 'calls' && (
                  <div className="abap-flow-qdet-list" style={{ marginTop: 6 }}>
                    {graph.calls.map((c) => {
                      const dispLine = lineOrigins?.[c.startLine - 1]?.originalLine ?? c.startLine;
                      return (
                        <div
                          key={c.id}
                          className={`abap-flow-qdet-item ${inspectorFocusRange?.startLine === c.startLine ? 'active' : ''}`}
                          onClick={() => setInspectorFocusRange({ startLine: c.startLine, endLine: c.endLine })}
                        >
                          <div className="abap-flow-qdet-top">
                            <span className="abap-flow-qdet-tbl">{c.targetName}</span>
                            <span className="abap-detective-chip-mono">L{dispLine}</span>
                            <span className={`abap-flow-node-badge ${c.hasErrorCheck ? 'purpose-enrichment' : 'purpose-validation'}`}>
                              {c.errorHandling}
                            </span>
                            {!sourceMeta.isDemo && !/^BAPI_TRANSACTION_/i.test(c.targetName) && (
                              <button
                                type="button"
                                className="abap-flow-inline-act"
                                style={{ marginLeft: 'auto' }}
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  void handleDrillIntoFunction(c.targetName);
                                }}
                              >
                                进入函数 →
                              </button>
                            )}
                          </div>
                          <div className="abap-flow-qdet-v">{c.purposeSummary}</div>
                        </div>
                      );
                    })}
                    {graph.writes.map((w) => {
                      const dispLine = lineOrigins?.[w.startLine - 1]?.originalLine ?? w.startLine;
                      return (
                        <div
                          key={w.id}
                          className={`abap-flow-qdet-item ${inspectorFocusRange?.startLine === w.startLine ? 'active' : ''}`}
                          onClick={() => setInspectorFocusRange({ startLine: w.startLine, endLine: w.endLine })}
                        >
                          <div className="abap-flow-qdet-top">
                            <span className="abap-flow-qdet-tbl">{w.op} {w.table}</span>
                            <span className="abap-detective-chip-mono">L{dispLine}</span>
                            <span className={`abap-flow-node-badge ${w.hasCommitAfter ? 'purpose-enrichment' : 'purpose-validation'}`}>
                              {w.hasCommitAfter ? '含 COMMIT' : '未见 COMMIT'}
                            </span>
                          </div>
                          {w.sourceVar && <div className="abap-flow-qdet-v mono">FROM {w.sourceVar}</div>}
                        </div>
                      );
                    })}
                  </div>
                )}

                {drawerOverviewTab === 'errors' && (
                  <div className="abap-flow-qdet-list" style={{ marginTop: 6 }}>
                    {graph.errors.map((er) => {
                      const dispLine = lineOrigins?.[er.startLine - 1]?.originalLine ?? er.startLine;
                      const resolvedSym = er.textSymbolId ? liveEnrich?.textSymbols?.[er.textSymbolId] : undefined;
                      return (
                        <div
                          key={er.id}
                          className={`abap-flow-qdet-item ${inspectorFocusRange?.startLine === er.startLine ? 'active' : ''}`}
                          onClick={() => setInspectorFocusRange({ startLine: er.startLine, endLine: er.endLine })}
                        >
                          <div className="abap-flow-qdet-top">
                            <span className="abap-flow-qdet-tbl">{er.code}</span>
                            <span className="abap-detective-chip-mono">L{dispLine}</span>
                            <span className="abap-flow-node-badge purpose-validation">
                              {er.kind === 'SOFT_RETURN' ? '接口软报错' : er.kind === 'EXCEPTION' ? '类异常' : '阻断消息'}
                            </span>
                          </div>
                          {er.triggerCondition && (
                            <div className="abap-flow-qdet-row">
                              <span className="abap-flow-qdet-k">触发</span>
                              <span className="abap-flow-qdet-v mono">{er.triggerCondition}</span>
                            </div>
                          )}
                          <div className="abap-flow-qdet-v">{resolvedSym || er.detail}</div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {drawerOverviewTab === 'hardcodes' && (
                  <div className="abap-flow-qdet-list" style={{ marginTop: 6 }}>
                    {graph.hardcodes.map((hc) => {
                      const dispLine = lineOrigins?.[hc.line - 1]?.originalLine ?? hc.line;
                      return (
                        <div
                          key={hc.id}
                          className={`abap-flow-qdet-item ${inspectorFocusRange?.startLine === hc.line ? 'active' : ''}`}
                          onClick={() => setInspectorFocusRange({ startLine: hc.line, endLine: hc.line })}
                        >
                          <div className="abap-flow-qdet-top">
                            <span className="abap-flow-qdet-tbl">{hc.field}</span>
                            <span className="abap-detective-chip-mono">L{dispLine}</span>
                            <span className={`abap-flow-node-badge ${hc.isOrgCritical ? 'purpose-validation' : 'purpose-config_rule'}`}>
                              {hc.isOrgCritical ? '组织/业务硬编码' : hc.context}
                            </span>
                          </div>
                          <div className="abap-flow-qdet-v mono">{hc.snippet}</div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {drawerOverviewTab === 'risks' && (
                  <div className="abap-flow-qdet-list" style={{ marginTop: 6 }}>
                    {graph.risks.map((rk) => {
                      const dispLine = lineOrigins?.[rk.line - 1]?.originalLine ?? rk.line;
                      return (
                        <div
                          key={rk.id}
                          className={`abap-flow-qdet-item ${inspectorFocusRange?.startLine === rk.line ? 'active' : ''}`}
                          onClick={() => setInspectorFocusRange({ startLine: rk.line, endLine: rk.line })}
                        >
                          <div className="abap-flow-qdet-top">
                            <span className="abap-flow-qdet-tbl">{rk.title}</span>
                            <span className="abap-detective-chip-mono">L{dispLine}</span>
                            <span className="abap-flow-node-badge purpose-validation">
                              {rk.severity === 'err' ? '高危' : '提醒'}
                            </span>
                          </div>
                          <div className="abap-flow-qdet-v">{rk.detail}</div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : null}

            {!inspectorCollapsed &&
              (selectedNode || lineageResult || declSelection || overviewAi || aiExplainError || graph.queries.length > 0 || graph.calls.length > 0 || graph.errors.length > 0 || graph.hardcodes.length > 0 || graph.risks.length > 0) && (
                <div
                  className={`abap-flow-hresizer ${resizingInspector ? 'active' : ''}`}
                  role="separator"
                  aria-orientation="horizontal"
                  title="上下拖动调整明细区显示高度，双击恢复默认"
                  onMouseDown={handleInspectorResizeStart}
                  onDoubleClick={handleInspectorHeightReset}
                />
              )}

            <SyncedSourceCodeList
              lines={sourceLines}
              lineOrigins={lineOrigins}
              selectedStart={inspectorFocusRange?.startLine ?? selectedNode?.startLine ?? declSelection?.startLine ?? null}
              selectedEnd={inspectorFocusRange?.endLine ?? selectedNode?.endLine ?? declSelection?.endLine ?? null}
              isThrow={selectedNode?.kind === 'throw'}
              showFullSource={showFullSource}
              onExpandFull={() => setShowFullSource(true)}
              onLineClick={handleSourceLineClick}
            />
            </div>
          </>
        )}
      </div>

      {/* AI Explain Cache Manager Modal */}
      {aiCacheModalOpen && (
        <div className="abap-flow-modal-backdrop" onClick={() => setAiCacheModalOpen(false)}>
          <div className="abap-flow-modal" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()}>
            <div className="abap-flow-drawer-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <strong style={{ fontSize: 13 }}>AI 解读本地缓存 ({aiCacheList.length}/100)</strong>
                <span className="abap-detective-chip-mono">
                  约 {formatBytesCompact(aiCacheTotalBytes)}
                </span>
              </div>
              <button
                type="button"
                className="abap-diff-btn sm ghost"
                onClick={() => setAiCacheModalOpen(false)}
              >
                ✕
              </button>
            </div>
            <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 11.5, color: 'var(--abap-text-3)' }}>
                  仅保存精简 JSON 结论（按源码哈希自动匹配，不存源码）
                </span>
                <div style={{ display: 'inline-flex', gap: 6 }}>
                  {aiCacheList.some((x) => x.objectName === graph.objectName) && (
                    <button
                      type="button"
                      className="abap-diff-btn sm"
                      onClick={clearAiCacheForCurrentObject}
                    >
                      清理当前程序
                    </button>
                  )}
                  <button
                    type="button"
                    className="abap-diff-btn sm danger"
                    disabled={aiCacheList.length === 0}
                    onClick={clearAllAiCache}
                  >
                    清空全部
                  </button>
                </div>
              </div>

              <div className="abap-flow-cache-list">
                {aiCacheList.length === 0 ? (
                  <div style={{ fontSize: 12, color: 'var(--abap-text-3)', padding: '18px 0', textAlign: 'center' }}>
                    暂无已缓存的 AI 解读记录
                  </div>
                ) : (
                  aiCacheList.map((item) => (
                    <div key={item.key} className="abap-flow-cache-row">
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: 12, fontFamily: 'var(--abap-mono)' }}>{item.objectName}</strong>
                          <span className="abap-detective-chip-mono">
                            {item.entry.result.scope === 'overview'
                              ? '全局概览'
                              : item.entry.result.targetName || item.entry.result.scope}
                          </span>
                          <span style={{ fontSize: 10.5, color: 'var(--abap-text-3)', fontFamily: 'var(--abap-mono)' }}>
                            {item.entry.result.model} · {formatBytesCompact(item.bytes)}
                          </span>
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--abap-text-2)', marginTop: 2 }}>
                          {item.entry.result.purpose}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="abap-diff-btn sm ghost"
                        onClick={() => deleteAiCacheEntry(item.key)}
                      >
                        删除
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Direct LLM Config Modal (for Antigravity global view & standalone) */}
      {llmConfigModalOpen && (
        <div className="abap-flow-modal-backdrop" onClick={() => setLlmConfigModalOpen(false)}>
          <div className="abap-flow-modal" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <div className="abap-flow-drawer-head">
              <strong style={{ fontSize: 13 }}>直连 AI 模型设置</strong>
              <button
                type="button"
                className="abap-diff-btn sm ghost"
                onClick={() => setLlmConfigModalOpen(false)}
              >
                ✕
              </button>
            </div>
            <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`abap-biz-preset-chip ${llmCfgProvider === 'deepseek' ? 'active' : ''}`}
                  onClick={() => {
                    setLlmCfgProvider('deepseek');
                    setLlmCfgBaseUrl('https://api.deepseek.com/v1');
                    setLlmCfgModel('deepseek-chat');
                  }}
                >
                  DeepSeek
                </button>
                <button
                  type="button"
                  className={`abap-biz-preset-chip ${llmCfgProvider === 'openai' ? 'active' : ''}`}
                  onClick={() => {
                    setLlmCfgProvider('openai');
                    setLlmCfgBaseUrl('https://api.openai.com/v1');
                    setLlmCfgModel('gpt-4o-mini');
                  }}
                >
                  OpenAI
                </button>
                <button
                  type="button"
                  className={`abap-biz-preset-chip ${llmCfgProvider === 'qwen' ? 'active' : ''}`}
                  onClick={() => {
                    setLlmCfgProvider('qwen');
                    setLlmCfgBaseUrl('https://dashscope.aliyuncs.com/compatible-mode/v1');
                    setLlmCfgModel('qwen-turbo');
                  }}
                >
                  通义千问
                </button>
                <button
                  type="button"
                  className={`abap-biz-preset-chip ${llmCfgProvider === 'custom' ? 'active' : ''}`}
                  onClick={() => setLlmCfgProvider('custom')}
                >
                  自定义兼容接口
                </button>
              </div>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5 }}>
                <span>接口地址 (Base URL)</span>
                <input
                  type="text"
                  className="abap-diff-search"
                  style={{ paddingLeft: 10, fontFamily: 'var(--abap-mono)' }}
                  placeholder="https://api.deepseek.com/v1"
                  value={llmCfgBaseUrl}
                  onChange={(e) => setLlmCfgBaseUrl(e.target.value)}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5 }}>
                <span>模型名称</span>
                <input
                  type="text"
                  className="abap-diff-search"
                  style={{ paddingLeft: 10, fontFamily: 'var(--abap-mono)' }}
                  placeholder="deepseek-chat"
                  value={llmCfgModel}
                  onChange={(e) => setLlmCfgModel(e.target.value)}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5 }}>
                <span>
                  API Key
                  {llmConfigStatus?.hasApiKey ? '（已保存，留空则沿用原密钥）' : ''}
                </span>
                <input
                  type="password"
                  className="abap-diff-search"
                  style={{ paddingLeft: 10, fontFamily: 'var(--abap-mono)' }}
                  placeholder={llmConfigStatus?.hasApiKey ? '已保存（留空保持不变）' : 'sk-...'}
                  value={llmCfgApiKey}
                  onChange={(e) => setLlmCfgApiKey(e.target.value)}
                />
              </label>

              {llmCfgError && <div className="abap-flow-ai-err">{llmCfgError}</div>}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                {llmConfigStatus?.source === 'file' ? (
                  <button
                    type="button"
                    className="abap-diff-btn sm ghost"
                    disabled={llmCfgSaving}
                    onClick={() => void handleSaveLlmConfig(true)}
                  >
                    清除配置
                  </button>
                ) : (
                  <span />
                )}
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="abap-diff-btn sm ghost"
                    onClick={() => setLlmConfigModalOpen(false)}
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    className="abap-diff-btn sm primary"
                    disabled={llmCfgSaving}
                    onClick={() => void handleSaveLlmConfig(false)}
                  >
                    {llmCfgSaving ? '保存中...' : '保存'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Favorites Manager Modal */}
      {favModalOpen && (
        <div className="abap-flow-modal-backdrop" onClick={() => setFavModalOpen(false)}>
          <div className="abap-flow-modal" onClick={(e) => e.stopPropagation()}>
            <div className="abap-flow-drawer-head">
              <strong style={{ fontSize: 13 }}>逻辑对象收藏夹 ({favorites.length})</strong>
              <button
                type="button"
                className="abap-diff-btn sm ghost"
                onClick={() => setFavModalOpen(false)}
              >
                ✕
              </button>
            </div>
            <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input
                  type="text"
                  className="abap-diff-search"
                  style={{ flex: 1, paddingLeft: 10 }}
                  placeholder="搜索名称、对象名、备注..."
                  value={favSearch}
                  onChange={(e) => setFavSearch(e.target.value)}
                />
                <button
                  type="button"
                  className="abap-diff-btn sm primary"
                  onClick={() =>
                    setFavDraft({
                      label: '',
                      objectType: 'PROG',
                      objectName: '',
                      parent: '',
                      note: '',
                      pinned: false,
                    })
                  }
                >
                  + 新建
                </button>
              </div>

              {favDraft && (
                <div className="abap-flow-fav-editor">
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <CustomSelect
                      minTriggerWidth={100}
                      menuMinWidth={130}
                      options={[
                        { value: 'PROG', label: 'PROG 程序' },
                        { value: 'FUGR', label: 'FUGR 函数组' },
                        { value: 'FUNC', label: 'FUNC 函数' },
                        { value: 'CLAS', label: 'CLAS 类' },
                        { value: 'INCL', label: 'INCL 包含' },
                      ]}
                      value={favDraft.objectType}
                      onChange={(val) => setFavDraft({ ...favDraft, objectType: val })}
                    />
                    <input
                      type="text"
                      className="abap-diff-search"
                      style={{ flex: 1, minWidth: 150, paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
                      placeholder="对象名"
                      value={favDraft.objectName}
                      onChange={(e) =>
                        setFavDraft({ ...favDraft, objectName: e.target.value.toUpperCase() })
                      }
                    />
                    <input
                      type="text"
                      className="abap-diff-search"
                      style={{ flex: 1, minWidth: 140, paddingLeft: 8 }}
                      placeholder="名称"
                      value={favDraft.label}
                      onChange={(e) => setFavDraft({ ...favDraft, label: e.target.value })}
                    />
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input
                      type="text"
                      className="abap-diff-search"
                      style={{ flex: 1, paddingLeft: 8 }}
                      placeholder="备注"
                      value={favDraft.note}
                      onChange={(e) => setFavDraft({ ...favDraft, note: e.target.value })}
                    />
                    <button
                      type="button"
                      className="abap-diff-btn sm ghost"
                      onClick={() => setFavDraft(null)}
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      className="abap-diff-btn sm primary"
                      disabled={!favDraft.objectName.trim()}
                      onClick={() => {
                        const saved: SavedFlowFavorite = {
                          id: favDraft.id || `flow-fav-${Date.now()}`,
                          label: favDraft.label.trim() || favDraft.objectName.trim(),
                          objectType: favDraft.objectType,
                          objectName: favDraft.objectName.trim(),
                          ...(favDraft.parent.trim() ? { parent: favDraft.parent.trim().toUpperCase() } : {}),
                          ...(favDraft.note.trim() ? { note: favDraft.note.trim() } : {}),
                          pinned: favDraft.pinned,
                          serverName: selectedServer,
                        };
                        persistFavorites(upsertFlowFavorite(favorites, saved));
                        setFavDraft(null);
                      }}
                    >
                      保存
                    </button>
                  </div>
                </div>
              )}

              <div className="abap-flow-fav-list">
                {filteredModalFavs.length === 0 ? (
                  <div className="abap-detective-empty-box">暂无收藏对象，点击右上角「☆ 收藏」或「+ 新建」添加</div>
                ) : (
                  filteredModalFavs.map((f) => (
                    <div key={f.id} className="abap-flow-fav-item">
                      <button
                        type="button"
                        className="abap-diff-btn sm ghost"
                        title={f.pinned ? '取消置顶' : '置顶'}
                        onClick={() =>
                          persistFavorites(upsertFlowFavorite(favorites, { ...f, pinned: !f.pinned }))
                        }
                      >
                        {f.pinned ? '★' : '☆'}
                      </button>
                      <span className="abap-detective-chip-mono">{f.objectType}</span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 12, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {f.label}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--abap-text-3)', fontFamily: 'var(--abap-mono)' }}>
                          {f.objectName}
                          {f.note ? ` · ${f.note}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="abap-diff-btn sm"
                        onClick={() => {
                          setFavModalOpen(false);
                          handleOpenFavoriteById(f.id);
                        }}
                      >
                        打开
                      </button>
                      <button
                        type="button"
                        className="abap-diff-btn sm ghost"
                        onClick={() =>
                          setFavDraft({
                            id: f.id,
                            label: f.label,
                            objectType: f.objectType,
                            objectName: f.objectName,
                            parent: f.parent ?? '',
                            note: f.note ?? '',
                            pinned: Boolean(f.pinned),
                          })
                        }
                      >
                        编辑
                      </button>
                      <button
                        type="button"
                        className="abap-diff-btn sm ghost"
                        onClick={() => persistFavorites(deleteFlowFavorite(favorites, f.id))}
                      >
                        ✕
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Paste Custom ABAP Source Modal */}
      {pasteOpen && (
        <div className="abap-flow-modal-backdrop" onClick={() => setPasteOpen(false)}>
          <div className="abap-flow-modal" onClick={(e) => e.stopPropagation()}>
            <div className="abap-flow-drawer-head">
              <strong style={{ fontSize: 13 }}>粘贴 ABAP 源码解析逻辑</strong>
              <button
                type="button"
                className="abap-diff-btn sm ghost"
                onClick={() => setPasteOpen(false)}
              >
                ✕
              </button>
            </div>
            <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <input
                type="text"
                className="abap-diff-search"
                style={{ width: 240, paddingLeft: 10, fontFamily: 'var(--abap-mono)' }}
                placeholder="对象名"
                value={pasteName}
                onChange={(e) => setPasteName(e.target.value.toUpperCase())}
              />
              <textarea
                className="abap-flow-textarea"
                rows={14}
                placeholder="在此粘贴任意 ABAP 程序 / 类 / 函数源码..."
                value={pasteCode}
                onChange={(e) => setPasteCode(e.target.value)}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="abap-diff-btn sm ghost"
                  onClick={() => setPasteOpen(false)}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="abap-diff-btn sm primary"
                  disabled={!pasteCode.trim()}
                  onClick={handleApplyPaste}
                >
                  生成逻辑
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
