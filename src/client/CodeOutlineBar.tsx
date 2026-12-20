import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { CodeOutlineItem } from './diff-engine.ts';

interface CodeOutlineBarProps {
  items: CodeOutlineItem[];
  isDiffMode: boolean;
  highlightedLineNo?: number | null;
  onJumpToLine: (lineNo: number) => void;
}

const KIND_LETTER: Record<CodeOutlineItem['kind'], string> = {
  class: 'C',
  interface: 'I',
  section: 'S',
  method: 'M',
  form: 'F',
  function: 'ƒ',
  event: 'E',
  cds: 'V',
  module: 'P',
};

function formatShortOutlineLabel(
  item: CodeOutlineItem,
  duplicateClassIndex: number,
  duplicateClassTotal: number,
): string {
  const raw = item.label.trim();
  if (item.kind === 'section') {
    if (/^PUBLIC/i.test(raw)) return 'public';
    if (/^PROTECTED/i.test(raw)) return 'protected';
    if (/^PRIVATE/i.test(raw)) return 'private';
    return raw.toLowerCase();
  }
  const stripped = raw
    .replace(/^(?:CLASS|METHOD|FORM|FUNCTION|INTERFACE|MODULE|BEHAVIOR|DEFINE|MAPPING)\s+/i, '')
    .trim();

  if (item.kind === 'class' && duplicateClassTotal >= 2) {
    return `${stripped} ${duplicateClassIndex === 0 ? '(def)' : '(impl)'}`;
  }
  return stripped || raw;
}

export function CodeOutlineBar({
  items,
  isDiffMode,
  highlightedLineNo,
  onJumpToLine,
}: CodeOutlineBarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [onlyChanged, setOnlyChanged] = useState(true);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');
  const barRef = useRef<HTMLDivElement>(null);
  const pickerInputRef = useRef<HTMLInputElement>(null);

  const hasAnyChanged = useMemo(
    () => items.some((it) => it.additions > 0 || it.deletions > 0),
    [items],
  );

  const visibleItems = useMemo(() => {
    if (!isDiffMode || !onlyChanged || !hasAnyChanged) return items;
    return items.filter((it) => it.additions > 0 || it.deletions > 0);
  }, [items, isDiffMode, onlyChanged, hasAnyChanged]);

  const classCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const it of visibleItems) {
      if (it.kind === 'class') {
        const key = it.label.toLowerCase();
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    return counts;
  }, [visibleItems]);

  const formattedEntries = useMemo(() => {
    const seenClass = new Map<string, number>();
    return visibleItems.map((it) => {
      const classKey = it.label.toLowerCase();
      const dupIdx = it.kind === 'class' ? (seenClass.get(classKey) ?? 0) : 0;
      if (it.kind === 'class') seenClass.set(classKey, dupIdx + 1);
      const shortLabel = formatShortOutlineLabel(
        it,
        dupIdx,
        it.kind === 'class' ? (classCounts.get(classKey) ?? 1) : 1,
      );
      return { item: it, shortLabel };
    });
  }, [visibleItems, classCounts]);

  const filteredPickerEntries = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    if (!q) return formattedEntries;
    return formattedEntries.filter(
      ({ item, shortLabel }) =>
        shortLabel.toLowerCase().includes(q) ||
        item.label.toLowerCase().includes(q) ||
        String(item.lineNo).includes(q),
    );
  }, [formattedEntries, pickerQuery]);

  useEffect(() => {
    if (!pickerOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!barRef.current?.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPickerOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [pickerOpen]);

  if (items.length === 0) return null;

  return (
    <div ref={barRef} className="abap-outline-bar">
      <div className="abap-outline-head">
        <button
          type="button"
          className="abap-outline-toggle"
          onClick={() => setCollapsed((v) => !v)}
          title={collapsed ? '展开代码大纲' : '收起代码大纲'}
        >
          {collapsed ? '▸' : '▾'} 大纲 {items.length}
        </button>

        <button
          type="button"
          className={`abap-outline-filter ${pickerOpen ? 'active' : ''}`}
          onClick={() => {
            setPickerOpen((v) => {
              const next = !v;
              if (next) {
                setPickerQuery('');
                setTimeout(() => pickerInputRef.current?.focus(), 20);
              }
              return next;
            });
          }}
          title="打开搜索定位浮层，一键跳到任意方法 / FORM / 区段"
        >
          定位 ▾
        </button>

        {!collapsed && isDiffMode && hasAnyChanged && (
          <button
            type="button"
            className={`abap-outline-filter ${onlyChanged ? 'active' : ''}`}
            onClick={() => setOnlyChanged((v) => !v)}
            title={onlyChanged ? '当前仅显示变动块，点击显示全部' : '点击仅显示变动块'}
          >
            {onlyChanged ? '仅变动' : '全部'}
          </button>
        )}
      </div>

      {!collapsed && (
        <div className="abap-outline-chips">
          {formattedEntries.map(({ item: it, shortLabel }) => {
            const changed = it.additions > 0 || it.deletions > 0;
            const active = highlightedLineNo === it.lineNo;
            return (
              <button
                key={it.id}
                type="button"
                className={`abap-outline-chip ${changed ? 'changed' : ''} ${active ? 'active' : ''}`}
                onClick={() => onJumpToLine(it.lineNo)}
                title={`${it.label} · 第 ${it.lineNo} 行${changed ? ` (+${it.additions}/-${it.deletions})` : ''}`}
              >
                <span className={`abap-outline-kind k-${it.kind}`}>{KIND_LETTER[it.kind]}</span>
                <span>{shortLabel}</span>
                {changed && (
                  <span className="abap-outline-stat">
                    {it.additions > 0 && <span className="abap-diff-stat-add">+{it.additions}</span>}
                    {it.deletions > 0 && <span className="abap-diff-stat-del">-{it.deletions}</span>}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {pickerOpen && (
        <div className="abap-outline-popover">
          <div style={{ padding: 6, borderBottom: '1px solid var(--abap-border)', display: 'flex', gap: 6, alignItems: 'center' }}>
            <input
              ref={pickerInputRef}
              type="text"
              className="abap-diff-search"
              style={{ flex: 1, paddingLeft: 8 }}
              placeholder="输入方法 / FORM / 区段名或行号快速定位…"
              value={pickerQuery}
              onChange={(e) => setPickerQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && filteredPickerEntries.length > 0) {
                  e.preventDefault();
                  onJumpToLine(filteredPickerEntries[0].item.lineNo);
                  setPickerOpen(false);
                }
              }}
            />
            <span style={{ fontSize: 11, color: 'var(--abap-text-3)', whiteSpace: 'nowrap' }}>
              {filteredPickerEntries.length}/{formattedEntries.length}
            </span>
          </div>
          <div className="abap-outline-popover-list">
            {filteredPickerEntries.length === 0 ? (
              <div style={{ padding: 12, fontSize: 11.5, color: 'var(--abap-text-3)', textAlign: 'center' }}>
                无匹配大纲符号
              </div>
            ) : (
              filteredPickerEntries.map(({ item: it, shortLabel }) => {
                const changed = it.additions > 0 || it.deletions > 0;
                const active = highlightedLineNo === it.lineNo;
                return (
                  <button
                    key={`pop:${it.id}`}
                    type="button"
                    className={`abap-outline-popover-item ${active ? 'active' : ''}`}
                    onClick={() => {
                      onJumpToLine(it.lineNo);
                      setPickerOpen(false);
                    }}
                  >
                    <span className={`abap-outline-kind k-${it.kind}`}>{KIND_LETTER[it.kind]}</span>
                    <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: 'var(--abap-mono)', fontSize: 11.5 }}>
                      {shortLabel}
                    </span>
                    {changed && (
                      <span className="abap-outline-stat">
                        {it.additions > 0 && <span className="abap-diff-stat-add">+{it.additions}</span>}
                        {it.deletions > 0 && <span className="abap-diff-stat-del">-{it.deletions}</span>}
                      </span>
                    )}
                    <span style={{ fontSize: 10.5, color: 'var(--abap-text-3)', fontFamily: 'var(--abap-mono)' }}>
                      L{it.lineNo}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
