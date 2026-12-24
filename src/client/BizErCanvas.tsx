import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { SmartJoinCandidate } from '../shared/sap-table-relations.ts';
import type {
  SapJoinClauseInput,
  SapJoinPair,
  SapRelatedTablesResult,
  SapTableSchema,
} from '../shared/types.ts';
import { abapDiffApi } from './api.ts';
import { computeErCanvasLayout } from './biz-er-layout.ts';
import { CustomSelect, type CustomSelectOption } from './CustomSelect.tsx';

export interface ErTableMetaEntry {
  alias: string;
  tableName: string;
  schema: SapTableSchema | null;
}

interface BizErCanvasProps {
  serverName: string;
  baseTable: string;
  joins: SapJoinClauseInput[];
  tableMetas: ErTableMetaEntry[];
  selectedFields: string[];
  smartJoinCandidates: SmartJoinCandidate[];
  initialEdgeAlias?: string | null;
  busy?: boolean;
  onToggleField: (selectKey: string) => void;
  onSmartAddJoin: (opts: {
    tableName: string;
    sourceAlias?: string;
    leftField?: string;
    rightField?: string;
    joinType?: 'INNER' | 'LEFT';
  }) => void;
  onUpdateJoin: (alias: string, updater: (cur: SapJoinClauseInput) => SapJoinClauseInput) => void;
  onRemoveJoin: (alias: string) => void;
  onResetSingleTable: () => void;
  onApplyQuery: () => void;
  onClose: () => void;
  onEnsureSchema: (tableName: string) => void;
}

export function BizErCanvas({
  serverName,
  baseTable,
  joins,
  tableMetas,
  selectedFields,
  smartJoinCandidates,
  initialEdgeAlias = null,
  busy = false,
  onToggleField,
  onSmartAddJoin,
  onUpdateJoin,
  onRemoveJoin,
  onResetSingleTable,
  onApplyQuery,
  onClose,
  onEnsureSchema,
}: BizErCanvasProps) {
  const [editingEdgeAlias, setEditingEdgeAlias] = useState<string | null>(initialEdgeAlias);
  const [autoFit, setAutoFit] = useState(true);
  const [stageBox, setStageBox] = useState<{ width: number; maxHeight: number }>({ width: 960, maxHeight: 420 });
  const stageRef = useRef<HTMLDivElement>(null);
  const [nodeSearchMap, setNodeSearchMap] = useState<Record<string, string>>({});

  useEffect(() => {
    setEditingEdgeAlias(initialEdgeAlias);
  }, [initialEdgeAlias]);

  useEffect(() => {
    const measure = () => {
      const w = stageRef.current?.clientWidth || 960;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 820;
      const maxH = Math.max(220, Math.min(460, Math.round(vh * 0.46)));
      setStageBox({ width: w, maxHeight: maxH });
    };
    measure();
    if (typeof ResizeObserver !== 'undefined' && stageRef.current) {
      const ro = new ResizeObserver(measure);
      ro.observe(stageRef.current);
      window.addEventListener('resize', measure);
      return () => {
        ro.disconnect();
        window.removeEventListener('resize', measure);
      };
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  const [portAnchor, setPortAnchor] = useState<{
    sourceAlias: string;
    sourceTable: string;
    fieldName: string;
    fieldDesc?: string;
  } | null>(null);
  const [portCustomTable, setPortCustomTable] = useState('');
  const [portDdicLoading, setPortDdicLoading] = useState(false);
  const [portDdicError, setPortDdicError] = useState<string | null>(null);
  const [portDdicResult, setPortDdicResult] = useState<SapRelatedTablesResult | null>(null);

  const layout = useMemo(
    () => computeErCanvasLayout(baseTable, joins),
    [baseTable, joins],
  );

  const scale = useMemo(() => {
    if (!autoFit) return 1;
    const scaleX = (stageBox.width - 8) / Math.max(1, layout.canvasWidth);
    const scaleY = (stageBox.maxHeight - 4) / Math.max(1, layout.canvasHeight);
    const fit = Math.min(1, scaleX, scaleY);
    return Math.max(0.68, Math.round(fit * 100) / 100);
  }, [autoFit, layout.canvasHeight, layout.canvasWidth, stageBox.maxHeight, stageBox.width]);

  const scaledWidth = Math.ceil(layout.canvasWidth * scale);
  const scaledHeight = Math.ceil(layout.canvasHeight * scale);

  const metaByAlias = useMemo(
    () => new Map(tableMetas.map((m) => [m.alias, m])),
    [tableMetas],
  );

  const selectedSet = useMemo(() => new Set(selectedFields), [selectedFields]);

  const editingJoin = useMemo(
    () => (editingEdgeAlias ? joins.find((j) => j.alias === editingEdgeAlias) ?? null : null),
    [editingEdgeAlias, joins],
  );

  const openFieldPort = (sourceAlias: string, sourceTable: string, fieldName: string, fieldDesc?: string) => {
    setEditingEdgeAlias(null);
    setPortCustomTable('');
    setPortDdicError(null);
    setPortDdicResult(null);
    setPortAnchor({ sourceAlias, sourceTable, fieldName, fieldDesc });
  };

  const handleLoadPortDdic = async () => {
    if (!portAnchor || !serverName) return;
    setPortDdicLoading(true);
    setPortDdicError(null);
    try {
      const res = await abapDiffApi.getSapRelatedTables(
        serverName,
        portAnchor.sourceTable,
        portAnchor.fieldName,
      );
      setPortDdicResult(res);
    } catch (err) {
      setPortDdicError(err instanceof Error ? err.message : String(err));
    } finally {
      setPortDdicLoading(false);
    }
  };

  const portSmartMatches = useMemo(() => {
    if (!portAnchor) return [];
    return smartJoinCandidates.filter(
      (c) =>
        c.leftField.toUpperCase() === portAnchor.fieldName.toUpperCase() &&
        (c.sourceAlias === portAnchor.sourceAlias || c.sourceTable === portAnchor.sourceTable),
    );
  }, [portAnchor, smartJoinCandidates]);

  return (
    <div className="abap-er-canvas">
      {/* Top Canvas Header */}
      <div className="abap-er-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0 }}>
          <strong style={{ fontSize: 12 }}>ER 关系画布</strong>
          <span className="abap-tr-pill muted">{1 + joins.length} 表</span>
          {smartJoinCandidates.slice(0, 3).map((cand) => (
            <button
              key={`${cand.sourceAlias}-${cand.tableName}`}
              type="button"
              className="abap-biz-hint-pill"
              disabled={busy}
              onClick={() =>
                onSmartAddJoin({
                  tableName: cand.tableName,
                  sourceAlias: cand.sourceAlias,
                  leftField: cand.leftField,
                  rightField: cand.rightField,
                  joinType: cand.recommendedJoinType,
                })
              }
              title={`${cand.sourceTable}.${cand.leftField} = ${cand.tableName}.${cand.rightField}`}
            >
              + {cand.tableName}
              <span style={{ opacity: 0.72 }}>{cand.title}</span>
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
          <button
            type="button"
            className={`abap-diff-btn sm ${autoFit ? 'active' : 'ghost'}`}
            onClick={() => setAutoFit((v) => !v)}
            title="切换自适应缩放显示完整画布 / 100% 原始尺寸"
          >
            {autoFit ? (scale < 0.99 ? `自适应 ${Math.round(scale * 100)}%` : '自适应') : '100%'}
          </button>
          {joins.length > 0 && (
            <button
              type="button"
              className="abap-diff-btn sm ghost"
              onClick={() => {
                setEditingEdgeAlias(null);
                setPortAnchor(null);
                onResetSingleTable();
              }}
            >
              重置单表
            </button>
          )}
          <button
            type="button"
            className="abap-diff-btn sm primary"
            disabled={busy}
            onClick={onApplyQuery}
          >
            应用查询
          </button>
          <button type="button" className="abap-diff-btn sm ghost" onClick={onClose}>
            收起
          </button>
        </div>
      </div>

      {/* Interactive SVG + HTML Nodes Stage (auto-sized & auto-fitted) */}
      <div
        ref={stageRef}
        className="abap-er-stage"
        style={{
          maxHeight: stageBox.maxHeight,
          height: Math.min(stageBox.maxHeight, scaledHeight + 2),
        }}
      >
        <div
          style={{
            width: scaledWidth,
            height: scaledHeight,
            position: 'relative',
          }}
        >
          <div
            className="abap-er-world"
            style={{
              width: layout.canvasWidth,
              height: layout.canvasHeight,
              transform: scale < 0.999 ? `scale(${scale})` : undefined,
              transformOrigin: 'top left',
            }}
          >
          {/* Curved SVG Wires */}
          <svg
            className="abap-er-svg"
            width={layout.canvasWidth}
            height={layout.canvasHeight}
          >
            {layout.edges.map((edge) => {
              const isAct = editingEdgeAlias === edge.toAlias;
              return (
                <g key={edge.id}>
                  <path
                    d={edge.pathD}
                    fill="none"
                    stroke={edge.color}
                    strokeWidth={isAct ? 2.5 : 1.75}
                    strokeDasharray={edge.joinType === 'LEFT' ? '5 3' : undefined}
                    opacity={isAct ? 1 : 0.75}
                  />
                  <circle cx={edge.fromX} cy={edge.fromY} r={3.5} fill={edge.color} />
                  <circle cx={edge.toX} cy={edge.toY} r={3.5} fill={edge.color} />
                </g>
              );
            })}
          </svg>

          {/* Interactive Edge Join Pills */}
          {layout.edges.map((edge) => {
            const isAct = editingEdgeAlias === edge.toAlias;
            return (
              <button
                key={`pill-${edge.id}`}
                type="button"
                className={`abap-er-edge-pill ${isAct ? 'active' : ''}`}
                style={{
                  left: edge.midX,
                  top: edge.midY,
                  borderColor: isAct ? edge.color : undefined,
                  color: isAct ? edge.color : undefined,
                }}
                onClick={() => {
                  setPortAnchor(null);
                  setEditingEdgeAlias((cur) => (cur === edge.toAlias ? null : edge.toAlias));
                }}
                title={`${edge.joinType} JOIN · ${edge.onSummary}`}
              >
                <span style={{ fontWeight: 700 }}>{edge.joinType}</span>
                <span style={{ opacity: 0.78 }}>{edge.onSummary}</span>
              </button>
            );
          })}

          {/* Interactive Table Node Cards */}
          {layout.nodes.map((node) => {
            const meta = metaByAlias.get(node.alias);
            const schema = meta?.schema ?? null;
            const rawFields = (schema?.fields ?? []).filter(
              (f) => f.fieldName !== 'MANDT' && f.fieldName !== 'CLIENT',
            );
            const keyPrefix = joins.length > 0 ? `${node.alias}~` : '';
            const searchQ = (nodeSearchMap[node.alias] ?? '').trim().toLowerCase();

            // Sort selected + key fields first so users immediately see active & joinable fields
            const sortedFields = [...rawFields]
              .filter((f) => {
                if (!searchQ) return true;
                return (
                  f.fieldName.toLowerCase().includes(searchQ) ||
                  (f.description ?? '').toLowerCase().includes(searchQ)
                );
              })
              .sort((a, b) => {
                const aSel = Number(selectedSet.has(`${keyPrefix}${a.fieldName}`));
                const bSel = Number(selectedSet.has(`${keyPrefix}${b.fieldName}`));
                if (aSel !== bSel) return bSel - aSel;
                const aKey = Number(Boolean(a.isKey));
                const bKey = Number(Boolean(b.isKey));
                if (aKey !== bKey) return bKey - aKey;
                return a.position - b.position;
              });

            const selCount = rawFields.filter((f) => selectedSet.has(`${keyPrefix}${f.fieldName}`)).length;
            const joinFieldSet = new Set<string>();
            for (const j of joins) {
              for (const p of j.onPairs) {
                if (p.leftAlias === node.alias && p.leftField) joinFieldSet.add(p.leftField);
                if (j.alias === node.alias && p.rightField) joinFieldSet.add(p.rightField);
              }
            }

            return (
              <div
                key={node.alias}
                className="abap-er-node"
                style={{
                  left: node.x,
                  top: node.y,
                  width: node.width,
                  height: node.height,
                  borderTopColor: node.theme.color,
                }}
              >
                <div className="abap-er-node-head" style={{ background: node.theme.soft }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0, flex: 1 }}>
                    <span className="abap-biz-dot" style={{ background: node.theme.color }} />
                    <strong style={{ fontFamily: 'var(--abap-mono)', fontSize: 12 }}>
                      {node.tableName}
                    </strong>
                    {schema?.description && (
                      <span
                        style={{
                          fontSize: 10.5,
                          color: 'var(--abap-text-2)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                        title={schema.description}
                      >
                        {schema.description}
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 3, flexShrink: 0 }}>
                    {rawFields.length > 0 && (
                      <span style={{ fontSize: 10, fontFamily: 'var(--abap-mono)', color: 'var(--abap-text-3)' }}>
                        {selCount || rawFields.length}/{rawFields.length}
                      </span>
                    )}
                    {node.alias !== 'T1' && (
                      <button
                        type="button"
                        className="abap-diff-btn sm ghost"
                        style={{ padding: '0 4px', height: 18, fontSize: 10, color: 'var(--abap-err)' }}
                        onClick={() => {
                          if (editingEdgeAlias === node.alias) setEditingEdgeAlias(null);
                          onRemoveJoin(node.alias);
                        }}
                        title={`移除 ${node.tableName}`}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>

                {rawFields.length > 6 && (
                  <div style={{ padding: '4px 6px 2px' }}>
                    <input
                      type="text"
                      className="abap-diff-search"
                      style={{ height: 22, fontSize: 11, padding: '0 7px' }}
                      placeholder="搜字段..."
                      value={nodeSearchMap[node.alias] ?? ''}
                      onChange={(e) =>
                        setNodeSearchMap((prev) => ({ ...prev, [node.alias]: e.target.value }))
                      }
                    />
                  </div>
                )}

                <div className="abap-er-node-fields">
                  {rawFields.length === 0 ? (
                    <div style={{ padding: '12px 8px', textAlign: 'center' }}>
                      <button
                        type="button"
                        className="abap-diff-btn sm ghost"
                        onClick={() => onEnsureSchema(node.tableName)}
                      >
                        加载字段字典
                      </button>
                    </div>
                  ) : (
                    sortedFields.slice(0, 40).map((f) => {
                      const selectKey = `${keyPrefix}${f.fieldName}`;
                      const checked = selectedSet.has(selectKey);
                      const isLinked = joinFieldSet.has(f.fieldName);
                      const isPortActive =
                        portAnchor?.sourceAlias === node.alias && portAnchor?.fieldName === f.fieldName;
                      return (
                        <div
                          key={f.fieldName}
                          className={`abap-er-field-row ${isLinked ? 'linked' : ''} ${isPortActive ? 'port-active' : ''}`}
                        >
                          <label className="abap-er-field-label" title={`${f.fieldName}${f.description ? ` · ${f.description}` : ''}`}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => onToggleField(selectKey)}
                            />
                            {f.isKey && (
                              <span style={{ color: 'var(--abap-warn)', fontWeight: 700, fontSize: 9.5 }}>K</span>
                            )}
                            <span style={{ fontFamily: 'var(--abap-mono)', fontWeight: isLinked ? 600 : 500 }}>
                              {f.fieldName}
                            </span>
                            {f.description && (
                              <span style={{ color: 'var(--abap-text-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {f.description}
                              </span>
                            )}
                          </label>
                          {joins.length < 5 && (
                            <button
                              type="button"
                              className="abap-er-port-btn"
                              onClick={() =>
                                openFieldPort(node.alias, node.tableName, f.fieldName, f.description)
                              }
                              title={`从 ${node.tableName}.${f.fieldName} 连线关联新表`}
                            >
                              +
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
          </div>
        </div>
      </div>

      {/* Inline Floating Drawer: Edge ON Condition Editor */}
      {editingJoin && (() => {
        const joinIdx = joins.findIndex((j) => j.alias === editingJoin.alias);
        const prevTables = tableMetas.slice(0, joinIdx + 1);
        const rightMeta = metaByAlias.get(editingJoin.alias);
        const leftAliasOptions: CustomSelectOption[] = prevTables.map((pt) => ({
          value: pt.alias,
          label: `${pt.alias} · ${pt.tableName}`,
        }));
        const rightFieldOptions: CustomSelectOption[] = (rightMeta?.schema?.fields ?? [])
          .filter((f) => f.fieldName !== 'MANDT' && f.fieldName !== 'CLIENT')
          .map((f) => ({
            value: f.fieldName,
            label: f.description ? `${f.fieldName} · ${f.description}` : f.fieldName,
            badge: f.isKey ? '主键' : undefined,
          }));

        return (
          <div className="abap-er-subbar">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <strong style={{ fontSize: 12, fontFamily: 'var(--abap-mono)' }}>
                  {editingJoin.tableName} ({editingJoin.alias})
                </strong>
                <div className="abap-diff-segmented">
                  {(['LEFT', 'INNER'] as const).map((jt) => (
                    <button
                      key={jt}
                      type="button"
                      className={`abap-diff-seg-btn ${editingJoin.joinType === jt ? 'active' : ''}`}
                      style={{ height: 21, fontSize: 10.5 }}
                      onClick={() =>
                        onUpdateJoin(editingJoin.alias, (cur) => ({ ...cur, joinType: jt }))
                      }
                    >
                      {jt === 'LEFT' ? 'LEFT 保留主表' : 'INNER 仅交集'}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="abap-diff-btn sm"
                  onClick={() =>
                    onUpdateJoin(editingJoin.alias, (cur) => ({
                      ...cur,
                      onPairs: [
                        ...cur.onPairs,
                        { leftAlias: cur.onPairs[0]?.leftAlias || 'T1', leftField: '', rightField: '' },
                      ],
                    }))
                  }
                >
                  + ON 字段
                </button>
              </div>
              <div style={{ display: 'flex', gap: 5 }}>
                <button
                  type="button"
                  className="abap-diff-btn sm primary"
                  onClick={() => {
                    setEditingEdgeAlias(null);
                    onApplyQuery();
                  }}
                >
                  应用
                </button>
                <button
                  type="button"
                  className="abap-diff-btn sm ghost"
                  onClick={() => setEditingEdgeAlias(null)}
                >
                  ✕
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {editingJoin.onPairs.map((pair, pIdx) => {
                const leftMeta = metaByAlias.get(pair.leftAlias) ?? prevTables[0];
                const leftFieldOptions: CustomSelectOption[] = (leftMeta?.schema?.fields ?? [])
                  .filter((f) => f.fieldName !== 'MANDT' && f.fieldName !== 'CLIENT')
                  .map((f) => ({
                    value: f.fieldName,
                    label: f.description ? `${f.fieldName} · ${f.description}` : f.fieldName,
                    badge: f.isKey ? '主键' : undefined,
                  }));
                const updatePair = (patch: Partial<SapJoinPair>) =>
                  onUpdateJoin(editingJoin.alias, (cur) => ({
                    ...cur,
                    onPairs: cur.onPairs.map((op, i) => (i === pIdx ? { ...op, ...patch } : op)),
                  }));

                return (
                  <div key={pIdx} style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 10.5, fontFamily: 'var(--abap-mono)', color: 'var(--abap-text-3)', width: 22 }}>
                      {pIdx === 0 ? 'ON' : '&'}
                    </span>
                    <CustomSelect
                      minTriggerWidth={112}
                      menuMinWidth={160}
                      options={leftAliasOptions}
                      value={pair.leftAlias}
                      onChange={(val) => updatePair({ leftAlias: val })}
                    />
                    {leftFieldOptions.length > 0 ? (
                      <CustomSelect
                        searchable
                        minTriggerWidth={150}
                        maxTriggerWidth={210}
                        menuMinWidth={240}
                        placeholder="左表字段"
                        options={leftFieldOptions}
                        value={pair.leftField}
                        onChange={(val) => updatePair({ leftField: val })}
                      />
                    ) : (
                      <input
                        type="text"
                        className="abap-diff-search"
                        style={{ width: 120, padding: '0 8px', fontFamily: 'var(--abap-mono)' }}
                        placeholder="左字段"
                        value={pair.leftField}
                        onChange={(e) => updatePair({ leftField: e.target.value.toUpperCase() })}
                      />
                    )}
                    <span style={{ fontSize: 11, color: 'var(--abap-text-3)' }}>=</span>
                    {rightFieldOptions.length > 0 ? (
                      <CustomSelect
                        searchable
                        minTriggerWidth={150}
                        maxTriggerWidth={210}
                        menuMinWidth={240}
                        placeholder="右表字段"
                        options={rightFieldOptions}
                        value={pair.rightField}
                        onChange={(val) => updatePair({ rightField: val })}
                      />
                    ) : (
                      <input
                        type="text"
                        className="abap-diff-search"
                        style={{ width: 120, padding: '0 8px', fontFamily: 'var(--abap-mono)' }}
                        placeholder="右字段"
                        value={pair.rightField}
                        onChange={(e) => updatePair({ rightField: e.target.value.toUpperCase() })}
                      />
                    )}
                    {editingJoin.onPairs.length > 1 && (
                      <button
                        type="button"
                        className="abap-diff-btn sm ghost"
                        style={{ padding: '0 5px', color: 'var(--abap-err)' }}
                        onClick={() =>
                          onUpdateJoin(editingJoin.alias, (cur) => ({
                            ...cur,
                            onPairs: cur.onPairs.filter((_, i) => i !== pIdx),
                          }))
                        }
                      >
                        ✕
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* Inline Floating Drawer: Field Port Quick Linker */}
      {portAnchor && (
        <div className="abap-er-subbar">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 11.5, color: 'var(--abap-text-2)' }}>连线起点</span>
              <code style={{ fontFamily: 'var(--abap-mono)', fontSize: 11.5, color: 'var(--abap-accent)' }}>
                {portAnchor.sourceTable}.{portAnchor.fieldName}
              </code>
              {portAnchor.fieldDesc && (
                <span style={{ fontSize: 11, color: 'var(--abap-text-3)' }}>{portAnchor.fieldDesc}</span>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <input
                type="text"
                className="abap-diff-search"
                style={{ width: 128, height: 24, padding: '0 8px', fontFamily: 'var(--abap-mono)' }}
                placeholder="输入表名如 Z*"
                value={portCustomTable}
                onChange={(e) => setPortCustomTable(e.target.value.toUpperCase())}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && portCustomTable.trim()) {
                    onSmartAddJoin({
                      tableName: portCustomTable.trim(),
                      sourceAlias: portAnchor.sourceAlias,
                      leftField: portAnchor.fieldName,
                      rightField: portAnchor.fieldName,
                    });
                    setPortAnchor(null);
                  }
                }}
              />
              <button
                type="button"
                className="abap-diff-btn sm primary"
                disabled={!portCustomTable.trim() || busy}
                onClick={() => {
                  onSmartAddJoin({
                    tableName: portCustomTable.trim(),
                    sourceAlias: portAnchor.sourceAlias,
                    leftField: portAnchor.fieldName,
                    rightField: portAnchor.fieldName,
                  });
                  setPortAnchor(null);
                }}
              >
                连线
              </button>
              <button
                type="button"
                className="abap-diff-btn sm"
                disabled={portDdicLoading}
                onClick={() => void handleLoadPortDdic()}
              >
                {portDdicLoading ? '检索中…' : '查数据字典 (含Z表)'}
              </button>
              <button
                type="button"
                className="abap-diff-btn sm ghost"
                onClick={() => setPortAnchor(null)}
              >
                ✕
              </button>
            </div>
          </div>

          {portDdicError && <div className="abap-diff-error">{portDdicError}</div>}

          {(portSmartMatches.length > 0 || (portDdicResult && portDdicResult.items.length > 0)) && (
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', maxHeight: 84, overflowY: 'auto' }}>
              {portSmartMatches.map((cand) => (
                <button
                  key={`sm-${cand.tableName}`}
                  type="button"
                  className="abap-biz-preset-chip"
                  disabled={busy}
                  onClick={() => {
                    onSmartAddJoin({
                      tableName: cand.tableName,
                      sourceAlias: portAnchor.sourceAlias,
                      leftField: cand.leftField,
                      rightField: cand.rightField,
                      joinType: cand.recommendedJoinType,
                    });
                    setPortAnchor(null);
                  }}
                >
                  <strong style={{ fontFamily: 'var(--abap-mono)' }}>{cand.tableName}</strong>
                  <span>{cand.title}</span>
                </button>
              ))}
              {(portDdicResult?.items ?? []).slice(0, 18).map((item) => (
                <button
                  key={`ddic-${item.tableName}-${item.fieldName}`}
                  type="button"
                  className="abap-biz-preset-chip"
                  disabled={busy}
                  onClick={() => {
                    onSmartAddJoin({
                      tableName: item.tableName,
                      sourceAlias: portAnchor.sourceAlias,
                      leftField: portAnchor.fieldName,
                      rightField: item.fieldName,
                    });
                    setPortAnchor(null);
                  }}
                >
                  <strong style={{ fontFamily: 'var(--abap-mono)' }}>{item.tableName}</strong>
                  {item.description && <span>{item.description}</span>}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
