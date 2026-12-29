import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  detectMissingDocTargets,
  diagnoseAbapMissingDoc,
} from '../shared/abap-missing-doc-analyzer.ts';
import type {
  AbapFlowTraceParamSpec,
  AbapMissingDocDiagnosisResult,
  AbapMissingDocStage,
  SapProgramTextPool,
  SapTableSchema,
} from '../shared/types.ts';
import type { MergedSourceLineOrigin } from './abap-flow-favorites.ts';
import {
  ABAP_MISSING_DOC_DEMO_CASES,
  createDemoFlowSqlExecutor,
} from './abap-flow-samples.ts';
import { abapDiffApi } from './api.ts';
import {
  getCopilotSendButtonLabel,
  sendToCopilotChat,
  syncCopilotModelContext,
} from './copilot-bridge.ts';
import { CustomSelect, type CustomSelectOption } from './CustomSelect.tsx';

interface AbapMissingDocFunnelViewProps {
  serverName: string;
  objectName: string;
  sourceText: string;
  isDemo?: boolean;
  lineOrigins: MergedSourceLineOrigin[] | null;
  paramSpecs: AbapFlowTraceParamSpec[];
  inputs: Record<string, string>;
  onChangeInputs: (next: Record<string, string>) => void;
  selectedLine: number | null;
  onSelectRange: (startLine: number, endLine: number, title: string, detail?: string) => void;
  onOpenTable?: (tableName: string, serverName?: string) => void;
  textPool?: SapProgramTextPool | null;
  tableLabels?: Record<string, string>;
}

const DEMO_FALLBACK_FIELD_LABELS: Record<string, string> = {
  EBELN: '采购订单号',
  BUKRS: '公司代码',
  WERKS: '工厂',
  LIFNR: '供应商',
  MATNR: '物料',
  VBELN: '销售凭证',
  KUNNR: '客户',
  BELNR: '凭证编号',
  ERDAT: '创建日期',
  TEST: '模拟运行',
};

const STAGE_BADGE: Record<AbapMissingDocStage['status'], { label: string; cls: string }> = {
  pass: { label: '通过', cls: 'ok' },
  eliminated: { label: '在此过滤', cls: 'err' },
  post_warning: { label: '后续亦拦', cls: 'warn' },
  hint: { label: '权限提示', cls: 'info' },
  skipped: { label: '未执行', cls: 'muted' },
};

export const AbapMissingDocFunnelView: React.FC<AbapMissingDocFunnelViewProps> = ({
  serverName,
  objectName,
  sourceText,
  isDemo,
  lineOrigins,
  paramSpecs,
  inputs,
  onChangeInputs,
  selectedLine,
  onSelectRange,
  onOpenTable,
  textPool,
  tableLabels,
}) => {
  const candidates = useMemo(() => detectMissingDocTargets(sourceText), [sourceText]);
  const [selectedTable, setSelectedTable] = useState<string>('');
  const [keyFieldInput, setKeyFieldInput] = useState<string>('');
  const [docValue, setDocValue] = useState<string>(isDemo ? '4500155757' : '');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AbapMissingDocDiagnosisResult | null>(null);
  const [schemaCache, setSchemaCache] = useState<Record<string, SapTableSchema>>({});
  const [sentToast, setSentToast] = useState<string | null>(null);

  useEffect(() => {
    if (!result) return;
    syncCopilotModelContext({
      view: 'flow/missing-doc',
      serverName: result.isDemo ? `${serverName} (demo)` : serverName,
      objectName: result.objectName || objectName,
      ...(result.eliminatedLine ? { line: result.eliminatedLine } : {}),
      headline: `${result.docValue}: ${result.headline}`,
      facts: [result.explanation],
    });
  }, [objectName, result, serverName]);

  useEffect(() => {
    if (candidates.length > 0) {
      const matched = candidates.find((c) => c.baseTable === selectedTable) ?? candidates[0];
      setSelectedTable(matched.baseTable);
      setKeyFieldInput(matched.keyField);
    } else {
      setSelectedTable('');
      setKeyFieldInput('');
    }
    setResult(null);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidates, objectName]);

  // Silently fetch live DDIC schema (DD02T + DD03L/DD04T/DD03T) for the active table to show real SAP Chinese texts
  const activeSchemaKey = !isDemo && serverName && selectedTable ? `${serverName}::${selectedTable}` : '';
  const activeSchema = activeSchemaKey ? schemaCache[activeSchemaKey] ?? null : null;

  useEffect(() => {
    if (!activeSchemaKey || schemaCache[activeSchemaKey]) return;
    let cancelled = false;
    void abapDiffApi
      .getSapTableSchema(serverName, selectedTable)
      .then((schema) => {
        if (!cancelled) {
          setSchemaCache((prev) => ({ ...prev, [activeSchemaKey]: schema }));
        }
      })
      .catch(() => {
        // Non-fatal: keep technical field names when offline or unauthorized
      });
    return () => {
      cancelled = true;
    };
  }, [activeSchemaKey, schemaCache, selectedTable, serverName]);

  const schemaFieldMap = useMemo(() => {
    const map = new Map<string, { description?: string; isKey: boolean }>();
    for (const f of activeSchema?.fields ?? []) {
      const fn = f.fieldName.toUpperCase();
      if (fn && fn !== 'MANDT' && fn !== 'CLIENT') {
        map.set(fn, { description: f.description?.trim() || undefined, isKey: Boolean(f.isKey) });
      }
    }
    return map;
  }, [activeSchema]);

  const resolveFieldDesc = useCallback(
    (fieldName: string): string => {
      const fn = fieldName.trim().toUpperCase();
      if (!fn) return '';
      const fromSchema = schemaFieldMap.get(fn)?.description;
      if (fromSchema) return fromSchema;
      const tblKey = selectedTable ? `${selectedTable}-${fn}` : '';
      if (tblKey && textPool?.ddicLabels?.[tblKey]) return textPool.ddicLabels[tblKey];
      if (textPool?.ddicLabels?.[fn]) return textPool.ddicLabels[fn];
      if (isDemo && DEMO_FALLBACK_FIELD_LABELS[fn]) return DEMO_FALLBACK_FIELD_LABELS[fn];
      return '';
    },
    [isDemo, schemaFieldMap, selectedTable, textPool],
  );

  const resolveParamLabel = useCallback(
    (p: AbapFlowTraceParamSpec): string => {
      const selRaw = textPool?.selections?.[p.name]?.trim() || '';
      if (selRaw && !/^D\s*\.?$/i.test(selRaw)) return selRaw;
      const ref = p.fieldRef?.toUpperCase();
      if (ref && textPool?.ddicLabels?.[ref]) return textPool.ddicLabels[ref];
      const bare = p.name.replace(/^[SP]_/i, '').toUpperCase();
      if (bare) {
        const fromSchema = schemaFieldMap.get(bare)?.description;
        if (fromSchema) return fromSchema;
        if (textPool?.ddicLabels?.[bare]) return textPool.ddicLabels[bare];
      }
      if (p.label && p.label.toUpperCase() !== p.name.toUpperCase()) return p.label;
      if (isDemo && bare && DEMO_FALLBACK_FIELD_LABELS[bare]) return DEMO_FALLBACK_FIELD_LABELS[bare];
      return '';
    },
    [isDemo, schemaFieldMap, textPool],
  );

  const targetOptions = useMemo<CustomSelectOption[]>(
    () =>
      candidates.map((c) => {
        const liveDesc =
          tableLabels?.[c.baseTable] ||
          (serverName ? schemaCache[`${serverName}::${c.baseTable}`]?.description : undefined);
        const staticDesc = c.label !== c.baseTable ? c.label.replace(/^[^()]+\((.*)\)$/, '$1').trim() : '';
        const fullDesc = liveDesc || staticDesc || undefined;
        return {
          value: c.baseTable,
          label: c.baseTable,
          ...(fullDesc ? { description: fullDesc } : {}),
          badge: `L${c.selectLine}`,
        };
      }),
    [candidates, schemaCache, serverName, tableLabels],
  );

  const activeCandidate = useMemo(
    () => candidates.find((c) => c.baseTable === selectedTable) ?? candidates[0] ?? null,
    [candidates, selectedTable],
  );

  const activeTableDesc = useMemo(() => {
    if (!selectedTable) return '';
    return targetOptions.find((o) => o.value === selectedTable)?.description || '';
  }, [selectedTable, targetOptions]);

  const activeKeyField = keyFieldInput.trim().toUpperCase();
  const activeKeyFieldDesc = useMemo(
    () => (activeKeyField ? resolveFieldDesc(activeKeyField) : ''),
    [activeKeyField, resolveFieldDesc],
  );

  const fieldQuickOptions = useMemo<CustomSelectOption[]>(() => {
    const ordered: string[] = [];
    const seen = new Set<string>();
    const pushField = (raw?: string) => {
      const f = raw?.trim().toUpperCase() || '';
      if (!f || f === 'MANDT' || f === 'CLIENT' || seen.has(f)) return;
      seen.add(f);
      ordered.push(f);
    };

    if (activeKeyField) pushField(activeKeyField);
    for (const f of activeCandidate?.suggestedFields ?? []) pushField(f);
    for (const f of activeSchema?.fields ?? []) {
      if (f.isKey) pushField(f.fieldName);
    }
    for (const f of activeSchema?.fields ?? []) {
      if (!f.isKey) pushField(f.fieldName);
    }

    return ordered.map((f) => {
      const desc = resolveFieldDesc(f);
      const isKey = schemaFieldMap.get(f)?.isKey;
      return {
        value: f,
        label: desc || f,
        ...(desc ? { description: f } : {}),
        ...(isKey ? { badge: '主键' } : {}),
      };
    });
  }, [activeCandidate?.suggestedFields, activeKeyField, activeSchema?.fields, resolveFieldDesc, schemaFieldMap]);

  // Filter screen inputs to exclude the active lookup key range itself
  const editableParams = useMemo(
    () =>
      paramSpecs.filter((p) => {
        if (!activeKeyField) return true;
        return p.name !== `S_${activeKeyField}` && p.name !== `P_${activeKeyField}`;
      }),
    [activeKeyField, paramSpecs],
  );

  const runDiagnosis = useCallback(
    async (docOverride?: string, inputsOverride?: Record<string, string>) => {
      const targetDoc = (docOverride ?? docValue).trim().toUpperCase();
      if (!targetDoc) return;
      if (docOverride !== undefined) setDocValue(targetDoc);

      const effInputs = { ...(inputsOverride ?? inputs) };
      if (activeKeyField) {
        // Clear S_<KEY> if it doesn't include targetDoc so user tests why targetDoc failed under current org/status filters
        const sKey = `S_${activeKeyField}`;
        if (effInputs[sKey] && effInputs[sKey].trim() !== targetDoc) {
          effInputs[sKey] = '';
        }
      }

      setRunning(true);
      setError(null);
      try {
        let diag: AbapMissingDocDiagnosisResult;
        if (isDemo) {
          diag = await diagnoseAbapMissingDoc(sourceText, {
            docValue: targetDoc,
            inputs: effInputs,
            querySql: createDemoFlowSqlExecutor(),
            objectName,
            isDemo: true,
            baseTable: activeCandidate?.baseTable,
            ...(activeKeyField ? { keyField: activeKeyField } : {}),
          });
        } else {
          diag = await abapDiffApi.diagnoseSapMissingDoc({
            serverName,
            objectName,
            sourceText,
            docValue: targetDoc,
            inputs: effInputs,
            baseTable: activeCandidate?.baseTable,
            ...(activeKeyField ? { keyField: activeKeyField } : {}),
          });
        }
        setResult(diag);
        if (diag.keyField && !activeKeyField) {
          setKeyFieldInput(diag.keyField);
        }
        if (diag.eliminatedStageId) {
          const hitStage = diag.stages.find((s) => s.id === diag.eliminatedStageId);
          if (hitStage) {
            onSelectRange(hitStage.startLine, hitStage.endLine, hitStage.title, hitStage.summary);
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setRunning(false);
      }
    },
    [activeCandidate, activeKeyField, docValue, inputs, isDemo, objectName, onSelectRange, serverName, sourceText],
  );

  // Auto-run default demo case on first open so demo users immediately see the live funnel
  useEffect(() => {
    if (isDemo && !result && !running && candidates.length > 0 && activeCandidate?.baseTable === 'EKKO') {
      void runDiagnosis('4500155757');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDemo, objectName, candidates.length]);

  const formatLineRef = (startLine: number, endLine: number) => {
    const origin = lineOrigins?.[startLine - 1];
    if (origin) {
      return `${origin.file}:L${origin.originalLine}`;
    }
    return endLine > startLine ? `L${startLine}-${endLine}` : `L${startLine}`;
  };

  return (
    <div className="abap-funnel-wrap">
      {/* Top Input Strip */}
      <div className="abap-funnel-bar">
        <div className="abap-funnel-bar-left">
          {targetOptions.length > 0 && (
            <CustomSelect
              minTriggerWidth={110}
              menuMinWidth={260}
              options={targetOptions}
              value={selectedTable}
              onChange={(tbl) => {
                setSelectedTable(tbl);
                const found = candidates.find((c) => c.baseTable === tbl);
                setKeyFieldInput(found?.keyField ?? '');
              }}
              title={activeTableDesc ? `${selectedTable} · ${activeTableDesc}` : '选择排查的驱动主表'}
            />
          )}

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            {fieldQuickOptions.length > 0 ? (
              <CustomSelect
                searchable
                searchPlaceholder="搜索字段名或中文..."
                minTriggerWidth={76}
                menuMinWidth={220}
                placeholder="核对字段"
                title={activeKeyFieldDesc ? `${activeKeyField} · ${activeKeyFieldDesc}` : activeKeyField || '选择核对字段'}
                options={fieldQuickOptions}
                value={activeKeyField}
                onChange={(f) => {
                  if (f) setKeyFieldInput(f);
                }}
              />
            ) : (
              <input
                type="text"
                className="abap-diff-search"
                style={{ width: 90, paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
                placeholder="自动主键"
                title="核对字段名（留空自动查主表主键）"
                value={keyFieldInput}
                onChange={(e) => setKeyFieldInput(e.target.value.toUpperCase())}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && docValue.trim()) void runDiagnosis();
                }}
              />
            )}
            <span style={{ fontSize: 12, color: 'var(--abap-text-3)', fontFamily: 'var(--abap-mono)' }}>=</span>
            <input
              type="text"
              className="abap-diff-search"
              style={{ width: 112, paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
              placeholder={activeKeyFieldDesc ? activeKeyField : '目标值'}
              title={activeKeyFieldDesc ? `输入 ${activeKeyFieldDesc} (${activeKeyField})` : '输入要排查的目标值'}
              value={docValue}
              onChange={(e) => setDocValue(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && docValue.trim()) void runDiagnosis();
              }}
            />
          </div>

          {editableParams.slice(0, 4).map((p) => {
            const zhLabel = resolveParamLabel(p);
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
                    checked={inputs[p.name] === 'X'}
                    onChange={(e) => onChangeInputs({ ...inputs, [p.name]: e.target.checked ? 'X' : '' })}
                  />
                ) : (
                  <input
                    type="text"
                    className="abap-diff-search"
                    style={{ width: 72, height: 25, paddingLeft: 7, fontFamily: 'var(--abap-mono)', fontSize: 11.5 }}
                    placeholder={zhLabel ? p.name : ''}
                    value={inputs[p.name] ?? ''}
                    onChange={(e) => onChangeInputs({ ...inputs, [p.name]: e.target.value.toUpperCase() })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && docValue.trim()) void runDiagnosis();
                    }}
                  />
                )}
              </label>
            );
          })}

          <button
            type="button"
            className="abap-diff-btn sm primary"
            disabled={running || !docValue.trim() || candidates.length === 0}
            onClick={() => void runDiagnosis()}
          >
            {running ? '排查中...' : '排查'}
          </button>
        </div>

        {isDemo && activeCandidate?.baseTable === 'EKKO' && (
          <div className="abap-funnel-bar-right">
            {ABAP_MISSING_DOC_DEMO_CASES.map((c) => (
              <button
                key={c.docValue}
                type="button"
                className={`abap-biz-preset-chip ${result?.docValue === c.docValue ? 'active' : ''}`}
                onClick={() => void runDiagnosis(c.docValue)}
              >
                <span style={{ fontFamily: 'var(--abap-mono)' }}>{c.docValue}</span>
                <span style={{ opacity: 0.72 }}>{c.tag}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {error && <div className="abap-diff-error" style={{ margin: '8px 12px 0' }}>{error}</div>}

      {/* Main Funnel Body */}
      <div className="abap-funnel-body">
        {candidates.length === 0 ? (
          <div className="abap-detective-empty-box">
            当前文件中未识别到主查询语句；若当前处于 TOP / SEL 包含文件，请切换至「合并逻辑」或 F01 后排查
          </div>
        ) : !result ? (
          <div className="abap-detective-empty-box">
            输入未出现在报表结果中的单号并点击「排查」，逐层核对主表、JOIN 关联、WHERE 条件与后置代码过滤
          </div>
        ) : (
          <>
            {/* Verdict Banner */}
            <div className={`abap-funnel-verdict ${result.verdict === 'eliminated' ? 'st-err' : 'st-ok'}`}>
              <div className="abap-funnel-verdict-top">
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap', minWidth: 0 }}>
                  <span className={`abap-bv-pill ${result.verdict === 'eliminated' ? 'err' : 'ok'}`}>
                    {result.verdict === 'eliminated' ? '已定位过滤关卡' : '全关卡通过'}
                  </span>
                  <strong style={{ fontSize: 12.5 }}>{result.headline}</strong>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                  {result.eliminatedStageId && (
                    <button
                      type="button"
                      className="abap-diff-btn sm"
                      onClick={() => {
                        const st = result.stages.find((s) => s.id === result.eliminatedStageId);
                        if (st) onSelectRange(st.startLine, st.endLine, st.title, st.summary);
                      }}
                    >
                      定位代码
                    </button>
                  )}
                  {onOpenTable && result.baseTable && result.baseTable !== '-' && (
                    <button
                      type="button"
                      className="abap-diff-btn sm"
                      onClick={() => onOpenTable(result.baseTable, serverName)}
                    >
                      查表 {result.baseTable}
                    </button>
                  )}
                  <button
                    type="button"
                    className="abap-diff-btn sm"
                    onClick={() => {
                      const prompt = [
                        `请协助分析或调整 ${objectName}（系统: ${serverName}）中单据 ${result.docValue} 被过滤的问题：`,
                        `定位结论：${result.headline}`,
                        `实库核对说明：${result.explanation}`,
                        ...(result.eliminatedLine ? [`过滤代码行：L${result.eliminatedLine}`] : []),
                      ].join('\n');
                      void sendToCopilotChat(prompt).then((outcome) => {
                        const msg = outcome === 'sent' ? '已发到对话' : '已复制';
                        setSentToast(msg);
                        setTimeout(() => setSentToast(null), 1800);
                      });
                    }}
                  >
                    {sentToast || getCopilotSendButtonLabel(true)}
                  </button>
                </div>
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--abap-text-2)', lineHeight: 1.5 }}>
                {result.explanation}
              </div>
            </div>

            {/* Vertical Funnel Track */}
            <div className="abap-funnel-track">
              {result.stages.map((st) => {
                const badge = STAGE_BADGE[st.status];
                const isSelected = selectedLine !== null && selectedLine >= st.startLine && selectedLine <= st.endLine;
                return (
                  <div
                    key={st.id}
                    className={`abap-funnel-stage st-${badge.cls} ${isSelected ? 'selected' : ''}`}
                    onClick={() => onSelectRange(st.startLine, st.endLine, st.title, st.summary)}
                  >
                    <div className="abap-funnel-rail">
                      <span className={`abap-funnel-num st-${badge.cls}`}>{st.seq}</span>
                      <span className="abap-funnel-line" />
                    </div>

                    <div className="abap-funnel-card">
                      <div className="abap-funnel-card-head">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: 12.5 }}>{st.title}</strong>
                          <span className={`abap-bv-pill ${badge.cls === 'muted' ? 'info' : badge.cls}`}>
                            {badge.label}
                            {st.survivingCount !== undefined ? ` · ${st.survivingCount} 行` : ''}
                          </span>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          {st.tableName && onOpenTable && (
                            <button
                              type="button"
                              className="abap-diff-btn sm ghost"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenTable(st.tableName!, serverName);
                              }}
                            >
                              查表 {st.tableName}
                            </button>
                          )}
                          <span className="abap-detective-chip-mono">
                            {formatLineRef(st.startLine, st.endLine)}
                          </span>
                        </div>
                      </div>

                      <div style={{ fontSize: 11.5, color: 'var(--abap-text-2)' }}>{st.summary}</div>

                      {/* Predicate-by-Predicate Audit Table */}
                      {st.predicates && st.predicates.length > 0 && (
                        <div className="abap-funnel-pred-wrap">
                          <table className="abap-funnel-pred-table">
                            <thead>
                              <tr>
                                <th>代码条件</th>
                                <th>程序要求值</th>
                                <th>该单实库值</th>
                                <th>核对结果</th>
                              </tr>
                            </thead>
                            <tbody>
                              {st.predicates.map((p, pIdx) => (
                                <tr key={pIdx} className={p.matched ? '' : 'failed'}>
                                  <td className="mono">{p.rawClause}</td>
                                  <td className="mono">{p.expectedDisplay}</td>
                                  <td className="mono strong">{p.actualDisplay}</td>
                                  <td>
                                    <span className={`abap-tr-pill ${p.matched ? 'ok' : 'fail'}`}>
                                      {p.matched ? '匹配' : '不匹配'}
                                    </span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {/* Live Sample Row Strip */}
                      {st.sampleRow && Object.keys(st.sampleRow).length > 0 && (
                        <div className="abap-funnel-sample">
                          {Object.entries(st.sampleRow).map(([k, v]) => {
                            const fDesc = resolveFieldDesc(k);
                            return (
                              <span
                                key={k}
                                className="abap-detective-chip-mono"
                                title={fDesc ? `${k} · ${fDesc}` : k}
                              >
                                {k}={String(v ?? '') || "''"}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
