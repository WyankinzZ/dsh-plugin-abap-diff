import React, { useCallback, useMemo, useState } from 'react';
import {
  autoPadBapiAlphaValues,
  autoSyncXFlags,
  compileBapiExtensionInTable,
  generateProductionAbapBapiCode,
  isCustomExtensionField,
  runBapiPreflightCheck,
} from '../shared/sap-bapi-verifier.ts';
import type {
  SapBapiExtensionEntry,
  SapBapiInspectResult,
  SapBapiVerifyResult,
  SapDocPanoramaType,
} from '../shared/types.ts';
import { abapDiffApi } from './api.ts';
import {
  BAPI_VERIFIER_DEMO_CASES,
  buildDemoHydratedDoc,
  COMMON_BAPI_CATALOG,
} from './biz-bapi-samples.ts';
import { syncCopilotModelContext } from './copilot-bridge.ts';
import { CustomSelect, type CustomSelectOption } from './CustomSelect.tsx';

export interface BapiVerifierExternalSeed {
  functionName: string;
  params: Record<string, unknown>;
  tables: Record<string, Array<Record<string, unknown>>>;
}

interface BizBapiVerifierPanelProps {
  serverName: string;
  writeGuard: { blocked: boolean; reason?: string };
  externalSeed?: BapiVerifierExternalSeed | null;
  onConsumeExternalSeed?: () => void;
  onOpenTable: (tableName: string, whereClause?: string) => void;
  onOpenPanorama: (docType: SapDocPanoramaType, docNumber: string, companyCode?: string) => void;
  onDiagnoseError?: (messageText: string) => void;
  onCopyPrompt?: (text: string, label: string) => void;
}

const VERDICT_BADGE: Record<SapBapiVerifyResult['verdict']['status'], { label: string; cls: string }> = {
  verified_write: { label: '已落库', cls: 'ok' },
  silent_failure: { label: '未落库', cls: 'err' },
  testrun_ok: { label: '模拟通过', cls: 'info' },
  bapi_error: { label: '调用报错', cls: 'err' },
  executed_unverified: { label: '已执行 · 未核表', cls: 'warn' },
};

export const BizBapiVerifierPanel: React.FC<BizBapiVerifierPanelProps> = ({
  serverName,
  writeGuard,
  externalSeed,
  onConsumeExternalSeed,
  onOpenTable,
  onOpenPanorama,
  onDiagnoseError,
  onCopyPrompt,
}) => {
  const initialDemo = useMemo(() => BAPI_VERIFIER_DEMO_CASES[0].build(serverName), [serverName]);

  const [bapiName, setBapiName] = useState(initialDemo.inspect.functionName);
  const [inspectData, setInspectData] = useState<SapBapiInspectResult | null>(initialDemo.inspect);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);

  const [inputMode, setInputMode] = useState<'wizard' | 'ext' | 'json'>(initialDemo.defaultInputMode ?? 'wizard');
  const [paramsObj, setParamsObj] = useState<Record<string, unknown>>(initialDemo.params);
  const [tablesObj, setTablesObj] = useState<Record<string, Array<Record<string, unknown>>>>(initialDemo.tables);
  const [rawParamsJson, setRawParamsJson] = useState(() => JSON.stringify(initialDemo.params, null, 2));
  const [rawTablesJson, setRawTablesJson] = useState(() => JSON.stringify(initialDemo.tables, null, 2));
  const [autoSyncX, setAutoSyncX] = useState(initialDemo.autoSyncX);

  // Feature 1: Reverse document hydration state
  const [hydrateDoc, setHydrateDoc] = useState('');
  const [hydrating, setHydrating] = useState(false);

  // Feature 2: Visual byte-aligned EXTENSIONIN builder state
  const [extensionEntries, setExtensionEntries] = useState<SapBapiExtensionEntry[]>(
    initialDemo.extensionEntries ?? [],
  );
  const [customTeStructInput, setCustomTeStructInput] = useState('');
  const [loadingTeStruct, setLoadingTeStruct] = useState(false);

  const [verifyTable, setVerifyTable] = useState(initialDemo.verifyTable);
  const [verifyWhere, setVerifyWhere] = useState(initialDemo.verifyWhere);
  const [runPolicy, setRunPolicy] = useState<'testrun' | 'commit' | 'no_commit'>('commit');
  const [execMode, setExecMode] = useState<'abap' | 'rfc' | 'debug_rfc'>(initialDemo.mode);

  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifyResult, setVerifyResult] = useState<SapBapiVerifyResult | null>(initialDemo.result);
  const [activeDemoId, setActiveDemoId] = useState<string>(BAPI_VERIFIER_DEMO_CASES[0].id);
  const [resultTab, setResultTab] = useState<'proof' | 'return' | 'preflight' | 'abap'>('proof');
  const [copiedNotice, setCopiedNotice] = useState<string | null>(null);

  const flashCopied = (msg: string) => {
    setCopiedNotice(msg);
    window.setTimeout(() => setCopiedNotice((cur) => (cur === msg ? null : cur)), 2000);
  };

  React.useEffect(() => {
    if (!externalSeed) return;
    const fn = externalSeed.functionName.trim().toUpperCase();
    setActiveDemoId('');
    setBapiName(fn);
    setInputMode('json');
    setParamsObj(externalSeed.params);
    setTablesObj(externalSeed.tables);
    setRawParamsJson(JSON.stringify(externalSeed.params, null, 2));
    setRawTablesJson(JSON.stringify(externalSeed.tables, null, 2));
    setRunPolicy('testrun');
    setVerifyResult(null);
    onConsumeExternalSeed?.();
    if (fn && serverName) {
      setInspectLoading(true);
      setInspectError(null);
      void abapDiffApi
        .inspectSapBapi(serverName, fn)
        .then((res) => {
          setInspectData(res);
          if (res.suggestedVerify?.tableName) setVerifyTable(res.suggestedVerify.tableName);
        })
        .catch(() => {
          // keep JSON mode active even if live inspect isn't reachable
        })
        .finally(() => setInspectLoading(false));
    }
  }, [externalSeed, onConsumeExternalSeed, serverName]);

  React.useEffect(() => {
    if (!verifyResult) return;
    syncCopilotModelContext({
      view: 'business/bapi-verifier',
      serverName,
      objectType: 'FUNC',
      objectName: verifyResult.functionName,
      headline: `${verifyResult.verdict.status}: ${verifyResult.verdict.headline}`,
      facts: [verifyResult.verdict.explanation],
    });
  }, [serverName, verifyResult]);

  const catalogOptions = useMemo<CustomSelectOption[]>(
    () => [
      { value: '', label: '常用 BAPI' },
      ...COMMON_BAPI_CATALOG.map((item) => ({
        value: item.name,
        label: `${item.name} · ${item.title}`,
        badge: item.module,
        description: `核对表: ${item.verifyTable}`,
      })),
    ],
    [],
  );

  // Sync structured state <-> raw JSON editors
  const applyStructuredState = useCallback(
    (
      nextParams: Record<string, unknown>,
      nextTables: Record<string, Array<Record<string, unknown>>>,
      syncX: boolean,
    ) => {
      let effParams = nextParams;
      let effTables = nextTables;
      if (syncX && inspectData?.xPairs?.length) {
        const synced = autoSyncXFlags(effParams, effTables, inspectData.xPairs);
        effParams = synced.params;
        effTables = synced.tables;
      }
      setParamsObj(effParams);
      setTablesObj(effTables);
      setRawParamsJson(JSON.stringify(effParams, null, 2));
      setRawTablesJson(JSON.stringify(effTables, null, 2));
    },
    [inspectData?.xPairs],
  );

  const parseCurrentPayload = useCallback((): {
    params: Record<string, unknown>;
    tables: Record<string, Array<Record<string, unknown>>>;
  } => {
    if (inputMode === 'json') {
      const p = rawParamsJson.trim() ? (JSON.parse(rawParamsJson) as Record<string, unknown>) : {};
      const t = rawTablesJson.trim()
        ? (JSON.parse(rawTablesJson) as Record<string, Array<Record<string, unknown>>>)
        : {};
      return { params: p, tables: t };
    }
    return { params: paramsObj, tables: tablesObj };
  }, [inputMode, paramsObj, rawParamsJson, rawTablesJson, tablesObj]);

  // Live preflight preview so user sees *X / COMMIT / ALPHA warnings BEFORE clicking Execute!
  const livePreflight = useMemo(() => {
    try {
      const { params, tables } = parseCurrentPayload();
      return runBapiPreflightCheck({
        functionName: bapiName,
        inspect: inspectData,
        params,
        tables,
        mode: execMode,
        testRun: runPolicy === 'testrun',
        commit: runPolicy === 'commit',
      });
    } catch {
      return [];
    }
  }, [bapiName, execMode, inspectData, parseCurrentPayload, runPolicy]);

  const compiledExtension = useMemo(
    () =>
      compileBapiExtensionInTable(
        extensionEntries,
        inspectData?.structFields ?? {},
        inspectData?.teStructCandidates ?? [],
      ),
    [extensionEntries, inspectData?.structFields, inspectData?.teStructCandidates],
  );

  // Sync structured EXTENSIONIN entries into tablesObj + JSON editors seamlessly
  const applyExtensionEntries = useCallback(
    (
      nextEntries: SapBapiExtensionEntry[],
      baseTables?: Record<string, Array<Record<string, unknown>>>,
      overrideStructFields?: SapBapiInspectResult['structFields'],
    ) => {
      setExtensionEntries(nextEntries);
      const compiled = compileBapiExtensionInTable(
        nextEntries,
        overrideStructFields ?? inspectData?.structFields ?? {},
        inspectData?.teStructCandidates ?? [],
      );
      const nextTables: Record<string, Array<Record<string, unknown>>> = { ...(baseTables ?? tablesObj) };
      if (compiled.rows.length > 0) {
        nextTables.EXTENSIONIN = compiled.rows;
      } else {
        delete nextTables.EXTENSIONIN;
      }
      setTablesObj(nextTables);
      setRawTablesJson(JSON.stringify(nextTables, null, 2));
    },
    [inspectData?.structFields, inspectData?.teStructCandidates, tablesObj],
  );

  const liveAbapPreview = useMemo(() => {
    try {
      const { params, tables } = parseCurrentPayload();
      return generateProductionAbapBapiCode({
        functionName: bapiName || 'BAPI_PO_CHANGE',
        params,
        tables,
        inspect: inspectData,
        ...(extensionEntries.length > 0 ? { extensionEntries } : {}),
        testRun: runPolicy === 'testrun',
        commit: runPolicy === 'commit',
      });
    } catch {
      return '';
    }
  }, [bapiName, extensionEntries, inspectData, parseCurrentPayload, runPolicy]);

  const handleInspect = async (fnOverride?: string) => {
    const clean = (fnOverride ?? bapiName).trim().toUpperCase();
    if (!clean || !serverName) return;
    setBapiName(clean);
    setActiveDemoId('');
    setInspectLoading(true);
    setInspectError(null);
    setVerifyError(null);
    try {
      const res = await abapDiffApi.inspectSapBapi(serverName, clean);
      setInspectData(res);
      if (res.suggestedVerify?.tableName) {
        setVerifyTable(res.suggestedVerify.tableName);
        setVerifyWhere('');
      }
      // Build a clean starter skeleton for required Import params + first key structure
      const starterParams: Record<string, unknown> = {};
      for (const p of res.params) {
        if (p.paramType !== 'I') continue;
        const pn = p.name.toUpperCase();
        if (pn === 'TESTRUN' || pn.endsWith('X')) continue;
        const stName = (p.structure || '').toUpperCase();
        if (!p.optional) {
          starterParams[pn] = res.structFields[stName] ? {} : '';
        }
      }
      const starterTables: Record<string, Array<Record<string, unknown>>> = {};
      setParamsObj(starterParams);
      setTablesObj(starterTables);
      setExtensionEntries([]);
      setHydrateDoc('');
      if (inputMode === 'ext' && !res.supportsExtensionIn) setInputMode('wizard');
      setRawParamsJson(JSON.stringify(starterParams, null, 2));
      setRawTablesJson(JSON.stringify(starterTables, null, 2));
      setRunPolicy(res.supportsTestRun ? 'testrun' : res.requiresCommit ? 'commit' : 'no_commit');
      setExecMode(res.requiresCommit ? 'abap' : 'rfc');
      setVerifyResult(null);
    } catch (err) {
      setInspectError(err instanceof Error ? err.message : String(err));
    } finally {
      setInspectLoading(false);
    }
  };

  // Feature 1 handler: reverse-hydrate live (or demo) SAP document into BAPI params + tables + EXTENSIONIN
  const handleHydrateFromDoc = async (docOverride?: string) => {
    const doc = (docOverride ?? hydrateDoc).trim().toUpperCase();
    if (!doc || !bapiName.trim()) return;
    setHydrateDoc(doc);
    setHydrating(true);
    setInspectError(null);
    setVerifyError(null);
    try {
      const res = inspectData?.isDemo
        ? buildDemoHydratedDoc(serverName, bapiName.trim().toUpperCase(), doc)
        : await abapDiffApi.hydrateSapBapiFromDoc({
            serverName,
            functionName: bapiName.trim().toUpperCase(),
            docNumber: doc,
            sourceKind: inspectData?.hydrateSupported?.kind,
          });

      let nextTables = { ...res.tables };
      if (res.extensionEntries.length > 0) {
        const compiled = compileBapiExtensionInTable(
          res.extensionEntries,
          inspectData?.structFields ?? {},
          inspectData?.teStructCandidates ?? [],
        );
        if (compiled.rows.length > 0) {
          nextTables = { ...nextTables, EXTENSIONIN: compiled.rows };
        }
      }
      setParamsObj(res.params);
      setTablesObj(nextTables);
      setExtensionEntries(res.extensionEntries);
      setRawParamsJson(JSON.stringify(res.params, null, 2));
      setRawTablesJson(JSON.stringify(nextTables, null, 2));
      if (res.verifyTable) setVerifyTable(res.verifyTable);
      if (res.verifyWhere !== undefined) setVerifyWhere(res.verifyWhere);
      setAutoSyncX(true);
      setVerifyResult(null);
      flashCopied(res.summary);
    } catch (err) {
      setInspectError(err instanceof Error ? err.message : String(err));
    } finally {
      setHydrating(false);
    }
  };

  // Feature 2 handlers: load DDIC BAPI_TE_* struct & add visual EXTENSIONIN entry
  const handleAddExtensionEntry = async (rawStructName: string) => {
    const st = rawStructName.trim().toUpperCase();
    if (!st) return;
    let nextStructFields = inspectData?.structFields ?? {};
    let xStruct = inspectData?.teStructCandidates?.find((c) => c.structure === st)?.xStructure;

    if (!nextStructFields[st]?.length && serverName && !inspectData?.isDemo) {
      setLoadingTeStruct(true);
      setInspectError(null);
      try {
        const loaded = await abapDiffApi.getSapBapiTeStructure(serverName, st);
        xStruct = loaded.xStructure || xStruct;
        nextStructFields = {
          ...nextStructFields,
          [loaded.structure]: loaded.fields,
          ...(loaded.xStructure && loaded.xFields.length > 0 ? { [loaded.xStructure]: loaded.xFields } : {}),
        };
        setInspectData((prev) =>
          prev
            ? {
                ...prev,
                structFields: nextStructFields,
              }
            : prev,
        );
      } catch (err) {
        setInspectError(err instanceof Error ? err.message : String(err));
        setLoadingTeStruct(false);
        return;
      } finally {
        setLoadingTeStruct(false);
      }
    }

    const fields = nextStructFields[st] ?? [];
    const cand = inspectData?.teStructCandidates?.find((c) => c.structure === st);
    const keyList = cand?.keyFields ?? fields.filter((f) => f.isKey).map((f) => f.fieldName);
    const initValues: Record<string, string> = {};
    for (const kf of keyList) {
      if (kf === 'PO_NUMBER' && typeof paramsObj.PURCHASEORDER === 'string' && paramsObj.PURCHASEORDER) {
        initValues[kf] = paramsObj.PURCHASEORDER;
      } else if (kf === 'PO_ITEM' || kf === 'PREQ_ITEM') {
        initValues[kf] = '00010';
      } else if (kf === 'MATERIAL' && typeof (paramsObj.HEADDATA as Record<string, unknown> | undefined)?.MATERIAL === 'string') {
        initValues[kf] = String((paramsObj.HEADDATA as Record<string, unknown>).MATERIAL);
      } else {
        initValues[kf] = '';
      }
    }
    // Pre-populate up to 2 custom Z* fields cleanly so user immediately sees what's available
    const customFields = fields.filter((f) => isCustomExtensionField(f.fieldName) && !(f.fieldName in initValues));
    for (const cf of customFields.slice(0, 2)) {
      initValues[cf.fieldName] = '';
    }

    const nextEntry: SapBapiExtensionEntry = {
      id: `ext-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      structure: st,
      ...(xStruct ? { xStructure: xStruct } : {}),
      autoX: Boolean(xStruct),
      values: initValues,
    };
    applyExtensionEntries([...extensionEntries, nextEntry], undefined, nextStructFields);
    setCustomTeStructInput('');
  };

  const handleLoadDemo = (demoId: string) => {
    const found = BAPI_VERIFIER_DEMO_CASES.find((d) => d.id === demoId);
    if (!found) return;
    const d = found.build(serverName);
    setActiveDemoId(demoId);
    setBapiName(d.inspect.functionName);
    setInspectData(d.inspect);
    setInspectError(null);
    setVerifyError(null);
    setParamsObj(d.params);
    setTablesObj(d.tables);
    setExtensionEntries(d.extensionEntries ?? []);
    setInputMode(d.defaultInputMode ?? 'wizard');
    setHydrateDoc('');
    setRawParamsJson(JSON.stringify(d.params, null, 2));
    setRawTablesJson(JSON.stringify(d.tables, null, 2));
    setAutoSyncX(d.autoSyncX);
    setExecMode(d.mode);
    setRunPolicy(d.testRun ? 'testrun' : d.commit ? 'commit' : 'no_commit');
    setVerifyTable(d.verifyTable);
    setVerifyWhere(d.verifyWhere);
    setVerifyResult(d.result);
    setResultTab('proof');
  };

  const handleAutoFixAll = () => {
    try {
      const { params, tables } = parseCurrentPayload();
      const xFixed = inspectData?.xPairs?.length
        ? autoSyncXFlags(params, tables, inspectData.xPairs)
        : { params, tables, fixedCount: 0 };
      const alphaFixed = autoPadBapiAlphaValues(xFixed.params, xFixed.tables);
      let finalTables = alphaFixed.tables;
      let extFixCount = 0;
      if (extensionEntries.some((e) => e.xStructure && !e.autoX)) {
        const nextExt = extensionEntries.map((e) => (e.xStructure ? { ...e, autoX: true } : e));
        extFixCount = nextExt.filter((e, i) => e.autoX !== extensionEntries[i].autoX).length;
        setExtensionEntries(nextExt);
        const compiled = compileBapiExtensionInTable(
          nextExt,
          inspectData?.structFields ?? {},
          inspectData?.teStructCandidates ?? [],
        );
        if (compiled.rows.length > 0) {
          finalTables = { ...finalTables, EXTENSIONIN: compiled.rows };
        }
      }
      setAutoSyncX(true);
      setParamsObj(alphaFixed.params);
      setTablesObj(finalTables);
      setRawParamsJson(JSON.stringify(alphaFixed.params, null, 2));
      setRawTablesJson(JSON.stringify(finalTables, null, 2));

      // If user is currently viewing the silent-missing-x demo, immediately demonstrate the fixed verified result!
      if (activeDemoId === 'silent-missing-x') {
        handleLoadDemo('verified-write');
        flashCopied('已自动补齐 POHEADERX 标记并复验通过');
        return;
      }
      flashCopied(`已自动修复 ${xFixed.fixedCount + alphaFixed.fixedCount + extFixCount} 处 *X / 前导零`);
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRunVerify = async () => {
    if (!serverName || !bapiName.trim()) return;
    if (writeGuard.blocked) {
      setVerifyError(writeGuard.reason || '当前系统处于只读保护，禁止执行 BAPI 验证调用');
      return;
    }
    setVerifying(true);
    setVerifyError(null);
    try {
      let { params, tables } = parseCurrentPayload();
      if (autoSyncX && inspectData?.xPairs?.length) {
        const synced = autoSyncXFlags(params, tables, inspectData.xPairs);
        params = synced.params;
        tables = synced.tables;
      }
      const res = await abapDiffApi.verifySapBapi({
        serverName,
        functionName: bapiName.trim().toUpperCase(),
        params,
        tables,
        mode: execMode,
        testRun: runPolicy === 'testrun',
        commit: runPolicy === 'commit',
        verifyTable: verifyTable.trim().toUpperCase() || undefined,
        verifyWhere: verifyWhere.trim() || undefined,
        ...(extensionEntries.length > 0 ? { extensionEntries } : {}),
      });
      setActiveDemoId('');
      setVerifyResult(res);
      setResultTab(res.verdict.status === 'bapi_error' ? 'return' : 'proof');
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : String(err));
    } finally {
      setVerifying(false);
    }
  };

  // Wizard helpers: add/remove Import param or structure field
  const editableImportParams = useMemo(() => {
    if (!inspectData) return [];
    return inspectData.params.filter((p) => {
      if (p.paramType !== 'I') return false;
      const pn = p.name.toUpperCase();
      if (pn === 'TESTRUN') return false;
      if (autoSyncX && inspectData.xPairs.some((xp) => xp.xParam === pn)) return false;
      return true;
    });
  }, [autoSyncX, inspectData]);

  const editableTableParams = useMemo(() => {
    if (!inspectData) return [];
    return inspectData.params.filter((p) => {
      if (p.paramType !== 'T') return false;
      const pn = p.name.toUpperCase();
      if (pn === 'RETURN' || /RETURN/i.test(pn)) return false;
      if (pn === 'EXTENSIONIN' && extensionEntries.length > 0) return false;
      if (autoSyncX && inspectData.xPairs.some((xp) => xp.xParam === pn)) return false;
      return true;
    });
  }, [autoSyncX, extensionEntries.length, inspectData]);

  const recentDocOptions = useMemo<CustomSelectOption[]>(
    () => [
      { value: '', label: '近期单据' },
      ...(inspectData?.recentDocs ?? []).map((d) => ({
        value: d.docNumber,
        label: d.subtitle ? `${d.docNumber} · ${d.subtitle}` : d.docNumber,
      })),
    ],
    [inspectData?.recentDocs],
  );

  const teStructOptions = useMemo<CustomSelectOption[]>(
    () =>
      (inspectData?.teStructCandidates ?? []).map((c) => ({
        value: c.structure,
        label: c.structure,
        description: c.label,
        badge: c.xStructure ? '+X' : undefined,
      })),
    [inspectData?.teStructCandidates],
  );

  const addableImportOptions = useMemo<CustomSelectOption[]>(
    () =>
      editableImportParams
        .filter((p) => !(p.name.toUpperCase() in paramsObj))
        .map((p) => ({
          value: p.name.toUpperCase(),
          label: `${p.name.toUpperCase()}${p.description ? ` · ${p.description}` : ''}`,
          badge: !p.optional ? '必填' : undefined,
        })),
    [editableImportParams, paramsObj],
  );

  const addableTableOptions = useMemo<CustomSelectOption[]>(
    () =>
      editableTableParams
        .filter((p) => !(p.name.toUpperCase() in tablesObj))
        .map((p) => ({
          value: p.name.toUpperCase(),
          label: `${p.name.toUpperCase()}${p.description ? ` · ${p.description}` : ''}`,
          badge: '表参',
        })),
    [editableTableParams, tablesObj],
  );

  const handleAddImportParam = (pname: string) => {
    const meta = inspectData?.params.find((p) => p.name.toUpperCase() === pname);
    const stName = (meta?.structure || '').toUpperCase();
    const isStruct = Boolean(inspectData?.structFields[stName]?.length);
    applyStructuredState({ ...paramsObj, [pname]: isStruct ? {} : '' }, tablesObj, autoSyncX);
  };

  const handleAddTableParam = (tname: string) => {
    const meta = inspectData?.params.find((p) => p.name.toUpperCase() === tname);
    const stName = (meta?.structure || '').toUpperCase();
    const fields = inspectData?.structFields[stName] ?? [];
    const initRow: Record<string, unknown> = {};
    for (const f of fields.slice(0, 4)) {
      initRow[f.fieldName] = f.isKey ? '00010' : '';
    }
    applyStructuredState(paramsObj, { ...tablesObj, [tname]: [initRow] }, autoSyncX);
  };

  const displayedAbapCode = verifyResult?.abapSnippet || liveAbapPreview;
  const activePreflightList = verifyResult ? verifyResult.preflightIssues : livePreflight;

  return (
    <div className="abap-bv-wrap">
      {writeGuard.blocked && (
        <div className="abap-biz-guard-banner">
          <span>{writeGuard.reason}（仅开放接口解析与参数检查，禁止写库执行）</span>
        </div>
      )}

      {/* Row 1: BAPI Picker + Inspect + Built-in Demo Cases */}
      <div className="abap-bv-topbar">
        <div className="abap-bv-topbar-left">
          <CustomSelect
            searchable
            searchPlaceholder="搜索 BAPI 或中文用途..."
            minTriggerWidth={190}
            maxTriggerWidth={260}
            menuMinWidth={360}
            options={catalogOptions}
            value={COMMON_BAPI_CATALOG.some((c) => c.name === bapiName) ? bapiName : ''}
            onChange={(val) => {
              if (val) void handleInspect(val);
            }}
          />

          <input
            type="text"
            className="abap-diff-search"
            style={{ width: 215, paddingLeft: 9, fontFamily: 'var(--abap-mono)' }}
            placeholder="BAPI / RFC 函数名"
            value={bapiName}
            onChange={(e) => setBapiName(e.target.value.toUpperCase())}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && bapiName.trim()) void handleInspect();
            }}
          />

          <button
            type="button"
            className="abap-diff-btn sm"
            disabled={inspectLoading || !bapiName.trim()}
            onClick={() => void handleInspect()}
          >
            {inspectLoading ? '解析中...' : '解析'}
          </button>
        </div>

        <div className="abap-bv-topbar-right">
          {copiedNotice && <span className="abap-flow-toast">{copiedNotice}</span>}
          <span style={{ fontSize: 11, color: 'var(--abap-text-3)' }}>示例:</span>
          {BAPI_VERIFIER_DEMO_CASES.map((d) => (
            <button
              key={d.id}
              type="button"
              className={`abap-biz-preset-chip ${activeDemoId === d.id ? 'active' : ''}`}
              onClick={() => handleLoadDemo(d.id)}
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>

      {/* Row 2: BAPI DNA Strip */}
      {inspectData && (
        <div className="abap-bv-dnastrip">
          <strong style={{ fontFamily: 'var(--abap-mono)', fontSize: 12 }}>{inspectData.functionName}</strong>
          {inspectData.description && (
            <span style={{ fontSize: 11.5, color: 'var(--abap-text-2)' }}>{inspectData.description}</span>
          )}
          {inspectData.isDemo && <span className="abap-detective-badge demo">演示</span>}
          <span className="abap-flow-divider" />
          <span className={`abap-flow-stat ${inspectData.supportsTestRun ? '' : 'err'}`}>
            {inspectData.supportsTestRun ? '支持 TESTRUN' : '无 TESTRUN'}
          </span>
          {inspectData.requiresCommit && (
            <span className="abap-flow-stat">需 COMMIT</span>
          )}
          {inspectData.xPairs.length > 0 && (
            <span className="abap-flow-stat">
              *X 配对 {inspectData.xPairs.length} 组
            </span>
          )}
          {inspectData.supportsExtensionIn && (
            <span className="abap-flow-stat">支持 EXTENSIONIN</span>
          )}
          {inspectData.returnParam && (
            <span className="abap-flow-stat">返回 {inspectData.returnParam}</span>
          )}

          <label className="abap-sb-check" style={{ marginLeft: 'auto' }}>
            <input
              type="checkbox"
              checked={autoSyncX}
              onChange={(e) => {
                const next = e.target.checked;
                setAutoSyncX(next);
                if (next && inspectData.xPairs.length > 0) {
                  applyStructuredState(paramsObj, tablesObj, true);
                }
              }}
            />
            自动同步 *X 标记
          </label>
        </div>
      )}

      {inspectError && <div className="abap-diff-error">{inspectError}</div>}
      {verifyError && <div className="abap-diff-error">{verifyError}</div>}

      {/* Main 2-Column Laboratory */}
      <div className="abap-bv-grid">
        {/* Left: Reference Document + Guided Parameters / EXTENSIONIN Builder + DB Verify Target */}
        <div className="abap-bv-pane">
          {inspectData?.hydrateSupported && (
            <div className="abap-bv-hydrate-bar">
              <span className="abap-sb-clone-tag">参照单据</span>
              {recentDocOptions.length > 1 && (
                <CustomSelect
                  searchable
                  searchPlaceholder="搜索单号..."
                  minTriggerWidth={102}
                  maxTriggerWidth={148}
                  menuMinWidth={240}
                  options={recentDocOptions}
                  value=""
                  onChange={(doc) => {
                    if (doc) void handleHydrateFromDoc(doc);
                  }}
                />
              )}
              <input
                type="text"
                className="abap-diff-search"
                style={{ flex: 1, minWidth: 120, paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
                placeholder={inspectData.hydrateSupported.placeholder}
                value={hydrateDoc}
                onChange={(e) => setHydrateDoc(e.target.value.toUpperCase())}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && hydrateDoc.trim()) void handleHydrateFromDoc();
                }}
              />
              <button
                type="button"
                className="abap-diff-btn sm"
                disabled={hydrating || !hydrateDoc.trim()}
                onClick={() => void handleHydrateFromDoc()}
              >
                {hydrating ? '带出中...' : '带出'}
              </button>
            </div>
          )}

          <div className="abap-bv-pane-head">
            <div className="abap-diff-segmented">
              <button
                type="button"
                className={`abap-diff-seg-btn ${inputMode === 'wizard' ? 'active' : ''}`}
                onClick={() => {
                  if (inputMode === 'json') {
                    try {
                      const parsed = parseCurrentPayload();
                      setParamsObj(parsed.params);
                      setTablesObj(parsed.tables);
                    } catch {
                      // keep last valid structured state
                    }
                  }
                  setInputMode('wizard');
                }}
              >
                参数向导
              </button>
              {(inspectData?.supportsExtensionIn || extensionEntries.length > 0) && (
                <button
                  type="button"
                  className={`abap-diff-seg-btn ${inputMode === 'ext' ? 'active' : ''}`}
                  onClick={() => setInputMode('ext')}
                >
                  增强字段{extensionEntries.length > 0 ? ` (${extensionEntries.length})` : ''}
                </button>
              )}
              <button
                type="button"
                className={`abap-diff-seg-btn ${inputMode === 'json' ? 'active' : ''}`}
                onClick={() => {
                  setRawParamsJson(JSON.stringify(paramsObj, null, 2));
                  setRawTablesJson(JSON.stringify(tablesObj, null, 2));
                  setInputMode('json');
                }}
              >
                JSON
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              {livePreflight.some((i) => i.autoFixable) && (
                <button
                  type="button"
                  className="abap-diff-btn sm"
                  onClick={handleAutoFixAll}
                >
                  一键修复 *X/补零
                </button>
              )}
              {inputMode === 'wizard' && addableImportOptions.length > 0 && (
                <CustomSelect
                  searchable
                  align="right"
                  placeholder="+ 入参"
                  minTriggerWidth={84}
                  menuMinWidth={240}
                  options={addableImportOptions}
                  value=""
                  onChange={(v) => {
                    if (v) handleAddImportParam(v);
                  }}
                />
              )}
              {inputMode === 'wizard' && addableTableOptions.length > 0 && (
                <CustomSelect
                  searchable
                  align="right"
                  placeholder="+ 表参"
                  minTriggerWidth={84}
                  menuMinWidth={230}
                  options={addableTableOptions}
                  value=""
                  onChange={(v) => {
                    if (v) handleAddTableParam(v);
                  }}
                />
              )}
            </div>
          </div>

          <div className="abap-bv-pane-body">
            {inputMode === 'wizard' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {Object.entries(paramsObj).map(([pname, pval]) => {
                  const pUpper = pname.toUpperCase();
                  if (autoSyncX && inspectData?.xPairs.some((xp) => xp.xParam === pUpper)) {
                    return null;
                  }
                  const pMeta = inspectData?.params.find((p) => p.name.toUpperCase() === pUpper);
                  const stName = (pMeta?.structure || '').toUpperCase();
                  const ddicFields = inspectData?.structFields[stName] ?? [];
                  const pairedX = inspectData?.xPairs.find((xp) => xp.dataParam === pUpper)?.xParam;
                  const isStruct = Boolean(pval && typeof pval === 'object' && !Array.isArray(pval));

                  if (!isStruct) {
                    return (
                      <div key={pname} className="abap-bv-param-card">
                        <div className="abap-bv-param-head">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <strong style={{ fontFamily: 'var(--abap-mono)', fontSize: 12 }}>{pUpper}</strong>
                            {pMeta?.description && (
                              <span style={{ fontSize: 11, color: 'var(--abap-text-3)' }}>{pMeta.description}</span>
                            )}
                          </div>
                          <button
                            type="button"
                            className="abap-diff-btn sm ghost"
                            onClick={() => {
                              const next = { ...paramsObj };
                              delete next[pname];
                              applyStructuredState(next, tablesObj, autoSyncX);
                            }}
                          >
                            ✕
                          </button>
                        </div>
                        <input
                          className="abap-diff-search"
                          style={{ width: '100%', paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
                          value={String(pval ?? '')}
                          onChange={(e) =>
                            applyStructuredState(
                              { ...paramsObj, [pname]: e.target.value },
                              tablesObj,
                              autoSyncX,
                            )
                          }
                        />
                      </div>
                    );
                  }

                  const objVal = pval as Record<string, unknown>;
                  const fieldOpts: CustomSelectOption[] = ddicFields
                    .filter((f) => !(f.fieldName in objVal))
                    .map((f) => ({
                      value: f.fieldName,
                      label: f.description ? `${f.fieldName} · ${f.description}` : f.fieldName,
                      badge: f.dataType,
                    }));

                  return (
                    <div key={pname} className="abap-bv-param-card">
                      <div className="abap-bv-param-head">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <strong style={{ fontFamily: 'var(--abap-mono)', fontSize: 12 }}>{pUpper}</strong>
                          {stName && <span className="abap-detective-chip-mono">{stName}</span>}
                          {pairedX && (
                            <span className={`abap-flow-mini-tag ${autoSyncX ? 'ok' : 'err'}`}>
                              {autoSyncX ? `自动同步 ${pairedX}` : `需手动维护 ${pairedX}`}
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          {fieldOpts.length > 0 && (
                            <CustomSelect
                              searchable
                              align="right"
                              searchPlaceholder="搜索结构字段..."
                              placeholder="+ 字段"
                              minTriggerWidth={82}
                              menuMinWidth={240}
                              options={fieldOpts}
                              value=""
                              onChange={(fk) => {
                                if (!fk) return;
                                applyStructuredState(
                                  { ...paramsObj, [pname]: { ...objVal, [fk]: '' } },
                                  tablesObj,
                                  autoSyncX,
                                );
                              }}
                            />
                          )}
                          <button
                            type="button"
                            className="abap-diff-btn sm ghost"
                            onClick={() => {
                              const next = { ...paramsObj };
                              delete next[pname];
                              if (pairedX && autoSyncX) delete next[pairedX];
                              applyStructuredState(next, tablesObj, autoSyncX);
                            }}
                          >
                            ✕
                          </button>
                        </div>
                      </div>

                      {Object.keys(objVal).length === 0 ? (
                        <div style={{ fontSize: 11, color: 'var(--abap-text-3)' }}>
                          点击右上角「+ 字段」选择需要传入的结构字段
                        </div>
                      ) : (
                        <div className="abap-bv-kv-list">
                          {Object.entries(objVal).map(([fk, fv]) => {
                            const fMeta = ddicFields.find((f) => f.fieldName === fk.toUpperCase());
                            return (
                              <div key={fk} className="abap-bv-kv-row">
                                <span className="abap-bv-kv-k" title={fMeta?.description || fk}>
                                  <span style={{ fontFamily: 'var(--abap-mono)', fontWeight: 600 }}>{fk}</span>
                                  {fMeta?.description && (
                                    <span style={{ color: 'var(--abap-text-3)', marginLeft: 4 }}>
                                      {fMeta.description}
                                    </span>
                                  )}
                                </span>
                                <input
                                  className="abap-diff-search"
                                  style={{ flex: 1, minWidth: 100, paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
                                  value={String(fv ?? '')}
                                  onChange={(e) =>
                                    applyStructuredState(
                                      { ...paramsObj, [pname]: { ...objVal, [fk]: e.target.value } },
                                      tablesObj,
                                      autoSyncX,
                                    )
                                  }
                                />
                                <button
                                  type="button"
                                  className="abap-diff-btn sm ghost"
                                  onClick={() => {
                                    const nextSub = { ...objVal };
                                    delete nextSub[fk];
                                    const nextParams = { ...paramsObj, [pname]: nextSub };
                                    if (pairedX && autoSyncX && nextParams[pairedX] && typeof nextParams[pairedX] === 'object') {
                                      const nextX = { ...(nextParams[pairedX] as Record<string, unknown>) };
                                      delete nextX[fk.toUpperCase()];
                                      nextParams[pairedX] = nextX;
                                    }
                                    applyStructuredState(nextParams, tablesObj, autoSyncX);
                                  }}
                                >
                                  ✕
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Table parameters */}
                {Object.entries(tablesObj).map(([tname, rows]) => {
                  const tUpper = tname.toUpperCase();
                  if (autoSyncX && inspectData?.xPairs.some((xp) => xp.xParam === tUpper)) {
                    return null;
                  }
                  const pairedX = inspectData?.xPairs.find((xp) => xp.dataParam === tUpper)?.xParam;
                  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
                  return (
                    <div key={tname} className="abap-bv-param-card">
                      <div className="abap-bv-param-head">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <strong style={{ fontFamily: 'var(--abap-mono)', fontSize: 12 }}>
                            {tUpper} ({rows.length} 行)
                          </strong>
                          {pairedX && (
                            <span className={`abap-flow-mini-tag ${autoSyncX ? 'ok' : 'err'}`}>
                              {autoSyncX ? `自动同步 ${pairedX}` : `缺 ${pairedX}`}
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'flex', gap: 4 }}>
                          <button
                            type="button"
                            className="abap-diff-btn sm ghost"
                            onClick={() => {
                              const blank: Record<string, unknown> = {};
                              cols.forEach((c) => {
                                blank[c] = '';
                              });
                              applyStructuredState(paramsObj, { ...tablesObj, [tname]: [...rows, blank] }, autoSyncX);
                            }}
                          >
                            + 行
                          </button>
                          <button
                            type="button"
                            className="abap-diff-btn sm ghost"
                            onClick={() => {
                              const nextT = { ...tablesObj };
                              delete nextT[tname];
                              if (pairedX && autoSyncX) delete nextT[pairedX];
                              applyStructuredState(paramsObj, nextT, autoSyncX);
                            }}
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                      {cols.length > 0 && (
                        <div className="abap-sb-table-wrap">
                          <table className="abap-sb-table">
                            <thead>
                              <tr>
                                {cols.map((c) => (
                                  <th key={c}>{c}</th>
                                ))}
                                <th style={{ width: 28 }} />
                              </tr>
                            </thead>
                            <tbody>
                              {rows.map((r, rIdx) => (
                                <tr key={rIdx}>
                                  {cols.map((c) => (
                                    <td key={c}>
                                      <input
                                        className="abap-sb-cell-inp mono"
                                        value={String(r[c] ?? '')}
                                        onChange={(e) => {
                                          const nextRows = rows.map((row, idx) =>
                                            idx === rIdx ? { ...row, [c]: e.target.value } : row,
                                          );
                                          applyStructuredState(
                                            paramsObj,
                                            { ...tablesObj, [tname]: nextRows },
                                            autoSyncX,
                                          );
                                        }}
                                      />
                                    </td>
                                  ))}
                                  <td>
                                    {rows.length > 1 && (
                                      <button
                                        type="button"
                                        className="abap-diff-btn sm ghost"
                                        onClick={() =>
                                          applyStructuredState(
                                            paramsObj,
                                            { ...tablesObj, [tname]: rows.filter((_, i) => i !== rIdx) },
                                            autoSyncX,
                                          )
                                        }
                                      >
                                        ✕
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })}

                {Object.keys(paramsObj).length === 0 && Object.keys(tablesObj).length === 0 && (
                  <div className="abap-detective-empty-box">
                    选择参照单据带出参数，或通过上方「+ 入参 / + 表参」添加
                  </div>
                )}
              </div>
            ) : inputMode === 'ext' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                {/* Add EXTENSIONIN BAPI_TE_* Structure Bar */}
                <div className="abap-bv-ext-toolbar">
                  {teStructOptions.length > 0 && (
                    <CustomSelect
                      searchable
                      searchPlaceholder="搜索增强结构..."
                      placeholder="+ 增强结构"
                      minTriggerWidth={145}
                      menuMinWidth={280}
                      options={teStructOptions}
                      value=""
                      onChange={(st) => {
                        if (st) void handleAddExtensionEntry(st);
                      }}
                    />
                  )}
                  <input
                    type="text"
                    className="abap-diff-search"
                    style={{ flex: 1, minWidth: 130, paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
                    placeholder="自定义增强结构名"
                    value={customTeStructInput}
                    onChange={(e) => setCustomTeStructInput(e.target.value.toUpperCase())}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && customTeStructInput.trim()) {
                        void handleAddExtensionEntry(customTeStructInput);
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="abap-diff-btn sm"
                    disabled={loadingTeStruct || !customTeStructInput.trim()}
                    onClick={() => void handleAddExtensionEntry(customTeStructInput)}
                  >
                    {loadingTeStruct ? '加载中...' : '加载'}
                  </button>
                </div>

                {extensionEntries.length === 0 ? (
                  <div className="abap-detective-empty-box">
                    添加增强结构后，自动按 DDIC 字段定长对齐拼装 VALUEPART1~4 并同步 *X
                  </div>
                ) : (
                  extensionEntries.map((entry) => {
                    const stUpper = entry.structure.toUpperCase();
                    const ddicFields = inspectData?.structFields[stUpper] ?? [];
                    const cand = inspectData?.teStructCandidates?.find((c) => c.structure === stUpper);
                    const keySet = new Set(
                      (cand?.keyFields ?? ddicFields.filter((f) => f.isKey).map((f) => f.fieldName)).map((k) =>
                        k.toUpperCase(),
                      ),
                    );
                    const packed = compiledExtension.packedByEntry[entry.id];
                    const addableExtFields: CustomSelectOption[] = ddicFields
                      .filter((f) => !(f.fieldName in entry.values))
                      .map((f) => ({
                        value: f.fieldName,
                        label: f.description ? `${f.fieldName} · ${f.description}` : f.fieldName,
                        badge: `${isCustomExtensionField(f.fieldName) ? 'Z ' : ''}${f.dataType ?? 'CHAR'}(${f.length ?? 1})`,
                      }));

                    return (
                      <div key={entry.id} className="abap-bv-ext-card">
                        <div className="abap-bv-param-head">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <strong style={{ fontFamily: 'var(--abap-mono)', fontSize: 12 }}>{stUpper}</strong>
                            {packed && (
                              <span className="abap-detective-chip-mono">{packed.totalLength} B</span>
                            )}
                            {entry.xStructure && (
                              <label className="abap-sb-check">
                                <input
                                  type="checkbox"
                                  checked={entry.autoX}
                                  onChange={(e) => {
                                    const next = extensionEntries.map((it) =>
                                      it.id === entry.id ? { ...it, autoX: e.target.checked } : it,
                                    );
                                    applyExtensionEntries(next);
                                  }}
                                />
                                配套 {entry.xStructure}
                              </label>
                            )}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            {addableExtFields.length > 0 && (
                              <CustomSelect
                                searchable
                                align="right"
                                searchPlaceholder="搜索增强结构字段..."
                                placeholder="+ Z字段"
                                minTriggerWidth={84}
                                menuMinWidth={260}
                                options={addableExtFields}
                                value=""
                                onChange={(fk) => {
                                  if (!fk) return;
                                  const next = extensionEntries.map((it) =>
                                    it.id === entry.id
                                      ? { ...it, values: { ...it.values, [fk]: '' } }
                                      : it,
                                  );
                                  applyExtensionEntries(next);
                                }}
                              />
                            )}
                            <button
                              type="button"
                              className="abap-diff-btn sm ghost"
                              onClick={() =>
                                applyExtensionEntries(extensionEntries.filter((it) => it.id !== entry.id))
                              }
                            >
                              ✕
                            </button>
                          </div>
                        </div>

                        {/* Field Value Inputs with DDIC exact length gauge */}
                        <div className="abap-bv-kv-list">
                          {Object.entries(entry.values).map(([fk, fv]) => {
                            const fMeta = ddicFields.find((f) => f.fieldName === fk.toUpperCase());
                            const maxLen = fMeta?.length ?? 0;
                            const isOver = maxLen > 0 && fv.length > maxLen;
                            const isKey = keySet.has(fk.toUpperCase());
                            const isCustom = isCustomExtensionField(fk);
                            return (
                              <div key={fk} className="abap-bv-kv-row">
                                <span className="abap-bv-kv-k" title={fMeta?.description || fk}>
                                  {isKey && <span className="abap-bv-mini-key">KEY</span>}
                                  {!isKey && isCustom && <span className="abap-bv-mini-z">Z</span>}
                                  <span style={{ fontFamily: 'var(--abap-mono)', fontWeight: 600 }}>{fk}</span>
                                  {fMeta?.description && (
                                    <span style={{ color: 'var(--abap-text-3)', marginLeft: 4 }}>
                                      {fMeta.description}
                                    </span>
                                  )}
                                </span>
                                <input
                                  className="abap-diff-search"
                                  style={{
                                    flex: 1,
                                    minWidth: 90,
                                    paddingLeft: 8,
                                    fontFamily: 'var(--abap-mono)',
                                    ...(isOver ? { borderColor: 'var(--abap-err, #dc2626)' } : {}),
                                  }}
                                  value={fv}
                                  onChange={(e) => {
                                    const next = extensionEntries.map((it) =>
                                      it.id === entry.id
                                        ? { ...it, values: { ...it.values, [fk]: e.target.value } }
                                        : it,
                                    );
                                    applyExtensionEntries(next);
                                  }}
                                />
                                {maxLen > 0 && (
                                  <span className={`abap-bv-len-tag ${isOver ? 'over' : ''}`}>
                                    {fv.length}/{maxLen}
                                  </span>
                                )}
                                {!isKey && (
                                  <button
                                    type="button"
                                    className="abap-diff-btn sm ghost"
                                    onClick={() => {
                                      const nextVals = { ...entry.values };
                                      delete nextVals[fk];
                                      const next = extensionEntries.map((it) =>
                                        it.id === entry.id ? { ...it, values: nextVals } : it,
                                      );
                                      applyExtensionEntries(next);
                                    }}
                                  >
                                    ✕
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        {/* Byte-Aligned Offset Ruler + Compiled VALUEPART Preview */}
                        {packed && packed.segments.length > 0 && (
                          <div className="abap-bv-ruler-wrap">
                            <div className="abap-bv-ruler">
                              {packed.segments.map((seg) => (
                                <div
                                  key={seg.fieldName}
                                  className={`abap-bv-ruler-seg ${seg.truncated ? 'over' : seg.isKey ? 'key' : seg.isCustom ? 'z' : ''}`}
                                  title={`${seg.fieldName} [${seg.offset}..${seg.offset + seg.length - 1}] 定长 ${seg.length}`}
                                >
                                  <span className="abap-bv-ruler-off">
                                    {seg.offset}..{seg.offset + seg.length - 1}
                                  </span>
                                  <span className="abap-bv-ruler-name">{seg.fieldName}</span>
                                </div>
                              ))}
                            </div>
                            <div className="abap-bv-vp-box">
                              <div className="abap-bv-vp-line">
                                <span className="abap-bv-vp-k">{packed.dataRow.STRUCTURE}</span>
                                <code className="abap-bv-vp-v">
                                  {packed.dataRow.VALUEPART1.replace(/ /g, '·') || '(空)'}
                                </code>
                              </div>
                              {packed.dataRow.VALUEPART2 && (
                                <div className="abap-bv-vp-line">
                                  <span className="abap-bv-vp-k">VALUEPART2</span>
                                  <code className="abap-bv-vp-v">
                                    {packed.dataRow.VALUEPART2.replace(/ /g, '·')}
                                  </code>
                                </div>
                              )}
                              {packed.xRow && (
                                <div className="abap-bv-vp-line">
                                  <span className="abap-bv-vp-k">{packed.xRow.STRUCTURE}</span>
                                  <code className="abap-bv-vp-v">
                                    {packed.xRow.VALUEPART1.replace(/ /g, '·')}
                                  </code>
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div className="abap-sb-field">
                  <label className="abap-sb-label">IMPORTING 参数 JSON</label>
                  <textarea
                    rows={8}
                    className="abap-flow-textarea"
                    value={rawParamsJson}
                    onChange={(e) => setRawParamsJson(e.target.value)}
                  />
                </div>
                <div className="abap-sb-field">
                  <label className="abap-sb-label">TABLES 表参 JSON</label>
                  <textarea
                    rows={6}
                    className="abap-flow-textarea"
                    value={rawTablesJson}
                    onChange={(e) => setRawTablesJson(e.target.value)}
                  />
                </div>
              </div>
            )}
          </div>

          {/* DB Verification Target + Run Controls */}
          <div className="abap-bv-footer">
            <div className="abap-bv-verify-row">
              <span className="abap-sb-clone-tag">核对表</span>
              <input
                type="text"
                className="abap-diff-search"
                style={{ width: 96, paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
                placeholder="表名"
                value={verifyTable}
                onChange={(e) => setVerifyTable(e.target.value.toUpperCase())}
              />
              <input
                type="text"
                className="abap-diff-search"
                style={{ flex: 1, minWidth: 150, paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
                placeholder="WHERE 条件（留空自动取返回单号）"
                value={verifyWhere}
                onChange={(e) => setVerifyWhere(e.target.value)}
              />
            </div>

            <div className="abap-bv-run-row">
              <CustomSelect
                placement="top"
                minTriggerWidth={138}
                menuMinWidth={195}
                options={[
                  { value: 'testrun', label: '模拟校验 (TESTRUN)' },
                  { value: 'commit', label: '正式 + COMMIT' },
                  { value: 'no_commit', label: '正式不提交' },
                ]}
                value={runPolicy}
                onChange={(v) => setRunPolicy(v as 'testrun' | 'commit' | 'no_commit')}
              />

              <CustomSelect
                placement="top"
                minTriggerWidth={128}
                menuMinWidth={185}
                options={[
                  { value: 'abap', label: '同 LUW 事务 (ABAP)' },
                  { value: 'rfc', label: '无状态 RFC' },
                  { value: 'debug_rfc', label: 'Debug RFC' },
                ]}
                value={execMode}
                onChange={(v) => setExecMode(v as 'abap' | 'rfc' | 'debug_rfc')}
              />

              <button
                type="button"
                className="abap-diff-btn sm primary"
                style={{ marginLeft: 'auto' }}
                disabled={verifying || writeGuard.blocked || !bapiName.trim()}
                onClick={() => void handleRunVerify()}
              >
                {verifying ? '执行中...' : '执行验证'}
              </button>
            </div>
          </div>
        </div>

        {/* Right: 5-Step Pipeline + Verdict + DB Proof / RETURN / Preflight / ABAP Code */}
        <div className="abap-bv-pane">
          {verifyResult ? (
            <>
              {/* 5-step timing strip */}
              <div className="abap-bv-steps">
                {verifyResult.stepsLog.map((st, i) => (
                  <div key={`${st.step}-${i}`} className="abap-detective-step">
                    <span
                      className={`abap-biz-dot ${st.status === 'ok' ? 'ok' : st.status === 'err' ? 'err' : st.status === 'warn' ? 'warn' : 'info'}`}
                    />
                    <span className="abap-detective-step-name">{st.step}</span>
                    <span className="abap-detective-step-summary">{st.summary}</span>
                    <span className="abap-detective-step-ms">{st.durationMs}ms</span>
                  </div>
                ))}
              </div>

              {/* Verdict Card */}
              <div className={`abap-bv-verdict st-${VERDICT_BADGE[verifyResult.verdict.status].cls}`}>
                <div className="abap-detective-verdict-head">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', minWidth: 0 }}>
                    <span className={`abap-bv-pill ${VERDICT_BADGE[verifyResult.verdict.status].cls}`}>
                      {VERDICT_BADGE[verifyResult.verdict.status].label}
                    </span>
                    {verifyResult.isDemo && <span className="abap-detective-badge demo">演示数据</span>}
                    <strong className="abap-detective-headline">{verifyResult.verdict.headline}</strong>
                  </div>

                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', flexShrink: 0 }}>
                    {verifyResult.verdict.status === 'silent_failure' &&
                      verifyResult.preflightIssues.some((i) => i.autoFixable) && (
                        <button
                          type="button"
                          className="abap-diff-btn sm primary"
                          onClick={handleAutoFixAll}
                        >
                          一键补齐 *X 并复验
                        </button>
                      )}
                    {verifyResult.verdict.status === 'silent_failure' &&
                      verifyResult.preflightIssues.some(
                        (i) => i.code === 'MISSING_COMMIT' || i.code === 'STATELESS_RFC_NO_COMMIT',
                      ) && (
                        <button
                          type="button"
                          className="abap-diff-btn sm primary"
                          onClick={() => {
                            setRunPolicy('commit');
                            setExecMode('abap');
                            if (activeDemoId === 'silent-no-commit') {
                              handleLoadDemo('verified-write');
                              flashCopied('已切至同 LUW + COMMIT 模式');
                            }
                          }}
                        >
                          切至同 LUW + COMMIT
                        </button>
                      )}
                    {verifyResult.dbProof?.tableName && (
                      <button
                        type="button"
                        className="abap-diff-btn sm"
                        onClick={() =>
                          onOpenTable(verifyResult.dbProof!.tableName, verifyResult.dbProof!.whereClause)
                        }
                      >
                        查表 {verifyResult.dbProof.tableName}
                      </button>
                    )}
                    {verifyResult.verdict.createdDoc && (
                      <button
                        type="button"
                        className="abap-diff-btn sm"
                        onClick={() =>
                          onOpenPanorama(
                            verifyResult.verdict.createdDoc!.docType,
                            verifyResult.verdict.createdDoc!.docNumber,
                          )
                        }
                      >
                        单据流 {verifyResult.verdict.createdDoc.docNumber}
                      </button>
                    )}
                  </div>
                </div>

                <div style={{ fontSize: 12, color: 'var(--abap-text-2)', lineHeight: 1.5 }}>
                  {verifyResult.verdict.explanation}
                </div>

                {verifyResult.verdict.suspectedReasons.length > 0 && (
                  <div className="abap-bv-reasons">
                    {verifyResult.verdict.suspectedReasons.map((r, idx) => (
                      <div key={idx} className="abap-bv-reason-item">
                        • {r}
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ fontSize: 11.5, color: 'var(--abap-text-2)' }}>
                  <strong>建议：</strong>
                  {verifyResult.verdict.suggestedFix}
                </div>
              </div>
            </>
          ) : (
            <div className="abap-bv-verdict st-info">
              <strong style={{ fontSize: 12.5 }}>
                {inspectData ? `${inspectData.functionName} 已解析接口` : '选择或输入 BAPI 开始验证'}
              </strong>
              <div style={{ fontSize: 11.5, color: 'var(--abap-text-2)' }}>
                {livePreflight.length > 0
                  ? `参数检查发现 ${livePreflight.length} 项问题，可先查看或自动修复。`
                  : '点击「执行验证」核对执行前后表数据变化及 SM13 更新状态。'}
              </div>
            </div>
          )}

          {/* Evidence Tabs */}
          <div className="abap-bv-pane-head">
            <div className="abap-diff-segmented">
              <button
                type="button"
                className={`abap-diff-seg-btn ${resultTab === 'proof' ? 'active' : ''}`}
                onClick={() => setResultTab('proof')}
              >
                落库对比
              </button>
              <button
                type="button"
                className={`abap-diff-seg-btn ${resultTab === 'return' ? 'active' : ''}`}
                onClick={() => setResultTab('return')}
              >
                RETURN ({verifyResult?.returnMessages.length ?? 0})
              </button>
              <button
                type="button"
                className={`abap-diff-seg-btn ${resultTab === 'preflight' ? 'active' : ''}`}
                onClick={() => setResultTab('preflight')}
              >
                参数检查 ({activePreflightList.length})
              </button>
              <button
                type="button"
                className={`abap-diff-seg-btn ${resultTab === 'abap' ? 'active' : ''}`}
                onClick={() => setResultTab('abap')}
              >
                ABAP 代码
              </button>
            </div>

            {resultTab === 'abap' && displayedAbapCode && (
              <button
                type="button"
                className="abap-diff-btn sm"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(displayedAbapCode);
                    flashCopied('已复制 ABAP 调用代码');
                  } catch {
                    onCopyPrompt?.(displayedAbapCode, `${bapiName} ABAP 调用代码`);
                  }
                }}
              >
                复制代码
              </button>
            )}
          </div>

          <div className="abap-bv-pane-body">
            {/* Tab 1: Live DB Before/After Proof + SM13 */}
            {resultTab === 'proof' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {verifyResult?.dbProof ? (
                  <>
                    <div className="abap-bv-proof-kpi">
                      <span className="abap-flow-stat">表 {verifyResult.dbProof.tableName}</span>
                      <span className="abap-flow-stat">
                        行数 {verifyResult.dbProof.beforeCount} → {verifyResult.dbProof.afterCount} (
                        {verifyResult.dbProof.rowDelta >= 0 ? `+${verifyResult.dbProof.rowDelta}` : verifyResult.dbProof.rowDelta})
                      </span>
                      <span className={`abap-flow-stat ${verifyResult.dbProof.changed ? '' : 'err'}`}>
                        字段变更 {verifyResult.dbProof.fieldDiffs.length}
                      </span>
                      <span style={{ fontSize: 11, fontFamily: 'var(--abap-mono)', color: 'var(--abap-text-3)' }}>
                        WHERE {verifyResult.dbProof.whereClause}
                      </span>
                    </div>

                    {verifyResult.dbProof.error ? (
                      <div className="abap-diff-error">{verifyResult.dbProof.error}</div>
                    ) : verifyResult.dbProof.fieldDiffs.length > 0 ? (
                      <div className="abap-detective-mini-table-wrap">
                        <table className="abap-detective-mini-table">
                          <thead>
                            <tr>
                              <th>字段</th>
                              <th>执行前 (Before)</th>
                              <th>执行后 (After)</th>
                            </tr>
                          </thead>
                          <tbody>
                            {verifyResult.dbProof.fieldDiffs.map((d) => (
                              <tr key={d.field}>
                                <td>
                                  <strong>{d.field}</strong>
                                  {d.label ? ` · ${d.label}` : ''}
                                </td>
                                <td style={{ color: 'var(--abap-text-3)', textDecoration: 'line-through' }}>
                                  {d.before}
                                </td>
                                <td style={{ color: 'var(--abap-ok, #15803d)', fontWeight: 700 }}>
                                  {d.after}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : verifyResult.dbProof.rowDelta > 0 && verifyResult.dbProof.afterSample ? (
                      <div className="abap-detective-mini-table-wrap">
                        <table className="abap-detective-mini-table">
                          <thead>
                            <tr>
                              <th>新增记录字段</th>
                              <th>写入值</th>
                            </tr>
                          </thead>
                          <tbody>
                            {Object.entries(verifyResult.dbProof.afterSample)
                              .filter(([k]) => k !== 'MANDT' && k !== 'CLIENT')
                              .slice(0, 12)
                              .map(([k, v]) => (
                                <tr key={k}>
                                  <td>
                                    <strong>{k}</strong>
                                  </td>
                                  <td style={{ color: 'var(--abap-ok, #15803d)' }}>{String(v ?? '')}</td>
                                </tr>
                              ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="abap-detective-empty-box">
                        执行前后表 {verifyResult.dbProof.tableName} 无行增量且所有字段值完全一致
                      </div>
                    )}

                    {/* SM13 check status */}
                    <div className="abap-bv-sm13-box">
                      <span
                        className={`abap-biz-dot ${verifyResult.sm13Failures.length > 0 ? 'err' : 'ok'}`}
                      />
                      <span style={{ fontSize: 11.5 }}>
                        {verifyResult.sm13Failures.length > 0
                          ? `SM13 (VBHDR) 捕获 ${verifyResult.sm13Failures.length} 条异步更新失败：${verifyResult.sm13Failures[0].vbkey} (${verifyResult.sm13Failures[0].program || '-'})`
                          : 'SM13 (VBHDR) 异步更新队列核验正常（无当日崩溃任务）'}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="abap-detective-empty-box">
                    配置落库验真表并点击「执行并验真」后，此处将展示 Before / After 实库字段 Diff 与 SM13 检查结果
                  </div>
                )}
              </div>
            )}

            {/* Tab 2: RETURN Messages */}
            {resultTab === 'return' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {(verifyResult?.returnMessages ?? []).length === 0 ? (
                  <div className="abap-detective-empty-box">暂无 RETURN 消息</div>
                ) : (
                  verifyResult!.returnMessages.map((m, idx) => {
                    const isErr = m.type === 'E' || m.type === 'A' || m.type === 'X';
                    const isWarn = m.type === 'W';
                    const msgCode = [m.id, m.number].filter(Boolean).join(' ');
                    return (
                      <div
                        key={idx}
                        className={`abap-detective-ev-card ${isErr ? 'st-err' : isWarn ? 'st-warn' : ''}`}
                      >
                        <div className="abap-detective-ev-head">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                            <span className={`abap-tr-pill ${isErr ? 'fail' : isWarn ? 'warn' : 'ok'}`}>
                              {m.type || 'I'}
                            </span>
                            {msgCode && <span className="abap-detective-chip-mono">{msgCode}</span>}
                            <span style={{ fontSize: 12 }}>{m.message}</span>
                          </div>
                          {(isErr || isWarn) && onDiagnoseError && (
                            <button
                              type="button"
                              className="abap-diff-btn sm ghost"
                              onClick={() => onDiagnoseError(`${msgCode} ${m.message}`.trim())}
                            >
                              异常诊断 →
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* Tab 3: Static Preflight Audit */}
            {resultTab === 'preflight' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {activePreflightList.length === 0 ? (
                  <div className="abap-detective-empty-box">
                    所有静态防坑检查通过（*X 标记、COMMIT、前导零均正常）
                  </div>
                ) : (
                  activePreflightList.map((iss) => (
                    <div
                      key={iss.id}
                      className={`abap-detective-ev-card ${iss.severity === 'err' ? 'st-err' : 'st-warn'}`}
                    >
                      <div className="abap-detective-ev-head">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span className={`abap-biz-dot ${iss.severity === 'err' ? 'err' : 'warn'}`} />
                          <strong style={{ fontSize: 12 }}>{iss.title}</strong>
                        </div>
                        {iss.autoFixable && (
                          <button
                            type="button"
                            className="abap-diff-btn sm"
                            onClick={handleAutoFixAll}
                          >
                            自动修复
                          </button>
                        )}
                      </div>
                      <div className="abap-detective-ev-detail">{iss.detail}</div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* Tab 4: Ready-to-Paste ABAP 7.40+ Code */}
            {resultTab === 'abap' && (
              <pre className="abap-bv-code-pre">{displayedAbapCode || '* 暂无生成代码'}</pre>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
