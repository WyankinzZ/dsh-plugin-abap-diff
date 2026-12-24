import React from 'react';
import type { SmartJoinCandidate } from '../shared/sap-table-relations.ts';
import type { SapJoinClauseInput } from '../shared/types.ts';
import type { ErTableMetaEntry } from './BizErCanvas.tsx';
import { getErAliasTheme } from './biz-er-layout.ts';

interface BizJoinPipelineBarProps {
  baseTable: string;
  joins: SapJoinClauseInput[];
  tableMetas: ErTableMetaEntry[];
  selectedFields: string[];
  smartJoinCandidates: SmartJoinCandidate[];
  busy?: boolean;
  onScrollToAlias: (alias: string) => void;
  onOpenFieldPicker: (alias: string) => void;
  onToggleJoinType: (alias: string) => void;
  onEditJoinEdge: (alias: string) => void;
  onOpenAddJoin: () => void;
  onSmartAddJoin: (opts: {
    tableName: string;
    sourceAlias?: string;
    leftField?: string;
    rightField?: string;
    joinType?: 'INNER' | 'LEFT';
  }) => void;
  onRemoveJoin: (alias: string) => void;
  onResetSingleTable: () => void;
}

export function BizJoinPipelineBar({
  baseTable,
  joins,
  tableMetas,
  selectedFields,
  smartJoinCandidates,
  busy = false,
  onScrollToAlias,
  onOpenFieldPicker,
  onToggleJoinType,
  onEditJoinEdge,
  onOpenAddJoin,
  onSmartAddJoin,
  onRemoveJoin,
  onResetSingleTable,
}: BizJoinPipelineBarProps) {
  const baseClean = baseTable.trim().toUpperCase();
  const t1Theme = getErAliasTheme('T1');
  const t1Meta = tableMetas.find((m) => m.alias === 'T1');
  const t1Fields = (t1Meta?.schema?.fields ?? []).filter(
    (f) => f.fieldName !== 'MANDT' && f.fieldName !== 'CLIENT',
  );
  const t1Prefix = joins.length > 0 ? 'T1~' : '';
  const t1SelCount = t1Fields.filter((f) => selectedFields.includes(`${t1Prefix}${f.fieldName}`)).length;

  return (
    <div className="abap-biz-pipeline">
      {/* Primary T1 Node */}
      <button
        type="button"
        className="abap-biz-pipe-node"
        style={{ borderColor: t1Theme.border, background: t1Theme.soft }}
        onClick={() => {
          onScrollToAlias('T1');
          onOpenFieldPicker('T1');
        }}
        title={`主表 ${baseClean || '(未填)'}${t1Meta?.schema?.description ? ` · ${t1Meta.schema.description}` : ''}（点击选列/定位）`}
      >
        <span className="abap-biz-dot" style={{ background: t1Theme.color }} />
        <strong style={{ fontFamily: 'var(--abap-mono)' }}>{baseClean || '主表'}</strong>
        {t1Meta?.schema?.description && (
          <span className="abap-biz-pipe-desc">{t1Meta.schema.description}</span>
        )}
        {t1Fields.length > 0 && (
          <span className="abap-biz-pipe-cnt">{t1SelCount || t1Fields.length}列</span>
        )}
      </button>

      {/* Joined Table Nodes + Connectors */}
      {joins.map((j) => {
        const theme = getErAliasTheme(j.alias);
        const meta = tableMetas.find((m) => m.alias === j.alias);
        const jFields = (meta?.schema?.fields ?? []).filter(
          (f) => f.fieldName !== 'MANDT' && f.fieldName !== 'CLIENT',
        );
        const jSelCount = jFields.filter((f) => selectedFields.includes(`${j.alias}~${f.fieldName}`)).length;
        const onSummary =
          j.onPairs
            .filter((p) => p.leftField || p.rightField)
            .map((p) => (p.leftField === p.rightField ? p.leftField : `${p.leftField}=${p.rightField}`))
            .slice(0, 2)
            .join('+') || 'ON';

        return (
          <React.Fragment key={j.alias}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
              <button
                type="button"
                className="abap-biz-pipe-conn"
                onClick={() => onToggleJoinType(j.alias)}
                title="点击切换 LEFT / INNER JOIN"
              >
                {j.joinType}
              </button>
              <button
                type="button"
                className="abap-biz-pipe-conn"
                style={{ opacity: 0.82 }}
                onClick={() => onEditJoinEdge(j.alias)}
                title="点击在关系图中编辑 ON 条件"
              >
                {onSummary}
              </button>
            </div>

            <div
              className="abap-biz-pipe-node"
              style={{ borderColor: theme.border, background: theme.soft }}
            >
              <button
                type="button"
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: 'inherit',
                  padding: 0,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  cursor: 'pointer',
                }}
                onClick={() => {
                  onScrollToAlias(j.alias);
                  onOpenFieldPicker(j.alias);
                }}
                title={`定位到 ${j.tableName} 的列或调整显示列`}
              >
                <span className="abap-biz-dot" style={{ background: theme.color }} />
                <strong style={{ fontFamily: 'var(--abap-mono)' }}>{j.tableName}</strong>
                {meta?.schema?.description && (
                  <span className="abap-biz-pipe-desc">{meta.schema.description}</span>
                )}
                {jFields.length > 0 && (
                  <span className="abap-biz-pipe-cnt">{jSelCount || jFields.length}列</span>
                )}
              </button>
              <button
                type="button"
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--abap-text-3)',
                  cursor: 'pointer',
                  padding: '0 2px',
                  fontSize: 10.5,
                  lineHeight: 1,
                }}
                onClick={() => onRemoveJoin(j.alias)}
                title={`移除 ${j.tableName}`}
              >
                ✕
              </button>
            </div>
          </React.Fragment>
        );
      })}

      {/* + 关联表 */}
      {joins.length < 5 && (
        <button
          type="button"
          className="abap-biz-pipe-add"
          disabled={busy}
          onClick={onOpenAddJoin}
        >
          + 关联表
        </button>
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
      )}

      {joins.length > 0 && (
        <button
          type="button"
          className="abap-diff-btn sm ghost"
          style={{ marginLeft: 'auto', fontSize: 11 }}
          onClick={onResetSingleTable}
        >
          重置单表
        </button>
      )}
    </div>
  );
}
