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
  const [nowMs, setNowMs] = useState(() => Date.now());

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
  const activeRunning = state?.activeRunningMcp ?? [];
  const runningMcpCount = state?.runningMcpCount ?? activeRunning.length;

  useEffect(() => {
    if (activeRunning.length === 0) return;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [activeRunning.length]);

  const firstRun = activeRunning[0];
  const elapsedSec = firstRun
    ? Math.max(0, Math.floor((nowMs - Date.parse(firstRun.startedAt)) / 1000))
    : 0;
  const isLongWait = elapsedSec >= 15;
  const extraRunning = activeRunning.length > 1 ? activeRunning.length - 1 : 0;

  const hasReadOnlyLock = Object.values(state?.settings?.serverProfiles ?? {}).some(
    (p) => p.readOnlyLock,
  );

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
            ? '点击停止 ABAP 变更追踪'
            : autoStart
              ? '自动追踪待命（检测到写操作时自动开启，点击可立即启动）'
              : '点击启动 ABAP 变更追踪'
        }
      >
        <span
          className={`abap-diff-dot ${recording ? 'pulse' : ''}`}
          style={!recording ? { color: autoStart ? '#2563eb' : '#9ca3af' } : undefined}
        />
        <span>{recording ? `ABAP ${count}` : autoStart ? 'ABAP 自动' : 'ABAP'}</span>
      </button>
      <button
        type="button"
        className="abap-header-pill-btn"
        onClick={onOpenPanel}
        title="打开 SAP Lens 工作台"
      >
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <circle cx="4" cy="4" r="1.7" />
          <circle cx="4" cy="12" r="1.7" />
          <circle cx="12" cy="6" r="1.7" />
          <path d="M4 5.7v4.6M12 7.7c0 2.4-2.4 2.6-8 2.6" />
        </svg>
        <span>SAP Lens</span>
        {hasReadOnlyLock && (
          <svg
            width="11"
            height="11"
            viewBox="0 0 16 16"
            fill="none"
            stroke="#dc2626"
            strokeWidth="1.6"
            aria-label="已开启只读保护锁"
          >
            <title>已开启 SAP 系统只读保护锁</title>
            <rect x="3.5" y="7" width="9" height="6.5" rx="1.5" />
            <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
          </svg>
        )}
        {inactiveCount > 0 && (
          <span
            style={{ color: '#d97706', fontWeight: 600, fontSize: 11 }}
            title={`${inactiveCount} 个未激活对象`}
          >
            {inactiveCount} 未激活
          </span>
        )}
        {firstRun ? (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              fontSize: 11,
              fontWeight: 500,
              color: isLongWait ? '#d97706' : '#2563eb',
              maxWidth: 150,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
            title={`${firstRun.serverName} · ${firstRun.rawToolName}${firstRun.targetLabel ? ` (${firstRun.targetLabel})` : ''} · ${elapsedSec}s`}
          >
            <span className="abap-diff-dot pulse" />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {firstRun.rawToolName}
            </span>
            <span>
              {elapsedSec}s{extraRunning > 0 ? `+${extraRunning}` : ''}
            </span>
          </span>
        ) : (
          runningMcpCount > 0 && (
            <span
              className="abap-diff-dot pulse"
              style={{ color: '#2563eb' }}
              title={`${runningMcpCount} 个 MCP 调用执行中`}
            />
          )
        )}
      </button>
    </div>
  );
}
