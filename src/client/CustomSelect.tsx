import React, { useEffect, useMemo, useRef, useState } from 'react';

export interface CustomSelectOption {
  value: string;
  label: string;
  badge?: string;
  description?: string;
  dotColor?: string;
}

interface CustomSelectProps {
  options: CustomSelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  title?: string;
  align?: 'left' | 'right';
  placement?: 'bottom' | 'top';
  fullWidth?: boolean;
  minTriggerWidth?: number;
  maxTriggerWidth?: number;
  menuMinWidth?: number;
  searchable?: boolean;
  searchPlaceholder?: string;
}

export function CustomSelect({
  options,
  value,
  onChange,
  placeholder = '请选择',
  title,
  align = 'left',
  placement,
  fullWidth = false,
  minTriggerWidth,
  maxTriggerWidth,
  menuMinWidth = 220,
  searchable = false,
  searchPlaceholder = '输入关键字搜索...',
}: CustomSelectProps) {
  const [open, setOpen] = useState(false);
  const [resolvedAlign, setResolvedAlign] = useState<'left' | 'right'>(align);
  const [resolvedPlacement, setResolvedPlacement] = useState<'bottom' | 'top'>(placement ?? 'bottom');
  const [hoverIdx, setHoverIdx] = useState(-1);
  const [searchQuery, setSearchQuery] = useState('');
  const rootRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const selected = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value],
  );

  const filteredOptions = useMemo(() => {
    if (!searchable) return options;
    const tokens = searchQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return options;
    return options.filter((opt) => {
      const haystack = `${opt.value} ${opt.label} ${opt.description ?? ''} ${opt.badge ?? ''}`.toLowerCase();
      return tokens.every((tk) => haystack.includes(tk));
    });
  }, [options, searchable, searchQuery]);

  useEffect(() => {
    if (!open || !searchable) return;
    const raf = requestAnimationFrame(() => {
      searchInputRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(raf);
  }, [open, searchable]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHoverIdx((prev) =>
          filteredOptions.length === 0 ? -1 : (prev + 1) % filteredOptions.length,
        );
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHoverIdx((prev) =>
          filteredOptions.length === 0
            ? -1
            : (prev - 1 + filteredOptions.length) % filteredOptions.length,
        );
      } else if (e.key === 'Enter' && hoverIdx >= 0 && filteredOptions[hoverIdx]) {
        e.preventDefault();
        onChange(filteredOptions[hoverIdx].value);
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, filteredOptions, hoverIdx, onChange]);

  const computeMenuPosition = () => {
    let nextAlign: 'left' | 'right' = align;
    let nextPlace: 'bottom' | 'top' = placement ?? 'bottom';
    const el = rootRef.current;
    if (el && typeof window !== 'undefined') {
      const rect = el.getBoundingClientRect();
      let clipLeft = 0;
      let clipRight = window.innerWidth;
      let clipTop = 0;
      let clipBottom = window.innerHeight;

      let parent = el.parentElement;
      while (parent && parent !== document.body) {
        const cs = window.getComputedStyle(parent);
        if (/(hidden|auto|scroll|clip)/.test(`${cs.overflowX} ${cs.overflowY}`)) {
          const pr = parent.getBoundingClientRect();
          if (/(hidden|auto|scroll|clip)/.test(cs.overflowX)) {
            clipLeft = Math.max(clipLeft, pr.left);
            clipRight = Math.min(clipRight, pr.right);
          }
          if (/(hidden|auto|scroll|clip)/.test(cs.overflowY)) {
            clipTop = Math.max(clipTop, pr.top);
            clipBottom = Math.min(clipBottom, pr.bottom);
          }
        }
        parent = parent.parentElement;
      }

      const estWidth = Math.max(fullWidth ? rect.width : menuMinWidth, rect.width);
      if (nextAlign === 'left' && rect.left + estWidth > clipRight - 6 && rect.right - estWidth >= clipLeft - 4) {
        nextAlign = 'right';
      } else if (
        nextAlign === 'right' &&
        rect.right - estWidth < clipLeft + 6 &&
        rect.left + estWidth <= clipRight + 4
      ) {
        nextAlign = 'left';
      }

      if (!placement) {
        const spaceBelow = clipBottom - rect.bottom;
        const spaceAbove = rect.top - clipTop;
        if (spaceBelow < 210 && spaceAbove > spaceBelow) {
          nextPlace = 'top';
        }
      }
    }
    setResolvedAlign(nextAlign);
    setResolvedPlacement(nextPlace);
  };

  const toggleOpen = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        computeMenuPosition();
        setSearchQuery('');
        const idx = options.findIndex((o) => o.value === value);
        setHoverIdx(idx >= 0 ? idx : 0);
      }
      return next;
    });
  };

  return (
    <div
      ref={rootRef}
      className={`abap-cselect ${fullWidth ? 'full' : ''} ${open ? 'open' : ''}`}
      style={{
        ...(minTriggerWidth ? { minWidth: minTriggerWidth } : {}),
        ...(maxTriggerWidth ? { maxWidth: maxTriggerWidth } : {}),
      }}
    >
      <button
        type="button"
        className="abap-cselect-trigger"
        onClick={toggleOpen}
        title={title ?? selected?.label ?? placeholder}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        {selected?.dotColor && (
          <span
            className="abap-diff-dot"
            style={{ background: selected.dotColor, color: selected.dotColor }}
          />
        )}
        <span className="abap-cselect-label">{selected?.label ?? placeholder}</span>
        {selected?.badge && <span className="abap-cselect-badge">{selected.badge}</span>}
        <svg
          className={`abap-cselect-chevron ${open ? 'open' : ''}`}
          width="12"
          height="12"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden="true"
        >
          <path d="M4 6l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && (
        <div
          className={`abap-cselect-menu align-${resolvedAlign} place-${resolvedPlacement}`}
          style={{ minWidth: fullWidth ? '100%' : menuMinWidth }}
          role="listbox"
        >
          {searchable && (
            <div className="abap-cselect-search-wrap">
              <input
                ref={searchInputRef}
                type="text"
                className="abap-cselect-search"
                placeholder={searchPlaceholder}
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setHoverIdx(0);
                }}
              />
            </div>
          )}
          {filteredOptions.length === 0 ? (
            <div className="abap-cselect-empty">
              {searchable && searchQuery.trim() ? '无匹配字段' : '暂无可选项'}
            </div>
          ) : (
            filteredOptions.map((opt, idx) => {
              const isSelected = opt.value === value;
              const isHovered = idx === hoverIdx;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`abap-cselect-item ${isSelected ? 'selected' : ''} ${isHovered ? 'hovered' : ''}`}
                  onMouseEnter={() => setHoverIdx(idx)}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                >
                  <span className="abap-cselect-item-check" aria-hidden="true">
                    {isSelected ? (
                      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M3.5 8.5l3 3 6-6.5" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    ) : null}
                  </span>
                  {opt.dotColor && (
                    <span
                      className="abap-diff-dot"
                      style={{ background: opt.dotColor, color: opt.dotColor }}
                    />
                  )}
                  <div className="abap-cselect-item-body">
                    <div className="abap-cselect-item-label">{opt.label}</div>
                    {opt.description && (
                      <div className="abap-cselect-item-desc">{opt.description}</div>
                    )}
                  </div>
                  {opt.badge && <span className="abap-cselect-badge">{opt.badge}</span>}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
