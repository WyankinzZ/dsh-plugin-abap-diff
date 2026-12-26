import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  parseTabularPasteText,
  rowsToCsvWithBom,
} from '../shared/sap-business-guards.ts';
import {
  compileGoodsMvtBapi,
  compileMaterialSaveBapi,
  compilePoCreateBapi,
  compilePrCreateBapi,
  extractCreatedDocFromResult,
  type BizSandboxScenario,
  type CompiledSandboxBapiCall,
  type SandboxMatForm,
  type SandboxMigoHeader,
  type SandboxMigoItem,
  type SandboxPoHeader,
  type SandboxPoItem,
  type SandboxPrHeader,
  type SandboxPrItem,
} from '../shared/sap-sandbox-compiler.ts';
import type {
  SapDocPanoramaType,
  SapFunctionDescribeResult,
  SapSandboxMasterOptions,
  SavedPanoramaFavorite,
} from '../shared/types.ts';
import { abapDiffApi } from './api.ts';
import { CustomSelect, type CustomSelectOption } from './CustomSelect.tsx';
import { buildBusinessBatchCreatePrompt } from './prompt-templates.ts';

interface BizSandboxPanelProps {
  serverName: string;
  writeGuard: { blocked: boolean; reason?: string };
  savedPanoramas?: SavedPanoramaFavorite[];
  onOpenPanorama?: (docType: SapDocPanoramaType, docNumber: string, companyCode?: string) => void;
  onCopyPrompt?: (text: string, label: string) => void;
}

interface SandboxLedgerEntry {
  id: string;
  executedAt: string;
  serverName: string;
  scenarioLabel: string;
  functionName: string;
  mode: string;
  testRun: boolean;
  success: boolean;
  durationMs: number;
  summary: string;
  createdDoc?: { docType: SapDocPanoramaType; docNumber: string };
}

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function nextRowId(): string {
  return `r-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function downloadCsvFile(filename: string, csvText: string) {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Hybrid pick-or-type field: renders searchable CustomSelect when SAP master options exist, else crisp input */
function PickOrInputField({
  label,
  value,
  onChange,
  options,
  placeholder,
  mono = true,
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
  options?: CustomSelectOption[];
  placeholder?: string;
  mono?: boolean;
}) {
  const [manual, setManual] = useState(false);
  const hasOpts = Boolean(options && options.length > 0);
  const mergedOptions = useMemo<CustomSelectOption[]>(() => {
    if (!options || options.length === 0) return [];
    const list: CustomSelectOption[] = [];
    if (value && !options.some((o) => o.value === value)) {
      list.push({ value, label: value });
    }
    list.push(...options);
    list.push({ value: '__MANUAL__', label: '+ 手动输入...' });
    return list;
  }, [options, value]);

  return (
    <div className="abap-sb-field">
      <label className="abap-sb-label">{label}</label>
      {hasOpts && !manual ? (
        <CustomSelect
          searchable
          fullWidth
          searchPlaceholder={`搜索${label}...`}
          placeholder={placeholder || `选择${label}`}
          menuMinWidth={220}
          options={mergedOptions}
          value={value}
          onChange={(v) => {
            if (v === '__MANUAL__') {
              setManual(true);
              return;
            }
            onChange(v);
          }}
        />
      ) : (
        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          <input
            type="text"
            className="abap-diff-search"
            style={{
              flex: 1,
              minWidth: 0,
              paddingLeft: 8,
              ...(mono ? { fontFamily: 'var(--abap-mono)' } : {}),
            }}
            placeholder={placeholder || label}
            value={value}
            onChange={(e) => onChange(mono ? e.target.value.toUpperCase() : e.target.value)}
          />
          {hasOpts && (
            <button
              type="button"
              className="abap-diff-btn sm ghost"
              title="切换回下拉选择"
              onClick={() => setManual(false)}
            >
              ▾
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export const BizSandboxPanel: React.FC<BizSandboxPanelProps> = ({
  serverName,
  writeGuard,
  savedPanoramas = [],
  onOpenPanorama,
  onCopyPrompt,
}) => {
  const [scenario, setScenario] = useState<BizSandboxScenario>('po_create');
  const [execMode, setExecMode] = useState<'rfc' | 'debug_rfc' | 'abap'>('rfc');
  const [testRunOnly, setTestRunOnly] = useState(true);
  const [autoCommit, setAutoCommit] = useState(true);
  const [batchCount, setBatchCount] = useState(1);
  const [showPayloadPreview, setShowPayloadPreview] = useState(false);

  // Live SAP master-data picklists & clone state
  const [masterOpts, setMasterOpts] = useState<SapSandboxMasterOptions | null>(null);
  const [optsLoading, setOptsLoading] = useState(false);
  const [cloneInput, setCloneInput] = useState('');
  const [cloneLoading, setCloneLoading] = useState(false);
  const [cloneNotice, setCloneNotice] = useState<string | null>(null);

  // Excel paste modal for items table
  const [excelModalOpen, setExcelModalOpen] = useState(false);
  const [excelPasteText, setExcelPasteText] = useState('');

  // Scenario 1: PO Create
  const [poHeader, setPoHeader] = useState<SandboxPoHeader>({
    compCode: 'CN01',
    docType: 'NB',
    vendor: '',
    purchOrg: '',
    purGroup: '',
    currency: 'CNY',
    docDate: todayStr(),
  });
  const [poItems, setPoItems] = useState<SandboxPoItem[]>([
    {
      id: 'po-1',
      itemNo: '00010',
      material: '',
      plant: '',
      stgeLoc: '',
      quantity: '10',
      unit: 'EA',
      netPrice: '100',
    },
  ]);

  // Scenario 2: Goods Movement (MIGO)
  const [migoHeader, setMigoHeader] = useState<SandboxMigoHeader>({
    moveType: '101',
    pstngDate: todayStr(),
    docDate: todayStr(),
    headerTxt: '测试造数入库',
    refPo: '',
    costCenter: '',
  });
  const [migoItems, setMigoItems] = useState<SandboxMigoItem[]>([
    {
      id: 'mg-1',
      material: '',
      plant: '',
      stgeLoc: '',
      quantity: '10',
      unit: 'EA',
      poItem: '00010',
      moveStloc: '',
    },
  ]);

  // Scenario 3: PR Create
  const [prHeader, setPrHeader] = useState<SandboxPrHeader>({
    docType: 'NB',
    headerNote: '',
  });
  const [prItems, setPrItems] = useState<SandboxPrItem[]>([
    {
      id: 'pr-1',
      itemNo: '00010',
      material: '',
      plant: '',
      purGroup: '',
      quantity: '10',
      unit: 'EA',
      delivDate: todayStr(),
      price: '100',
    },
  ]);

  // Scenario 4: Material Master
  const [matForm, setMatForm] = useState<SandboxMatForm>({
    material: '',
    indSector: 'M',
    matlType: 'ROH',
    description: '',
    baseUom: 'EA',
    matlGroup: '',
    plant: '',
    stgeLoc: '',
    mrpType: 'PD',
    purGroup: '',
  });

  // Scenario 5: Custom BAPI / RFC
  const [customFn, setCustomFn] = useState('BAPI_PO_CREATE1');
  const [customMeta, setCustomMeta] = useState<SapFunctionDescribeResult | null>(null);
  const [customMetaLoading, setCustomMetaLoading] = useState(false);
  const [customParamsJson, setCustomParamsJson] = useState('{\n  "POHEADER": {}\n}');
  const [customTableParam, setCustomTableParam] = useState('POITEM');
  const [customTablePaste, setCustomTablePaste] = useState('');

  // Execution & Ledger
  const [execLoading, setExecLoading] = useState(false);
  const [execError, setExecError] = useState<string | null>(null);
  const [ledger, setLedger] = useState<SandboxLedgerEntry[]>([]);

  const loadMasterOptions = useCallback(async (srv: string) => {
    if (!srv) return;
    setOptsLoading(true);
    try {
      const res = await abapDiffApi.getSapSandboxOptions(srv);
      setMasterOpts(res);
      // Pre-fill empty defaults with real first entries from this SAP system so form is immediately valid!
      if (res.companies[0]?.code) {
        setPoHeader((prev) => ({
          ...prev,
          compCode: prev.compCode || res.companies[0].code,
          purchOrg: prev.purchOrg || res.purchOrgs[0]?.code || '',
          purGroup: prev.purGroup || res.purchGroups[0]?.code || '',
          vendor: prev.vendor || res.vendors[0]?.code || '',
        }));
      }
      if (res.plants[0]?.code) {
        setPoItems((prev) =>
          prev.map((it, i) =>
            i === 0 && !it.plant
              ? {
                  ...it,
                  plant: res.plants[0].code,
                  material: it.material || res.materials[0]?.code || '',
                  unit: it.unit || res.materials[0]?.unit || 'EA',
                }
              : it,
          ),
        );
        setMigoItems((prev) =>
          prev.map((it, i) =>
            i === 0 && !it.plant
              ? {
                  ...it,
                  plant: res.plants[0].code,
                  material: it.material || res.materials[0]?.code || '',
                  unit: it.unit || res.materials[0]?.unit || 'EA',
                }
              : it,
          ),
        );
        setPrItems((prev) =>
          prev.map((it, i) =>
            i === 0 && !it.plant
              ? {
                  ...it,
                  plant: res.plants[0].code,
                  purGroup: it.purGroup || res.purchGroups[0]?.code || '',
                  material: it.material || res.materials[0]?.code || '',
                  unit: it.unit || res.materials[0]?.unit || 'EA',
                }
              : it,
          ),
        );
        setMatForm((prev) => ({
          ...prev,
          plant: prev.plant || res.plants[0].code,
          purGroup: prev.purGroup || res.purchGroups[0]?.code || '',
        }));
      }
    } catch {
      setMasterOpts(null);
    } finally {
      setOptsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMasterOptions(serverName);
  }, [loadMasterOptions, serverName]);

  // Master data dropdown option lists
  const companyOpts = useMemo<CustomSelectOption[]>(
    () => (masterOpts?.companies ?? []).map((c) => ({ value: c.code, label: c.name ? `${c.code} · ${c.name}` : c.code })),
    [masterOpts],
  );
  const plantOpts = useMemo<CustomSelectOption[]>(
    () => (masterOpts?.plants ?? []).map((p) => ({ value: p.code, label: p.name ? `${p.code} · ${p.name}` : p.code })),
    [masterOpts],
  );
  const purchOrgOpts = useMemo<CustomSelectOption[]>(
    () => (masterOpts?.purchOrgs ?? []).map((o) => ({ value: o.code, label: o.name ? `${o.code} · ${o.name}` : o.code })),
    [masterOpts],
  );
  const purchGroupOpts = useMemo<CustomSelectOption[]>(
    () => (masterOpts?.purchGroups ?? []).map((g) => ({ value: g.code, label: g.name ? `${g.code} · ${g.name}` : g.code })),
    [masterOpts],
  );
  const vendorOpts = useMemo<CustomSelectOption[]>(
    () => (masterOpts?.vendors ?? []).map((v) => ({ value: v.code, label: v.name ? `${v.code} · ${v.name}` : v.code })),
    [masterOpts],
  );
  const materialOpts = useMemo<CustomSelectOption[]>(
    () =>
      (masterOpts?.materials ?? []).map((m) => ({
        value: m.code,
        label: m.name ? `${m.code} · ${m.name}` : m.code,
        badge: m.unit || undefined,
      })),
    [masterOpts],
  );

  // Clone picker options (real recent POs + favorite POs, OR materials when in mat_extend)
  const clonePickerOptions = useMemo<CustomSelectOption[]>(() => {
    const opts: CustomSelectOption[] = [];
    if (scenario === 'mat_extend') {
      opts.push({ value: '', label: '参照已有物料克隆' });
      for (const m of masterOpts?.materials ?? []) {
        opts.push({
          value: m.code,
          label: m.name ? `${m.code} · ${m.name}` : m.code,
          badge: m.matType || 'MAT',
        });
      }
      return opts;
    }
    if (scenario === 'pr_create') {
      opts.push({ value: '', label: '输入采购申请号克隆' });
      return opts;
    }
    opts.push({
      value: '',
      label: scenario === 'goods_mvt' ? '参照现成 PO 自动带入收货行' : '参照现成 PO 一键克隆字段',
    });
    const seen = new Set<string>();
    for (const fav of savedPanoramas) {
      if (fav.docType === 'PO' && fav.docNumber && !seen.has(fav.docNumber)) {
        seen.add(fav.docNumber);
        opts.push({
          value: fav.docNumber,
          label: fav.label || `PO ${fav.docNumber}`,
          badge: '收藏',
          description: fav.docNumber,
        });
      }
    }
    for (const po of masterOpts?.recentPos ?? []) {
      if (seen.has(po.docNumber)) continue;
      seen.add(po.docNumber);
      opts.push({
        value: po.docNumber,
        label: `${po.docNumber}${po.compCode ? ` · ${po.compCode}` : ''}${po.vendor ? ` · 供应商 ${po.vendor}` : ''}`,
        badge: po.docType || 'PO',
      });
    }
    return opts;
  }, [masterOpts, savedPanoramas, scenario]);

  const handleCloneDoc = async (docNumOverride?: string) => {
    const doc = (docNumOverride ?? cloneInput).trim().toUpperCase();
    if (!doc || !serverName) return;
    const kind: 'PO' | 'MAT' | 'PR' =
      scenario === 'mat_extend' ? 'MAT' : scenario === 'pr_create' ? 'PR' : 'PO';
    setCloneLoading(true);
    setExecError(null);
    setCloneNotice(null);
    try {
      const res = await abapDiffApi.cloneSapDocForSandbox(serverName, kind, doc);
      if (kind === 'PO' && scenario === 'po_create') {
        setPoHeader((prev) => ({
          ...prev,
          compCode: res.header.compCode || prev.compCode,
          docType: res.header.docType || prev.docType,
          vendor: res.header.vendor || prev.vendor,
          purchOrg: res.header.purchOrg || prev.purchOrg,
          purGroup: res.header.purGroup || prev.purGroup,
          currency: res.header.currency || prev.currency,
        }));
        if (res.items.length > 0) {
          setPoItems(
            res.items.map((r, i) => ({
              id: nextRowId(),
              itemNo: r.itemNo || String((i + 1) * 10).padStart(5, '0'),
              material: r.material || '',
              plant: r.plant || '',
              stgeLoc: r.stgeLoc || '',
              quantity: r.quantity || '1',
              unit: r.unit || 'EA',
              netPrice: r.netPrice || '100',
            })),
          );
        }
      } else if (kind === 'PO' && scenario === 'goods_mvt') {
        setMigoHeader((prev) => ({
          ...prev,
          moveType: '101',
          refPo: res.header.refPo || doc,
        }));
        if (res.items.length > 0) {
          setMigoItems(
            res.items.map((r, i) => ({
              id: nextRowId(),
              material: r.material || '',
              plant: r.plant || '',
              stgeLoc: r.stgeLoc || '',
              quantity: r.quantity || '1',
              unit: r.unit || 'EA',
              poItem: r.itemNo || String((i + 1) * 10).padStart(5, '0'),
              moveStloc: '',
            })),
          );
        }
      } else if (kind === 'PR') {
        setPrHeader((prev) => ({ ...prev, docType: res.header.docType || prev.docType }));
        if (res.items.length > 0) {
          setPrItems(
            res.items.map((r, i) => ({
              id: nextRowId(),
              itemNo: r.itemNo || String((i + 1) * 10).padStart(5, '0'),
              material: r.material || '',
              plant: r.plant || '',
              purGroup: r.purGroup || '',
              quantity: r.quantity || '1',
              unit: r.unit || 'EA',
              delivDate: todayStr(),
              price: r.price || '100',
            })),
          );
        }
      } else if (kind === 'MAT') {
        setMatForm((prev) => ({
          ...prev,
          material: res.header.material || prev.material,
          indSector: res.header.indSector || prev.indSector,
          matlType: res.header.matlType || prev.matlType,
          description: res.header.description || prev.description,
          baseUom: res.header.baseUom || prev.baseUom,
          matlGroup: res.header.matlGroup || prev.matlGroup,
          plant: res.header.plant || prev.plant,
          stgeLoc: res.header.stgeLoc || prev.stgeLoc,
          mrpType: res.header.mrpType || prev.mrpType,
          purGroup: res.header.purGroup || prev.purGroup,
        }));
      }
      setCloneNotice(`已从 ${kind} ${doc} 带入全部有效主数据（${res.items.length || 1} 项）`);
    } catch (err) {
      setExecError(err instanceof Error ? err.message : String(err));
    } finally {
      setCloneLoading(false);
    }
  };

  // Compile current scenario form into clean SAP BAPI call
  const compiledCall = useMemo<CompiledSandboxBapiCall | null>(() => {
    if (scenario === 'po_create') return compilePoCreateBapi(poHeader, poItems);
    if (scenario === 'goods_mvt') return compileGoodsMvtBapi(migoHeader, migoItems);
    if (scenario === 'pr_create') return compilePrCreateBapi(prHeader, prItems);
    if (scenario === 'mat_extend') return compileMaterialSaveBapi(matForm);
    return null;
  }, [matForm, migoHeader, migoItems, poHeader, poItems, prHeader, prItems, scenario]);

  const handleApplyExcelPaste = () => {
    const rows = parseTabularPasteText(excelPasteText);
    if (rows.length === 0) return;
    if (scenario === 'po_create') {
      setPoItems(
        rows.map((r, i) => ({
          id: nextRowId(),
          itemNo: r.PO_ITEM || r.EBELP || r['行号'] || String((i + 1) * 10).padStart(5, '0'),
          material: (r.MATERIAL || r.MATNR || r['物料'] || '').toUpperCase(),
          plant: (r.PLANT || r.WERKS || r['工厂'] || poItems[0]?.plant || '').toUpperCase(),
          stgeLoc: (r.STGE_LOC || r.LGORT || r['库位'] || '').toUpperCase(),
          quantity: r.QUANTITY || r.MENGE || r['数量'] || '1',
          unit: (r.PO_UNIT || r.MEINS || r['单位'] || 'EA').toUpperCase(),
          netPrice: r.NET_PRICE || r.NETPR || r['净价'] || '100',
        })),
      );
    } else if (scenario === 'goods_mvt') {
      setMigoItems(
        rows.map((r, i) => ({
          id: nextRowId(),
          material: (r.MATERIAL || r.MATNR || r['物料'] || '').toUpperCase(),
          plant: (r.PLANT || r.WERKS || r['工厂'] || migoItems[0]?.plant || '').toUpperCase(),
          stgeLoc: (r.STGE_LOC || r.LGORT || r['库位'] || '').toUpperCase(),
          quantity: r.ENTRY_QNT || r.QUANTITY || r.MENGE || r['数量'] || '1',
          unit: (r.ENTRY_UOM || r.MEINS || r['单位'] || 'EA').toUpperCase(),
          poItem: r.PO_ITEM || r.EBELP || r['PO行号'] || String((i + 1) * 10).padStart(5, '0'),
          moveStloc: (r.MOVE_STLOC || r['目标库位'] || '').toUpperCase(),
        })),
      );
    } else if (scenario === 'pr_create') {
      setPrItems(
        rows.map((r, i) => ({
          id: nextRowId(),
          itemNo: r.PREQ_ITEM || r.BNFPO || r['行号'] || String((i + 1) * 10).padStart(5, '0'),
          material: (r.MATERIAL || r.MATNR || r['物料'] || '').toUpperCase(),
          plant: (r.PLANT || r.WERKS || r['工厂'] || prItems[0]?.plant || '').toUpperCase(),
          purGroup: (r.PUR_GROUP || r.EKGRP || r['采购组'] || prItems[0]?.purGroup || '').toUpperCase(),
          quantity: r.QUANTITY || r.MENGE || r['数量'] || '1',
          unit: (r.UNIT || r.MEINS || r['单位'] || 'EA').toUpperCase(),
          delivDate: r.DELIV_DATE || r['交货日期'] || todayStr(),
          price: r.PREQ_PRICE || r['价格'] || '100',
        })),
      );
    }
    setExcelModalOpen(false);
    setExcelPasteText('');
  };

  const handleExecute = async () => {
    if (!serverName || writeGuard.blocked) return;
    setExecLoading(true);
    setExecError(null);

    try {
      let fnName = '';
      let params: Record<string, unknown> = {};
      let tables: Record<string, Array<Record<string, unknown>>> = {};
      let scenarioLabel = '';

      if (scenario === 'custom') {
        fnName = customFn.trim().toUpperCase();
        if (!fnName) throw new Error('请输入 BAPI / RFC 函数名');
        try {
          params = customParamsJson.trim()
            ? (JSON.parse(customParamsJson) as Record<string, unknown>)
            : {};
        } catch (err) {
          throw new Error(`主入参 JSON 语法错误: ${err instanceof Error ? err.message : String(err)}`);
        }
        const parsedRows = parseTabularPasteText(customTablePaste);
        if (parsedRows.length > 0 && customTableParam.trim()) {
          tables[customTableParam.trim().toUpperCase()] = parsedRows;
        }
        scenarioLabel = fnName;
      } else if (compiledCall) {
        fnName = compiledCall.functionName;
        params = compiledCall.params;
        tables = compiledCall.tables;
        scenarioLabel = compiledCall.summary;
      }

      const runs = testRunOnly ? 1 : Math.max(1, Math.min(10, batchCount));
      for (let i = 0; i < runs; i += 1) {
        const res = await abapDiffApi.executeSapFunction({
          serverName,
          functionName: fnName,
          params,
          tables,
          mode: execMode,
          testRun: testRunOnly,
          commit: autoCommit && !testRunOnly,
        });
        const createdDoc = !testRunOnly ? extractCreatedDocFromResult(res, scenario) ?? undefined : undefined;
        const summaryMsg =
          res.returnMessages.map((m) => `[${m.type || 'I'}] ${m.message}`).join(' ; ') ||
          (res.success ? '执行成功（无异常返回）' : '执行完成但返回异常');

        setLedger((prev) => [
          {
            id: `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
            executedAt: res.executedAt,
            serverName: res.serverName,
            scenarioLabel: runs > 1 ? `${scenarioLabel} (${i + 1}/${runs})` : scenarioLabel,
            functionName: res.functionName,
            mode: res.mode,
            testRun: res.testRun,
            success: res.success,
            durationMs: res.durationMs,
            summary: summaryMsg.slice(0, 260),
            createdDoc,
          },
          ...prev,
        ]);
      }
    } catch (err) {
      setExecError(err instanceof Error ? err.message : String(err));
    } finally {
      setExecLoading(false);
    }
  };

  const handleDescribeCustomFn = async () => {
    const clean = customFn.trim().toUpperCase();
    if (!clean || !serverName) return;
    setCustomMetaLoading(true);
    setExecError(null);
    try {
      const meta = await abapDiffApi.describeSapFunction(serverName, clean);
      setCustomMeta(meta);
    } catch (err) {
      setExecError(err instanceof Error ? err.message : String(err));
    } finally {
      setCustomMetaLoading(false);
    }
  };

  return (
    <div className="abap-sb-wrap">
      {writeGuard.blocked && (
        <div className="abap-biz-guard-banner">
          <span>{writeGuard.reason}（当前仅支持填写预览与生成 AI 造数指令）</span>
        </div>
      )}

      {/* Row 1: Business Scenario Selector + Safe Run Controls */}
      <div className="abap-sb-topbar">
        <div className="abap-diff-segmented">
          {(
            [
              ['po_create', '新建采购订单'],
              ['goods_mvt', '物料收货'],
              ['pr_create', '新建采购申请'],
              ['mat_extend', '物料主数据'],
              ['custom', '自定义 BAPI'],
            ] as Array<[BizSandboxScenario, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`abap-diff-seg-btn ${scenario === id ? 'active' : ''}`}
              onClick={() => {
                setScenario(id);
                setCloneNotice(null);
                setExecError(null);
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="abap-sb-actions">
          <label className="abap-sb-check">
            <input
              type="checkbox"
              checked={testRunOnly}
              onChange={(e) => setTestRunOnly(e.target.checked)}
            />
            模拟校验
          </label>

          {!testRunOnly && (
            <>
              <label className="abap-sb-check warn">
                <input
                  type="checkbox"
                  checked={autoCommit}
                  onChange={(e) => setAutoCommit(e.target.checked)}
                />
                自动提交
              </label>
              <CustomSelect
                minTriggerWidth={84}
                menuMinWidth={100}
                options={[
                  { value: '1', label: '1 单' },
                  { value: '2', label: '2 单' },
                  { value: '3', label: '3 单' },
                  { value: '5', label: '5 单' },
                ]}
                value={String(batchCount)}
                onChange={(v) => setBatchCount(Number(v) || 1)}
              />
            </>
          )}

          <CustomSelect
            minTriggerWidth={136}
            menuMinWidth={172}
            options={[
              { value: 'rfc', label: '标准 RFC' },
              { value: 'debug_rfc', label: 'Debug RFC' },
              { value: 'abap', label: 'ABAP 沙盒' },
            ]}
            value={execMode}
            onChange={(v) => setExecMode(v as 'rfc' | 'debug_rfc' | 'abap')}
          />

          <button
            type="button"
            className="abap-diff-btn sm primary"
            disabled={execLoading || writeGuard.blocked}
            onClick={() => void handleExecute()}
          >
            {execLoading
              ? '执行中...'
              : testRunOnly
                ? '试跑校验'
                : batchCount > 1
                  ? `正式造 ${batchCount} 单`
                  : '正式造数'}
          </button>

          {scenario !== 'custom' && (
            <button
              type="button"
              className={`abap-diff-btn sm ${showPayloadPreview ? 'active' : 'ghost'}`}
              onClick={() => setShowPayloadPreview((v) => !v)}
            >
              报文
            </button>
          )}

          {onCopyPrompt && (
            <button
              type="button"
              className="abap-diff-btn sm ghost"
              onClick={() => {
                const call = compiledCall;
                const fn = scenario === 'custom' ? customFn : call?.functionName || '';
                const pJson =
                  scenario === 'custom' ? customParamsJson : JSON.stringify(call?.params ?? {}, null, 2);
                const tKey =
                  scenario === 'custom' ? customTableParam : Object.keys(call?.tables ?? {})[0] || '';
                const tJson =
                  scenario === 'custom'
                    ? JSON.stringify(parseTabularPasteText(customTablePaste), null, 2)
                    : JSON.stringify(call?.tables?.[tKey] ?? [], null, 2);
                onCopyPrompt(
                  buildBusinessBatchCreatePrompt(serverName, fn, testRunOnly, pJson, tKey, tJson),
                  'AI 业务造数指令',
                );
              }}
            >
              AI 指令
            </button>
          )}
        </div>
      </div>

      {/* Row 2: One-Click Clone from Existing Live SAP Doc */}
      {scenario !== 'custom' && (
        <div className="abap-sb-clonebar">
          <span className="abap-sb-clone-tag">参照现单</span>
          {clonePickerOptions.length > 1 && (
            <CustomSelect
              searchable
              searchPlaceholder="搜索单号、供应商或物料..."
              minTriggerWidth={240}
              maxTriggerWidth={340}
              menuMinWidth={360}
              options={clonePickerOptions}
              value=""
              onChange={(val) => {
                if (val) {
                  setCloneInput(val);
                  void handleCloneDoc(val);
                }
              }}
            />
          )}
          <input
            type="text"
            className="abap-diff-search"
            style={{ width: 150, paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
            placeholder={
              scenario === 'mat_extend' ? '物料号' : scenario === 'pr_create' ? '采购申请号' : '采购订单号'
            }
            value={cloneInput}
            onChange={(e) => setCloneInput(e.target.value.toUpperCase())}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && cloneInput.trim()) void handleCloneDoc();
            }}
          />
          <button
            type="button"
            className="abap-diff-btn sm"
            disabled={cloneLoading || !cloneInput.trim()}
            onClick={() => void handleCloneDoc()}
          >
            {cloneLoading ? '带入中...' : '一键带入'}
          </button>
          <button
            type="button"
            className="abap-diff-btn sm ghost"
            disabled={optsLoading}
            onClick={() => void loadMasterOptions(serverName)}
            title="从当前 SAP 重新拉取公司、工厂、采购组织、供应商、物料下拉选项"
          >
            {optsLoading ? '同步中...' : '刷新选项'}
          </button>
          {cloneNotice && <span className="abap-flow-toast">{cloneNotice}</span>}
        </div>
      )}

      {execError && <div className="abap-diff-error">{execError}</div>}

      {/* Scenario 1: PO Create Form */}
      {scenario === 'po_create' && (
        <div className="abap-sb-sections">
          <div className="abap-sb-card">
            <div className="abap-sb-card-head">
              <strong>抬头信息</strong>
              <span className="abap-detective-chip-mono">BAPI_PO_CREATE1</span>
            </div>
            <div className="abap-sb-form-grid">
              <PickOrInputField
                label="公司代码"
                value={poHeader.compCode}
                onChange={(v) => setPoHeader({ ...poHeader, compCode: v })}
                options={companyOpts}
              />
              <PickOrInputField
                label="凭证类型"
                value={poHeader.docType}
                onChange={(v) => setPoHeader({ ...poHeader, docType: v })}
                options={[
                  { value: 'NB', label: 'NB · 标准采购订单' },
                  { value: 'ZNB', label: 'ZNB · 自定义采购订单' },
                  { value: 'FO', label: 'FO · 框架订单' },
                  { value: 'UB', label: 'UB · 库存转储单' },
                ]}
              />
              <PickOrInputField
                label="供应商"
                value={poHeader.vendor}
                onChange={(v) => setPoHeader({ ...poHeader, vendor: v })}
                options={vendorOpts}
              />
              <PickOrInputField
                label="采购组织"
                value={poHeader.purchOrg}
                onChange={(v) => setPoHeader({ ...poHeader, purchOrg: v })}
                options={purchOrgOpts}
              />
              <PickOrInputField
                label="采购组"
                value={poHeader.purGroup}
                onChange={(v) => setPoHeader({ ...poHeader, purGroup: v })}
                options={purchGroupOpts}
              />
              <PickOrInputField
                label="币别"
                value={poHeader.currency}
                onChange={(v) => setPoHeader({ ...poHeader, currency: v })}
                options={[
                  { value: 'CNY', label: 'CNY · 人民币' },
                  { value: 'USD', label: 'USD · 美元' },
                  { value: 'EUR', label: 'EUR · 欧元' },
                ]}
              />
              <div className="abap-sb-field">
                <label className="abap-sb-label">凭证日期</label>
                <input
                  type="date"
                  className="abap-diff-search"
                  style={{ paddingLeft: 8 }}
                  value={poHeader.docDate}
                  onChange={(e) => setPoHeader({ ...poHeader, docDate: e.target.value })}
                />
              </div>
            </div>
          </div>

          <div className="abap-sb-card">
            <div className="abap-sb-card-head">
              <strong>采购行项目 ({poItems.length})</strong>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="abap-diff-btn sm ghost"
                  onClick={() => setExcelModalOpen(true)}
                >
                  粘贴 Excel 行
                </button>
                <button
                  type="button"
                  className="abap-diff-btn sm"
                  onClick={() => {
                    const last = poItems[poItems.length - 1];
                    setPoItems((prev) => [
                      ...prev,
                      {
                        id: nextRowId(),
                        itemNo: String((prev.length + 1) * 10).padStart(5, '0'),
                        material: last?.material ?? '',
                        plant: last?.plant ?? '',
                        stgeLoc: last?.stgeLoc ?? '',
                        quantity: last?.quantity ?? '10',
                        unit: last?.unit ?? 'EA',
                        netPrice: last?.netPrice ?? '100',
                      },
                    ]);
                  }}
                >
                  + 新增行
                </button>
              </div>
            </div>
            <div className="abap-sb-table-wrap">
              <table className="abap-sb-table">
                <thead>
                  <tr>
                    <th style={{ width: 68 }}>行号</th>
                    <th style={{ minWidth: 165 }}>物料</th>
                    <th style={{ width: 105 }}>工厂</th>
                    <th style={{ width: 92 }}>库位</th>
                    <th style={{ width: 88 }}>数量</th>
                    <th style={{ width: 72 }}>单位</th>
                    <th style={{ width: 96 }}>净价</th>
                    <th style={{ width: 66 }} />
                  </tr>
                </thead>
                <tbody>
                  {poItems.map((it, idx) => (
                    <tr key={it.id}>
                      <td>
                        <input
                          className="abap-sb-cell-inp mono"
                          value={it.itemNo}
                          onChange={(e) =>
                            setPoItems((p) => p.map((r) => (r.id === it.id ? { ...r, itemNo: e.target.value } : r)))
                          }
                        />
                      </td>
                      <td>
                        <input
                          className="abap-sb-cell-inp mono"
                          list="abap-sb-mat-list"
                          placeholder="物料号"
                          value={it.material}
                          onChange={(e) => {
                            const val = e.target.value.toUpperCase();
                            const found = masterOpts?.materials.find((m) => m.code === val);
                            setPoItems((p) =>
                              p.map((r) =>
                                r.id === it.id
                                  ? { ...r, material: val, ...(found?.unit ? { unit: found.unit } : {}) }
                                  : r,
                              ),
                            );
                          }}
                        />
                      </td>
                      <td>
                        <input
                          className="abap-sb-cell-inp mono"
                          list="abap-sb-plant-list"
                          placeholder="工厂"
                          value={it.plant}
                          onChange={(e) =>
                            setPoItems((p) =>
                              p.map((r) => (r.id === it.id ? { ...r, plant: e.target.value.toUpperCase() } : r)),
                            )
                          }
                        />
                      </td>
                      <td>
                        <input
                          className="abap-sb-cell-inp mono"
                          placeholder="库位"
                          value={it.stgeLoc}
                          onChange={(e) =>
                            setPoItems((p) =>
                              p.map((r) => (r.id === it.id ? { ...r, stgeLoc: e.target.value.toUpperCase() } : r)),
                            )
                          }
                        />
                      </td>
                      <td>
                        <input
                          className="abap-sb-cell-inp mono"
                          value={it.quantity}
                          onChange={(e) =>
                            setPoItems((p) => p.map((r) => (r.id === it.id ? { ...r, quantity: e.target.value } : r)))
                          }
                        />
                      </td>
                      <td>
                        <input
                          className="abap-sb-cell-inp mono"
                          value={it.unit}
                          onChange={(e) =>
                            setPoItems((p) =>
                              p.map((r) => (r.id === it.id ? { ...r, unit: e.target.value.toUpperCase() } : r)),
                            )
                          }
                        />
                      </td>
                      <td>
                        <input
                          className="abap-sb-cell-inp mono"
                          value={it.netPrice}
                          onChange={(e) =>
                            setPoItems((p) => p.map((r) => (r.id === it.id ? { ...r, netPrice: e.target.value } : r)))
                          }
                        />
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <button
                          type="button"
                          className="abap-diff-btn sm ghost"
                          title="复制本行"
                          onClick={() =>
                            setPoItems((p) => [
                              ...p.slice(0, idx + 1),
                              { ...it, id: nextRowId(), itemNo: String((p.length + 1) * 10).padStart(5, '0') },
                              ...p.slice(idx + 1),
                            ])
                          }
                        >
                          +
                        </button>
                        {poItems.length > 1 && (
                          <button
                            type="button"
                            className="abap-diff-btn sm ghost"
                            title="删除行"
                            onClick={() => setPoItems((p) => p.filter((r) => r.id !== it.id))}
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
          </div>
        </div>
      )}

      {/* Scenario 2: Goods Movement (MIGO) */}
      {scenario === 'goods_mvt' && (
        <div className="abap-sb-sections">
          <div className="abap-sb-card">
            <div className="abap-sb-card-head">
              <strong>移动抬头</strong>
              <span className="abap-detective-chip-mono">BAPI_GOODSMVT_CREATE</span>
            </div>
            <div className="abap-sb-form-grid">
              <div className="abap-sb-field">
                <label className="abap-sb-label">移动类型</label>
                <CustomSelect
                  fullWidth
                  menuMinWidth={210}
                  options={[
                    { value: '101', label: '101 · 采购订单收货' },
                    { value: '561', label: '561 · 期初库存入库' },
                    { value: '201', label: '201 · 成本中心领料' },
                    { value: '311', label: '311 · 厂内移库转储' },
                  ]}
                  value={migoHeader.moveType}
                  onChange={(v) =>
                    setMigoHeader({ ...migoHeader, moveType: v as SandboxMigoHeader['moveType'] })
                  }
                />
              </div>

              {migoHeader.moveType === '101' && (
                <div className="abap-sb-field">
                  <label className="abap-sb-label">参考采购订单</label>
                  <input
                    className="abap-diff-search"
                    style={{ paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
                    placeholder="PO 号"
                    value={migoHeader.refPo}
                    onChange={(e) => setMigoHeader({ ...migoHeader, refPo: e.target.value.toUpperCase() })}
                  />
                </div>
              )}

              {migoHeader.moveType === '201' && (
                <div className="abap-sb-field">
                  <label className="abap-sb-label">成本中心</label>
                  <input
                    className="abap-diff-search"
                    style={{ paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
                    placeholder="成本中心"
                    value={migoHeader.costCenter}
                    onChange={(e) => setMigoHeader({ ...migoHeader, costCenter: e.target.value.toUpperCase() })}
                  />
                </div>
              )}

              <div className="abap-sb-field">
                <label className="abap-sb-label">过账日期</label>
                <input
                  type="date"
                  className="abap-diff-search"
                  style={{ paddingLeft: 8 }}
                  value={migoHeader.pstngDate}
                  onChange={(e) => setMigoHeader({ ...migoHeader, pstngDate: e.target.value })}
                />
              </div>

              <div className="abap-sb-field">
                <label className="abap-sb-label">抬头文本</label>
                <input
                  className="abap-diff-search"
                  style={{ paddingLeft: 8 }}
                  value={migoHeader.headerTxt}
                  onChange={(e) => setMigoHeader({ ...migoHeader, headerTxt: e.target.value })}
                />
              </div>
            </div>
          </div>

          <div className="abap-sb-card">
            <div className="abap-sb-card-head">
              <strong>移动行项目 ({migoItems.length})</strong>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="abap-diff-btn sm ghost" onClick={() => setExcelModalOpen(true)}>
                  粘贴 Excel 行
                </button>
                <button
                  type="button"
                  className="abap-diff-btn sm"
                  onClick={() => {
                    const last = migoItems[migoItems.length - 1];
                    setMigoItems((p) => [
                      ...p,
                      {
                        id: nextRowId(),
                        material: last?.material ?? '',
                        plant: last?.plant ?? '',
                        stgeLoc: last?.stgeLoc ?? '',
                        quantity: '10',
                        unit: last?.unit ?? 'EA',
                        poItem: String((p.length + 1) * 10).padStart(5, '0'),
                        moveStloc: '',
                      },
                    ]);
                  }}
                >
                  + 新增行
                </button>
              </div>
            </div>
            <div className="abap-sb-table-wrap">
              <table className="abap-sb-table">
                <thead>
                  <tr>
                    <th style={{ minWidth: 165 }}>物料</th>
                    <th style={{ width: 105 }}>工厂</th>
                    <th style={{ width: 95 }}>库位</th>
                    <th style={{ width: 88 }}>数量</th>
                    <th style={{ width: 72 }}>单位</th>
                    {migoHeader.moveType === '101' && <th style={{ width: 80 }}>PO行号</th>}
                    {migoHeader.moveType === '311' && <th style={{ width: 95 }}>目标库位</th>}
                    <th style={{ width: 42 }} />
                  </tr>
                </thead>
                <tbody>
                  {migoItems.map((it) => (
                    <tr key={it.id}>
                      <td>
                        <input
                          className="abap-sb-cell-inp mono"
                          list="abap-sb-mat-list"
                          placeholder="物料号"
                          value={it.material}
                          onChange={(e) =>
                            setMigoItems((p) =>
                              p.map((r) => (r.id === it.id ? { ...r, material: e.target.value.toUpperCase() } : r)),
                            )
                          }
                        />
                      </td>
                      <td>
                        <input
                          className="abap-sb-cell-inp mono"
                          list="abap-sb-plant-list"
                          value={it.plant}
                          onChange={(e) =>
                            setMigoItems((p) =>
                              p.map((r) => (r.id === it.id ? { ...r, plant: e.target.value.toUpperCase() } : r)),
                            )
                          }
                        />
                      </td>
                      <td>
                        <input
                          className="abap-sb-cell-inp mono"
                          value={it.stgeLoc}
                          onChange={(e) =>
                            setMigoItems((p) =>
                              p.map((r) => (r.id === it.id ? { ...r, stgeLoc: e.target.value.toUpperCase() } : r)),
                            )
                          }
                        />
                      </td>
                      <td>
                        <input
                          className="abap-sb-cell-inp mono"
                          value={it.quantity}
                          onChange={(e) =>
                            setMigoItems((p) => p.map((r) => (r.id === it.id ? { ...r, quantity: e.target.value } : r)))
                          }
                        />
                      </td>
                      <td>
                        <input
                          className="abap-sb-cell-inp mono"
                          value={it.unit}
                          onChange={(e) =>
                            setMigoItems((p) =>
                              p.map((r) => (r.id === it.id ? { ...r, unit: e.target.value.toUpperCase() } : r)),
                            )
                          }
                        />
                      </td>
                      {migoHeader.moveType === '101' && (
                        <td>
                          <input
                            className="abap-sb-cell-inp mono"
                            value={it.poItem}
                            onChange={(e) =>
                              setMigoItems((p) => p.map((r) => (r.id === it.id ? { ...r, poItem: e.target.value } : r)))
                            }
                          />
                        </td>
                      )}
                      {migoHeader.moveType === '311' && (
                        <td>
                          <input
                            className="abap-sb-cell-inp mono"
                            value={it.moveStloc}
                            onChange={(e) =>
                              setMigoItems((p) =>
                                p.map((r) => (r.id === it.id ? { ...r, moveStloc: e.target.value.toUpperCase() } : r)),
                              )
                            }
                          />
                        </td>
                      )}
                      <td>
                        {migoItems.length > 1 && (
                          <button
                            type="button"
                            className="abap-diff-btn sm ghost"
                            onClick={() => setMigoItems((p) => p.filter((r) => r.id !== it.id))}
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
          </div>
        </div>
      )}

      {/* Scenario 3: PR Create */}
      {scenario === 'pr_create' && (
        <div className="abap-sb-sections">
          <div className="abap-sb-card">
            <div className="abap-sb-card-head">
              <strong>申请抬头与行项目 ({prItems.length})</strong>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <span className="abap-detective-chip-mono">BAPI_PR_CREATE</span>
                <button type="button" className="abap-diff-btn sm ghost" onClick={() => setExcelModalOpen(true)}>
                  粘贴 Excel 行
                </button>
                <button
                  type="button"
                  className="abap-diff-btn sm"
                  onClick={() => {
                    const last = prItems[prItems.length - 1];
                    setPrItems((p) => [
                      ...p,
                      {
                        id: nextRowId(),
                        itemNo: String((p.length + 1) * 10).padStart(5, '0'),
                        material: last?.material ?? '',
                        plant: last?.plant ?? '',
                        purGroup: last?.purGroup ?? '',
                        quantity: '10',
                        unit: last?.unit ?? 'EA',
                        delivDate: todayStr(),
                        price: '100',
                      },
                    ]);
                  }}
                >
                  + 新增行
                </button>
              </div>
            </div>
            <div className="abap-sb-form-grid" style={{ marginBottom: 8 }}>
              <PickOrInputField
                label="申请类型"
                value={prHeader.docType}
                onChange={(v) => setPrHeader({ ...prHeader, docType: v })}
                options={[
                  { value: 'NB', label: 'NB · 标准采购申请' },
                  { value: 'ZNB', label: 'ZNB · 自定义采购申请' },
                ]}
              />
              <div className="abap-sb-field">
                <label className="abap-sb-label">抬头备注</label>
                <input
                  className="abap-diff-search"
                  style={{ paddingLeft: 8 }}
                  value={prHeader.headerNote}
                  onChange={(e) => setPrHeader({ ...prHeader, headerNote: e.target.value })}
                />
              </div>
            </div>
            <div className="abap-sb-table-wrap">
              <table className="abap-sb-table">
                <thead>
                  <tr>
                    <th style={{ width: 68 }}>行号</th>
                    <th style={{ minWidth: 165 }}>物料</th>
                    <th style={{ width: 98 }}>工厂</th>
                    <th style={{ width: 88 }}>采购组</th>
                    <th style={{ width: 82 }}>数量</th>
                    <th style={{ width: 68 }}>单位</th>
                    <th style={{ width: 122 }}>交货日期</th>
                    <th style={{ width: 84 }}>评估价</th>
                    <th style={{ width: 42 }} />
                  </tr>
                </thead>
                <tbody>
                  {prItems.map((it) => (
                    <tr key={it.id}>
                      <td>
                        <input
                          className="abap-sb-cell-inp mono"
                          value={it.itemNo}
                          onChange={(e) =>
                            setPrItems((p) => p.map((r) => (r.id === it.id ? { ...r, itemNo: e.target.value } : r)))
                          }
                        />
                      </td>
                      <td>
                        <input
                          className="abap-sb-cell-inp mono"
                          list="abap-sb-mat-list"
                          value={it.material}
                          onChange={(e) =>
                            setPrItems((p) =>
                              p.map((r) => (r.id === it.id ? { ...r, material: e.target.value.toUpperCase() } : r)),
                            )
                          }
                        />
                      </td>
                      <td>
                        <input
                          className="abap-sb-cell-inp mono"
                          list="abap-sb-plant-list"
                          value={it.plant}
                          onChange={(e) =>
                            setPrItems((p) =>
                              p.map((r) => (r.id === it.id ? { ...r, plant: e.target.value.toUpperCase() } : r)),
                            )
                          }
                        />
                      </td>
                      <td>
                        <input
                          className="abap-sb-cell-inp mono"
                          value={it.purGroup}
                          onChange={(e) =>
                            setPrItems((p) =>
                              p.map((r) => (r.id === it.id ? { ...r, purGroup: e.target.value.toUpperCase() } : r)),
                            )
                          }
                        />
                      </td>
                      <td>
                        <input
                          className="abap-sb-cell-inp mono"
                          value={it.quantity}
                          onChange={(e) =>
                            setPrItems((p) => p.map((r) => (r.id === it.id ? { ...r, quantity: e.target.value } : r)))
                          }
                        />
                      </td>
                      <td>
                        <input
                          className="abap-sb-cell-inp mono"
                          value={it.unit}
                          onChange={(e) =>
                            setPrItems((p) =>
                              p.map((r) => (r.id === it.id ? { ...r, unit: e.target.value.toUpperCase() } : r)),
                            )
                          }
                        />
                      </td>
                      <td>
                        <input
                          type="date"
                          className="abap-sb-cell-inp"
                          value={it.delivDate}
                          onChange={(e) =>
                            setPrItems((p) => p.map((r) => (r.id === it.id ? { ...r, delivDate: e.target.value } : r)))
                          }
                        />
                      </td>
                      <td>
                        <input
                          className="abap-sb-cell-inp mono"
                          value={it.price}
                          onChange={(e) =>
                            setPrItems((p) => p.map((r) => (r.id === it.id ? { ...r, price: e.target.value } : r)))
                          }
                        />
                      </td>
                      <td>
                        {prItems.length > 1 && (
                          <button
                            type="button"
                            className="abap-diff-btn sm ghost"
                            onClick={() => setPrItems((p) => p.filter((r) => r.id !== it.id))}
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
          </div>
        </div>
      )}

      {/* Scenario 4: Material Master Save/Extend */}
      {scenario === 'mat_extend' && (
        <div className="abap-sb-card">
          <div className="abap-sb-card-head">
            <strong>物料主数据视图</strong>
            <span className="abap-detective-chip-mono">BAPI_MATERIAL_SAVEDATA</span>
          </div>
          <div className="abap-sb-form-grid">
            <PickOrInputField
              label="物料号"
              value={matForm.material}
              onChange={(v) => setMatForm({ ...matForm, material: v })}
              options={materialOpts}
            />
            <div className="abap-sb-field">
              <label className="abap-sb-label">物料中文描述</label>
              <input
                className="abap-diff-search"
                style={{ paddingLeft: 8 }}
                value={matForm.description}
                onChange={(e) => setMatForm({ ...matForm, description: e.target.value })}
              />
            </div>
            <PickOrInputField
              label="物料类型"
              value={matForm.matlType}
              onChange={(v) => setMatForm({ ...matForm, matlType: v })}
              options={[
                { value: 'ROH', label: 'ROH · 原材料' },
                { value: 'FERT', label: 'FERT · 产成品' },
                { value: 'HALB', label: 'HALB · 半成品' },
                { value: 'HAWA', label: 'HAWA · 贸易商品' },
                { value: 'ERSA', label: 'ERSA · 备品备件' },
              ]}
            />
            <PickOrInputField
              label="行业领域"
              value={matForm.indSector}
              onChange={(v) => setMatForm({ ...matForm, indSector: v })}
              options={[
                { value: 'M', label: 'M · 机械工程' },
                { value: 'C', label: 'C · 化工行业' },
                { value: '1', label: '1 · 零售业' },
              ]}
            />
            <div className="abap-sb-field">
              <label className="abap-sb-label">基本单位</label>
              <input
                className="abap-diff-search"
                style={{ paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
                value={matForm.baseUom}
                onChange={(e) => setMatForm({ ...matForm, baseUom: e.target.value.toUpperCase() })}
              />
            </div>
            <div className="abap-sb-field">
              <label className="abap-sb-label">物料组</label>
              <input
                className="abap-diff-search"
                style={{ paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
                value={matForm.matlGroup}
                onChange={(e) => setMatForm({ ...matForm, matlGroup: e.target.value.toUpperCase() })}
              />
            </div>
            <PickOrInputField
              label="目标工厂"
              value={matForm.plant}
              onChange={(v) => setMatForm({ ...matForm, plant: v })}
              options={plantOpts}
            />
            <div className="abap-sb-field">
              <label className="abap-sb-label">库存地点</label>
              <input
                className="abap-diff-search"
                style={{ paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
                value={matForm.stgeLoc}
                onChange={(e) => setMatForm({ ...matForm, stgeLoc: e.target.value.toUpperCase() })}
              />
            </div>
            <PickOrInputField
              label="MRP 类型"
              value={matForm.mrpType}
              onChange={(v) => setMatForm({ ...matForm, mrpType: v })}
              options={[
                { value: 'PD', label: 'PD · MRP' },
                { value: 'ND', label: 'ND · 无计划' },
                { value: 'VB', label: 'VB · 手工重订货点' },
              ]}
            />
            <PickOrInputField
              label="采购组"
              value={matForm.purGroup}
              onChange={(v) => setMatForm({ ...matForm, purGroup: v })}
              options={purchGroupOpts}
            />
          </div>
        </div>
      )}

      {/* Scenario 5: Power-User Custom BAPI / RFC */}
      {scenario === 'custom' && (
        <div className="abap-sb-card">
          <div className="abap-sb-card-head">
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flex: 1 }}>
              <input
                className="abap-diff-search"
                style={{ maxWidth: 260, paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
                placeholder="BAPI 或 Z* RFC 函数名"
                value={customFn}
                onChange={(e) => setCustomFn(e.target.value.toUpperCase())}
              />
              <button
                type="button"
                className="abap-diff-btn sm"
                disabled={customMetaLoading}
                onClick={() => void handleDescribeCustomFn()}
              >
                {customMetaLoading ? '解析中...' : '解析参数'}
              </button>
              {customMeta && (
                <span style={{ fontSize: 11.5, color: 'var(--abap-text-2)' }}>
                  {customMeta.description || ''} ({customMeta.params.length} 参数)
                </span>
              )}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <label className="abap-sb-label">主入参 JSON</label>
              <textarea
                rows={7}
                className="abap-flow-textarea"
                value={customParamsJson}
                onChange={(e) => setCustomParamsJson(e.target.value)}
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <label className="abap-sb-label">表参名称</label>
                <input
                  className="abap-diff-search"
                  style={{ width: 120, paddingLeft: 7, fontFamily: 'var(--abap-mono)' }}
                  value={customTableParam}
                  onChange={(e) => setCustomTableParam(e.target.value.toUpperCase())}
                />
              </div>
              <textarea
                rows={7}
                className="abap-flow-textarea"
                placeholder="首行为字段名，支持 Excel 粘贴"
                value={customTablePaste}
                onChange={(e) => setCustomTablePaste(e.target.value)}
              />
            </div>
          </div>
        </div>
      )}

      {/* Native HTML datalist suggestions for fast inline table editing */}
      <datalist id="abap-sb-mat-list">
        {(masterOpts?.materials ?? []).map((m) => (
          <option key={m.code} value={m.code}>
            {m.name}
          </option>
        ))}
      </datalist>
      <datalist id="abap-sb-plant-list">
        {(masterOpts?.plants ?? []).map((p) => (
          <option key={p.code} value={p.code}>
            {p.name}
          </option>
        ))}
      </datalist>

      {/* Optional Auto-Compiled BAPI Payload Preview */}
      {showPayloadPreview && compiledCall && scenario !== 'custom' && (
        <div className="abap-sb-card">
          <div className="abap-sb-card-head">
            <strong>自动生成的 BAPI 报文 ({compiledCall.functionName})</strong>
            <button
              type="button"
              className="abap-diff-btn sm ghost"
              onClick={() => setShowPayloadPreview(false)}
            >
              收起
            </button>
          </div>
          <pre className="abap-sb-preview-pre">
            {JSON.stringify({ params: compiledCall.params, tables: compiledCall.tables }, null, 2)}
          </pre>
        </div>
      )}

      {/* Execution Ledger */}
      <div className="abap-sb-card">
        <div className="abap-sb-card-head">
          <strong>造数台账 ({ledger.length})</strong>
          {ledger.length > 0 && (
            <button
              type="button"
              className="abap-diff-btn sm ghost"
              onClick={() =>
                downloadCsvFile(
                  `sap_sandbox_${serverName}.csv`,
                  rowsToCsvWithBom(
                    [
                      { name: 'executedAt', label: '时间' },
                      { name: 'scenarioLabel', label: '业务场景' },
                      { name: 'functionName', label: 'BAPI' },
                      { name: 'testRun', label: '模式' },
                      { name: 'success', label: '状态' },
                      { name: 'createdDoc', label: '生成单号' },
                      { name: 'summary', label: '返回消息' },
                    ],
                    ledger.map((r) => ({
                      ...r,
                      testRun: r.testRun ? '模拟校验' : '正式造数',
                      success: r.success ? '成功' : '失败',
                      createdDoc: r.createdDoc ? `${r.createdDoc.docType} ${r.createdDoc.docNumber}` : '',
                    })),
                  ),
                )
              }
            >
              导出 CSV
            </button>
          )}
        </div>

        {ledger.length === 0 ? (
          <div className="abap-detective-empty-box">暂无执行记录</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {ledger.map((rec) => (
              <div key={rec.id} className="abap-sb-ledger-row">
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span className={`abap-tr-pill ${rec.success ? 'ok' : 'fail'}`}>
                    {rec.success ? '成功' : '失败'}
                  </span>
                  <span className="abap-detective-chip-mono">
                    {rec.testRun ? '模拟校验' : '正式'}
                  </span>
                  <strong style={{ fontSize: 12 }}>{rec.scenarioLabel}</strong>
                  <span style={{ fontSize: 11, color: 'var(--abap-text-3)', fontFamily: 'var(--abap-mono)' }}>
                    {rec.durationMs}ms
                  </span>
                  {rec.createdDoc && onOpenPanorama && (
                    <button
                      type="button"
                      className="abap-diff-btn sm primary"
                      style={{ marginLeft: 'auto' }}
                      onClick={() => onOpenPanorama(rec.createdDoc!.docType, rec.createdDoc!.docNumber)}
                    >
                      单据全景 {rec.createdDoc.docNumber}
                    </button>
                  )}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--abap-text-2)' }}>{rec.summary}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Excel Paste Modal */}
      {excelModalOpen && (
        <div className="abap-flow-modal-backdrop" onClick={() => setExcelModalOpen(false)}>
          <div className="abap-flow-modal" onClick={(e) => e.stopPropagation()}>
            <div className="abap-flow-drawer-head">
              <strong style={{ fontSize: 13 }}>从 Excel 批量粘贴行项目</strong>
              <button
                type="button"
                className="abap-diff-btn sm ghost"
                onClick={() => setExcelModalOpen(false)}
              >
                ✕
              </button>
            </div>
            <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <textarea
                rows={10}
                className="abap-flow-textarea"
                placeholder={'首行支持中文或英文列名（如：物料\t工厂\t数量\t单位\t净价）'}
                value={excelPasteText}
                onChange={(e) => setExcelPasteText(e.target.value)}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="abap-diff-btn sm ghost"
                  onClick={() => setExcelModalOpen(false)}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="abap-diff-btn sm primary"
                  disabled={!excelPasteText.trim()}
                  onClick={handleApplyExcelPaste}
                >
                  导入行项目
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
