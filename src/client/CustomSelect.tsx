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
  fullWidth?: boolean;
  maxTriggerWidth?: number;
  menuMinWidth?: number;
}

export function CustomSelect({
  options,
  value,
  onChange,
  placeholder = '请选择',
  title,
  align = 'left',
  fullWidth = false,
  maxTriggerWidth,
  menuMinWidth = 220,
}: CustomSelectProps) {
  const [open, setOpen] = useState(false);
  const [hoverIdx, setHoverIdx] = useState(-1);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const selected = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value],
  );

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
        setHoverIdx((prev) => (options.length === 0 ? -1 : (prev + 1) % options.length));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHoverIdx((prev) =>
          options.length === 0 ? -1 : (prev - 1 + options.length) % options.length,
        );
      } else if (e.key === 'Enter' && hoverIdx >= 0 && options[hoverIdx]) {
        e.preventDefault();
        onChange(options[hoverIdx].value);
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, options, hoverIdx, onChange]);

  const toggleOpen = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next) {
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
      style={maxTriggerWidth ? { maxWidth: maxTriggerWidth } : undefined}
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
          className={`abap-cselect-menu align-${align}`}
          style={{ minWidth: fullWidth ? '100%' : menuMinWidth }}
          role="listbox"
        >
          {options.length === 0 ? (
            <div className="abap-cselect-empty">暂无可选项</div>
          ) : (
            options.map((opt, idx) => {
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
