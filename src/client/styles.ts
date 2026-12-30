const STYLE_ID = 'dsh-abap-diff-styles';

const CSS = `
.abap-diff-root {
  --abap-bg: var(--dsw-alias-bg-base, var(--dsw-alias-bg-layer-1, #ffffff));
  --abap-surface: var(--dsw-alias-bg-layer-1, #ffffff);
  --abap-surface-subtle: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.045));
  --abap-surface-hover: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.08));
  --abap-popover-bg: var(--dsw-alias-bg-elevated, var(--dsw-alias-bg-layer-1, #ffffff));
  --abap-border: var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.16));
  --abap-border-strong: var(--dsw-alias-border-l3, rgba(128, 128, 128, 0.26));
  --abap-text: var(--dsw-alias-label-primary, inherit);
  --abap-text-2: var(--dsw-alias-label-secondary, #6b7280);
  --abap-text-3: var(--dsw-alias-label-tertiary, #8b949e);
  --abap-accent: #2563eb;
  --abap-accent-soft: rgba(37, 99, 235, 0.1);
  --abap-ok: #16a34a;
  --abap-warn: #d97706;
  --abap-err: #dc2626;
  --abap-mono: "JetBrains Mono", "Cascadia Code", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;

  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  min-height: 0;
  background: var(--abap-bg);
  color: var(--abap-text);
  font-family: var(--dsw-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
  font-size: 12.5px;
  -webkit-font-smoothing: antialiased;
  -webkit-app-region: no-drag;
}

.abap-diff-root *,
.abap-diff-root *::before,
.abap-diff-root *::after {
  box-sizing: border-box;
}

.abap-diff-root ::-webkit-scrollbar {
  width: 5px;
  height: 5px;
}
.abap-diff-root ::-webkit-scrollbar-track {
  background: transparent;
}
.abap-diff-root ::-webkit-scrollbar-thumb {
  background: rgba(128, 128, 128, 0.24);
  border-radius: 999px;
}
.abap-diff-root ::-webkit-scrollbar-thumb:hover {
  background: rgba(128, 128, 128, 0.42);
}

/* ── Top Primary Header ─────────────────────────────────────────────────── */
.abap-diff-topbar {
  position: relative;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 14px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface);
  flex-wrap: wrap;
}

.abap-diff-topbar-left,
.abap-diff-topbar-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  min-width: 0;
}

.abap-diff-brand {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  margin-right: 4px;
}

.abap-diff-brand-icon {
  width: 22px;
  height: 22px;
  border-radius: 5px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--abap-text);
  background: var(--abap-surface-subtle);
  border: 1px solid var(--abap-border);
}

.abap-diff-brand-title {
  font-size: 13px;
  font-weight: 600;
  letter-spacing: -0.015em;
}

.abap-diff-status-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
  color: var(--abap-text-2);
  background: transparent;
}

.abap-diff-status-badge.recording {
  color: var(--abap-ok);
  background: rgba(22, 163, 74, 0.08);
}

.abap-diff-status-badge.auto {
  color: var(--abap-text-2);
}

.abap-diff-status-badge.idle {
  color: var(--abap-text-3);
}

.abap-diff-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  flex-shrink: 0;
}

.abap-diff-dot.pulse {
  animation: abapDiffPulse 1.8s ease-in-out infinite;
}

@keyframes abapDiffPulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.35; }
}

/* ── Sub Toolbar ────────────────────────────────────────────────────────── */
.abap-diff-subbar {
  position: relative;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 14px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  flex-wrap: wrap;
}

.abap-diff-subbar:focus-within {
  z-index: 60;
}

.abap-diff-subbar:has(.abap-cselect.open),
.abap-diff-subbar:has(.abap-diff-menu-popover) {
  z-index: 180;
}

.abap-diff-subbar-left,
.abap-diff-subbar-right {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  min-width: 0;
}

/* ── Buttons, Inputs, Segmented Controls ────────────────────────────────── */
.abap-diff-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 27px;
  padding: 0 10px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-surface);
  color: var(--abap-text);
  transition: background 0.12s ease, border-color 0.12s ease, color 0.12s ease;
  white-space: nowrap;
}

.abap-diff-btn.sm {
  height: 25px;
  padding: 0 8px;
  font-size: 11.5px;
  border-radius: 6px;
}

.abap-diff-btn.ghost {
  border-color: transparent;
  background: transparent;
  color: var(--abap-text-2);
}

.abap-diff-btn.ghost:hover:not(:disabled) {
  background: var(--abap-surface-hover);
  color: var(--abap-text);
  border-color: transparent;
}

.abap-diff-btn:hover:not(:disabled) {
  background: var(--abap-surface-hover);
  border-color: var(--abap-border-strong);
}

.abap-diff-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.abap-diff-btn.primary {
  background: var(--dsw-alias-button-primary-fill, #18181b);
  border-color: transparent;
  color: var(--dsw-alias-label-primary-foreground, #ffffff);
}

.abap-diff-btn.primary:hover:not(:disabled) {
  background: var(--dsw-alias-button-primary-hover, #27272a);
}

.abap-diff-btn.danger {
  background: transparent;
  border-color: rgba(220, 38, 38, 0.35);
  color: var(--abap-err);
}

.abap-diff-btn.danger:hover:not(:disabled) {
  background: rgba(220, 38, 38, 0.08);
  border-color: rgba(220, 38, 38, 0.55);
}

.abap-diff-btn.active {
  background: var(--abap-accent-soft);
  border-color: rgba(37, 99, 235, 0.35);
  color: var(--abap-accent);
}

.abap-diff-btn.accent {
  background: var(--abap-surface);
  border-color: var(--abap-border-strong);
  color: var(--abap-text);
  font-weight: 500;
}

.abap-diff-btn.accent:hover:not(:disabled) {
  background: var(--abap-surface-hover);
}

.abap-diff-btn.copied {
  color: var(--abap-ok);
  border-color: rgba(22, 163, 74, 0.35);
  background: rgba(22, 163, 74, 0.07);
}

.abap-diff-select {
  height: 27px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-surface);
  color: var(--abap-text);
  font-size: 12px;
  max-width: 260px;
  outline: none;
  cursor: pointer;
}

.abap-diff-select:focus {
  border-color: var(--abap-accent);
}

.abap-diff-segmented {
  display: inline-flex;
  align-items: center;
  height: 26px;
  padding: 2px;
  gap: 1px;
  border-radius: 6px;
  background: var(--abap-surface-subtle);
  border: 1px solid var(--abap-border);
}

.abap-diff-seg-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border: none;
  background: transparent;
  color: var(--abap-text-2);
  padding: 0 8px;
  height: 100%;
  font-size: 11.5px;
  border-radius: 4px;
  cursor: pointer;
  font-weight: 500;
  transition: background 0.12s ease, color 0.12s ease;
  white-space: nowrap;
}

.abap-diff-seg-btn:hover:not(.active) {
  color: var(--abap-text);
}

.abap-diff-seg-btn.active {
  background: var(--abap-surface);
  color: var(--abap-text);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
  font-weight: 600;
}

.abap-diff-count-pill {
  padding: 0 5px;
  height: 15px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  display: inline-flex;
  align-items: center;
  background: rgba(128, 128, 128, 0.12);
  color: var(--abap-text-2);
}

.abap-diff-count-pill.warn {
  background: rgba(217, 119, 6, 0.14);
  color: var(--abap-warn);
}

/* ── Settings Drawer ────────────────────────────────────────────────────── */
.abap-diff-settings-drawer {
  padding: 12px 14px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 10px;
}

.abap-diff-settings-card {
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.abap-diff-settings-card-title {
  font-size: 11px;
  font-weight: 600;
  color: var(--abap-text-3);
  letter-spacing: 0.02em;
}

.abap-diff-switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 12px;
  cursor: pointer;
  user-select: none;
}

.abap-diff-switch {
  position: relative;
  width: 30px;
  height: 17px;
  flex-shrink: 0;
}

.abap-diff-switch input {
  opacity: 0;
  width: 0;
  height: 0;
  position: absolute;
}

.abap-diff-switch-track {
  position: absolute;
  inset: 0;
  border-radius: 999px;
  background: rgba(128, 128, 128, 0.3);
  transition: background 0.14s ease;
}

.abap-diff-switch-track::after {
  content: '';
  position: absolute;
  left: 2px;
  top: 2px;
  width: 13px;
  height: 13px;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
  transition: transform 0.14s ease;
}

.abap-diff-switch input:checked + .abap-diff-switch-track {
  background: var(--abap-accent);
}

.abap-diff-switch input:checked + .abap-diff-switch-track::after {
  transform: translateX(13px);
}

.abap-diff-settings-number {
  width: 64px;
  height: 24px;
  padding: 0 7px;
  border-radius: 5px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-surface-subtle);
  color: var(--abap-text);
  font-size: 12px;
}

.abap-diff-settings-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--abap-ok);
  display: inline-block;
}

/* ── Main Split Workspace ───────────────────────────────────────────────── */
.abap-diff-body {
  display: flex;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.abap-diff-sidebar {
  position: relative;
  z-index: 20;
  width: 292px;
  min-width: 232px;
  max-width: 360px;
  border-right: 1px solid var(--abap-border);
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--abap-surface);
}

.abap-diff-sidebar-top {
  padding: 8px 10px;
  border-bottom: 1px solid var(--abap-border);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.abap-diff-search-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.abap-diff-search-icon {
  position: absolute;
  left: 8px;
  color: var(--abap-text-3);
  pointer-events: none;
  display: inline-flex;
}

.abap-diff-search {
  box-sizing: border-box;
  width: 100%;
  height: 28px;
  padding: 0 24px 0 26px;
  border-radius: 6px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  color: var(--abap-text);
  font-size: 12px;
  outline: none;
  transition: border-color 0.12s ease, background 0.12s ease;
}

.abap-diff-search:focus {
  border-color: var(--abap-border-strong);
  background: var(--abap-surface);
}

.abap-diff-search-clear {
  position: absolute;
  right: 5px;
  border: none;
  background: transparent;
  color: var(--abap-text-3);
  cursor: pointer;
  font-size: 13px;
  line-height: 1;
  padding: 2px 4px;
  border-radius: 4px;
}

.abap-diff-search-clear:hover {
  background: var(--abap-surface-hover);
  color: var(--abap-text);
}

/* Minimal Filter Chips (replaces chunky alert banners) */
.abap-diff-filter-chips {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}

.abap-diff-filter-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 22px;
  padding: 0 8px;
  border-radius: 5px;
  border: 1px solid var(--abap-border);
  background: transparent;
  color: var(--abap-text-2);
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.12s ease, border-color 0.12s ease, color 0.12s ease;
  font-variant-numeric: tabular-nums;
}

.abap-diff-filter-chip:hover {
  background: var(--abap-surface-hover);
  color: var(--abap-text);
}

.abap-diff-filter-chip.active {
  background: var(--abap-surface-hover);
  border-color: var(--abap-border-strong);
  color: var(--abap-text);
  font-weight: 600;
}

.abap-diff-filter-chip.warn.active {
  background: rgba(217, 119, 6, 0.1);
  border-color: rgba(217, 119, 6, 0.35);
  color: var(--abap-warn);
}

.abap-diff-filter-chip.err.active {
  background: rgba(220, 38, 38, 0.09);
  border-color: rgba(220, 38, 38, 0.35);
  color: var(--abap-err);
}

.abap-diff-tree {
  flex: 1;
  overflow-y: auto;
  padding: 6px;
}

.abap-diff-group-card {
  margin-bottom: 10px;
}

.abap-diff-group-header {
  padding: 4px 8px;
  font-size: 11px;
  font-weight: 600;
  color: var(--abap-text-3);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.abap-diff-group-prompt {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.abap-diff-turn-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 4px;
  height: 16px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 600;
  background: var(--abap-surface-subtle);
  border: 1px solid var(--abap-border);
  color: var(--abap-text-2);
  margin-right: 6px;
  font-family: var(--abap-mono);
}

.abap-diff-file-row {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  text-align: left;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--abap-text);
  padding: 6px 8px;
  margin-bottom: 1px;
  cursor: pointer;
  font-size: 12px;
  transition: background 0.1s ease;
}

.abap-diff-file-row:hover {
  background: var(--abap-surface-hover);
}

.abap-diff-file-row.selected,
.abap-diff-file-row.active {
  background: var(--abap-surface-hover);
  border-color: var(--abap-border);
}

.abap-diff-file-row.selected::before,
.abap-diff-file-row.active::before {
  content: '';
  position: absolute;
  left: 0;
  top: 6px;
  bottom: 6px;
  width: 2.5px;
  border-radius: 0 2px 2px 0;
  background: var(--abap-accent);
}

.abap-diff-file-row.explorer-item {
  flex-direction: column;
  align-items: stretch;
  gap: 2px;
}

.abap-diff-type-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 5px;
  height: 16px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.02em;
  background: var(--abap-surface-subtle);
  color: var(--abap-text-2);
  border: 1px solid var(--abap-border);
  font-family: var(--abap-mono);
  flex-shrink: 0;
}

.abap-diff-error {
  padding: 7px 10px;
  border-radius: 6px;
  border: 1px solid var(--abap-border);
  border-left: 2.5px solid var(--abap-err);
  background: var(--abap-surface-subtle);
  color: var(--abap-err);
  font-size: 12px;
  line-height: 1.45;
}

.abap-diff-kind-tag {
  width: 18px;
  height: 18px;
  border-radius: 4px;
  font-size: 10.5px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  font-family: var(--abap-mono);
}

.abap-diff-kind-A { background: rgba(22, 163, 74, 0.12); color: var(--abap-ok); }
.abap-diff-kind-M { background: rgba(217, 119, 6, 0.12); color: var(--abap-warn); }
.abap-diff-kind-D { background: rgba(220, 38, 38, 0.12); color: var(--abap-err); }

.abap-diff-file-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.abap-diff-file-row.explorer-item .abap-diff-file-main {
  flex-direction: row;
  align-items: center;
  gap: 6px;
}

.abap-diff-file-name {
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--abap-mono);
  font-size: 11.5px;
}

.abap-diff-file-sub {
  font-size: 10.5px;
  color: var(--abap-text-3);
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 2px;
  flex-wrap: wrap;
}

.abap-diff-file-right {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 3px;
  flex-shrink: 0;
}

.abap-diff-stats {
  display: inline-flex;
  gap: 4px;
  font-size: 11px;
  font-weight: 600;
  font-family: var(--abap-mono);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.abap-diff-stat-add { color: var(--abap-ok); }
.abap-diff-stat-del { color: var(--abap-err); }

.abap-diff-blocks {
  display: inline-flex;
  gap: 1.5px;
}
.abap-diff-block-unit {
  width: 5px;
  height: 5px;
  border-radius: 1px;
  background: rgba(128, 128, 128, 0.22);
}
.abap-diff-block-unit.add { background: var(--abap-ok); }
.abap-diff-block-unit.del { background: var(--abap-err); }

/* ── Diff Viewer ────────────────────────────────────────────────────────── */
.abap-diff-viewer {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--dsw-alias-markdown-code-block, var(--abap-bg));
}

.abap-diff-viewer-header {
  position: relative;
  z-index: 25;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 14px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface);
}

.abap-diff-viewer-title {
  font-size: 12.5px;
  font-weight: 600;
  font-family: var(--abap-mono);
}

.abap-diff-meta-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 500;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  color: var(--abap-text-2);
}

.abap-diff-meta-pill.active-ok {
  color: var(--abap-ok);
  border-color: rgba(22, 163, 74, 0.25);
  background: rgba(22, 163, 74, 0.07);
}

.abap-diff-meta-pill.active-warn {
  color: var(--abap-warn);
  border-color: rgba(217, 119, 6, 0.28);
  background: rgba(217, 119, 6, 0.08);
}

.abap-diff-meta-pill.external {
  color: #9333ea;
  border-color: rgba(147, 51, 234, 0.25);
  background: rgba(147, 51, 234, 0.07);
}

.abap-diff-meta-pill.drift {
  color: #ea580c;
  border-color: rgba(234, 88, 12, 0.28);
  background: rgba(234, 88, 12, 0.08);
}

.abap-diff-drift-tag {
  display: inline-flex;
  align-items: center;
  padding: 0 4px;
  border-radius: 3px;
  font-size: 10px;
  font-weight: 600;
  color: #ea580c;
  background: rgba(234, 88, 12, 0.1);
}

.abap-diff-file-quality-row {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
  margin-top: 3px;
}

.abap-quality-mini {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 0 4px;
  border-radius: 3px;
  font-size: 10px;
  font-weight: 500;
  border: 1px solid transparent;
}

.abap-quality-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 500;
  border: 1px solid transparent;
  background: transparent;
  cursor: pointer;
}

.abap-quality-pill:disabled {
  cursor: default;
}

.abap-quality-mini.status-pass,
.abap-quality-pill.status-pass {
  color: var(--abap-ok);
  background: rgba(22, 163, 74, 0.08);
  border-color: rgba(22, 163, 74, 0.22);
}

.abap-quality-mini.status-warn,
.abap-quality-pill.status-warn {
  color: var(--abap-warn);
  background: rgba(217, 119, 6, 0.09);
  border-color: rgba(217, 119, 6, 0.24);
}

.abap-quality-mini.status-fail,
.abap-quality-mini.status-error,
.abap-quality-pill.status-fail,
.abap-quality-pill.status-error {
  color: var(--abap-err);
  background: rgba(220, 38, 38, 0.09);
  border-color: rgba(220, 38, 38, 0.24);
}

.abap-quality-mini.stale,
.abap-quality-pill.stale {
  opacity: 0.62;
  border-style: dashed;
}

.abap-quality-stale-tag {
  font-size: 9.5px;
  opacity: 0.8;
}

.abap-diff-hunk-nav {
  display: inline-flex;
  align-items: center;
  border-radius: 6px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-surface);
  overflow: hidden;
  height: 25px;
}

.abap-diff-hunk-btn {
  border: none;
  background: transparent;
  color: var(--abap-text);
  cursor: pointer;
  padding: 0 7px;
  height: 100%;
  font-size: 11px;
  font-weight: 500;
}

.abap-diff-hunk-btn:hover {
  background: var(--abap-surface-hover);
}

.abap-diff-hunk-counter {
  font-size: 11px;
  padding: 0 6px;
  color: var(--abap-text-2);
  border-left: 1px solid var(--abap-border);
  border-right: 1px solid var(--abap-border);
  font-family: var(--abap-mono);
  font-variant-numeric: tabular-nums;
}

.abap-diff-code-scroll {
  flex: 1;
  overflow: auto;
  min-height: 0;
  font-family: var(--abap-mono);
  font-size: 12px;
  line-height: 1.6;
}

.abap-diff-table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
}

.abap-diff-table.wrap-off {
  table-layout: auto;
  min-width: 100%;
}

.abap-diff-table.wrap-off .abap-diff-code-cell {
  white-space: pre;
  word-break: normal;
}

.abap-diff-colhead th {
  position: sticky;
  top: 0;
  z-index: 2;
  padding: 4px 10px;
  font-size: 11px;
  font-weight: 500;
  text-align: left;
  color: var(--abap-text-3);
  background: var(--abap-surface-subtle);
  border-bottom: 1px solid var(--abap-border);
  font-family: var(--dsw-font-family, system-ui, sans-serif);
}

.abap-diff-table:not(.wrap-off) tbody tr {
  contain: layout style;
}

.abap-diff-ln {
  width: 46px;
  min-width: 46px;
  padding: 0 8px;
  text-align: right;
  user-select: none;
  color: var(--abap-text-3);
  background: transparent;
  border-right: 1px solid var(--abap-border);
  vertical-align: top;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.abap-diff-sign {
  width: 20px;
  min-width: 20px;
  text-align: center;
  user-select: none;
  vertical-align: top;
}

.abap-diff-code-cell {
  padding: 0 12px;
  white-space: pre-wrap;
  word-break: break-word;
  vertical-align: top;
}

.abap-diff-split-divider {
  border-right: 1px solid var(--abap-border);
}

.abap-diff-line-add {
  background: rgba(22, 163, 74, 0.1);
}
.abap-diff-line-add.abap-diff-ln {
  background: rgba(22, 163, 74, 0.14);
  color: var(--abap-ok);
}
.abap-diff-line-add .abap-diff-sign { color: var(--abap-ok); font-weight: 700; }

.abap-diff-line-del {
  background: rgba(220, 38, 38, 0.1);
}
.abap-diff-line-del.abap-diff-ln {
  background: rgba(220, 38, 38, 0.14);
  color: var(--abap-err);
}
.abap-diff-line-del .abap-diff-sign { color: var(--abap-err); font-weight: 700; }

.abap-diff-line-empty {
  background: repeating-linear-gradient(
    -45deg,
    rgba(128, 128, 128, 0.03),
    rgba(128, 128, 128, 0.03) 4px,
    rgba(128, 128, 128, 0.065) 4px,
    rgba(128, 128, 128, 0.065) 8px
  );
}

.abap-diff-inline-add {
  background: rgba(22, 163, 74, 0.28);
  border-radius: 2px;
  padding: 1px 0;
}

.abap-diff-inline-del {
  background: rgba(220, 38, 38, 0.28);
  border-radius: 2px;
  padding: 1px 0;
}

.abap-diff-gap-row td {
  background: var(--abap-surface-subtle);
  color: var(--abap-text-3);
  padding: 4px 12px;
  font-size: 11px;
  text-align: center;
  border-top: 1px dashed var(--abap-border);
  border-bottom: 1px dashed var(--abap-border);
  font-family: var(--dsw-font-family, system-ui, sans-serif);
}

.abap-diff-gap-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 1px 8px;
  border-radius: 4px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface);
  color: var(--abap-text-2);
  cursor: pointer;
  font-size: 11px;
  font-weight: 500;
  transition: background 0.12s ease, color 0.12s ease;
}

.abap-diff-gap-pill:hover {
  background: var(--abap-surface-hover);
  color: var(--abap-text);
}

/* Balanced ABAP / CDS / JSON syntax highlighting */
.abap-tok-keyword { color: #2563eb; font-weight: 500; }
.abap-tok-comment { color: #8b949e; font-style: italic; }
.abap-tok-string { color: #059669; }
.abap-tok-number { color: #d97706; }
.abap-tok-annotation { color: #9333ea; font-weight: 500; }

/* ── Empty State ────────────────────────────────────────────────────────── */
.abap-diff-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 28px;
  text-align: center;
  color: var(--abap-text-2);
}

.abap-diff-empty-icon {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--abap-surface-subtle);
  border: 1px solid var(--abap-border);
  color: var(--abap-text-2);
}

/* ── Header Pill ────────────────────────────────────────────────────────── */
.abap-header-pill-wrap {
  display: inline-flex;
  align-items: center;
  border-radius: 7px;
  border: 1px solid var(--dsw-alias-border-l3, rgba(128, 128, 128, 0.24));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.06));
  overflow: hidden;
  height: 26px;
}

.abap-header-pill-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 100%;
  padding: 0 9px;
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-primary, inherit);
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.12s ease;
  font-variant-numeric: tabular-nums;
}

.abap-header-pill-btn + .abap-header-pill-btn {
  border-left: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.18));
}

.abap-header-pill-btn:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.12));
}

.abap-header-pill-btn.recording {
  background: rgba(22, 163, 74, 0.1);
  color: #16a34a;
}

.abap-header-pill-btn.auto {
  color: var(--dsw-alias-label-primary, inherit);
}

/* ── Footer Bar ─────────────────────────────────────────────────────────── */
.abap-diff-footer-bar {
  padding: 4px 14px;
  font-size: 11px;
  color: var(--abap-text-3);
  border-top: 1px solid var(--abap-border);
  background: var(--abap-surface);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.abap-diff-conv-badge {
  display: inline-block;
  max-width: 96px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 0 5px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 500;
  background: var(--abap-surface-subtle);
  color: var(--abap-text-2);
  flex-shrink: 0;
}

/* Minimal Failed Calls Strip (no nested red-in-yellow boxes) */
.abap-diff-failed-box {
  margin: 10px 4px 4px;
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid var(--abap-border);
  border-left: 2.5px solid var(--abap-err);
  background: var(--abap-surface-subtle);
}

.abap-diff-failed-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  font-weight: 600;
  color: var(--abap-err);
  margin-bottom: 6px;
}

.abap-diff-failed-item {
  padding-top: 6px;
  margin-top: 6px;
  border-top: 1px solid var(--abap-border);
  font-size: 11px;
  line-height: 1.45;
}

.abap-diff-failed-item:first-of-type {
  padding-top: 0;
  margin-top: 0;
  border-top: none;
}

.abap-diff-failed-head {
  display: flex;
  align-items: center;
  gap: 5px;
  font-family: var(--abap-mono);
  font-size: 10.5px;
  color: var(--abap-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.abap-diff-failed-msg {
  margin-top: 2px;
  font-size: 11px;
  color: var(--abap-text-2);
  word-break: break-word;
}

.abap-sap-hint-inline {
  margin-top: 4px;
  font-size: 11px;
  line-height: 1.4;
  color: var(--abap-text-3);
  display: flex;
  align-items: baseline;
  gap: 5px;
}

.abap-sap-hint-inline strong {
  color: var(--abap-warn);
  font-weight: 600;
  flex-shrink: 0;
}

/* ── MCP Behavior Monitor ───────────────────────────────────────────────── */
.abap-mcp-root {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--abap-bg);
}

.abap-mcp-header {
  padding: 8px 14px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.abap-mcp-metrics-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 11.5px;
  color: var(--abap-text-2);
}

.abap-mcp-metrics-left {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  font-variant-numeric: tabular-nums;
}

.abap-mcp-metric-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.abap-mcp-metric-item strong {
  font-family: var(--abap-mono);
  font-weight: 600;
  color: var(--abap-text);
}

.abap-mcp-filters-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.abap-mcp-list {
  flex: 1;
  overflow-y: auto;
  padding: 10px 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.abap-mcp-item {
  border: 1px solid var(--abap-border);
  border-radius: 7px;
  background: var(--abap-surface);
  overflow: hidden;
  transition: border-color 0.12s ease;
}

.abap-mcp-item:hover {
  border-color: var(--abap-border-strong);
}

.abap-mcp-item.status-error {
  border-left: 2.5px solid var(--abap-err);
}

.abap-mcp-item.status-running {
  border-left: 2.5px solid var(--abap-accent);
}

.abap-mcp-item-main {
  padding: 8px 12px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.abap-mcp-item-main:hover {
  background: var(--abap-surface-subtle);
}

.abap-mcp-item-top {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}

.abap-mcp-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  font-weight: 500;
}

.abap-mcp-status-pill.running { color: var(--abap-accent); }
.abap-mcp-status-pill.success { color: var(--abap-ok); }
.abap-mcp-status-pill.error { color: var(--abap-err); }

.abap-mcp-cat-pill {
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 10.5px;
  font-weight: 500;
  background: var(--abap-surface-subtle);
  border: 1px solid var(--abap-border);
  color: var(--abap-text-2);
}

.abap-mcp-cat-pill.cat-write,
.abap-mcp-cat-pill.cat-create {
  color: var(--abap-warn);
  border-color: rgba(217, 119, 6, 0.25);
  background: rgba(217, 119, 6, 0.07);
}

.abap-mcp-cat-pill.cat-delete {
  color: var(--abap-err);
  border-color: rgba(220, 38, 38, 0.25);
  background: rgba(220, 38, 38, 0.07);
}

.abap-mcp-cat-pill.cat-activate {
  color: var(--abap-ok);
  border-color: rgba(22, 163, 74, 0.25);
  background: rgba(22, 163, 74, 0.07);
}

.abap-mcp-purpose {
  font-size: 12.5px;
  font-weight: 500;
}

.abap-mcp-right-meta {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-variant-numeric: tabular-nums;
}

.abap-mcp-item-sub {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 11px;
  color: var(--abap-text-3);
}

.abap-mcp-tool-badge {
  font-family: var(--abap-mono);
  font-size: 11px;
  color: var(--abap-text-2);
}

.abap-mcp-prompt-ref {
  max-width: 320px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.abap-mcp-item-detail {
  padding: 10px 12px;
  border-top: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 10px;
}

.abap-mcp-detail-title {
  font-size: 11px;
  font-weight: 500;
  color: var(--abap-text-3);
  margin-bottom: 4px;
}

.abap-mcp-pre {
  margin: 0;
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface);
  font-family: var(--abap-mono);
  font-size: 11px;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 220px;
  overflow: auto;
}

.abap-mcp-pre.is-error {
  border-color: rgba(220, 38, 38, 0.3);
  color: var(--abap-err);
}

/* ── Custom Select Dropdown (crisp 8px popover, zero blue-in-blue) ─────── */
.abap-cselect {
  position: relative;
  display: inline-flex;
  min-width: 0;
  z-index: 45;
}

.abap-cselect.open {
  z-index: 140;
}

.abap-cselect.full {
  width: 100%;
  display: flex;
}

.abap-cselect-trigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  height: 27px;
  padding: 0 8px 0 9px;
  border-radius: 6px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-surface);
  color: var(--abap-text);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
  min-width: 0;
  transition: border-color 0.12s ease, background 0.12s ease;
}

.abap-cselect-trigger:hover {
  background: var(--abap-surface-hover);
}

.abap-cselect.open .abap-cselect-trigger {
  border-color: var(--abap-accent);
}

.abap-cselect-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.abap-cselect-badge {
  font-size: 10.5px;
  font-weight: 500;
  font-family: var(--abap-mono);
  font-variant-numeric: tabular-nums;
  color: var(--abap-text-3);
  white-space: nowrap;
  flex-shrink: 0;
}

.abap-cselect-chevron {
  color: var(--abap-text-3);
  flex-shrink: 0;
  transition: transform 0.14s ease;
}

.abap-cselect-chevron.open {
  transform: rotate(180deg);
}

.abap-cselect-menu {
  position: absolute;
  top: calc(100% + 4px);
  z-index: 200;
  max-width: min(400px, 90vw);
  max-height: 280px;
  overflow-y: auto;
  padding: 4px;
  border-radius: 8px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-popover-bg);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.12), 0 1px 3px rgba(0, 0, 0, 0.06);
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.abap-cselect-menu.align-left {
  left: 0;
}

.abap-cselect-menu.align-right {
  right: 0;
}

.abap-cselect-menu.place-top {
  top: auto;
  bottom: calc(100% + 4px);
}

.abap-cselect-search-wrap {
  position: sticky;
  top: -4px;
  z-index: 2;
  padding: 4px 4px 6px;
  margin: -4px -4px 2px;
  background: var(--abap-popover-bg);
  border-bottom: 1px solid var(--abap-border);
}

.abap-cselect-search {
  width: 100%;
  height: 26px;
  padding: 0 8px;
  border-radius: 5px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface);
  color: var(--abap-text);
  font-size: 11.5px;
  outline: none;
  box-sizing: border-box;
}

.abap-cselect-search:focus {
  border-color: var(--abap-accent, #2563eb);
}

.abap-cselect-empty {
  padding: 10px;
  font-size: 11.5px;
  text-align: center;
  color: var(--abap-text-3);
}

.abap-cselect-item {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  padding: 6px 8px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--abap-text);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
  transition: background 0.1s ease;
  min-width: 0;
}

.abap-cselect-item.hovered,
.abap-cselect-item:hover {
  background: var(--abap-surface-hover);
}

.abap-cselect-item.selected {
  background: var(--abap-surface-subtle);
  color: var(--abap-text);
  font-weight: 600;
}

.abap-cselect-item-check {
  width: 13px;
  height: 13px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: var(--abap-accent);
}

.abap-cselect-item-body {
  flex: 1;
  min-width: 0;
}

.abap-cselect-item-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.abap-cselect-item-desc {
  font-size: 10.5px;
  color: var(--abap-text-3);
  margin-top: 1px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ── DiffViewer Find Bar & Chunk Bar ────────────────────────────────────── */
.abap-diff-findbar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 14px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  flex-wrap: wrap;
  font-size: 12px;
}

.abap-diff-find-hit {
  background: rgba(245, 158, 11, 0.32);
  color: inherit;
  border-radius: 2px;
  padding: 0 1px;
}

.abap-diff-find-hit.active {
  background: rgba(245, 158, 11, 0.72);
  outline: 1px solid var(--abap-warn);
}

.abap-diff-chunk-bar {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 10px 14px;
  font-size: 11.5px;
  color: var(--abap-text-2);
  border-top: 1px dashed var(--abap-border);
  background: var(--abap-surface-subtle);
}

/* ── MCP Hotspot & Waterfall View ───────────────────────────────────────── */
.abap-mcp-hotspot-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 11.5px;
  color: var(--abap-text-2);
}

.abap-mcp-hotspot-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 1px 7px;
  border-radius: 4px;
  border: 1px solid rgba(217, 119, 6, 0.3);
  background: rgba(217, 119, 6, 0.07);
  color: var(--abap-warn);
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
}

.abap-mcp-hotspot-chip:hover {
  background: rgba(217, 119, 6, 0.14);
}

.abap-mcp-waterfall-group {
  border: 1px solid var(--abap-border);
  border-radius: 7px;
  background: var(--abap-surface);
  overflow: hidden;
}

.abap-mcp-waterfall-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 7px 12px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
}

.abap-mcp-waterfall-title {
  font-size: 12px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.abap-mcp-waterfall-steps {
  padding: 8px 10px 8px 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  border-left: 1.5px solid var(--abap-border);
  margin-left: 12px;
}

.abap-mcp-step-num {
  font-family: var(--abap-mono);
  font-size: 10.5px;
  font-weight: 600;
  color: var(--abap-text-3);
}

/* ── Compact Diff Viewer Toolbar & Dropdown ─────────────────────────────── */
.abap-diff-toolbar-right {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.abap-diff-pill-group {
  display: inline-flex;
  align-items: center;
  height: 25px;
  border-radius: 6px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-surface);
  overflow: visible;
}

.abap-diff-group-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 100%;
  padding: 0 8px;
  border: none;
  border-right: 1px solid var(--abap-border);
  background: transparent;
  color: var(--abap-text);
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.12s ease, color 0.12s ease;
}

.abap-diff-group-btn:first-child {
  border-top-left-radius: 5px;
  border-bottom-left-radius: 5px;
}

.abap-diff-group-btn:last-child {
  border-right: none;
  border-top-right-radius: 5px;
  border-bottom-right-radius: 5px;
}

.abap-diff-group-btn:hover:not(:disabled) {
  background: var(--abap-surface-hover);
}

.abap-diff-group-btn.active {
  background: var(--abap-accent-soft);
  color: var(--abap-accent);
  font-weight: 600;
}

.abap-diff-group-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.abap-diff-group-btn.icon-only {
  padding: 0 6px;
}

.abap-diff-menu-wrap {
  position: relative;
  display: inline-flex;
  height: 100%;
  align-items: center;
}

.abap-diff-pill-group > .abap-diff-menu-wrap:last-child > .abap-diff-group-btn {
  border-right: none;
  border-top-right-radius: 5px;
  border-bottom-right-radius: 5px;
}

.abap-diff-menu-popover {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  min-width: 172px;
  padding: 4px;
  border-radius: 8px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-popover-bg);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.12), 0 1px 3px rgba(0, 0, 0, 0.06);
  z-index: 200;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.abap-diff-menu-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  height: 28px;
  padding: 0 8px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--abap-text);
  font-size: 12px;
  font-weight: 400;
  text-align: left;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.1s ease;
}

.abap-diff-menu-item:hover {
  background: var(--abap-surface-hover);
}

.abap-diff-menu-hint {
  font-size: 10.5px;
  color: var(--abap-text-3);
  font-family: var(--abap-mono);
}

@keyframes abap-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.abap-spin {
  animation: abap-spin 0.9s linear infinite;
}

/* ── Minimal Code Outline Bar (no ugly scrollbar, zero redundant prefixes) ─ */
.abap-outline-bar {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 6px;
  min-height: 31px;
  padding: 4px 12px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface);
  overflow: visible;
}

.abap-outline-head {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  padding-top: 1px;
  padding-right: 6px;
  border-right: 1px solid var(--abap-border);
}

.abap-outline-toggle,
.abap-outline-filter {
  border: none;
  background: transparent;
  color: var(--abap-text-3);
  font-size: 11px;
  font-weight: 500;
  border-radius: 4px;
  padding: 2px 5px;
  cursor: pointer;
  transition: background 0.1s ease, color 0.1s ease;
}

.abap-outline-toggle:hover,
.abap-outline-filter:hover {
  background: var(--abap-surface-hover);
  color: var(--abap-text);
}

.abap-outline-filter.active {
  color: var(--abap-accent);
  background: var(--abap-accent-soft);
}

.abap-outline-chips {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 3px;
  max-height: 54px;
  overflow-y: auto;
  flex: 1;
  min-width: 0;
}

.abap-outline-chips.expanded {
  max-height: 150px;
}

.abap-outline-popover {
  position: absolute;
  top: calc(100% + 4px);
  left: 12px;
  width: min(460px, calc(100vw - 48px));
  max-height: 340px;
  display: flex;
  flex-direction: column;
  border-radius: 8px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-surface);
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.22);
  z-index: 40;
  overflow: hidden;
}

.abap-outline-popover-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 4px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.abap-outline-popover-item {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  text-align: left;
  padding: 5px 8px;
  border-radius: 5px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--abap-text-2);
  font-size: 12px;
  cursor: pointer;
}

.abap-outline-popover-item:hover {
  background: var(--abap-surface-hover);
  color: var(--abap-text);
}

.abap-outline-popover-item.active {
  background: var(--abap-accent-soft);
  border-color: rgba(37, 99, 235, 0.35);
  color: var(--abap-text);
  font-weight: 600;
}

.abap-outline-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 22px;
  padding: 0 7px;
  border-radius: 5px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--abap-text-2);
  font-size: 11.5px;
  font-family: var(--abap-mono);
  white-space: nowrap;
  cursor: pointer;
  flex-shrink: 0;
  transition: background 0.1s ease, color 0.1s ease;
}

.abap-outline-chip:hover {
  background: var(--abap-surface-hover);
  color: var(--abap-text);
}

.abap-outline-chip.changed {
  color: var(--abap-text);
}

.abap-outline-chip.active {
  background: var(--abap-surface-hover);
  border-color: var(--abap-border-strong);
  color: var(--abap-text);
  font-weight: 600;
}

.abap-outline-kind {
  width: 14px;
  height: 14px;
  border-radius: 3px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 9.5px;
  font-weight: 700;
  flex-shrink: 0;
  background: var(--abap-surface-subtle);
  color: var(--abap-text-3);
}

.abap-outline-kind.k-class { color: #6366f1; background: rgba(99, 102, 241, 0.1); }
.abap-outline-kind.k-interface { color: #8b5cf6; background: rgba(139, 92, 246, 0.1); }
.abap-outline-kind.k-method { color: #2563eb; background: rgba(37, 99, 235, 0.1); }
.abap-outline-kind.k-form,
.abap-outline-kind.k-function { color: #059669; background: rgba(5, 150, 105, 0.1); }
.abap-outline-kind.k-section { color: var(--abap-text-3); }
.abap-outline-kind.k-cds { color: #0284c7; background: rgba(2, 132, 199, 0.1); }
.abap-outline-kind.k-event,
.abap-outline-kind.k-module { color: #d97706; background: rgba(217, 119, 6, 0.1); }

.abap-outline-stat {
  display: inline-flex;
  gap: 2px;
  font-size: 10px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

@keyframes abap-line-flash {
  0% { background: rgba(37, 99, 235, 0.24); }
  100% { background: transparent; }
}

.abap-diff-line-flash > td {
  animation: abap-line-flash 1.2s ease-out;
}

/* ── History Drawer ─────────────────────────────────────────────────────── */
.abap-history-drawer {
  padding: 10px 14px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  max-height: 230px;
  overflow-y: auto;
}

.abap-history-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 8px;
  font-size: 12px;
}

.abap-history-list {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.abap-history-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 8px;
  border-radius: 5px;
  border: 1px solid transparent;
  background: var(--abap-surface);
  font-size: 11.5px;
}

.abap-history-row.active {
  border-color: var(--abap-border-strong);
  background: var(--abap-surface-hover);
}

.abap-history-badge {
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 600;
  flex-shrink: 0;
}

.abap-history-badge.kind-baseline { background: rgba(148, 163, 184, 0.15); color: #64748b; }
.abap-history-badge.kind-external { background: rgba(147, 51, 234, 0.12); color: #9333ea; }
.abap-history-badge.kind-ai { background: rgba(37, 99, 235, 0.1); color: #2563eb; }
.abap-history-badge.kind-other { background: var(--abap-surface-subtle); color: var(--abap-text-2); }

.abap-history-hash {
  font-family: var(--abap-mono);
  font-size: 11px;
  color: var(--abap-text-2);
}

.abap-history-date {
  font-size: 11px;
  color: var(--abap-text-3);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.abap-history-msg {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.abap-history-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

/* ── TR Gate & Environment Badges ───────────────────────────────────────── */
.abap-tr-gate-row {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
  margin-left: auto;
}

.abap-tr-pill {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 500;
  white-space: nowrap;
  flex-shrink: 0;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  color: var(--abap-text-2);
}

.abap-tr-pill.ok { color: var(--abap-ok); background: rgba(22, 163, 74, 0.08); border-color: rgba(22, 163, 74, 0.22); }
.abap-tr-pill.warn { color: var(--abap-warn); background: rgba(217, 119, 6, 0.09); border-color: rgba(217, 119, 6, 0.25); }
.abap-tr-pill.fail { color: var(--abap-err); background: rgba(220, 38, 38, 0.09); border-color: rgba(220, 38, 38, 0.25); }
.abap-tr-pill.muted { color: var(--abap-text-3); }

.abap-env-badge {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 600;
  font-family: var(--abap-mono);
}

.abap-env-badge.dev { color: var(--abap-ok); background: rgba(22, 163, 74, 0.1); }
.abap-env-badge.qas { color: var(--abap-warn); background: rgba(217, 119, 6, 0.12); }
.abap-env-badge.prd { color: var(--abap-err); background: rgba(220, 38, 38, 0.12); }
.abap-env-badge.sandbox { color: var(--abap-accent); background: var(--abap-accent-soft); }
.abap-env-badge.custom { color: #7c3aed; background: rgba(124, 58, 237, 0.1); }

/* ── SAP Explorer ───────────────────────────────────────────────────────── */
.abap-explorer-wrap {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.abap-explorer-subnav {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px;
}

.abap-explorer-tab {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 9px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--abap-text-2);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
  transition: background 0.1s ease, color 0.1s ease;
}

.abap-explorer-tab:hover {
  background: var(--abap-surface-hover);
  color: var(--abap-text);
}

.abap-explorer-tab.active {
  background: var(--abap-surface-hover);
  color: var(--abap-text);
  font-weight: 600;
}

.abap-mcp-compact-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 6px 10px;
  border-radius: 6px;
  border: 1px dashed var(--abap-border-strong);
  background: var(--abap-surface-subtle);
  font-size: 11.5px;
  color: var(--abap-text-2);
  cursor: pointer;
}

.abap-mcp-compact-card:hover {
  border-color: var(--abap-accent);
  color: var(--abap-text);
}

.abap-explorer-card {
  padding: 9px 12px;
  border-radius: 7px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.abap-explorer-card.active {
  border-color: var(--abap-accent);
}

/* ── SE80 Object Navigator Enhancements ─────────────────────────────────── */
.abap-se80-search-box {
  padding: 8px;
  border-top: 1px solid var(--abap-border);
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.abap-se80-row {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

.abap-se80-expand {
  width: 18px;
  height: 18px;
  border: none;
  background: transparent;
  color: var(--abap-text-3);
  border-radius: 4px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  flex-shrink: 0;
  padding: 0;
}

.abap-se80-expand:hover {
  background: var(--abap-surface-hover);
  color: var(--abap-text);
}

.abap-se80-children {
  margin-left: 14px;
  padding-left: 8px;
  border-left: 1px dashed var(--abap-border-strong);
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 2px;
  margin-bottom: 4px;
}

.abap-se80-child-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  text-align: left;
  padding: 4px 7px;
  border-radius: 5px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--abap-text-2);
  font-size: 11.5px;
  cursor: pointer;
  overflow: hidden;
}

.abap-se80-child-btn:hover {
  background: var(--abap-surface-hover);
  color: var(--abap-text);
}

.abap-se80-child-btn.selected {
  background: var(--abap-accent-soft);
  border-color: rgba(37, 99, 235, 0.35);
  color: var(--abap-text);
  font-weight: 600;
}

.abap-se80-tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 5px 10px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  overflow-x: auto;
  flex-shrink: 0;
}

.abap-se80-tab {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 8px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--abap-text-2);
  font-size: 11.5px;
  cursor: pointer;
  white-space: nowrap;
  max-width: 210px;
}

.abap-se80-tab:hover {
  background: var(--abap-surface-hover);
  color: var(--abap-text);
}

.abap-se80-tab.active {
  background: var(--abap-surface);
  border-color: var(--abap-border-strong);
  color: var(--abap-text);
  font-weight: 600;
}

.abap-se80-tab-close {
  border: none;
  background: transparent;
  color: var(--abap-text-3);
  cursor: pointer;
  font-size: 12px;
  line-height: 1;
  padding: 0 2px;
  border-radius: 3px;
}

.abap-se80-tab-close:hover {
  background: rgba(220, 38, 38, 0.14);
  color: var(--abap-err);
}

.abap-se80-nav-pill {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-left: 8px;
  padding: 1px 6px;
  border-radius: 999px;
  border: 1px solid rgba(37, 99, 235, 0.28);
  background: var(--abap-accent-soft);
  color: var(--abap-accent);
  font-size: 10.5px;
  font-family: var(--abap-mono);
  cursor: pointer;
  vertical-align: middle;
}

.abap-se80-nav-pill:hover {
  border-color: var(--abap-accent);
  filter: brightness(0.95);
}

.abap-se11-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}

.abap-se11-table th {
  position: sticky;
  top: 0;
  z-index: 1;
  text-align: left;
  padding: 7px 10px;
  background: var(--abap-surface-subtle);
  border-bottom: 1px solid var(--abap-border-strong);
  color: var(--abap-text-2);
  font-weight: 600;
  font-size: 11px;
}

.abap-se11-table td {
  padding: 6px 10px;
  border-bottom: 1px solid var(--abap-border);
  font-family: var(--abap-mono);
  font-size: 11.5px;
}

.abap-se11-table tr:hover td {
  background: var(--abap-surface-subtle);
}

.abap-se80-impact-drawer {
  border-top: 1px solid var(--abap-border-strong);
  background: var(--abap-surface-subtle);
  max-height: 220px;
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
}

.abap-tab-ctx-menu {
  position: fixed;
  z-index: 60;
  min-width: 144px;
  padding: 4px;
  border-radius: 8px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-surface);
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.24);
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.abap-tab-ctx-item {
  width: 100%;
  text-align: left;
  padding: 6px 10px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--abap-text);
  font-size: 12px;
  cursor: pointer;
}

.abap-tab-ctx-item:hover:not(:disabled) {
  background: var(--abap-surface-hover);
}

.abap-tab-ctx-item:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.abap-tr-detail-box {
  margin-top: 6px;
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

/* ── Business Workbench ─────────────────────────────────────────────────── */
.abap-biz-table-wrap {
  flex: 1;
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  isolation: isolate;
  border: 1px solid var(--abap-border);
  border-radius: 7px;
  background: var(--abap-surface);
}

.abap-biz-table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 11.5px;
}

.abap-biz-table.grouped thead {
  position: sticky;
  top: 0;
  z-index: 8;
}

.abap-biz-table.grouped thead th {
  position: static;
}

.abap-biz-table thead th {
  position: sticky;
  top: 0;
  z-index: 8;
  background-color: var(--abap-surface);
  background-image: linear-gradient(var(--abap-surface-subtle), var(--abap-surface-subtle));
  box-shadow: inset 0 -1px 0 0 var(--abap-border-strong);
  padding: 7px 9px 6px;
  text-align: left;
  vertical-align: top;
  white-space: nowrap;
  font-weight: 600;
  color: var(--abap-text);
  cursor: pointer;
}

.abap-biz-table thead th:hover {
  background-color: var(--abap-surface);
  background-image: linear-gradient(var(--abap-surface-hover), var(--abap-surface-hover));
}

.abap-biz-th-sub {
  display: block;
  font-size: 10px;
  font-weight: 400;
  font-family: var(--abap-mono);
  color: var(--abap-text-3);
  margin-top: 1px;
}

.abap-biz-table tbody td {
  padding: 5px 9px;
  border-bottom: 1px solid var(--abap-border);
  font-family: var(--abap-mono);
  font-size: 11.5px;
  white-space: nowrap;
  max-width: 280px;
  overflow: hidden;
  text-overflow: ellipsis;
}

.abap-biz-table tbody tr:hover td {
  background: var(--abap-surface-subtle);
}

.abap-biz-table tbody tr.abap-biz-row-checked td {
  background: rgba(37, 99, 235, 0.06);
}

.abap-biz-table tbody td.abap-biz-cell-drillable {
  cursor: pointer;
}

.abap-biz-table tbody td.abap-biz-cell-drillable:hover {
  background: var(--abap-accent-soft) !important;
  text-decoration: underline;
}

.abap-biz-table tbody td.abap-biz-cell-active {
  background: var(--abap-accent-soft) !important;
  outline: 1px solid var(--abap-accent);
  outline-offset: -1px;
}

.abap-biz-trace-bar {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  padding: 5px 9px;
  border-radius: 7px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  font-size: 11px;
}

.abap-biz-trace-step {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 1px 4px 1px 8px;
  border-radius: 999px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface);
  color: var(--abap-text-2);
  font-size: 11px;
}

.abap-biz-trace-step:hover {
  border-color: var(--abap-accent);
  color: var(--abap-text);
}

.abap-biz-trace-step.active {
  border-color: var(--abap-accent);
  background: var(--abap-accent-soft);
  color: var(--abap-accent);
  font-weight: 600;
}

.abap-biz-trace-step-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 3px;
  border: none;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.abap-biz-trace-step-del {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: var(--abap-text-3);
  font-size: 10px;
  line-height: 1;
  cursor: pointer;
  padding: 0;
}

.abap-biz-trace-step-del:hover {
  background: rgba(220, 38, 38, 0.14);
  color: var(--abap-err, #dc2626);
}

.abap-biz-join-card {
  position: relative;
  z-index: 25;
  border: 1px solid var(--abap-border);
  border-radius: 7px;
  padding: 8px 10px;
  background: var(--abap-surface-subtle);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.abap-biz-join-card:has(.abap-cselect.open) {
  z-index: 185;
}

.abap-biz-drill-bar {
  position: relative;
  z-index: 30;
  border: 1px solid var(--abap-accent);
  border-radius: 7px;
  padding: 8px 10px;
  background: var(--abap-surface-subtle);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.abap-biz-drill-bar:has(.abap-cselect.open) {
  z-index: 185;
}

.abap-biz-hop-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 6px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface);
  color: var(--abap-text);
  font-size: 11px;
  cursor: pointer;
}

.abap-biz-hop-chip:hover {
  border-color: var(--abap-accent);
  background: var(--abap-accent-soft);
}

.abap-biz-row-onlyA td {
  background: rgba(22, 163, 74, 0.07);
}

.abap-biz-row-onlyB td {
  background: rgba(220, 38, 38, 0.07);
}

.abap-biz-row-diff td {
  background: rgba(217, 119, 6, 0.08);
}

.abap-biz-cell-changed {
  font-weight: 600;
  color: var(--abap-warn);
}

.abap-biz-guard-banner {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-radius: 7px;
  border: 1px solid rgba(217, 119, 6, 0.35);
  background: rgba(217, 119, 6, 0.09);
  color: var(--abap-warn);
  font-size: 12px;
  font-weight: 500;
}

.abap-biz-preset-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 999px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface);
  color: var(--abap-text-2);
  font-size: 11px;
  white-space: nowrap;
  flex-shrink: 0;
  cursor: pointer;
}

.abap-biz-preset-chip:hover {
  border-color: var(--abap-accent);
  color: var(--abap-text);
}

.abap-biz-log-msg {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 5px 8px;
  border-radius: 5px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface);
  font-size: 11.5px;
}

.abap-biz-filter-card {
  position: relative;
  z-index: 20;
  border: 1px solid var(--abap-border);
  border-radius: 7px;
  padding: 8px 10px;
  background: var(--abap-surface-subtle);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.abap-biz-filter-card:has(.abap-cselect.open) {
  z-index: 180;
}

.abap-biz-field-bar {
  position: relative;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  padding: 4px 0;
}

.abap-biz-field-popover {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  z-index: 160;
  width: min(740px, 88vw);
  max-height: 380px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  border-radius: 8px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-surface);
  box-shadow: 0 14px 32px rgba(0, 0, 0, 0.22);
}

.abap-biz-field-popover.align-right {
  left: auto;
  right: 0;
}

.abap-biz-field-grid {
  flex: 1;
  min-height: 0;
  overflow: auto;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  gap: 5px;
  padding-right: 2px;
}

.abap-biz-field-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 7px;
  border-radius: 6px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  cursor: pointer;
  font-size: 11px;
  min-width: 0;
  text-align: left;
}

.abap-biz-field-item:hover {
  border-color: var(--abap-accent);
}

.abap-biz-field-item.checked {
  border-color: var(--abap-accent);
  background: var(--abap-accent-soft);
}

/* ── Plan B: Interactive Join Pipeline, Smart Popovers, Split Peek Drawer ── */
.abap-biz-inline-icon-btn {
  position: absolute;
  right: 4px;
  top: 50%;
  transform: translateY(-50%);
  width: 20px;
  height: 20px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--abap-text-3);
  font-size: 12px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.abap-biz-inline-icon-btn:hover:not(:disabled) {
  background: var(--abap-surface-hover);
  color: var(--abap-text);
}

.abap-biz-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex-shrink: 0;
}

.abap-biz-pipeline {
  position: relative;
  z-index: 40;
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
  padding: 5px 8px;
  border-radius: 8px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  min-height: 34px;
}

.abap-biz-pipeline:has(.abap-cselect.open) {
  z-index: 195;
}

.abap-biz-pipe-node {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-surface);
  color: var(--abap-text);
  font-size: 11.5px;
  cursor: pointer;
  transition: border-color 0.12s ease, box-shadow 0.12s ease;
}

.abap-biz-pipe-node.open {
  box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.15);
}

.abap-biz-pipe-node-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border: none;
  background: transparent;
  color: inherit;
  font: inherit;
  padding: 0;
  cursor: pointer;
}

.abap-biz-pipe-desc {
  font-size: 10.5px;
  color: var(--abap-text-2);
  max-width: 96px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.abap-biz-pipe-cnt {
  font-size: 10px;
  color: var(--abap-text-3);
  padding: 0 4px;
  border-radius: 999px;
  background: rgba(128, 128, 128, 0.12);
}

.abap-biz-pipe-rm {
  border: none;
  background: transparent;
  color: var(--abap-text-3);
  font-size: 10px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-left: 1px;
}

.abap-biz-pipe-rm:hover {
  background: rgba(220, 38, 38, 0.14);
  color: var(--abap-err);
}

.abap-biz-pipe-wire {
  display: inline-block;
  width: 8px;
  height: 1.5px;
  background: var(--abap-border-strong);
}

.abap-biz-pipe-arrow {
  font-size: 10px;
  color: var(--abap-text-3);
  margin: 0 1px;
}

.abap-biz-pipe-conn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  padding: 0 7px;
  border-radius: 999px;
  border: 1px dashed var(--abap-border-strong);
  background: var(--abap-surface);
  color: var(--abap-text-2);
  font-size: 10.5px;
  font-family: var(--abap-mono);
  cursor: pointer;
  transition: border-color 0.12s ease, background 0.12s ease, color 0.12s ease;
}

.abap-biz-pipe-conn:hover,
.abap-biz-pipe-conn.open {
  border-style: solid;
  border-color: var(--abap-accent);
  background: var(--abap-accent-soft);
  color: var(--abap-accent);
}

.abap-biz-pipe-conn.warn {
  border-color: var(--abap-warn);
  color: var(--abap-warn);
  background: rgba(217, 119, 6, 0.08);
}

.abap-biz-join-sym {
  font-size: 12px;
  line-height: 1;
}

.abap-biz-conn-label {
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.abap-biz-pipe-add {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px dashed var(--abap-accent);
  background: transparent;
  color: var(--abap-accent);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.12s ease;
}

.abap-biz-pipe-add:hover:not(:disabled),
.abap-biz-pipe-add.active {
  background: var(--abap-accent-soft);
  border-style: solid;
}

.abap-biz-pipe-add:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.abap-biz-pipe-hints {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  margin-left: 6px;
  padding-left: 8px;
  border-left: 1px solid var(--abap-border);
}

.abap-biz-hint-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface);
  color: var(--abap-text-2);
  font-size: 10.5px;
  cursor: pointer;
  transition: border-color 0.12s ease, color 0.12s ease, background 0.12s ease;
}

.abap-biz-hint-pill:hover:not(:disabled) {
  border-color: var(--abap-accent);
  color: var(--abap-accent);
  background: var(--abap-accent-soft);
}

.abap-biz-pop-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--abap-text);
}

.abap-biz-pop-section {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.abap-biz-pop-sec-title {
  font-size: 10.5px;
  font-weight: 600;
  color: var(--abap-text-3);
}

.abap-biz-tpl-popover {
  position: absolute;
  top: calc(100% + 5px);
  right: 0;
  z-index: 185;
  width: min(430px, 90vw);
  max-height: 520px;
  padding: 10px;
  border-radius: 9px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-popover-bg, var(--abap-surface));
  box-shadow: 0 14px 32px rgba(0, 0, 0, 0.22);
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.abap-biz-tpl-popover:has(.abap-cselect.open) {
  z-index: 215;
}

.abap-biz-tpl-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
  max-height: 360px;
  overflow-y: auto;
  padding-right: 2px;
}

.abap-biz-tpl-item {
  display: flex;
  align-items: stretch;
  gap: 6px;
  width: 100%;
  border-radius: 7px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  color: var(--abap-text);
  transition: border-color 0.12s ease, background 0.12s ease;
}

.abap-biz-tpl-item:hover {
  border-color: var(--abap-accent);
  background: var(--abap-accent-soft);
}

.abap-biz-tpl-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  padding: 7px 6px 7px 9px;
  border: none;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.abap-biz-tpl-ops {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 4px 6px 4px 0;
  flex-shrink: 0;
}

.abap-biz-tpl-op-btn {
  width: 22px;
  height: 22px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--abap-text-3);
  font-size: 11px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  opacity: 0.72;
  transition: background 0.12s ease, color 0.12s ease, opacity 0.12s ease;
}

.abap-biz-tpl-item:hover .abap-biz-tpl-op-btn {
  opacity: 1;
}

.abap-biz-tpl-op-btn:hover {
  background: var(--abap-surface);
  color: var(--abap-accent);
}

.abap-biz-tpl-op-btn.danger:hover {
  background: rgba(220, 38, 38, 0.12);
  color: var(--abap-err);
}

.abap-biz-tpl-editor {
  display: flex;
  flex-direction: column;
  gap: 7px;
  max-height: 440px;
  overflow-y: auto;
  padding-right: 2px;
}

.abap-biz-tpl-joins-box {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 7px 8px;
  border-radius: 7px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
}

.abap-biz-tpl-join-row {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding-bottom: 6px;
  border-bottom: 1px dashed var(--abap-border);
}

.abap-biz-tpl-join-row:last-of-type {
  padding-bottom: 0;
  border-bottom: none;
}

.abap-biz-mod-tag {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 9.5px;
  font-weight: 700;
  font-family: var(--abap-mono);
}

.abap-biz-mod-tag.mod-mm {
  background: rgba(37, 99, 235, 0.14);
  color: #2563eb;
}

.abap-biz-mod-tag.mod-sd {
  background: rgba(5, 150, 105, 0.14);
  color: #059669;
}

.abap-biz-mod-tag.mod-pp {
  background: rgba(217, 119, 6, 0.14);
  color: #d97706;
}

.abap-biz-mod-tag.mod-fi {
  background: rgba(124, 58, 237, 0.14);
  color: #7c3aed;
}

.abap-biz-mod-tag.mod-z {
  background: rgba(8, 145, 178, 0.14);
  color: #0891b2;
}

.abap-biz-conn-popover {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  z-index: 185;
  width: min(460px, 86vw);
  padding: 10px;
  border-radius: 9px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-popover-bg, var(--abap-surface));
  box-shadow: 0 14px 32px rgba(0, 0, 0, 0.24);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.abap-biz-jtype-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}

.abap-biz-jtype-card {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px 8px;
  border-radius: 7px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  color: var(--abap-text);
  text-align: left;
  cursor: pointer;
}

.abap-biz-jtype-card.active {
  border-color: var(--abap-accent);
  background: var(--abap-accent-soft);
}

.abap-biz-jtype-title {
  font-size: 11.5px;
  font-weight: 600;
}

.abap-biz-jtype-desc {
  font-size: 10px;
  color: var(--abap-text-3);
}

.abap-biz-node-popover {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  z-index: 180;
  width: 320px;
  max-height: 340px;
  padding: 10px;
  border-radius: 9px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-popover-bg, var(--abap-surface));
  box-shadow: 0 14px 32px rgba(0, 0, 0, 0.24);
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.abap-biz-node-fields {
  overflow-y: auto;
  max-height: 230px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.abap-biz-mini-field {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 6px;
  border-radius: 5px;
  font-size: 11px;
  cursor: pointer;
}

.abap-biz-mini-field:hover {
  background: var(--abap-surface-hover);
}

.abap-biz-mini-field.checked {
  background: var(--abap-accent-soft);
}

.abap-biz-addjoin-popover {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  z-index: 185;
  width: min(430px, 88vw);
  padding: 10px;
  border-radius: 9px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-popover-bg, var(--abap-surface));
  box-shadow: 0 16px 36px rgba(0, 0, 0, 0.26);
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.abap-biz-addjoin-popover.align-right {
  left: auto;
  right: 0;
}

.abap-biz-addjoin-popover:has(.abap-cselect.open) {
  z-index: 215;
}

.abap-biz-addjoin-list {
  display: flex;
  flex-direction: column;
  gap: 3px;
  max-height: 185px;
  overflow-y: auto;
}

.abap-biz-addjoin-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 5px 8px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: var(--abap-surface-subtle);
  color: var(--abap-text);
  text-align: left;
  cursor: pointer;
}

.abap-biz-addjoin-item:hover:not(:disabled) {
  border-color: var(--abap-accent);
  background: var(--abap-accent-soft);
}

.abap-biz-kind-pill {
  display: inline-flex;
  align-items: center;
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 600;
  white-space: nowrap;
}

.abap-biz-kind-pill.lookup {
  background: rgba(5, 150, 105, 0.12);
  color: #059669;
}

.abap-biz-kind-pill.detail {
  background: rgba(37, 99, 235, 0.12);
  color: #2563eb;
}

/* ── Unified Grid Card & Split-Pane Peek Layout ─────────────────────────── */
.abap-biz-workspace-split {
  flex: 1;
  min-height: 0;
  display: flex;
  gap: 10px;
  overflow: hidden;
}

.abap-biz-grid-card {
  position: relative;
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--abap-border);
  border-radius: 8px;
  background: var(--abap-surface);
  overflow: hidden;
}

.abap-biz-grid-toolbar {
  position: relative;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  padding: 6px 10px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
}

.abap-biz-legend-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface);
  color: var(--abap-text-2);
  font-size: 10.5px;
  font-family: var(--abap-mono);
  cursor: pointer;
}

.abap-biz-legend-pill:hover {
  border-color: var(--abap-accent);
  color: var(--abap-text);
}

.abap-biz-table-wrap.borderless {
  flex: 1;
  min-height: 0;
  border: none;
  border-radius: 0;
}

@keyframes abapBizFlash {
  0% { background-image: linear-gradient(rgba(37, 99, 235, 0.26), rgba(37, 99, 235, 0.26)); }
  100% { background-image: linear-gradient(var(--abap-surface-subtle), var(--abap-surface-subtle)); }
}

.abap-biz-th-flash {
  animation: abapBizFlash 1.3s ease-out;
}

.abap-biz-peek-btn {
  width: 18px;
  height: 18px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--abap-text-3);
  font-size: 11px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  transition: background 0.1s ease, color 0.1s ease;
}

.abap-biz-peek-btn:hover,
.abap-biz-peek-btn.active {
  background: var(--abap-accent-soft);
  color: var(--abap-accent);
}

.abap-biz-table tbody tr.abap-biz-row-peeked td {
  background: rgba(124, 58, 237, 0.08);
}

/* ── Bottom Floating Batch Action Bar ───────────────────────────────────── */
.abap-biz-batch-float {
  position: absolute;
  bottom: 12px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 60;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 6px 10px;
  border-radius: 10px;
  border: 1px solid var(--abap-accent);
  background: var(--abap-popover-bg, var(--abap-surface));
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.24);
  font-size: 11.5px;
  white-space: nowrap;
}

.abap-biz-batch-popover {
  position: absolute;
  bottom: calc(100% + 8px);
  left: 50%;
  transform: translateX(-50%);
  z-index: 70;
  width: min(440px, 86vw);
  padding: 10px;
  border-radius: 9px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-popover-bg, var(--abap-surface));
  box-shadow: 0 14px 32px rgba(0, 0, 0, 0.28);
  display: flex;
  flex-direction: column;
  gap: 8px;
  white-space: normal;
}

/* ── Anchored Cell Quick-Action Micro-Popover ───────────────────────────── */
.abap-biz-cell-popover {
  position: fixed;
  z-index: 260;
  width: min(400px, calc(100vw - 24px));
  max-height: calc(100vh - 24px);
  overflow-y: auto;
  padding: 10px;
  border-radius: 10px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-popover-bg, var(--abap-surface));
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.28), 0 2px 6px rgba(0, 0, 0, 0.12);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.abap-biz-cell-pop-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.abap-biz-cell-val-pill {
  font-family: var(--abap-mono);
  font-size: 11.5px;
  font-weight: 600;
  color: var(--abap-accent);
  background: var(--abap-accent-soft);
  padding: 1px 6px;
  border-radius: 4px;
  max-width: 150px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.abap-biz-action-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 6px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  color: var(--abap-text);
  font-size: 11px;
  cursor: pointer;
  transition: border-color 0.12s ease, background 0.12s ease;
}

.abap-biz-action-chip.merge:hover:not(:disabled) {
  border-color: #059669;
  background: rgba(5, 150, 105, 0.12);
}

.abap-biz-action-chip.drill:hover:not(:disabled) {
  border-color: var(--abap-accent);
  background: var(--abap-accent-soft);
}

.abap-biz-ddic-mini-list {
  display: flex;
  flex-direction: column;
  gap: 3px;
  max-height: 145px;
  overflow-y: auto;
  padding: 3px 0;
}

.abap-biz-ddic-mini-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 3px 6px;
  border-radius: 5px;
  background: var(--abap-surface-subtle);
}

/* ── 1:N Master-Detail Row Peek Drawer ──────────────────────────────────── */
.abap-biz-peek-drawer {
  width: min(440px, 44%);
  min-width: 300px;
  min-height: 0;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--abap-border-strong);
  border-radius: 8px;
  background: var(--abap-surface);
  overflow: hidden;
  box-shadow: -4px 0 18px rgba(0, 0, 0, 0.08);
}

.abap-biz-peek-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 6px 10px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
}

.abap-biz-peek-badge {
  font-size: 10px;
  font-weight: 700;
  color: #7c3aed;
  background: rgba(124, 58, 237, 0.12);
  padding: 1px 6px;
  border-radius: 999px;
}

.abap-biz-peek-keys {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  padding: 5px 10px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface);
}

.abap-biz-peek-key-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 10.5px;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--abap-surface-subtle);
  border: 1px solid var(--abap-border);
}

.abap-biz-peek-tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 8px;
  overflow-x: auto;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
}

.abap-biz-peek-tab {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 6px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface);
  color: var(--abap-text-2);
  font-size: 11px;
  white-space: nowrap;
  cursor: pointer;
}

.abap-biz-peek-tab:hover {
  border-color: var(--abap-accent);
  color: var(--abap-text);
}

.abap-biz-peek-tab.active {
  border-color: var(--abap-accent);
  background: var(--abap-accent-soft);
  color: var(--abap-accent);
}

.abap-biz-peek-tab.add {
  border-style: dashed;
}

.abap-biz-peek-cnt {
  font-size: 9.5px;
  font-family: var(--abap-mono);
  padding: 0 4px;
  border-radius: 999px;
  background: rgba(128, 128, 128, 0.16);
}

.abap-biz-peek-custom {
  padding: 7px 9px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
}

.abap-biz-peek-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 6px 9px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface);
}

.abap-biz-peek-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
}

.abap-biz-peek-state {
  padding: 20px 14px;
  text-align: center;
  font-size: 11.5px;
  color: var(--abap-text-3);
}

.abap-biz-table.compact thead th {
  padding: 5px 7px;
  font-size: 11px;
}

.abap-biz-table.compact tbody td {
  padding: 4px 7px;
  font-size: 11px;
  max-width: 180px;
}

/* ── MCP Connection & Permission Manager ────────────────────────────────── */
.abap-conn-table {
  width: 100%;
  border-collapse: collapse;
  border: 1px solid var(--abap-border);
  border-radius: 7px;
  overflow: hidden;
  background: var(--abap-surface);
  font-size: 12px;
}

.abap-conn-table th {
  width: 96px;
  padding: 7px 10px;
  text-align: left;
  font-weight: 500;
  color: var(--abap-text-3);
  background: var(--abap-surface-subtle);
  border-bottom: 1px solid var(--abap-border);
  border-right: 1px solid var(--abap-border);
  white-space: nowrap;
}

.abap-conn-table td {
  padding: 7px 12px;
  color: var(--abap-text);
  border-bottom: 1px solid var(--abap-border);
  border-right: 1px solid var(--abap-border);
  word-break: break-all;
}

.abap-conn-table td.mono {
  font-family: var(--abap-mono);
}

.abap-conn-table tr:last-child th,
.abap-conn-table tr:last-child td {
  border-bottom: none;
}

.abap-conn-table td:last-child {
  border-right: none;
}

.abap-conn-perm-box {
  padding: 12px;
  border-radius: 7px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.abap-conn-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 80;
  background: rgba(0, 0, 0, 0.45);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}

.abap-conn-modal {
  box-sizing: border-box;
  width: min(700px, 100%);
  max-height: 90vh;
  overflow: auto;
  padding: 16px;
  border-radius: 10px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-surface);
  box-shadow: 0 20px 44px rgba(0, 0, 0, 0.3);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.abap-conn-modal *,
.abap-conn-modal *::before,
.abap-conn-modal *::after {
  box-sizing: border-box;
}

.abap-conn-form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 9px;
}

.abap-conn-field {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 11.5px;
  color: var(--abap-text-2);
}

.abap-fav-modal-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.12fr) minmax(0, 0.88fr);
  gap: 14px;
  min-height: 300px;
  align-items: stretch;
}

.abap-fav-modal-pane {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.abap-fav-modal-pane.form {
  border-left: 1px solid var(--abap-border);
  padding-left: 14px;
}

@media (max-width: 720px) {
  .abap-fav-modal-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .abap-fav-modal-pane.form {
    border-left: none;
    border-top: 1px solid var(--abap-border);
    padding-left: 0;
    padding-top: 12px;
  }
}

/* ── Smart DDIC Decode Badges & Document 360 Panorama ───────────────────── */
.abap-biz-fixed-tag {
  display: inline-block;
  margin-left: 5px;
  padding: 0 5px;
  border-radius: 4px;
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 500;
  color: var(--abap-text-2);
  background: var(--abap-surface-subtle);
  border: 1px solid var(--abap-border);
  text-decoration: none;
}

.abap-biz-curr-tag {
  display: inline-block;
  margin-left: 5px;
  padding: 0 5px;
  border-radius: 4px;
  font-size: 10.5px;
  font-weight: 600;
  color: var(--abap-accent);
  background: var(--abap-accent-soft);
}

.abap-biz-alpha-hint {
  font-size: 10px;
  font-family: var(--abap-mono);
  color: var(--abap-accent);
  background: var(--abap-accent-soft);
  padding: 2px 6px;
  border-radius: 4px;
  white-space: nowrap;
}

.abap-biz-pano-metrics {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.abap-biz-pano-metric {
  min-width: 115px;
  padding: 7px 11px;
  border-radius: 7px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface);
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.abap-biz-pano-metric.ok {
  border-color: rgba(22, 163, 74, 0.35);
}

.abap-biz-pano-metric.warn {
  border-color: rgba(217, 119, 6, 0.45);
}

.abap-biz-pano-metric.err {
  border-color: rgba(220, 38, 38, 0.45);
}

.abap-biz-pano-blocker {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 10px;
  border-radius: 7px;
  border: 1px solid var(--abap-border);
  font-size: 11.5px;
}

.abap-biz-pano-blocker.ok {
  border-color: rgba(22, 163, 74, 0.35);
  background: rgba(22, 163, 74, 0.07);
}

.abap-biz-pano-blocker.warn {
  border-color: rgba(217, 119, 6, 0.4);
  background: rgba(217, 119, 6, 0.08);
}

.abap-biz-pano-blocker.err {
  border-color: rgba(220, 38, 38, 0.42);
  background: rgba(220, 38, 38, 0.08);
}

.abap-biz-pano-stage {
  border: 1px solid var(--abap-border);
  border-radius: 8px;
  background: var(--abap-surface);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.abap-biz-pano-stage-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  padding: 7px 10px;
  background: var(--abap-surface-subtle);
  border-bottom: 1px solid var(--abap-border);
}

/* ── Plan D: Grouped Table Header + Visual ER Relation Canvas ────────────── */
.abap-biz-group-th {
  padding: 5px 9px !important;
  font-size: 11.5px;
  font-weight: 600;
  white-space: nowrap;
  cursor: default !important;
  border-right: 1px solid var(--abap-border-strong);
  border-bottom: 1px solid var(--abap-border) !important;
}

.abap-biz-group-th-inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.abap-biz-group-badge {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 6px;
  border-radius: 4px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface);
  color: var(--abap-text-2);
  font-family: var(--abap-mono);
  font-size: 10px;
  font-weight: 500;
  cursor: pointer;
}

.abap-biz-group-badge:hover {
  border-color: var(--abap-accent);
  color: var(--abap-accent);
}

.abap-biz-addcol-th {
  width: 74px;
  min-width: 74px;
  text-align: center !important;
  vertical-align: middle !important;
  padding: 4px 6px !important;
  cursor: default !important;
  background: var(--abap-surface-subtle) !important;
  border-left: 1px dashed var(--abap-border-strong);
}

.abap-biz-addcol-td {
  width: 74px;
  min-width: 74px;
  border-left: 1px dashed var(--abap-border);
  background: var(--abap-surface-subtle);
  opacity: 0.45;
}

.abap-er-canvas {
  border: 1px solid var(--abap-border);
  border-radius: 8px;
  background: var(--abap-surface);
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  overflow: visible;
}

.abap-er-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  padding: 7px 10px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  border-radius: 8px 8px 0 0;
}

.abap-er-stage {
  position: relative;
  overflow: auto;
  background-color: var(--abap-bg);
  background-image: radial-gradient(var(--abap-border-strong) 1px, transparent 1px);
  background-size: 16px 16px;
  border-radius: 0 0 8px 8px;
}

.abap-er-world {
  position: relative;
}

.abap-er-svg {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.abap-er-edge-pill {
  position: absolute;
  transform: translate(-50%, -50%);
  z-index: 6;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-surface);
  color: var(--abap-text-2);
  font-family: var(--abap-mono);
  font-size: 10px;
  white-space: nowrap;
  cursor: pointer;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.08);
  transition: border-color 0.12s ease, transform 0.12s ease;
}

.abap-er-edge-pill:hover,
.abap-er-edge-pill.active {
  transform: translate(-50%, -50%) scale(1.04);
}

.abap-er-node {
  position: absolute;
  z-index: 4;
  border: 1px solid var(--abap-border-strong);
  border-top-width: 3px;
  border-radius: 7px;
  background: var(--abap-surface);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.07);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.abap-er-node-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 6px 8px;
  border-bottom: 1px solid var(--abap-border);
  flex-shrink: 0;
}

.abap-er-node-fields {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 3px 4px;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.abap-er-field-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  padding: 2px 4px;
  border-radius: 4px;
  font-size: 11px;
}

.abap-er-field-row:hover {
  background: var(--abap-surface-hover);
}

.abap-er-field-row.linked {
  background: var(--abap-accent-soft);
}

.abap-er-field-row.port-active {
  outline: 1px solid var(--abap-accent);
}

.abap-er-field-label {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  flex: 1;
  cursor: pointer;
}

.abap-er-port-btn {
  width: 17px;
  height: 17px;
  flex-shrink: 0;
  border-radius: 999px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-surface);
  color: var(--abap-text-2);
  font-size: 11px;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  opacity: 0.45;
  transition: opacity 0.12s ease, border-color 0.12s ease, color 0.12s ease;
}

.abap-er-field-row:hover .abap-er-port-btn,
.abap-er-field-row.linked .abap-er-port-btn,
.abap-er-field-row.port-active .abap-er-port-btn {
  opacity: 1;
}

.abap-er-port-btn:hover {
  border-color: var(--abap-accent);
  color: var(--abap-accent);
}

.abap-er-subbar {
  padding: 8px 10px;
  border-top: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

/* ── Error Detective (报错破案) ────────────────────────────────────────────── */
.abap-detective-wrap {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 12px;
  gap: 10px;
  overflow: hidden;
}

.abap-detective-inputbar {
  position: relative;
  z-index: 40;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.abap-detective-inputbar:has(.abap-cselect.open) {
  z-index: 190;
}

.abap-detective-main-input {
  flex: 1;
  min-width: 240px;
  display: flex;
  align-items: center;
  gap: 6px;
  position: relative;
}

.abap-detective-clear-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: var(--abap-text-3);
  font-size: 11px;
  cursor: pointer;
  flex-shrink: 0;
}

.abap-detective-clear-btn:hover {
  background: var(--abap-surface-hover);
  color: var(--abap-text);
}

.abap-detective-parsed-pill {
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--abap-accent-soft);
  color: var(--abap-accent);
  font-family: var(--abap-mono);
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
  flex-shrink: 0;
}

.abap-detective-filterbar {
  position: relative;
  z-index: 30;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.abap-detective-filterbar:has(.abap-cselect.open) {
  z-index: 185;
}

.abap-detective-demo-group {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  margin-left: auto;
}

.abap-detective-body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  overflow: auto;
  padding-right: 2px;
}

.abap-detective-steps {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.abap-detective-step {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  border-radius: 6px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  font-size: 11px;
}

.abap-detective-step-name {
  font-weight: 600;
  color: var(--abap-text);
}

.abap-detective-step-summary {
  color: var(--abap-text-2);
}

.abap-detective-step-ms {
  color: var(--abap-text-3);
  font-family: var(--abap-mono);
  font-size: 10.5px;
}

.abap-detective-verdict {
  border: 1px solid var(--abap-border);
  border-left-width: 3px;
  border-radius: 8px;
  padding: 10px 12px;
  background: var(--abap-surface);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.abap-detective-verdict.sev-err {
  border-left-color: var(--abap-err, #dc2626);
}

.abap-detective-verdict.sev-warn {
  border-left-color: var(--abap-warn, #d97706);
}

.abap-detective-verdict.sev-ok {
  border-left-color: var(--abap-ok, #16a34a);
}

.abap-detective-verdict-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.abap-detective-headline {
  font-size: 13px;
  line-height: 1.45;
  color: var(--abap-text);
}

.abap-detective-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 600;
  flex-shrink: 0;
}

.abap-detective-badge.sev-err {
  background: rgba(220, 38, 38, 0.12);
  color: var(--abap-err, #dc2626);
}

.abap-detective-badge.sev-warn {
  background: rgba(217, 119, 6, 0.14);
  color: var(--abap-warn, #d97706);
}

.abap-detective-badge.sev-ok {
  background: rgba(22, 163, 74, 0.12);
  color: var(--abap-ok, #16a34a);
}

.abap-detective-badge.demo {
  background: var(--abap-accent-soft);
  color: var(--abap-accent);
}

.abap-detective-verdict-rows {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.abap-detective-verdict-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 12px;
  line-height: 1.5;
}

.abap-detective-row-k {
  flex-shrink: 0;
  width: 32px;
  font-size: 11px;
  font-weight: 600;
  color: var(--abap-text-3);
}

.abap-detective-row-v {
  color: var(--abap-text-2);
}

.abap-detective-grid {
  display: grid;
  grid-template-columns: minmax(320px, 1.05fr) minmax(320px, 1fr);
  gap: 10px;
  min-height: 0;
  flex: 1;
}

@media (max-width: 960px) {
  .abap-detective-grid {
    grid-template-columns: 1fr;
  }
}

.abap-detective-pane {
  border: 1px solid var(--abap-border);
  border-radius: 8px;
  background: var(--abap-surface);
  display: flex;
  flex-direction: column;
  min-height: 220px;
  overflow: hidden;
}

.abap-detective-pane-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  flex-wrap: wrap;
}

.abap-detective-pane-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--abap-text);
}

.abap-detective-code-card {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}

.abap-detective-code-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 10px;
  border-bottom: 1px solid var(--abap-border);
  font-size: 11.5px;
  flex-wrap: wrap;
}

.abap-detective-chip-mono {
  padding: 1px 6px;
  border-radius: 4px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  color: var(--abap-text-2);
  font-family: var(--abap-mono);
  font-size: 10.5px;
  flex-shrink: 0;
}

.abap-detective-chip-err {
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(220, 38, 38, 0.14);
  color: var(--abap-err, #dc2626);
  font-family: var(--abap-mono);
  font-size: 10.5px;
  font-weight: 600;
  flex-shrink: 0;
}

.abap-detective-cond {
  font-family: var(--abap-mono);
  font-size: 11px;
  color: var(--abap-warn, #d97706);
  background: rgba(217, 119, 6, 0.08);
  padding: 1px 6px;
  border-radius: 4px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}

.abap-detective-code-scroll {
  flex: 1;
  overflow: auto;
  padding: 6px 0;
  font-family: var(--abap-mono);
  font-size: 11.5px;
  line-height: 1.55;
  background: var(--abap-surface);
}

.abap-detective-code-line {
  display: flex;
  padding: 0 10px;
  white-space: pre;
}

.abap-detective-code-line.hit {
  background: rgba(220, 38, 38, 0.12);
  border-left: 2px solid var(--abap-err, #dc2626);
  padding-left: 8px;
  font-weight: 600;
}

.abap-detective-ln {
  width: 38px;
  flex-shrink: 0;
  color: var(--abap-text-3);
  text-align: right;
  padding-right: 10px;
  user-select: none;
}

.abap-detective-src {
  color: var(--abap-text);
}

.abap-detective-ref-tables {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  padding: 7px 10px;
  border-top: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
}

.abap-detective-evidence-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px 10px;
  overflow: auto;
  flex: 1;
}

.abap-detective-ev-card {
  border: 1px solid var(--abap-border);
  border-radius: 7px;
  padding: 8px 10px;
  background: var(--abap-surface-subtle);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.abap-detective-ev-card.st-err {
  border-color: rgba(220, 38, 38, 0.35);
}

.abap-detective-ev-card.st-warn {
  border-color: rgba(217, 119, 6, 0.35);
}

.abap-detective-ev-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.abap-detective-ev-title {
  font-size: 12px;
  color: var(--abap-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.abap-detective-ev-detail {
  font-size: 11.5px;
  color: var(--abap-text-2);
  line-height: 1.45;
}

.abap-detective-mini-table-wrap {
  overflow-x: auto;
  border: 1px solid var(--abap-border);
  border-radius: 5px;
  background: var(--abap-surface);
}

.abap-detective-mini-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 11px;
  font-family: var(--abap-mono);
}

.abap-detective-mini-table th,
.abap-detective-mini-table td {
  padding: 4px 7px;
  border-bottom: 1px solid var(--abap-border);
  text-align: left;
  white-space: nowrap;
}

.abap-detective-mini-table th {
  background: var(--abap-surface-subtle);
  color: var(--abap-text-2);
  font-weight: 600;
}

.abap-detective-mini-table tr:last-child td {
  border-bottom: none;
}

.abap-detective-empty-box {
  padding: 20px 14px;
  font-size: 12px;
  color: var(--abap-text-3);
  text-align: center;
}

/* ── ABAP Logic Flow Studio (逻辑画布) ────────────────────────────────────── */
.abap-flow-wrap {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--abap-bg);
}

.abap-flow-toolbar {
  position: relative;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface);
  flex-wrap: wrap;
}

.abap-flow-toolbar:has(.abap-cselect.open) {
  z-index: 200;
}

.abap-flow-toolbar-left,
.abap-flow-toolbar-right {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.abap-flow-search-box {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.abap-flow-search-dropdown {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  width: 380px;
  max-height: 300px;
  overflow: auto;
  border: 1px solid var(--abap-border-strong);
  border-radius: 8px;
  background: var(--abap-surface);
  box-shadow: 0 10px 28px rgba(15, 23, 42, 0.16);
  z-index: 220;
  padding: 4px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.abap-flow-search-item {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 6px 8px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--abap-text);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}

.abap-flow-search-item:hover {
  background: var(--abap-surface-hover);
}

.abap-flow-search-desc {
  color: var(--abap-text-3);
  font-size: 11px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
}

.abap-flow-search-empty {
  padding: 14px;
  text-align: center;
  font-size: 12px;
  color: var(--abap-text-3);
}

.abap-flow-toast {
  font-size: 11.5px;
  color: var(--abap-ok, #16a34a);
  font-weight: 500;
  padding-right: 4px;
}

.abap-flow-subbar {
  position: relative;
  z-index: 45;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 12px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  flex-wrap: wrap;
}

.abap-flow-subbar:has(.abap-cselect.open) {
  z-index: 195;
}

.abap-flow-unit-tabs,
.abap-flow-metrics {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}

.abap-flow-obj-title {
  font-family: var(--abap-mono);
  font-size: 12px;
  color: var(--abap-text);
}

.abap-flow-divider {
  width: 1px;
  height: 14px;
  background: var(--abap-border-strong);
  margin: 0 2px;
}

.abap-flow-stat {
  font-size: 11px;
  color: var(--abap-text-2);
  padding: 2px 6px;
  border-radius: 4px;
  background: var(--abap-surface);
  border: 1px solid var(--abap-border);
  font-family: var(--abap-mono);
}

.abap-flow-stat.err {
  color: var(--abap-err, #dc2626);
  border-color: rgba(220, 38, 38, 0.35);
  background: rgba(220, 38, 38, 0.06);
}

.abap-flow-risk-pill {
  border: 1px solid rgba(217, 119, 6, 0.45);
  background: rgba(217, 119, 6, 0.12);
  color: var(--abap-warn, #b45309);
  border-radius: 999px;
  padding: 2px 8px;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}

.abap-flow-risk-pill.err {
  border-color: rgba(220, 38, 38, 0.45);
  background: rgba(220, 38, 38, 0.12);
  color: var(--abap-err, #dc2626);
}

.abap-flow-zoom-group {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

.abap-flow-zoom-val {
  min-width: 38px;
  text-align: center;
  font-family: var(--abap-mono);
  font-size: 11px;
  color: var(--abap-text-2);
}

.abap-flow-main {
  flex: 1;
  min-height: 0;
  display: flex;
  overflow: hidden;
}

.abap-flow-viewport {
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow: auto;
  position: relative;
  cursor: grab;
  background-color: var(--abap-bg);
  background-image: radial-gradient(var(--abap-border-strong) 1px, transparent 1px);
  background-size: 18px 18px;
}

.abap-flow-viewport.dragging {
  cursor: grabbing;
  user-select: none;
}

.abap-flow-stage {
  position: relative;
}

.abap-flow-lane {
  position: absolute;
  border-radius: 10px;
  border: 1px solid var(--abap-border);
  background: rgba(148, 163, 184, 0.04);
  pointer-events: none;
}

.abap-flow-lane-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  font-size: 11.5px;
  font-weight: 700;
  color: var(--abap-text-2);
  border-bottom: 1px dashed var(--abap-border);
}

.abap-flow-lane-cnt {
  font-family: var(--abap-mono);
  font-size: 10.5px;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--abap-surface);
  border: 1px solid var(--abap-border);
}

.abap-flow-svg {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

@keyframes abapFlowDash {
  to {
    stroke-dashoffset: -20;
  }
}

.abap-flow-edge-active {
  animation: abapFlowDash 0.8s linear infinite;
}

.abap-flow-node {
  position: absolute;
  border-radius: 8px;
  border: 1px solid var(--abap-border-strong);
  border-left-width: 3px;
  background: var(--abap-surface);
  padding: 7px 10px;
  box-shadow: 0 1px 4px rgba(15, 23, 42, 0.05);
  display: flex;
  flex-direction: column;
  gap: 3px;
  cursor: pointer;
  box-sizing: border-box;
  contain: layout style;
}

.abap-flow-node:hover {
  border-color: var(--abap-accent);
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.1);
  z-index: 8;
}

.abap-flow-node.kind-unit_card {
  border-left-width: 4px;
  border-left-color: var(--abap-accent);
}

.abap-flow-node-tags {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
  margin-top: 1px;
}

.abap-flow-mini-tag {
  font-family: var(--abap-mono);
  font-size: 9.5px;
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--abap-surface-subtle);
  border: 1px solid var(--abap-border);
  color: var(--abap-text-2);
}

.abap-flow-mini-tag.err {
  background: rgba(220, 38, 38, 0.1);
  border-color: rgba(220, 38, 38, 0.25);
  color: var(--abap-err, #dc2626);
}

.abap-flow-mini-tag.ok {
  background: rgba(22, 163, 74, 0.1);
  border-color: rgba(22, 163, 74, 0.25);
  color: var(--abap-ok, #15803d);
}

.abap-flow-code-window-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 5px 10px;
  font-size: 11px;
  color: var(--abap-text-3);
  background: var(--abap-surface-subtle);
  border-bottom: 1px solid var(--abap-border);
}

.abap-flow-node.selected {
  box-shadow: 0 0 0 2px var(--abap-accent), 0 8px 20px rgba(37, 99, 235, 0.16);
  z-index: 12;
}

.abap-flow-node.connected {
  z-index: 6;
}

.abap-flow-node.dimmed {
  opacity: 0.24;
}

.abap-flow-node.kind-input,
.abap-flow-node.kind-table_read,
.abap-flow-node.kind-query {
  border-left-color: #2563eb;
}

.abap-flow-node.kind-loop {
  border-left-color: #7c3aed;
}

.abap-flow-node.kind-branch {
  border-left-color: #d97706;
}

.abap-flow-node.kind-call,
.abap-flow-node.kind-bapi_out {
  border-left-color: #9333ea;
}

.abap-flow-node.kind-throw,
.abap-flow-node.kind-error_out {
  border-left-color: #dc2626;
  background: rgba(220, 38, 38, 0.04);
}

.abap-flow-node.kind-write,
.abap-flow-node.kind-table_write {
  border-left-color: #16a34a;
  background: rgba(22, 163, 74, 0.04);
}

.abap-flow-node.kind-output,
.abap-flow-node.kind-alv_out {
  border-left-color: #0891b2;
}

.abap-flow-node-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.abap-flow-node-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--abap-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.abap-flow-node-badge {
  flex-shrink: 0;
  padding: 1px 5px;
  border-radius: 4px;
  font-family: var(--abap-mono);
  font-size: 9.5px;
  font-weight: 700;
  background: var(--abap-surface-subtle);
  color: var(--abap-text-2);
  border: 1px solid var(--abap-border);
}

.abap-flow-node-badge.kind-throw,
.abap-flow-node-badge.kind-error_out {
  background: rgba(220, 38, 38, 0.12);
  color: var(--abap-err, #dc2626);
  border-color: rgba(220, 38, 38, 0.25);
}

.abap-flow-node-badge.kind-write,
.abap-flow-node-badge.kind-table_write {
  background: rgba(22, 163, 74, 0.12);
  color: var(--abap-ok, #15803d);
  border-color: rgba(22, 163, 74, 0.25);
}

.abap-flow-node-badge.kind-query,
.abap-flow-node-badge.kind-table_read,
.abap-flow-node-badge.kind-input {
  background: rgba(37, 99, 235, 0.1);
  color: #1d4ed8;
  border-color: rgba(37, 99, 235, 0.2);
}

.abap-flow-node-badge.kind-branch {
  background: rgba(217, 119, 6, 0.12);
  color: #b45309;
  border-color: rgba(217, 119, 6, 0.25);
}

.abap-flow-node-sub {
  font-size: 11px;
  color: var(--abap-text-2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.abap-flow-node-foot {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: auto;
  padding-top: 2px;
}

.abap-flow-node-line {
  font-family: var(--abap-mono);
  font-size: 10px;
  color: var(--abap-text-3);
}

.abap-flow-node-risk {
  font-size: 10px;
  font-weight: 600;
  color: #b45309;
  background: rgba(217, 119, 6, 0.14);
  padding: 0 5px;
  border-radius: 4px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.abap-flow-inline-act {
  margin-left: auto;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  color: var(--abap-accent);
  font-size: 10px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 4px;
  cursor: pointer;
}

.abap-flow-inline-act:hover {
  border-color: var(--abap-accent);
  background: var(--abap-accent-soft);
}

.abap-flow-resizer {
  width: 6px;
  margin-left: -3px;
  margin-right: -2px;
  flex-shrink: 0;
  cursor: col-resize;
  position: relative;
  z-index: 20;
  background: transparent;
}

.abap-flow-resizer::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: 2px;
  width: 2px;
  background: transparent;
  transition: background 0.12s ease;
}

.abap-flow-resizer:hover::after,
.abap-flow-resizer.active::after {
  background: var(--abap-accent);
}

.abap-flow-drawer {
  min-width: 220px;
  max-width: calc(100% - 200px);
  flex-shrink: 0;
  border-left: 1px solid var(--abap-border);
  background: var(--abap-surface);
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.abap-flow-drawer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
}

.abap-flow-inspector {
  padding: 8px 10px 10px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  display: flex;
  flex-direction: column;
  gap: 6px;
  overflow-y: auto;
  overflow-x: hidden;
  flex-shrink: 0;
}

.abap-flow-detail-tabbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  flex-wrap: wrap;
  padding-top: 2px;
}

.abap-flow-inspector-slim {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  cursor: pointer;
  flex-shrink: 0;
}

.abap-flow-inspector-slim:hover {
  background: var(--abap-hover, rgba(148, 163, 184, 0.08));
}

.abap-flow-slim-stats {
  font-size: 11px;
  color: var(--abap-text-3);
  white-space: nowrap;
}

.abap-flow-hresizer {
  height: 9px;
  flex-shrink: 0;
  cursor: row-resize;
  position: relative;
  z-index: 15;
  background: var(--abap-surface);
  border-bottom: 1px solid var(--abap-border);
  display: flex;
  align-items: center;
  justify-content: center;
}

.abap-flow-hresizer::before {
  content: '';
  width: 32px;
  height: 3px;
  border-radius: 999px;
  background: var(--abap-border-strong, rgba(148, 163, 184, 0.45));
  transition: background 0.12s ease, width 0.12s ease;
}

.abap-flow-hresizer:hover::before,
.abap-flow-hresizer.active::before {
  width: 48px;
  background: var(--abap-accent);
}

.abap-flow-cache-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 340px;
  overflow-y: auto;
}

.abap-flow-cache-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 7px 10px;
  border-radius: 7px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
}

.abap-flow-code-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 6px 0;
  font-family: var(--abap-mono);
  font-size: 11.5px;
  line-height: 1.55;
}

.abap-flow-code-line {
  display: flex;
  padding: 0 10px;
  white-space: pre;
  cursor: pointer;
}

.abap-flow-code-line:hover {
  background: var(--abap-surface-hover);
}

.abap-flow-code-line.hit {
  background: rgba(37, 99, 235, 0.12);
  border-left: 2px solid var(--abap-accent);
  padding-left: 8px;
}

.abap-flow-code-line.hit-err {
  background: rgba(220, 38, 38, 0.12);
  border-left: 2px solid var(--abap-err, #dc2626);
  padding-left: 8px;
}

.abap-flow-code-ln {
  width: 34px;
  flex-shrink: 0;
  color: var(--abap-text-3);
  text-align: right;
  padding-right: 10px;
  user-select: none;
}

.abap-flow-code-src {
  color: var(--abap-text);
}

.abap-flow-modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.45);
  z-index: 400;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}

.abap-flow-modal {
  width: min(680px, 94vw);
  border-radius: 10px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-surface);
  box-shadow: 0 20px 50px rgba(15, 23, 42, 0.25);
  overflow: visible;
}

.abap-flow-modal > .abap-flow-drawer-head {
  border-radius: 10px 10px 0 0;
}

.abap-flow-textarea {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid var(--abap-border);
  border-radius: 6px;
  background: var(--abap-bg);
  color: var(--abap-text);
  font-family: var(--abap-mono);
  font-size: 12px;
  padding: 8px 10px;
  resize: vertical;
}

.abap-flow-bundlebar {
  position: relative;
  z-index: 52;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-accent-soft);
  flex-wrap: wrap;
}

.abap-flow-bundlebar:has(.abap-cselect.open) {
  z-index: 198;
}

.abap-flow-bundle-label {
  font-size: 11.5px;
  font-weight: 700;
  color: var(--abap-accent);
  font-family: var(--abap-mono);
  flex-shrink: 0;
}

.abap-flow-search-row {
  display: flex;
  align-items: center;
}

.abap-flow-search-tag {
  flex-shrink: 0;
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 600;
  background: var(--abap-accent-soft);
  color: var(--abap-accent);
}

.abap-flow-search-tag.muted {
  background: var(--abap-surface-subtle);
  color: var(--abap-text-3);
}

.abap-flow-fav-editor {
  position: relative;
  z-index: 30;
  border: 1px solid var(--abap-border);
  border-radius: 7px;
  padding: 8px;
  background: var(--abap-surface-subtle);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.abap-flow-fav-editor:has(.abap-cselect.open) {
  z-index: 210;
}

.abap-flow-fav-list {
  max-height: 360px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.abap-flow-fav-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  border: 1px solid var(--abap-border);
  border-radius: 7px;
  background: var(--abap-surface-subtle);
}

/* ── Declarative Views (*_SEL Selection Screen + *_TOP Data Model) ────────── */
.abap-decl-canvas {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: auto;
  padding: 12px 14px;
  gap: 10px;
  background-color: var(--abap-bg);
  background-image: radial-gradient(var(--abap-border-strong) 1px, transparent 1px);
  background-size: 18px 18px;
}

.abap-decl-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  padding: 7px 10px;
  border: 1px solid var(--abap-border);
  border-radius: 8px;
  background: var(--abap-surface);
}

.abap-sel-screen-frame {
  max-width: 860px;
  width: 100%;
  border: 1px solid var(--abap-border-strong);
  border-radius: 10px;
  background: var(--abap-surface);
  box-shadow: 0 4px 16px rgba(15, 23, 42, 0.06);
  overflow: hidden;
}

.abap-sel-screen-titlebar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
}

.abap-sel-exec-btn {
  padding: 2px 8px;
  border-radius: 5px;
  background: rgba(22, 163, 74, 0.14);
  color: var(--abap-ok, #15803d);
  font-size: 11px;
  font-weight: 700;
  font-family: var(--abap-mono);
}

.abap-sel-blocks {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
}

.abap-sel-block {
  border-radius: 8px;
  background: var(--abap-surface);
}

.abap-sel-block.framed {
  border: 1px solid var(--abap-border-strong);
}

.abap-sel-block-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 10px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  font-size: 12px;
  font-weight: 600;
  color: var(--abap-text);
  cursor: pointer;
}

.abap-sel-block-body {
  display: flex;
  flex-direction: column;
  padding: 6px;
  gap: 3px;
}

.abap-sel-row {
  display: grid;
  grid-template-columns: minmax(170px, 230px) minmax(200px, 1fr) auto;
  align-items: center;
  gap: 10px;
  padding: 6px 8px;
  border-radius: 6px;
  border: 1px solid transparent;
  cursor: pointer;
}

.abap-sel-row:hover {
  background: var(--abap-surface-hover);
}

.abap-sel-row.selected {
  background: var(--abap-accent-soft);
  border-color: var(--abap-accent);
}

.abap-sel-row.modif-hi {
  border-color: rgba(217, 119, 6, 0.55);
  background: rgba(217, 119, 6, 0.08);
}

.abap-sel-row.dimmed {
  opacity: 0.3;
}

.abap-sel-row.hidden-fld {
  opacity: 0.55;
  border-style: dashed;
  border-color: var(--abap-border);
}

.abap-sel-label-col {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.abap-sel-label-txt {
  font-size: 12px;
  font-weight: 500;
  color: var(--abap-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.abap-sel-req {
  color: var(--abap-err, #dc2626);
  font-weight: 700;
  margin-right: 3px;
}

.abap-sel-tech-name {
  font-family: var(--abap-mono);
  font-size: 10.5px;
  color: var(--abap-text-3);
}

.abap-sel-widget-col {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.abap-sel-range-box {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.abap-sel-fake-input {
  display: inline-block;
  min-width: 96px;
  height: 24px;
  line-height: 22px;
  padding: 0 7px;
  border-radius: 4px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-bg);
  font-family: var(--abap-mono);
  font-size: 11px;
  color: var(--abap-text);
}

.abap-sel-fake-input.wide {
  min-width: 170px;
}

.abap-sel-to {
  font-size: 11px;
  color: var(--abap-text-3);
}

.abap-sel-multi-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 4px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-surface-subtle);
  color: var(--abap-text-2);
  font-size: 11px;
}

.abap-sel-toggle-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  color: var(--abap-text-2);
  cursor: pointer;
}

.abap-sel-sim-btn {
  display: inline-flex;
  align-items: center;
  padding: 3px 10px;
  border-radius: 5px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-surface-subtle);
  font-size: 11.5px;
  font-weight: 600;
}

.abap-sel-meta-col {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
}

.abap-flow-mini-tag.modif {
  background: rgba(217, 119, 6, 0.12);
  border-color: rgba(217, 119, 6, 0.3);
  color: #b45309;
}

.abap-sel-uline {
  height: 1px;
  background: var(--abap-border-strong);
  margin: 4px 6px;
}

.abap-sel-skip {
  height: 8px;
}

/* Data Model 3-Column Board (*_TOP) */
.abap-dm-grid {
  display: grid;
  grid-template-columns: minmax(200px, 0.85fr) minmax(300px, 1.35fr) minmax(240px, 1fr);
  gap: 10px;
  flex: 1;
  min-height: 0;
}

@media (max-width: 980px) {
  .abap-dm-grid {
    grid-template-columns: 1fr;
  }
}

.abap-dm-col {
  border: 1px solid var(--abap-border);
  border-radius: 10px;
  background: var(--abap-surface);
  display: flex;
  flex-direction: column;
  min-height: 220px;
  overflow: hidden;
}

.abap-dm-col-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 10px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  font-size: 12px;
  font-weight: 700;
  color: var(--abap-text-2);
}

.abap-dm-col-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px;
  overflow-y: auto;
  flex: 1;
}

.abap-dm-card {
  border: 1px solid var(--abap-border-strong);
  border-left-width: 3px;
  border-radius: 8px;
  padding: 7px 9px;
  background: var(--abap-surface);
  display: flex;
  flex-direction: column;
  gap: 4px;
  cursor: pointer;
}

.abap-dm-card:hover {
  border-color: var(--abap-accent);
}

.abap-dm-card.selected {
  box-shadow: 0 0 0 2px var(--abap-accent);
}

.abap-dm-card.dimmed {
  opacity: 0.25;
}

.abap-dm-card.kind-table {
  border-left-color: #2563eb;
}

.abap-dm-card.kind-type {
  border-left-color: #7c3aed;
}

.abap-dm-card.kind-global-itab {
  border-left-color: #16a34a;
}

.abap-dm-card.kind-global-struct,
.abap-dm-card.kind-global-fs {
  border-left-color: #0891b2;
}

.abap-dm-card.kind-global-object,
.abap-dm-card.kind-class {
  border-left-color: #d97706;
}

.abap-dm-field-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 3px;
  padding-top: 4px;
  border-top: 1px dashed var(--abap-border);
}

.abap-dm-field-row {
  display: grid;
  grid-template-columns: minmax(84px, auto) minmax(76px, auto) 1fr;
  gap: 6px;
  padding: 2px 4px;
  border-radius: 4px;
  font-size: 11px;
  align-items: baseline;
}

.abap-dm-field-row:hover,
.abap-dm-field-row.hit {
  background: var(--abap-accent-soft);
}

.abap-dm-fname {
  font-family: var(--abap-mono);
  font-weight: 600;
  color: var(--abap-text);
}

.abap-dm-ftype {
  font-family: var(--abap-mono);
  color: var(--abap-accent);
  font-size: 10.5px;
}

.abap-dm-fcmt {
  color: var(--abap-text-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.abap-dm-const-box {
  border: 1px solid var(--abap-border);
  border-radius: 8px;
  padding: 7px 9px;
  background: var(--abap-surface-subtle);
}

/* ── Business-First Sandbox (造数沙盒) ─────────────────────────────────────── */
.abap-sb-wrap {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.abap-sb-topbar {
  position: relative;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.abap-sb-topbar:has(.abap-cselect.open) {
  z-index: 200;
}

.abap-sb-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.abap-sb-check {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  color: var(--abap-text-2);
  cursor: pointer;
}

.abap-sb-check.warn {
  color: var(--abap-warn, #d97706);
  font-weight: 500;
}

.abap-sb-clonebar {
  position: relative;
  z-index: 35;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  padding: 7px 10px;
  border-radius: 8px;
  border: 1px solid var(--abap-border);
  background: var(--abap-accent-soft);
}

.abap-sb-clonebar:has(.abap-cselect.open) {
  z-index: 195;
}

.abap-sb-clone-tag {
  font-size: 11.5px;
  font-weight: 700;
  color: var(--abap-accent);
  flex-shrink: 0;
}

.abap-sb-sections {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.abap-sb-card {
  position: relative;
  border: 1px solid var(--abap-border);
  border-radius: 8px;
  background: var(--abap-surface);
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.abap-sb-card:has(.abap-cselect.open) {
  z-index: 180;
}

.abap-sb-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  flex-wrap: wrap;
}

.abap-sb-form-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(195px, 1fr));
  gap: 8px 10px;
}

.abap-sb-field {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.abap-sb-label {
  font-size: 11px;
  font-weight: 600;
  color: var(--abap-text-2);
}

.abap-sb-table-wrap {
  overflow-x: auto;
  border: 1px solid var(--abap-border);
  border-radius: 6px;
}

.abap-sb-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}

.abap-sb-table th {
  text-align: left;
  padding: 6px 7px;
  font-size: 11px;
  font-weight: 600;
  color: var(--abap-text-2);
  background: var(--abap-surface-subtle);
  border-bottom: 1px solid var(--abap-border);
  white-space: nowrap;
}

.abap-sb-table td {
  padding: 4px 5px;
  border-bottom: 1px solid var(--abap-border);
}

.abap-sb-table tr:last-child td {
  border-bottom: none;
}

.abap-sb-cell-inp {
  width: 100%;
  box-sizing: border-box;
  height: 26px;
  padding: 0 7px;
  border-radius: 4px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--abap-text);
  font-size: 12px;
}

.abap-sb-cell-inp.mono {
  font-family: var(--abap-mono);
}

.abap-sb-cell-inp:hover {
  border-color: var(--abap-border);
  background: var(--abap-surface-subtle);
}

.abap-sb-cell-inp:focus {
  outline: none;
  border-color: var(--abap-accent);
  background: var(--abap-bg);
}

.abap-sb-preview-pre {
  margin: 0;
  max-height: 220px;
  overflow: auto;
  font-family: var(--abap-mono);
  font-size: 11px;
  padding: 8px;
  border-radius: 6px;
  background: var(--abap-surface-subtle);
  color: var(--abap-text-2);
}

.abap-sb-ledger-row {
  border: 1px solid var(--abap-border);
  border-radius: 7px;
  padding: 7px 10px;
  background: var(--abap-surface-subtle);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

/* ── BAPI Verification Lab (BAPI验证) ──────────────────────────────────────── */
.abap-bv-wrap {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 12px;
  gap: 10px;
  overflow: hidden;
}

.abap-bv-topbar {
  position: relative;
  z-index: 45;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.abap-bv-topbar:has(.abap-cselect.open) {
  z-index: 200;
}

.abap-bv-topbar-left,
.abap-bv-topbar-right {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.abap-bv-dnastrip {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
}

.abap-bv-grid {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(340px, 1fr) minmax(360px, 1.08fr);
  gap: 10px;
}

@media (max-width: 980px) {
  .abap-bv-grid {
    grid-template-columns: 1fr;
    overflow: auto;
  }
}

.abap-bv-pane {
  border: 1px solid var(--abap-border);
  border-radius: 8px;
  background: var(--abap-surface);
  display: flex;
  flex-direction: column;
  min-height: 240px;
  overflow: clip;
}

.abap-bv-pane-head {
  position: relative;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 10px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  flex-wrap: wrap;
}

.abap-bv-pane-head:has(.abap-cselect.open) {
  z-index: 190;
}

.abap-bv-hydrate-bar {
  position: relative;
  z-index: 35;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface);
  flex-wrap: wrap;
}

.abap-bv-hydrate-bar:has(.abap-cselect.open) {
  z-index: 195;
}

.abap-bv-ext-toolbar {
  position: relative;
  z-index: 25;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.abap-bv-ext-toolbar:has(.abap-cselect.open) {
  z-index: 190;
}

.abap-bv-ext-card {
  position: relative;
  border: 1px solid var(--abap-border);
  border-radius: 7px;
  padding: 8px 10px;
  background: var(--abap-surface-subtle);
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.abap-bv-ext-card:has(.abap-cselect.open) {
  z-index: 185;
}

.abap-bv-mini-key,
.abap-bv-mini-z {
  display: inline-flex;
  align-items: center;
  padding: 0 4px;
  margin-right: 4px;
  border-radius: 3px;
  font-family: var(--abap-mono);
  font-size: 9.5px;
  font-weight: 700;
}

.abap-bv-mini-key {
  background: rgba(217, 119, 6, 0.14);
  color: var(--abap-warn, #b45309);
}

.abap-bv-mini-z {
  background: var(--abap-accent-soft);
  color: var(--abap-accent);
}

.abap-bv-len-tag {
  font-family: var(--abap-mono);
  font-size: 10.5px;
  color: var(--abap-text-3);
  min-width: 36px;
  text-align: right;
  flex-shrink: 0;
}

.abap-bv-len-tag.over {
  color: var(--abap-err, #dc2626);
  font-weight: 700;
}

.abap-bv-ruler-wrap {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding-top: 6px;
  border-top: 1px dashed var(--abap-border);
}

.abap-bv-ruler {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.abap-bv-ruler-seg {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 6px;
  border-radius: 4px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface);
  font-family: var(--abap-mono);
  font-size: 10.5px;
}

.abap-bv-ruler-seg.key {
  border-color: rgba(217, 119, 6, 0.45);
  background: rgba(217, 119, 6, 0.06);
}

.abap-bv-ruler-seg.z {
  border-color: rgba(37, 99, 235, 0.42);
  background: var(--abap-accent-soft);
}

.abap-bv-ruler-seg.over {
  border-color: rgba(220, 38, 38, 0.55);
  background: rgba(220, 38, 38, 0.08);
  color: var(--abap-err, #dc2626);
}

.abap-bv-ruler-off {
  color: var(--abap-text-3);
  font-size: 9.5px;
}

.abap-bv-ruler-name {
  font-weight: 600;
}

.abap-bv-vp-box {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 6px 8px;
  border-radius: 5px;
  border: 1px solid var(--abap-border);
  background: var(--abap-bg);
  overflow-x: auto;
}

.abap-bv-vp-line {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-family: var(--abap-mono);
  font-size: 10.5px;
  white-space: nowrap;
}

.abap-bv-vp-k {
  color: var(--abap-accent);
  font-weight: 600;
  min-width: 150px;
  flex-shrink: 0;
}

.abap-bv-vp-v {
  color: var(--abap-text-2);
  letter-spacing: 0.2px;
}

.abap-bv-pane-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 10px;
}

.abap-bv-param-card {
  position: relative;
  border: 1px solid var(--abap-border);
  border-radius: 7px;
  padding: 8px 10px;
  background: var(--abap-surface-subtle);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.abap-bv-param-card:has(.abap-cselect.open) {
  z-index: 185;
}

.abap-bv-param-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  flex-wrap: wrap;
}

.abap-bv-kv-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.abap-bv-kv-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.abap-bv-kv-k {
  min-width: 145px;
  max-width: 210px;
  font-size: 11.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.abap-bv-footer {
  position: relative;
  z-index: 25;
  border-top: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.abap-bv-footer:has(.abap-cselect.open) {
  z-index: 195;
}

.abap-bv-verify-row,
.abap-bv-run-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.abap-bv-steps {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  padding: 8px 10px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
}

.abap-bv-verdict {
  padding: 10px 12px;
  border-bottom: 1px solid var(--abap-border);
  border-left: 3px solid var(--abap-accent);
  display: flex;
  flex-direction: column;
  gap: 6px;
  background: var(--abap-surface);
}

.abap-bv-verdict.st-ok {
  border-left-color: var(--abap-ok, #16a34a);
  background: rgba(22, 163, 74, 0.04);
}

.abap-bv-verdict.st-err {
  border-left-color: var(--abap-err, #dc2626);
  background: rgba(220, 38, 38, 0.04);
}

.abap-bv-verdict.st-warn {
  border-left-color: var(--abap-warn, #d97706);
  background: rgba(217, 119, 6, 0.04);
}

.abap-bv-pill {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  flex-shrink: 0;
}

.abap-bv-pill.ok {
  background: rgba(22, 163, 74, 0.14);
  color: var(--abap-ok, #15803d);
}

.abap-bv-pill.err {
  background: rgba(220, 38, 38, 0.14);
  color: var(--abap-err, #dc2626);
}

.abap-bv-pill.warn {
  background: rgba(217, 119, 6, 0.14);
  color: var(--abap-warn, #b45309);
}

.abap-bv-pill.info {
  background: var(--abap-accent-soft);
  color: var(--abap-accent);
}

.abap-bv-reasons {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 6px 8px;
  border-radius: 6px;
  background: rgba(220, 38, 38, 0.06);
  font-size: 11.5px;
  color: var(--abap-err, #dc2626);
}

.abap-bv-reason-item {
  line-height: 1.45;
}

.abap-bv-proof-kpi {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.abap-bv-sm13-box {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 9px;
  border-radius: 6px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
}

.abap-bv-code-pre {
  margin: 0;
  padding: 10px;
  border-radius: 6px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  font-family: var(--abap-mono);
  font-size: 11.5px;
  line-height: 1.55;
  overflow: auto;
  color: var(--abap-text);
}

/* ── ABAP Flow Data-Driven Path Tracer ────────────────────────────────────── */
.abap-flow-tracebar {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 7px 12px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  flex-shrink: 0;
}

.abap-flow-tracebar-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.abap-flow-trace-inputs {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.abap-flow-trace-field {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--abap-text-2);
}

.abap-flow-trace-fname {
  font-weight: 500;
  font-size: 11.5px;
  color: var(--abap-text-2);
  white-space: nowrap;
}

.abap-flow-trace-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.abap-flow-trace-scenarios {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}

.abap-flow-trace-summary {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  padding-top: 4px;
  border-top: 1px dashed var(--abap-border);
}

.abap-flow-trace-iters {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}

.abap-flow-trace-iter-title {
  font-size: 11px;
  font-weight: 600;
  color: var(--abap-text-3);
  margin-right: 2px;
}

.abap-flow-trace-iter-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 6px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface);
  color: var(--abap-text);
  font-family: var(--abap-mono);
  font-size: 11px;
  cursor: pointer;
}

.abap-flow-trace-iter-btn:hover {
  border-color: var(--abap-accent);
}

.abap-flow-trace-iter-btn.active {
  border-color: var(--abap-accent);
  background: var(--abap-accent-soft);
  box-shadow: 0 0 0 1px var(--abap-accent);
  font-weight: 600;
}

.abap-flow-trace-iter-btn.st-blocked.active {
  border-color: var(--abap-err, #dc2626);
  background: rgba(220, 38, 38, 0.08);
  box-shadow: 0 0 0 1px rgba(220, 38, 38, 0.5);
}

.abap-flow-trace-iter-err {
  font-size: 10px;
  color: var(--abap-err, #dc2626);
  font-weight: 700;
}

.abap-flow-trace-steps {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}

.abap-flow-trace-step {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface);
  color: var(--abap-text);
  font-size: 11px;
  cursor: pointer;
}

.abap-flow-trace-step:hover {
  border-color: var(--abap-accent);
}

.abap-flow-trace-step.st-hit {
  border-color: rgba(22, 163, 74, 0.45);
  background: rgba(22, 163, 74, 0.07);
}

.abap-flow-trace-step.st-blocked {
  border-color: rgba(220, 38, 38, 0.55);
  background: rgba(220, 38, 38, 0.1);
  color: var(--abap-err, #dc2626);
  font-weight: 600;
}

.abap-flow-trace-step.st-simulated {
  border-color: rgba(124, 58, 237, 0.45);
  background: rgba(124, 58, 237, 0.08);
}

.abap-flow-trace-seq {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 15px;
  height: 15px;
  border-radius: 50%;
  background: var(--abap-border);
  font-family: var(--abap-mono);
  font-size: 9.5px;
  font-weight: 700;
}

.abap-flow-trace-pill {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 700;
  white-space: nowrap;
  flex-shrink: 0;
}

.abap-flow-trace-pill.st-hit {
  background: rgba(22, 163, 74, 0.14);
  color: var(--abap-ok, #15803d);
}

.abap-flow-trace-pill.st-blocked {
  background: rgba(220, 38, 38, 0.15);
  color: var(--abap-err, #dc2626);
}

.abap-flow-trace-pill.st-simulated {
  background: rgba(124, 58, 237, 0.14);
  color: #7c3aed;
}

.abap-flow-trace-pill.st-skipped {
  background: var(--abap-surface-subtle);
  color: var(--abap-text-3);
}

.abap-flow-node.trace-hit {
  border-color: rgba(22, 163, 74, 0.65);
  border-left-color: #16a34a;
  box-shadow: 0 0 0 2px rgba(22, 163, 74, 0.12), 0 3px 10px rgba(22, 163, 74, 0.08);
}

.abap-flow-node.trace-blocked {
  border-color: rgba(220, 38, 38, 0.8);
  border-left-color: #dc2626;
  background: rgba(220, 38, 38, 0.04);
  box-shadow: 0 0 0 2px rgba(220, 38, 38, 0.18), 0 4px 12px rgba(220, 38, 38, 0.12);
}

.abap-flow-node.trace-simulated {
  border-color: rgba(124, 58, 237, 0.65);
  border-left-color: #7c3aed;
  box-shadow: 0 0 0 2px rgba(124, 58, 237, 0.12);
}

.abap-flow-node.trace-skipped.dimmed {
  opacity: 0.34;
  filter: grayscale(0.5);
}

.abap-flow-node.trace-skipped.dimmed:hover {
  opacity: 0.88;
  filter: none;
}

.abap-flow-trace-inspect {
  margin-top: 4px;
  padding-top: 6px;
  border-top: 1px dashed var(--abap-border);
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.abap-flow-trace-sql {
  display: block;
  padding: 5px 7px;
  border-radius: 5px;
  border: 1px solid var(--abap-border);
  background: var(--abap-bg);
  font-family: var(--abap-mono);
  font-size: 10.5px;
  color: var(--abap-text-2);
  word-break: break-all;
}

.abap-flow-trace-tbl-wrap {
  overflow: auto;
  max-height: 120px;
  border: 1px solid var(--abap-border);
  border-radius: 5px;
  background: var(--abap-surface);
}

.abap-flow-trace-tbl {
  width: 100%;
  border-collapse: collapse;
  font-family: var(--abap-mono);
  font-size: 10.5px;
}

.abap-flow-trace-tbl th,
.abap-flow-trace-tbl td {
  padding: 3px 6px;
  border-bottom: 1px solid var(--abap-border);
  text-align: left;
  white-space: nowrap;
}

.abap-flow-trace-tbl th {
  background: var(--abap-surface-subtle);
  color: var(--abap-text-3);
  font-weight: 600;
}

.abap-flow-trace-vars {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

/* ── Missing-Document Funnel Elimination View (漏单排查) ──────────────────── */
.abap-funnel-wrap {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: var(--abap-bg);
  overflow: hidden;
}

.abap-funnel-bar {
  position: relative;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  padding: 8px 12px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface);
}

.abap-funnel-bar:has(.abap-cselect.open) {
  z-index: 195;
}

.abap-funnel-bar-left,
.abap-funnel-bar-right {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.abap-funnel-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.abap-funnel-verdict {
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid var(--abap-border);
  border-left-width: 4px;
  background: var(--abap-surface);
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.abap-funnel-verdict.st-err {
  border-left-color: var(--abap-err, #dc2626);
  background: rgba(220, 38, 38, 0.04);
}

.abap-funnel-verdict.st-ok {
  border-left-color: var(--abap-ok, #16a34a);
  background: rgba(22, 163, 74, 0.04);
}

.abap-funnel-verdict-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.abap-funnel-track {
  display: flex;
  flex-direction: column;
}

.abap-funnel-stage {
  display: flex;
  align-items: stretch;
  gap: 10px;
  cursor: pointer;
}

.abap-funnel-rail {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 24px;
  flex-shrink: 0;
}

.abap-funnel-num {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: var(--abap-mono);
  font-size: 11px;
  font-weight: 700;
  border: 1.5px solid var(--abap-border-strong);
  background: var(--abap-surface);
  color: var(--abap-text-2);
  flex-shrink: 0;
}

.abap-funnel-num.st-ok {
  border-color: #16a34a;
  background: rgba(22, 163, 74, 0.12);
  color: #15803d;
}

.abap-funnel-num.st-err {
  border-color: #dc2626;
  background: #dc2626;
  color: #ffffff;
}

.abap-funnel-num.st-warn {
  border-color: #d97706;
  background: rgba(217, 119, 6, 0.14);
  color: #b45309;
}

.abap-funnel-line {
  flex: 1;
  width: 2px;
  background: var(--abap-border);
  margin: 3px 0;
}

.abap-funnel-stage:last-child .abap-funnel-line {
  display: none;
}

.abap-funnel-card {
  flex: 1;
  min-width: 0;
  margin-bottom: 10px;
  padding: 9px 12px;
  border-radius: 8px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface);
  display: flex;
  flex-direction: column;
  gap: 7px;
  transition: border-color 0.12s ease, box-shadow 0.12s ease;
}

.abap-funnel-stage:hover .abap-funnel-card {
  border-color: var(--abap-accent);
}

.abap-funnel-stage.selected .abap-funnel-card {
  border-color: var(--abap-accent);
  box-shadow: 0 0 0 2px var(--abap-accent-soft);
}

.abap-funnel-stage.st-err .abap-funnel-card {
  border-color: rgba(220, 38, 38, 0.55);
  background: rgba(220, 38, 38, 0.025);
}

.abap-funnel-stage.st-warn .abap-funnel-card {
  border-color: rgba(217, 119, 6, 0.45);
}

.abap-funnel-stage.st-muted .abap-funnel-card {
  opacity: 0.52;
}

.abap-funnel-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.abap-funnel-pred-wrap {
  overflow-x: auto;
  border: 1px solid var(--abap-border);
  border-radius: 6px;
  background: var(--abap-bg);
}

.abap-funnel-pred-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 11.5px;
}

.abap-funnel-pred-table th,
.abap-funnel-pred-table td {
  padding: 5px 8px;
  text-align: left;
  border-bottom: 1px solid var(--abap-border);
}

.abap-funnel-pred-table th {
  font-size: 10.5px;
  font-weight: 600;
  color: var(--abap-text-3);
  background: var(--abap-surface-subtle);
}

.abap-funnel-pred-table tr:last-child td {
  border-bottom: none;
}

.abap-funnel-pred-table td.mono {
  font-family: var(--abap-mono);
}

.abap-funnel-pred-table td.strong {
  font-weight: 600;
}

.abap-funnel-pred-table tr.failed td {
  background: rgba(220, 38, 38, 0.08);
  color: var(--abap-err, #dc2626);
}

.abap-funnel-sample {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

/* ── Cross-Platform Theme Bridges (Standalone Dark & VS Code / Qoder / Cursor Webview) ── */
html[data-theme="dark"] .abap-diff-root {
  --abap-bg: #14171c;
  --abap-surface: #1b1f27;
  --abap-surface-subtle: rgba(255, 255, 255, 0.045);
  --abap-surface-hover: rgba(255, 255, 255, 0.085);
  --abap-popover-bg: #222731;
  --abap-border: rgba(255, 255, 255, 0.12);
  --abap-border-strong: rgba(255, 255, 255, 0.22);
  --abap-text: #e6edf3;
  --abap-text-2: #9ca3af;
  --abap-text-3: #6e7681;
  --abap-accent: #3b82f6;
  --abap-accent-soft: rgba(59, 130, 246, 0.16);
}

html[data-sap-lens-host="vscode"] .abap-diff-root {
  --abap-bg: var(--vscode-editor-background, #1e1e1e);
  --abap-surface: var(--vscode-sideBar-background, var(--vscode-editor-background, #252526));
  --abap-surface-subtle: var(--vscode-list-hoverBackground, rgba(128, 128, 128, 0.08));
  --abap-surface-hover: var(--vscode-list-activeSelectionBackground, rgba(128, 128, 128, 0.14));
  --abap-popover-bg: var(--vscode-editorWidget-background, var(--vscode-sideBar-background, #252526));
  --abap-border: var(--vscode-panel-border, var(--vscode-widget-border, rgba(128, 128, 128, 0.2)));
  --abap-border-strong: var(--vscode-contrastBorder, var(--vscode-focusBorder, rgba(128, 128, 128, 0.34)));
  --abap-text: var(--vscode-editor-foreground, var(--vscode-foreground, inherit));
  --abap-text-2: var(--vscode-descriptionForeground, #8b949e);
  --abap-text-3: var(--vscode-disabledForeground, #6e7681);
  --abap-accent: var(--vscode-button-background, #2563eb);
  --abap-accent-soft: var(--vscode-editor-selectionBackground, rgba(37, 99, 235, 0.16));
  font-family: var(--vscode-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
}

html[data-sap-lens-host="antigravity"] .abap-diff-root {
  --abap-bg: var(--color-background-primary, #ffffff);
  --abap-surface: var(--color-background-primary, #ffffff);
  --abap-surface-subtle: var(--color-background-secondary, rgba(128, 128, 128, 0.05));
  --abap-surface-hover: var(--color-background-tertiary, rgba(128, 128, 128, 0.09));
  --abap-popover-bg: var(--color-background-primary, #ffffff);
  --abap-border: var(--color-border-primary, rgba(128, 128, 128, 0.18));
  --abap-border-strong: var(--color-border-secondary, rgba(128, 128, 128, 0.3));
  --abap-text: var(--color-text-primary, #111827);
  --abap-text-2: var(--color-text-secondary, #6b7280);
  --abap-text-3: var(--color-text-tertiary, #8b949e);
  --abap-accent: var(--color-text-info, #2563eb);
  --abap-accent-soft: var(--color-background-info, rgba(37, 99, 235, 0.12));
  font-family: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
  --abap-mono: var(--font-mono, "JetBrains Mono", "Cascadia Code", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
}

html[data-sap-lens-host="antigravity"][data-theme="dark"] .abap-diff-root {
  --abap-bg: var(--color-background-primary, #14171c);
  --abap-surface: var(--color-background-secondary, #1b1f27);
  --abap-surface-subtle: rgba(255, 255, 255, 0.05);
  --abap-surface-hover: rgba(255, 255, 255, 0.09);
  --abap-popover-bg: var(--color-background-secondary, #222731);
  --abap-border: var(--color-border-primary, rgba(255, 255, 255, 0.13));
  --abap-border-strong: var(--color-border-secondary, rgba(255, 255, 255, 0.24));
  --abap-text: var(--color-text-primary, #e6edf3);
  --abap-text-2: var(--color-text-secondary, #9ca3af);
  --abap-text-3: var(--color-text-tertiary, #6e7681);
  --abap-accent: var(--color-text-info, #3b82f6);
  --abap-accent-soft: var(--color-background-info, rgba(59, 130, 246, 0.18));
}

.abap-agent-code {
  margin: 0;
  padding: 10px 12px;
  border-radius: 6px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  font-family: var(--abap-mono);
  font-size: 11.5px;
  line-height: 1.5;
  overflow: auto;
  max-height: 320px;
  color: var(--abap-text);
  white-space: pre;
}

/* ── ABAP Logic Canvas: In-Place Data-Fetch & Purpose Inspector ─────────── */
.abap-flow-node-badge.purpose-existence_mode {
  background: rgba(124, 58, 237, 0.12);
  color: #6d28d9;
}
.abap-flow-node-badge.purpose-validation {
  background: rgba(217, 119, 6, 0.14);
  color: #b45309;
}
.abap-flow-node-badge.purpose-driver_loop {
  background: rgba(37, 99, 235, 0.12);
  color: #1d4ed8;
}
.abap-flow-node-badge.purpose-interface_payload {
  background: rgba(79, 70, 229, 0.12);
  color: #4338ca;
}
.abap-flow-node-badge.purpose-enrichment {
  background: rgba(13, 148, 136, 0.12);
  color: #0f766e;
}
.abap-flow-node-badge.purpose-config_rule {
  background: rgba(100, 116, 139, 0.14);
  color: #475569;
}
.abap-flow-node-badge.purpose-data_fetch {
  background: rgba(2, 132, 199, 0.12);
  color: #0369a1;
}

.abap-flow-qdet-wrap {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px dashed var(--abap-border);
}

.abap-flow-qdet-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--abap-text-2);
}

.abap-flow-qdet-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 230px;
  overflow-y: auto;
  padding-right: 2px;
}

.abap-flow-qdet-item {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 6px 8px;
  border-radius: 6px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface);
  cursor: pointer;
  transition: border-color 0.12s ease, background 0.12s ease;
}

.abap-flow-qdet-item:hover {
  border-color: var(--abap-accent);
  background: var(--abap-surface-subtle);
}

.abap-flow-qdet-item.active {
  border-color: var(--abap-accent);
  box-shadow: 0 0 0 1px var(--abap-accent-soft);
}

.abap-flow-qdet-top {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}

.abap-flow-qdet-tbl {
  font-family: var(--abap-mono);
  font-size: 11.5px;
  font-weight: 700;
  color: var(--abap-text);
}

.abap-flow-qdet-mode {
  font-size: 10.5px;
  color: var(--abap-text-3);
  font-family: var(--abap-mono);
  margin-left: auto;
}

.abap-flow-qdet-row {
  display: grid;
  grid-template-columns: 30px 1fr;
  gap: 6px;
  font-size: 11px;
  line-height: 1.4;
  align-items: baseline;
}

.abap-flow-qdet-k {
  color: var(--abap-text-3);
  font-size: 10.5px;
  flex-shrink: 0;
}

.abap-flow-qdet-v {
  color: var(--abap-text);
  word-break: break-word;
}

.abap-flow-qdet-v.mono {
  font-family: var(--abap-mono);
  font-size: 10.8px;
  color: var(--abap-text-2);
}

.abap-flow-qdet-usages {
  display: grid;
  grid-template-columns: 30px 1fr;
  gap: 6px;
  align-items: start;
  margin-top: 2px;
}

.abap-flow-qdet-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.abap-flow-qdet-chip {
  appearance: none;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  color: var(--abap-text-2);
  border-radius: 4px;
  padding: 1px 6px;
  font-family: var(--abap-mono);
  font-size: 10.5px;
  line-height: 1.4;
  cursor: pointer;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.abap-flow-qdet-chip:hover {
  border-color: var(--abap-accent);
  color: var(--abap-accent);
}

.abap-flow-qdet-chip.u-error {
  border-color: rgba(220, 38, 38, 0.35);
  color: var(--abap-err, #dc2626);
}

.abap-flow-qdet-chip.u-call {
  border-color: rgba(124, 58, 237, 0.35);
  color: #6d28d9;
}

.abap-flow-lineage-bar {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.abap-flow-overview-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.abap-flow-ov-tab {
  appearance: none;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  color: var(--abap-text-2);
  border-radius: 5px;
  padding: 2px 7px;
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  transition: border-color 0.12s ease, background 0.12s ease, color 0.12s ease;
}

.abap-flow-ov-tab:hover {
  border-color: var(--abap-accent);
  color: var(--abap-text);
}

.abap-flow-ov-tab.active {
  border-color: var(--abap-accent);
  background: var(--abap-accent-soft);
  color: var(--abap-accent);
  font-weight: 600;
}

.abap-flow-ov-tab.err:not(.active) {
  color: var(--abap-err, #dc2626);
  border-color: rgba(220, 38, 38, 0.28);
}

.abap-flow-ov-tab.warn:not(.active) {
  color: var(--abap-warn, #d97706);
  border-color: rgba(217, 119, 6, 0.28);
}

/* ── Single-Field Live Value Trace Timeline ── */
.abap-funnel-verdict.st-warn {
  border-left-color: var(--abap-warn, #d97706);
  background: rgba(217, 119, 6, 0.045);
}

.abap-funnel-num.st-info,
.abap-funnel-num.st-accent {
  border-color: var(--abap-accent, #2563eb);
  background: var(--abap-accent-soft, rgba(37, 99, 235, 0.1));
  color: var(--abap-accent, #2563eb);
}

.abap-fvt-val-summary,
.abap-fvt-delta {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 7px;
  border-radius: 5px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface-2, rgba(148, 163, 184, 0.08));
  font-family: var(--abap-mono);
  font-size: 11.5px;
  font-weight: 600;
}

.abap-fvt-delta.changed {
  border-color: rgba(217, 119, 6, 0.36);
  background: rgba(217, 119, 6, 0.08);
}

.abap-fvt-val-before {
  color: var(--abap-text-3);
  text-decoration: line-through;
}

.abap-fvt-arrow {
  color: var(--abap-text-3);
  font-weight: 400;
}

.abap-fvt-val-after {
  color: var(--abap-text);
}

.abap-fvt-card-final {
  border-color: rgba(217, 119, 6, 0.45);
  box-shadow: 0 0 0 1px rgba(217, 119, 6, 0.12);
}

.abap-fvt-skipped .abap-funnel-card {
  border-style: dashed;
  opacity: 0.78;
}

.abap-fvt-formula,
.abap-fvt-cond {
  display: flex;
  align-items: baseline;
  gap: 6px;
  padding: 5px 8px;
  border-radius: 6px;
  font-size: 11.5px;
  line-height: 1.45;
  margin-top: 5px;
}

.abap-fvt-formula {
  background: var(--abap-accent-soft, rgba(37, 99, 235, 0.07));
  border: 1px solid rgba(37, 99, 235, 0.18);
  color: var(--abap-text);
}

.abap-fvt-cond {
  background: rgba(217, 119, 6, 0.07);
  border: 1px solid rgba(217, 119, 6, 0.2);
  color: var(--abap-text-2);
}

.abap-fvt-cond.skipped {
  background: rgba(148, 163, 184, 0.08);
  border-color: var(--abap-border);
}

.abap-fvt-k {
  font-size: 10.5px;
  font-weight: 600;
  color: var(--abap-text-3);
  flex-shrink: 0;
}

.abap-fvt-code {
  font-family: var(--abap-mono);
  font-size: 11.5px;
  word-break: break-all;
}

.abap-fvt-snippet {
  margin-top: 5px;
  padding: 4px 8px;
  border-radius: 5px;
  background: var(--abap-surface-2, rgba(148, 163, 184, 0.07));
  font-family: var(--abap-mono);
  font-size: 11px;
  color: var(--abap-text-2);
  overflow-x: auto;
  white-space: nowrap;
}

.abap-fvt-operands {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  margin-top: 6px;
}

.abap-fvt-op-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 5px;
  border: 1px solid var(--abap-border-strong, var(--abap-border));
  background: var(--abap-surface);
  color: var(--abap-text-2);
  font-size: 11px;
  cursor: pointer;
  transition: border-color 0.12s ease, color 0.12s ease, background 0.12s ease;
}

.abap-fvt-op-btn:hover {
  border-color: var(--abap-accent);
  color: var(--abap-accent);
  background: var(--abap-accent-soft);
}

.abap-fvt-op-btn .mono {
  font-family: var(--abap-mono);
  font-weight: 600;
}

/* ── Layer 1-3 Program Title & Selective AI Explain Cards ── */
.abap-flow-obj-desc {
  font-size: 11.5px;
  color: var(--abap-text-2);
  font-weight: 500;
  white-space: nowrap;
}

.abap-flow-node-sub.ai-annotated {
  color: var(--abap-text);
  font-weight: 500;
}

.abap-flow-ai-tag {
  display: inline-flex;
  align-items: center;
  padding: 0 5px;
  margin-right: 4px;
  border-radius: 4px;
  background: var(--abap-accent-soft, rgba(37, 99, 235, 0.12));
  color: var(--abap-accent, #2563eb);
  font-size: 10px;
  font-weight: 700;
  line-height: 1.5;
  vertical-align: middle;
}

.abap-flow-ai-card {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 8px 10px;
  border-radius: 7px;
  border: 1px solid rgba(37, 99, 235, 0.24);
  background: var(--abap-accent-soft, rgba(37, 99, 235, 0.05));
}

.abap-flow-ai-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.abap-flow-ai-meta {
  font-family: var(--abap-mono);
  font-size: 10.5px;
  color: var(--abap-text-3);
}

.abap-flow-ai-purpose {
  font-size: 12px;
  font-weight: 600;
  color: var(--abap-text);
  line-height: 1.45;
}

.abap-flow-ai-steps {
  margin: 0;
  padding-left: 16px;
  font-size: 11.5px;
  color: var(--abap-text-2);
  line-height: 1.5;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.abap-flow-ai-gotcha {
  font-size: 11px;
  color: var(--abap-warn, #d97706);
  padding-top: 3px;
  border-top: 1px dashed rgba(217, 119, 6, 0.25);
}

.abap-flow-ai-err {
  font-size: 11px;
  color: var(--abap-err, #dc2626);
  padding: 5px 8px;
  border-radius: 5px;
  background: rgba(220, 38, 38, 0.07);
  border: 1px solid rgba(220, 38, 38, 0.22);
}

/* ── Universal Upgrade & Mapping Audit View (逻辑 → 改造评估) ─────────── */
.abap-upgrade-root {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: var(--abap-bg);
  overflow: hidden;
}

.abap-upgrade-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  padding: 8px 12px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface);
  flex-shrink: 0;
}

.abap-upgrade-toolbar-left,
.abap-upgrade-toolbar-right {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.abap-upgrade-hint {
  font-size: 11px;
  color: var(--abap-text-3);
}

.abap-upgrade-rule-strip {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  padding: 6px 12px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  flex-shrink: 0;
}

.abap-upgrade-rule-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid rgba(202, 138, 4, 0.35);
  background: rgba(254, 240, 138, 0.45);
  color: var(--abap-text);
  font-size: 11px;
  cursor: pointer;
}

.abap-upgrade-rule-chip:hover {
  border-color: rgba(202, 138, 4, 0.7);
}

.abap-upgrade-rule-chip span {
  font-family: var(--abap-mono);
  font-size: 10.5px;
  color: var(--abap-text-2);
}

.abap-upgrade-legend {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  color: var(--abap-text-2);
}

.abap-upg-dot {
  display: inline-block;
  width: 9px;
  height: 9px;
  border-radius: 2px;
  border: 1px solid rgba(161, 98, 7, 0.45);
  margin-right: -4px;
}

.abap-upg-dot.hardcode { background: #fef08a; }
.abap-upg-dot.branch   { background: #fed7aa; }
.abap-upg-dot.dynamic  { background: #fef9c3; }

.abap-upgrade-rules-drawer {
  padding: 10px 12px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 290px;
  overflow: auto;
  flex-shrink: 0;
}

.abap-upgrade-rules-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.abap-upgrade-check-inline {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--abap-text-2);
  cursor: pointer;
}

.abap-upgrade-paste-box {
  padding: 8px;
  border-radius: 6px;
  border: 1px dashed var(--abap-border-strong);
  background: var(--abap-surface);
}

.abap-upgrade-paste-area {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid var(--abap-border);
  border-radius: 5px;
  padding: 6px 8px;
  background: var(--abap-bg);
  color: var(--abap-text);
  font-family: var(--abap-mono);
  font-size: 11.5px;
  resize: vertical;
}

.abap-upgrade-rules-table-wrap {
  overflow-x: auto;
  border: 1px solid var(--abap-border);
  border-radius: 6px;
  background: var(--abap-surface);
}

.abap-upgrade-rules-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 11.5px;
}

.abap-upgrade-rules-table th {
  text-align: left;
  padding: 5px 6px;
  font-size: 11px;
  font-weight: 600;
  color: var(--abap-text-2);
  background: var(--abap-surface-subtle);
  border-bottom: 1px solid var(--abap-border);
  white-space: nowrap;
}

.abap-upgrade-rules-table td {
  padding: 4px 5px;
  border-bottom: 1px solid var(--abap-border);
  vertical-align: middle;
}

.abap-upg-cell-input {
  width: 100%;
  box-sizing: border-box;
  height: 24px;
  padding: 0 6px;
  border: 1px solid var(--abap-border);
  border-radius: 4px;
  background: var(--abap-bg);
  color: var(--abap-text);
  font-size: 11.5px;
}

.abap-upg-cell-input.mono {
  font-family: var(--abap-mono);
}

.abap-upg-cell-input:disabled {
  opacity: 0.45;
  background: var(--abap-surface-subtle);
}

.abap-upgrade-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  padding: 10px 12px 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.abap-upgrade-group-card {
  border: 1px solid var(--abap-border);
  border-radius: 8px;
  background: var(--abap-surface);
  overflow: hidden;
  flex-shrink: 0;
}

.abap-upgrade-group-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 10px;
  background: var(--abap-surface-subtle);
  border-bottom: 1px solid var(--abap-border);
  cursor: pointer;
  user-select: none;
}

.abap-upgrade-group-title-wrap {
  display: flex;
  align-items: baseline;
  gap: 6px;
  flex-wrap: wrap;
  min-width: 0;
}

.abap-upgrade-caret {
  font-size: 11px;
  color: var(--abap-text-3);
}

.abap-upgrade-group-title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--abap-text);
}

.abap-upgrade-group-sub {
  font-size: 11px;
  color: var(--abap-text-3);
  font-family: var(--abap-mono);
}

.abap-upgrade-group-badges {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
}

.abap-upgrade-badge {
  font-size: 11px;
  padding: 1px 7px;
  border-radius: 999px;
  font-weight: 600;
}

.abap-upgrade-badge.hit {
  background: #fef08a;
  color: #854d0e;
  border: 1px solid rgba(202, 138, 4, 0.4);
}

.abap-upgrade-badge.muted {
  background: var(--abap-surface);
  color: var(--abap-text-2);
  border: 1px solid var(--abap-border);
}

.abap-upgrade-table-wrap {
  overflow-x: auto;
}

.abap-upgrade-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}

.abap-upgrade-table th {
  text-align: left;
  padding: 6px 9px;
  font-size: 11px;
  font-weight: 600;
  color: var(--abap-text-2);
  background: var(--abap-surface);
  border-bottom: 1px solid var(--abap-border);
  white-space: nowrap;
}

.abap-upgrade-table td {
  padding: 6px 9px;
  border-bottom: 1px solid var(--abap-border);
  vertical-align: top;
}

.abap-upgrade-table tbody tr:last-child td {
  border-bottom: none;
}

.abap-upgrade-row {
  cursor: pointer;
  transition: background-color 0.12s ease;
}

.abap-upgrade-row:hover td {
  filter: brightness(0.985);
}

.abap-upgrade-row.selected td {
  box-shadow: inset 0 1px 0 var(--abap-accent), inset 0 -1px 0 var(--abap-accent);
}

/* Authentic Excel-like yellow highlights for upgrade mapping hits */
.abap-upgrade-row.tone-hardcode td,
.abap-upgrade-row.tone-manual td {
  background: #fef3a0;
}
.abap-upgrade-row.tone-hardcode td:first-child,
.abap-upgrade-row.tone-manual td:first-child {
  box-shadow: inset 3px 0 0 #ca8a04;
}

.abap-upgrade-row.tone-branch td {
  background: #fde68a;
}
.abap-upgrade-row.tone-branch td:first-child {
  box-shadow: inset 3px 0 0 #d97706;
}

.abap-upgrade-row.tone-dynamic td {
  background: #fefce8;
}
.abap-upgrade-row.tone-dynamic td:first-child {
  box-shadow: inset 3px 0 0 #eab308;
}

.abap-upgrade-row.tone-notice td:first-child {
  box-shadow: inset 2px 0 0 rgba(217, 119, 6, 0.45);
}

html[data-theme="dark"] .abap-upgrade-row.tone-hardcode td,
html[data-theme="dark"] .abap-upgrade-row.tone-manual td,
.dark .abap-upgrade-row.tone-hardcode td,
.dark .abap-upgrade-row.tone-manual td {
  background: rgba(250, 204, 21, 0.2);
}

html[data-theme="dark"] .abap-upgrade-row.tone-branch td,
.dark .abap-upgrade-row.tone-branch td {
  background: rgba(245, 158, 11, 0.22);
}

html[data-theme="dark"] .abap-upgrade-row.tone-dynamic td,
.dark .abap-upgrade-row.tone-dynamic td {
  background: rgba(250, 204, 21, 0.11);
}

html[data-theme="dark"] .abap-upgrade-badge.hit,
.dark .abap-upgrade-badge.hit {
  background: rgba(250, 204, 21, 0.24);
  color: #fde047;
}

html[data-theme="dark"] .abap-upgrade-rule-chip,
.dark .abap-upgrade-rule-chip {
  background: rgba(250, 204, 21, 0.14);
}

.abap-upg-field-main {
  display: flex;
  align-items: baseline;
  gap: 4px;
  flex-wrap: wrap;
}

.abap-upg-field-id {
  font-family: var(--abap-mono);
  font-size: 11px;
  color: var(--abap-text-2);
}

.abap-upg-line-pills {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
  margin-top: 3px;
}

.abap-upg-line-pill {
  border: 1px solid var(--abap-border);
  background: var(--abap-surface);
  color: var(--abap-text-2);
  border-radius: 4px;
  padding: 0 5px;
  font-family: var(--abap-mono);
  font-size: 10px;
  cursor: pointer;
}

.abap-upg-line-pill:hover {
  border-color: var(--abap-accent);
  color: var(--abap-accent);
}

.abap-upg-val-text {
  font-size: 12px;
  color: var(--abap-text);
  line-height: 1.45;
  word-break: break-word;
}

.abap-upg-src-text {
  font-size: 11.5px;
  color: var(--abap-text-2);
  font-family: var(--abap-mono);
  line-height: 1.45;
  word-break: break-word;
}

.abap-upg-mini-link {
  margin-top: 4px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface);
  color: var(--abap-accent);
  border-radius: 4px;
  padding: 1px 6px;
  font-size: 10.5px;
  cursor: pointer;
}

.abap-upg-mini-link:hover {
  border-color: var(--abap-accent);
}

.abap-upg-suggest-input {
  width: 100%;
  box-sizing: border-box;
  height: 25px;
  padding: 0 7px;
  border: 1px solid rgba(128, 128, 128, 0.28);
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.72);
  color: var(--abap-text);
  font-size: 11.5px;
}

html[data-theme="dark"] .abap-upg-suggest-input,
.dark .abap-upg-suggest-input {
  background: rgba(20, 23, 28, 0.55);
}

.abap-upg-match-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 4px;
}

.abap-upg-tag {
  font-size: 10px;
  padding: 1px 5px;
  border-radius: 3px;
  border: 1px solid rgba(161, 98, 7, 0.35);
  background: rgba(255, 255, 255, 0.65);
  color: #854d0e;
}

html[data-theme="dark"] .abap-upg-tag,
.dark .abap-upg-tag {
  background: rgba(0, 0, 0, 0.25);
  color: #fde047;
}

.abap-upg-mark-btn,
.abap-upg-addrule-btn {
  height: 23px;
  padding: 0 7px;
  border-radius: 4px;
  font-size: 11px;
  cursor: pointer;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-surface);
  color: var(--abap-text-2);
}

.abap-upg-mark-btn.marked {
  background: #eab308;
  border-color: #ca8a04;
  color: #1c1917;
  font-weight: 600;
}

.abap-upg-addrule-btn {
  margin-left: 4px;
  font-size: 10.5px;
  padding: 0 5px;
}
`;

let cachedStyleEl: HTMLStyleElement | null = null;
const CSS_LEN_MARKER = String(CSS.length);

export function ensureAbapDiffStyles(): void {
  if (typeof document === 'undefined') return;
  if (cachedStyleEl && cachedStyleEl.isConnected && cachedStyleEl.dataset.sapLensCssLen === CSS_LEN_MARKER) {
    return;
  }
  let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    document.head.appendChild(style);
  }
  if (style.dataset.sapLensCssLen !== CSS_LEN_MARKER) {
    style.textContent = CSS;
    style.dataset.sapLensCssLen = CSS_LEN_MARKER;
  }
  cachedStyleEl = style;
}
