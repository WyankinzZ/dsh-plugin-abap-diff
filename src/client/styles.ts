const STYLE_ID = 'dsh-abap-diff-styles';

const CSS = `
.abap-diff-root {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  min-height: 0;
  background: var(--dsw-alias-bg-base, var(--dsw-alias-bg-layer-1, transparent));
  color: var(--dsw-alias-label-primary, inherit);
  font-family: var(--dsw-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
  font-size: 13px;
  -webkit-app-region: no-drag;
}

.abap-diff-root *,
.abap-diff-root *::before,
.abap-diff-root *::after {
  box-sizing: border-box;
}

.abap-diff-root ::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}
.abap-diff-root ::-webkit-scrollbar-track {
  background: transparent;
}
.abap-diff-root ::-webkit-scrollbar-thumb {
  background: rgba(128, 128, 128, 0.28);
  border-radius: 999px;
}
.abap-diff-root ::-webkit-scrollbar-thumb:hover {
  background: rgba(128, 128, 128, 0.45);
}

/* ── Top Primary Header ─────────────────────────────────────────────────── */
.abap-diff-topbar {
  position: relative;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.16));
  background: var(--dsw-alias-bg-layer-1, transparent);
  flex-wrap: wrap;
}

.abap-diff-topbar-left,
.abap-diff-topbar-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.abap-diff-brand {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-right: 4px;
}

.abap-diff-brand-icon {
  width: 26px;
  height: 26px;
  border-radius: 7px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, rgba(59, 130, 246, 0.18), rgba(14, 165, 233, 0.12));
  color: #3b82f6;
  border: 1px solid rgba(59, 130, 246, 0.28);
}

.abap-diff-brand-title {
  font-size: 14px;
  font-weight: 650;
  letter-spacing: -0.01em;
}

.abap-diff-status-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.22));
}

.abap-diff-status-badge.recording {
  background: rgba(34, 197, 94, 0.14);
  color: #22c55e;
  border-color: rgba(34, 197, 94, 0.35);
}

.abap-diff-status-badge.auto {
  background: rgba(59, 130, 246, 0.12);
  color: #3b82f6;
  border-color: rgba(59, 130, 246, 0.3);
}

.abap-diff-status-badge.idle {
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.08));
  color: var(--dsw-alias-label-secondary, #8b949e);
}

.abap-diff-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
  flex-shrink: 0;
}

.abap-diff-dot.pulse {
  animation: abapDiffPulse 1.6s ease-in-out infinite;
  box-shadow: 0 0 0 2px rgba(34, 197, 94, 0.2);
}

@keyframes abapDiffPulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.45; transform: scale(0.82); }
}

/* ── Sub Toolbar (Diff Mode Controls) ───────────────────────────────────── */
.abap-diff-subbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 7px 16px;
  border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.14));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.04));
  flex-wrap: wrap;
}

.abap-diff-subbar-left,
.abap-diff-subbar-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

/* ── Buttons, Inputs, Segmented Controls ────────────────────────────────── */
.abap-diff-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 29px;
  padding: 0 11px;
  border-radius: var(--dsw-radius-sm, 7px);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  border: 1px solid var(--dsw-alias-border-l3, rgba(128, 128, 128, 0.24));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.06));
  color: var(--dsw-alias-label-primary, inherit);
  transition: background 0.14s ease, border-color 0.14s ease, transform 0.08s ease;
  white-space: nowrap;
}

.abap-diff-btn.sm {
  height: 25px;
  padding: 0 9px;
  font-size: 11px;
}

.abap-diff-btn:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.14));
  border-color: var(--dsw-alias-border-l4, rgba(128, 128, 128, 0.36));
}

.abap-diff-btn:active:not(:disabled) {
  transform: translateY(0.5px);
}

.abap-diff-btn:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}

.abap-diff-btn.primary {
  background: var(--dsw-alias-button-primary-fill, #2563eb);
  border-color: transparent;
  color: var(--dsw-alias-label-primary-foreground, #ffffff);
  box-shadow: 0 1px 2px rgba(37, 99, 235, 0.25);
}

.abap-diff-btn.primary:hover:not(:disabled) {
  background: var(--dsw-alias-button-primary-hover, #1d4ed8);
}

.abap-diff-btn.danger {
  background: rgba(239, 68, 68, 0.12);
  border-color: rgba(239, 68, 68, 0.32);
  color: #ef4444;
}

.abap-diff-btn.danger:hover:not(:disabled) {
  background: rgba(239, 68, 68, 0.2);
}

.abap-diff-btn.active {
  background: rgba(59, 130, 246, 0.14);
  border-color: rgba(59, 130, 246, 0.42);
  color: #3b82f6;
}

.abap-diff-select {
  height: 29px;
  padding: 0 10px;
  border-radius: var(--dsw-radius-sm, 7px);
  border: 1px solid var(--dsw-alias-border-l3, rgba(128, 128, 128, 0.25));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.06));
  color: var(--dsw-alias-label-primary, inherit);
  font-size: 12px;
  max-width: 280px;
  outline: none;
  cursor: pointer;
}

.abap-diff-select:focus {
  border-color: #3b82f6;
}

.abap-diff-segmented {
  display: inline-flex;
  align-items: center;
  height: 28px;
  box-sizing: border-box;
  padding: 2px;
  gap: 2px;
  border-radius: var(--dsw-radius-md, 8px);
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.09));
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.18));
}

.abap-diff-seg-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-secondary, #8b949e);
  padding: 2px 9px;
  height: 100%;
  font-size: 11.5px;
  border-radius: 5px;
  cursor: pointer;
  font-weight: 500;
  transition: background 0.14s ease, color 0.14s ease;
  white-space: nowrap;
}

.abap-diff-seg-btn:hover:not(.active) {
  color: var(--dsw-alias-label-primary, inherit);
}

.abap-diff-seg-btn.active {
  background: var(--dsw-alias-bg-layer-1, rgba(255, 255, 255, 0.12));
  color: var(--dsw-alias-label-primary, inherit);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
  font-weight: 600;
}

.abap-diff-count-pill {
  padding: 0 6px;
  height: 16px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  background: rgba(59, 130, 246, 0.15);
  color: #3b82f6;
}

/* ── Settings Drawer ────────────────────────────────────────────────────── */
.abap-diff-settings-drawer {
  padding: 12px 16px;
  border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.18));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.04));
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 12px;
}

.abap-diff-settings-card {
  padding: 10px 12px;
  border-radius: var(--dsw-radius-md, 9px);
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.18));
  background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.03));
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.abap-diff-settings-card-title {
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--dsw-alias-label-tertiary, #8b949e);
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
  width: 34px;
  height: 19px;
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
  background: rgba(128, 128, 128, 0.32);
  transition: background 0.16s ease;
}

.abap-diff-switch-track::after {
  content: '';
  position: absolute;
  left: 2px;
  top: 2px;
  width: 15px;
  height: 15px;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
  transition: transform 0.16s ease;
}

.abap-diff-switch input:checked + .abap-diff-switch-track {
  background: #2563eb;
}

.abap-diff-switch input:checked + .abap-diff-switch-track::after {
  transform: translateX(15px);
}

.abap-diff-settings-number {
  width: 64px;
  height: 25px;
  padding: 0 7px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l3, rgba(128, 128, 128, 0.28));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.08));
  color: var(--dsw-alias-label-primary, inherit);
  font-size: 12px;
}

.abap-diff-settings-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #22c55e;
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
  width: 320px;
  min-width: 250px;
  max-width: 390px;
  border-right: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.16));
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--dsw-alias-bg-layer-1, transparent);
}

.abap-diff-sidebar-top {
  padding: 10px 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.14));
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.abap-diff-search-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.abap-diff-search-icon {
  position: absolute;
  left: 9px;
  color: var(--dsw-alias-label-tertiary, #8b949e);
  pointer-events: none;
  display: inline-flex;
}

.abap-diff-search {
  width: 100%;
  height: 30px;
  padding: 0 28px 0 28px;
  border-radius: var(--dsw-radius-sm, 7px);
  border: 1px solid var(--dsw-alias-border-l3, rgba(128, 128, 128, 0.22));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.06));
  color: var(--dsw-alias-label-primary, inherit);
  font-size: 12px;
  outline: none;
  transition: border-color 0.14s ease, box-shadow 0.14s ease;
}

.abap-diff-search:focus {
  border-color: #3b82f6;
  box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.14);
}

.abap-diff-search-clear {
  position: absolute;
  right: 6px;
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-tertiary, #8b949e);
  cursor: pointer;
  font-size: 13px;
  line-height: 1;
  padding: 2px 4px;
  border-radius: 4px;
}

.abap-diff-search-clear:hover {
  background: rgba(128, 128, 128, 0.15);
}

.abap-diff-inactive-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 7px 10px;
  border-radius: var(--dsw-radius-sm, 7px);
  border: 1px solid rgba(245, 158, 11, 0.35);
  background: rgba(245, 158, 11, 0.11);
  color: #f59e0b;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.14s ease, border-color 0.14s ease;
}

.abap-diff-inactive-banner:hover {
  background: rgba(245, 158, 11, 0.17);
}

.abap-diff-inactive-banner.active {
  background: rgba(245, 158, 11, 0.24);
  border-color: rgba(245, 158, 11, 0.68);
}

.abap-diff-tree {
  flex: 1;
  overflow-y: auto;
  padding: 8px 6px;
}

.abap-diff-group-card {
  margin-bottom: 10px;
}

.abap-diff-group-header {
  padding: 5px 8px;
  font-size: 11px;
  font-weight: 600;
  color: var(--dsw-alias-label-secondary, #8b949e);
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
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 700;
  background: rgba(59, 130, 246, 0.12);
  color: #3b82f6;
  margin-right: 5px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.abap-diff-file-row {
  position: relative;
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  text-align: left;
  border: 1px solid transparent;
  border-radius: var(--dsw-radius-sm, 7px);
  background: transparent;
  color: var(--dsw-alias-label-primary, inherit);
  padding: 7px 9px;
  margin-bottom: 2px;
  cursor: pointer;
  font-size: 12px;
  transition: background 0.12s ease, border-color 0.12s ease;
}

.abap-diff-file-row:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.08));
}

.abap-diff-file-row.selected {
  background: rgba(59, 130, 246, 0.12);
  border-color: rgba(59, 130, 246, 0.28);
}

.abap-diff-file-row.selected::before {
  content: '';
  position: absolute;
  left: 0;
  top: 6px;
  bottom: 6px;
  width: 3px;
  border-radius: 0 3px 3px 0;
  background: #3b82f6;
}

.abap-diff-kind-tag {
  width: 20px;
  height: 20px;
  border-radius: 5px;
  font-size: 11px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.abap-diff-kind-A { background: rgba(34, 197, 94, 0.16); color: #22c55e; border: 1px solid rgba(34, 197, 94, 0.28); }
.abap-diff-kind-M { background: rgba(245, 158, 11, 0.16); color: #f59e0b; border: 1px solid rgba(245, 158, 11, 0.28); }
.abap-diff-kind-D { background: rgba(239, 68, 68, 0.16); color: #ef4444; border: 1px solid rgba(239, 68, 68, 0.28); }

.abap-diff-file-main {
  flex: 1;
  min-width: 0;
}

.abap-diff-file-name {
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
}

.abap-diff-file-sub {
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary, #8b949e);
  display: flex;
  align-items: center;
  gap: 5px;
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
  gap: 5px;
  font-size: 11px;
  font-weight: 600;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  flex-shrink: 0;
}

.abap-diff-stat-add { color: #22c55e; }
.abap-diff-stat-del { color: #ef4444; }

.abap-diff-blocks {
  display: inline-flex;
  gap: 2px;
}
.abap-diff-block-unit {
  width: 6px;
  height: 6px;
  border-radius: 1.5px;
  background: rgba(128, 128, 128, 0.25);
}
.abap-diff-block-unit.add { background: #22c55e; }
.abap-diff-block-unit.del { background: #ef4444; }

/* ── Diff Viewer ────────────────────────────────────────────────────────── */
.abap-diff-viewer {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--dsw-alias-markdown-code-block, var(--dsw-alias-bg-base, transparent));
}

.abap-diff-viewer-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.16));
  background: var(--dsw-alias-bg-layer-1, transparent);
}

.abap-diff-viewer-title {
  font-size: 13px;
  font-weight: 700;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.abap-diff-meta-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 5px;
  font-size: 11px;
  font-weight: 500;
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.2));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.06));
  color: var(--dsw-alias-label-secondary, inherit);
}

.abap-diff-meta-pill.active-ok {
  color: #22c55e;
  border-color: rgba(34, 197, 94, 0.35);
  background: rgba(34, 197, 94, 0.1);
}

.abap-diff-meta-pill.active-warn {
  color: #f59e0b;
  border-color: rgba(245, 158, 11, 0.38);
  background: rgba(245, 158, 11, 0.11);
}

.abap-diff-meta-pill.external {
  color: #a855f7;
  border-color: rgba(168, 85, 247, 0.32);
  background: rgba(168, 85, 247, 0.1);
}

.abap-diff-meta-pill.drift {
  color: #f97316;
  border-color: rgba(249, 115, 22, 0.38);
  background: rgba(249, 115, 22, 0.12);
}

.abap-diff-drift-tag {
  display: inline-flex;
  align-items: center;
  padding: 0 5px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 700;
  color: #f97316;
  background: rgba(249, 115, 22, 0.14);
  border: 1px solid rgba(249, 115, 22, 0.3);
}

.abap-diff-quality-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 6px 10px;
  border-radius: var(--dsw-radius-sm, 7px);
  border: 1px solid rgba(239, 68, 68, 0.32);
  background: rgba(239, 68, 68, 0.09);
  color: #ef4444;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}

.abap-diff-quality-banner.active {
  background: rgba(239, 68, 68, 0.2);
  border-color: rgba(239, 68, 68, 0.6);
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
  padding: 0 5px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 600;
  border: 1px solid transparent;
}

.abap-quality-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 5px;
  font-size: 11px;
  font-weight: 600;
  border: 1px solid transparent;
  background: transparent;
  cursor: pointer;
}

.abap-quality-pill:disabled {
  cursor: default;
}

.abap-quality-mini.status-pass,
.abap-quality-pill.status-pass {
  color: #22c55e;
  background: rgba(34, 197, 94, 0.12);
  border-color: rgba(34, 197, 94, 0.3);
}

.abap-quality-mini.status-warn,
.abap-quality-pill.status-warn {
  color: #f59e0b;
  background: rgba(245, 158, 11, 0.12);
  border-color: rgba(245, 158, 11, 0.32);
}

.abap-quality-mini.status-fail,
.abap-quality-mini.status-error,
.abap-quality-pill.status-fail,
.abap-quality-pill.status-error {
  color: #ef4444;
  background: rgba(239, 68, 68, 0.12);
  border-color: rgba(239, 68, 68, 0.34);
}

.abap-quality-mini.stale,
.abap-quality-pill.stale {
  opacity: 0.65;
  border-style: dashed;
}

.abap-quality-stale-tag {
  font-size: 9.5px;
  padding: 0 3px;
  border-radius: 3px;
  background: rgba(128, 128, 128, 0.18);
}

.abap-diff-hunk-nav {
  display: inline-flex;
  align-items: center;
  border-radius: var(--dsw-radius-sm, 7px);
  border: 1px solid var(--dsw-alias-border-l3, rgba(128, 128, 128, 0.24));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.06));
  overflow: hidden;
  height: 28px;
}

.abap-diff-hunk-btn {
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-primary, inherit);
  cursor: pointer;
  padding: 0 8px;
  height: 100%;
  font-size: 11px;
  font-weight: 500;
}

.abap-diff-hunk-btn:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.14));
}

.abap-diff-hunk-counter {
  font-size: 11px;
  padding: 0 7px;
  color: var(--dsw-alias-label-secondary, #8b949e);
  border-left: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.16));
  border-right: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.16));
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.abap-diff-code-scroll {
  flex: 1;
  overflow: auto;
  min-height: 0;
  font-family: "JetBrains Mono", "Cascadia Code", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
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
  padding: 5px 10px;
  font-size: 11px;
  font-weight: 600;
  text-align: left;
  color: var(--dsw-alias-label-secondary, #8b949e);
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.1));
  backdrop-filter: blur(8px);
  border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.18));
  font-family: var(--dsw-font-family, system-ui, sans-serif);
}

.abap-diff-ln {
  width: 48px;
  min-width: 48px;
  padding: 0 8px;
  text-align: right;
  user-select: none;
  color: var(--dsw-alias-label-tertiary, #6e7681);
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.04));
  border-right: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.14));
  vertical-align: top;
  font-size: 11px;
}

.abap-diff-sign {
  width: 22px;
  min-width: 22px;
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
  border-right: 1px solid var(--dsw-alias-border-l3, rgba(128, 128, 128, 0.22));
}

.abap-diff-line-add {
  background: rgba(34, 197, 94, 0.13);
}
.abap-diff-line-add.abap-diff-ln {
  background: rgba(34, 197, 94, 0.18);
  color: #22c55e;
}
.abap-diff-line-add .abap-diff-sign { color: #22c55e; font-weight: 700; }

.abap-diff-line-del {
  background: rgba(239, 68, 68, 0.13);
}
.abap-diff-line-del.abap-diff-ln {
  background: rgba(239, 68, 68, 0.18);
  color: #ef4444;
}
.abap-diff-line-del .abap-diff-sign { color: #ef4444; font-weight: 700; }

.abap-diff-line-empty {
  background: repeating-linear-gradient(
    -45deg,
    rgba(128, 128, 128, 0.04),
    rgba(128, 128, 128, 0.04) 4px,
    rgba(128, 128, 128, 0.08) 4px,
    rgba(128, 128, 128, 0.08) 8px
  );
}

.abap-diff-inline-add {
  background: rgba(34, 197, 94, 0.34);
  border-radius: 3px;
  padding: 1px 1px;
}

.abap-diff-inline-del {
  background: rgba(239, 68, 68, 0.34);
  border-radius: 3px;
  padding: 1px 1px;
}

.abap-diff-gap-row td {
  background: rgba(59, 130, 246, 0.06);
  color: var(--dsw-alias-label-secondary, #8b949e);
  padding: 5px 12px;
  font-size: 11px;
  text-align: center;
  border-top: 1px dashed rgba(59, 130, 246, 0.22);
  border-bottom: 1px dashed rgba(59, 130, 246, 0.22);
  font-family: var(--dsw-font-family, system-ui, sans-serif);
}

.abap-diff-gap-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 2px 10px;
  border-radius: 999px;
  border: 1px solid rgba(59, 130, 246, 0.25);
  background: rgba(59, 130, 246, 0.09);
  color: #3b82f6;
  cursor: pointer;
  font-size: 11px;
  font-weight: 500;
  transition: background 0.14s ease;
}

.abap-diff-gap-pill:hover {
  background: rgba(59, 130, 246, 0.18);
}

/* Theme-balanced ABAP / CDS / JSON syntax highlighting (works cleanly in light & dark modes) */
.abap-tok-keyword { color: #3b82f6; font-weight: 600; }
.abap-tok-comment { color: #8b949e; font-style: italic; }
.abap-tok-string { color: #10b981; }
.abap-tok-number { color: #f59e0b; }
.abap-tok-annotation { color: #a855f7; font-weight: 500; }

/* ── Empty State ────────────────────────────────────────────────────────── */
.abap-diff-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 32px;
  text-align: center;
  color: var(--dsw-alias-label-secondary, #8b949e);
}

.abap-diff-empty-icon {
  width: 48px;
  height: 48px;
  border-radius: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.08));
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.18));
  color: #3b82f6;
}

/* ── Header Pill ────────────────────────────────────────────────────────── */
.abap-header-pill-wrap {
  display: inline-flex;
  align-items: center;
  border-radius: 999px;
  border: 1px solid var(--dsw-alias-border-l3, rgba(128, 128, 128, 0.25));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.07));
  overflow: hidden;
  height: 27px;
}

.abap-header-pill-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 100%;
  padding: 0 10px;
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-primary, inherit);
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.14s ease;
}

.abap-header-pill-btn + .abap-header-pill-btn {
  border-left: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.2));
}

.abap-header-pill-btn:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.14));
}

.abap-header-pill-btn.recording {
  background: rgba(34, 197, 94, 0.14);
  color: #22c55e;
}

.abap-header-pill-btn.auto {
  color: #3b82f6;
}

/* ── Footer Bar ─────────────────────────────────────────────────────────── */
.abap-diff-footer-bar {
  padding: 6px 16px;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary, #8b949e);
  border-top: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.14));
  background: var(--dsw-alias-bg-layer-1, transparent);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.abap-diff-conv-badge {
  display: inline-block;
  max-width: 110px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 500;
  background: rgba(59, 130, 246, 0.12);
  color: #3b82f6;
  flex-shrink: 0;
}

.abap-diff-failed-box {
  margin: 8px 4px 4px;
  padding: 9px 10px;
  border-radius: var(--dsw-radius-sm, 7px);
  border: 1px solid rgba(239, 68, 68, 0.3);
  background: rgba(239, 68, 68, 0.08);
}

/* ── MCP Behavior Monitor ───────────────────────────────────────────────── */
.abap-mcp-root {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--dsw-alias-bg-base, transparent);
}

.abap-mcp-header {
  padding: 12px 16px;
  border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.16));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.03));
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.abap-mcp-stats-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 8px;
}

.abap-mcp-stat-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 12px;
  border-radius: var(--dsw-radius-md, 9px);
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.18));
  background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.04));
}

.abap-mcp-stat-num {
  font-size: 17px;
  font-weight: 700;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.abap-mcp-stat-label {
  font-size: 11px;
  color: var(--dsw-alias-label-secondary, #8b949e);
}

.abap-mcp-filters-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.abap-mcp-list {
  flex: 1;
  overflow-y: auto;
  padding: 12px 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.abap-mcp-item {
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.18));
  border-left: 3px solid #22c55e;
  border-radius: var(--dsw-radius-md, 9px);
  background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.03));
  overflow: hidden;
  transition: border-color 0.14s ease, box-shadow 0.14s ease;
}

.abap-mcp-item:hover {
  border-color: var(--dsw-alias-border-l4, rgba(128, 128, 128, 0.34));
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
}

.abap-mcp-item.status-running {
  border-left-color: #3b82f6;
}

.abap-mcp-item.status-error {
  border-left-color: #ef4444;
}

.abap-mcp-item-main {
  padding: 10px 13px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.abap-mcp-item-main:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.05));
}

.abap-mcp-item-top {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.abap-mcp-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
}

.abap-mcp-status-pill.running {
  background: rgba(59, 130, 246, 0.14);
  color: #3b82f6;
}

.abap-mcp-status-pill.success {
  background: rgba(34, 197, 94, 0.13);
  color: #22c55e;
}

.abap-mcp-status-pill.error {
  background: rgba(239, 68, 68, 0.14);
  color: #ef4444;
}

.abap-mcp-cat-pill {
  padding: 2px 7px;
  border-radius: 5px;
  font-size: 11px;
  font-weight: 600;
  background: rgba(128, 128, 128, 0.12);
  color: var(--dsw-alias-label-secondary, #8b949e);
}

.abap-mcp-cat-pill.cat-write,
.abap-mcp-cat-pill.cat-create {
  background: rgba(245, 158, 11, 0.15);
  color: #f59e0b;
}

.abap-mcp-cat-pill.cat-delete {
  background: rgba(239, 68, 68, 0.15);
  color: #ef4444;
}

.abap-mcp-cat-pill.cat-activate {
  background: rgba(34, 197, 94, 0.15);
  color: #22c55e;
}

.abap-mcp-cat-pill.cat-read,
.abap-mcp-cat-pill.cat-search {
  background: rgba(59, 130, 246, 0.14);
  color: #3b82f6;
}

.abap-mcp-cat-pill.cat-test,
.abap-mcp-cat-pill.cat-transport {
  background: rgba(168, 85, 247, 0.14);
  color: #a855f7;
}

.abap-mcp-purpose {
  font-size: 13px;
  font-weight: 600;
}

.abap-mcp-right-meta {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.abap-mcp-item-sub {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  font-size: 11px;
  color: var(--dsw-alias-label-secondary, #8b949e);
}

.abap-mcp-tool-badge {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  padding: 2px 7px;
  border-radius: 5px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.18));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.07));
}

.abap-mcp-prompt-ref {
  max-width: 340px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.abap-mcp-item-detail {
  padding: 10px 13px;
  border-top: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.14));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.04));
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 10px;
}

.abap-mcp-detail-title {
  font-size: 11px;
  font-weight: 600;
  color: var(--dsw-alias-label-secondary, #8b949e);
  margin-bottom: 5px;
}

.abap-mcp-pre {
  margin: 0;
  padding: 9px 11px;
  border-radius: var(--dsw-radius-sm, 7px);
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.16));
  background: var(--dsw-alias-markdown-code-block, var(--dsw-alias-bg-base, rgba(0, 0, 0, 0.12)));
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 220px;
  overflow: auto;
}

.abap-mcp-pre.is-error {
  border-color: rgba(239, 68, 68, 0.35);
  color: #ef4444;
}

/* ── Custom Select Dropdown ─────────────────────────────────────────────── */
.abap-cselect {
  position: relative;
  display: inline-flex;
  min-width: 0;
  z-index: 40;
}

.abap-cselect.open {
  z-index: 90;
}

.abap-cselect.full {
  width: 100%;
  display: flex;
}

.abap-cselect-trigger {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  height: 30px;
  padding: 0 9px 0 10px;
  border-radius: var(--dsw-radius-sm, 8px);
  border: 1px solid var(--dsw-alias-border-l3, rgba(128, 128, 128, 0.24));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.06));
  color: var(--dsw-alias-label-primary, inherit);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
  min-width: 0;
  transition: border-color 0.14s ease, background 0.14s ease, box-shadow 0.14s ease;
}

.abap-cselect-trigger:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.12));
  border-color: var(--dsw-alias-border-l4, rgba(128, 128, 128, 0.38));
}

.abap-cselect.open .abap-cselect-trigger {
  border-color: #3b82f6;
  box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.15);
}

.abap-cselect-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.abap-cselect-badge {
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 500;
  background: var(--dsw-alias-bg-layer-3, rgba(128, 128, 128, 0.12));
  color: var(--dsw-alias-label-secondary, #6b7280);
  white-space: nowrap;
  flex-shrink: 0;
}

.abap-cselect-chevron {
  color: var(--dsw-alias-label-tertiary, #8b949e);
  flex-shrink: 0;
  transition: transform 0.15s ease;
}

.abap-cselect-chevron.open {
  transform: rotate(180deg);
}

.abap-cselect-menu {
  position: absolute;
  top: calc(100% + 5px);
  z-index: 120;
  max-width: min(460px, 92vw);
  max-height: 300px;
  overflow-y: auto;
  padding: 5px;
  border-radius: var(--dsw-radius-panel, 11px);
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.2));
  background: var(--dsw-alias-bg-layer-1, #ffffff);
  backdrop-filter: blur(18px);
  box-shadow: var(--dsw-elevation-prominent, 0 12px 32px rgba(0, 0, 0, 0.18));
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.abap-cselect-menu.align-left {
  left: 0;
}

.abap-cselect-menu.align-right {
  right: 0;
}

.abap-cselect-empty {
  padding: 12px;
  font-size: 12px;
  text-align: center;
  color: var(--dsw-alias-label-tertiary, #8b949e);
}

.abap-cselect-item {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  padding: 7px 9px;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: var(--dsw-alias-label-primary, inherit);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
  transition: background 0.1s ease;
}

.abap-cselect-item.hovered,
.abap-cselect-item:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.1));
}

.abap-cselect-item.selected {
  background: rgba(59, 130, 246, 0.12);
  color: #3b82f6;
  font-weight: 600;
}

.abap-cselect-item.selected .abap-cselect-badge {
  background: rgba(59, 130, 246, 0.16);
  color: #3b82f6;
}

.abap-cselect-item-check {
  width: 14px;
  height: 14px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: #3b82f6;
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
  font-size: 11px;
  opacity: 0.72;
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
  padding: 7px 16px;
  border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.16));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.04));
  flex-wrap: wrap;
}

.abap-diff-find-hit {
  background: rgba(245, 158, 11, 0.36);
  color: inherit;
  border-radius: 2px;
  padding: 0 1px;
}

.abap-diff-find-hit.active {
  background: rgba(245, 158, 11, 0.78);
  outline: 1.5px solid #f59e0b;
}

.abap-diff-chunk-bar {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 12px 16px;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary, #8b949e);
  border-top: 1px dashed var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.22));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.03));
}

/* ── MCP Hotspot & Waterfall View ───────────────────────────────────────── */
.abap-mcp-hotspot-bar {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  padding: 7px 11px;
  border-radius: var(--dsw-radius-sm, 7px);
  border: 1px solid rgba(245, 158, 11, 0.32);
  background: rgba(245, 158, 11, 0.09);
  color: #f59e0b;
}

.abap-mcp-hotspot-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid rgba(245, 158, 11, 0.4);
  background: rgba(245, 158, 11, 0.12);
  color: inherit;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}

.abap-mcp-hotspot-chip:hover {
  background: rgba(245, 158, 11, 0.22);
}

.abap-mcp-waterfall-group {
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.18));
  border-radius: var(--dsw-radius-md, 10px);
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.03));
  overflow: hidden;
}

.abap-mcp-waterfall-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 13px;
  border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.15));
  background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.04));
}

.abap-mcp-waterfall-title {
  font-size: 12.5px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.abap-mcp-waterfall-steps {
  padding: 8px 10px 10px 18px;
  display: flex;
  flex-direction: column;
  gap: 7px;
  border-left: 2px solid rgba(59, 130, 246, 0.25);
  margin-left: 14px;
}

.abap-mcp-step-num {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  font-weight: 700;
  color: var(--dsw-alias-label-tertiary, #8b949e);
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
  height: 28px;
  border-radius: var(--dsw-radius-sm, 7px);
  border: 1px solid var(--dsw-alias-border-l3, rgba(128, 128, 128, 0.24));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.06));
  overflow: hidden;
}

.abap-diff-group-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 100%;
  padding: 0 9px;
  border: none;
  border-right: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.15));
  background: transparent;
  color: var(--dsw-alias-label-primary, inherit);
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.14s ease, color 0.14s ease;
}

.abap-diff-group-btn:last-child {
  border-right: none;
}

.abap-diff-group-btn:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.13));
}

.abap-diff-group-btn.active {
  background: rgba(59, 130, 246, 0.14);
  color: #3b82f6;
  font-weight: 600;
}

.abap-diff-group-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.abap-diff-group-btn.icon-only {
  padding: 0 7px;
}

.abap-diff-btn.sm {
  height: 28px;
  padding: 0 9px;
  font-size: 11.5px;
}

.abap-diff-btn.accent {
  background: linear-gradient(135deg, rgba(37, 99, 235, 0.14), rgba(99, 102, 241, 0.14));
  border-color: rgba(59, 130, 246, 0.38);
  color: #2563eb;
  font-weight: 600;
}

.abap-diff-btn.accent:hover:not(:disabled) {
  background: linear-gradient(135deg, rgba(37, 99, 235, 0.22), rgba(99, 102, 241, 0.22));
  border-color: rgba(59, 130, 246, 0.55);
}

.abap-diff-btn.copied {
  color: #16a34a;
  border-color: rgba(34, 197, 94, 0.4);
  background: rgba(34, 197, 94, 0.1);
}

.abap-diff-menu-wrap {
  position: relative;
  display: inline-flex;
}

.abap-diff-menu-popover {
  position: absolute;
  top: calc(100% + 5px);
  right: 0;
  min-width: 176px;
  padding: 5px;
  border-radius: var(--dsw-radius-panel, 11px);
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.22));
  background: var(--dsw-alias-bg-layer-1, #ffffff);
  backdrop-filter: blur(18px);
  box-shadow: var(--dsw-elevation-prominent, 0 12px 32px rgba(0, 0, 0, 0.18));
  z-index: 120;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.abap-diff-menu-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  padding: 6px 9px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-primary, inherit);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}

.abap-diff-menu-item:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.12));
}

.abap-diff-menu-hint {
  font-size: 10px;
  opacity: 0.6;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

@keyframes abap-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.abap-spin {
  animation: abap-spin 0.9s linear infinite;
}
`;

export function ensureAbapDiffStyles(): void {
  if (typeof document === 'undefined') return;
  let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    document.head.appendChild(style);
  }
  if (style.textContent !== CSS) {
    style.textContent = CSS;
  }
}
