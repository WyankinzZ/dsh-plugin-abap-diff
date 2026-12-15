import React, { useMemo, useRef, useState } from 'react';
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
  const chipsRef = useRef<HTMLDivElement>(null);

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

  if (items.length === 0) return null;

  const seenClass = new Map<string, number>();

  return (
    <div className="abap-outline-bar">
      <div className="abap-outline-head">
        <button
          type="button"
          className="abap-outline-toggle"
          onClick={() => setCollapsed((v) => !v)}
          title={collapsed ? '展开代码大纲' : '收起代码大纲'}
        >
          {collapsed ? '▸' : '▾'} 大纲 {items.length}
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
        <div
          ref={chipsRef}
          className="abap-outline-chips"
          onWheel={(e) => {
            const el = chipsRef.current;
            if (!el || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
            if (el.scrollWidth > el.clientWidth) {
              e.preventDefault();
              el.scrollLeft += e.deltaY;
            }
          }}
        >
          {visibleItems.map((it) => {
            const changed = it.additions > 0 || it.deletions > 0;
            const active = highlightedLineNo === it.lineNo;
            const classKey = it.label.toLowerCase();
            const dupIdx = it.kind === 'class' ? (seenClass.get(classKey) ?? 0) : 0;
            if (it.kind === 'class') seenClass.set(classKey, dupIdx + 1);
            const shortLabel = formatShortOutlineLabel(
              it,
              dupIdx,
              it.kind === 'class' ? (classCounts.get(classKey) ?? 1) : 1,
            );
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
    </div>
  );
}
