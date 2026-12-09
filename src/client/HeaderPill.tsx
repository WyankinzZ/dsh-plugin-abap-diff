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
        className={`abap-header-pill-btn ${recording ? 'recording' : ''}`}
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
        title="打开 ABAP Diff 对比面板"
      >
        Diff
      </button>
    </div>
  );
}
