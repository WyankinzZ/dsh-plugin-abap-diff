import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildWhereFromFilters,
  formatSapCurrencyValue,
  isWriteExecutionBlocked,
  padSapAlphaValue,
  parseTabularPasteText,
  rowsToCsvWithBom,
  type BizFilterOp,
  type BizFilterRule,
  type SapAlphaFieldHint,
} from '../shared/sap-business-guards.ts';
import {
  classifyRelationKind,
  CROSS_TABLE_TEMPLATES,
  extractDrillCandidates,
  inferDefaultJoinType,
  pickSmartPreviewFields,
  suggestJoinPairs,
  suggestNextHops,
  suggestSmartJoinTargets,
  type CrossTableJoinTemplate,
} from '../shared/sap-table-relations.ts';
import type {
  CustomFieldDictEntry,
  SapDocPanoramaResult,
  SapDocPanoramaType,
  SapFunctionDescribeResult,
  SapFunctionExecuteResult,
  SapJobItem,
  SapJoinClauseInput,
  SapJoinPair,
  SapRelatedTablesResult,
  SapSystemInfoSnapshot,
  SapTableCompareResult,
  SapTableFieldMeta,
  SapTableQueryResult,
  SapTableSchema,
  SavedBizQuery,
  SavedPanoramaFavorite,
  ServerProfile,
  TouchedObjectRecord,
} from '../shared/types.ts';
import { abapDiffApi } from './api.ts';
import { BizCustomDictModal } from './BizCustomDictModal.tsx';
import {
  isFavoriteVisibleForServer,
  readSavedPanoramaFavorites,
  readSavedQueries,
  sortFavoritesByPin,
  upsertFavoriteItem,
  writeSavedPanoramaFavorites,
  writeSavedQueries,
} from './biz-favorites-store.ts';
import { BizFavoritesModal } from './BizFavoritesModal.tsx';
import {
  createDemoPanoramaCases,
  createDemoQueryResult,
  SAMPLE_DEMO_EKBE_SCHEMA,
} from './biz-sample-data.ts';
import { BizPeekDrawer } from './BizPeekDrawer.tsx';
import { BizReverseSearchModal } from './BizReverseSearchModal.tsx';
import {
  readCustomDictEntries,
  resolveCustomDictForField,
  writeCustomDictEntries,
} from './custom-dict-store.ts';
import { CustomSelect, type CustomSelectOption } from './CustomSelect.tsx';
import {
  buildBusinessBatchCreatePrompt,
  buildBusinessComparePrompt,
  buildBusinessErrorDiagnosisPrompt,
  buildBusinessSqlPrompt,
  buildBusinessUatChecklistPrompt,
} from './prompt-templates.ts';

type BizSubView = 'data' | 'panorama' | 'compare' | 'logs' | 'sandbox';

interface UiFilterRule extends BizFilterRule {
  id: string;
}

interface TraceSnapshot {
  id: string;
  tableName: string;
  joins: SapJoinClauseInput[];
  whereClause: string;
  visualFilters: UiFilterRule[];
  filterJoin: 'AND' | 'OR';
  selectedFields: string[];
  maxRows: number;
  queryResult: SapTableQueryResult | null;
  note?: string;
}

interface DrillTargetState {
  sourceTable: string;
  sourceAlias: string;
  sourceField: string;
  values: string[];
  activeRowIdx?: number;
}

const FILTER_OP_OPTIONS: Array<{ value: BizFilterOp; label: string }> = [
  { value: 'eq', label: '等于 (=)' },
  { value: 'ne', label: '不等于 (<>)' },
  { value: 'like', label: '包含 (LIKE)' },
  { value: 'ge', label: '大于等于 (>=)' },
  { value: 'le', label: '小于等于 (<=)' },
  { value: 'gt', label: '大于 (>)' },
  { value: 'lt', label: '小于 (<)' },
  { value: 'in', label: '多值 (IN)' },
  { value: 'empty', label: '为空 (= \'\')' },
  { value: 'not_empty', label: '非空 (<> \'\')' },
];

interface SandboxRunRecord {
  id: string;
  executedAt: string;
  serverName: string;
  functionName: string;
  mode: string;
  testRun: boolean;
  success: boolean;
  durationMs: number;
  summary: string;
  messages: SapFunctionExecuteResult['returnMessages'];
  rawText: string;
}

interface TableColorTheme {
  color: string;
  soft: string;
  border: string;
}

const TABLE_THEMES: TableColorTheme[] = [
  { color: '#2563eb', soft: 'rgba(37, 99, 235, 0.10)', border: 'rgba(37, 99, 235, 0.34)' },
  { color: '#059669', soft: 'rgba(5, 150, 105, 0.10)', border: 'rgba(5, 150, 105, 0.34)' },
  { color: '#7c3aed', soft: 'rgba(124, 58, 237, 0.10)', border: 'rgba(124, 58, 237, 0.34)' },
  { color: '#d97706', soft: 'rgba(217, 119, 6, 0.10)', border: 'rgba(217, 119, 6, 0.34)' },
  { color: '#e11d48', soft: 'rgba(225, 29, 72, 0.10)', border: 'rgba(225, 29, 72, 0.34)' },
  { color: '#0891b2', soft: 'rgba(8, 145, 178, 0.10)', border: 'rgba(8, 145, 178, 0.34)' },
];

function getAliasTheme(alias?: string): TableColorTheme {
  const m = String(alias ?? 'T1').match(/^T(\d+)$/i);
  const idx = m ? Math.max(0, Number.parseInt(m[1], 10) - 1) : 0;
  return TABLE_THEMES[idx % TABLE_THEMES.length];
}

function nextAvailableJoinAlias(existing: SapJoinClauseInput[]): string | null {
  const used = new Set(existing.map((j) => j.alias.toUpperCase()));
  for (let i = 2; i <= 6; i += 1) {
    const candidate = `T${i}`;
    if (!used.has(candidate)) return candidate;
  }
  return null;
}

const SAVED_JOIN_TEMPLATES_KEY = 'abap-diff:biz-join-templates-v1';

interface JoinTemplateDraft {
  id: string | null;
  label: string;
  module: CrossTableJoinTemplate['module'];
  description: string;
  baseTable: string;
  joins: SapJoinClauseInput[];
  selectFieldsText: string;
}

const TEMPLATE_MODULE_OPTIONS: CustomSelectOption[] = [
  { value: 'MM', label: 'MM · 物料采购' },
  { value: 'SD', label: 'SD · 销售分销' },
  { value: 'PP', label: 'PP · 生产计划' },
  { value: 'FI', label: 'FI · 财务会计' },
  { value: 'Z', label: 'Z · 自定义/跨模块' },
];

function cloneTemplates(list: CrossTableJoinTemplate[]): CrossTableJoinTemplate[] {
  return list.map((t) => ({
    ...t,
    joins: t.joins.map((j) => ({ ...j, onPairs: j.onPairs.map((p) => ({ ...p })) })),
    selectFields: [...t.selectFields],
  }));
}

function readSavedJoinTemplates(): CrossTableJoinTemplate[] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(SAVED_JOIN_TEMPLATES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  return cloneTemplates(CROSS_TABLE_TEMPLATES);
}

function writeSavedJoinTemplates(list: CrossTableJoinTemplate[]): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SAVED_JOIN_TEMPLATES_KEY, JSON.stringify(list.slice(0, 60)));
    }
  } catch {
    // ignore storage errors
  }
}

function downloadCsv(filename: string, content: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

interface BusinessWorkbenchPanelProps {
  servers: string[];
  serverProfiles?: Record<string, ServerProfile>;
  serverInfos?: Record<string, SapSystemInfoSnapshot>;
  sessionTitle?: string;
  touchedObjects?: TouchedObjectRecord[];
  defaultTransport?: string;
  onCopyPrompt?: (text: string, label: string) => void;
}

export function BusinessWorkbenchPanel({
  servers,
  serverProfiles,
  serverInfos,
  sessionTitle = '当前变更会话',
  touchedObjects = [],
  defaultTransport = '',
  onCopyPrompt,
}: BusinessWorkbenchPanelProps) {
  const [subView, setSubView] = useState<BizSubView>('data');
  const [selectedServer, setSelectedServer] = useState<string>(servers[0] ?? 'abap-adt');

  // 1. Data Query (SE16N) state
  const [tableName, setTableName] = useState('T001');
  const [whereClause, setWhereClause] = useState('');
  const [visualFilters, setVisualFilters] = useState<UiFilterRule[]>([]);
  const [filterJoin, setFilterJoin] = useState<'AND' | 'OR'>('AND');
  const [showFiltersPanel, setShowFiltersPanel] = useState(false);
  const [customSql, setCustomSql] = useState('');
  const [showAdvancedSql, setShowAdvancedSql] = useState(false);
  const [aiQuestion, setAiQuestion] = useState('');
  const [maxRows, setMaxRows] = useState(100);
  const [schema, setSchema] = useState<SapTableSchema | null>(null);
  const [schemaCache, setSchemaCache] = useState<Record<string, SapTableSchema>>({});
  const [schemaLoading, setSchemaLoading] = useState(false);
  const [joins, setJoins] = useState<SapJoinClauseInput[]>([]);
  const [joinFieldAliasTab, setJoinFieldAliasTab] = useState<string>('ALL');
  const [selectedFields, setSelectedFields] = useState<string[]>([]);
  const [fieldPickerOpen, setFieldPickerOpen] = useState(false);
  const [fieldSearch, setFieldSearch] = useState('');
  const [fieldFilterMode, setFieldFilterMode] = useState<'all' | 'selected' | 'key' | 'custom'>('all');
  const fieldPickerRef = useRef<HTMLDivElement>(null);
  const [queryResult, setQueryResult] = useState<SapTableQueryResult | null>(null);
  const [queryLoading, setQueryLoading] = useState(false);
  const [queryError, setQueryError] = useState<string | null>(null);
  const [rowFilter, setRowFilter] = useState('');
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortAsc, setSortAsc] = useState(true);
  const [reverseSearchOpen, setReverseSearchOpen] = useState(false);
  const [customDict, setCustomDict] = useState<CustomFieldDictEntry[]>(() => readCustomDictEntries());
  const [dictModalTarget, setDictModalTarget] = useState<{
    open: boolean;
    tableName?: string;
    fieldName?: string;
    fieldLabel?: string;
  }>({ open: false });
  const [selectedRowIndices, setSelectedRowIndices] = useState<number[]>([]);
  const [batchDrillCol, setBatchDrillCol] = useState('');
  const [batchPickerOpen, setBatchPickerOpen] = useState(false);
  const [batchCustomTable, setBatchCustomTable] = useState('');
  const [batchTargetField, setBatchTargetField] = useState('');
  const [drillTarget, setDrillTarget] = useState<DrillTargetState | null>(null);
  const [drillAnchor, setDrillAnchor] = useState<{ top: number; left: number } | null>(null);
  const [drillCandidateIdx, setDrillCandidateIdx] = useState(0);
  const [drillCustomTable, setDrillCustomTable] = useState('');
  const [drillTargetField, setDrillTargetField] = useState('');
  const [ddicFilter, setDdicFilter] = useState('');
  const [copiedDrillVal, setCopiedDrillVal] = useState(false);
  const [relatedTablesResult, setRelatedTablesResult] = useState<SapRelatedTablesResult | null>(null);
  const [relatedTablesLoading, setRelatedTablesLoading] = useState(false);
  const [relatedTablesError, setRelatedTablesError] = useState<string | null>(null);
  const [traceSteps, setTraceSteps] = useState<TraceSnapshot[]>([]);
  const [activeTraceIdx, setActiveTraceIdx] = useState(-1);
  const [savedQueries, setSavedQueries] = useState<SavedBizQuery[]>(() => readSavedQueries());
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [showSaveBar, setShowSaveBar] = useState(false);
  const [editingFavId, setEditingFavId] = useState<string | null>(null);
  const [presetNameInput, setPresetNameInput] = useState('');
  const [favoritesModalTab, setFavoritesModalTab] = useState<'data' | 'panorama' | null>(null);

  // Plan B: Pipeline, Smart Add-Join, Templates, Highlight & 1:N Peek Drawer state
  const [addJoinOpen, setAddJoinOpen] = useState(false);
  const [addJoinSearch, setAddJoinSearch] = useState('');
  const [addJoinLoading, setAddJoinLoading] = useState(false);
  const [addJoinDdicField, setAddJoinDdicField] = useState('');
  const [addJoinDdicResult, setAddJoinDdicResult] = useState<SapRelatedTablesResult | null>(null);
  const [addJoinDdicLoading, setAddJoinDdicLoading] = useState(false);
  const [addJoinDdicError, setAddJoinDdicError] = useState<string | null>(null);
  const [activeConnectorAlias, setActiveConnectorAlias] = useState<string | null>(null);
  const [activeNodeAlias, setActiveNodeAlias] = useState<string | null>(null);
  const [nodeFieldSearch, setNodeFieldSearch] = useState('');
  const [templatesMenuOpen, setTemplatesMenuOpen] = useState(false);
  const [joinTemplates, setJoinTemplates] = useState<CrossTableJoinTemplate[]>(() => readSavedJoinTemplates());
  const [tplSearch, setTplSearch] = useState('');
  const [tplModuleFilter, setTplModuleFilter] = useState<'ALL' | CrossTableJoinTemplate['module']>('ALL');
  const [tplDraft, setTplDraft] = useState<JoinTemplateDraft | null>(null);
  const [tplDraftError, setTplDraftError] = useState<string | null>(null);
  const [highlightAlias, setHighlightAlias] = useState<string | null>(null);
  const [peekRowIdx, setPeekRowIdx] = useState<number | null>(null);
  const pipelineRef = useRef<HTMLDivElement>(null);
  const templatesMenuRef = useRef<HTMLDivElement>(null);
  const cellPopoverRef = useRef<HTMLDivElement>(null);
  const batchBarRef = useRef<HTMLDivElement>(null);
  const tableWrapRef = useRef<HTMLDivElement>(null);

  // 1b. Document 360 Panorama state
  const [panoType, setPanoType] = useState<SapDocPanoramaType>('PO');
  const [panoDoc, setPanoDoc] = useState('');
  const [panoBukrs, setPanoBukrs] = useState('');
  const [panoGjahr, setPanoGjahr] = useState('');
  const [panoResult, setPanoResult] = useState<SapDocPanoramaResult | null>(null);
  const [panoLoading, setPanoLoading] = useState(false);
  const [panoError, setPanoError] = useState<string | null>(null);
  const [panoFavorites, setPanoFavorites] = useState<SavedPanoramaFavorite[]>(() => readSavedPanoramaFavorites());
  const [activePanoFavId, setActivePanoFavId] = useState<string | null>(null);
  const [showPanoSaveBar, setShowPanoSaveBar] = useState(false);
  const [editingPanoFavId, setEditingPanoFavId] = useState<string | null>(null);
  const [panoFavNameInput, setPanoFavNameInput] = useState('');

  // 2. Cross-System Compare state
  const [compareServerA, setCompareServerA] = useState<string>(servers[0] ?? 'abap-adt');
  const [compareServerB, setCompareServerB] = useState<string>(servers[1] ?? servers[0] ?? 'abap-adt');
  const [compareTable, setCompareTable] = useState('T001');
  const [compareWhere, setCompareWhere] = useState('');
  const [compareOnlyDiff, setCompareOnlyDiff] = useState(true);
  const [compareResult, setCompareResult] = useState<SapTableCompareResult | null>(null);
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);

  // 3. SM37 Jobs state
  const [jobProgram, setJobProgram] = useState('');
  const [jobUser, setJobUser] = useState('');
  const [jobStatus, setJobStatus] = useState('');
  const [jobs, setJobs] = useState<SapJobItem[]>([]);
  const [jobsLoading, setJobsLoading] = useState(false);
  const [jobsError, setJobsError] = useState<string | null>(null);
  const [spoolData, setSpoolData] = useState<{ spoolNumber: string; rawText: string } | null>(null);
  const [spoolLoading, setSpoolLoading] = useState(false);

  // 4. Sandbox (Test data BAPI / RFC) state
  const [fnName, setFnName] = useState('BAPI_PO_CREATE1');
  const [fnMeta, setFnMeta] = useState<SapFunctionDescribeResult | null>(null);
  const [fnMetaLoading, setFnMetaLoading] = useState(false);
  const [fnMetaError, setFnMetaError] = useState<string | null>(null);
  const [fnParamsJson, setFnParamsJson] = useState('{\n  "POHEADER": {\n    "COMP_CODE": "1000",\n    "DOC_TYPE": "NB"\n  }\n}');
  const [batchTableParam, setBatchTableParam] = useState('POITEM');
  const [batchPasteText, setBatchPasteText] = useState('PO_ITEM\tMATERIAL\tPLANT\tQUANTITY\n00010\tMAT-001\t1000\t10');
  const [execMode, setExecMode] = useState<'rfc' | 'debug_rfc' | 'abap'>('rfc');
  const [testRunOnly, setTestRunOnly] = useState(true);
  const [autoCommit, setAutoCommit] = useState(false);
  const [execLoading, setExecLoading] = useState(false);
  const [execError, setExecError] = useState<string | null>(null);
  const [sandboxLedger, setSandboxLedger] = useState<SandboxRunRecord[]>([]);
  const [fnPickerOpen, setFnPickerOpen] = useState(false);
  const [fnParamSearch, setFnParamSearch] = useState('');
  const [fnParamKind, setFnParamKind] = useState<'all' | 'I' | 'T' | 'E' | 'req'>('all');
  const fnPickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (servers.length > 0 && !servers.includes(selectedServer)) {
      setSelectedServer(servers[0]);
    }
    if (servers.length > 0 && !servers.includes(compareServerA)) {
      setCompareServerA(servers[0]);
    }
    if (servers.length > 1 && !servers.includes(compareServerB)) {
      setCompareServerB(servers[1]);
    }
  }, [compareServerA, compareServerB, selectedServer, servers]);

  // Clear server-scoped lists immediately when active server switches
  useEffect(() => {
    setSchema(null);
    setSchemaCache({});
    setQueryResult(null);
    setSelectedRowIndices([]);
    setBatchPickerOpen(false);
    setDrillTarget(null);
    setDrillAnchor(null);
    setRelatedTablesResult(null);
    setAddJoinOpen(false);
    setAddJoinDdicResult(null);
    setActiveConnectorAlias(null);
    setActiveNodeAlias(null);
    setPeekRowIdx(null);
    setTraceSteps([]);
    setActiveTraceIdx(-1);
    setQueryError(null);
    setJobs([]);
    setJobsError(null);
    setSpoolData(null);
    setPanoResult(null);
    setPanoError(null);
    setFnMeta(null);
    setFnMetaError(null);
    setExecError(null);
  }, [selectedServer]);

  const serverOptions = useMemo<CustomSelectOption[]>(() => {
    const list = servers.length > 0 ? servers : ['abap-adt'];
    return list.map((srv) => {
      const prof = serverProfiles?.[srv];
      const info = serverInfos?.[srv];
      const sidText = info?.sid ? `${info.sid}${info.client ? `/${info.client}` : ''}` : '';
      const envText = prof?.envTag ? `[${prof.envTag}] ` : '';
      const lockText = prof?.readOnlyLock ? ' · 只读' : '';
      return {
        value: srv,
        label: `${envText}${prof?.label || srv}${sidText ? ` · ${sidText}` : ''}${lockText}`,
      };
    });
  }, [servers, serverProfiles, serverInfos]);

  const writeGuard = useMemo(
    () => isWriteExecutionBlocked(selectedServer, serverProfiles?.[selectedServer], serverInfos?.[selectedServer]),
    [selectedServer, serverProfiles, serverInfos],
  );

  useEffect(() => {
    if (!fnPickerOpen) return;
    const onDown = (e: MouseEvent) => {
      if (fnPickerRef.current && !fnPickerRef.current.contains(e.target as Node)) {
        setFnPickerOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFnPickerOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [fnPickerOpen]);

  const filteredFnParams = useMemo(() => {
    if (!fnMeta) return [];
    const q = fnParamSearch.trim().toLowerCase();
    return fnMeta.params.filter((p) => {
      if (fnParamKind === 'req' && p.optional) return false;
      if ((fnParamKind === 'I' || fnParamKind === 'T' || fnParamKind === 'E') && p.paramType !== fnParamKind) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.structure ?? '').toLowerCase().includes(q) ||
        (p.description ?? '').toLowerCase().includes(q)
      );
    });
  }, [fnMeta, fnParamKind, fnParamSearch]);

  const insertParamToJson = (paramName: string, structure?: string) => {
    try {
      const cur = fnParamsJson.trim() ? (JSON.parse(fnParamsJson) as Record<string, unknown>) : {};
      if (cur && typeof cur === 'object' && !Array.isArray(cur) && !(paramName in cur)) {
        const isStruct = Boolean(structure && !structure.includes('-'));
        cur[paramName] = isStruct ? {} : '';
        setFnParamsJson(JSON.stringify(cur, null, 2));
      }
    } catch {
      // ignore if user is mid-edit on invalid JSON
    }
  };

  // ── 1. Data Query & Cross-Table Actions ──────────────────────────────────
  const getCachedSchema = useCallback(
    (tbl: string): SapTableSchema | null => {
      const clean = tbl.trim().toUpperCase();
      if (!clean || !selectedServer) return null;
      return schemaCache[`${selectedServer}:${clean}`] ?? (schema?.tableName === clean ? schema : null);
    },
    [schema, schemaCache, selectedServer],
  );

  const ensureTableSchema = useCallback(
    async (targetTable: string, options: { updatePrimary?: boolean; autoSelectFields?: boolean } = {}): Promise<SapTableSchema | null> => {
      const clean = targetTable.trim().toUpperCase();
      if (!clean || !selectedServer) return null;
      const key = `${selectedServer}:${clean}`;
      const cached = schemaCache[key] ?? (schema?.tableName === clean ? schema : null);
      if (cached) {
        if (options.updatePrimary) {
          setSchema(cached);
          if (options.autoSelectFields) {
            setSelectedFields(cached.fields.slice(0, 12).map((f) => f.fieldName));
          }
        }
        return cached;
      }
      const res = await abapDiffApi.getSapTableSchema(selectedServer, clean);
      setSchemaCache((prev) => ({ ...prev, [key]: res }));
      if (options.updatePrimary) {
        setSchema(res);
        if (options.autoSelectFields) {
          setSelectedFields(res.fields.slice(0, 12).map((f) => f.fieldName));
        }
      }
      return res;
    },
    [schema, schemaCache, selectedServer],
  );

  const loadSchema = useCallback(
    async (targetTable = tableName) => {
      const clean = targetTable.trim().toUpperCase();
      if (!clean || !selectedServer) return;
      setSchemaLoading(true);
      setQueryError(null);
      try {
        const res = await abapDiffApi.getSapTableSchema(selectedServer, clean);
        setSchemaCache((prev) => ({ ...prev, [`${selectedServer}:${clean}`]: res }));
        setSchema(res);
        if (joins.length === 0) {
          setSelectedFields(
            res.fields
              .filter((f) => f.fieldName !== 'MANDT' && f.fieldName !== 'CLIENT')
              .slice(0, 12)
              .map((f) => f.fieldName),
          );
        } else {
          setSelectedFields((prev) => {
            const keepOther = prev.filter((f) => f.includes('~') && !f.startsWith('T1~'));
            const t1Cols = pickSmartPreviewFields(res, { limit: 6 }).map((f) => `T1~${f}`);
            return Array.from(new Set([...t1Cols, ...keepOther]));
          });
        }
      } catch (err) {
        setQueryError(err instanceof Error ? err.message : String(err));
      } finally {
        setSchemaLoading(false);
      }
    },
    [joins.length, selectedServer, tableName],
  );

  const joinTablesMeta = useMemo(() => {
    const base = tableName.trim().toUpperCase();
    const list: Array<{ alias: string; tableName: string; schema: SapTableSchema | null }> = [];
    if (base) {
      list.push({ alias: 'T1', tableName: base, schema: getCachedSchema(base) });
    }
    for (const j of joins) {
      const t = j.tableName.trim().toUpperCase();
      list.push({ alias: j.alias, tableName: t, schema: t ? getCachedSchema(t) : null });
    }
    return list;
  }, [getCachedSchema, joins, tableName]);

  const filterFieldMetaMap = useMemo(() => {
    const map: Record<string, SapTableFieldMeta> = {};
    const mergeDict = (tbl: string, f: SapTableFieldMeta): SapTableFieldMeta => {
      const dict = resolveCustomDictForField(customDict, tbl, f.fieldName);
      if (!dict) return f;
      return {
        ...f,
        ...(dict.fieldLabel ? { description: dict.fieldLabel } : {}),
        ...(dict.statusMap
          ? { fixedValues: { ...(f.fixedValues ?? {}), ...dict.statusMap } }
          : {}),
      };
    };
    if (joins.length > 0) {
      for (const jt of joinTablesMeta) {
        for (const f of jt.schema?.fields ?? []) {
          const enriched = mergeDict(jt.tableName, f);
          map[`${jt.alias}~${f.fieldName}`] = enriched;
          if (!map[f.fieldName]) map[f.fieldName] = enriched;
        }
      }
    } else if (schema) {
      for (const f of schema.fields) {
        map[f.fieldName] = mergeDict(schema.tableName, f);
      }
    }
    return map;
  }, [customDict, joinTablesMeta, joins.length, schema]);

  const computedVisualWhere = useMemo(
    () => buildWhereFromFilters(visualFilters, filterJoin, filterFieldMetaMap as Record<string, SapAlphaFieldHint>),
    [filterFieldMetaMap, filterJoin, visualFilters],
  );

  const combinedWherePreview = useMemo(() => {
    const parts = [computedVisualWhere.trim(), whereClause.trim()].filter(Boolean);
    return parts.join(' AND ');
  }, [computedVisualWhere, whereClause]);

  const smartJoinCandidates = useMemo(
    () => suggestSmartJoinTargets(joinTablesMeta),
    [joinTablesMeta],
  );

  const scrollToTableAlias = useCallback((alias: string) => {
    setHighlightAlias(alias);
    const wrap = tableWrapRef.current;
    if (wrap) {
      const th = wrap.querySelector<HTMLElement>(`th[data-alias="${alias}"]`);
      if (th) {
        th.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }
    }
    window.setTimeout(() => {
      setHighlightAlias((cur) => (cur === alias ? null : cur));
    }, 1400);
  }, []);

  const runDataQuery = useCallback(
    async (
      exactPreset?: SavedBizQuery,
      override?: {
        tableName?: string;
        joins?: SapJoinClauseInput[];
        whereClause?: string;
        filters?: UiFilterRule[];
        filterJoin?: 'AND' | 'OR';
        fields?: string[];
        maxRows?: number;
        sql?: string;
        traceIndex?: number;
      },
    ) => {
      if (!selectedServer) return;
      const isPresetRun = Boolean(exactPreset);
      const tName = (
        override?.tableName ?? (isPresetRun ? (exactPreset?.tableName ?? '') : tableName)
      )
        .trim()
        .toUpperCase();
      const activeJoins = (
        override?.joins ?? (isPresetRun ? (exactPreset?.joins ?? []) : joins)
      ).filter((j) => j.tableName.trim().length > 0);
      const sqlToRun = (
        override?.sql ??
        (isPresetRun
          ? (exactPreset?.sql ?? '')
          : showAdvancedSql
            ? customSql
            : '')
      ).trim();

      const effFilters = override?.filters ?? (isPresetRun ? exactPreset?.filters : undefined);
      const effFilterJoin = override?.filterJoin ?? (isPresetRun ? (exactPreset?.filterJoin ?? 'AND') : filterJoin);
      const presetFilterWhere = effFilters
        ? buildWhereFromFilters(effFilters, effFilterJoin, filterFieldMetaMap as Record<string, SapAlphaFieldHint>)
        : '';
      const effExplicitWhere = override?.whereClause ?? (isPresetRun ? (exactPreset?.whereClause ?? '') : undefined);
      const whereToRun =
        override || isPresetRun
          ? [presetFilterWhere, (effExplicitWhere ?? '').trim()].filter(Boolean).join(' AND ')
          : combinedWherePreview;
      const limit = override?.maxRows ?? exactPreset?.maxRows ?? maxRows;
      const effFields =
        override?.fields ??
        (isPresetRun
          ? exactPreset?.selectedFields ?? []
          : activeJoins.length > 0 || schema?.tableName === tName
            ? selectedFields
            : []);

      setQueryLoading(true);
      setQueryError(null);
      setSortCol(null);
      setSelectedRowIndices([]);
      setBatchPickerOpen(false);
      setDrillTarget(null);
      setDrillAnchor(null);
      setPeekRowIdx(null);
      try {
        const res = await abapDiffApi.querySapTableData({
          serverName: selectedServer,
          ...(tName ? { tableName: tName } : {}),
          ...(activeJoins.length > 0 ? { joins: activeJoins } : {}),
          ...(sqlToRun ? { sql: sqlToRun } : {}),
          ...(!sqlToRun && whereToRun ? { whereClause: whereToRun } : {}),
          ...(!sqlToRun && effFields.length > 0 ? { fields: effFields } : {}),
          maxRows: limit,
        });
        setQueryResult(res);
        // Ensure primary schema is loaded in background so pipeline + picker show Chinese labels seamlessly
        if (tName && !sqlToRun && !getCachedSchema(tName)) {
          void ensureTableSchema(tName, { updatePrimary: true }).catch(() => null);
        }
        if (typeof override?.traceIndex === 'number') {
          const targetIdx = override.traceIndex;
          setTraceSteps((prev) =>
            prev.map((step, i) => (i === targetIdx ? { ...step, queryResult: res } : step)),
          );
        } else if (activeTraceIdx >= 0) {
          setTraceSteps((prev) =>
            prev.map((step, i) =>
              i === activeTraceIdx
                ? {
                    ...step,
                    tableName: tName || step.tableName,
                    joins: activeJoins,
                    whereClause: effExplicitWhere ?? whereClause,
                    visualFilters: override?.filters ?? visualFilters,
                    filterJoin: effFilterJoin,
                    selectedFields: effFields,
                    maxRows: limit,
                    queryResult: res,
                  }
                : step,
            ),
          );
        }
      } catch (err) {
        setQueryError(err instanceof Error ? err.message : String(err));
      } finally {
        setQueryLoading(false);
      }
    },
    [
      activeTraceIdx,
      combinedWherePreview,
      customSql,
      ensureTableSchema,
      filterJoin,
      filterFieldMetaMap,
      getCachedSchema,
      joins,
      maxRows,
      schema?.tableName,
      selectedFields,
      selectedServer,
      showAdvancedSql,
      tableName,
      visualFilters,
      whereClause,
    ],
  );

  const applyPreset = (preset: SavedBizQuery) => {
    setActivePresetId(preset.id);
    setTraceSteps([]);
    setActiveTraceIdx(-1);
    setAddJoinOpen(false);
    setActiveConnectorAlias(null);
    setActiveNodeAlias(null);
    setTemplatesMenuOpen(false);
    const nextTable = (preset.tableName ?? '').trim().toUpperCase();
    if (nextTable) setTableName(nextTable);
    const nextJoins = preset.joins ?? [];
    setJoins(nextJoins);
    setWhereClause(preset.whereClause ?? '');
    const nextUiFilters: UiFilterRule[] = (preset.filters ?? []).map((f, idx) => ({
      ...f,
      id: `flt-${Date.now()}-${idx}`,
    }));
    setVisualFilters(nextUiFilters);
    setFilterJoin(preset.filterJoin ?? 'AND');
    setShowFiltersPanel(nextUiFilters.length > 0);
    setCustomSql(preset.sql ?? '');
    setShowAdvancedSql(Boolean(preset.sql));
    if (preset.maxRows) setMaxRows(preset.maxRows);
    setSelectedFields(preset.selectedFields ?? []);
    if (nextTable && !preset.sql) {
      void ensureTableSchema(nextTable, { updatePrimary: true });
    }
    for (const j of nextJoins) {
      if (j.tableName) void ensureTableSchema(j.tableName);
    }
    void runDataQuery(preset);
  };

  const handleAddVisualFilter = () => {
    setShowFiltersPanel(true);
    const cleanTable = tableName.trim().toUpperCase();
    if (cleanTable && schema?.tableName !== cleanTable && !schemaLoading) {
      void loadSchema(cleanTable);
    }
    const firstField =
      schema?.fields.find((f) => f.fieldName !== 'MANDT' && f.fieldName !== 'CLIENT')?.fieldName ?? '';
    const defaultField = joins.length > 0 && firstField ? `T1~${firstField}` : firstField;
    setVisualFilters((prev) => [
      ...prev,
      { id: `flt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, field: defaultField, op: 'eq', value: '' },
    ]);
  };

  /**
   * One-click smart table join: loads schema, auto-infers LEFT/INNER & ON pairs,
   * selects smart preview columns (no MANDT pollution), and immediately runs query.
   */
  const handleSmartAddJoin = async (opts: {
    tableName: string;
    sourceAlias?: string;
    leftField?: string;
    rightField?: string;
    joinType?: 'INNER' | 'LEFT';
    autoRun?: boolean;
  }) => {
    const targetTable = opts.tableName.trim().toUpperCase();
    const baseClean = tableName.trim().toUpperCase();
    if (!targetTable || !baseClean || !selectedServer) return;

    // If this table is already in the pipeline, highlight & focus its columns instead of duplicating
    if (targetTable === baseClean) {
      setAddJoinOpen(false);
      scrollToTableAlias('T1');
      return;
    }
    const existingJoin = joins.find((j) => j.tableName.trim().toUpperCase() === targetTable);
    if (existingJoin) {
      setAddJoinOpen(false);
      setDrillTarget(null);
      setDrillAnchor(null);
      scrollToTableAlias(existingJoin.alias);
      return;
    }

    const nextAlias = nextAvailableJoinAlias(joins);
    if (!nextAlias) {
      setQueryError('最多支持 6 张表同时联查');
      return;
    }

    setAddJoinLoading(true);
    setQueryError(null);
    try {
      const [baseSchema, rightSchema, ...otherSchemas] = await Promise.all([
        ensureTableSchema(baseClean, { updatePrimary: true }).catch(() => null),
        ensureTableSchema(targetTable).catch(() => null),
        ...joins.map((j) => ensureTableSchema(j.tableName).catch(() => null)),
      ]);

      const existingList: Array<{ alias: string; tableName: string; schema: SapTableSchema | null }> = [
        { alias: 'T1', tableName: baseClean, schema: baseSchema },
        ...joins.map((j, idx) => ({
          alias: j.alias,
          tableName: j.tableName.trim().toUpperCase(),
          schema: otherSchemas[idx] ?? getCachedSchema(j.tableName),
        })),
      ];

      let onPairs: SapJoinPair[] = [];
      const explicitLeft = opts.leftField?.trim().toUpperCase();
      const explicitRight = opts.rightField?.trim().toUpperCase();
      if (explicitLeft && explicitRight) {
        const rightHasField = !rightSchema || rightSchema.fields.some((f) => f.fieldName === explicitRight);
        if (rightHasField) {
          onPairs = [
            {
              leftAlias: opts.sourceAlias || 'T1',
              leftField: explicitLeft,
              rightField: explicitRight,
            },
          ];
        }
      }
      if (onPairs.length === 0) {
        onPairs = suggestJoinPairs(existingList, rightSchema);
      }

      const srcEntry = existingList.find((e) => e.alias === (onPairs[0]?.leftAlias || opts.sourceAlias || 'T1'));
      const joinType = opts.joinType ?? inferDefaultJoinType(targetTable, srcEntry?.tableName || baseClean);
      const hasValidOn = onPairs.length > 0 && onPairs.every((p) => p.leftField && p.rightField);

      const newJoin: SapJoinClauseInput = {
        alias: nextAlias,
        tableName: targetTable,
        joinType,
        onPairs: hasValidOn ? onPairs : [{ leftAlias: opts.sourceAlias || 'T1', leftField: '', rightField: '' }],
      };

      const nextJoins = [...joins, newJoin];

      const baseFilters =
        joins.length === 0
          ? visualFilters.map((f) => (f.field && !f.field.includes('~') ? { ...f, field: `T1~${f.field}` } : f))
          : visualFilters;

      // Migrate single-table columns cleanly (excluding MANDT/CLIENT to prevent count mismatch)
      const migratedBaseCols =
        joins.length === 0
          ? (selectedFields.length > 0
              ? selectedFields
                  .filter((f) => {
                    const bare = f.replace(/^T1~/, '');
                    return bare !== 'MANDT' && bare !== 'CLIENT';
                  })
                  .map((f) => (f.includes('~') ? f : `T1~${f}`))
              : pickSmartPreviewFields(baseSchema, { limit: 6 }).map((f) => `T1~${f}`))
          : selectedFields;

      const rightColLimit = joinType === 'LEFT' ? 3 : 4;
      const rightCols = pickSmartPreviewFields(rightSchema, {
        excludeFields: onPairs.map((p) => p.rightField),
        limit: rightColLimit,
      }).map((f) => `${nextAlias}~${f}`);

      const nextFields = Array.from(new Set([...migratedBaseCols, ...rightCols]));

      setJoins(nextJoins);
      setVisualFilters(baseFilters);
      setSelectedFields(nextFields);
      setAddJoinOpen(false);
      setAddJoinSearch('');
      setDrillTarget(null);
      setDrillAnchor(null);
      setShowAdvancedSql(false);

      if (hasValidOn && opts.autoRun !== false) {
        await runDataQuery(undefined, {
          tableName: baseClean,
          joins: nextJoins,
          whereClause,
          filters: baseFilters,
          filterJoin,
          fields: nextFields,
          maxRows,
        });
        scrollToTableAlias(nextAlias);
      } else if (!hasValidOn) {
        // Auto-open connector popover so user can pick ON fields immediately
        setActiveConnectorAlias(nextAlias);
      }
    } catch (err) {
      setQueryError(err instanceof Error ? err.message : String(err));
    } finally {
      setAddJoinLoading(false);
    }
  };

  const handleRemoveJoin = (alias: string) => {
    const nextJoins = joins.filter((j) => j.alias !== alias);
    setJoins(nextJoins);
    if (activeConnectorAlias === alias) setActiveConnectorAlias(null);
    if (activeNodeAlias === alias) setActiveNodeAlias(null);

    let nextFields: string[];
    let nextFilters: UiFilterRule[];
    if (nextJoins.length === 0) {
      setJoinFieldAliasTab('ALL');
      nextFields = selectedFields
        .filter((f) => f.startsWith('T1~') || !f.includes('~'))
        .map((f) => f.replace(/^T1~/, ''));
      nextFilters = visualFilters
        .filter((f) => !f.field.includes('~') || f.field.startsWith('T1~'))
        .map((f) => ({ ...f, field: f.field.replace(/^T1~/, '') }));
    } else {
      nextFields = selectedFields.filter((f) => !f.startsWith(`${alias}~`));
      nextFilters = visualFilters.filter((f) => !f.field.startsWith(`${alias}~`));
    }
    setSelectedFields(nextFields);
    setVisualFilters(nextFilters);

    if (queryResult) {
      void runDataQuery(undefined, {
        tableName: tableName.trim().toUpperCase(),
        joins: nextJoins,
        whereClause,
        filters: nextFilters,
        filterJoin,
        fields: nextFields,
        maxRows,
      });
    }
  };

  const handleRematchJoinOnPairs = async (alias: string) => {
    const idx = joins.findIndex((j) => j.alias === alias);
    if (idx < 0 || !selectedServer) return;
    const cleanTbl = joins[idx].tableName.trim().toUpperCase();
    if (!cleanTbl) return;
    try {
      const rightSchema = await ensureTableSchema(cleanTbl);
      const baseClean = tableName.trim().toUpperCase();
      const baseSchema = baseClean ? await ensureTableSchema(baseClean, { updatePrimary: true }).catch(() => null) : null;
      const existingList: Array<{ alias: string; schema: SapTableSchema | null }> = [];
      if (baseClean) existingList.push({ alias: 'T1', schema: baseSchema });
      for (let i = 0; i < idx; i += 1) {
        const prevTbl = joins[i].tableName.trim().toUpperCase();
        if (prevTbl) {
          const ps = await ensureTableSchema(prevTbl).catch(() => null);
          existingList.push({ alias: joins[i].alias, schema: ps });
        }
      }
      const matched = suggestJoinPairs(existingList, rightSchema);
      if (matched.length > 0) {
        setJoins((prev) =>
          prev.map((j) => (j.alias === alias ? { ...j, onPairs: matched } : j)),
        );
      }
    } catch (err) {
      setQueryError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleLoadAddJoinDdic = async (fieldOverride?: string) => {
    if (!selectedServer) return;
    const rawKey = (fieldOverride ?? addJoinDdicField).trim();
    const baseClean = tableName.trim().toUpperCase();
    let lookupTbl = baseClean;
    let lookupField = rawKey;
    if (rawKey.includes('~')) {
      const [al, fld] = rawKey.split('~', 2);
      const found = joinTablesMeta.find((jt) => jt.alias === al);
      lookupTbl = found?.tableName || baseClean;
      lookupField = fld;
    }
    if (!lookupTbl || !lookupField) return;
    setAddJoinDdicLoading(true);
    setAddJoinDdicError(null);
    try {
      const res = await abapDiffApi.getSapRelatedTables(selectedServer, lookupTbl, lookupField);
      setAddJoinDdicResult(res);
    } catch (err) {
      setAddJoinDdicError(err instanceof Error ? err.message : String(err));
    } finally {
      setAddJoinDdicLoading(false);
    }
  };

  const handleApplyJoinTemplate = async (tpl: CrossTableJoinTemplate) => {
    setTemplatesMenuOpen(false);
    setTplDraft(null);
    setTplDraftError(null);
    setAddJoinOpen(false);
    setActiveConnectorAlias(null);
    setActiveNodeAlias(null);
    setTraceSteps([]);
    setActiveTraceIdx(-1);
    setActivePresetId(null);
    setTableName(tpl.baseTable);
    setJoins(tpl.joins);
    setWhereClause('');
    setVisualFilters([]);
    setCustomSql('');
    setShowAdvancedSql(false);
    const [baseSchema, ...joinSchemas] = await Promise.all([
      ensureTableSchema(tpl.baseTable, { updatePrimary: true }).catch(() => null),
      ...tpl.joins.map((j) => ensureTableSchema(j.tableName).catch(() => null)),
    ]);
    const effFields =
      tpl.selectFields.length > 0
        ? tpl.selectFields
        : Array.from(
            new Set([
              ...pickSmartPreviewFields(baseSchema, { limit: 5 }).map((f) => `T1~${f}`),
              ...tpl.joins.flatMap((j, idx) =>
                pickSmartPreviewFields(joinSchemas[idx], {
                  excludeFields: j.onPairs.map((p) => p.rightField),
                  limit: 3,
                }).map((f) => `${j.alias}~${f}`),
              ),
            ]),
          );
    setSelectedFields(effFields);
    await runDataQuery(undefined, {
      tableName: tpl.baseTable,
      joins: tpl.joins,
      whereClause: '',
      filters: [],
      filterJoin: 'AND',
      fields: effFields,
      maxRows,
      sql: '',
    });
  };

  const handleOpenCellDrill = (
    colName: string,
    val: string,
    rowIdx?: number,
    explicitValues?: string[],
    anchorRect?: DOMRect,
  ) => {
    const cleanVal = val.trim();
    const vals = explicitValues && explicitValues.length > 0 ? explicitValues : cleanVal ? [cleanVal] : [];
    if (vals.length === 0) return;
    const colMeta = queryResult?.columns.find((c) => c.name === colName);
    const sourceTable = colMeta?.sourceTable || queryResult?.tableName || tableName.trim().toUpperCase();
    const sourceAlias = colMeta?.sourceAlias || 'T1';
    const sourceField = colMeta?.sourceField || colName;
    const candidates = vals.length === 1 ? extractDrillCandidates(sourceField, vals[0]) : [];
    const firstHint = candidates[0]?.fieldHint ?? sourceField;

    if (anchorRect && typeof window !== 'undefined') {
      const popWidth = 400;
      const popHeight = 320;
      const left = Math.max(12, Math.min(anchorRect.left, window.innerWidth - popWidth - 14));
      const preferBelow = anchorRect.bottom + 6 + popHeight <= window.innerHeight - 12;
      const top = preferBelow
        ? anchorRect.bottom + 6
        : Math.max(12, anchorRect.top - popHeight - 6);
      setDrillAnchor({ top, left });
    } else {
      setDrillAnchor(null);
    }

    setDrillTarget({
      sourceTable,
      sourceAlias,
      sourceField,
      values: vals,
      ...(typeof rowIdx === 'number' ? { activeRowIdx: rowIdx } : {}),
    });
    setDrillCandidateIdx(0);
    setDrillTargetField(firstHint);
    setDrillCustomTable('');
    setDdicFilter('');
    setCopiedDrillVal(false);
    setRelatedTablesResult(null);
    setRelatedTablesError(null);
  };

  const handleLoadRelatedTables = async (overrideTbl?: string, overrideField?: string) => {
    if (!selectedServer) return;
    const srcTbl = overrideTbl || drillTarget?.sourceTable;
    const srcField = overrideField || drillTarget?.sourceField;
    if (!srcTbl || !srcField) return;
    const candidates =
      drillTarget && drillTarget.values.length === 1
        ? extractDrillCandidates(drillTarget.sourceField, drillTarget.values[0])
        : [];
    const activeCand = candidates[drillCandidateIdx];
    setRelatedTablesLoading(true);
    setRelatedTablesError(null);
    try {
      const res = await abapDiffApi.getSapRelatedTables(selectedServer, srcTbl, srcField);
      setRelatedTablesResult(res);
      if (activeCand?.extraTableHint && !drillCustomTable) {
        setDrillCustomTable(activeCand.extraTableHint);
      }
    } catch (err) {
      setRelatedTablesError(err instanceof Error ? err.message : String(err));
    } finally {
      setRelatedTablesLoading(false);
    }
  };

  const handleDrillToTable = async (
    targetTblRaw: string,
    targetFieldRaw?: string,
    explicitValues?: string[],
  ) => {
    const nextTable = targetTblRaw.trim().toUpperCase();
    if (!nextTable) return;

    let valuesToPass: string[] = [];
    let fieldOnTarget = (targetFieldRaw || '').trim().toUpperCase();

    if (explicitValues && explicitValues.length > 0) {
      valuesToPass = explicitValues;
    } else if (drillTarget) {
      const candidates =
        drillTarget.values.length === 1
          ? extractDrillCandidates(drillTarget.sourceField, drillTarget.values[0])
          : [];
      const activeCand = candidates[drillCandidateIdx];
      valuesToPass =
        drillTarget.values.length > 1
          ? drillTarget.values
          : [activeCand?.value ?? drillTarget.values[0]].filter(Boolean);
      if (!fieldOnTarget) {
        fieldOnTarget = (drillTargetField || activeCand?.fieldHint || drillTarget.sourceField).trim().toUpperCase();
      }
    }

    if (valuesToPass.length === 0 || !fieldOnTarget) return;

    const curSnapshot: TraceSnapshot = {
      id: `tr-${Date.now()}-cur`,
      tableName: tableName.trim().toUpperCase(),
      joins,
      whereClause,
      visualFilters,
      filterJoin,
      selectedFields,
      maxRows,
      queryResult,
    };

    const nextFilter: UiFilterRule = {
      id: `flt-${Date.now()}-drill`,
      field: fieldOnTarget,
      op: valuesToPass.length > 1 ? 'in' : 'eq',
      value: valuesToPass.join(', '),
    };

    const baseSteps =
      traceSteps.length === 0
        ? [curSnapshot]
        : traceSteps.slice(0, (activeTraceIdx >= 0 ? activeTraceIdx : traceSteps.length - 1) + 1);
    baseSteps[baseSteps.length - 1] = curSnapshot;

    const nextStepSnapshot: TraceSnapshot = {
      id: `tr-${Date.now()}-next`,
      tableName: nextTable,
      joins: [],
      whereClause: '',
      visualFilters: [nextFilter],
      filterJoin: 'AND',
      selectedFields: [],
      maxRows,
      queryResult: null,
      note: `${fieldOnTarget} ${valuesToPass.length > 1 ? `IN (${valuesToPass.length})` : `= ${valuesToPass[0]}`}`,
    };

    const nextSteps = [...baseSteps, nextStepSnapshot];
    const nextIdx = nextSteps.length - 1;
    setTraceSteps(nextSteps);
    setActiveTraceIdx(nextIdx);

    setTableName(nextTable);
    setJoins([]);
    setWhereClause('');
    setVisualFilters([nextFilter]);
    setFilterJoin('AND');
    setShowFiltersPanel(true);
    setCustomSql('');
    setShowAdvancedSql(false);
    setActivePresetId(null);
    setBatchPickerOpen(false);
    setPeekRowIdx(null);

    const loaded = await ensureTableSchema(nextTable, { updatePrimary: true }).catch(() => null);
    const nextSelFields = loaded
      ? loaded.fields
          .filter((f) => f.fieldName !== 'MANDT' && f.fieldName !== 'CLIENT')
          .slice(0, 12)
          .map((f) => f.fieldName)
      : [];
    setSelectedFields(nextSelFields);

    await runDataQuery(undefined, {
      tableName: nextTable,
      joins: [],
      whereClause: '',
      filters: [nextFilter],
      filterJoin: 'AND',
      fields: nextSelFields,
      maxRows,
      sql: '',
      traceIndex: nextIdx,
    });
  };

  const handleRestoreTraceStep = (idx: number) => {
    const snap = traceSteps[idx];
    if (!snap) return;
    setActiveTraceIdx(idx);
    applyTraceSnapshot(snap);
  };

  const handleResetTrace = () => {
    setTraceSteps([]);
    setActiveTraceIdx(-1);
  };

  const applyTraceSnapshot = (snap: TraceSnapshot) => {
    setTableName(snap.tableName);
    setJoins(snap.joins);
    setWhereClause(snap.whereClause);
    setVisualFilters(snap.visualFilters);
    setFilterJoin(snap.filterJoin);
    setShowFiltersPanel(snap.visualFilters.length > 0);
    setSelectedFields(snap.selectedFields);
    setMaxRows(snap.maxRows);
    setQueryResult(snap.queryResult);
    setDrillTarget(null);
    setDrillAnchor(null);
    setPeekRowIdx(null);
    setSelectedRowIndices([]);
    setBatchPickerOpen(false);
    const cached = getCachedSchema(snap.tableName);
    if (cached) setSchema(cached);
    else void ensureTableSchema(snap.tableName, { updatePrimary: true });
  };

  const handleRemoveTraceStep = (idx: number) => {
    const remaining = traceSteps.filter((_, i) => i !== idx);
    if (remaining.length === 0) {
      handleResetTrace();
      return;
    }
    setTraceSteps(remaining);
    if (idx === activeTraceIdx) {
      const nextIdx = Math.max(0, Math.min(idx - 1, remaining.length - 1));
      setActiveTraceIdx(nextIdx);
      applyTraceSnapshot(remaining[nextIdx]);
    } else if (idx < activeTraceIdx) {
      setActiveTraceIdx(activeTraceIdx - 1);
    }
  };

  const buildFavoriteDraftFromCurrent = (id: string, label: string, pinned = false): SavedBizQuery => {
    const cleanFilters: BizFilterRule[] = visualFilters
      .filter((f) => f.field.trim().length > 0)
      .map(({ field, op, value }) => ({ field: field.trim().toUpperCase(), op, value }));
    const activeJoins = joins.filter((j) => j.tableName.trim().length > 0);
    return {
      id,
      label,
      ...(tableName.trim() ? { tableName: tableName.trim().toUpperCase() } : {}),
      ...(activeJoins.length > 0 ? { joins: activeJoins } : {}),
      ...(selectedFields.length > 0 ? { selectedFields } : {}),
      ...(whereClause.trim() ? { whereClause: whereClause.trim() } : {}),
      ...(cleanFilters.length > 0 ? { filters: cleanFilters, filterJoin } : {}),
      ...(showAdvancedSql && customSql.trim() ? { sql: customSql.trim() } : {}),
      maxRows,
      pinned,
    };
  };

  const persistQueryFavorites = (next: SavedBizQuery[]) => {
    const sorted = sortFavoritesByPin(next);
    setSavedQueries(sorted);
    writeSavedQueries(sorted);
    if (activePresetId && !sorted.some((q) => q.id === activePresetId)) {
      setActivePresetId(null);
    }
    if (editingFavId && !sorted.some((q) => q.id === editingFavId)) {
      setEditingFavId(null);
    }
  };

  const persistPanoFavorites = (next: SavedPanoramaFavorite[]) => {
    const sorted = sortFavoritesByPin(next);
    setPanoFavorites(sorted);
    writeSavedPanoramaFavorites(sorted);
    if (activePanoFavId && !sorted.some((p) => p.id === activePanoFavId)) {
      setActivePanoFavId(null);
    }
    if (editingPanoFavId && !sorted.some((p) => p.id === editingPanoFavId)) {
      setEditingPanoFavId(null);
    }
  };

  const visibleQueryFavorites = useMemo(
    () =>
      sortFavoritesByPin(savedQueries).filter((q) =>
        isFavoriteVisibleForServer(q.serverName, selectedServer),
      ),
    [savedQueries, selectedServer],
  );

  const visiblePanoFavorites = useMemo(
    () =>
      sortFavoritesByPin(panoFavorites).filter((p) =>
        isFavoriteVisibleForServer(p.serverName, selectedServer),
      ),
    [panoFavorites, selectedServer],
  );

  const handleSaveAsNewFavorite = () => {
    const label = presetNameInput.trim() || `${tableName.trim().toUpperCase() || '自定义'} 台账`;
    const newId = `fav-${Date.now()}`;
    const nextItem = buildFavoriteDraftFromCurrent(newId, label, false);
    const next = upsertFavoriteItem(savedQueries, nextItem);
    persistQueryFavorites(next);
    setActivePresetId(newId);
    setPresetNameInput('');
    setShowSaveBar(false);
    setEditingFavId(null);
  };

  const handleUpdateFavorite = (targetId: string) => {
    const old = savedQueries.find((q) => q.id === targetId);
    if (!old) return;
    const label = presetNameInput.trim() || old.label;
    const updated: SavedBizQuery = {
      ...buildFavoriteDraftFromCurrent(old.id, label, old.pinned),
      ...(old.serverName ? { serverName: old.serverName } : {}),
      ...(old.note ? { note: old.note } : {}),
      updatedAt: new Date().toISOString(),
    };
    persistQueryFavorites(upsertFavoriteItem(savedQueries, updated));
    setPresetNameInput('');
    setShowSaveBar(false);
    setEditingFavId(null);
  };

  const buildPanoFavoriteDraft = (id: string, label: string, pinned = false): SavedPanoramaFavorite => ({
    id,
    label,
    docType: panoType,
    docNumber: panoDoc.trim().toUpperCase(),
    ...(panoBukrs.trim() ? { companyCode: panoBukrs.trim().toUpperCase() } : {}),
    ...(panoGjahr.trim() ? { fiscalYear: panoGjahr.trim() } : {}),
    pinned,
    updatedAt: new Date().toISOString(),
  });

  const handleSaveNewPanoFavorite = () => {
    const cleanDoc = panoDoc.trim().toUpperCase();
    if (!cleanDoc) return;
    const label = panoFavNameInput.trim() || `${panoType} ${cleanDoc}`;
    const newId = `fav-p-${Date.now()}`;
    const item = buildPanoFavoriteDraft(newId, label, false);
    persistPanoFavorites(upsertFavoriteItem(panoFavorites, item));
    setActivePanoFavId(newId);
    setPanoFavNameInput('');
    setShowPanoSaveBar(false);
    setEditingPanoFavId(null);
  };

  const handleUpdatePanoFavorite = (targetId: string) => {
    const old = panoFavorites.find((p) => p.id === targetId);
    if (!old || !panoDoc.trim()) return;
    const label = panoFavNameInput.trim() || old.label;
    const updated: SavedPanoramaFavorite = {
      ...buildPanoFavoriteDraft(old.id, label, old.pinned),
      ...(old.serverName ? { serverName: old.serverName } : {}),
      ...(old.note ? { note: old.note } : {}),
    };
    persistPanoFavorites(upsertFavoriteItem(panoFavorites, updated));
    setPanoFavNameInput('');
    setShowPanoSaveBar(false);
    setEditingPanoFavId(null);
  };

  // ── 1b. Document 360 Panorama & Demo Sample Helpers ──────────────────────
  const runDocumentPanorama = useCallback(
    async (override?: {
      docType?: SapDocPanoramaType;
      docNumber?: string;
      companyCode?: string;
      fiscalYear?: string;
    }) => {
      const targetType = override?.docType ?? panoType;
      const targetDoc = (override?.docNumber ?? panoDoc).trim().toUpperCase();
      const targetBukrs = (override?.companyCode ?? panoBukrs).trim().toUpperCase();
      const targetGjahr = (override?.fiscalYear ?? panoGjahr).trim();
      if (!selectedServer || !targetDoc) return;
      setPanoLoading(true);
      setPanoError(null);
      try {
        const res = await abapDiffApi.getSapDocumentPanorama(selectedServer, {
          docType: targetType,
          docNumber: targetDoc,
          ...(targetBukrs ? { companyCode: targetBukrs } : {}),
          ...(targetGjahr ? { fiscalYear: targetGjahr } : {}),
        });
        setPanoResult(res);
      } catch (err) {
        setPanoResult(null);
        setPanoError(err instanceof Error ? err.message : String(err));
      } finally {
        setPanoLoading(false);
      }
    },
    [panoBukrs, panoDoc, panoGjahr, panoType, selectedServer],
  );

  const openDocumentPanorama = useCallback(
    (docType: SapDocPanoramaType, docNumber: string, opts?: { companyCode?: string; fiscalYear?: string; runNow?: boolean }) => {
      setSubView('panorama');
      setPanoType(docType);
      setPanoDoc(docNumber.trim().toUpperCase());
      setPanoBukrs(opts?.companyCode ?? '');
      setPanoGjahr(opts?.fiscalYear ?? '');
      if (opts?.runNow !== false) {
        void runDocumentPanorama({
          docType,
          docNumber: docNumber.trim().toUpperCase(),
          companyCode: opts?.companyCode ?? '',
          fiscalYear: opts?.fiscalYear ?? '',
        });
      }
    },
    [runDocumentPanorama],
  );

  const loadDemoDataQuery = () => {
    const srv = selectedServer || 'abap-adt-cspc-100';
    setTableName('EKBE');
    setJoins([]);
    setWhereClause('');
    setSchema(SAMPLE_DEMO_EKBE_SCHEMA);
    setSchemaCache((prev) => ({ ...prev, [`${srv}:EKBE`]: SAMPLE_DEMO_EKBE_SCHEMA }));
    setSelectedFields(SAMPLE_DEMO_EKBE_SCHEMA.fields.map((f) => f.fieldName));
    setVisualFilters([
      { id: `flt-demo-1`, field: 'MATNR', op: 'eq', value: '47010903' },
      { id: `flt-demo-2`, field: 'VGABE', op: 'eq', value: '1' },
    ]);
    setFilterJoin('AND');
    setShowFiltersPanel(true);
    setShowAdvancedSql(false);
    setQueryError(null);
    setQueryResult(createDemoQueryResult(srv));
  };

  const loadDemoPanorama = (kind: 'po_issue' | 'so_blocked') => {
    const cases = createDemoPanoramaCases(selectedServer || 'abap-adt-cspc-100');
    const picked = cases[kind];
    setPanoType(picked.docType);
    setPanoDoc(picked.docNumber);
    setPanoError(null);
    setPanoResult(picked);
  };

  // Global outside-click & Escape dismiss for popovers
  useEffect(() => {
    const anyOpen =
      fieldPickerOpen ||
      addJoinOpen ||
      Boolean(activeConnectorAlias) ||
      Boolean(activeNodeAlias) ||
      templatesMenuOpen ||
      Boolean(drillTarget) ||
      batchPickerOpen;
    if (!anyOpen) return;

    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (fieldPickerOpen && fieldPickerRef.current && !fieldPickerRef.current.contains(target)) {
        setFieldPickerOpen(false);
      }
      if (
        (addJoinOpen || activeConnectorAlias || activeNodeAlias) &&
        pipelineRef.current &&
        !pipelineRef.current.contains(target)
      ) {
        setAddJoinOpen(false);
        setActiveConnectorAlias(null);
        setActiveNodeAlias(null);
      }
      if (templatesMenuOpen && templatesMenuRef.current && !templatesMenuRef.current.contains(target)) {
        setTemplatesMenuOpen(false);
      }
      if (drillTarget && cellPopoverRef.current && !cellPopoverRef.current.contains(target)) {
        // Don't prematurely swallow if clicking another drillable cell; its own onClick will update
        const el = target as HTMLElement | null;
        if (!el?.closest?.('.abap-biz-cell-drillable')) {
          setDrillTarget(null);
          setDrillAnchor(null);
        }
      }
      if (batchPickerOpen && batchBarRef.current && !batchBarRef.current.contains(target)) {
        setBatchPickerOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFieldPickerOpen(false);
        setAddJoinOpen(false);
        setActiveConnectorAlias(null);
        setActiveNodeAlias(null);
        setTemplatesMenuOpen(false);
        setDrillTarget(null);
        setDrillAnchor(null);
        setBatchPickerOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [
    activeConnectorAlias,
    activeNodeAlias,
    addJoinOpen,
    batchPickerOpen,
    drillTarget,
    fieldPickerOpen,
    templatesMenuOpen,
  ]);

  // All selectable fields across all active tables (excluding MANDT/CLIENT for clean UX & accurate count)
  const pickerAllTablesFields = useMemo(() => {
    if (joins.length === 0) {
      return (schema?.fields ?? [])
        .filter((f) => f.fieldName !== 'MANDT' && f.fieldName !== 'CLIENT')
        .map((f) => ({
          ...f,
          selectKey: f.fieldName,
          alias: 'T1',
          tableName: schema?.tableName ?? tableName.trim().toUpperCase(),
        }));
    }
    const list: Array<SapTableSchema['fields'][number] & { selectKey: string; alias: string; tableName: string }> = [];
    for (const entry of joinTablesMeta) {
      if (!entry.schema) continue;
      for (const f of entry.schema.fields) {
        if (f.fieldName === 'MANDT' || f.fieldName === 'CLIENT') continue;
        list.push({
          ...f,
          selectKey: `${entry.alias}~${f.fieldName}`,
          alias: entry.alias,
          tableName: entry.tableName,
        });
      }
    }
    return list;
  }, [joinTablesMeta, joins.length, schema, tableName]);

  const pickerAllFields = useMemo(() => {
    if (joins.length === 0 || joinFieldAliasTab === 'ALL') return pickerAllTablesFields;
    return pickerAllTablesFields.filter((f) => f.alias === joinFieldAliasTab);
  }, [joinFieldAliasTab, joins.length, pickerAllTablesFields]);

  // Accurate selected count (never exceeds total count!)
  const selectedVisibleCount = useMemo(() => {
    const validSet = new Set(pickerAllTablesFields.map((f) => f.selectKey));
    return selectedFields.filter((k) => validSet.has(k)).length;
  }, [pickerAllTablesFields, selectedFields]);

  const pickerFilteredFields = useMemo(() => {
    const q = fieldSearch.trim().toLowerCase();
    return pickerAllFields.filter((f) => {
      if (fieldFilterMode === 'selected' && !selectedFields.includes(f.selectKey)) return false;
      if (fieldFilterMode === 'key' && !f.isKey) return false;
      if (fieldFilterMode === 'custom' && !/^(Z|YY)/i.test(f.fieldName)) return false;
      if (!q) return true;
      return (
        f.fieldName.toLowerCase().includes(q) ||
        f.selectKey.toLowerCase().includes(q) ||
        (f.description ?? '').toLowerCase().includes(q) ||
        (f.dataElement ?? '').toLowerCase().includes(q)
      );
    });
  }, [fieldFilterMode, fieldSearch, pickerAllFields, selectedFields]);

  const filteredSortedRows = useMemo(() => {
    if (!queryResult) return [];
    const needle = rowFilter.trim().toLowerCase();
    let list = queryResult.rows;
    if (needle) {
      list = list.filter((r) =>
        queryResult.columns.some((c) => String(r[c.name] ?? '').toLowerCase().includes(needle)),
      );
    }
    if (sortCol) {
      list = [...list].sort((a, b) => {
        const av = String(a[sortCol] ?? '');
        const bv = String(b[sortCol] ?? '');
        const cmp = av.localeCompare(bv, undefined, { numeric: true });
        return sortAsc ? cmp : -cmp;
      });
    }
    return list;
  }, [queryResult, rowFilter, sortAsc, sortCol]);

  // ── 2. Cross-System Compare Actions ──────────────────────────────────────
  const runCompare = useCallback(async () => {
    const clean = compareTable.trim().toUpperCase();
    if (!clean || !compareServerA || !compareServerB) return;
    setCompareLoading(true);
    setCompareError(null);
    try {
      const res = await abapDiffApi.compareSapTableData({
        serverA: compareServerA,
        serverB: compareServerB,
        tableName: clean,
        whereClause: compareWhere.trim() || undefined,
        maxRows: 200,
      });
      setCompareResult(res);
    } catch (err) {
      setCompareResult(null);
      setCompareError(err instanceof Error ? err.message : String(err));
    } finally {
      setCompareLoading(false);
    }
  }, [compareServerA, compareServerB, compareTable, compareWhere]);

  // ── 3. SM37 Jobs Actions ─────────────────────────────────────────────────
  const loadJobs = useCallback(async () => {
    if (!selectedServer) return;
    setJobsLoading(true);
    setJobsError(null);
    setSpoolData(null);
    try {
      const res = await abapDiffApi.listSapJobs(selectedServer, {
        program: jobProgram.trim() || undefined,
        user: jobUser.trim() || undefined,
        status: jobStatus.trim() || undefined,
        limit: 20,
      });
      setJobs(res.jobs);
    } catch (err) {
      setJobs([]);
      setJobsError(err instanceof Error ? err.message : String(err));
    } finally {
      setJobsLoading(false);
    }
  }, [jobProgram, jobStatus, jobUser, selectedServer]);

  const handleReadSpool = async (spoolNo: string) => {
    if (!selectedServer || !spoolNo) return;
    setSpoolLoading(true);
    try {
      const res = await abapDiffApi.readSapSpool(selectedServer, spoolNo);
      setSpoolData(res);
    } catch (err) {
      setSpoolData({
        spoolNumber: spoolNo,
        rawText: `读取失败：${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setSpoolLoading(false);
    }
  };

  // ── 4. Sandbox Actions ───────────────────────────────────────────────────
  const loadFunctionMeta = async () => {
    const clean = fnName.trim().toUpperCase();
    if (!clean || !selectedServer) return;
    setFnMetaLoading(true);
    setFnMetaError(null);
    try {
      const res = await abapDiffApi.describeSapFunction(selectedServer, clean);
      setFnMeta(res);
      const firstTableParam = res.params.find((p) => p.paramType === 'T' && p.name !== 'RETURN');
      if (firstTableParam) setBatchTableParam(firstTableParam.name);
    } catch (err) {
      setFnMetaError(err instanceof Error ? err.message : String(err));
    } finally {
      setFnMetaLoading(false);
    }
  };

  const parsedBatchRows = useMemo(
    () => parseTabularPasteText(batchPasteText),
    [batchPasteText],
  );

  const handleRunSandbox = async () => {
    if (!selectedServer || writeGuard.blocked) return;
    const cleanFn = fnName.trim().toUpperCase();
    if (!cleanFn) return;
    let parsedParams: Record<string, unknown> = {};
    try {
      parsedParams = fnParamsJson.trim() ? JSON.parse(fnParamsJson) : {};
    } catch {
      setExecError('主参数 JSON 格式有误，请检查括号与引号');
      return;
    }

    const tables: Record<string, Array<Record<string, unknown>>> = {};
    const tblKey = batchTableParam.trim().toUpperCase();
    if (tblKey && parsedBatchRows.length > 0) {
      tables[tblKey] = parsedBatchRows;
    }

    setExecLoading(true);
    setExecError(null);
    try {
      const res = await abapDiffApi.executeSapFunction({
        serverName: selectedServer,
        functionName: cleanFn,
        params: parsedParams,
        tables,
        mode: execMode,
        testRun: testRunOnly,
        commit: autoCommit && !testRunOnly,
      });
      const summaryMsg =
        res.returnMessages.map((m) => `[${m.type || 'I'}] ${m.message}`).join(' ; ') ||
        (res.success ? '执行完成（无异常消息）' : '执行完成但返回异常');
      setSandboxLedger((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          executedAt: res.executedAt,
          serverName: res.serverName,
          functionName: res.functionName,
          mode: res.mode,
          testRun: res.testRun,
          success: res.success,
          durationMs: res.durationMs,
          summary: summaryMsg.slice(0, 200),
          messages: res.returnMessages,
          rawText: res.rawText,
        },
        ...prev,
      ]);
    } catch (err) {
      setExecError(err instanceof Error ? err.message : String(err));
    } finally {
      setExecLoading(false);
    }
  };

  return (
    <div className="abap-explorer-wrap">
      {/* Business Workbench Sub-navigation */}
      <div className="abap-diff-subbar" style={{ gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <CustomSelect
            options={serverOptions}
            value={selectedServer}
            onChange={(val) => setSelectedServer(val)}
            menuMinWidth={240}
            title="选择目标 SAP 系统"
          />
          <div className="abap-diff-segmented">
            <button
              type="button"
              className={`abap-diff-seg-btn ${subView === 'data' ? 'active' : ''}`}
              onClick={() => setSubView('data')}
            >
              数据查询
            </button>
            <button
              type="button"
              className={`abap-diff-seg-btn ${subView === 'panorama' ? 'active' : ''}`}
              onClick={() => setSubView('panorama')}
            >
              单据全景
            </button>
            <button
              type="button"
              className={`abap-diff-seg-btn ${subView === 'compare' ? 'active' : ''}`}
              onClick={() => setSubView('compare')}
            >
              跨端对数
            </button>
            <button
              type="button"
              className={`abap-diff-seg-btn ${subView === 'logs' ? 'active' : ''}`}
              onClick={() => {
                setSubView('logs');
                if (jobs.length === 0 && !jobsLoading) void loadJobs();
              }}
            >
              后台作业
            </button>
            <button
              type="button"
              className={`abap-diff-seg-btn ${subView === 'sandbox' ? 'active' : ''}`}
              onClick={() => setSubView('sandbox')}
            >
              造数沙盒
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {touchedObjects.length > 0 && (
            <button
              type="button"
              className="abap-diff-btn sm"
              onClick={() =>
                onCopyPrompt?.(
                  buildBusinessUatChecklistPrompt(sessionTitle, touchedObjects, defaultTransport),
                  'UAT 业务验收清单提示词',
                )
              }
              title="根据当前追踪到的代码/配置变动，让 AI 用业务语言生成 UAT 验收清单"
            >
              生成 UAT 验收清单
            </button>
          )}
        </div>
      </div>

      {/* ── 1. 业务查数台（Web SE16N） ──────────────────────────────────────── */}
      {subView === 'data' && (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', padding: 12, gap: 10, overflow: 'hidden' }}>
          {/* Favorites / Saved台账 Bar */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 11, color: 'var(--abap-text-3)', fontWeight: 600 }}>收藏台账：</span>
            {visibleQueryFavorites.map((p) => {
              const isAct = activePresetId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  className="abap-biz-preset-chip"
                  style={{
                    cursor: 'pointer',
                    ...(isAct ? { borderColor: 'var(--abap-accent)', color: 'var(--abap-accent)', fontWeight: 600 } : {}),
                  }}
                  onClick={() => applyPreset(p)}
                  title={p.note || (p.tableName ? `${p.tableName}${p.whereClause ? ` · ${p.whereClause}` : ''}` : p.label)}
                >
                  {p.pinned ? '★ ' : ''}
                  {p.label}
                </button>
              );
            })}
            <button
              type="button"
              className="abap-diff-btn sm"
              onClick={() => {
                setShowSaveBar((v) => !v);
                if (!showSaveBar) {
                  const cur = savedQueries.find((q) => q.id === activePresetId);
                  setPresetNameInput(cur?.label ?? `${tableName.trim().toUpperCase() || '查询'} 台账`);
                  setEditingFavId(cur?.id ?? null);
                }
              }}
            >
              ☆ 收藏当前
            </button>
            <button
              type="button"
              className="abap-diff-btn sm ghost"
              onClick={() => setFavoritesModalTab('data')}
            >
              管理收藏夹 ({savedQueries.length})
            </button>
          </div>

          {/* Save / Edit Favorite Strip */}
          {showSaveBar && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                flexWrap: 'wrap',
                padding: '7px 10px',
                borderRadius: 6,
                border: '1px solid var(--abap-border)',
                background: 'var(--abap-surface-subtle)',
              }}
            >
              <span style={{ fontSize: 11.5, fontWeight: 600 }}>
                {editingFavId ? '编辑/更新台账收藏：' : '保存当前查询到收藏夹：'}
              </span>
              <input
                type="text"
                className="abap-diff-search"
                style={{ width: 200, paddingLeft: 8 }}
                placeholder="输入台账名称，例如：MMI033 领料台账"
                value={presetNameInput}
                onChange={(e) => setPresetNameInput(e.target.value)}
              />
              {editingFavId && (
                <button
                  type="button"
                  className="abap-diff-btn sm primary"
                  onClick={() => handleUpdateFavorite(editingFavId)}
                >
                  更新原收藏
                </button>
              )}
              <button
                type="button"
                className={`abap-diff-btn sm ${editingFavId ? '' : 'primary'}`}
                onClick={handleSaveAsNewFavorite}
              >
                {editingFavId ? '另存为新收藏' : '保存收藏'}
              </button>
              <button
                type="button"
                className="abap-diff-btn sm ghost"
                onClick={() => {
                  setShowSaveBar(false);
                  setEditingFavId(null);
                }}
              >
                取消
              </button>
            </div>
          )}

          {/* Trace Drilldown Breadcrumb */}
          {traceSteps.length > 0 && (
            <div className="abap-biz-trace-bar">
              <span style={{ fontWeight: 600, color: 'var(--abap-text-2)' }}>追踪路径：</span>
              {traceSteps.map((step, idx) => (
                <React.Fragment key={step.id}>
                  {idx > 0 && <span style={{ color: 'var(--abap-text-3)' }}>→</span>}
                  <div className={`abap-biz-trace-step ${idx === activeTraceIdx ? 'active' : ''}`}>
                    <button
                      type="button"
                      className="abap-biz-trace-step-btn"
                      onClick={() => handleRestoreTraceStep(idx)}
                      title={step.note ? `${step.tableName} (${step.note})` : step.tableName}
                    >
                      <span>
                        {idx + 1}. {step.tableName}
                        {step.joins.length > 0 ? `+${step.joins.length}表` : ''}
                      </span>
                      {step.note && (
                        <span style={{ color: 'var(--abap-text-3)', maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          ({step.note})
                        </span>
                      )}
                      {step.queryResult && (
                        <span style={{ opacity: 0.75 }}>· {step.queryResult.rowCount}行</span>
                      )}
                    </button>
                    <button
                      type="button"
                      className="abap-biz-trace-step-del"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveTraceStep(idx);
                      }}
                      title={`删除第 ${idx + 1} 步并${idx === activeTraceIdx ? '回到上一步' : '保留当前视图'}`}
                    >
                      ✕
                    </button>
                  </div>
                </React.Fragment>
              ))}
              <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 4 }}>
                {activeTraceIdx > 0 && (
                  <button
                    type="button"
                    className="abap-diff-btn sm ghost"
                    onClick={() => handleRemoveTraceStep(activeTraceIdx)}
                    title="删掉当前这一步并返回上一步"
                  >
                    撤回此步
                  </button>
                )}
                <button
                  type="button"
                  className="abap-diff-btn sm ghost"
                  onClick={handleResetTrace}
                  title="清空追踪路径记录（保留当前查询结果）"
                >
                  重置路径
                </button>
              </div>
            </div>
          )}

          {/* Unified Primary Query Bar */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
              <input
                type="text"
                className="abap-diff-search"
                style={{ width: 142, paddingLeft: 9, paddingRight: 24, fontFamily: 'var(--abap-mono)', fontWeight: 600 }}
                placeholder="表名如 EKKO / Z*"
                value={tableName}
                onChange={(e) => {
                  const nextTbl = e.target.value.toUpperCase();
                  setTableName(nextTbl);
                  setActivePresetId(null);
                }}
                onBlur={() => {
                  const clean = tableName.trim().toUpperCase();
                  if (clean && !getCachedSchema(clean) && !schemaLoading) {
                    void ensureTableSchema(clean, { updatePrimary: true }).catch(() => null);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void runDataQuery();
                }}
              />
              <button
                type="button"
                className="abap-biz-inline-icon-btn"
                disabled={schemaLoading || !tableName.trim()}
                onClick={() => void loadSchema()}
                title="重新加载中文字段字典"
              >
                {schemaLoading ? '…' : '↻'}
              </button>
            </div>
            <button
              type="button"
              className={`abap-diff-btn sm ${reverseSearchOpen ? 'active' : ''}`}
              onClick={() => setReverseSearchOpen(true)}
              title="按中文字段名反查透明表或按单号探测落表"
            >
              反向搜表
            </button>
            <button
              type="button"
              className={`abap-diff-btn sm ${showFiltersPanel || visualFilters.length > 0 ? 'active' : ''}`}
              onClick={() => {
                if (visualFilters.length === 0) {
                  handleAddVisualFilter();
                } else {
                  setShowFiltersPanel((v) => !v);
                }
              }}
            >
              筛选{visualFilters.length > 0 ? ` (${visualFilters.length})` : ''}
            </button>
            <input
              type="text"
              className="abap-diff-search"
              style={{ flex: 1, minWidth: 150, paddingLeft: 9, fontFamily: 'var(--abap-mono)' }}
              placeholder={joins.length > 0 ? 'WHERE 条件（如 T1~BUKRS = \'1000\'）' : 'WHERE 条件（可选）'}
              value={whereClause}
              onChange={(e) => setWhereClause(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void runDataQuery();
              }}
            />
            {(whereClause.trim() || visualFilters.length > 0) && (
              <button
                type="button"
                className="abap-diff-btn sm ghost"
                onClick={() => {
                  setWhereClause('');
                  setVisualFilters([]);
                }}
                title="清空所有筛选条件"
              >
                清空
              </button>
            )}
            <select
              className="abap-diff-btn sm"
              value={maxRows}
              onChange={(e) => setMaxRows(Number(e.target.value))}
              title="最大返回行数（未加条件的大表上限 50）"
            >
              <option value={50}>50 行</option>
              <option value={100}>100 行</option>
              <option value={200}>200 行</option>
              <option value={500}>500 行</option>
            </select>
            <button
              type="button"
              className="abap-diff-btn sm primary"
              disabled={queryLoading}
              onClick={() => void runDataQuery()}
            >
              {queryLoading ? '查询中…' : '执行查询'}
            </button>
            <button
              type="button"
              className="abap-diff-btn sm ghost"
              onClick={() =>
                setDictModalTarget({
                  open: true,
                  tableName: queryResult?.tableName || tableName.trim().toUpperCase() || '*',
                })
              }
              title="管理自定义字段中文别名与状态词典"
            >
              词典 ({customDict.length})
            </button>
            <button
              type="button"
              className="abap-diff-btn sm ghost"
              onClick={loadDemoDataQuery}
              title="载入示例测试数据"
            >
              示例
            </button>

            {/* Compact Curated + Custom CRUD Cross-Table Scenario Templates Dropdown */}
            <div ref={templatesMenuRef} style={{ position: 'relative' }}>
              <button
                type="button"
                className={`abap-diff-btn sm ${templatesMenuOpen ? 'active' : ''}`}
                onClick={() => {
                  setTemplatesMenuOpen((v) => {
                    const next = !v;
                    if (!next) {
                      setTplDraft(null);
                      setTplDraftError(null);
                    }
                    return next;
                  });
                }}
                title="管理与一键套用常用业务多表联查模板（支持自定义增删改查）"
              >
                场景模板 ({joinTemplates.length}) ▾
              </button>
              {templatesMenuOpen && (() => {
                const openCreateFromCurrent = () => {
                  const base = tableName.trim().toUpperCase();
                  const activeJoins = joins
                    .filter((j) => j.tableName.trim())
                    .map((j) => ({
                      ...j,
                      onPairs: j.onPairs.length > 0 ? j.onPairs.map((p) => ({ ...p })) : [{ leftAlias: 'T1', leftField: '', rightField: '' }],
                    }));
                  const fallbackJoins: SapJoinClauseInput[] =
                    activeJoins.length > 0
                      ? activeJoins
                      : [{ alias: 'T2', tableName: '', joinType: 'LEFT', onPairs: [{ leftAlias: 'T1', leftField: '', rightField: '' }] }];
                  const defaultLabel =
                    activeJoins.length > 0
                      ? `${base}+${activeJoins.map((j) => j.tableName).join('+')} 联查`
                      : base
                        ? `${base} 自定义联查`
                        : '新建联查模板';
                  setTplDraftError(null);
                  setTplDraft({
                    id: null,
                    label: defaultLabel,
                    module: /^(Z|Y)/.test(base) ? 'Z' : 'MM',
                    description: activeJoins.length > 0 ? `${[base, ...activeJoins.map((j) => j.tableName)].join(' + ')} 业务联查` : '',
                    baseTable: base,
                    joins: fallbackJoins,
                    selectFieldsText: selectedFields.join(', '),
                  });
                };

                const openCreateBlank = () => {
                  setTplDraftError(null);
                  setTplDraft({
                    id: null,
                    label: '',
                    module: 'Z',
                    description: '',
                    baseTable: '',
                    joins: [{ alias: 'T2', tableName: '', joinType: 'LEFT', onPairs: [{ leftAlias: 'T1', leftField: '', rightField: '' }] }],
                    selectFieldsText: '',
                  });
                };

                const openEditTemplate = (tpl: CrossTableJoinTemplate) => {
                  setTplDraftError(null);
                  setTplDraft({
                    id: tpl.id,
                    label: tpl.label,
                    module: tpl.module,
                    description: tpl.description,
                    baseTable: tpl.baseTable,
                    joins: tpl.joins.map((j) => ({ ...j, onPairs: j.onPairs.map((p) => ({ ...p })) })),
                    selectFieldsText: tpl.selectFields.join(', '),
                  });
                };

                const handleSaveTemplateDraft = () => {
                  if (!tplDraft) return;
                  const label = tplDraft.label.trim();
                  const baseTable = tplDraft.baseTable.trim().toUpperCase();
                  if (!label) {
                    setTplDraftError('请填写模板名称');
                    return;
                  }
                  if (!baseTable) {
                    setTplDraftError('请填写 T1 主表表名');
                    return;
                  }
                  const cleanJoins: SapJoinClauseInput[] = [];
                  for (const j of tplDraft.joins) {
                    const tbl = j.tableName.trim().toUpperCase();
                    if (!tbl) continue;
                    const pairs = j.onPairs
                      .map((p) => ({
                        leftAlias: (p.leftAlias || 'T1').trim().toUpperCase(),
                        leftField: p.leftField.trim().toUpperCase(),
                        rightField: p.rightField.trim().toUpperCase(),
                      }))
                      .filter((p) => p.leftField && p.rightField);
                    if (pairs.length === 0) {
                      setTplDraftError(`关联表 ${tbl} (${j.alias}) 至少需要一组完整的 ON 关联字段`);
                      return;
                    }
                    cleanJoins.push({
                      alias: j.alias.trim().toUpperCase(),
                      tableName: tbl,
                      joinType: j.joinType,
                      onPairs: pairs,
                    });
                  }
                  if (cleanJoins.length === 0) {
                    setTplDraftError('请至少配置 1 张关联表（T2）');
                    return;
                  }
                  const selectFields = tplDraft.selectFieldsText
                    .split(/[,，\n]+/)
                    .map((s) => s.trim().toUpperCase())
                    .filter(Boolean);

                  const nextTpl: CrossTableJoinTemplate = {
                    id: tplDraft.id ?? `tpl-custom-${Date.now()}`,
                    label,
                    module: tplDraft.module,
                    baseTable,
                    joins: cleanJoins,
                    selectFields,
                    description: tplDraft.description.trim() || `${[baseTable, ...cleanJoins.map((j) => j.tableName)].join(' + ')} 联查`,
                    isCustom: true,
                  };
                  const nextList = tplDraft.id
                    ? joinTemplates.map((t) => (t.id === tplDraft.id ? nextTpl : t))
                    : [nextTpl, ...joinTemplates];
                  setJoinTemplates(nextList);
                  writeSavedJoinTemplates(nextList);
                  setTplDraft(null);
                  setTplDraftError(null);
                };

                const handleDeleteTemplate = (id: string) => {
                  const nextList = joinTemplates.filter((t) => t.id !== id);
                  setJoinTemplates(nextList);
                  writeSavedJoinTemplates(nextList);
                };

                const handleRestoreDefaultTemplates = () => {
                  const missingBuiltins = cloneTemplates(CROSS_TABLE_TEMPLATES).filter(
                    (b) => !joinTemplates.some((t) => t.id === b.id),
                  );
                  const nextList = [...joinTemplates, ...missingBuiltins];
                  setJoinTemplates(nextList);
                  writeSavedJoinTemplates(nextList);
                };

                const hasMissingBuiltin = CROSS_TABLE_TEMPLATES.some(
                  (b) => !joinTemplates.some((t) => t.id === b.id),
                );
                const q = tplSearch.trim().toLowerCase();
                const filteredTemplates = joinTemplates.filter((t) => {
                  if (tplModuleFilter !== 'ALL' && t.module !== tplModuleFilter) return false;
                  if (!q) return true;
                  const tablesText = [t.baseTable, ...t.joins.map((j) => j.tableName)].join(' ').toLowerCase();
                  return (
                    t.label.toLowerCase().includes(q) ||
                    t.description.toLowerCase().includes(q) ||
                    t.module.toLowerCase().includes(q) ||
                    tablesText.includes(q)
                  );
                });

                return (
                  <div className="abap-biz-tpl-popover">
                    <div className="abap-biz-pop-head">
                      <span>{tplDraft ? (tplDraft.id ? '编辑联查模板' : '新建联查模板') : '常用业务联查模板'}</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        {!tplDraft ? (
                          <>
                            <button
                              type="button"
                              className="abap-diff-btn sm"
                              onClick={openCreateFromCurrent}
                              title="把当前主表、关联表链与显示列保存为模板"
                            >
                              + 存当前
                            </button>
                            <button
                              type="button"
                              className="abap-diff-btn sm ghost"
                              onClick={openCreateBlank}
                              title="手动新建空白多表联查模板"
                            >
                              + 新建
                            </button>
                            {hasMissingBuiltin && (
                              <button
                                type="button"
                                className="abap-diff-btn sm ghost"
                                onClick={handleRestoreDefaultTemplates}
                                title="补回内置 5 套标准联查模板"
                              >
                                恢复默认
                              </button>
                            )}
                          </>
                        ) : (
                          <button
                            type="button"
                            className="abap-diff-btn sm ghost"
                            onClick={() => {
                              setTplDraft(null);
                              setTplDraftError(null);
                            }}
                          >
                            返回列表
                          </button>
                        )}
                      </div>
                    </div>

                    {tplDraft ? (
                      <div className="abap-biz-tpl-editor">
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <input
                            type="text"
                            className="abap-diff-search"
                            style={{ flex: 1, paddingLeft: 8 }}
                            placeholder="模板名称，如：采购收货对账"
                            value={tplDraft.label}
                            onChange={(e) => setTplDraft({ ...tplDraft, label: e.target.value })}
                            autoFocus
                          />
                          <CustomSelect
                            options={TEMPLATE_MODULE_OPTIONS}
                            value={tplDraft.module}
                            onChange={(val) =>
                              setTplDraft({ ...tplDraft, module: val as CrossTableJoinTemplate['module'] })
                            }
                            minTriggerWidth={112}
                            menuMinWidth={150}
                            align="right"
                          />
                        </div>

                        <input
                          type="text"
                          className="abap-diff-search"
                          style={{ width: '100%', paddingLeft: 8 }}
                          placeholder="业务说明（选填），如：订单头 + 行项目 + 供应商名称"
                          value={tplDraft.description}
                          onChange={(e) => setTplDraft({ ...tplDraft, description: e.target.value })}
                        />

                        {/* Primary Table T1 */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span className="abap-biz-dot" style={{ background: getAliasTheme('T1').color }} />
                          <span style={{ fontSize: 11, fontWeight: 600, fontFamily: 'var(--abap-mono)' }}>T1 主表</span>
                          <input
                            type="text"
                            className="abap-diff-search"
                            style={{ width: 120, paddingLeft: 8, fontFamily: 'var(--abap-mono)', fontWeight: 600 }}
                            placeholder="如 EKKO"
                            value={tplDraft.baseTable}
                            onChange={(e) => setTplDraft({ ...tplDraft, baseTable: e.target.value.toUpperCase() })}
                          />
                          {joins.length > 0 && (
                            <button
                              type="button"
                              className="abap-diff-btn sm ghost"
                              style={{ marginLeft: 'auto' }}
                              onClick={() =>
                                setTplDraft({
                                  ...tplDraft,
                                  baseTable: tableName.trim().toUpperCase(),
                                  joins: joins.map((j) => ({ ...j, onPairs: j.onPairs.map((p) => ({ ...p })) })),
                                  selectFieldsText: selectedFields.join(', '),
                                })
                              }
                              title="用当前工作台的表链与显示列覆盖下方配置"
                            >
                              导入当前查询
                            </button>
                          )}
                        </div>

                        {/* Joined Tables List */}
                        <div className="abap-biz-tpl-joins-box">
                          {tplDraft.joins.map((j, jIdx) => {
                            const jTheme = getAliasTheme(j.alias);
                            const prevAliases = ['T1', ...tplDraft.joins.slice(0, jIdx).map((pj) => pj.alias)];
                            return (
                              <div key={j.alias} className="abap-biz-tpl-join-row">
                                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                                  <span className="abap-biz-dot" style={{ background: jTheme.color }} />
                                  <strong style={{ fontSize: 11, fontFamily: 'var(--abap-mono)', color: jTheme.color }}>
                                    {j.alias}
                                  </strong>
                                  <button
                                    type="button"
                                    className="abap-diff-btn sm"
                                    style={{ fontFamily: 'var(--abap-mono)', fontSize: 10.5 }}
                                    onClick={() =>
                                      setTplDraft({
                                        ...tplDraft,
                                        joins: tplDraft.joins.map((x, idx) =>
                                          idx === jIdx
                                            ? { ...x, joinType: x.joinType === 'LEFT' ? 'INNER' : 'LEFT' }
                                            : x,
                                        ),
                                      })
                                    }
                                    title="点击切换 LEFT / INNER JOIN"
                                  >
                                    {j.joinType === 'LEFT' ? '⟕ LEFT' : '⋈ INNER'}
                                  </button>
                                  <input
                                    type="text"
                                    className="abap-diff-search"
                                    style={{ flex: 1, minWidth: 85, paddingLeft: 7, fontFamily: 'var(--abap-mono)' }}
                                    placeholder="关联表如 EKPO"
                                    value={j.tableName}
                                    onChange={(e) => {
                                      const v = e.target.value.toUpperCase();
                                      setTplDraft({
                                        ...tplDraft,
                                        joins: tplDraft.joins.map((x, idx) =>
                                          idx === jIdx ? { ...x, tableName: v } : x,
                                        ),
                                      });
                                    }}
                                  />
                                  <button
                                    type="button"
                                    className="abap-diff-btn sm ghost"
                                    onClick={() =>
                                      setTplDraft({
                                        ...tplDraft,
                                        joins: tplDraft.joins.map((x, idx) =>
                                          idx === jIdx
                                            ? { ...x, onPairs: [...x.onPairs, { leftAlias: 'T1', leftField: '', rightField: '' }] }
                                            : x,
                                        ),
                                      })
                                    }
                                    title="新增一组 ON 条件"
                                  >
                                    +ON
                                  </button>
                                  {tplDraft.joins.length > 1 && (
                                    <button
                                      type="button"
                                      className="abap-diff-btn sm ghost"
                                      onClick={() =>
                                        setTplDraft({
                                          ...tplDraft,
                                          joins: tplDraft.joins.filter((_, idx) => idx !== jIdx),
                                        })
                                      }
                                      title="删除此关联表"
                                    >
                                      ✕
                                    </button>
                                  )}
                                </div>

                                {j.onPairs.map((pair, pIdx) => (
                                  <div key={pIdx} style={{ display: 'flex', alignItems: 'center', gap: 4, paddingLeft: 14 }}>
                                    <span style={{ fontSize: 10, fontFamily: 'var(--abap-mono)', color: 'var(--abap-text-3)', width: 20 }}>
                                      {pIdx === 0 ? 'ON' : '&'}
                                    </span>
                                    <button
                                      type="button"
                                      className="abap-diff-btn sm ghost"
                                      style={{ padding: '0 5px', fontFamily: 'var(--abap-mono)', fontSize: 10.5 }}
                                      onClick={() => {
                                        const curPos = prevAliases.indexOf(pair.leftAlias);
                                        const nextAl = prevAliases[(curPos + 1) % prevAliases.length] ?? 'T1';
                                        setTplDraft({
                                          ...tplDraft,
                                          joins: tplDraft.joins.map((x, idx) =>
                                            idx === jIdx
                                              ? {
                                                  ...x,
                                                  onPairs: x.onPairs.map((op, oi) =>
                                                    oi === pIdx ? { ...op, leftAlias: nextAl } : op,
                                                  ),
                                                }
                                              : x,
                                          ),
                                        });
                                      }}
                                      title="点击切换左表别名"
                                    >
                                      {pair.leftAlias}~
                                    </button>
                                    <input
                                      type="text"
                                      className="abap-diff-search"
                                      style={{ flex: 1, minWidth: 70, paddingLeft: 6, fontFamily: 'var(--abap-mono)' }}
                                      placeholder="左字段如 EBELN"
                                      value={pair.leftField}
                                      onChange={(e) => {
                                        const v = e.target.value.toUpperCase();
                                        setTplDraft({
                                          ...tplDraft,
                                          joins: tplDraft.joins.map((x, idx) =>
                                            idx === jIdx
                                              ? {
                                                  ...x,
                                                  onPairs: x.onPairs.map((op, oi) =>
                                                    oi === pIdx
                                                      ? {
                                                          ...op,
                                                          leftField: v,
                                                          rightField: op.rightField || v,
                                                        }
                                                      : op,
                                                  ),
                                                }
                                              : x,
                                          ),
                                        });
                                      }}
                                    />
                                    <span style={{ fontSize: 11, fontWeight: 600 }}>=</span>
                                    <input
                                      type="text"
                                      className="abap-diff-search"
                                      style={{ flex: 1, minWidth: 70, paddingLeft: 6, fontFamily: 'var(--abap-mono)' }}
                                      placeholder="右字段如 EBELN"
                                      value={pair.rightField}
                                      onChange={(e) => {
                                        const v = e.target.value.toUpperCase();
                                        setTplDraft({
                                          ...tplDraft,
                                          joins: tplDraft.joins.map((x, idx) =>
                                            idx === jIdx
                                              ? {
                                                  ...x,
                                                  onPairs: x.onPairs.map((op, oi) =>
                                                    oi === pIdx ? { ...op, rightField: v } : op,
                                                  ),
                                                }
                                              : x,
                                          ),
                                        });
                                      }}
                                    />
                                    {j.onPairs.length > 1 && (
                                      <button
                                        type="button"
                                        className="abap-diff-btn sm ghost"
                                        onClick={() =>
                                          setTplDraft({
                                            ...tplDraft,
                                            joins: tplDraft.joins.map((x, idx) =>
                                              idx === jIdx
                                                ? { ...x, onPairs: x.onPairs.filter((_, oi) => oi !== pIdx) }
                                                : x,
                                            ),
                                          })
                                        }
                                      >
                                        ✕
                                      </button>
                                    )}
                                  </div>
                                ))}
                              </div>
                            );
                          })}

                          {tplDraft.joins.length < 5 && (
                            <button
                              type="button"
                              className="abap-diff-btn sm ghost"
                              style={{ alignSelf: 'flex-start' }}
                              onClick={() => {
                                const nextAl = nextAvailableJoinAlias(tplDraft.joins);
                                if (!nextAl) return;
                                setTplDraft({
                                  ...tplDraft,
                                  joins: [
                                    ...tplDraft.joins,
                                    { alias: nextAl, tableName: '', joinType: 'LEFT', onPairs: [{ leftAlias: 'T1', leftField: '', rightField: '' }] },
                                  ],
                                });
                              }}
                            >
                              + 加一张关联表
                            </button>
                          )}
                        </div>

                        <input
                          type="text"
                          className="abap-diff-search"
                          style={{ width: '100%', paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
                          placeholder="默认显示列（逗号分隔，如 T1~EBELN, T2~MATNR，留空自动精选）"
                          value={tplDraft.selectFieldsText}
                          onChange={(e) => setTplDraft({ ...tplDraft, selectFieldsText: e.target.value.toUpperCase() })}
                        />

                        {tplDraftError && <div className="abap-diff-error">{tplDraftError}</div>}

                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                          <button
                            type="button"
                            className="abap-diff-btn sm ghost"
                            onClick={() => {
                              setTplDraft(null);
                              setTplDraftError(null);
                            }}
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            className="abap-diff-btn sm primary"
                            onClick={handleSaveTemplateDraft}
                          >
                            保存模板
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        {/* Search & Module Filter */}
                        <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
                          <input
                            type="text"
                            className="abap-diff-search"
                            style={{ flex: 1, paddingLeft: 8 }}
                            placeholder="搜索模板名、表名或说明…"
                            value={tplSearch}
                            onChange={(e) => setTplSearch(e.target.value)}
                          />
                        </div>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {(['ALL', 'MM', 'SD', 'PP', 'FI', 'Z'] as const).map((mod) => (
                            <button
                              key={mod}
                              type="button"
                              className={`abap-diff-btn sm ${tplModuleFilter === mod ? 'active' : 'ghost'}`}
                              style={{ height: 22, padding: '0 7px', fontSize: 10.5 }}
                              onClick={() => setTplModuleFilter(mod)}
                            >
                              {mod === 'ALL' ? '全部' : mod === 'Z' ? 'Z 自建' : mod}
                            </button>
                          ))}
                        </div>

                        <div className="abap-biz-tpl-list">
                          {filteredTemplates.length === 0 ? (
                            <div style={{ fontSize: 11.5, color: 'var(--abap-text-3)', textAlign: 'center', padding: '16px 8px' }}>
                              暂无匹配模板，点击上方「+ 存当前」或「+ 新建」添加自定义联查模板。
                            </div>
                          ) : (
                            filteredTemplates.map((tpl) => {
                              const chainTables = [tpl.baseTable, ...tpl.joins.map((j) => j.tableName)];
                              return (
                                <div key={tpl.id} className="abap-biz-tpl-item">
                                  <button
                                    type="button"
                                    className="abap-biz-tpl-main"
                                    onClick={() => void handleApplyJoinTemplate(tpl)}
                                  >
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                      <span className={`abap-biz-mod-tag mod-${tpl.module.toLowerCase()}`}>{tpl.module}</span>
                                      <strong style={{ fontSize: 12 }}>{tpl.label}</strong>
                                    </div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap', marginTop: 2 }}>
                                      {chainTables.map((t, idx) => (
                                        <React.Fragment key={`${t}-${idx}`}>
                                          {idx > 0 && <span style={{ color: 'var(--abap-text-3)', fontSize: 10 }}>→</span>}
                                          <span
                                            style={{
                                              fontFamily: 'var(--abap-mono)',
                                              fontSize: 10.5,
                                              color: getAliasTheme(`T${idx + 1}`).color,
                                              fontWeight: 600,
                                            }}
                                          >
                                            {t}
                                          </span>
                                        </React.Fragment>
                                      ))}
                                      <span style={{ fontSize: 10.5, color: 'var(--abap-text-3)', marginLeft: 4 }}>
                                        {tpl.description}
                                      </span>
                                    </div>
                                  </button>
                                  <div className="abap-biz-tpl-ops">
                                    <button
                                      type="button"
                                      className="abap-biz-tpl-op-btn"
                                      onClick={() => openEditTemplate(tpl)}
                                      title="编辑此联查模板"
                                    >
                                      ✎
                                    </button>
                                    <button
                                      type="button"
                                      className="abap-biz-tpl-op-btn danger"
                                      onClick={() => handleDeleteTemplate(tpl.id)}
                                      title="删除此联查模板"
                                    >
                                      ✕
                                    </button>
                                  </div>
                                </div>
                              );
                            })
                          )}
                        </div>
                      </>
                    )}
                  </div>
                );
              })()}
            </div>

            <button
              type="button"
              className={`abap-diff-btn sm ${showAdvancedSql ? 'active' : ''}`}
              onClick={() => setShowAdvancedSql((v) => !v)}
            >
              SQL / AI
            </button>
          </div>

          {/* Single-Row Color-Coded Interactive Join Pipeline */}
          {!showAdvancedSql && (
            <div ref={pipelineRef} className="abap-biz-pipeline">
              {/* Primary T1 Node */}
              {(() => {
                const baseClean = tableName.trim().toUpperCase();
                const t1Theme = getAliasTheme('T1');
                const t1Schema = getCachedSchema(baseClean);
                const t1Open = activeNodeAlias === 'T1';
                const t1Fields = (t1Schema?.fields ?? []).filter((f) => f.fieldName !== 'MANDT' && f.fieldName !== 'CLIENT');
                const t1KeyPrefix = joins.length > 0 ? 'T1~' : '';
                const t1SelCount = t1Fields.filter((f) => selectedFields.includes(`${t1KeyPrefix}${f.fieldName}`)).length;
                return (
                  <div style={{ position: 'relative' }}>
                    <button
                      type="button"
                      className={`abap-biz-pipe-node ${t1Open ? 'open' : ''}`}
                      style={{
                        borderColor: t1Open ? t1Theme.color : t1Theme.border,
                        background: t1Theme.soft,
                      }}
                      onClick={() => {
                        setAddJoinOpen(false);
                        setActiveConnectorAlias(null);
                        setNodeFieldSearch('');
                        if (!t1Schema && baseClean) {
                          void ensureTableSchema(baseClean, { updatePrimary: true }).catch(() => null);
                        }
                        setActiveNodeAlias((cur) => (cur === 'T1' ? null : 'T1'));
                      }}
                      title={`主表 ${baseClean || '(未填)'}${t1Schema?.description ? ` · ${t1Schema.description}` : ''}（点击快捷控列/定位）`}
                    >
                      <span className="abap-biz-dot" style={{ background: t1Theme.color }} />
                      <strong style={{ fontFamily: 'var(--abap-mono)' }}>{baseClean || '主表'}</strong>
                      {t1Schema?.description && (
                        <span className="abap-biz-pipe-desc">{t1Schema.description}</span>
                      )}
                      {t1Fields.length > 0 && (
                        <span className="abap-biz-pipe-cnt">{t1SelCount || t1Fields.length}列</span>
                      )}
                    </button>

                    {t1Open && (
                      <div className="abap-biz-node-popover">
                        <div className="abap-biz-pop-head">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span className="abap-biz-dot" style={{ background: t1Theme.color }} />
                            <strong style={{ fontFamily: 'var(--abap-mono)' }}>{baseClean}</strong>
                            {t1Schema?.description && (
                              <span style={{ fontSize: 11, color: 'var(--abap-text-3)', fontWeight: 400 }}>
                                {t1Schema.description}
                              </span>
                            )}
                          </div>
                          <div style={{ display: 'flex', gap: 4 }}>
                            {queryResult && (
                              <button
                                type="button"
                                className="abap-diff-btn sm ghost"
                                onClick={() => {
                                  setActiveNodeAlias(null);
                                  scrollToTableAlias('T1');
                                }}
                              >
                                定位列
                              </button>
                            )}
                            <button
                              type="button"
                              className="abap-diff-btn sm primary"
                              onClick={() => {
                                setActiveNodeAlias(null);
                                void runDataQuery();
                              }}
                            >
                              刷新
                            </button>
                          </div>
                        </div>
                        {t1Fields.length === 0 ? (
                          <div style={{ fontSize: 11.5, color: 'var(--abap-text-3)', padding: '6px 2px' }}>
                            正在加载字段字典…
                          </div>
                        ) : (
                          <>
                            <input
                              type="text"
                              className="abap-diff-search"
                              style={{ width: '100%', paddingLeft: 8 }}
                              placeholder="筛选主表字段..."
                              value={nodeFieldSearch}
                              onChange={(e) => setNodeFieldSearch(e.target.value)}
                              autoFocus
                            />
                            <div className="abap-biz-node-fields">
                              {t1Fields
                                .filter((f) => {
                                  const q = nodeFieldSearch.trim().toLowerCase();
                                  if (!q) return true;
                                  return (
                                    f.fieldName.toLowerCase().includes(q) ||
                                    (f.description ?? '').toLowerCase().includes(q)
                                  );
                                })
                                .slice(0, 60)
                                .map((f) => {
                                  const sk = `${t1KeyPrefix}${f.fieldName}`;
                                  const checked = selectedFields.includes(sk);
                                  return (
                                    <label key={sk} className={`abap-biz-mini-field ${checked ? 'checked' : ''}`}>
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() =>
                                          setSelectedFields((prev) =>
                                            prev.includes(sk) ? prev.filter((x) => x !== sk) : [...prev, sk],
                                          )
                                        }
                                      />
                                      <span style={{ fontFamily: 'var(--abap-mono)', fontWeight: 600 }}>{f.fieldName}</span>
                                      {f.description && (
                                        <span style={{ color: 'var(--abap-text-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                          {f.description}
                                        </span>
                                      )}
                                    </label>
                                  );
                                })}
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Joined Table Connectors & Nodes */}
              {joins.map((j, joinIdx) => {
                const theme = getAliasTheme(j.alias);
                const rightSchema = getCachedSchema(j.tableName);
                const connOpen = activeConnectorAlias === j.alias;
                const nodeOpen = activeNodeAlias === j.alias;
                const validPairs = j.onPairs.filter((p) => p.leftField.trim() && p.rightField.trim());
                const pairSummary =
                  validPairs.length > 0
                    ? validPairs
                        .map((p) => (p.leftField === p.rightField ? p.leftField : `${p.leftField}=${p.rightField}`))
                        .join(' & ')
                    : '待配关联键';
                const hasIncompleteOn = validPairs.length === 0;

                const prevTables = joinTablesMeta.slice(0, joinIdx + 1);
                const leftFieldOpts: CustomSelectOption[] = prevTables.flatMap((pt) =>
                  (pt.schema?.fields ?? [])
                    .filter((f) => f.fieldName !== 'MANDT' && f.fieldName !== 'CLIENT')
                    .map((f) => ({
                      value: `${pt.alias}~${f.fieldName}`,
                      label: `[${pt.tableName}] ${f.fieldName}${f.description ? ` · ${f.description}` : ''}`,
                      badge: f.isKey ? '主键' : undefined,
                    })),
                );
                const rightFields = (rightSchema?.fields ?? []).filter(
                  (f) => f.fieldName !== 'MANDT' && f.fieldName !== 'CLIENT',
                );
                const rightFieldOpts: CustomSelectOption[] = rightFields.map((f) => ({
                  value: f.fieldName,
                  label: f.description ? `${f.fieldName} · ${f.description}` : f.fieldName,
                  badge: f.isKey ? '主键' : undefined,
                }));
                const nodeSelCount = rightFields.filter((f) =>
                  selectedFields.includes(`${j.alias}~${f.fieldName}`),
                ).length;

                return (
                  <React.Fragment key={j.alias}>
                    {/* Interactive Connector Badge */}
                    <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
                      <span className="abap-biz-pipe-wire" />
                      <button
                        type="button"
                        className={`abap-biz-pipe-conn ${connOpen ? 'open' : ''} ${hasIncompleteOn ? 'warn' : ''}`}
                        onClick={() => {
                          setAddJoinOpen(false);
                          setActiveNodeAlias(null);
                          setActiveConnectorAlias((cur) => (cur === j.alias ? null : j.alias));
                        }}
                        title={`${j.joinType === 'LEFT' ? 'LEFT JOIN（保留主表全部，空则留白）' : 'INNER JOIN（仅保留匹配行）'} · ON ${pairSummary}（点击调整关联关系）`}
                      >
                        <span className="abap-biz-join-sym">{j.joinType === 'LEFT' ? '⟕' : '⋈'}</span>
                        <span className="abap-biz-conn-label">{pairSummary}</span>
                      </button>
                      <span className="abap-biz-pipe-arrow">▸</span>

                      {connOpen && (
                        <div className="abap-biz-conn-popover">
                          <div className="abap-biz-pop-head">
                            <span>
                              连接关系：
                              <strong style={{ fontFamily: 'var(--abap-mono)', color: theme.color }}>
                                {j.tableName}
                              </strong>
                            </span>
                            <button
                              type="button"
                              className="abap-diff-btn sm ghost"
                              onClick={() => void handleRematchJoinOnPairs(j.alias)}
                              title="重新按主键与数据元素自动匹配关联键"
                            >
                              ↻ 自动匹配键
                            </button>
                          </div>

                          {/* Business-friendly Join Type Cards */}
                          <div className="abap-biz-jtype-row">
                            <button
                              type="button"
                              className={`abap-biz-jtype-card ${j.joinType === 'LEFT' ? 'active' : ''}`}
                              onClick={() =>
                                setJoins((prev) =>
                                  prev.map((x) => (x.alias === j.alias ? { ...x, joinType: 'LEFT' } : x)),
                                )
                              }
                            >
                              <div className="abap-biz-jtype-title">⟕ 保留主表 (LEFT)</div>
                              <div className="abap-biz-jtype-desc">主表行全保留，未匹配则留白</div>
                            </button>
                            <button
                              type="button"
                              className={`abap-biz-jtype-card ${j.joinType === 'INNER' ? 'active' : ''}`}
                              onClick={() =>
                                setJoins((prev) =>
                                  prev.map((x) => (x.alias === j.alias ? { ...x, joinType: 'INNER' } : x)),
                                )
                              }
                            >
                              <div className="abap-biz-jtype-title">⋈ 仅匹配行 (INNER)</div>
                              <div className="abap-biz-jtype-desc">两表都命中才展示</div>
                            </button>
                          </div>

                          {/* ON Pairs */}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                            {j.onPairs.map((pair, pIdx) => (
                              <div key={pIdx} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                                <span style={{ fontSize: 10.5, fontFamily: 'var(--abap-mono)', color: 'var(--abap-text-3)', width: 24 }}>
                                  {pIdx === 0 ? 'ON' : 'AND'}
                                </span>
                                {leftFieldOpts.length > 0 ? (
                                  <CustomSelect
                                    searchable
                                    searchPlaceholder="搜索左表字段..."
                                    placeholder="选择左表字段"
                                    minTriggerWidth={175}
                                    maxTriggerWidth={210}
                                    menuMinWidth={260}
                                    options={leftFieldOpts}
                                    value={pair.leftField ? `${pair.leftAlias}~${pair.leftField}` : ''}
                                    onChange={(val) => {
                                      const [la, lf] = val.split('~', 2);
                                      setJoins((prev) =>
                                        prev.map((x) =>
                                          x.alias === j.alias
                                            ? {
                                                ...x,
                                                onPairs: x.onPairs.map((op, i) =>
                                                  i === pIdx ? { ...op, leftAlias: la || 'T1', leftField: lf || '' } : op,
                                                ),
                                              }
                                            : x,
                                        ),
                                      );
                                    }}
                                  />
                                ) : (
                                  <input
                                    type="text"
                                    className="abap-diff-search"
                                    style={{ width: 145, paddingLeft: 7, fontFamily: 'var(--abap-mono)' }}
                                    placeholder="T1~EBELN"
                                    value={pair.leftField ? `${pair.leftAlias}~${pair.leftField}` : ''}
                                    onChange={(e) => {
                                      const raw = e.target.value.toUpperCase();
                                      const [la, lf] = raw.includes('~') ? raw.split('~', 2) : ['T1', raw];
                                      setJoins((prev) =>
                                        prev.map((x) =>
                                          x.alias === j.alias
                                            ? {
                                                ...x,
                                                onPairs: x.onPairs.map((op, i) =>
                                                  i === pIdx ? { ...op, leftAlias: la || 'T1', leftField: lf || '' } : op,
                                                ),
                                              }
                                            : x,
                                        ),
                                      );
                                    }}
                                  />
                                )}
                                <span style={{ fontWeight: 600 }}>=</span>
                                {rightFieldOpts.length > 0 ? (
                                  <CustomSelect
                                    searchable
                                    searchPlaceholder={`搜索 ${j.tableName} 字段...`}
                                    placeholder={`${j.tableName} 字段`}
                                    minTriggerWidth={160}
                                    maxTriggerWidth={195}
                                    menuMinWidth={240}
                                    options={rightFieldOpts}
                                    value={pair.rightField}
                                    onChange={(val) =>
                                      setJoins((prev) =>
                                        prev.map((x) =>
                                          x.alias === j.alias
                                            ? {
                                                ...x,
                                                onPairs: x.onPairs.map((op, i) =>
                                                  i === pIdx ? { ...op, rightField: val } : op,
                                                ),
                                              }
                                            : x,
                                        ),
                                      )
                                    }
                                  />
                                ) : (
                                  <input
                                    type="text"
                                    className="abap-diff-search"
                                    style={{ width: 120, paddingLeft: 7, fontFamily: 'var(--abap-mono)' }}
                                    placeholder="右表字段"
                                    value={pair.rightField}
                                    onChange={(e) => {
                                      const v = e.target.value.toUpperCase();
                                      setJoins((prev) =>
                                        prev.map((x) =>
                                          x.alias === j.alias
                                            ? {
                                                ...x,
                                                onPairs: x.onPairs.map((op, i) =>
                                                  i === pIdx ? { ...op, rightField: v } : op,
                                                ),
                                              }
                                            : x,
                                        ),
                                      );
                                    }}
                                  />
                                )}
                                {j.onPairs.length > 1 && (
                                  <button
                                    type="button"
                                    className="abap-diff-btn sm ghost"
                                    onClick={() =>
                                      setJoins((prev) =>
                                        prev.map((x) =>
                                          x.alias === j.alias
                                            ? { ...x, onPairs: x.onPairs.filter((_, i) => i !== pIdx) }
                                            : x,
                                        ),
                                      )
                                    }
                                  >
                                    ✕
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 }}>
                            <button
                              type="button"
                              className="abap-diff-btn sm ghost"
                              onClick={() =>
                                setJoins((prev) =>
                                  prev.map((x) =>
                                    x.alias === j.alias
                                      ? { ...x, onPairs: [...x.onPairs, { leftAlias: 'T1', leftField: '', rightField: '' }] }
                                      : x,
                                  ),
                                )
                              }
                            >
                              + ON 条件
                            </button>
                            <button
                              type="button"
                              className="abap-diff-btn sm primary"
                              onClick={() => {
                                setActiveConnectorAlias(null);
                                void runDataQuery();
                              }}
                            >
                              应用并刷新
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Joined Table Node Capsule */}
                    <div style={{ position: 'relative' }}>
                      <div
                        className={`abap-biz-pipe-node ${nodeOpen ? 'open' : ''}`}
                        style={{
                          borderColor: nodeOpen ? theme.color : theme.border,
                          background: theme.soft,
                        }}
                      >
                        <button
                          type="button"
                          className="abap-biz-pipe-node-btn"
                          onClick={() => {
                            setAddJoinOpen(false);
                            setActiveConnectorAlias(null);
                            setNodeFieldSearch('');
                            if (!rightSchema && j.tableName) {
                              void ensureTableSchema(j.tableName).catch(() => null);
                            }
                            setActiveNodeAlias((cur) => (cur === j.alias ? null : j.alias));
                          }}
                          title={`${j.tableName}${rightSchema?.description ? ` · ${rightSchema.description}` : ''}（点击控列或定位）`}
                        >
                          <span className="abap-biz-dot" style={{ background: theme.color }} />
                          <strong style={{ fontFamily: 'var(--abap-mono)' }}>{j.tableName}</strong>
                          {rightSchema?.description && (
                            <span className="abap-biz-pipe-desc">{rightSchema.description}</span>
                          )}
                          {rightFields.length > 0 && (
                            <span className="abap-biz-pipe-cnt">{nodeSelCount}列</span>
                          )}
                        </button>
                        <button
                          type="button"
                          className="abap-biz-pipe-rm"
                          onClick={() => handleRemoveJoin(j.alias)}
                          title={`移除关联表 ${j.tableName}`}
                        >
                          ✕
                        </button>
                      </div>

                      {nodeOpen && (
                        <div className="abap-biz-node-popover">
                          <div className="abap-biz-pop-head">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span className="abap-biz-dot" style={{ background: theme.color }} />
                              <strong style={{ fontFamily: 'var(--abap-mono)' }}>{j.tableName}</strong>
                              {rightSchema?.description && (
                                <span style={{ fontSize: 11, color: 'var(--abap-text-3)', fontWeight: 400 }}>
                                  {rightSchema.description}
                                </span>
                              )}
                            </div>
                            <div style={{ display: 'flex', gap: 4 }}>
                              {queryResult && (
                                <button
                                  type="button"
                                  className="abap-diff-btn sm ghost"
                                  onClick={() => {
                                    setActiveNodeAlias(null);
                                    scrollToTableAlias(j.alias);
                                  }}
                                >
                                  定位列
                                </button>
                              )}
                              <button
                                type="button"
                                className="abap-diff-btn sm primary"
                                onClick={() => {
                                  setActiveNodeAlias(null);
                                  void runDataQuery();
                                }}
                              >
                                刷新
                              </button>
                            </div>
                          </div>
                          {rightFields.length === 0 ? (
                            <div style={{ fontSize: 11.5, color: 'var(--abap-text-3)', padding: '6px 2px' }}>
                              正在加载 {j.tableName} 字段…
                            </div>
                          ) : (
                            <>
                              <input
                                type="text"
                                className="abap-diff-search"
                                style={{ width: '100%', paddingLeft: 8 }}
                                placeholder={`筛选 ${j.tableName} 字段...`}
                                value={nodeFieldSearch}
                                onChange={(e) => setNodeFieldSearch(e.target.value)}
                                autoFocus
                              />
                              <div className="abap-biz-node-fields">
                                {rightFields
                                  .filter((f) => {
                                    const q = nodeFieldSearch.trim().toLowerCase();
                                    if (!q) return true;
                                    return (
                                      f.fieldName.toLowerCase().includes(q) ||
                                      (f.description ?? '').toLowerCase().includes(q)
                                    );
                                  })
                                  .slice(0, 60)
                                  .map((f) => {
                                    const sk = `${j.alias}~${f.fieldName}`;
                                    const checked = selectedFields.includes(sk);
                                    return (
                                      <label key={sk} className={`abap-biz-mini-field ${checked ? 'checked' : ''}`}>
                                        <input
                                          type="checkbox"
                                          checked={checked}
                                          onChange={() =>
                                            setSelectedFields((prev) =>
                                              prev.includes(sk) ? prev.filter((x) => x !== sk) : [...prev, sk],
                                            )
                                          }
                                        />
                                        <span style={{ fontFamily: 'var(--abap-mono)', fontWeight: 600 }}>{f.fieldName}</span>
                                        {f.description && (
                                          <span style={{ color: 'var(--abap-text-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                            {f.description}
                                          </span>
                                        )}
                                      </label>
                                    );
                                  })}
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </React.Fragment>
                );
              })}

              {/* Smart "+ 关联表" Trigger & Popover */}
              {joins.length < 5 && (
                <div style={{ position: 'relative' }}>
                  <button
                    type="button"
                    className={`abap-biz-pipe-add ${addJoinOpen ? 'active' : ''}`}
                    disabled={addJoinLoading || !tableName.trim()}
                    onClick={() => {
                      setActiveConnectorAlias(null);
                      setActiveNodeAlias(null);
                      setAddJoinOpen((v) => {
                        const next = !v;
                        if (next) {
                          setAddJoinSearch('');
                          setAddJoinDdicError(null);
                          const cleanBase = tableName.trim().toUpperCase();
                          if (cleanBase && !getCachedSchema(cleanBase)) {
                            void ensureTableSchema(cleanBase, { updatePrimary: true }).catch(() => null);
                          }
                          if (!addJoinDdicField) {
                            const firstKey =
                              getCachedSchema(cleanBase)?.fields.find(
                                (f) => f.isKey && f.fieldName !== 'MANDT' && f.fieldName !== 'CLIENT',
                              )?.fieldName ?? '';
                            if (firstKey) setAddJoinDdicField(`T1~${firstKey}`);
                          }
                        }
                        return next;
                      });
                    }}
                    title="从智能推荐或 SAP 数据字典一键关联下一张表"
                  >
                    {addJoinLoading ? '联表中…' : '+ 关联表'}
                  </button>

                  {addJoinOpen && (() => {
                    const q = addJoinSearch.trim().toUpperCase();
                    const qLower = addJoinSearch.trim().toLowerCase();
                    const filteredSmart = smartJoinCandidates.filter(
                      (c) =>
                        !qLower ||
                        c.tableName.toLowerCase().includes(qLower) ||
                        c.title.toLowerCase().includes(qLower) ||
                        c.leftField.toLowerCase().includes(qLower),
                    );
                    const exactInList =
                      q &&
                      (filteredSmart.some((c) => c.tableName === q) ||
                        addJoinDdicResult?.items.some((i) => i.tableName === q));

                    return (
                      <div className="abap-biz-addjoin-popover">
                        <div style={{ display: 'flex', gap: 5 }}>
                          <input
                            type="text"
                            className="abap-diff-search"
                            style={{ flex: 1, paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
                            placeholder="搜索推荐表，或输入任意表名如 EKPO / Z* 回车"
                            value={addJoinSearch}
                            onChange={(e) => setAddJoinSearch(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && q) {
                                const hit = filteredSmart.find((c) => c.tableName === q);
                                if (hit) {
                                  void handleSmartAddJoin({
                                    tableName: hit.tableName,
                                    sourceAlias: hit.sourceAlias,
                                    leftField: hit.leftField,
                                    rightField: hit.rightField,
                                    joinType: hit.recommendedJoinType,
                                  });
                                } else {
                                  void handleSmartAddJoin({ tableName: q });
                                }
                              }
                            }}
                            autoFocus
                          />
                          {q && !exactInList && (
                            <button
                              type="button"
                              className="abap-diff-btn sm primary"
                              disabled={addJoinLoading}
                              onClick={() => void handleSmartAddJoin({ tableName: q })}
                            >
                              关联 {q}
                            </button>
                          )}
                        </div>

                        {/* Section 1: Smart Curated + Field-Inferred Recommendations */}
                        {filteredSmart.length > 0 && (
                          <div className="abap-biz-pop-section">
                            <div className="abap-biz-pop-sec-title">智能推荐关联（1 次点击自动匹配 ON 并查询）</div>
                            <div className="abap-biz-addjoin-list">
                              {filteredSmart.map((cand) => (
                                <button
                                  key={`${cand.sourceAlias}-${cand.tableName}`}
                                  type="button"
                                  className="abap-biz-addjoin-item"
                                  disabled={addJoinLoading}
                                  onClick={() =>
                                    void handleSmartAddJoin({
                                      tableName: cand.tableName,
                                      sourceAlias: cand.sourceAlias,
                                      leftField: cand.leftField,
                                      rightField: cand.rightField,
                                      joinType: cand.recommendedJoinType,
                                    })
                                  }
                                >
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                                    <strong style={{ fontFamily: 'var(--abap-mono)', fontSize: 12 }}>
                                      {cand.tableName}
                                    </strong>
                                    <span style={{ fontSize: 11.5, color: 'var(--abap-text-2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                      {cand.title}
                                    </span>
                                  </div>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                                    <span className={`abap-biz-kind-pill ${cand.kind}`}>
                                      {cand.recommendedJoinType === 'LEFT' ? '⟕ 补列' : '⋈ 明细'}
                                    </span>
                                    <span style={{ fontSize: 10, fontFamily: 'var(--abap-mono)', color: 'var(--abap-text-3)' }}>
                                      {cand.leftField}
                                    </span>
                                  </div>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Section 2: SAP DDIC Live Discovery (supports Z* tables!) */}
                        <div className="abap-biz-pop-section">
                          <div className="abap-biz-pop-sec-title">从 SAP 数据字典发现外键 / 同字段表（支持 Z* 表）</div>
                          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <CustomSelect
                                searchable
                                fullWidth
                                searchPlaceholder="搜索字段英文名或中文描述..."
                                placeholder="选择字段以检索关联表…"
                                menuMinWidth={320}
                                value={addJoinDdicField}
                                onChange={(val) => setAddJoinDdicField(val)}
                                options={joinTablesMeta.flatMap((jt) => {
                                  const tColor = getAliasTheme(jt.alias).color;
                                  return (jt.schema?.fields ?? [])
                                    .filter((f) => f.fieldName !== 'MANDT' && f.fieldName !== 'CLIENT')
                                    .map((f) => ({
                                      value: `${jt.alias}~${f.fieldName}`,
                                      label: f.description ? `${f.fieldName} · ${f.description}` : f.fieldName,
                                      badge: f.isKey ? '主键' : jt.tableName,
                                      description: joins.length > 0 ? `${jt.tableName} (${jt.alias})` : undefined,
                                      dotColor: tColor,
                                    }));
                                })}
                              />
                            </div>
                            <button
                              type="button"
                              className="abap-diff-btn sm"
                              style={{ flexShrink: 0 }}
                              disabled={addJoinDdicLoading || !addJoinDdicField}
                              onClick={() => void handleLoadAddJoinDdic()}
                            >
                              {addJoinDdicLoading ? '检索中…' : '查数据字典'}
                            </button>
                          </div>
                          {addJoinDdicError && <div className="abap-diff-error">{addJoinDdicError}</div>}
                          {addJoinDdicResult && (
                            <div className="abap-biz-addjoin-list" style={{ maxHeight: 150, marginTop: 4 }}>
                              {addJoinDdicResult.items
                                .filter(
                                  (item) =>
                                    !qLower ||
                                    item.tableName.toLowerCase().includes(qLower) ||
                                    (item.description ?? '').toLowerCase().includes(qLower),
                                )
                                .slice(0, 25)
                                .map((item) => {
                                  const [srcAl, srcFld] = addJoinDdicField.includes('~')
                                    ? addJoinDdicField.split('~', 2)
                                    : ['T1', addJoinDdicField];
                                  return (
                                    <button
                                      key={`${item.tableName}-${item.fieldName}`}
                                      type="button"
                                      className="abap-biz-addjoin-item"
                                      disabled={addJoinLoading}
                                      onClick={() =>
                                        void handleSmartAddJoin({
                                          tableName: item.tableName,
                                          sourceAlias: srcAl || 'T1',
                                          leftField: srcFld || item.fieldName,
                                          rightField: item.fieldName,
                                        })
                                      }
                                    >
                                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
                                        {item.relation === 'fk' && (
                                          <span className="abap-biz-kind-pill lookup">外键</span>
                                        )}
                                        <strong style={{ fontFamily: 'var(--abap-mono)', fontSize: 11.5 }}>
                                          {item.tableName}
                                        </strong>
                                        {item.description && (
                                          <span style={{ fontSize: 11, color: 'var(--abap-text-2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                            {item.description}
                                          </span>
                                        )}
                                      </div>
                                      <span style={{ fontSize: 10, fontFamily: 'var(--abap-mono)', color: 'var(--abap-text-3)' }}>
                                        {item.fieldName}
                                      </span>
                                    </button>
                                  );
                                })}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* Quick 1-click Join Hints when still on single table */}
              {joins.length === 0 && smartJoinCandidates.length > 0 && (
                <div className="abap-biz-pipe-hints">
                  <span style={{ fontSize: 10.5, color: 'var(--abap-text-3)' }}>快捷拼表:</span>
                  {smartJoinCandidates.slice(0, 3).map((cand) => (
                    <button
                      key={cand.tableName}
                      type="button"
                      className="abap-biz-hint-pill"
                      disabled={addJoinLoading}
                      onClick={() =>
                        void handleSmartAddJoin({
                          tableName: cand.tableName,
                          sourceAlias: cand.sourceAlias,
                          leftField: cand.leftField,
                          rightField: cand.rightField,
                          joinType: cand.recommendedJoinType,
                        })
                      }
                      title={`${cand.reason}（${cand.recommendedJoinType} JOIN ON ${cand.leftField} = ${cand.rightField}）`}
                    >
                      + {cand.tableName}
                      <span style={{ opacity: 0.72 }}>{cand.title}</span>
                    </button>
                  ))}
                </div>
              )}

              {joins.length > 0 && (
                <button
                  type="button"
                  className="abap-diff-btn sm ghost"
                  style={{ marginLeft: 'auto', fontSize: 11 }}
                  onClick={() => {
                    setJoins([]);
                    setActiveConnectorAlias(null);
                    setActiveNodeAlias(null);
                    setJoinFieldAliasTab('ALL');
                    setSelectedFields((prev) =>
                      prev
                        .filter((f) => f.startsWith('T1~') || !f.includes('~'))
                        .map((f) => f.replace(/^T1~/, '')),
                    );
                    setVisualFilters((prev) =>
                      prev
                        .filter((f) => !f.field.includes('~') || f.field.startsWith('T1~'))
                        .map((f) => ({ ...f, field: f.field.replace(/^T1~/, '') })),
                    );
                  }}
                  title="恢复为单表查询"
                >
                  重置单表
                </button>
              )}
            </div>
          )}

          {/* Visual No-SQL Filter Builder */}
          {showFiltersPanel && (
            <div className="abap-biz-filter-card">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 600 }}>筛选条件</span>
                  <select
                    className="abap-diff-btn sm"
                    value={filterJoin}
                    onChange={(e) => setFilterJoin(e.target.value as 'AND' | 'OR')}
                  >
                    <option value="AND">同时满足 (AND)</option>
                    <option value="OR">任一满足 (OR)</option>
                  </select>
                  <button type="button" className="abap-diff-btn sm" onClick={handleAddVisualFilter}>
                    + 新增一行
                  </button>
                </div>
                {combinedWherePreview && (
                  <code style={{ fontSize: 10.5, color: 'var(--abap-text-3)', fontFamily: 'var(--abap-mono)' }}>
                    WHERE {combinedWherePreview}
                  </code>
                )}
              </div>

              {visualFilters.length === 0 ? (
                <div style={{ fontSize: 11.5, color: 'var(--abap-text-3)' }}>
                  点击「+ 新增一行」选择字段并设置筛选值。
                </div>
              ) : (
                visualFilters.map((flt) => {
                  const needsValue = flt.op !== 'empty' && flt.op !== 'not_empty';
                  const isJoined = joins.length > 0;
                  const fieldSelectOptions: CustomSelectOption[] = isJoined
                    ? [
                        ...(flt.field &&
                        !joinTablesMeta.some((jt) =>
                          jt.schema?.fields.some((sf) => `${jt.alias}~${sf.fieldName}` === flt.field),
                        )
                          ? [{ value: flt.field, label: flt.field }]
                          : []),
                        ...joinTablesMeta.flatMap((jt) =>
                          (jt.schema?.fields ?? [])
                            .filter((sf) => sf.fieldName !== 'MANDT' && sf.fieldName !== 'CLIENT')
                            .map((sf) => ({
                              value: `${jt.alias}~${sf.fieldName}`,
                              label: `[${jt.alias}·${jt.tableName}] ${sf.fieldName}${sf.description ? ` · ${sf.description}` : ''}`,
                              badge: sf.isKey ? '主键' : undefined,
                            })),
                        ),
                      ]
                    : schema?.tableName === tableName.trim().toUpperCase() && schema.fields.length > 0
                      ? [
                          ...(flt.field && !schema.fields.some((sf) => sf.fieldName === flt.field)
                            ? [{ value: flt.field, label: flt.field }]
                            : []),
                          ...schema.fields
                            .filter((sf) => sf.fieldName !== 'MANDT' && sf.fieldName !== 'CLIENT')
                            .map((sf) => ({
                              value: sf.fieldName,
                              label: sf.description ? `${sf.fieldName} · ${sf.description}` : sf.fieldName,
                              badge: sf.isKey ? '主键' : undefined,
                            })),
                        ]
                      : [];
                  const hasSchemaFields = fieldSelectOptions.length > 0;
                  return (
                    <div key={flt.id} style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      {hasSchemaFields ? (
                        <CustomSelect
                          searchable
                          searchPlaceholder="搜索字段名或中文描述..."
                          placeholder="选择字段"
                          minTriggerWidth={210}
                          maxTriggerWidth={300}
                          menuMinWidth={320}
                          options={fieldSelectOptions}
                          value={flt.field}
                          onChange={(val) =>
                            setVisualFilters((prev) =>
                              prev.map((x) => (x.id === flt.id ? { ...x, field: val } : x)),
                            )
                          }
                        />
                      ) : (
                        <input
                          type="text"
                          className="abap-diff-search"
                          style={{ width: 170, paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
                          placeholder={isJoined ? '如 T1~BUKRS' : '字段名如 BUKRS'}
                          value={flt.field}
                          onChange={(e) =>
                            setVisualFilters((prev) =>
                              prev.map((x) =>
                                x.id === flt.id ? { ...x, field: e.target.value.toUpperCase() } : x,
                              ),
                            )
                          }
                        />
                      )}

                      <select
                        className="abap-diff-btn sm"
                        value={flt.op}
                        onChange={(e) =>
                          setVisualFilters((prev) =>
                            prev.map((x) =>
                              x.id === flt.id ? { ...x, op: e.target.value as BizFilterOp } : x,
                            ),
                          )
                        }
                      >
                        {FILTER_OP_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>

                      {needsValue && (() => {
                        const fltMeta = filterFieldMetaMap[flt.field] ?? filterFieldMetaMap[flt.field.replace(/^[A-Z0-9_]+~/, '')];
                        const fixedEntries = fltMeta?.fixedValues ? Object.entries(fltMeta.fixedValues) : [];
                        const useFixedSelect = fixedEntries.length > 0 && (flt.op === 'eq' || flt.op === 'ne');
                        const paddedPreview =
                          flt.op === 'eq' || flt.op === 'ne'
                            ? padSapAlphaValue(flt.value, fltMeta ?? { fieldName: flt.field })
                            : '';
                        const showPadHint =
                          Boolean(paddedPreview) && paddedPreview !== flt.value.trim();

                        if (useFixedSelect) {
                          const fixedOpts: CustomSelectOption[] = [
                            ...(flt.value && !fltMeta?.fixedValues?.[flt.value]
                              ? [{ value: flt.value, label: flt.value }]
                              : []),
                            ...fixedEntries.map(([code, txt]) => ({
                              value: code,
                              label: `${code} · ${txt}`,
                            })),
                          ];
                          return (
                            <CustomSelect
                              searchable
                              searchPlaceholder="搜索域代码或中文..."
                              placeholder="选择域固定值"
                              minTriggerWidth={190}
                              maxTriggerWidth={280}
                              menuMinWidth={240}
                              options={fixedOpts}
                              value={flt.value}
                              onChange={(val) =>
                                setVisualFilters((prev) =>
                                  prev.map((x) => (x.id === flt.id ? { ...x, value: val } : x)),
                                )
                              }
                            />
                          );
                        }

                        return (
                          <div style={{ flex: 1, minWidth: 160, display: 'flex', alignItems: 'center', gap: 6 }}>
                            <input
                              type="text"
                              className="abap-diff-search"
                              style={{ flex: 1, minWidth: 120, paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
                              placeholder={
                                flt.op === 'in'
                                  ? '多个值以逗号分隔，如 1000, 2000'
                                  : flt.op === 'like'
                                    ? '输入关键字或通配符'
                                    : '输入筛选值（数字将按 ALPHA 自动补前导零）'
                              }
                              value={flt.value}
                              onChange={(e) =>
                                setVisualFilters((prev) =>
                                  prev.map((x) => (x.id === flt.id ? { ...x, value: e.target.value } : x)),
                                )
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') void runDataQuery();
                              }}
                            />
                            {showPadHint && (
                              <span className="abap-biz-alpha-hint" title="执行查询时将自动按字段长度补齐前导零">
                                补零→{paddedPreview}
                              </span>
                            )}
                          </div>
                        );
                      })()}

                      <button
                        type="button"
                        className="abap-diff-btn sm ghost"
                        onClick={() => setVisualFilters((prev) => prev.filter((x) => x.id !== flt.id))}
                        title="删除此条件"
                      >
                        ✕
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Advanced SQL + Natural Language AI helper */}
          {showAdvancedSql && (
            <div
              style={{
                border: '1px solid var(--abap-border)',
                borderRadius: 7,
                padding: 10,
                background: 'var(--abap-surface-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                <input
                  type="text"
                  className="abap-diff-search"
                  style={{ flex: 1, minWidth: 240, paddingLeft: 9 }}
                  placeholder="输入自然语言查询需求（将生成 AI 只读 SQL 指令）"
                  value={aiQuestion}
                  onChange={(e) => setAiQuestion(e.target.value)}
                />
                <button
                  type="button"
                  className="abap-diff-btn sm"
                  disabled={!aiQuestion.trim()}
                  onClick={() =>
                    onCopyPrompt?.(
                      buildBusinessSqlPrompt(selectedServer, aiQuestion.trim(), schema?.tableName || tableName, schema?.fields),
                      'AI 查数提示词',
                    )
                  }
                >
                  复制 AI 查数指令
                </button>
              </div>
              <textarea
                rows={2}
                style={{
                  width: '100%',
                  fontFamily: 'var(--abap-mono)',
                  fontSize: 11.5,
                  padding: 8,
                  borderRadius: 6,
                  border: '1px solid var(--abap-border)',
                  background: 'var(--abap-surface)',
                  color: 'var(--abap-text)',
                  resize: 'vertical',
                }}
                placeholder="自定义只读 SELECT 语句（填写后优先于上方表名查询执行）"
                value={customSql}
                onChange={(e) => setCustomSql(e.target.value)}
              />
            </div>
          )}

          {queryError && <div className="abap-diff-error">{queryError}</div>}

          {/* Unified Data Workspace: Grid Card + Split-Pane 1:N Master-Detail Peek Drawer */}
          <div className="abap-biz-workspace-split">
            <div className="abap-biz-grid-card">
              {/* Integrated Grid Toolbar (Summary + Table Color Legend + Column Picker + Quick Filter + Export) */}
              <div className="abap-biz-grid-toolbar">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0 }}>
                  {queryResult ? (
                    <span style={{ fontSize: 11.5, color: 'var(--abap-text-2)' }}>
                      返回 <strong>{queryResult.rowCount}</strong> 条
                      {queryResult.truncated && (
                        <span style={{ color: 'var(--abap-warn)', marginLeft: 3 }} title="已达行数上限，可加 WHERE 或调大行数">
                          (截断)
                        </span>
                      )}
                      {rowFilter.trim() && ` · 命中 ${filteredSortedRows.length} 条`}
                    </span>
                  ) : (
                    <span style={{ fontSize: 11.5, color: 'var(--abap-text-3)' }}>
                      {tableName.trim().toUpperCase() || '未选择表'}
                      {schema?.description ? ` · ${schema.description}` : ''}
                    </span>
                  )}

                  {joins.length > 0 && (
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                      {joinTablesMeta.map((jt) => {
                        const tTheme = getAliasTheme(jt.alias);
                        return (
                          <button
                            key={jt.alias}
                            type="button"
                            className="abap-biz-legend-pill"
                            onClick={() => scrollToTableAlias(jt.alias)}
                            title={`点击定位到 ${jt.tableName} 的列`}
                          >
                            <span className="abap-biz-dot" style={{ background: tTheme.color }} />
                            <span>{jt.tableName}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {queryResult && joins.length === 0 && (
                    <span style={{ fontSize: 10.5, color: 'var(--abap-text-3)' }}>
                      点单元格补列/追表 · 点 ▸ 透视本行
                    </span>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginLeft: 'auto' }}>
                  {/* Integrated Column Picker Popover Trigger */}
                  {pickerAllTablesFields.length > 0 && (
                    <div ref={fieldPickerRef} style={{ position: 'relative' }}>
                      <button
                        type="button"
                        className={`abap-diff-btn sm ${fieldPickerOpen ? 'active' : ''}`}
                        onClick={() => setFieldPickerOpen((v) => !v)}
                        title="勾选要显示的字段列"
                      >
                        显示列 ({selectedVisibleCount || pickerAllTablesFields.length}/{pickerAllTablesFields.length}) ▾
                      </button>

                      {fieldPickerOpen && (
                        <div className="abap-biz-field-popover align-right">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <input
                              type="text"
                              className="abap-diff-search"
                              style={{ flex: 1, minWidth: 180, paddingLeft: 9 }}
                              placeholder="按字段英文名或中文描述搜索，如 LIFNR / 供应商…"
                              value={fieldSearch}
                              onChange={(e) => setFieldSearch(e.target.value)}
                              autoFocus
                            />
                            <div className="abap-diff-segmented">
                              {(
                                [
                                  ['all', `全部 ${pickerAllFields.length}`],
                                  ['selected', `已选 ${selectedVisibleCount}`],
                                  ['key', '主键'],
                                  ['custom', 'Z字段'],
                                ] as const
                              ).map(([mode, label]) => (
                                <button
                                  key={mode}
                                  type="button"
                                  className={`abap-diff-seg-btn ${fieldFilterMode === mode ? 'active' : ''}`}
                                  onClick={() => setFieldFilterMode(mode)}
                                >
                                  {label}
                                </button>
                              ))}
                            </div>
                          </div>

                          {joins.length > 0 && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                className={`abap-diff-btn sm ${joinFieldAliasTab === 'ALL' ? 'active' : 'ghost'}`}
                                onClick={() => setJoinFieldAliasTab('ALL')}
                              >
                                全部表
                              </button>
                              {joinTablesMeta.map((jt) => {
                                const tTheme = getAliasTheme(jt.alias);
                                return (
                                  <button
                                    key={jt.alias}
                                    type="button"
                                    className={`abap-diff-btn sm ${joinFieldAliasTab === jt.alias ? 'active' : 'ghost'}`}
                                    onClick={() => setJoinFieldAliasTab(jt.alias)}
                                    style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                                  >
                                    <span className="abap-biz-dot" style={{ background: tTheme.color }} />
                                    {jt.tableName || jt.alias}
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
                            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                className="abap-diff-btn sm"
                                onClick={() =>
                                  setSelectedFields((prev) =>
                                    Array.from(new Set([...prev, ...pickerFilteredFields.map((f) => f.selectKey)])),
                                  )
                                }
                              >
                                全选当前 ({pickerFilteredFields.length})
                              </button>
                              <button
                                type="button"
                                className="abap-diff-btn sm"
                                onClick={() => {
                                  const drop = new Set(pickerFilteredFields.map((f) => f.selectKey));
                                  setSelectedFields((prev) => prev.filter((x) => !drop.has(x)));
                                }}
                              >
                                取消当前
                              </button>
                              <button
                                type="button"
                                className="abap-diff-btn sm"
                                onClick={() =>
                                  setSelectedFields(pickerAllTablesFields.filter((f) => f.isKey).map((f) => f.selectKey))
                                }
                              >
                                仅主键
                              </button>
                              <button
                                type="button"
                                className="abap-diff-btn sm"
                                onClick={() => {
                                  if (joins.length === 0) {
                                    setSelectedFields(pickSmartPreviewFields(schema, { limit: 12 }));
                                  } else {
                                    const smart = joinTablesMeta.flatMap((jt, idx) =>
                                      pickSmartPreviewFields(jt.schema, { limit: idx === 0 ? 5 : 3 }).map(
                                        (f) => `${jt.alias}~${f}`,
                                      ),
                                    );
                                    setSelectedFields(Array.from(new Set(smart)));
                                  }
                                }}
                              >
                                智能精简列
                              </button>
                            </div>
                            <div style={{ display: 'flex', gap: 6 }}>
                              <button
                                type="button"
                                className="abap-diff-btn sm primary"
                                onClick={() => {
                                  setFieldPickerOpen(false);
                                  void runDataQuery();
                                }}
                              >
                                应用并查询
                              </button>
                              <button
                                type="button"
                                className="abap-diff-btn sm ghost"
                                onClick={() => setFieldPickerOpen(false)}
                              >
                                关闭
                              </button>
                            </div>
                          </div>

                          <div className="abap-biz-field-grid">
                            {pickerFilteredFields.length === 0 ? (
                              <div style={{ fontSize: 11.5, color: 'var(--abap-text-3)', padding: 12 }}>无匹配字段</div>
                            ) : (
                              pickerFilteredFields.map((f) => {
                                const checked = selectedFields.includes(f.selectKey);
                                const fTheme = getAliasTheme(f.alias);
                                return (
                                  <label
                                    key={f.selectKey}
                                    className={`abap-biz-field-item ${checked ? 'checked' : ''}`}
                                    title={`${f.tableName}.${f.fieldName} (${f.dataType ?? ''} ${f.length ?? ''}) ${f.description ?? ''}`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() =>
                                        setSelectedFields((prev) =>
                                          prev.includes(f.selectKey)
                                            ? prev.filter((x) => x !== f.selectKey)
                                            : [...prev, f.selectKey],
                                        )
                                      }
                                    />
                                    <div style={{ minWidth: 0, flex: 1 }}>
                                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                        {f.isKey && <span style={{ color: 'var(--abap-warn)', fontWeight: 700 }}>K</span>}
                                        {joins.length > 0 && (
                                          <span
                                            className="abap-biz-dot"
                                            style={{ background: fTheme.color, width: 6, height: 6 }}
                                          />
                                        )}
                                        <span style={{ fontFamily: 'var(--abap-mono)', fontWeight: 600 }}>{f.fieldName}</span>
                                        {f.dataType && (
                                          <span style={{ fontSize: 10, color: 'var(--abap-text-3)', marginLeft: 'auto' }}>
                                            {f.dataType}
                                            {f.length ? `(${f.length})` : ''}
                                          </span>
                                        )}
                                      </div>
                                      {f.description && (
                                        <div
                                          style={{
                                            color: 'var(--abap-text-2)',
                                            overflow: 'hidden',
                                            textOverflow: 'ellipsis',
                                            whiteSpace: 'nowrap',
                                          }}
                                        >
                                          {f.description}
                                        </div>
                                      )}
                                    </div>
                                  </label>
                                );
                              })
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {queryResult && (
                    <>
                      <input
                        type="text"
                        className="abap-diff-search"
                        style={{ width: 175, paddingLeft: 8 }}
                        placeholder="结果内筛选…"
                        value={rowFilter}
                        onChange={(e) => setRowFilter(e.target.value)}
                      />
                      {queryResult.rows.length > 0 && (
                        <button
                          type="button"
                          className="abap-diff-btn sm"
                          onClick={() =>
                            downloadCsv(
                              `${queryResult.tableName || 'sap_query'}_${selectedServer}.csv`,
                              rowsToCsvWithBom(queryResult.columns, filteredSortedRows),
                            )
                          }
                        >
                          导出 CSV ({filteredSortedRows.length})
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Scrollable Data Table */}
              {queryResult ? (
                <div ref={tableWrapRef} className="abap-biz-table-wrap borderless">
                  <table className="abap-biz-table">
                    <thead>
                      <tr>
                        <th style={{ width: 68, cursor: 'default' }}>
                          <label
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}
                            title="全选/取消当前页结果行（用于批量 IN 钻取）"
                          >
                            <input
                              type="checkbox"
                              checked={
                                filteredSortedRows.length > 0 &&
                                selectedRowIndices.length === filteredSortedRows.length
                              }
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedRowIndices(filteredSortedRows.map((_, i) => i));
                                } else {
                                  setSelectedRowIndices([]);
                                }
                              }}
                            />
                            <span>#</span>
                          </label>
                        </th>
                        {queryResult.columns.map((c) => {
                          const colAlias = c.sourceAlias || 'T1';
                          const colTheme = getAliasTheme(colAlias);
                          const isFlashed = highlightAlias === colAlias;
                          const colTable = c.sourceTable || queryResult.tableName || tableName.trim().toUpperCase();
                          const colField = c.sourceField || c.name;
                          const customEntry = resolveCustomDictForField(customDict, colTable, colField);
                          const displayLabel = customEntry?.fieldLabel || c.label || c.name;
                          return (
                            <th
                              key={c.name}
                              data-alias={colAlias}
                              className={isFlashed ? 'abap-biz-th-flash' : undefined}
                              style={
                                joins.length > 0
                                  ? {
                                      boxShadow: `inset 0 2.5px 0 0 ${colTheme.color}, inset 0 -1px 0 0 var(--abap-border-strong)`,
                                    }
                                  : undefined
                              }
                              onClick={() => {
                                if (sortCol === c.name) setSortAsc((v) => !v);
                                else {
                                  setSortCol(c.name);
                                  setSortAsc(true);
                                }
                              }}
                              title={`${colTable ? `${colTable}.` : ''}${colField}（点击排序）`}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                                {c.isKey && (
                                  <span style={{ color: 'var(--abap-warn)', fontWeight: 700, fontSize: 10 }}>
                                    K
                                  </span>
                                )}
                                <span>{displayLabel}</span>
                                {sortCol === c.name ? (sortAsc ? ' ↑' : ' ↓') : ''}
                                <button
                                  type="button"
                                  className="abap-diff-btn sm ghost"
                                  style={{ padding: '0 3px', fontSize: 10, opacity: customEntry ? 1 : 0.45, marginLeft: 'auto' }}
                                  onClick={(ev) => {
                                    ev.stopPropagation();
                                    setDictModalTarget({
                                      open: true,
                                      tableName: colTable || '*',
                                      fieldName: colField,
                                      fieldLabel: displayLabel !== colField ? displayLabel : '',
                                    });
                                  }}
                                  title={`为 ${colTable}.${colField} 配置中文别名或状态码词典`}
                                >
                                  词
                                </button>
                              </div>
                              {(joins.length > 0 || (displayLabel && displayLabel !== c.name)) && (
                                <span className="abap-biz-th-sub">
                                  {joins.length > 0 && (
                                    <span
                                      className="abap-biz-dot"
                                      style={{
                                        background: colTheme.color,
                                        width: 5,
                                        height: 5,
                                        marginRight: 4,
                                        verticalAlign: 'middle',
                                      }}
                                    />
                                  )}
                                  {joins.length > 0 ? `${colTable || colAlias}·${colField}` : c.name}
                                </span>
                              )}
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {filteredSortedRows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={queryResult.columns.length + 1}
                            style={{ textAlign: 'center', color: 'var(--abap-text-3)', padding: 24 }}
                          >
                            无匹配记录
                          </td>
                        </tr>
                      ) : (
                        filteredSortedRows.map((row, idx) => {
                          const isRowChecked = selectedRowIndices.includes(idx);
                          const isRowPeeked = peekRowIdx === idx;
                          return (
                            <tr
                              key={idx}
                              className={`${isRowChecked ? 'abap-biz-row-checked' : ''} ${isRowPeeked ? 'abap-biz-row-peeked' : ''}`}
                            >
                              <td style={{ color: 'var(--abap-text-3)' }}>
                                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                  <input
                                    type="checkbox"
                                    checked={isRowChecked}
                                    onChange={(e) => {
                                      if (e.target.checked) {
                                        setSelectedRowIndices((prev) => Array.from(new Set([...prev, idx])));
                                      } else {
                                        setSelectedRowIndices((prev) => prev.filter((x) => x !== idx));
                                      }
                                    }}
                                  />
                                  <span style={{ minWidth: 16 }}>{idx + 1}</span>
                                  <button
                                    type="button"
                                    className={`abap-biz-peek-btn ${isRowPeeked ? 'active' : ''}`}
                                    onClick={() => setPeekRowIdx((cur) => (cur === idx ? null : idx))}
                                    title="行透视：在右侧直接展开该行关联的 1:N 明细表与主数据"
                                  >
                                    ▸
                                  </button>
                                </div>
                              </td>
                              {queryResult.columns.map((c) => {
                                const val = row[c.name] === null || row[c.name] === undefined ? '' : String(row[c.name]);
                                const trimVal = val.trim();
                                const canDrill = trimVal.length > 0;
                                const isActiveCell =
                                  drillTarget?.activeRowIdx === idx &&
                                  drillTarget?.sourceField === (c.sourceField || c.name);
                                const baseFieldName = (c.sourceField || c.name).toUpperCase();
                                const colTableName = c.sourceTable || queryResult.tableName || tableName.trim().toUpperCase();
                                const customEntry = resolveCustomDictForField(customDict, colTableName, baseFieldName);
                                const mergedFixed =
                                  c.fixedValues || customEntry?.statusMap
                                    ? { ...(c.fixedValues ?? {}), ...(customEntry?.statusMap ?? {}) }
                                    : undefined;
                                const fixedMeaning = trimVal && mergedFixed ? mergedFixed[trimVal] : undefined;
                                const isCurrencyAmountCol =
                                  c.type === 'CURR' ||
                                  /^(NETPR|NETWR|WRBTR|DMBTR|DMBE2|BRTWR)$/.test(baseFieldName);
                                const rowCurrCode = isCurrencyAmountCol
                                  ? String(row.WAERS ?? row.WAERK ?? row.HWAER ?? '').trim()
                                  : '';
                                const currFormatted = isCurrencyAmountCol
                                  ? formatSapCurrencyValue(val, rowCurrCode, queryResult.currencyDecimals)
                                  : null;
                                const titleParts = [val];
                                if (fixedMeaning) titleParts.push(`域值含义: ${fixedMeaning}`);
                                if (currFormatted) titleParts.push(`按 TCURX(${currFormatted.decimals}位) 折算: ${currFormatted.display}`);
                                if (canDrill) titleParts.push('点击顺手补列或追下一表');
                                return (
                                  <td
                                    key={c.name}
                                    title={titleParts.join(' · ')}
                                    className={`${canDrill ? 'abap-biz-cell-drillable' : ''} ${isActiveCell ? 'abap-biz-cell-active' : ''}`}
                                    onClick={(e) => {
                                      if (canDrill) {
                                        handleOpenCellDrill(
                                          c.name,
                                          val,
                                          idx,
                                          undefined,
                                          e.currentTarget.getBoundingClientRect(),
                                        );
                                      }
                                    }}
                                  >
                                    <span>{val}</span>
                                    {fixedMeaning && (
                                      <span className="abap-biz-fixed-tag">{fixedMeaning}</span>
                                    )}
                                    {currFormatted && (
                                      <span className="abap-biz-curr-tag">{currFormatted.display}</span>
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="abap-diff-empty">
                  输入表名或从上方选择收藏台账开始查询
                </div>
              )}

              {/* Bottom Floating Batch Action Bar pinned inside grid card (never scrolls away!) */}
              {queryResult && selectedRowIndices.length > 0 && (() => {
                const activeColName =
                  batchDrillCol && queryResult.columns.some((c) => c.name === batchDrillCol)
                    ? batchDrillCol
                    : queryResult.columns.find((c) => c.name !== 'MANDT' && c.name !== 'CLIENT')?.name ??
                      queryResult.columns[0]?.name ??
                      '';
                const colMeta = queryResult.columns.find((c) => c.name === activeColName);
                const batchSrcTable = colMeta?.sourceTable || queryResult.tableName || tableName.trim().toUpperCase();
                const batchSrcField = colMeta?.sourceField || activeColName;
                const batchValues = Array.from(
                  new Set(
                    selectedRowIndices
                      .map((ri) => filteredSortedRows[ri]?.[activeColName])
                      .map((v) => (v === null || v === undefined ? '' : String(v).trim()))
                      .filter(Boolean),
                  ),
                ).slice(0, 50);
                const batchHops = suggestNextHops(batchSrcTable, batchSrcField);

                return (
                  <div ref={batchBarRef} className="abap-biz-batch-float">
                    {batchPickerOpen && (
                      <div className="abap-biz-batch-popover">
                        <div className="abap-biz-pop-head">
                          <span>
                            批量 IN 追下表：
                            <code style={{ fontFamily: 'var(--abap-mono)', color: 'var(--abap-accent)' }}>
                              {batchSrcField} ({batchValues.length} 项)
                            </code>
                          </span>
                          <button
                            type="button"
                            className="abap-diff-btn sm ghost"
                            onClick={() => setBatchPickerOpen(false)}
                          >
                            ✕
                          </button>
                        </div>

                        {batchHops.length > 0 && (
                          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                            {batchHops.map((hop) => (
                              <button
                                key={hop.tableName}
                                type="button"
                                className="abap-biz-hop-chip"
                                onClick={() => void handleDrillToTable(hop.tableName, hop.targetField, batchValues)}
                              >
                                <span>→</span>
                                <strong style={{ fontFamily: 'var(--abap-mono)' }}>{hop.tableName}</strong>
                                <span style={{ color: 'var(--abap-text-2)' }}>{hop.title}</span>
                              </button>
                            ))}
                          </div>
                        )}

                        <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
                          <input
                            type="text"
                            className="abap-diff-search"
                            style={{ flex: 1, paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
                            placeholder="目标表如 EKPO / Z*"
                            value={batchCustomTable}
                            onChange={(e) => setBatchCustomTable(e.target.value.toUpperCase())}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && batchCustomTable.trim()) {
                                void handleDrillToTable(
                                  batchCustomTable,
                                  batchTargetField || batchSrcField,
                                  batchValues,
                                );
                              }
                            }}
                            autoFocus
                          />
                          <input
                            type="text"
                            className="abap-diff-search"
                            style={{ width: 96, paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
                            placeholder={batchSrcField}
                            value={batchTargetField}
                            onChange={(e) => setBatchTargetField(e.target.value.toUpperCase())}
                          />
                          <button
                            type="button"
                            className="abap-diff-btn sm primary"
                            disabled={!batchCustomTable.trim() || batchValues.length === 0}
                            onClick={() =>
                              void handleDrillToTable(
                                batchCustomTable,
                                batchTargetField || batchSrcField,
                                batchValues,
                              )
                            }
                          >
                            跳查
                          </button>
                        </div>
                      </div>
                    )}

                    <span style={{ fontWeight: 600, color: 'var(--abap-accent)' }}>
                      已选 {selectedRowIndices.length} 行
                    </span>
                    <span style={{ opacity: 0.5 }}>·</span>
                    <span style={{ fontSize: 11, color: 'var(--abap-text-2)' }}>按</span>
                    <select
                      className="abap-diff-btn sm"
                      value={activeColName}
                      onChange={(e) => {
                        setBatchDrillCol(e.target.value);
                        setBatchTargetField('');
                      }}
                    >
                      {queryResult.columns
                        .filter((c) => c.name !== 'MANDT' && c.name !== 'CLIENT')
                        .map((c) => (
                          <option key={c.name} value={c.name}>
                            {c.label ? `${c.name} · ${c.label}` : c.name}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      className="abap-diff-btn sm primary"
                      disabled={batchValues.length === 0}
                      onClick={() => {
                        setBatchTargetField(batchSrcField);
                        setBatchPickerOpen((v) => !v);
                      }}
                    >
                      → 批量 IN 追下表 ({batchValues.length})
                    </button>
                    <button
                      type="button"
                      className="abap-diff-btn sm"
                      disabled={batchValues.length === 0}
                      onClick={() => {
                        if (typeof navigator !== 'undefined' && navigator.clipboard) {
                          void navigator.clipboard.writeText(batchValues.join('\n'));
                        }
                      }}
                    >
                      复制值
                    </button>
                    <button
                      type="button"
                      className="abap-diff-btn sm ghost"
                      onClick={() => {
                        setSelectedRowIndices([]);
                        setBatchPickerOpen(false);
                      }}
                    >
                      取消
                    </button>
                  </div>
                );
              })()}
            </div>

            {/* Split-Pane 1:N Master-Detail Peek Drawer */}
            {queryResult && peekRowIdx !== null && filteredSortedRows[peekRowIdx] && (
              <BizPeekDrawer
                serverName={selectedServer}
                primaryTable={queryResult.tableName || tableName.trim().toUpperCase()}
                row={filteredSortedRows[peekRowIdx]}
                rowIndex={peekRowIdx}
                totalRows={filteredSortedRows.length}
                columns={queryResult.columns}
                onStepRow={(nextIdx) => {
                  if (nextIdx >= 0 && nextIdx < filteredSortedRows.length) {
                    setPeekRowIdx(nextIdx);
                  }
                }}
                onClose={() => setPeekRowIdx(null)}
                onPromoteToMain={({ tableName: tName, targetField, matchValue }) => {
                  void handleDrillToTable(tName, targetField, [matchValue]);
                }}
                onMergeIntoJoin={({ sourceAlias, sourceField, targetTable, targetField }) => {
                  void handleSmartAddJoin({
                    tableName: targetTable,
                    sourceAlias,
                    leftField: sourceField,
                    rightField: targetField,
                  });
                }}
                onExportCsv={(filename, cols, rows) => {
                  downloadCsv(filename, rowsToCsvWithBom(cols, rows));
                }}
              />
            )}
          </div>

          {/* Anchored Cell Quick-Action Micro-Popover (Zero Layout Shift!) */}
          {drillTarget && drillAnchor && (() => {
            const singleCand =
              drillTarget.values.length === 1
                ? extractDrillCandidates(drillTarget.sourceField, drillTarget.values[0])
                : [];
            const activeCand = singleCand[drillCandidateIdx] ?? singleCand[0];
            const lookupField = activeCand?.fieldHint ?? drillTarget.sourceField;
            const nextHops = suggestNextHops(drillTarget.sourceTable, lookupField);
            const activeVal = activeCand?.value ?? drillTarget.values[0];

            const lookupHops = nextHops.filter((h) => classifyRelationKind(drillTarget.sourceTable, h.tableName) === 'lookup');
            const detailHops = nextHops.filter((h) => classifyRelationKind(drillTarget.sourceTable, h.tableName) === 'detail');
            // Always give at least 1-2 mergeable suggestions even if all hops are detail tables
            const mergeRowHops = lookupHops.length > 0 ? lookupHops : nextHops.slice(0, 3);
            const drillRowHops = detailHops.length > 0 ? detailHops : nextHops;

            const ddicNeedle = ddicFilter.trim().toLowerCase();
            const ddicItems = (relatedTablesResult?.items ?? []).filter(
              (item) =>
                !ddicNeedle ||
                item.tableName.toLowerCase().includes(ddicNeedle) ||
                (item.description ?? '').toLowerCase().includes(ddicNeedle),
            );

            return (
              <div
                ref={cellPopoverRef}
                className="abap-biz-cell-popover"
                style={{ top: drillAnchor.top, left: drillAnchor.left }}
              >
                {/* Header */}
                <div className="abap-biz-cell-pop-head">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
                    <code style={{ fontFamily: 'var(--abap-mono)', fontSize: 11, color: 'var(--abap-text-3)' }}>
                      {drillTarget.sourceTable}.{drillTarget.sourceField}
                    </code>
                    <code className="abap-biz-cell-val-pill" title={activeVal}>
                      {activeVal}
                    </code>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 3, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="abap-diff-btn sm ghost"
                      onClick={() => {
                        if (typeof navigator !== 'undefined' && navigator.clipboard) {
                          void navigator.clipboard.writeText(activeVal);
                          setCopiedDrillVal(true);
                          setTimeout(() => setCopiedDrillVal(false), 1000);
                        }
                      }}
                    >
                      {copiedDrillVal ? '已复制' : '复制'}
                    </button>
                    {typeof drillTarget.activeRowIdx === 'number' && (
                      <button
                        type="button"
                        className="abap-diff-btn sm ghost"
                        onClick={() => {
                          setPeekRowIdx(drillTarget.activeRowIdx!);
                          setDrillTarget(null);
                          setDrillAnchor(null);
                        }}
                        title="在右侧抽屉透视该行的 1:N 关联子表"
                      >
                        ▸ 透视本行
                      </button>
                    )}
                    {(() => {
                      const sf = drillTarget.sourceField.toUpperCase();
                      const st = drillTarget.sourceTable.toUpperCase();
                      const panoKind: SapDocPanoramaType | null =
                        sf === 'EBELN'
                          ? 'PO'
                          : sf === 'MBLNR' || (sf === 'BELNR' && st === 'EKBE')
                            ? 'MATDOC'
                            : sf === 'BELNR' && (st === 'BKPF' || st === 'BSEG' || st === 'ACDOCA')
                              ? 'FI'
                              : sf === 'VBELN' && (st === 'VBAK' || st === 'VBAP')
                                ? 'SO'
                                : null;
                      if (!panoKind || !activeVal) return null;
                      return (
                        <button
                          type="button"
                          className="abap-diff-btn sm ghost"
                          onClick={() => {
                            setDrillTarget(null);
                            setDrillAnchor(null);
                            openDocumentPanorama(panoKind, activeVal);
                          }}
                          title="打开单据 360° 全景透视与卡点诊断"
                        >
                          单据全景
                        </button>
                      );
                    })()}
                    <button
                      type="button"
                      className="abap-diff-btn sm ghost"
                      onClick={() => {
                        const t = drillTarget.sourceTable;
                        const f = drillTarget.sourceField;
                        setDrillTarget(null);
                        setDrillAnchor(null);
                        setDictModalTarget({ open: true, tableName: t, fieldName: f });
                      }}
                      title="为该字段维护项目状态码中文译文"
                    >
                      词典
                    </button>
                    <button
                      type="button"
                      className="abap-diff-btn sm ghost"
                      onClick={() => {
                        setDrillTarget(null);
                        setDrillAnchor(null);
                      }}
                    >
                      ✕
                    </button>
                  </div>
                </div>

                {/* Compound Key Split Candidates (AWKEY / OBJNR / VGBEL / SMBLN) */}
                {singleCand.length > 1 && (
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {singleCand.map((cand, cIdx) => (
                      <button
                        key={cIdx}
                        type="button"
                        className={`abap-diff-btn sm ${cIdx === drillCandidateIdx ? 'active' : 'ghost'}`}
                        onClick={() => {
                          setDrillCandidateIdx(cIdx);
                          setDrillTargetField(cand.fieldHint ?? drillTarget.sourceField);
                          if (cand.extraTableHint) setDrillCustomTable(cand.extraTableHint);
                        }}
                      >
                        {cand.label}
                      </button>
                    ))}
                  </div>
                )}

                {/* Section 1: Horizontal VLOOKUP / Quick Merge into Current Table */}
                {!showAdvancedSql && mergeRowHops.length > 0 && (
                  <div className="abap-biz-pop-section">
                    <div className="abap-biz-pop-sec-title">横向拼列</div>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {mergeRowHops.slice(0, 4).map((hop) => (
                        <button
                          key={`merge-${hop.tableName}`}
                          type="button"
                          className="abap-biz-action-chip merge"
                          disabled={addJoinLoading}
                          onClick={() =>
                            void handleSmartAddJoin({
                              tableName: hop.tableName,
                              sourceAlias: drillTarget.sourceAlias,
                              leftField: drillTarget.sourceField,
                              rightField: hop.targetField,
                            })
                          }
                          title={`不离开当前表，把 ${hop.tableName}（${hop.title}）拼到右侧查看`}
                        >
                          <span>+ 拼上</span>
                          <strong style={{ fontFamily: 'var(--abap-mono)' }}>{hop.tableName}</strong>
                          <span style={{ opacity: 0.78 }}>{hop.title}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Section 2: Vertical Drilldown to Next Table */}
                {drillRowHops.length > 0 && (
                  <div className="abap-biz-pop-section">
                    <div className="abap-biz-pop-sec-title">纵向跳查</div>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {drillRowHops.slice(0, 4).map((hop) => (
                        <button
                          key={`drill-${hop.tableName}`}
                          type="button"
                          className="abap-biz-action-chip drill"
                          disabled={queryLoading}
                          onClick={() => void handleDrillToTable(hop.tableName, hop.targetField)}
                          title={`跳查 ${hop.tableName}（${hop.targetField} = ${activeVal}）`}
                        >
                          <span>→ 追</span>
                          <strong style={{ fontFamily: 'var(--abap-mono)' }}>{hop.tableName}</strong>
                          <span style={{ opacity: 0.78 }}>{hop.title}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Section 3: SAP DDIC Discovery & Custom Target */}
                <div className="abap-biz-pop-section" style={{ borderTop: '1px solid var(--abap-border)', paddingTop: 7 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <button
                      type="button"
                      className="abap-diff-btn sm"
                      disabled={relatedTablesLoading}
                      onClick={() => void handleLoadRelatedTables()}
                      title="查 SAP DD08L 外键与 DD03L 同数据元素表（含 Z* 自建表）"
                    >
                      {relatedTablesLoading
                        ? '检索数据字典…'
                        : relatedTablesResult
                          ? `数据字典 (${relatedTablesResult.items.length} 表)`
                          : '搜数据字典关联表 (含Z表)'}
                    </button>
                    {relatedTablesResult && (
                      <input
                        type="text"
                        className="abap-diff-search"
                        style={{ flex: 1, paddingLeft: 7 }}
                        placeholder="过滤关联表..."
                        value={ddicFilter}
                        onChange={(e) => setDdicFilter(e.target.value)}
                      />
                    )}
                  </div>

                  {relatedTablesError && <div className="abap-diff-error">{relatedTablesError}</div>}

                  {relatedTablesResult && (
                    <div className="abap-biz-ddic-mini-list">
                      {ddicItems.length === 0 ? (
                        <div style={{ fontSize: 11, color: 'var(--abap-text-3)', padding: 6 }}>无匹配关联表</div>
                      ) : (
                        ddicItems.slice(0, 20).map((item) => (
                          <div key={`${item.tableName}-${item.fieldName}`} className="abap-biz-ddic-mini-row">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0, flex: 1 }}>
                              {item.relation === 'fk' && <span className="abap-biz-kind-pill lookup">外键</span>}
                              <strong style={{ fontFamily: 'var(--abap-mono)', fontSize: 11.5 }}>{item.tableName}</strong>
                              {item.description && (
                                <span style={{ fontSize: 11, color: 'var(--abap-text-2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {item.description}
                                </span>
                              )}
                            </div>
                            <div style={{ display: 'flex', gap: 3, flexShrink: 0 }}>
                              {!showAdvancedSql && (
                                <button
                                  type="button"
                                  className="abap-diff-btn sm ghost"
                                  onClick={() =>
                                    void handleSmartAddJoin({
                                      tableName: item.tableName,
                                      sourceAlias: drillTarget.sourceAlias,
                                      leftField: drillTarget.sourceField,
                                      rightField: item.fieldName,
                                    })
                                  }
                                >
                                  + 拼列
                                </button>
                              )}
                              <button
                                type="button"
                                className="abap-diff-btn sm"
                                onClick={() => void handleDrillToTable(item.tableName, item.fieldName)}
                              >
                                → 跳查
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {/* Custom Table Quick Action */}
                  <div style={{ display: 'flex', gap: 4, alignItems: 'center', marginTop: 2 }}>
                    <input
                      type="text"
                      className="abap-diff-search"
                      style={{ flex: 1, minWidth: 90, paddingLeft: 7, fontFamily: 'var(--abap-mono)' }}
                      placeholder="任意表如 Z*"
                      value={drillCustomTable}
                      onChange={(e) => setDrillCustomTable(e.target.value.toUpperCase())}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && drillCustomTable.trim()) {
                          void handleDrillToTable(drillCustomTable, drillTargetField);
                        }
                      }}
                    />
                    <input
                      type="text"
                      className="abap-diff-search"
                      style={{ width: 84, paddingLeft: 7, fontFamily: 'var(--abap-mono)' }}
                      placeholder="字段"
                      value={drillTargetField}
                      onChange={(e) => setDrillTargetField(e.target.value.toUpperCase())}
                    />
                    {!showAdvancedSql && (
                      <button
                        type="button"
                        className="abap-diff-btn sm"
                        disabled={!drillCustomTable.trim() || addJoinLoading}
                        onClick={() =>
                          void handleSmartAddJoin({
                            tableName: drillCustomTable,
                            sourceAlias: drillTarget.sourceAlias,
                            leftField: drillTarget.sourceField,
                            rightField: drillTargetField || drillTarget.sourceField,
                          })
                        }
                        title="将该表拼入当前表右侧"
                      >
                        + 拼列
                      </button>
                    )}
                    <button
                      type="button"
                      className="abap-diff-btn sm primary"
                      disabled={!drillCustomTable.trim() || queryLoading}
                      onClick={() => void handleDrillToTable(drillCustomTable, drillTargetField)}
                    >
                      跳查
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* ── 1b. 单据 360° 全景透视与卡点诊断 ───────────────────────────────── */}
      {subView === 'panorama' && (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', padding: 12, gap: 10, overflow: 'auto' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <div className="abap-diff-segmented">
              {(
                [
                  ['PO', '采购订单 PO'],
                  ['SO', '销售订单 SO'],
                  ['MATDOC', '物料凭证'],
                  ['FI', '会计凭证'],
                ] as const
              ).map(([kind, label]) => (
                <button
                  key={kind}
                  type="button"
                  className={`abap-diff-seg-btn ${panoType === kind ? 'active' : ''}`}
                  onClick={() => setPanoType(kind)}
                >
                  {label}
                </button>
              ))}
            </div>
            <input
              type="text"
              className="abap-diff-search"
              style={{ width: 170, paddingLeft: 9, fontFamily: 'var(--abap-mono)' }}
              placeholder={
                panoType === 'PO'
                  ? '采购单号如 4500155753'
                  : panoType === 'SO'
                    ? '销售单号如 10000886'
                    : panoType === 'MATDOC'
                      ? '物料凭证如 5001886757'
                      : '会计凭证如 5001727349'
              }
              value={panoDoc}
              onChange={(e) => setPanoDoc(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void runDocumentPanorama();
              }}
            />
            {(() => {
              const targetField =
                panoType === 'PO' ? 'EBELN' : panoType === 'SO' ? 'VBELN' : panoType === 'MATDOC' ? 'MBLNR' : 'BELNR';
              const padded = padSapAlphaValue(panoDoc, { fieldName: targetField });
              if (!padded || padded === panoDoc.trim().toUpperCase()) return null;
              return <span className="abap-biz-alpha-hint">补零→{padded}</span>;
            })()}
            {panoType === 'FI' && (
              <input
                type="text"
                className="abap-diff-search"
                style={{ width: 95, paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
                placeholder="公司代码"
                value={panoBukrs}
                onChange={(e) => setPanoBukrs(e.target.value.toUpperCase())}
              />
            )}
            {(panoType === 'FI' || panoType === 'MATDOC') && (
              <input
                type="text"
                className="abap-diff-search"
                style={{ width: 80, paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
                placeholder="年度"
                value={panoGjahr}
                onChange={(e) => setPanoGjahr(e.target.value)}
              />
            )}
            <button
              type="button"
              className="abap-diff-btn sm primary"
              disabled={panoLoading || !panoDoc.trim()}
              onClick={() => void runDocumentPanorama()}
            >
              {panoLoading ? '诊断中…' : '全景诊断'}
            </button>
            <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 5 }}>
              <button
                type="button"
                className="abap-diff-btn sm ghost"
                onClick={() => loadDemoPanorama('po_issue')}
              >
                PO 示例
              </button>
              <button
                type="button"
                className="abap-diff-btn sm ghost"
                onClick={() => loadDemoPanorama('so_blocked')}
              >
                SO 示例
              </button>
            </div>
          </div>

          {/* Customizable Panorama Favorites Bar */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 11, color: 'var(--abap-text-3)', fontWeight: 600 }}>收藏单据：</span>
            {visiblePanoFavorites.map((p) => {
              const isAct = activePanoFavId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  className="abap-biz-preset-chip"
                  style={{
                    cursor: 'pointer',
                    ...(isAct ? { borderColor: 'var(--abap-accent)', color: 'var(--abap-accent)', fontWeight: 600 } : {}),
                  }}
                  title={p.note || `${p.docType} ${p.docNumber}`}
                  onClick={() => {
                    setActivePanoFavId(p.id);
                    openDocumentPanorama(p.docType, p.docNumber, {
                      companyCode: p.companyCode,
                      fiscalYear: p.fiscalYear,
                      runNow: true,
                    });
                  }}
                >
                  {p.pinned ? '★ ' : ''}
                  {p.label}
                </button>
              );
            })}
            <button
              type="button"
              className="abap-diff-btn sm"
              disabled={!panoDoc.trim()}
              onClick={() => {
                setShowPanoSaveBar((v) => !v);
                if (!showPanoSaveBar) {
                  const cur = panoFavorites.find((p) => p.id === activePanoFavId);
                  setPanoFavNameInput(cur?.label ?? `${panoType} ${panoDoc.trim().toUpperCase()}`);
                  setEditingPanoFavId(cur?.id ?? null);
                }
              }}
            >
              ☆ 收藏当前
            </button>
            <button
              type="button"
              className="abap-diff-btn sm ghost"
              onClick={() => setFavoritesModalTab('panorama')}
            >
              管理收藏夹 ({panoFavorites.length})
            </button>
          </div>

          {showPanoSaveBar && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                flexWrap: 'wrap',
                padding: '7px 10px',
                borderRadius: 6,
                border: '1px solid var(--abap-border)',
                background: 'var(--abap-surface-subtle)',
              }}
            >
              <span style={{ fontSize: 11.5, fontWeight: 600 }}>
                {editingPanoFavId ? '更新单据收藏：' : '收藏当前单据：'}
              </span>
              <input
                type="text"
                className="abap-diff-search"
                style={{ width: 210, paddingLeft: 8 }}
                placeholder="输入收藏名称"
                value={panoFavNameInput}
                onChange={(e) => setPanoFavNameInput(e.target.value)}
              />
              {editingPanoFavId && (
                <button
                  type="button"
                  className="abap-diff-btn sm primary"
                  onClick={() => handleUpdatePanoFavorite(editingPanoFavId)}
                >
                  更新原收藏
                </button>
              )}
              <button
                type="button"
                className={`abap-diff-btn sm ${editingPanoFavId ? '' : 'primary'}`}
                onClick={handleSaveNewPanoFavorite}
              >
                {editingPanoFavId ? '另存为新收藏' : '保存收藏'}
              </button>
              <button
                type="button"
                className="abap-diff-btn sm ghost"
                onClick={() => {
                  setShowPanoSaveBar(false);
                  setEditingPanoFavId(null);
                }}
              >
                取消
              </button>
            </div>
          )}

          {panoError && <div className="abap-diff-error">{panoError}</div>}

          {panoResult ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: 14 }}>{panoResult.title}</strong>
                  {panoResult.subtitle && (
                    <span style={{ fontSize: 12, color: 'var(--abap-text-2)' }}>{panoResult.subtitle}</span>
                  )}
                </div>
                <span style={{ fontSize: 11, color: 'var(--abap-text-3)' }}>系统：{panoResult.serverName}</span>
              </div>

              <div className="abap-biz-pano-metrics">
                {panoResult.metrics.map((m, i) => (
                  <div key={i} className={`abap-biz-pano-metric ${m.tone ?? 'neutral'}`}>
                    <span style={{ fontSize: 10.5, color: 'var(--abap-text-3)' }}>{m.label}</span>
                    <strong style={{ fontSize: 13.5, fontFamily: 'var(--abap-mono)' }}>{m.value}</strong>
                  </div>
                ))}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {panoResult.blockers.map((b, i) => (
                  <div key={i} className={`abap-biz-pano-blocker ${b.severity}`}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                        <span
                          className="abap-biz-dot"
                          style={{
                            background:
                              b.severity === 'err'
                                ? 'var(--abap-err, #dc2626)'
                                : b.severity === 'warn'
                                  ? 'var(--abap-warn, #d97706)'
                                  : 'var(--abap-ok, #16a34a)',
                          }}
                        />
                        <span>{b.title}</span>
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--abap-text-2)', marginTop: 2 }}>{b.detail}</div>
                    </div>
                    {b.stageTable && (
                      <span className="abap-biz-preset-chip" style={{ fontSize: 10.5, fontFamily: 'var(--abap-mono)' }}>
                        {b.stageTable}
                      </span>
                    )}
                  </div>
                ))}
              </div>

              {panoResult.stages.map((st) => (
                <div key={st.id} className="abap-biz-pano-stage">
                  <div className="abap-biz-pano-stage-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 12 }}>{st.title}</strong>
                      <code style={{ fontSize: 11, fontFamily: 'var(--abap-mono)', color: 'var(--abap-accent)' }}>
                        {st.tableName}
                      </code>
                      <span style={{ fontSize: 11.5, color: 'var(--abap-text-2)' }}>{st.summary}</span>
                    </div>
                    {st.whereHint && (
                      <button
                        type="button"
                        className="abap-diff-btn sm"
                        onClick={() => {
                          setSubView('data');
                          setTableName(st.tableName);
                          setJoins([]);
                          setVisualFilters([]);
                          setWhereClause(st.whereHint ?? '');
                          setShowAdvancedSql(false);
                          void ensureTableSchema(st.tableName, { updatePrimary: true });
                          void runDataQuery(undefined, {
                            tableName: st.tableName,
                            joins: [],
                            whereClause: st.whereHint ?? '',
                            filters: [],
                            fields: [],
                          });
                        }}
                      >
                        在数据查询中打开
                      </button>
                    )}
                  </div>
                  {st.rows.length > 0 ? (
                    <div style={{ overflowX: 'auto' }}>
                      <table className="abap-biz-table">
                        <thead>
                          <tr>
                            {st.columns.map((c) => (
                              <th key={c.name} style={{ cursor: 'default' }}>
                                <div>{c.label || c.name}</div>
                                {c.label && c.label !== c.name && <span className="abap-biz-th-sub">{c.name}</span>}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {st.rows.map((r, rIdx) => (
                            <tr key={rIdx}>
                              {st.columns.map((c) => {
                                const val = r[c.name] === null || r[c.name] === undefined ? '' : String(r[c.name]);
                                const t = val.trim();
                                const fixed = t && c.fixedValues ? c.fixedValues[t] : undefined;
                                const isAmt = c.type === 'CURR' || /^(NETWR|WRBTR|DMBTR|NETPR)$/.test(c.name);
                                const curr = isAmt ? String(r.WAERS ?? r.WAERK ?? '').trim() : '';
                                const currFmt = isAmt ? formatSapCurrencyValue(val, curr, panoResult.currencyDecimals) : null;
                                return (
                                  <td key={c.name} title={val}>
                                    <span>{val}</span>
                                    {fixed && <span className="abap-biz-fixed-tag">{fixed}</span>}
                                    {currFmt && <span className="abap-biz-curr-tag">{currFmt.display}</span>}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div style={{ padding: '10px 12px', fontSize: 11.5, color: 'var(--abap-text-3)' }}>
                      该环节暂无关联记录
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="abap-diff-empty">
              输入业务单号执行全景诊断
            </div>
          )}
        </div>
      )}

      {/* ── 2. 跨端对数（DEV 100 vs QAS 100 配置/数据 Diff） ────────────────── */}
      {subView === 'compare' && (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', padding: 12, gap: 10, overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 11.5, color: 'var(--abap-text-2)' }}>源端 A:</span>
            <CustomSelect
              options={serverOptions}
              value={compareServerA}
              onChange={(v) => setCompareServerA(v)}
              menuMinWidth={210}
            />
            <span style={{ fontSize: 12, color: 'var(--abap-text-3)' }}>⇄</span>
            <span style={{ fontSize: 11.5, color: 'var(--abap-text-2)' }}>目标端 B:</span>
            <CustomSelect
              options={serverOptions}
              value={compareServerB}
              onChange={(v) => setCompareServerB(v)}
              menuMinWidth={210}
            />
            <input
              type="text"
              className="abap-diff-search"
              style={{ maxWidth: 140, paddingLeft: 9, fontFamily: 'var(--abap-mono)' }}
              placeholder="对比表名"
              value={compareTable}
              onChange={(e) => setCompareTable(e.target.value.toUpperCase())}
            />
            <input
              type="text"
              className="abap-diff-search"
              style={{ flex: 1, minWidth: 160, paddingLeft: 9, fontFamily: 'var(--abap-mono)' }}
              placeholder="可选 WHERE，如 NAME LIKE 'Z%'"
              value={compareWhere}
              onChange={(e) => setCompareWhere(e.target.value)}
            />
            <button
              type="button"
              className="abap-diff-btn sm primary"
              disabled={compareLoading}
              onClick={() => void runCompare()}
            >
              {compareLoading ? '对数中…' : '开始跨端对比'}
            </button>
          </div>

          {compareError && <div className="abap-diff-error">{compareError}</div>}

          {compareResult ? (
            <>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span className="abap-tr-pill ok">仅 {compareResult.serverA}: {compareResult.summary.onlyA}</span>
                  <span className="abap-tr-pill fail">仅 {compareResult.serverB}: {compareResult.summary.onlyB}</span>
                  <span className="abap-tr-pill warn">字段差异: {compareResult.summary.diff}</span>
                  <span className="abap-tr-pill muted">完全一致: {compareResult.summary.same}</span>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, marginLeft: 6, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={compareOnlyDiff}
                      onChange={(e) => setCompareOnlyDiff(e.target.checked)}
                    />
                    仅显示差异行
                  </label>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="abap-diff-btn sm"
                    onClick={() =>
                      onCopyPrompt?.(
                        buildBusinessComparePrompt(
                          compareResult.serverA,
                          compareResult.serverB,
                          compareResult.tableName,
                          compareResult.summary,
                        ),
                        '跨端对数分析提示词',
                      )
                    }
                  >
                    复制 AI 差异排查指令
                  </button>
                  <button
                    type="button"
                    className="abap-diff-btn sm"
                    onClick={() => {
                      const csvCols = [
                        { name: 'STATUS', label: '对比状态' },
                        { name: 'KEY', label: '主键' },
                        { name: 'DIFFS', label: '差异明细' },
                        ...compareResult.columns,
                      ];
                      const csvRows = compareResult.rows
                        .filter((r) => !compareOnlyDiff || r.status !== 'same')
                        .map((r) => ({
                          STATUS: r.status,
                          KEY: r.keyDisplay,
                          DIFFS: r.diffs?.map((d) => `${d.field}: ${d.valueA} -> ${d.valueB}`).join(' | ') ?? '',
                          ...(r.rowA ?? r.rowB ?? {}),
                        }));
                      downloadCsv(`${compareResult.tableName}_diff.csv`, rowsToCsvWithBom(csvCols, csvRows));
                    }}
                  >
                    导出差异 CSV
                  </button>
                </div>
              </div>

              <div className="abap-biz-table-wrap">
                <table className="abap-biz-table">
                  <thead>
                    <tr>
                      <th style={{ width: 92 }}>状态</th>
                      <th>主键（自动忽略 MANDT）</th>
                      <th>差异字段（A → B）</th>
                      {compareResult.columns.slice(0, 8).map((c) => (
                        <th key={c.name}>
                          <div>{c.label || c.name}</div>
                          {c.label && c.label !== c.name && <span className="abap-biz-th-sub">{c.name}</span>}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {compareResult.rows
                      .filter((r) => !compareOnlyDiff || r.status !== 'same')
                      .map((r, idx) => {
                        const rowCls =
                          r.status === 'onlyA'
                            ? 'abap-biz-row-onlyA'
                            : r.status === 'onlyB'
                              ? 'abap-biz-row-onlyB'
                              : r.status === 'diff'
                                ? 'abap-biz-row-diff'
                                : undefined;
                        const label =
                          r.status === 'onlyA'
                            ? '仅左侧 A'
                            : r.status === 'onlyB'
                              ? '仅右侧 B'
                              : r.status === 'diff'
                                ? '值有差异'
                                : '一致';
                        const diffSet = new Set((r.diffs ?? []).map((d) => d.field));
                        return (
                          <tr key={`${idx}:${r.keyDisplay}`} className={rowCls}>
                            <td>
                              <span
                                className={`abap-tr-pill ${
                                  r.status === 'onlyA'
                                    ? 'ok'
                                    : r.status === 'onlyB'
                                      ? 'fail'
                                      : r.status === 'diff'
                                        ? 'warn'
                                        : 'muted'
                                }`}
                              >
                                {label}
                              </span>
                            </td>
                            <td title={r.keyDisplay}>{r.keyDisplay}</td>
                            <td style={{ maxWidth: 320, whiteSpace: 'normal' }}>
                              {r.diffs && r.diffs.length > 0
                                ? r.diffs.map((d) => (
                                    <div key={d.field}>
                                      <strong>{d.label || d.field}</strong>: {d.valueA || '<空>'} → {d.valueB || '<空>'}
                                    </div>
                                  ))
                                : '-'}
                            </td>
                            {compareResult.columns.slice(0, 8).map((c) => {
                              const rec = r.rowA ?? r.rowB ?? {};
                              const val = rec[c.name] === null || rec[c.name] === undefined ? '' : String(rec[c.name]);
                              return (
                                <td key={c.name} className={diffSet.has(c.name) ? 'abap-biz-cell-changed' : undefined} title={val}>
                                  {val}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="abap-diff-empty">
              选择两端系统并输入表名
            </div>
          )}
        </div>
      )}

      {/* ── 3. 后台作业（SM37 + Spool + 诊断） ───────────────────────────────── */}
      {subView === 'logs' && (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div className="abap-diff-subbar" style={{ gap: 6 }}>
            <input
              type="text"
              className="abap-diff-search"
              style={{ maxWidth: 160, paddingLeft: 9 }}
              placeholder="程序 / 作业名"
              value={jobProgram}
              onChange={(e) => setJobProgram(e.target.value)}
            />
            <input
              type="text"
              className="abap-diff-search"
              style={{ maxWidth: 120, paddingLeft: 9 }}
              placeholder="用户名"
              value={jobUser}
              onChange={(e) => setJobUser(e.target.value)}
            />
            <select
              className="abap-diff-btn sm"
              value={jobStatus}
              onChange={(e) => setJobStatus(e.target.value)}
            >
              <option value="">全部状态</option>
              <option value="F">F · 已完成</option>
              <option value="A">A · 已取消(异常)</option>
              <option value="R">R · 运行中</option>
              <option value="S">S · 已释放</option>
            </select>
            <button type="button" className="abap-diff-btn sm primary" disabled={jobsLoading} onClick={() => void loadJobs()}>
              {jobsLoading ? '查询中…' : '查询 SM37'}
            </button>
          </div>

          <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {jobsError && <div className="abap-diff-error">{jobsError}</div>}
              {jobs.length === 0 && !jobsLoading ? (
                <div className="abap-diff-empty">暂无后台作业</div>
              ) : (
                jobs.map((j) => (
                  <div key={`${j.name}:${j.count}`} className="abap-explorer-card" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span className={`abap-tr-pill ${j.status === 'A' ? 'fail' : j.status === 'R' ? 'warn' : 'ok'}`}>
                          {j.statusText || j.status}
                        </span>
                        <strong style={{ fontFamily: 'var(--abap-mono)', fontSize: 12.5 }}>{j.name}</strong>
                        <span style={{ fontSize: 11, color: 'var(--abap-text-3)' }}>#{j.count}</span>
                        {j.user && <span style={{ fontSize: 11, color: 'var(--abap-text-3)' }}>{j.user}</span>}
                        {j.duration && <span style={{ fontSize: 11, color: 'var(--abap-text-3)' }}>耗时 {j.duration}</span>}
                      </div>
                      <button
                        type="button"
                        className="abap-diff-btn sm"
                        onClick={() =>
                          onCopyPrompt?.(
                            buildBusinessErrorDiagnosisPrompt(
                              selectedServer,
                              `SM37 Job ${j.name} (#${j.count})`,
                              JSON.stringify(j, null, 2),
                            ),
                            'SM37 作业诊断提示词',
                          )
                        }
                      >
                        复制 AI 诊断
                      </button>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 11.5, color: 'var(--abap-text-2)' }}>
                      {j.steps.map((s) => (
                        <span key={s.step} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          <code>
                            Step {s.step}: {s.program}
                            {s.variant ? ` (${s.variant})` : ''}
                          </code>
                          {s.spoolNumber && (
                            <button
                              type="button"
                              className="abap-diff-btn sm"
                              onClick={() => void handleReadSpool(s.spoolNumber!)}
                            >
                              查看 Spool #{s.spoolNumber}
                            </button>
                          )}
                        </span>
                      ))}
                    </div>
                  </div>
                ))
              )}

              {(spoolLoading || spoolData) && (
                <div className="abap-tr-detail-box">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <strong style={{ fontSize: 12 }}>
                      {spoolLoading ? '正在读取 Spool 输出…' : `Spool #${spoolData?.spoolNumber} 输出内容`}
                    </strong>
                    {spoolData && (
                      <button type="button" className="abap-diff-btn sm ghost" onClick={() => setSpoolData(null)}>
                        关闭
                      </button>
                    )}
                  </div>
                  {spoolData && (
                    <pre style={{ margin: 0, maxHeight: 240, overflow: 'auto', fontSize: 11, fontFamily: 'var(--abap-mono)' }}>
                      {spoolData.rawText}
                    </pre>
                  )}
                </div>
              )}
          </div>
        </div>
      )}

      {/* ── 4. 造数沙盒（受控 BAPI / Excel 批导试跑台账） ────────────────────── */}
      {subView === 'sandbox' && (
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {writeGuard.blocked && (
            <div className="abap-biz-guard-banner">
              <span>{writeGuard.reason}（仅开放参数查看与生成测试指令）</span>
            </div>
          )}

          {/* FM Header & Presets */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {['BAPI_PO_CREATE1', 'BAPI_GOODSMVT_CREATE', 'BAPI_MATERIAL_SAVEDATA', 'STFC_CONNECTION'].map((presetFn) => (
              <button
                key={presetFn}
                type="button"
                className="abap-biz-preset-chip"
                onClick={() => setFnName(presetFn)}
              >
                {presetFn}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <input
              type="text"
              className="abap-diff-search"
              style={{ maxWidth: 260, paddingLeft: 9, fontFamily: 'var(--abap-mono)' }}
              placeholder="输入 BAPI 或 RFC 函数名"
              value={fnName}
              onChange={(e) => setFnName(e.target.value.toUpperCase())}
            />
            <button
              type="button"
              className="abap-diff-btn sm"
              disabled={fnMetaLoading}
              onClick={() => void loadFunctionMeta()}
            >
              {fnMetaLoading ? '解析中…' : '解析接口参数'}
            </button>

            <select
              className="abap-diff-btn sm"
              value={execMode}
              onChange={(e) => setExecMode(e.target.value as 'rfc' | 'debug_rfc' | 'abap')}
            >
              <option value="rfc">标准 RFC (3300)</option>
              <option value="debug_rfc">ADT Debug CALL_RFC</option>
              <option value="abap">ADT execute_abap 沙盒</option>
            </select>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={testRunOnly}
                onChange={(e) => {
                  setTestRunOnly(e.target.checked);
                  if (e.target.checked) setAutoCommit(false);
                }}
              />
              TESTRUN
            </label>

            {!testRunOnly && (
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, color: 'var(--abap-warn)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={autoCommit}
                  onChange={(e) => setAutoCommit(e.target.checked)}
                />
                成功后自动 BAPI_COMMIT
              </label>
            )}

            <button
              type="button"
              className="abap-diff-btn sm primary"
              disabled={execLoading || writeGuard.blocked}
              onClick={() => void handleRunSandbox()}
            >
              {execLoading ? '执行中…' : testRunOnly ? '执行试跑校验' : '执行测试造数'}
            </button>

            <button
              type="button"
              className="abap-diff-btn sm"
              onClick={() =>
                onCopyPrompt?.(
                  buildBusinessBatchCreatePrompt(
                    selectedServer,
                    fnName,
                    testRunOnly,
                    fnParamsJson,
                    batchTableParam,
                    JSON.stringify(parsedBatchRows, null, 2),
                  ),
                  'AI 批量造数提示词',
                )
              }
            >
              复制 AI 造数指令
            </button>
          </div>

          {fnMetaError && <div className="abap-diff-error">{fnMetaError}</div>}
          {execError && <div className="abap-diff-error">{execError}</div>}

          {/* FM Metadata compact bar + Popover Grid */}
          {fnMeta && (
            <div ref={fnPickerRef} className="abap-biz-field-bar">
              <strong style={{ fontSize: 12, fontFamily: 'var(--abap-mono)' }}>{fnMeta.functionName}</strong>
              {fnMeta.description && (
                <span style={{ fontSize: 11.5, color: 'var(--abap-text-2)' }}>{fnMeta.description}</span>
              )}
              <button
                type="button"
                className={`abap-diff-btn sm ${fnPickerOpen ? 'active' : ''}`}
                onClick={() => setFnPickerOpen((v) => !v)}
              >
                接口参数 ({fnMeta.params.length}) {fnPickerOpen ? '▴' : '▾'}
              </button>
              <span style={{ fontSize: 11, color: 'var(--abap-text-3)' }}>
                入参 {fnMeta.params.filter((p) => p.paramType === 'I').length} · 表参 {fnMeta.params.filter((p) => p.paramType === 'T').length} · 必填 {fnMeta.params.filter((p) => !p.optional).length}
              </span>
              {fnMeta.params
                .filter((p) => !p.optional && p.paramType === 'I')
                .slice(0, 3)
                .map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    className="abap-biz-preset-chip"
                    style={{ fontSize: 10.5 }}
                    onClick={() => insertParamToJson(p.name, p.structure)}
                    title="点击填入主入参 JSON"
                  >
                    {p.name} *
                  </button>
                ))}

              {fnPickerOpen && (
                <div className="abap-biz-field-popover">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <input
                      type="text"
                      className="abap-diff-search"
                      style={{ flex: 1, minWidth: 180, paddingLeft: 9 }}
                      placeholder="搜索参数名或参考结构，如 POHEADER / ITEM / RETURN…"
                      value={fnParamSearch}
                      onChange={(e) => setFnParamSearch(e.target.value)}
                      autoFocus
                    />
                    <div className="abap-diff-segmented">
                      {(
                        [
                          ['all', `全部 ${fnMeta.params.length}`],
                          ['I', '入参 I'],
                          ['T', '表参 T'],
                          ['E', '出参 E'],
                          ['req', '必填 *'],
                        ] as const
                      ).map(([kind, label]) => (
                        <button
                          key={kind}
                          type="button"
                          className={`abap-diff-seg-btn ${fnParamKind === kind ? 'active' : ''}`}
                          onClick={() => setFnParamKind(kind)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      className="abap-diff-btn sm ghost"
                      onClick={() => setFnPickerOpen(false)}
                    >
                      关闭
                    </button>
                  </div>

                  <div className="abap-biz-field-grid">
                    {filteredFnParams.length === 0 ? (
                      <div style={{ fontSize: 11.5, color: 'var(--abap-text-3)', padding: 12 }}>无匹配参数</div>
                    ) : (
                      filteredFnParams.map((p) => (
                        <button
                          key={`${p.paramType}:${p.name}`}
                          type="button"
                          className="abap-biz-field-item"
                          onClick={() => {
                            if (p.paramType === 'T') {
                              setBatchTableParam(p.name);
                              setFnPickerOpen(false);
                            } else if (p.paramType === 'I' || p.paramType === 'C') {
                              insertParamToJson(p.name, p.structure);
                            }
                          }}
                          title={p.structure ? `${p.paramType} ${p.name} (${p.structure})` : `${p.paramType} ${p.name}`}
                        >
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                              <span
                                className={`abap-tr-pill ${p.paramType === 'T' ? 'ok' : p.paramType === 'I' ? 'warn' : 'muted'}`}
                              >
                                {p.paramType}
                              </span>
                              <span style={{ fontFamily: 'var(--abap-mono)', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {p.name}
                              </span>
                              {!p.optional && (
                                <span style={{ color: 'var(--abap-err)', fontWeight: 700 }}>*</span>
                              )}
                            </div>
                            {p.structure && (
                              <div style={{ color: 'var(--abap-text-3)', fontFamily: 'var(--abap-mono)', fontSize: 10, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginTop: 2 }}>
                                {p.structure}
                              </div>
                            )}
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Params & Batch Excel Paste Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--abap-text-2)' }}>
                主入参 JSON
              </div>
              <textarea
                rows={7}
                style={{
                  width: '100%',
                  fontFamily: 'var(--abap-mono)',
                  fontSize: 11.5,
                  padding: 8,
                  borderRadius: 6,
                  border: '1px solid var(--abap-border)',
                  background: 'var(--abap-surface)',
                  color: 'var(--abap-text)',
                }}
                value={fnParamsJson}
                onChange={(e) => setFnParamsJson(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--abap-text-2)' }}>
                  批导数据（表参:
                </span>
                <input
                  type="text"
                  className="abap-diff-search"
                  style={{ maxWidth: 120, paddingLeft: 7, fontFamily: 'var(--abap-mono)' }}
                  value={batchTableParam}
                  onChange={(e) => setBatchTableParam(e.target.value.toUpperCase())}
                />
                <span style={{ fontSize: 11, color: 'var(--abap-text-3)' }}>
                  已解析 {parsedBatchRows.length} 行）
                </span>
              </div>
              <textarea
                rows={7}
                style={{
                  width: '100%',
                  fontFamily: 'var(--abap-mono)',
                  fontSize: 11.5,
                  padding: 8,
                  borderRadius: 6,
                  border: '1px solid var(--abap-border)',
                  background: 'var(--abap-surface)',
                  color: 'var(--abap-text)',
                }}
                placeholder="首行为字段名，支持从 Excel 直接粘贴"
                value={batchPasteText}
                onChange={(e) => setBatchPasteText(e.target.value)}
              />
            </div>
          </div>

          {/* Sandbox Execution Ledger */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
            <strong style={{ fontSize: 12 }}>本次造数试跑台账 ({sandboxLedger.length})</strong>
            {sandboxLedger.length > 0 && (
              <button
                type="button"
                className="abap-diff-btn sm"
                onClick={() =>
                  downloadCsv(
                    `sap_sandbox_ledger_${selectedServer}.csv`,
                    rowsToCsvWithBom(
                      [
                        { name: 'executedAt', label: '执行时间' },
                        { name: 'serverName', label: '系统' },
                        { name: 'functionName', label: '函数' },
                        { name: 'testRun', label: '是否试跑' },
                        { name: 'success', label: '状态' },
                        { name: 'durationMs', label: '耗时(ms)' },
                        { name: 'summary', label: '返回消息' },
                      ],
                      sandboxLedger.map((r) => ({ ...r, success: r.success ? '成功' : '异常' })),
                    ),
                  )
                }
              >
                导出造数台账 CSV
              </button>
            )}
          </div>

          {sandboxLedger.length === 0 ? (
            <div className="abap-diff-empty">暂无执行记录</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {sandboxLedger.map((rec) => (
                <div key={rec.id} className="abap-explorer-card" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span className={`abap-tr-pill ${rec.success ? 'ok' : 'fail'}`}>
                      {rec.success ? '成功' : '报错'}
                    </span>
                    <span className="abap-diff-type-chip">{rec.testRun ? 'TESTRUN' : '正式'}</span>
                    <strong style={{ fontFamily: 'var(--abap-mono)', fontSize: 12 }}>{rec.functionName}</strong>
                    <span style={{ fontSize: 11, color: 'var(--abap-text-3)' }}>
                      {rec.serverName} · {rec.mode} · {rec.durationMs}ms
                    </span>
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--abap-text-2)' }}>{rec.summary}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {reverseSearchOpen && (
        <BizReverseSearchModal
          serverName={selectedServer}
          onSelectTable={({ tableName: nextTbl, whereClause: nextWhere }) => {
            setSubView('data');
            setTableName(nextTbl);
            setJoins([]);
            setVisualFilters([]);
            setWhereClause(nextWhere ?? '');
            setShowAdvancedSql(false);
            setActivePresetId(null);
            void ensureTableSchema(nextTbl, { updatePrimary: true });
            if (nextWhere) {
              void runDataQuery(undefined, {
                tableName: nextTbl,
                joins: [],
                whereClause: nextWhere,
                filters: [],
                fields: [],
              });
            }
          }}
          onClose={() => setReverseSearchOpen(false)}
        />
      )}

      {dictModalTarget.open && (
        <BizCustomDictModal
          entries={customDict}
          initialTable={dictModalTarget.tableName}
          initialField={dictModalTarget.fieldName}
          initialLabel={dictModalTarget.fieldLabel}
          onSaveEntries={(next) => {
            setCustomDict(next);
            writeCustomDictEntries(next);
          }}
          onClose={() => setDictModalTarget({ open: false })}
        />
      )}

      {favoritesModalTab && (
        <BizFavoritesModal
          initialTab={favoritesModalTab}
          serverName={selectedServer}
          servers={servers}
          queryFavorites={savedQueries}
          panoramaFavorites={panoFavorites}
          currentQuery={{
            tableName,
            joins,
            selectedFields,
            whereClause,
            filters: visualFilters.map(({ field, op, value }) => ({ field, op, value })),
            filterJoin,
            sql: customSql,
            maxRows,
          }}
          currentPanorama={{
            docType: panoType,
            docNumber: panoDoc,
            companyCode: panoBukrs,
            fiscalYear: panoGjahr,
          }}
          onSaveQueryFavorites={persistQueryFavorites}
          onApplyQueryFavorite={(item) => applyPreset(item)}
          onSavePanoramaFavorites={persistPanoFavorites}
          onApplyPanoramaFavorite={(item) => {
            setActivePanoFavId(item.id);
            openDocumentPanorama(item.docType, item.docNumber, {
              companyCode: item.companyCode,
              fiscalYear: item.fiscalYear,
              runNow: true,
            });
          }}
          onClose={() => setFavoritesModalTab(null)}
        />
      )}
    </div>
  );
}
