import React, { useEffect, useMemo, useRef, useState } from 'react';
import { buildWhereFromFilters } from '../shared/sap-business-guards.ts';
import { suggestPeekTabsForRow, type PeekTabSpec } from '../shared/sap-table-relations.ts';
import type { SapTableColumnMeta, SapTableQueryResult } from '../shared/types.ts';
import { abapDiffApi } from './api.ts';

interface BizPeekDrawerProps {
  serverName: string;
  primaryTable: string;
  row: Record<string, unknown>;
  rowIndex: number;
  totalRows: number;
  columns: SapTableColumnMeta[];
  onStepRow: (nextIdx: number) => void;
  onClose: () => void;
  onPromoteToMain: (spec: { tableName: string; targetField: string; matchValue: string }) => void;
  onMergeIntoJoin: (spec: {
    sourceAlias: string;
    sourceField: string;
    targetTable: string;
    targetField: string;
  }) => void;
  onExportCsv: (
    filename: string,
    cols: SapTableColumnMeta[],
    rows: Array<Record<string, unknown>>,
  ) => void;
}

export function BizPeekDrawer({
  serverName,
  primaryTable,
  row,
  rowIndex,
  totalRows,
  columns,
  onStepRow,
  onClose,
  onPromoteToMain,
  onMergeIntoJoin,
  onExportCsv,
}: BizPeekDrawerProps) {
  const autoTabs = useMemo(
    () => suggestPeekTabsForRow(primaryTable, row, columns),
    [columns, primaryTable, row],
  );
  const [customTabs, setCustomTabs] = useState<
    Array<{ tableName: string; sourceField: string; targetField: string }>
  >([]);
  const [activeTable, setActiveTable] = useState<string>('');
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customTargetTable, setCustomTargetTable] = useState('');
  const [customSourceCol, setCustomSourceCol] = useState('');
  const [customTargetField, setCustomTargetField] = useState('');
  const [copiedCell, setCopiedCell] = useState<string | null>(null);

  const cacheRef = useRef<Map<string, SapTableQueryResult>>(new Map());
  const [result, setResult] = useState<SapTableQueryResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hitCounts, setHitCounts] = useState<Record<string, number>>({});

  // Merge auto tabs + user custom tabs resolved against current row values
  const allTabs = useMemo<PeekTabSpec[]>(() => {
    const list: PeekTabSpec[] = [...autoTabs];
    const seen = new Set(list.map((t) => t.tableName));
    for (const ct of customTabs) {
      if (seen.has(ct.tableName)) continue;
      const col = columns.find((c) => (c.sourceField || c.name) === ct.sourceField || c.name === ct.sourceField);
      const rawVal = col ? row[col.name] : row[ct.sourceField];
      const matchValue = rawVal === null || rawVal === undefined ? '' : String(rawVal).trim();
      if (!matchValue) continue;
      seen.add(ct.tableName);
      list.push({
        id: `custom:${ct.tableName}:${ct.targetField}:${matchValue}`,
        tableName: ct.tableName,
        title: '自定义关联表',
        reason: `按 ${ct.sourceField} = ${matchValue} 透视`,
        sourceAlias: col?.sourceAlias || 'T1',
        sourceTable: col?.sourceTable || primaryTable,
        sourceField: col?.sourceField || ct.sourceField,
        targetField: ct.targetField || ct.sourceField,
        matchValue,
        kind: 'detail',
      });
    }
    return list;
  }, [autoTabs, columns, customTabs, primaryTable, row]);

  // Keep active tab synced when switching rows
  useEffect(() => {
    if (allTabs.length === 0) {
      setActiveTable('');
      return;
    }
    if (!activeTable || !allTabs.some((t) => t.tableName === activeTable)) {
      setActiveTable(allTabs[0].tableName);
    }
  }, [activeTable, allTabs]);

  const activeTab = useMemo(
    () => allTabs.find((t) => t.tableName === activeTable) ?? allTabs[0] ?? null,
    [activeTable, allTabs],
  );

  // Key summary badges of the currently inspected row
  const rowHighlights = useMemo(() => {
    const keyCols = columns.filter(
      (c) => c.isKey && c.name !== 'MANDT' && c.name !== 'CLIENT',
    );
    const picked = (keyCols.length > 0 ? keyCols : columns.filter((c) => c.name !== 'MANDT')).slice(0, 3);
    return picked
      .map((c) => ({
        label: c.label || c.name,
        field: c.sourceField || c.name,
        val: row[c.name] === null || row[c.name] === undefined ? '' : String(row[c.name]).trim(),
      }))
      .filter((item) => item.val.length > 0);
  }, [columns, row]);

  const nonEmptyCols = useMemo(
    () =>
      columns.filter((c) => {
        if (c.name === 'MANDT' || c.name === 'CLIENT') return false;
        const v = row[c.name];
        return v !== null && v !== undefined && String(v).trim().length > 0;
      }),
    [columns, row],
  );

  useEffect(() => {
    if (!customSourceCol && nonEmptyCols.length > 0) {
      const f = nonEmptyCols[0].sourceField || nonEmptyCols[0].name;
      setCustomSourceCol(f);
      setCustomTargetField(f);
    }
  }, [customSourceCol, nonEmptyCols]);

  // Fetch data whenever activeTab / serverName changes
  useEffect(() => {
    if (!activeTab || !serverName) {
      setResult(null);
      setError(null);
      setLoading(false);
      return;
    }
    const cacheKey = `${serverName}|${activeTab.tableName}|${activeTab.targetField}|${activeTab.matchValue}`;
    const cached = cacheRef.current.get(cacheKey);
    if (cached) {
      setResult(cached);
      setError(null);
      setLoading(false);
      setHitCounts((prev) => ({ ...prev, [activeTab.id]: cached.rowCount }));
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    const where = buildWhereFromFilters([
      { field: activeTab.targetField, op: 'eq', value: activeTab.matchValue },
    ]);

    abapDiffApi
      .querySapTableData({
        serverName,
        tableName: activeTab.tableName,
        whereClause: where,
        maxRows: 50,
      })
      .then((res) => {
        if (cancelled) return;
        cacheRef.current.set(cacheKey, res);
        setResult(res);
        setHitCounts((prev) => ({ ...prev, [activeTab.id]: res.rowCount }));
      })
      .catch((err) => {
        if (cancelled) return;
        setResult(null);
        setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeTab, serverName]);

  const handleAddCustomTab = () => {
    const tbl = customTargetTable.trim().toUpperCase();
    const srcF = customSourceCol.trim().toUpperCase();
    const tgtF = (customTargetField.trim() || srcF).toUpperCase();
    if (!tbl || !srcF) return;
    setCustomTabs((prev) => [
      ...prev.filter((t) => t.tableName !== tbl),
      { tableName: tbl, sourceField: srcF, targetField: tgtF },
    ]);
    setActiveTable(tbl);
    setCustomTargetTable('');
    setShowCustomForm(false);
  };

  return (
    <aside className="abap-biz-peek-drawer" aria-label="1:N 主从行透视">
      {/* Header */}
      <div className="abap-biz-peek-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <span className="abap-biz-peek-badge">行透视</span>
          <span style={{ fontSize: 12, fontWeight: 600, fontFamily: 'var(--abap-mono)' }}>
            {primaryTable || '当前表'} #{rowIndex + 1}
          </span>
          <span style={{ fontSize: 10.5, color: 'var(--abap-text-3)' }}>/ {totalRows}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
          <button
            type="button"
            className="abap-diff-btn sm ghost"
            disabled={rowIndex <= 0}
            onClick={() => onStepRow(rowIndex - 1)}
            title="透视上一行"
          >
            ↑
          </button>
          <button
            type="button"
            className="abap-diff-btn sm ghost"
            disabled={rowIndex >= totalRows - 1}
            onClick={() => onStepRow(rowIndex + 1)}
            title="透视下一行"
          >
            ↓
          </button>
          <button
            type="button"
            className="abap-diff-btn sm ghost"
            onClick={onClose}
            title="关闭透视抽屉"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Active Row Key Summary */}
      {rowHighlights.length > 0 && (
        <div className="abap-biz-peek-keys">
          {rowHighlights.map((item) => (
            <span key={item.field} className="abap-biz-peek-key-pill" title={`${item.field} = ${item.val}`}>
              <span style={{ color: 'var(--abap-text-3)' }}>{item.label}:</span>
              <strong style={{ fontFamily: 'var(--abap-mono)' }}>{item.val}</strong>
            </span>
          ))}
        </div>
      )}

      {/* Related Table Tabs */}
      <div className="abap-biz-peek-tabs">
        {allTabs.map((tab) => {
          const isAct = activeTab?.tableName === tab.tableName;
          const cnt = hitCounts[tab.id];
          return (
            <button
              key={tab.tableName}
              type="button"
              className={`abap-biz-peek-tab ${isAct ? 'active' : ''}`}
              onClick={() => setActiveTable(tab.tableName)}
              title={`${tab.tableName}（${tab.title}）：按 ${tab.targetField} = ${tab.matchValue}`}
            >
              <span style={{ fontFamily: 'var(--abap-mono)', fontWeight: 600 }}>{tab.tableName}</span>
              <span style={{ fontSize: 10, opacity: 0.78 }}>{tab.title}</span>
              {typeof cnt === 'number' && (
                <span className="abap-biz-peek-cnt">{cnt}</span>
              )}
            </button>
          );
        })}
        <button
          type="button"
          className={`abap-biz-peek-tab add ${showCustomForm ? 'active' : ''}`}
          onClick={() => setShowCustomForm((v) => !v)}
          title="自定义要透视的关联表（支持 Z* 表）"
        >
          + 透视表
        </button>
      </div>

      {/* Inline Custom Peek Tab Form */}
      {showCustomForm && (
        <div className="abap-biz-peek-custom">
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
            <select
              className="abap-diff-btn sm"
              style={{ maxWidth: 140 }}
              value={customSourceCol}
              onChange={(e) => {
                setCustomSourceCol(e.target.value);
                if (!customTargetField || customTargetField === customSourceCol) {
                  setCustomTargetField(e.target.value);
                }
              }}
              title="选择当前行带出的字段"
            >
              {nonEmptyCols.map((c) => {
                const sf = c.sourceField || c.name;
                return (
                  <option key={c.name} value={sf}>
                    {sf}: {String(row[c.name] ?? '').slice(0, 14)}
                  </option>
                );
              })}
            </select>
            <span style={{ fontSize: 11, color: 'var(--abap-text-3)' }}>→</span>
            <input
              type="text"
              className="abap-diff-search"
              style={{ width: 96, paddingLeft: 7, fontFamily: 'var(--abap-mono)' }}
              placeholder="目标表如 Z*"
              value={customTargetTable}
              onChange={(e) => setCustomTargetTable(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddCustomTab();
              }}
              autoFocus
            />
            <input
              type="text"
              className="abap-diff-search"
              style={{ width: 82, paddingLeft: 7, fontFamily: 'var(--abap-mono)' }}
              placeholder="目标字段"
              value={customTargetField}
              onChange={(e) => setCustomTargetField(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddCustomTab();
              }}
            />
            <button
              type="button"
              className="abap-diff-btn sm primary"
              disabled={!customTargetTable.trim()}
              onClick={handleAddCustomTab}
            >
              透视
            </button>
          </div>
        </div>
      )}

      {/* Active Tab Action Bar & Result Grid */}
      {activeTab ? (
        <>
          <div className="abap-biz-peek-actions">
            <div style={{ fontSize: 11, color: 'var(--abap-text-2)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              <code style={{ fontFamily: 'var(--abap-mono)', color: 'var(--abap-accent)' }}>
                {activeTab.targetField} = {activeTab.matchValue}
              </code>
              {result && (
                <span style={{ marginLeft: 6 }}>
                  · <strong>{result.rowCount}</strong> 条{result.truncated ? '+' : ''}
                </span>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
              <button
                type="button"
                className="abap-diff-btn sm"
                onClick={() =>
                  onMergeIntoJoin({
                    sourceAlias: activeTab.sourceAlias,
                    sourceField: activeTab.sourceField,
                    targetTable: activeTab.tableName,
                    targetField: activeTab.targetField,
                  })
                }
                title="将该表并入左侧多表联查展平导出"
              >
                + 并入联查
              </button>
              <button
                type="button"
                className="abap-diff-btn sm"
                onClick={() =>
                  onPromoteToMain({
                    tableName: activeTab.tableName,
                    targetField: activeTab.targetField,
                    matchValue: activeTab.matchValue,
                  })
                }
                title="放大为主表继续钻取"
              >
                ↗ 放大
              </button>
              {result && result.rows.length > 0 && (
                <button
                  type="button"
                  className="abap-diff-btn sm ghost"
                  onClick={() =>
                    onExportCsv(
                      `${activeTab.tableName}_${activeTab.matchValue}_${serverName}.csv`,
                      result.columns,
                      result.rows,
                    )
                  }
                  title="导出此透视子表 CSV"
                >
                  CSV
                </button>
              )}
            </div>
          </div>

          <div className="abap-biz-peek-body">
            {loading && (
              <div className="abap-biz-peek-state">正在从 SAP 透视 {activeTab.tableName} 明细…</div>
            )}
            {!loading && error && (
              <div className="abap-diff-error" style={{ margin: 8 }}>
                {error}
              </div>
            )}
            {!loading && !error && result && result.rows.length === 0 && (
              <div className="abap-biz-peek-state">
                {activeTab.tableName} 中未查到 {activeTab.targetField} = {activeTab.matchValue} 的关联记录
              </div>
            )}
            {!loading && !error && result && result.rows.length > 0 && (
              <table className="abap-biz-table compact">
                <thead>
                  <tr>
                    <th style={{ width: 28, cursor: 'default' }}>#</th>
                    {result.columns
                      .filter((c) => c.name !== 'MANDT' && c.name !== 'CLIENT')
                      .map((c) => (
                        <th key={c.name} style={{ cursor: 'default' }}>
                          <div>
                            {c.isKey && <span style={{ color: 'var(--abap-warn)', marginRight: 2 }}>K</span>}
                            {c.label || c.name}
                          </div>
                          {c.label && c.label !== c.name && (
                            <span className="abap-biz-th-sub">{c.name}</span>
                          )}
                        </th>
                      ))}
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((r, rIdx) => (
                    <tr key={rIdx}>
                      <td style={{ color: 'var(--abap-text-3)' }}>{rIdx + 1}</td>
                      {result.columns
                        .filter((c) => c.name !== 'MANDT' && c.name !== 'CLIENT')
                        .map((c) => {
                          const v = r[c.name] === null || r[c.name] === undefined ? '' : String(r[c.name]);
                          const cellId = `${rIdx}:${c.name}`;
                          return (
                            <td
                              key={c.name}
                              title={v ? `${v}（点击复制）` : ''}
                              style={{ cursor: v ? 'pointer' : 'default' }}
                              onClick={() => {
                                if (!v) return;
                                if (typeof navigator !== 'undefined' && navigator.clipboard) {
                                  void navigator.clipboard.writeText(v);
                                  setCopiedCell(cellId);
                                  setTimeout(() => {
                                    setCopiedCell((cur) => (cur === cellId ? null : cur));
                                  }, 900);
                                }
                              }}
                            >
                              {copiedCell === cellId ? (
                                <span style={{ color: 'var(--abap-accent)' }}>已复制</span>
                              ) : (
                                v
                              )}
                            </td>
                          );
                        })}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      ) : (
        <div className="abap-biz-peek-state">
          未自动识别到该行的预设子表，点击上方「+ 透视表」即可指定任意关联表（支持 Z* 表）。
        </div>
      )}
    </aside>
  );
}
