import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AbapDiffWorkbench } from './AbapDiffWorkbench.tsx';

type RuntimeMode = 'standalone' | 'vscode';

const THEME_STORAGE_KEY = 'sap-lens:standalone-theme';

function getRuntimeMode(): RuntimeMode {
  const raw = (window as unknown as { __SAP_LENS_MODE__?: string }).__SAP_LENS_MODE__;
  return raw === 'vscode' ? 'vscode' : 'standalone';
}

function resolveInitialStandaloneTheme(): 'light' | 'dark' {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

function StandaloneApp() {
  const mode = getRuntimeMode();
  const [theme, setTheme] = useState<'light' | 'dark'>(() => resolveInitialStandaloneTheme());

  useEffect(() => {
    if (mode === 'vscode') {
      const syncVsCodeTheme = () => {
        const cls = document.body.classList;
        const isDark = cls.contains('vscode-dark') || cls.contains('vscode-high-contrast');
        document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
        document.documentElement.dataset.sapLensHost = 'vscode';
      };
      syncVsCodeTheme();
      const observer = new MutationObserver(syncVsCodeTheme);
      observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
      return () => observer.disconnect();
    }

    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.sapLensHost = 'standalone';
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
    return undefined;
  }, [mode, theme]);

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', display: 'flex', flexDirection: 'column' }}>
      <AbapDiffWorkbench />
      {mode === 'standalone' && (
        <button
          type="button"
          onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
          title={theme === 'dark' ? '切换浅色主题' : '切换深色主题'}
          style={{
            position: 'fixed',
            right: 12,
            bottom: 10,
            zIndex: 90,
            padding: '3px 9px',
            fontSize: 11,
            borderRadius: 6,
            border: '1px solid var(--abap-border-strong, rgba(128,128,128,0.28))',
            background: 'var(--abap-surface, #ffffff)',
            color: 'var(--abap-text-2, #6b7280)',
            cursor: 'pointer',
            opacity: 0.78,
          }}
        >
          {theme === 'dark' ? '浅色' : '深色'}
        </button>
      )}
    </div>
  );
}

const mountEl = document.getElementById('sap-lens-root') || document.body.firstElementChild;
if (mountEl) {
  createRoot(mountEl).render(<StandaloneApp />);
}
