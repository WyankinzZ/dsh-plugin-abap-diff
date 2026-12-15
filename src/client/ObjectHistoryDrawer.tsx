import React, { useEffect, useState } from 'react';
import type { FileCommitHistoryItem } from '../shared/types.ts';
import { abapDiffApi } from './api.ts';

interface ObjectHistoryDrawerProps {
  filePath: string;
  activePair: { from: string; to: string } | null;
  onSelectDiffPair: (fromCommit: string, toCommit: string, label: string) => void;
  onClearHistoryDiff: () => void;
  onClose: () => void;
}

const SOURCE_LABEL: Record<FileCommitHistoryItem['sourceKind'], string> = {
  baseline: '基线',
  external: '外部',
  ai: 'AI',
  other: '提交',
};

function formatDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getMonth() + 1}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch {
    return iso;
  }
}

export function ObjectHistoryDrawer({
  filePath,
  activePair,
  onSelectDiffPair,
  onClearHistoryDiff,
  onClose,
}: ObjectHistoryDrawerProps) {
  const [commits, setCommits] = useState<FileCommitHistoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pickA, setPickA] = useState<string>('');
  const [pickB, setPickB] = useState<string>('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void abapDiffApi
      .getFileHistory(filePath, 50)
      .then((res) => {
        if (cancelled) return;
        setCommits(res.commits);
        if (res.commits.length >= 2) {
          setPickA(res.commits[1].commitHash);
          setPickB(res.commits[0].commitHash);
        } else {
          setPickA('');
          setPickB('');
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [filePath]);

  return (
    <div className="abap-history-drawer">
      <div className="abap-history-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <strong>提交历史 ({commits.length})</strong>
          <span
            style={{
              fontSize: 11,
              color: 'var(--abap-text-3)',
              fontFamily: 'var(--abap-mono)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {filePath}
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
          {pickA && pickB && pickA !== pickB && (
            <button
              type="button"
              className="abap-diff-btn sm primary"
              onClick={() =>
                onSelectDiffPair(
                  pickA,
                  pickB,
                  `${pickA.slice(0, 7)} ↔ ${pickB.slice(0, 7)}`,
                )
              }
            >
              对比 {pickA.slice(0, 7)}..{pickB.slice(0, 7)}
            </button>
          )}
          {activePair && (
            <button type="button" className="abap-diff-btn sm" onClick={onClearHistoryDiff}>
              返回当前
            </button>
          )}
          <button type="button" className="abap-diff-btn sm ghost" onClick={onClose}>
            关闭
          </button>
        </div>
      </div>

      {loading ? (
        <div style={{ fontSize: 11.5, padding: '6px 2px', color: 'var(--abap-text-3)' }}>加载中…</div>
      ) : error ? (
        <div style={{ fontSize: 11.5, padding: '6px 2px', color: 'var(--abap-err)' }}>{error}</div>
      ) : commits.length === 0 ? (
        <div style={{ fontSize: 11.5, padding: '6px 2px', color: 'var(--abap-text-3)' }}>暂无提交历史</div>
      ) : (
        <div className="abap-history-list">
          {commits.map((c, idx) => {
            const prevCommit = commits[idx + 1]?.commitHash;
            const isSelected =
              activePair?.to === c.commitHash && (!prevCommit || activePair?.from === prevCommit);
            return (
              <div
                key={c.commitHash}
                className={`abap-history-row ${isSelected ? 'active' : ''}`}
              >
                <span className={`abap-history-badge kind-${c.sourceKind}`}>
                  {c.toolName || SOURCE_LABEL[c.sourceKind]}
                </span>
                <code className="abap-history-hash">{c.shortHash}</code>
                <span className="abap-history-date">{formatDateTime(c.date)}</span>
                <span className="abap-history-msg" title={c.message}>
                  {c.message}
                </span>
                <div className="abap-history-actions">
                  <button
                    type="button"
                    className={`abap-diff-btn sm ${pickA === c.commitHash ? 'active' : 'ghost'}`}
                    onClick={() => setPickA(c.commitHash)}
                    title="设为旧版本 A"
                  >
                    A
                  </button>
                  <button
                    type="button"
                    className={`abap-diff-btn sm ${pickB === c.commitHash ? 'active' : 'ghost'}`}
                    onClick={() => setPickB(c.commitHash)}
                    title="设为新版本 B"
                  >
                    B
                  </button>
                  {prevCommit && (
                    <button
                      type="button"
                      className="abap-diff-btn sm"
                      onClick={() =>
                        onSelectDiffPair(
                          prevCommit,
                          c.commitHash,
                          `${c.shortHash} (${c.toolName || SOURCE_LABEL[c.sourceKind]})`,
                        )
                      }
                    >
                      查看
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
