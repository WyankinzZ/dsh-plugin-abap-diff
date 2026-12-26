import React, { useMemo, useState } from 'react';
import {
  generateDataModelMarkdown,
  generateSelectionScreenMarkdown,
  type AbapDataModel,
  type AbapSelItem,
  type AbapSelectionScreenModel,
} from '../shared/abap-declarative-analyzer.ts';

/* ── 1. Interactive SAP Selection-Screen Simulator (*_SEL) ─────────────────── */

interface AbapSelectionScreenPreviewProps {
  objectName: string;
  model: AbapSelectionScreenModel;
  selectedLine: number | null;
  textPoolMeta?: {
    resolvedFrom?: string;
    language?: string;
    loading?: boolean;
    hasTexts?: boolean;
  } | null;
  onRefreshTexts?: () => void;
  onSelectRange: (startLine: number, endLine: number, title: string, detail?: string) => void;
  onCopyMarkdown?: (md: string, label: string) => void;
}

export const AbapSelectionScreenPreview: React.FC<AbapSelectionScreenPreviewProps> = ({
  objectName,
  model,
  selectedLine,
  textPoolMeta,
  onRefreshTexts,
  onSelectRange,
  onCopyMarkdown,
}) => {
  // Interactive simulated radio group & checkbox states so users can click-test the screen!
  const initialRadios = useMemo(() => {
    const map: Record<string, string> = {};
    for (const blk of model.blocks) {
      for (const it of blk.items) {
        if (it.kind === 'radio' && it.radioGroup) {
          if (!map[it.radioGroup] || it.defaultVal === 'X') {
            map[it.radioGroup] = it.name;
          }
        }
      }
    }
    return map;
  }, [model.blocks]);

  const initialChecks = useMemo(() => {
    const map: Record<string, boolean> = {};
    for (const blk of model.blocks) {
      for (const it of blk.items) {
        if (it.kind === 'checkbox') {
          map[it.name] = it.defaultVal === 'X';
        }
      }
    }
    return map;
  }, [model.blocks]);

  const [radioState, setRadioState] = useState<Record<string, string>>(initialRadios);
  const [checkState, setCheckState] = useState<Record<string, boolean>>(initialChecks);
  const [activeModifFilter, setActiveModifFilter] = useState<string>('ALL');

  const renderControlRow = (it: AbapSelItem) => {
    if (it.kind === 'uline') {
      return <div key={it.id} className="abap-sel-uline" />;
    }
    if (it.kind === 'skip') {
      return <div key={it.id} className="abap-sel-skip" />;
    }

    const isSelected = selectedLine !== null && selectedLine >= it.startLine && selectedLine <= it.endLine;
    const isModifHighlight = activeModifFilter !== 'ALL' && it.modifId === activeModifFilter;
    const isModifDimmed = activeModifFilter !== 'ALL' && it.modifId !== activeModifFilter;

    const handleRowClick = () => {
      onSelectRange(
        it.startLine,
        it.endLine,
        `${it.name} · ${it.label}`,
        [it.typeRef, it.modifId ? `MODIF ID ${it.modifId}` : '', it.obligatory ? '必输' : '']
          .filter(Boolean)
          .join(' · '),
      );
    };

    return (
      <div
        key={it.id}
        className={`abap-sel-row ${isSelected ? 'selected' : ''} ${isModifHighlight ? 'modif-hi' : ''} ${isModifDimmed ? 'dimmed' : ''} ${it.noDisplay ? 'hidden-fld' : ''}`}
        onClick={handleRowClick}
      >
        <div className="abap-sel-label-col">
          <span className="abap-sel-label-txt" title={it.label}>
            {it.obligatory && <span className="abap-sel-req">*</span>}
            {it.label}
          </span>
          {it.label.toUpperCase() !== it.name.toUpperCase() && (
            <span className="abap-sel-tech-name">{it.name}</span>
          )}
        </div>

        <div className="abap-sel-widget-col">
          {it.kind === 'select_option' && (
            <div className="abap-sel-range-box">
              <span className="abap-sel-fake-input">{it.defaultVal || ''}</span>
              {!it.noIntervals && (
                <>
                  <span className="abap-sel-to">到</span>
                  <span className="abap-sel-fake-input" />
                </>
              )}
              {!it.noExtension && (
                <span className="abap-sel-multi-btn" title="多值选择">
                  ↗
                </span>
              )}
            </div>
          )}

          {it.kind === 'parameter' && (
            <div className="abap-sel-range-box">
              <span className="abap-sel-fake-input wide">{it.defaultVal || ''}</span>
            </div>
          )}

          {it.kind === 'listbox' && (
            <div className="abap-sel-range-box">
              <span className="abap-sel-fake-input wide">
                {it.defaultVal || '下拉列表'}
                <span style={{ float: 'right', opacity: 0.6 }}>▾</span>
              </span>
            </div>
          )}

          {it.kind === 'radio' && (
            <label
              className="abap-sel-toggle-label"
              onClick={(e) => {
                e.stopPropagation();
                if (it.radioGroup) {
                  setRadioState((prev) => ({ ...prev, [it.radioGroup!]: it.name }));
                }
                handleRowClick();
              }}
            >
              <input
                type="radio"
                name={`sim-rg-${it.radioGroup || 'default'}`}
                checked={(radioState[it.radioGroup || ''] ?? initialRadios[it.radioGroup || '']) === it.name}
                readOnly
              />
              <span>单选组 {it.radioGroup}</span>
              {it.userCommand && <span className="abap-flow-mini-tag">UCOMM:{it.userCommand}</span>}
            </label>
          )}

          {it.kind === 'checkbox' && (
            <label
              className="abap-sel-toggle-label"
              onClick={(e) => {
                e.stopPropagation();
                setCheckState((prev) => ({
                  ...prev,
                  [it.name]: !(prev[it.name] ?? initialChecks[it.name]),
                }));
                handleRowClick();
              }}
            >
              <input
                type="checkbox"
                checked={checkState[it.name] ?? initialChecks[it.name] ?? false}
                readOnly
              />
              <span>复选框</span>
              {it.userCommand && <span className="abap-flow-mini-tag">UCOMM:{it.userCommand}</span>}
            </label>
          )}

          {it.kind === 'button' && (
            <span className="abap-sel-sim-btn">{it.label}</span>
          )}

          {it.kind === 'comment' && (
            <span style={{ fontSize: 11.5, color: 'var(--abap-text-2)' }}>{it.label}</span>
          )}
        </div>

        <div className="abap-sel-meta-col">
          {it.typeRef && <span className="abap-flow-mini-tag">{it.typeRef}</span>}
          {it.modifId && <span className="abap-flow-mini-tag modif">MODIF:{it.modifId}</span>}
          {it.noDisplay && <span className="abap-flow-mini-tag err">隐藏</span>}
          <span className="abap-flow-node-line">L{it.startLine}</span>
        </div>
      </div>
    );
  };

  return (
    <div className="abap-decl-canvas">
      <div className="abap-decl-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <strong style={{ fontSize: 12.5 }}>选择屏幕预览</strong>
          <span className="abap-flow-stat">{model.blocks.length} 区块</span>
          <span className="abap-flow-stat">{model.totalControls} 控件</span>
          {textPoolMeta?.loading ? (
            <span className="abap-detective-chip-mono">同步 SAP 文本中...</span>
          ) : textPoolMeta?.hasTexts ? (
            <span className="abap-flow-mini-tag ok">
              SAP 文本池 · {textPoolMeta.resolvedFrom || objectName}
              {textPoolMeta.language ? ` (${textPoolMeta.language})` : ''}
            </span>
          ) : null}
          {model.modifIds.length > 0 && (
            <>
              <span className="abap-flow-divider" />
              <span style={{ fontSize: 11, color: 'var(--abap-text-3)' }}>MODIF ID:</span>
              <button
                type="button"
                className={`abap-biz-preset-chip ${activeModifFilter === 'ALL' ? 'active' : ''}`}
                onClick={() => setActiveModifFilter('ALL')}
              >
                全部
              </button>
              {model.modifIds.map((mid) => (
                <button
                  key={mid}
                  type="button"
                  className={`abap-biz-preset-chip ${activeModifFilter === mid ? 'active' : ''}`}
                  onClick={() => setActiveModifFilter((cur) => (cur === mid ? 'ALL' : mid))}
                >
                  {mid}
                </button>
              ))}
            </>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {onRefreshTexts && (
            <button
              type="button"
              className="abap-diff-btn sm ghost"
              disabled={Boolean(textPoolMeta?.loading)}
              onClick={onRefreshTexts}
            >
              刷新文本
            </button>
          )}
          {onCopyMarkdown && (
            <button
              type="button"
              className="abap-diff-btn sm"
              onClick={() =>
                onCopyMarkdown(generateSelectionScreenMarkdown(model, objectName), `${objectName} 选择屏幕字段表`)
              }
            >
              复制屏幕字段表
            </button>
          )}
        </div>
      </div>

      <div className="abap-sel-screen-frame">
        <div className="abap-sel-screen-titlebar">
          <span className="abap-sel-exec-btn">F8 执行</span>
          <span style={{ fontFamily: 'var(--abap-mono)', fontSize: 12, fontWeight: 600 }}>
            {objectName}
          </span>
        </div>

        <div className="abap-sel-blocks">
          {model.blocks.map((blk) => (
            <div key={blk.id} className={`abap-sel-block ${blk.framed ? 'framed' : ''}`}>
              <div
                className="abap-sel-block-head"
                onClick={() => onSelectRange(blk.startLine, blk.endLine, blk.title)}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span>{blk.title}</span>
                  {blk.titleRef && !blk.title.includes(blk.titleRef) && (
                    <span className="abap-sel-tech-name">{blk.titleRef}</span>
                  )}
                </span>
                <span className="abap-flow-node-line">
                  L{blk.startLine}-L{blk.endLine}
                </span>
              </div>
              <div className="abap-sel-block-body">{blk.items.map(renderControlRow)}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

/* ── 2. Interactive Data Model & Type-Lineage Canvas (*_TOP) ───────────────── */

interface AbapDataModelCanvasProps {
  objectName: string;
  model: AbapDataModel;
  selectedLine: number | null;
  onSelectRange: (startLine: number, endLine: number, title: string, detail?: string) => void;
  onOpenTable?: (tableName: string) => void;
  onCopyMarkdown?: (md: string, label: string) => void;
}

const GLOBAL_KIND_LABEL: Record<string, string> = {
  itab: '内表',
  struct: '结构/WA',
  object: '对象',
  range: 'RANGE',
  fs: '指针',
  scalar: '变量',
};

export const AbapDataModelCanvas: React.FC<AbapDataModelCanvasProps> = ({
  objectName,
  model,
  selectedLine,
  onSelectRange,
  onOpenTable,
  onCopyMarkdown,
}) => {
  const [focusKey, setFocusKey] = useState<{ kind: 'table' | 'type' | 'global'; name: string } | null>(null);
  const [expandedTypes, setExpandedTypes] = useState<Record<string, boolean>>({});
  const [filterText, setFilterText] = useState('');

  const q = filterText.trim().toLowerCase();

  const visibleTables = useMemo(
    () => model.tables.filter((t) => !q || `${t.name} ${t.subtitle}`.toLowerCase().includes(q)),
    [model.tables, q],
  );
  const visibleTypes = useMemo(
    () =>
      model.types.filter(
        (ty) =>
          !q ||
          `${ty.name} ${ty.comment ?? ''} ${ty.fields.map((f) => `${f.name} ${f.typeRef} ${f.comment ?? ''}`).join(' ')}`
            .toLowerCase()
            .includes(q),
      ),
    [model.types, q],
  );
  const visibleGlobals = useMemo(
    () =>
      model.globals.filter(
        (g) => !q || `${g.name} ${g.typeRef} ${g.comment ?? ''}`.toLowerCase().includes(q),
      ),
    [model.globals, q],
  );

  // Compute linked highlights across the 3 columns when user clicks any table, type, or global var
  const related = useMemo(() => {
    if (!focusKey) return null;
    const tables = new Set<string>();
    const types = new Set<string>();
    const globals = new Set<string>();

    if (focusKey.kind === 'table') {
      tables.add(focusKey.name);
      for (const ty of model.types) {
        if (ty.referencedTables.includes(focusKey.name)) types.add(ty.name);
      }
      for (const g of model.globals) {
        if (g.linkedTable === focusKey.name || (g.linkedTypeName && types.has(g.linkedTypeName))) {
          globals.add(g.name);
        }
      }
    } else if (focusKey.kind === 'type') {
      types.add(focusKey.name);
      const ty = model.types.find((x) => x.name === focusKey.name);
      if (ty) ty.referencedTables.forEach((t) => tables.add(t));
      for (const g of model.globals) {
        if (g.linkedTypeName === focusKey.name) globals.add(g.name);
      }
    } else if (focusKey.kind === 'global') {
      globals.add(focusKey.name);
      const g = model.globals.find((x) => x.name === focusKey.name);
      if (g?.linkedTable) tables.add(g.linkedTable);
      if (g?.linkedTypeName) {
        types.add(g.linkedTypeName);
        const ty = model.types.find((x) => x.name === g.linkedTypeName);
        if (ty) ty.referencedTables.forEach((t) => tables.add(t));
      }
    }
    return { tables, types, globals };
  }, [focusKey, model.globals, model.types]);

  return (
    <div className="abap-decl-canvas" onClick={() => setFocusKey(null)}>
      <div className="abap-decl-bar" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <strong style={{ fontSize: 12.5 }}>数据定义与血缘模型</strong>
          <span className="abap-flow-stat">表 {model.tables.length}</span>
          <span className="abap-flow-stat">结构 {model.types.length}</span>
          <span className="abap-flow-stat">全局数据 {model.globals.length}</span>
          {model.constants.length > 0 && (
            <span className="abap-flow-stat">常量 {model.constants.length}</span>
          )}
          <input
            type="text"
            className="abap-diff-search"
            style={{ width: 170, paddingLeft: 8 }}
            placeholder="过滤表名 / 结构 / 字段"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
          />
          {focusKey && (
            <button
              type="button"
              className="abap-diff-btn sm ghost"
              onClick={() => setFocusKey(null)}
            >
              取消聚焦
            </button>
          )}
        </div>

        {onCopyMarkdown && (
          <button
            type="button"
            className="abap-diff-btn sm"
            onClick={() =>
              onCopyMarkdown(generateDataModelMarkdown(model, objectName), `${objectName} 数据模型字典`)
            }
          >
            复制数据字典
          </button>
        )}
      </div>

      {/* 3-Column Data Lineage Board */}
      <div className="abap-dm-grid">
        {/* Col 1: SAP Source Tables & OO Classes */}
        <div className="abap-dm-col">
          <div className="abap-dm-col-head">
            <span>引用 SAP 表与对象</span>
            <span className="abap-flow-lane-cnt">{visibleTables.length + model.classes.length}</span>
          </div>
          <div className="abap-dm-col-body">
            {visibleTables.map((t) => {
              const isFocus = focusKey?.kind === 'table' && focusKey.name === t.name;
              const isDim = Boolean(related && !related.tables.has(t.name));
              return (
                <div
                  key={t.name}
                  className={`abap-dm-card kind-table ${isFocus ? 'selected' : ''} ${isDim ? 'dimmed' : ''}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setFocusKey((cur) =>
                      cur?.kind === 'table' && cur.name === t.name ? null : { kind: 'table', name: t.name },
                    );
                    onSelectRange(t.line, t.line, t.name, t.subtitle);
                  }}
                >
                  <div className="abap-flow-node-top">
                    <strong style={{ fontFamily: 'var(--abap-mono)', fontSize: 12 }}>{t.name}</strong>
                    <span className="abap-flow-mini-tag">引用 {t.refCount}</span>
                  </div>
                  <div className="abap-flow-node-sub">{t.subtitle}</div>
                  <div className="abap-flow-node-foot">
                    <span className="abap-flow-node-line">L{t.line}</span>
                    {onOpenTable && (
                      <button
                        type="button"
                        className="abap-flow-inline-act"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenTable(t.name);
                        }}
                      >
                        查表
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            {model.classes.map((cls) => (
              <div
                key={cls.name}
                className="abap-dm-card kind-class"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectRange(cls.line, cls.line, cls.name, 'OO 类引用');
                }}
              >
                <div className="abap-flow-node-top">
                  <strong style={{ fontFamily: 'var(--abap-mono)', fontSize: 11.5 }}>{cls.name}</strong>
                  <span className="abap-flow-mini-tag">CLASS</span>
                </div>
                <span className="abap-flow-node-line">L{cls.line}</span>
              </div>
            ))}

            {visibleTables.length === 0 && model.classes.length === 0 && (
              <div className="abap-detective-empty-box">未引用外部表</div>
            )}
          </div>
        </div>

        {/* Col 2: Custom Structure Blueprints (TYPES: BEGIN OF) */}
        <div className="abap-dm-col">
          <div className="abap-dm-col-head">
            <span>自定义结构 (TYPES)</span>
            <span className="abap-flow-lane-cnt">{visibleTypes.length}</span>
          </div>
          <div className="abap-dm-col-body">
            {visibleTypes.map((ty) => {
              const isFocus = focusKey?.kind === 'type' && focusKey.name === ty.name;
              const isDim = Boolean(related && !related.types.has(ty.name));
              const isExp = Boolean(expandedTypes[ty.id]);
              const shownFields = isExp ? ty.fields : ty.fields.slice(0, 6);
              return (
                <div
                  key={ty.id}
                  className={`abap-dm-card kind-type ${isFocus ? 'selected' : ''} ${isDim ? 'dimmed' : ''}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setFocusKey((cur) =>
                      cur?.kind === 'type' && cur.name === ty.name ? null : { kind: 'type', name: ty.name },
                    );
                    onSelectRange(ty.startLine, ty.endLine, `TYPES ${ty.name}`, ty.comment);
                  }}
                >
                  <div className="abap-flow-node-top">
                    <strong style={{ fontFamily: 'var(--abap-mono)', fontSize: 12 }}>{ty.name}</strong>
                    <span className="abap-flow-mini-tag">{ty.fields.length} 字段</span>
                  </div>
                  {ty.comment && <div className="abap-flow-node-sub">{ty.comment}</div>}
                  {ty.referencedTables.length > 0 && (
                    <div className="abap-flow-node-tags">
                      {ty.referencedTables.slice(0, 5).map((rt) => (
                        <span key={rt} className="abap-flow-mini-tag">
                          ← {rt}
                        </span>
                      ))}
                    </div>
                  )}
                  {shownFields.length > 0 && (
                    <div className="abap-dm-field-list">
                      {shownFields.map((fld) => (
                        <div
                          key={`${fld.name}-${fld.line}`}
                          className={`abap-dm-field-row ${selectedLine === fld.line ? 'hit' : ''}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectRange(fld.line, fld.line, `${ty.name}-${fld.name}`, `${fld.typeRef} ${fld.comment || ''}`);
                          }}
                        >
                          <span className="abap-dm-fname">{fld.name}</span>
                          <span className="abap-dm-ftype">{fld.typeRef}</span>
                          {fld.comment && <span className="abap-dm-fcmt">{fld.comment}</span>}
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="abap-flow-node-foot">
                    <span className="abap-flow-node-line">
                      L{ty.startLine}-L{ty.endLine}
                    </span>
                    {ty.fields.length > 6 && (
                      <button
                        type="button"
                        className="abap-flow-inline-act"
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpandedTypes((prev) => ({ ...prev, [ty.id]: !prev[ty.id] }));
                        }}
                      >
                        {isExp ? '收起' : `展开全部 (${ty.fields.length})`}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {visibleTypes.length === 0 && (
              <div className="abap-detective-empty-box">未定义自定义结构</div>
            )}
          </div>
        </div>

        {/* Col 3: Runtime Global Containers (DATA / CONSTANTS) */}
        <div className="abap-dm-col">
          <div className="abap-dm-col-head">
            <span>全局内表 / 变量 / 常量</span>
            <span className="abap-flow-lane-cnt">{visibleGlobals.length + model.constants.length}</span>
          </div>
          <div className="abap-dm-col-body">
            {visibleGlobals.map((g) => {
              const isFocus = focusKey?.kind === 'global' && focusKey.name === g.name;
              const isDim = Boolean(related && !related.globals.has(g.name));
              return (
                <div
                  key={g.id}
                  className={`abap-dm-card kind-global-${g.kind} ${isFocus ? 'selected' : ''} ${isDim ? 'dimmed' : ''}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setFocusKey((cur) =>
                      cur?.kind === 'global' && cur.name === g.name ? null : { kind: 'global', name: g.name },
                    );
                    onSelectRange(g.line, g.line, g.name, `${g.typeRef} ${g.comment || ''}`);
                  }}
                >
                  <div className="abap-flow-node-top">
                    <strong style={{ fontFamily: 'var(--abap-mono)', fontSize: 12 }}>{g.name}</strong>
                    <span className={`abap-flow-mini-tag ${g.kind === 'itab' ? 'ok' : ''}`}>
                      {GLOBAL_KIND_LABEL[g.kind] || g.kind}
                    </span>
                  </div>
                  <div className="abap-flow-node-sub" style={{ fontFamily: 'var(--abap-mono)' }}>
                    {g.typeRef}
                  </div>
                  {g.comment && <div className="abap-flow-node-sub">{g.comment}</div>}
                  <div className="abap-flow-node-foot">
                    <span className="abap-flow-node-line">L{g.line}</span>
                    {g.linkedTypeName && <span className="abap-flow-mini-tag">← {g.linkedTypeName}</span>}
                    {!g.linkedTypeName && g.linkedTable && (
                      <span className="abap-flow-mini-tag">← {g.linkedTable}</span>
                    )}
                  </div>
                </div>
              );
            })}

            {model.constants.length > 0 && (
              <div className="abap-dm-const-box">
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--abap-text-2)', marginBottom: 4 }}>
                  常量 ({model.constants.length})
                </div>
                {model.constants.map((c) => (
                  <div
                    key={c.id}
                    className={`abap-dm-field-row ${selectedLine === c.line ? 'hit' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectRange(c.line, c.line, c.name, `VALUE ${c.value || ''}`);
                    }}
                  >
                    <span className="abap-dm-fname">{c.name}</span>
                    <span className="abap-dm-ftype">{c.value || ''}</span>
                    {c.comment && <span className="abap-dm-fcmt">{c.comment}</span>}
                  </div>
                ))}
              </div>
            )}

            {visibleGlobals.length === 0 && model.constants.length === 0 && (
              <div className="abap-detective-empty-box">未定义全局变量</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
