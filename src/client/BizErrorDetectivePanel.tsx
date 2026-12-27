import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { parseSapErrorInput } from '../shared/sap-error-detective-helpers.ts';
import type {
  SapDiagContextOptions,
  SapDocPanoramaType,
  SapErrorDetectiveResult,
  SavedPanoramaFavorite,
} from '../shared/types.ts';
import { abapDiffApi } from './api.ts';
import {
  buildDetectiveAiPrompt,
  COMMON_SAP_ERROR_PRESETS,
  DETECTIVE_DEMO_CASES,
} from './biz-detective-samples.ts';
import { CustomSelect, type CustomSelectOption } from './CustomSelect.tsx';

interface BizErrorDetectivePanelProps {
  serverName: string;
  savedPanoramas?: SavedPanoramaFavorite[];
  initialMessage?: string | null;
  onConsumeInitialMessage?: () => void;
  onOpenTable: (tableName: string, whereClause?: string) => void;
  onOpenPanorama: (docType: SapDocPanoramaType, docNumber: string, companyCode?: string) => void;
  onCopyPrompt?: (text: string, label: string) => void;
}

const CONFIDENCE_LABEL: Record<'high' | 'medium' | 'low', string> = {
  high: '高置信度',
  medium: '中置信度',
  low: '初步线索',
};

const EVIDENCE_KIND_LABEL: Record<string, string> = {
  t100: 'T100',
  code: '源码',
  table: '配置/业务表',
  period: '账期',
  dump: 'ST22',
  job: 'SM37',
  master: '主数据',
};

const MANUAL_DOC_SENTINEL = '__manual_doc__';

export const BizErrorDetectivePanel: React.FC<BizErrorDetectivePanelProps> = ({
  serverName,
  savedPanoramas = [],
  initialMessage,
  onConsumeInitialMessage,
  onOpenTable,
  onOpenPanorama,
  onCopyPrompt,
}) => {
  const [messageInput, setMessageInput] = useState('');
  const [selectedPresetKey, setSelectedPresetKey] = useState('');
  const [docNumber, setDocNumber] = useState('');
  const [manualDocMode, setManualDocMode] = useState(false);
  const [companyCode, setCompanyCode] = useState('');
  const [plant, setPlant] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SapErrorDetectiveResult | null>(() =>
    DETECTIVE_DEMO_CASES[0].build(serverName),
  );
  const [activeCodeIdx, setActiveCodeIdx] = useState(0);

  const [ctxOptions, setCtxOptions] = useState<SapDiagContextOptions | null>(null);
  const [ctxLoading, setCtxLoading] = useState(false);

  const loadDiagContext = useCallback(async (srv: string) => {
    if (!srv) {
      setCtxOptions(null);
      return;
    }
    setCtxLoading(true);
    try {
      const data = await abapDiffApi.getSapDiagContext(srv);
      setCtxOptions(data);
    } catch {
      // Keep UI responsive even when SAP is offline / VPN disconnected
      setCtxOptions(null);
    } finally {
      setCtxLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDiagContext(serverName);
  }, [loadDiagContext, serverName]);

  useEffect(() => {
    if (!initialMessage || !initialMessage.trim()) return;
    const clean = initialMessage.trim();
    setMessageInput(clean);
    setSelectedPresetKey('');
    onConsumeInitialMessage?.();
  }, [initialMessage, onConsumeInitialMessage]);

  const liveParsed = useMemo(() => parseSapErrorInput(messageInput), [messageInput]);

  const executeDiagnosis = useCallback(
    async (override?: {
      messageInput?: string;
      docNumber?: string;
      companyCode?: string;
      plant?: string;
    }) => {
      const cleanMsg = (override?.messageInput ?? messageInput).trim();
      if (!cleanMsg || !serverName) return;
      const effDoc = (override?.docNumber ?? docNumber).trim();
      const effBukrs = (override?.companyCode ?? companyCode).trim().toUpperCase();
      const effPlant = (override?.plant ?? plant).trim().toUpperCase();
      setLoading(true);
      setError(null);
      setActiveCodeIdx(0);
      try {
        const res = await abapDiffApi.investigateSapError({
          serverName,
          messageInput: cleanMsg,
          docNumber: effDoc || undefined,
          companyCode: effBukrs || undefined,
          plant: effPlant || undefined,
        });
        setResult(res);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    },
    [companyCode, docNumber, messageInput, plant, serverName],
  );

  // Unified searchable error picker: live ST22 Dumps + live failed SM37 Jobs + live Z* T100 + common SAP errors
  const { errorPickerOptions, errorPayloadMap } = useMemo(() => {
    const opts: CustomSelectOption[] = [];
    const map = new Map<string, string>();

    if (ctxOptions?.recentDumps?.length) {
      for (const d of ctxOptions.recentDumps) {
        const key = `dump:${d.id}`;
        const queryText = d.program ? `${d.error} ${d.program}` : d.error;
        map.set(key, queryText);
        opts.push({
          value: key,
          label: d.program ? `${d.error} · ${d.program}` : d.error,
          badge: 'ST22',
          dotColor: '#dc2626',
          description: [d.user, d.date, d.time].filter(Boolean).join(' ') || '近期系统 Dump',
        });
      }
    }

    if (ctxOptions?.recentFailedJobs?.length) {
      for (const j of ctxOptions.recentFailedJobs) {
        const key = `job:${j.name}:${j.count}`;
        const queryText = j.program ? `${j.name} ${j.program}` : j.name;
        map.set(key, queryText);
        opts.push({
          value: key,
          label: j.program ? `${j.name} · ${j.program}` : j.name,
          badge: 'SM37',
          dotColor: '#d97706',
          description: [j.user, j.started].filter(Boolean).join(' ') || '中止作业',
        });
      }
    }

    if (ctxOptions?.customMessages?.length) {
      for (const m of ctxOptions.customMessages) {
        const key = `zmsg:${m.arbgb}:${m.msgnr}`;
        const queryText = `${m.arbgb} ${m.msgnr}${m.text ? ` ${m.text}` : ''}`;
        map.set(key, queryText);
        opts.push({
          value: key,
          label: `${m.arbgb} ${m.msgnr}${m.text ? ` · ${m.text}` : ''}`,
          badge: 'Z消息',
          dotColor: '#2563eb',
        });
      }
    }

    for (const preset of COMMON_SAP_ERROR_PRESETS) {
      const key = `std:${preset.code}`;
      map.set(key, preset.messageText);
      opts.push({
        value: key,
        label: `${preset.code} · ${preset.title}`,
        badge: preset.module,
      });
    }

    return { errorPickerOptions: opts, errorPayloadMap: map };
  }, [ctxOptions]);

  // Company code options (T001 live + current selected fallback)
  const companyOptions = useMemo<CustomSelectOption[]>(() => {
    const list: CustomSelectOption[] = [{ value: '', label: '公司: 全部' }];
    const seen = new Set<string>(['']);
    if (companyCode && !seen.has(companyCode)) {
      const found = ctxOptions?.companies.find((c) => c.code === companyCode);
      seen.add(companyCode);
      list.push({
        value: companyCode,
        label: found?.name ? `${companyCode} · ${found.name}` : `公司: ${companyCode}`,
      });
    }
    for (const c of ctxOptions?.companies ?? []) {
      if (seen.has(c.code)) continue;
      seen.add(c.code);
      list.push({
        value: c.code,
        label: c.name ? `${c.code} · ${c.name}` : c.code,
      });
    }
    return list;
  }, [companyCode, ctxOptions]);

  // Plant options (T001W live + current selected fallback)
  const plantOptions = useMemo<CustomSelectOption[]>(() => {
    const list: CustomSelectOption[] = [{ value: '', label: '工厂: 全部' }];
    const seen = new Set<string>(['']);
    if (plant && !seen.has(plant)) {
      const found = ctxOptions?.plants.find((p) => p.code === plant);
      seen.add(plant);
      list.push({
        value: plant,
        label: found?.name ? `${plant} · ${found.name}` : `工厂: ${plant}`,
      });
    }
    for (const p of ctxOptions?.plants ?? []) {
      if (seen.has(p.code)) continue;
      seen.add(p.code);
      list.push({
        value: p.code,
        label: p.name ? `${p.code} · ${p.name}` : p.code,
      });
    }
    return list;
  }, [ctxOptions, plant]);

  // Document picker options (linked to Panorama favorites + optional manual input)
  const docOptions = useMemo<CustomSelectOption[]>(() => {
    const list: CustomSelectOption[] = [{ value: '', label: '单据: 不限' }];
    const seen = new Set<string>(['']);
    for (const fav of savedPanoramas) {
      const num = fav.docNumber.trim();
      if (!num || seen.has(num)) continue;
      seen.add(num);
      list.push({
        value: num,
        label: fav.label || `${fav.docType} ${num}`,
        badge: fav.docType,
        description: [num, fav.companyCode].filter(Boolean).join(' · '),
      });
    }
    if (docNumber && !seen.has(docNumber) && !manualDocMode) {
      list.push({ value: docNumber, label: `单据: ${docNumber}` });
    }
    list.push({
      value: MANUAL_DOC_SENTINEL,
      label: '+ 手动输入单号...',
    });
    return list;
  }, [docNumber, manualDocMode, savedPanoramas]);

  const handleSelectErrorPreset = (key: string) => {
    setSelectedPresetKey(key);
    const text = errorPayloadMap.get(key);
    if (!text) return;
    setMessageInput(text);
    void executeDiagnosis({ messageInput: text });
  };

  const handleSelectDoc = (val: string) => {
    if (val === MANUAL_DOC_SENTINEL) {
      setManualDocMode(true);
      return;
    }
    setManualDocMode(false);
    setDocNumber(val);
    const fav = savedPanoramas.find((p) => p.docNumber.trim() === val);
    if (fav?.companyCode && !companyCode) {
      setCompanyCode(fav.companyCode.toUpperCase());
    }
  };

  const handleLoadDemo = (caseId: string) => {
    const found = DETECTIVE_DEMO_CASES.find((c) => c.id === caseId);
    if (!found) return;
    const demo = found.build(serverName);
    setSelectedPresetKey('');
    setMessageInput(demo.input.messageInput);
    setDocNumber(demo.input.docNumber ?? '');
    setManualDocMode(false);
    setCompanyCode(demo.input.companyCode ?? '');
    setPlant(demo.input.plant ?? '');
    setError(null);
    setActiveCodeIdx(0);
    setResult(demo);
  };

  const activeCodeHit = result?.codeHits[activeCodeIdx] ?? result?.codeHits[0] ?? null;
  const liveAlertCount =
    (ctxOptions?.recentDumps.length ?? 0) + (ctxOptions?.recentFailedJobs.length ?? 0);

  return (
    <div className="abap-detective-wrap">
      {/* Row 1: Pick-First Error Selector + Smart Paste Input + Primary Action */}
      <div className="abap-detective-inputbar">
        <CustomSelect
          searchable
          searchPlaceholder="搜索消息号、症状、Dump 或作业..."
          placeholder={
            liveAlertCount > 0 ? `选择报错 / 近期异常 (${liveAlertCount})` : '选择常见报错 / 近期异常'
          }
          minTriggerWidth={220}
          maxTriggerWidth={290}
          menuMinWidth={400}
          options={errorPickerOptions}
          value={selectedPresetKey}
          onChange={handleSelectErrorPreset}
          title="从近期 ST22/SM37 异常、Z* 消息或高频标准报错中直接点选"
        />

        <div className="abap-detective-main-input">
          <input
            type="text"
            className="abap-diff-search"
            style={{ flex: 1, minWidth: 200, paddingLeft: 10 }}
            placeholder="或粘贴 SAP 报错原文（自动提取消息号 / 单号）"
            value={messageInput}
            onChange={(e) => {
              setMessageInput(e.target.value);
              setSelectedPresetKey('');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && messageInput.trim() && !loading) {
                void executeDiagnosis();
              }
            }}
          />
          {liveParsed.arbgb && liveParsed.msgnr && (
            <span className="abap-detective-parsed-pill">
              {liveParsed.arbgb} {liveParsed.msgnr}
            </span>
          )}
          {messageInput && (
            <button
              type="button"
              className="abap-detective-clear-btn"
              title="清空输入"
              onClick={() => {
                setMessageInput('');
                setSelectedPresetKey('');
              }}
            >
              ✕
            </button>
          )}
        </div>

        <button
          type="button"
          className="abap-diff-btn sm primary"
          disabled={loading || !messageInput.trim() || !serverName}
          onClick={() => void executeDiagnosis()}
        >
          {loading ? '诊断中...' : '开始诊断'}
        </button>
      </div>

      {/* Row 2: Pick-Only Scope Filters (T001 / T001W / Favorite Docs) + Demo Cases */}
      <div className="abap-detective-filterbar">
        <CustomSelect
          searchable
          searchPlaceholder="搜索公司代码或名称..."
          minTriggerWidth={132}
          maxTriggerWidth={210}
          menuMinWidth={240}
          options={companyOptions}
          value={companyCode}
          onChange={(val) => setCompanyCode(val)}
          title="限定公司代码（来自 T001）"
        />

        <CustomSelect
          searchable
          searchPlaceholder="搜索工厂代码或名称..."
          minTriggerWidth={124}
          maxTriggerWidth={210}
          menuMinWidth={240}
          options={plantOptions}
          value={plant}
          onChange={(val) => setPlant(val)}
          title="限定工厂（来自 T001W）"
        />

        {manualDocMode ? (
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <input
              type="text"
              className="abap-diff-search"
              style={{ width: 142, paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
              placeholder="输入单号..."
              value={docNumber}
              onChange={(e) => setDocNumber(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && messageInput.trim() && !loading) {
                  void executeDiagnosis();
                }
              }}
              autoFocus
            />
            <button
              type="button"
              className="abap-diff-btn sm ghost"
              onClick={() => {
                setManualDocMode(false);
                if (!docNumber.trim()) setDocNumber('');
              }}
            >
              ✕
            </button>
          </div>
        ) : (
          <CustomSelect
            searchable
            searchPlaceholder="搜索收藏单据..."
            minTriggerWidth={136}
            maxTriggerWidth={220}
            menuMinWidth={260}
            options={docOptions}
            value={docNumber}
            onChange={handleSelectDoc}
            title="关联单据（联动单据全景收藏夹）"
          />
        )}

        <button
          type="button"
          className="abap-diff-btn sm ghost"
          disabled={ctxLoading || !serverName}
          onClick={() => void loadDiagContext(serverName)}
          title="刷新当前 SAP 系统的公司、工厂、近期 ST22/SM37 及 Z* 消息列表"
        >
          {ctxLoading ? '同步中...' : '刷新选项'}
        </button>

        <div className="abap-detective-demo-group">
          <span style={{ fontSize: 11, color: 'var(--abap-text-3)', flexShrink: 0 }}>示例:</span>
          {DETECTIVE_DEMO_CASES.map((item) => {
            const isActive =
              Boolean(result?.isDemo) &&
              result?.input.messageInput === item.build(serverName).input.messageInput;
            return (
              <button
                key={item.id}
                type="button"
                className={`abap-biz-preset-chip ${isActive ? 'active' : ''}`}
                onClick={() => handleLoadDemo(item.id)}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div
          className="abap-biz-guard-banner"
          style={{ borderColor: 'rgba(220,38,38,0.35)', color: 'var(--abap-err, #dc2626)' }}
        >
          {error}
        </div>
      )}

      {/* Main Results */}
      {result ? (
        <div className="abap-detective-body">
          {/* 4-Track Step Strip */}
          {result.stepsLog.length > 0 && (
            <div className="abap-detective-steps">
              {result.stepsLog.map((st, idx) => (
                <div key={`${st.step}-${idx}`} className={`abap-detective-step ${st.status}`}>
                  <span
                    className={`abap-biz-dot ${st.status === 'ok' ? 'ok' : st.status === 'warn' ? 'warn' : 'info'}`}
                  />
                  <span className="abap-detective-step-name">{st.step}</span>
                  <span className="abap-detective-step-summary">{st.summary}</span>
                  <span className="abap-detective-step-ms">{st.durationMs}ms</span>
                </div>
              ))}
            </div>
          )}

          {/* Verdict Card */}
          <div className={`abap-detective-verdict sev-${result.verdict.severity}`}>
            <div className="abap-detective-verdict-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', minWidth: 0 }}>
                <span className={`abap-detective-badge sev-${result.verdict.severity}`}>
                  {CONFIDENCE_LABEL[result.verdict.confidence]}
                </span>
                {result.isDemo && <span className="abap-detective-badge demo">演示数据</span>}
                <strong className="abap-detective-headline">{result.verdict.headline}</strong>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0, flexWrap: 'wrap' }}>
                {result.verdict.actionTable && (
                  <button
                    type="button"
                    className="abap-diff-btn sm"
                    onClick={() => onOpenTable(result.verdict.actionTable!, result.verdict.actionWhere)}
                  >
                    查表 {result.verdict.actionTable}
                  </button>
                )}
                {result.verdict.actionDocType && result.verdict.actionDocNumber && (
                  <button
                    type="button"
                    className="abap-diff-btn sm"
                    onClick={() =>
                      onOpenPanorama(
                        result.verdict.actionDocType!,
                        result.verdict.actionDocNumber!,
                        result.input.companyCode,
                      )
                    }
                  >
                    单据全景 {result.verdict.actionDocNumber}
                  </button>
                )}
                {onCopyPrompt && (
                  <button
                    type="button"
                    className="abap-diff-btn sm primary"
                    onClick={() =>
                      onCopyPrompt(buildDetectiveAiPrompt(result), '异常诊断指令')
                    }
                  >
                    复制 AI 指令
                  </button>
                )}
              </div>
            </div>

            <div className="abap-detective-verdict-rows">
              <div className="abap-detective-verdict-row">
                <span className="abap-detective-row-k">根因</span>
                <span className="abap-detective-row-v">{result.verdict.rootCause}</span>
              </div>
              <div className="abap-detective-verdict-row">
                <span className="abap-detective-row-k">建议</span>
                <span className="abap-detective-row-v">{result.verdict.suggestedFix}</span>
              </div>
            </div>
          </div>

          {/* 2-Column Evidence Grid */}
          <div className="abap-detective-grid">
            {/* Left: Source Code Throw Site */}
            <div className="abap-detective-pane">
              <div className="abap-detective-pane-head">
                <span className="abap-detective-pane-title">抛错源码现场</span>
                {result.codeHits.length > 1 && (
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {result.codeHits.map((hit, idx) => (
                      <button
                        key={`${hit.objectName}-${idx}`}
                        type="button"
                        className={`abap-biz-preset-chip ${idx === activeCodeIdx ? 'active' : ''}`}
                        onClick={() => setActiveCodeIdx(idx)}
                      >
                        {hit.objectName}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {activeCodeHit ? (
                <div className="abap-detective-code-card">
                  <div className="abap-detective-code-meta">
                    <strong style={{ fontFamily: 'var(--abap-mono)' }}>{activeCodeHit.objectName}</strong>
                    <span className="abap-detective-chip-mono">{activeCodeHit.objectType}</span>
                    {activeCodeHit.highlightLine && (
                      <span className="abap-detective-chip-err">L{activeCodeHit.highlightLine}</span>
                    )}
                    {activeCodeHit.conditionSummary && (
                      <code className="abap-detective-cond">{activeCodeHit.conditionSummary}</code>
                    )}
                  </div>

                  {activeCodeHit.snippet ? (
                    <div className="abap-detective-code-scroll">
                      {activeCodeHit.snippet.split('\n').map((line, i) => {
                        const lineNo = (activeCodeHit.startLine ?? 1) + i;
                        const isHit = activeCodeHit.highlightLine === lineNo;
                        return (
                          <div
                            key={lineNo}
                            className={`abap-detective-code-line ${isHit ? 'hit' : ''}`}
                          >
                            <span className="abap-detective-ln">{lineNo}</span>
                            <span className="abap-detective-src">{line || ' '}</span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="abap-detective-empty-box">未提取到源码片段</div>
                  )}

                  {activeCodeHit.referencedTables && activeCodeHit.referencedTables.length > 0 && (
                    <div className="abap-detective-ref-tables">
                      <span style={{ fontSize: 11, color: 'var(--abap-text-3)' }}>关联表:</span>
                      {activeCodeHit.referencedTables.map((tbl) => (
                        <button
                          key={tbl}
                          type="button"
                          className="abap-biz-hop-chip"
                          onClick={() => onOpenTable(tbl)}
                        >
                          <strong style={{ fontFamily: 'var(--abap-mono)' }}>{tbl}</strong>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="abap-detective-empty-box">
                  未检索到可读取的 ABAP 抛错源码（可从上方下拉直接选取近期异常或消息号）
                </div>
              )}
            </div>

            {/* Right: Live DB & Runtime Evidence Chain */}
            <div className="abap-detective-pane">
              <div className="abap-detective-pane-head">
                <span className="abap-detective-pane-title">
                  实库证据链 ({result.evidences.length})
                </span>
              </div>

              {result.evidences.length > 0 ? (
                <div className="abap-detective-evidence-list">
                  {result.evidences.map((ev) => (
                    <div key={ev.id} className={`abap-detective-ev-card st-${ev.status}`}>
                      <div className="abap-detective-ev-head">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                          <span className={`abap-biz-dot ${ev.status}`} />
                          <span className="abap-detective-chip-mono">
                            {EVIDENCE_KIND_LABEL[ev.kind] ?? ev.kind}
                          </span>
                          <strong className="abap-detective-ev-title">{ev.title}</strong>
                        </div>
                        {ev.tableName && (
                          <button
                            type="button"
                            className="abap-diff-btn sm ghost"
                            onClick={() => onOpenTable(ev.tableName!, ev.whereHint)}
                          >
                            查表
                          </button>
                        )}
                      </div>
                      <div className="abap-detective-ev-detail">{ev.detail}</div>

                      {ev.rows && ev.rows.length > 0 && (
                        <div className="abap-detective-mini-table-wrap">
                          <table className="abap-detective-mini-table">
                            <thead>
                              <tr>
                                {(ev.columns && ev.columns.length > 0
                                  ? ev.columns
                                  : Object.keys(ev.rows[0]).map((k) => ({ name: k, label: k }))
                                ).map((col) => (
                                  <th key={col.name} title={col.name}>
                                    {col.label || col.name}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {ev.rows.slice(0, 8).map((row, rIdx) => {
                                const cols =
                                  ev.columns && ev.columns.length > 0
                                    ? ev.columns
                                    : Object.keys(row).map((k) => ({ name: k, label: k }));
                                return (
                                  <tr key={rIdx}>
                                    {cols.map((col) => {
                                      const val = row[col.name];
                                      return (
                                        <td key={col.name}>
                                          {val === null || val === undefined || val === ''
                                            ? '—'
                                            : String(val)}
                                        </td>
                                      );
                                    })}
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="abap-detective-empty-box">暂无实库或运行态证据</div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="abap-diff-empty">选择报错类型或粘贴 SAP 报错开始诊断</div>
      )}
    </div>
  );
};
