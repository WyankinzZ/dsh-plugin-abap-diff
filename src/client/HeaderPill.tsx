import React, { useEffect, useState } from 'react';
import {
  abapDiffApi,
  getTrackerSnapshot,
  refreshTrackerState,
  subscribeTrackerState,
} from './api.ts';
import { ensureAbapDiffStyles } from './styles.ts';

interface HeaderPillProps {
  dshSessionId?: string;
  onOpenPanel: () => void;
}

export function HeaderPill({ dshSessionId: _dshSessionId, onOpenPanel }: HeaderPillProps) {
  ensureAbapDiffStyles();
  const [snapshot, setSnapshot] = useState(getTrackerSnapshot);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setSnapshot(getTrackerSnapshot());
    return subscribeTrackerState(() => {
      setSnapshot(getTrackerSnapshot());
    });
  }, []);

  const state = snapshot.state;
  const recording = Boolean(state?.recording);
  const autoStart = Boolean(state?.settings?.autoStart);
  const count = state?.activeSummary?.filesCount ?? 0;
  const inactiveCount = state?.activeSummary?.inactiveCount ?? 0;
  const runningMcpCount = state?.runningMcpCount ?? 0;

  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (recording) {
        await abapDiffApi.stopSession();
      } else {
        await abapDiffApi.startSession();
      }
      await refreshTrackerState();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="abap-header-pill-wrap">
      <button
        type="button"
        disabled={busy}
        className={`abap-header-pill-btn ${recording ? 'recording' : autoStart ? 'auto' : ''}`}
        onClick={() => void toggle()}
        title={
          recording
            ? '点击关闭 ABAP 代码变更追踪'
            : autoStart
              ? '已启用自动追踪：检测到 ABAP MCP 写操作时自动开启（也可点击立即开启）'
              : '点击启动 ABAP 代码变更追踪'
        }
      >
        <span className={`abap-diff-dot ${recording ? 'pulse' : ''}`} />
        <span>
          {recording ? `ABAP追踪中 (${count})` : autoStart ? 'ABAP追踪: 自动' : 'ABAP追踪: 关'}
        </span>
      </button>
      <button
        type="button"
        className="abap-header-pill-btn"
        onClick={onOpenPanel}
        title="打开 ABAP Diff 与 MCP 行为监控面板"
      >
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <circle cx="4" cy="4" r="1.7" />
          <circle cx="4" cy="12" r="1.7" />
          <circle cx="12" cy="6" r="1.7" />
          <path d="M4 5.7v4.6M12 7.7c0 2.4-2.4 2.6-8 2.6" />
        </svg>
        <span>Diff</span>
        {inactiveCount > 0 && (
          <span
            style={{ color: '#f59e0b', fontWeight: 700 }}
            title={`当前有 ${inactiveCount} 个未激活的 ABAP 对象`}
          >
            ⚠{inactiveCount}
          </span>
        )}
        {runningMcpCount > 0 && (
          <span
            className="abap-diff-dot pulse"
            style={{ color: '#3b82f6' }}
            title={`当前有 ${runningMcpCount} 个 MCP 工具调用正在执行`}
          />
        )}
      </button>
    </div>
  );
}
