import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  detectTraceableValueFields,
  traceAbapFieldValue,
} from '../shared/abap-field-value-tracer.ts';
import { detectMissingDocTargets } from '../shared/abap-missing-doc-analyzer.ts';
import type {
  AbapFieldValueEvent,
  AbapFieldValueTraceResult,
  AbapFieldValueTraceVerdict,
  SapProgramTextPool,
  SapTableSchema,
} from '../shared/types.ts';
import type { MergedSourceLineOrigin } from './abap-flow-favorites.ts';
import {
  ABAP_FIELD_VALUE_DEMO_CASES,
  createDemoFlowSqlExecutor,
} from './abap-flow-samples.ts';
import { abapDiffApi } from './api.ts';
import {
  getCopilotSendButtonLabel,
  sendToCopilotChat,
  syncCopilotModelContext,
} from './copilot-bridge.ts';
import { CustomSelect, type CustomSelectOption } from './CustomSelect.tsx';

interface AbapFieldValueTraceViewProps {
  serverName: string;
  objectName: string;
  sourceText: string;
  isDemo?: boolean;
  lineOrigins: MergedSourceLineOrigin[] | null;
  inputs: Record<string, string>;
  initialField?: string;
  selectedLine: number | null;
  onSelectRange: (startLine: number, endLine: number, title: string, detail?: string) => void;
  onOpenTable?: (tableName: string, serverName?: string) => void;
  textPool?: SapProgramTextPool | null;
  tableLabels?: Record<string, string>;
}

const DEMO_FIELD_LABELS: Record<string, string> = {
  EBELN: '采购订单号',
  BUKRS: '公司代码',
  WERKS: '工厂',
  LIFNR: '供应商',
  MATNR: '物料',
  MENGE: '订单数量',
  NETWR: '净价值',
  ELIKZ: '交货已完成',
  OPEN_QTY: '未清数量',
  OPEN_AMT: '未清金额',
  GR_QTY: '已收货数量',
  LV_GR_QTY: '累计收货数量',
  LV_GR_AMT: '累计收货金额',
  STATUS: '核算状态',
  MSG: '状态说明',
};

const EVENT_BADGE: Record<AbapFieldValueEvent['kind'], { label: string; cls: string }> = {
  db_read: { label: '底表取数', cls: 'info' },
  loop_bind: { label: '遍历装入', cls: 'muted' },
  table_lookup: { label: '内表查找', cls: 'info' },
  compute: { label: '公式计算', cls: 'accent' },
  assign: { label: '条件改写', cls: 'warn' },
  clear: { label: '清空置空', cls: 'err' },
  output: { label: '写入/传出', cls: 'ok' },
  branch_skip: { label: '分支跳过', cls: 'muted' },
};

const VERDICT_META: Record<AbapFieldValueTraceVerdict, { label: string; tone: 'ok' | 'warn' | 'err' | 'info' }> = {
  calculated: { label: '公式算出', tone: 'info' },
  mutated: { label: '逻辑改写', tone: 'warn' },
  cleared: { label: '已被清空', tone: 'err' },
  db_untouched: { label: '底表原值', tone: 'ok' },
  doc_not_found: { label: '单号不存在', tone: 'err' },
  field_not_hit: { label: '未触达改写', tone: 'warn' },
};

function fmtValChip(v?: string): string {
  if (v === undefined || v === null || v === '') return "'' (空)";
  return v;
}

export const AbapFieldValueTraceView: React.FC<AbapFieldValueTraceViewProps> = ({
  serverName,
  objectName,
  sourceText,
  isDemo,
  lineOrigins,
  inputs,
  initialField,
  selectedLine,
  onSelectRange,
  onOpenTable,
  textPool,
  tableLabels,
}) => {
  const tableCandidates = useMemo(() => detectMissingDocTargets(sourceText), [sourceText]);
  const fieldCandidates = useMemo(() => detectTraceableValueFields(sourceText), [sourceText]);

  const [selectedTable, setSelectedTable] = useState<string>('');
  const [keyFieldInput, setKeyFieldInput] = useState<string>('');
  const [docValue, setDocValue] = useState<string>(isDemo ? '4500155753' : '');
  const [targetField, setTargetField] = useState<string>(initialField?.toUpperCase() || '');
  const [fieldHistory, setFieldHistory] = useState<string[]>([]);
  const [showSkipped, setShowSkipped] = useState<boolean>(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AbapFieldValueTraceResult | null>(null);
  const [schemaCache, setSchemaCache] = useState<Record<string, SapTableSchema>>({});
  const [sentToast, setSentToast] = useState<string | null>(null);

  useEffect(() => {
    if (!result) return;
    syncCopilotModelContext({
      view: 'flow/field-value-trace',
      serverName: result.isDemo ? `${serverName} (demo)` : serverName,
      objectName: result.objectName || objectName,
      ...(result.lastMutatedLine ? { line: result.lastMutatedLine } : {}),
      headline: `${result.targetField} (${result.docValue}): ${result.initialValue ?? "''"} -> ${result.finalValue ?? "''"} (${result.headline})`,
      facts: [result.explanation],
    });
  }, [objectName, result, serverName]);

  useEffect(() => {
    if (tableCandidates.length > 0) {
      const matched = tableCandidates.find((c) => c.baseTable === selectedTable) ?? tableCandidates[0];
      setSelectedTable(matched.baseTable);
      setKeyFieldInput(matched.keyField);
    } else {
      setSelectedTable('');
      setKeyFieldInput('');
    }
    if (initialField) {
      setTargetField(initialField.toUpperCase());
    } else if (fieldCandidates.length > 0) {
      setTargetField((prev) =>
        prev && fieldCandidates.some((f) => f.field === prev) ? prev : fieldCandidates[0].field,
      );
    } else {
      setTargetField('');
    }
    setFieldHistory([]);
    setResult(null);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [objectName, tableCandidates, fieldCandidates]);

  useEffect(() => {
    if (initialField) {
      setTargetField(initialField.toUpperCase());
    }
  }, [initialField]);

  // Silently fetch live DDIC schema for the selected driver table (Chinese-first via DD02T/DD04T/DD03T)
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
        // Non-fatal offline fallback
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
    (fieldName: string, inlineLabel?: string): string => {
      const fn = fieldName.trim().toUpperCase();
      if (!fn) return '';
      const fromSchema = schemaFieldMap.get(fn)?.description;
      if (fromSchema) return fromSchema;
      const tblKey = selectedTable ? `${selectedTable}-${fn}` : '';
      if (tblKey && textPool?.ddicLabels?.[tblKey]) return textPool.ddicLabels[tblKey];
      if (textPool?.ddicLabels?.[fn]) return textPool.ddicLabels[fn];
      if (inlineLabel) return inlineLabel;
      if (isDemo && DEMO_FIELD_LABELS[fn]) return DEMO_FIELD_LABELS[fn];
      return '';
    },
    [isDemo, schemaFieldMap, selectedTable, textPool],
  );

  const targetTableOptions = useMemo<CustomSelectOption[]>(
    () =>
      tableCandidates.map((c) => {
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
    [schemaCache, serverName, tableCandidates, tableLabels],
  );

  const activeTableCandidate = useMemo(
    () => tableCandidates.find((c) => c.baseTable === selectedTable) ?? tableCandidates[0] ?? null,
    [selectedTable, tableCandidates],
  );

  const activeTableDesc = useMemo(
    () => targetTableOptions.find((o) => o.value === selectedTable)?.description || '',
    [selectedTable, targetTableOptions],
  );

  const activeKeyField = keyFieldInput.trim().toUpperCase();
  const activeKeyFieldDesc = useMemo(
    () => (activeKeyField ? resolveFieldDesc(activeKeyField) : ''),
    [activeKeyField, resolveFieldDesc],
  );

  const keyFieldOptions = useMemo<CustomSelectOption[]>(() => {
    const ordered: string[] = [];
    const seen = new Set<string>();
    const push = (raw?: string) => {
      const f = raw?.trim().toUpperCase() || '';
      if (!f || f === 'MANDT' || f === 'CLIENT' || seen.has(f)) return;
      seen.add(f);
      ordered.push(f);
    };
    if (activeKeyField) push(activeKeyField);
    for (const f of activeTableCandidate?.suggestedFields ?? []) push(f);
    for (const f of activeSchema?.fields ?? []) if (f.isKey) push(f.fieldName);
    for (const f of activeSchema?.fields ?? []) if (!f.isKey) push(f.fieldName);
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
  }, [activeKeyField, activeSchema?.fields, activeTableCandidate?.suggestedFields, resolveFieldDesc, schemaFieldMap]);

  const traceFieldOptions = useMemo<CustomSelectOption[]>(() => {
    const seen = new Set<string>();
    const list: CustomSelectOption[] = [];

    const pushCand = (
      field: string,
      inlineLabel?: string,
      badge?: string,
    ) => {
      const up = field.trim().toUpperCase();
      if (!up || seen.has(up)) return;
      seen.add(up);
      const desc = resolveFieldDesc(up, inlineLabel);
      list.push({
        value: up,
        label: desc || up,
        ...(desc ? { description: up } : {}),
        ...(badge ? { badge } : {}),
      });
    };

    if (targetField && !fieldCandidates.some((c) => c.field === targetField)) {
      pushCand(targetField);
    }
    for (const c of fieldCandidates) {
      const badge = c.hasArithmetic
        ? '计算'
        : c.hasClear
          ? '清空'
          : c.mutationCount > 0
            ? `${c.mutationCount} 处`
            : '读表';
      pushCand(c.field, c.label, badge);
    }
    for (const f of activeSchema?.fields ?? []) {
      if (f.fieldName !== 'MANDT' && f.fieldName !== 'CLIENT') {
        pushCand(f.fieldName, f.description, '表字段');
      }
    }
    return list;
  }, [activeSchema?.fields, fieldCandidates, resolveFieldDesc, targetField]);

  const activeTargetFieldDesc = useMemo(() => {
    const cand = fieldCandidates.find((c) => c.field === targetField);
    return resolveFieldDesc(targetField, cand?.label);
  }, [fieldCandidates, resolveFieldDesc, targetField]);

  const runTrace = useCallback(
    async (opts?: { docOverride?: string; fieldOverride?: string; pushHistory?: boolean }) => {
      const effDoc = (opts?.docOverride ?? docValue).trim().toUpperCase();
      const effField = (opts?.fieldOverride ?? targetField).trim().toUpperCase();
      if (!effDoc || !effField) return;
      if (opts?.docOverride !== undefined) setDocValue(effDoc);
      if (opts?.fieldOverride !== undefined) {
        if (opts.pushHistory && targetField && targetField !== effField) {
          setFieldHistory((prev) => [...prev.slice(-6), targetField]);
        }
        setTargetField(effField);
      }

      setRunning(true);
      setError(null);
      try {
        let res: AbapFieldValueTraceResult;
        if (isDemo) {
          res = await traceAbapFieldValue(sourceText, {
            docValue: effDoc,
            targetField: effField,
            inputs,
            querySql: createDemoFlowSqlExecutor(),
            objectName,
            isDemo: true,
            baseTable: activeTableCandidate?.baseTable,
            ...(activeKeyField ? { keyField: activeKeyField } : {}),
          });
        } else {
          res = await abapDiffApi.traceSapFieldValue({
            serverName,
            objectName,
            sourceText,
            docValue: effDoc,
            targetField: effField,
            inputs,
            baseTable: activeTableCandidate?.baseTable,
            ...(activeKeyField ? { keyField: activeKeyField } : {}),
          });
        }
        setResult(res);
        setShowSkipped(res.events.length === 0 && res.skippedEvents.length > 0);
        if (res.lastMutatedLine) {
          const hitEv = res.events.find((e) => e.id === res.lastMutatedEventId);
          onSelectRange(
            res.lastMutatedLine,
            hitEv?.endLine ?? res.lastMutatedLine,
            hitEv?.title || `L${res.lastMutatedLine}`,
            res.headline,
          );
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setRunning(false);
      }
    },
    [
      activeKeyField,
      activeTableCandidate?.baseTable,
      docValue,
      inputs,
      isDemo,
      objectName,
      onSelectRange,
      serverName,
      sourceText,
      targetField,
    ],
  );

  // Auto-run first demo preset on ZMM_OPEN_PO_CALC so users immediately see the value timeline
  useEffect(() => {
    if (isDemo && !result && !running && objectName === 'ZMM_OPEN_PO_CALC') {
      void runTrace({ docOverride: '4500155753', fieldOverride: 'OPEN_QTY' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDemo, objectName]);

  const formatLineRef = (startLine: number, endLine: number) => {
    const origin = lineOrigins?.[startLine - 1];
    if (origin) return `${origin.file}:L${origin.originalLine}`;
    return endLine > startLine ? `L${startLine}-${endLine}` : `L${startLine}`;
  };

  const timelineItems = useMemo(() => {
    if (!result) return [];
    if (!showSkipped || result.skippedEvents.length === 0) return result.events;
    return [...result.events, ...result.skippedEvents].sort((a, b) => a.line - b.line || a.seq - b.seq);
  }, [result, showSkipped]);

  const verdictInfo = result ? VERDICT_META[result.verdict] : null;
  const isCalcDemo = isDemo && objectName === 'ZMM_OPEN_PO_CALC';

  return (
    <div className="abap-funnel-wrap">
      {/* Compact Single-Row Top Bar */}
      <div className="abap-funnel-bar">
        <div className="abap-funnel-bar-left">
          {targetTableOptions.length > 0 && (
            <CustomSelect
              minTriggerWidth={106}
              menuMinWidth={250}
              options={targetTableOptions}
              value={selectedTable}
              onChange={(tbl) => {
                setSelectedTable(tbl);
                const found = tableCandidates.find((c) => c.baseTable === tbl);
                setKeyFieldInput(found?.keyField ?? '');
              }}
              title={activeTableDesc ? `${selectedTable} · ${activeTableDesc}` : '选择驱动主表'}
            />
          )}

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            {keyFieldOptions.length > 0 ? (
              <CustomSelect
                searchable
                searchPlaceholder="搜索核对字段..."
                minTriggerWidth={76}
                menuMinWidth={210}
                placeholder="核对字段"
                title={activeKeyFieldDesc ? `${activeKeyField} · ${activeKeyFieldDesc}` : activeKeyField || '选择核对字段'}
                options={keyFieldOptions}
                value={activeKeyField}
                onChange={(f) => {
                  if (f) setKeyFieldInput(f);
                }}
              />
            ) : (
              <input
                type="text"
                className="abap-diff-search"
                style={{ width: 84, paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
                placeholder="主键字段"
                value={keyFieldInput}
                onChange={(e) => setKeyFieldInput(e.target.value.toUpperCase())}
              />
            )}
            <span style={{ fontSize: 12, color: 'var(--abap-text-3)', fontFamily: 'var(--abap-mono)' }}>=</span>
            <input
              type="text"
              className="abap-diff-search"
              style={{ width: 112, paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
              placeholder={activeKeyFieldDesc ? activeKeyField : '单号/目标值'}
              title={activeKeyFieldDesc ? `输入 ${activeKeyFieldDesc} (${activeKeyField})` : '输入单号或主键值'}
              value={docValue}
              onChange={(e) => setDocValue(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && docValue.trim() && targetField.trim()) void runTrace();
              }}
            />
          </div>

          <span className="abap-flow-trace-fname" style={{ marginLeft: 2 }}>
            溯源字段
          </span>

          {traceFieldOptions.length > 0 ? (
            <CustomSelect
              searchable
              searchPlaceholder="搜索字段名或中文..."
              minTriggerWidth={112}
              menuMinWidth={230}
              placeholder="选择字段"
              title={activeTargetFieldDesc ? `${targetField} · ${activeTargetFieldDesc}` : targetField || '选择要溯源的字段'}
              options={traceFieldOptions}
              value={targetField}
              onChange={(f) => {
                if (f) {
                  setFieldHistory([]);
                  setTargetField(f);
                }
              }}
            />
          ) : (
            <input
              type="text"
              className="abap-diff-search"
              style={{ width: 110, paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
              placeholder="字段/变量名"
              value={targetField}
              onChange={(e) => setTargetField(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && docValue.trim() && targetField.trim()) void runTrace();
              }}
            />
          )}

          <button
            type="button"
            className="abap-diff-btn sm primary"
            disabled={running || !docValue.trim() || !targetField.trim()}
            onClick={() => void runTrace()}
          >
            {running ? '溯源中...' : '溯源'}
          </button>

          {fieldHistory.length > 0 && (
            <button
              type="button"
              className="abap-diff-btn sm ghost"
              onClick={() => {
                const prevField = fieldHistory[fieldHistory.length - 1];
                setFieldHistory((h) => h.slice(0, -1));
                void runTrace({ fieldOverride: prevField, pushHistory: false });
              }}
            >
              ← 返回 {fieldHistory[fieldHistory.length - 1]}
            </button>
          )}
        </div>

        {isCalcDemo && (
          <div className="abap-funnel-bar-right">
            {ABAP_FIELD_VALUE_DEMO_CASES.map((c) => {
              const active = result?.docValue === c.docValue && result?.targetField === c.targetField;
              return (
                <button
                  key={`${c.docValue}-${c.targetField}`}
                  type="button"
                  className={`abap-biz-preset-chip ${active ? 'active' : ''}`}
                  onClick={() => {
                    setFieldHistory([]);
                    void runTrace({ docOverride: c.docValue, fieldOverride: c.targetField });
                  }}
                >
                  <span style={{ fontFamily: 'var(--abap-mono)' }}>{c.docValue}</span>
                  <span>{c.targetField}</span>
                  <span style={{ opacity: 0.72 }}>{c.tag}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {error && <div className="abap-diff-error" style={{ margin: '8px 12px 0' }}>{error}</div>}

      {/* Main Value Timeline Body */}
      <div className="abap-funnel-body">
        {!result ? (
          <div className="abap-detective-empty-box">
            输入单号并选择要核查的金额、数量或状态字段，点击「溯源」还原底表实值与每一步计算、改写或清空轨迹
          </div>
        ) : (
          <>
            {/* Verdict Summary Banner */}
            <div className={`abap-funnel-verdict st-${verdictInfo?.tone === 'err' ? 'err' : verdictInfo?.tone === 'ok' ? 'ok' : 'warn'}`}>
              <div className="abap-funnel-verdict-top">
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap', minWidth: 0 }}>
                  <span className={`abap-bv-pill ${verdictInfo?.tone === 'err' ? 'err' : verdictInfo?.tone === 'ok' ? 'ok' : 'info'}`}>
                    {verdictInfo?.label}
                  </span>
                  <span className="abap-fvt-val-summary">
                    {result.initialValue !== undefined && result.initialValue !== result.finalValue ? (
                      <>
                        <span className="abap-fvt-val-before">{fmtValChip(result.initialValue)}</span>
                        <span className="abap-fvt-arrow">→</span>
                        <span className="abap-fvt-val-after">{fmtValChip(result.finalValue)}</span>
                      </>
                    ) : (
                      <span className="abap-fvt-val-after">{fmtValChip(result.finalValue)}</span>
                    )}
                  </span>
                  <strong style={{ fontSize: 12.5 }}>{result.headline}</strong>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                  {result.skippedEvents.length > 0 && (
                    <button
                      type="button"
                      className={`abap-diff-btn sm ${showSkipped ? 'active' : 'ghost'}`}
                      onClick={() => setShowSkipped((v) => !v)}
                    >
                      {showSkipped ? `隐藏跳过分支 (${result.skippedEvents.length})` : `查看跳过分支 (${result.skippedEvents.length})`}
                    </button>
                  )}
                  {result.lastMutatedLine && (
                    <button
                      type="button"
                      className="abap-diff-btn sm"
                      onClick={() => {
                        const hit = result.events.find((e) => e.id === result.lastMutatedEventId);
                        onSelectRange(
                          result.lastMutatedLine!,
                          hit?.endLine ?? result.lastMutatedLine!,
                          hit?.title || `L${result.lastMutatedLine}`,
                          result.headline,
                        );
                      }}
                    >
                      定位最后改写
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
                      const stepLines = result.events
                        .filter((e) => e.changed || e.kind === 'db_read')
                        .slice(0, 6)
                        .map(
                          (e) =>
                            `- L${e.line} [${e.title}] ${e.targetExpr}: ${e.beforeValue ?? ''} -> ${e.afterValue ?? ''} (${e.summary})`,
                        );
                      const prompt = [
                        `请协助核查 ${objectName}（系统: ${serverName}，单号: ${result.docValue}）中字段 ${result.targetField} 的实值溯源结果：`,
                        `结论：${result.headline}（初值 ${result.initialValue ?? "''"} -> 终值 ${result.finalValue ?? "''"}）`,
                        ...stepLines,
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

            {/* Vertical Value-Change Timeline */}
            <div className="abap-funnel-track">
              {timelineItems.map((ev, idx) => {
                const badge = EVENT_BADGE[ev.kind];
                const isSelected = selectedLine !== null && selectedLine >= ev.line && selectedLine <= ev.endLine;
                const isLastMutation = ev.id === result.lastMutatedEventId;
                return (
                  <div
                    key={ev.id}
                    className={`abap-funnel-stage st-${badge.cls} ${ev.skipped ? 'abap-fvt-skipped' : ''} ${isSelected ? 'selected' : ''}`}
                    onClick={() => onSelectRange(ev.line, ev.endLine, ev.title, ev.summary)}
                  >
                    <div className="abap-funnel-rail">
                      <span className={`abap-funnel-num st-${ev.skipped ? 'muted' : badge.cls}`}>
                        {ev.skipped ? '×' : idx + 1}
                      </span>
                      <span className="abap-funnel-line" />
                    </div>

                    <div className={`abap-funnel-card ${isLastMutation ? 'abap-fvt-card-final' : ''}`}>
                      <div className="abap-funnel-card-head">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap', minWidth: 0 }}>
                          <strong style={{ fontSize: 12.5 }}>{ev.title}</strong>
                          <span className={`abap-bv-pill ${badge.cls === 'accent' || badge.cls === 'muted' ? 'info' : badge.cls}`}>
                            {badge.label}
                          </span>
                          <span className="abap-detective-chip-mono">{ev.targetExpr}</span>
                          {!ev.skipped && (ev.beforeValue !== undefined || ev.afterValue !== undefined) && (
                            <span className={`abap-fvt-delta ${ev.changed ? 'changed' : ''}`}>
                              {ev.beforeValue !== undefined && ev.beforeValue !== ev.afterValue ? (
                                <>
                                  <span className="abap-fvt-val-before">{fmtValChip(ev.beforeValue)}</span>
                                  <span className="abap-fvt-arrow">→</span>
                                  <span className="abap-fvt-val-after">{fmtValChip(ev.afterValue)}</span>
                                </>
                              ) : (
                                <span className="abap-fvt-val-after">{fmtValChip(ev.afterValue)}</span>
                              )}
                            </span>
                          )}
                          {isLastMutation && (
                            <span className="abap-bv-pill warn">最终改写点</span>
                          )}
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                          {ev.rowContext &&
                            Object.entries(ev.rowContext).map(([rk, rv]) => (
                              <span key={rk} className="abap-detective-chip-mono">
                                {rk}={rv}
                              </span>
                            ))}
                          {ev.unitName && ev.unitName !== 'START-OF-SELECTION' && (
                            <span className="abap-flow-qdet-mode">{ev.unitName}</span>
                          )}
                          <span className="abap-detective-chip-mono">{formatLineRef(ev.line, ev.endLine)}</span>
                        </div>
                      </div>

                      <div style={{ fontSize: 11.5, color: 'var(--abap-text-2)' }}>{ev.summary}</div>

                      {ev.formulaDisplay && (
                        <div className="abap-fvt-formula">
                          <span className="abap-fvt-k">演算</span>
                          <code className="abap-fvt-code">{ev.formulaDisplay}</code>
                        </div>
                      )}

                      {ev.conditionTrail && ev.conditionTrail.length > 0 && (
                        <div className={`abap-fvt-cond ${ev.skipped ? 'skipped' : ''}`}>
                          <span className="abap-fvt-k">{ev.skipped ? '未命中' : '触发条件'}</span>
                          <span>{ev.conditionTrail[ev.conditionTrail.length - 1]}</span>
                        </div>
                      )}

                      <div className="abap-fvt-snippet">
                        <code>{ev.codeSnippet}</code>
                      </div>

                      {/* Upstream Operand 1-Click Recursive Drill-Down */}
                      {ev.operands && ev.operands.length > 0 && (
                        <div className="abap-fvt-operands">
                          <span className="abap-fvt-k">上游溯源</span>
                          {ev.operands.map((op) => {
                            const opDesc = resolveFieldDesc(op.fieldKey);
                            return (
                              <button
                                key={`${ev.id}-${op.expr}`}
                                type="button"
                                className="abap-fvt-op-btn"
                                title={`点击继续溯源 ${op.fieldKey}${opDesc ? ` (${opDesc})` : ''}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void runTrace({ fieldOverride: op.fieldKey, pushHistory: true });
                                }}
                              >
                                <span>{opDesc || op.fieldKey}</span>
                                <span className="mono">= {fmtValChip(op.value)}</span>
                                <span style={{ opacity: 0.7 }}>→</span>
                              </button>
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
