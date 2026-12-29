import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  SapSystemInfoSnapshot,
  SapTransportItem,
  SapTrRadarFinding,
  SapTrRadarResult,
  ServerProfile,
} from '../shared/types.ts';
import { abapDiffApi } from './api.ts';
import {
  getCopilotSendButtonLabel,
  sendToCopilotChat,
  syncCopilotModelContext,
} from './copilot-bridge.ts';
import { CustomSelect, type CustomSelectOption } from './CustomSelect.tsx';
import { TR_RADAR_DEMO_SCENARIOS } from './tr-radar-samples.ts';

interface SapTrRadarPanelProps {
  sourceServer: string;
  servers: string[];
  serverProfiles?: Record<string, ServerProfile>;
  serverInfos?: Record<string, SapSystemInfoSnapshot>;
  transports: SapTransportItem[];
  initialTrkorr?: string;
  initialTargetServer?: string;
  initialDemoId?: string;
  onOpenObjectSource?: (serverName: string, objectType: string, objectName: string, line?: number) => void;
  onNotice?: (msg: string) => void;
}

type RadarViewTab = 'findings' | 'diffs' | 'deps';

const FINDING_BADGE: Record<SapTrRadarFinding['kind'], { label: string; cls: string }> = {
  tmp_bomb: { label: '$TMP 本地对象', cls: 'err' },
  missing_in_target: { label: '目标库缺失', cls: 'err' },
  inactive_in_dev: { label: '未激活修改', cls: 'err' },
  concurrent_tr_lock: { label: '其他请求占用', cls: 'warn' },
  target_drift: { label: '代码覆盖提醒', cls: 'warn' },
};

function pickDefaultTargetServer(sourceServer: string, servers: string[]): string {
  const others = servers.filter((s) => s !== sourceServer);
  const qasMatch = others.find((s) => /qas|qs4|test|300|600/i.test(s));
  if (qasMatch) return qasMatch;
  return others[0] || 'abap-adt-cspc-qas';
}

export const SapTrRadarPanel: React.FC<SapTrRadarPanelProps> = ({
  sourceServer,
  servers,
  serverProfiles,
  serverInfos,
  transports,
  initialTrkorr,
  initialTargetServer,
  initialDemoId,
  onOpenObjectSource,
  onNotice,
}) => {
  const defaultTarget = useMemo(
    () => initialTargetServer || pickDefaultTargetServer(sourceServer, servers),
    [initialTargetServer, servers, sourceServer],
  );
  const defaultDemo =
    TR_RADAR_DEMO_SCENARIOS.find((d) => d.id === initialDemoId) ?? TR_RADAR_DEMO_SCENARIOS[0];

  const [presetMode, setPresetMode] = useState<string>(initialTrkorr ? '__LIVE__' : defaultDemo.id);
  const [targetServer, setTargetServer] = useState<string>(defaultTarget);
  const [trInput, setTrInput] = useState<string>(initialTrkorr?.toUpperCase() || defaultDemo.trkorr);
  const [viewTab, setViewTab] = useState<RadarViewTab>('findings');
  const [expandedDiffObj, setExpandedDiffObj] = useState<string | null>('ZSDI005_F01');

  const [scanning, setScanning] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SapTrRadarResult | null>(() =>
    initialTrkorr ? null : defaultDemo.build(sourceServer, defaultTarget),
  );

  const runLiveScan = useCallback(
    async (trOverride?: string, targetOverride?: string) => {
      const tr = (trOverride ?? trInput).trim().toUpperCase();
      const tgt = (targetOverride ?? targetServer).trim();
      if (!tr) {
        setError('请选择或输入传输请求号');
        return;
      }

      const matchedDemo = TR_RADAR_DEMO_SCENARIOS.find(
        (d) => d.id === presetMode && d.trkorr === tr,
      );
      if (matchedDemo) {
        setError(null);
        const demoRes = matchedDemo.build(sourceServer, tgt || defaultTarget);
        setResult(demoRes);
        setViewTab(demoRes.findings.length > 0 ? 'findings' : 'diffs');
        return;
      }

      setScanning(true);
      setError(null);
      try {
        const res = await abapDiffApi.scanTrRadar({
          sourceServer,
          targetServer: tgt && tgt !== '__NONE__' ? tgt : undefined,
          trkorr: tr,
        });
        setResult(res);
        setViewTab(res.findings.length > 0 ? 'findings' : 'diffs');
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setScanning(false);
      }
    },
    [defaultTarget, presetMode, sourceServer, targetServer, trInput],
  );

  useEffect(() => {
    if (initialTrkorr) {
      const clean = initialTrkorr.trim().toUpperCase();
      const demoHit = TR_RADAR_DEMO_SCENARIOS.find((d) => d.trkorr === clean);
      if (demoHit) {
        setPresetMode(demoHit.id);
        setTrInput(clean);
        setResult(demoHit.build(sourceServer, initialTargetServer || targetServer));
      } else {
        setPresetMode('__LIVE__');
        setTrInput(clean);
        void runLiveScan(clean, initialTargetServer || targetServer);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTrkorr, initialTargetServer]);

  useEffect(() => {
    if (initialDemoId) {
      const found = TR_RADAR_DEMO_SCENARIOS.find((d) => d.id === initialDemoId);
      if (found) {
        setPresetMode(found.id);
        setTrInput(found.trkorr);
        setResult(found.build(sourceServer, targetServer));
      }
    }
  }, [initialDemoId, sourceServer, targetServer]);

  // Keep Antigravity model context synced with active TR Radar findings
  useEffect(() => {
    if (!result) return;
    const topFindings = result.findings
      .slice(0, 4)
      .map((f) => `[${f.severity.toUpperCase()}] ${f.title}${f.lockedInTr ? ` (locked in ${f.lockedInTr} by ${f.lockedByOwner || '?'})` : ''}`);
    syncCopilotModelContext({
      view: 'explorer/tr-radar',
      serverName: `${result.sourceServer}${result.targetServer ? ` -> ${result.targetServer}` : ''}`,
      objectType: 'TR',
      objectName: result.trkorr,
      headline: result.headline,
      facts: topFindings.length > 0 ? topFindings : [result.summary],
    });
  }, [result]);

  const presetOptions = useMemo<CustomSelectOption[]>(() => {
    const liveTrOpts: CustomSelectOption[] = transports.slice(0, 15).map((t) => ({
      value: `TR:${t.trkorr}`,
      label: `${t.trkorr}${t.description ? ` · ${t.description.slice(0, 26)}` : ''}`,
    }));
    return [
      ...TR_RADAR_DEMO_SCENARIOS.map((d) => ({ value: d.id, label: d.label })),
      ...liveTrOpts,
      { value: '__LIVE__', label: `手动输入实库 TR (${sourceServer})` },
    ];
  }, [sourceServer, transports]);

  const targetServerOptions = useMemo<CustomSelectOption[]>(() => {
    const candidates = [...new Set([...servers.filter((s) => s !== sourceServer), defaultTarget])].filter(
      (s) => s && s !== sourceServer,
    );
    const list: CustomSelectOption[] = candidates.map((srv) => {
      const prof = serverProfiles?.[srv];
      const info = serverInfos?.[srv];
      const tag = prof?.label || (info?.sid ? `${info.sid}/${info.client ?? ''}` : '');
      return {
        value: srv,
        label: tag ? `对比目标: ${srv} (${tag})` : `对比目标: ${srv}`,
      };
    });
    list.push({ value: '__NONE__', label: '仅扫描源系统 ($TMP / 未激活 / 交叉锁)' });
    return list;
  }, [defaultTarget, serverInfos, serverProfiles, servers, sourceServer]);

  const handlePresetChange = (val: string) => {
    if (val.startsWith('TR:')) {
      const trNo = val.slice(3);
      setPresetMode('__LIVE__');
      setTrInput(trNo);
      void runLiveScan(trNo, targetServer);
      return;
    }
    setPresetMode(val);
    setError(null);
    const demo = TR_RADAR_DEMO_SCENARIOS.find((d) => d.id === val);
    if (demo) {
      setTrInput(demo.trkorr);
      const demoRes = demo.build(sourceServer, targetServer === '__NONE__' ? defaultTarget : targetServer);
      setResult(demoRes);
      setViewTab(demoRes.findings.length > 0 ? 'findings' : 'diffs');
    }
  };

  const handleSendToCopilot = async () => {
    if (!result) return;
    const lines = [
      `请协助处理传输请求 ${result.trkorr} 的传输检查问题（${result.sourceServer} -> ${result.targetServer || '目标库'}）：`,
      `结论：${result.headline}`,
      ...result.findings.map(
        (f, idx) =>
          `${idx + 1}. [${FINDING_BADGE[f.kind].label}] ${f.title}\n   详情：${f.detail}\n   建议：${f.remediation}`,
      ),
      '请给出具体的请求合并步骤或需要同步调整的代码。',
    ];
    const outcome = await sendToCopilotChat(lines.join('\n'));
    onNotice?.(outcome === 'sent' ? '已发送到左侧对话' : '已复制传输检查结果给 AI');
  };

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', padding: 14, gap: 10, overflow: 'auto' }}>
      {/* Top Single-Row Control Bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <CustomSelect
            options={presetOptions}
            value={presetMode}
            onChange={handlePresetChange}
            menuMinWidth={300}
          />
          <input
            type="text"
            className="abap-diff-search"
            style={{ width: 132, paddingLeft: 9, fontFamily: 'var(--abap-mono)', fontWeight: 600 }}
            placeholder="请求号 DEVK9..."
            value={trInput}
            onChange={(e) => {
              const v = e.target.value.toUpperCase();
              setTrInput(v);
              if (!TR_RADAR_DEMO_SCENARIOS.some((d) => d.trkorr === v)) {
                setPresetMode('__LIVE__');
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void runLiveScan();
            }}
          />
          <CustomSelect
            options={targetServerOptions}
            value={targetServer}
            onChange={(nextTgt) => {
              setTargetServer(nextTgt);
              const demo = TR_RADAR_DEMO_SCENARIOS.find((d) => d.id === presetMode);
              if (demo) {
                setResult(demo.build(sourceServer, nextTgt === '__NONE__' ? defaultTarget : nextTgt));
              }
            }}
            menuMinWidth={240}
          />
          <button
            type="button"
            className="abap-diff-btn sm primary"
            disabled={scanning || !trInput.trim()}
            onClick={() => void runLiveScan()}
          >
            {scanning ? '检查中...' : '开始检查'}
          </button>
        </div>

        {result && (
          <button type="button" className="abap-diff-btn sm" onClick={() => void handleSendToCopilot()}>
            {getCopilotSendButtonLabel(true)}
          </button>
        )}
      </div>

      {error && <div className="abap-diff-error">{error}</div>}

      {!result ? (
        <div className="abap-diff-empty">选择传输请求并点击「开始检查」，核查 $TMP 本地对象、目标库缺失依赖与代码冲突</div>
      ) : (
        <>
          {/* Verdict Banner */}
          <div
            className={`abap-funnel-verdict ${
              result.verdict === 'blocked'
                ? 'st-err'
                : result.verdict === 'warning'
                  ? 'st-warn'
                  : 'st-ok'
            }`}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span
                  className={`abap-bv-pill ${
                    result.verdict === 'blocked' ? 'err' : result.verdict === 'warning' ? 'warn' : 'ok'
                  }`}
                >
                  {result.verdict === 'blocked'
                    ? '存在阻断项'
                    : result.verdict === 'warning'
                      ? '有冲突提醒'
                      : '检查通过'}
                </span>
                <strong style={{ fontSize: 12.5 }}>{result.headline}</strong>
                {result.description && (
                  <span style={{ fontSize: 11.5, color: 'var(--abap-text-2)' }}>· {result.description}</span>
                )}
              </div>

              <div className="abap-diff-segmented">
                <button
                  type="button"
                  className={`abap-diff-seg-btn ${viewTab === 'findings' ? 'active' : ''}`}
                  onClick={() => setViewTab('findings')}
                >
                  风险项 ({result.findings.length})
                </button>
                <button
                  type="button"
                  className={`abap-diff-seg-btn ${viewTab === 'diffs' ? 'active' : ''}`}
                  onClick={() => setViewTab('diffs')}
                >
                  跨系统代码对比 ({result.objectDiffs.length})
                </button>
                <button
                  type="button"
                  className={`abap-diff-seg-btn ${viewTab === 'deps' ? 'active' : ''}`}
                  onClick={() => setViewTab('deps')}
                >
                  依赖核对清单 ({result.checkedRefs.length})
                </button>
              </div>
            </div>
          </div>

          {/* Sub-Tab 1: Findings */}
          {viewTab === 'findings' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {result.findings.length === 0 ? (
                <div
                  style={{
                    padding: 16,
                    borderRadius: 8,
                    border: '1px solid var(--abap-border)',
                    background: 'var(--abap-surface)',
                    fontSize: 12.5,
                    color: 'var(--abap-ok)',
                    fontWeight: 600,
                  }}
                >
                  未发现 $TMP 本地对象引用、目标库漏传依赖或交叉请求冲突，可安全释放传输。
                </div>
              ) : (
                result.findings.map((f) => {
                  const badge = FINDING_BADGE[f.kind];
                  return (
                    <div
                      key={f.id}
                      style={{
                        padding: '10px 12px',
                        borderRadius: 8,
                        border: `1px solid ${
                          f.severity === 'blocker' ? 'rgba(220, 38, 38, 0.32)' : 'rgba(217, 119, 6, 0.32)'
                        }`,
                        background: 'var(--abap-surface)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 5,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                          <span className={`abap-bv-pill ${badge.cls}`}>{badge.label}</span>
                          <strong style={{ fontSize: 12.5 }}>{f.title}</strong>
                          {f.lockedInTr && (
                            <span className="abap-diff-type-chip" style={{ fontFamily: 'var(--abap-mono)' }}>
                              占用 TR: {f.lockedInTr}
                              {f.lockedByOwner ? ` (${f.lockedByOwner})` : ''}
                            </span>
                          )}
                        </div>

                        {f.usedByObject && onOpenObjectSource && !result.isDemo && (
                          <button
                            type="button"
                            className="abap-diff-btn sm"
                            onClick={() =>
                              onOpenObjectSource(
                                result.sourceServer,
                                f.usedByType || 'PROG',
                                f.usedByObject!,
                                f.line,
                              )
                            }
                          >
                            查看 {f.usedByObject}
                            {f.line ? `:L${f.line}` : ''}
                          </button>
                        )}
                      </div>

                      <div style={{ fontSize: 12, color: 'var(--abap-text-2)', lineHeight: 1.5 }}>{f.detail}</div>

                      {f.codeSnippet && (
                        <pre
                          style={{
                            margin: '2px 0',
                            padding: '6px 9px',
                            borderRadius: 6,
                            background: 'var(--abap-surface-subtle)',
                            border: '1px solid var(--abap-border)',
                            fontFamily: 'var(--abap-mono)',
                            fontSize: 11,
                            overflowX: 'auto',
                          }}
                        >
                          {f.usedByObject && f.line ? `${f.usedByObject}:L${f.line}  ` : ''}
                          {f.codeSnippet}
                        </pre>
                      )}

                      <div style={{ fontSize: 11.5, fontWeight: 500, color: 'var(--abap-text)' }}>
                        处理建议：{f.remediation}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Sub-Tab 2: Cross-System DEV vs Target Code Diffs */}
          {viewTab === 'diffs' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              {result.objectDiffs.map((od) => {
                const isOpen = expandedDiffObj === od.objectName;
                const statusLabel =
                  od.statusInTarget === 'new_in_target'
                    ? '目标库新建'
                    : od.statusInTarget === 'identical'
                      ? '与目标库一致'
                      : od.statusInTarget === 'hotfix_overwrite_risk'
                        ? '代码覆盖风险'
                        : od.statusInTarget === 'not_code'
                          ? '非源码对象'
                          : '代码更新';
                const pillCls =
                  od.statusInTarget === 'hotfix_overwrite_risk'
                    ? 'warn'
                    : od.statusInTarget === 'new_in_target'
                      ? 'info'
                      : 'ok';

                return (
                  <div
                    key={`${od.objectType}:${od.objectName}`}
                    style={{
                      border: '1px solid var(--abap-border)',
                      borderRadius: 8,
                      background: 'var(--abap-surface)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        padding: '8px 12px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        cursor: od.devExcerpt || od.targetExcerpt ? 'pointer' : 'default',
                      }}
                      onClick={() => {
                        if (od.devExcerpt || od.targetExcerpt) {
                          setExpandedDiffObj(isOpen ? null : od.objectName);
                        }
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                        <span className="abap-diff-type-chip">{od.objectType}</span>
                        <strong style={{ fontFamily: 'var(--abap-mono)', fontSize: 12.5 }}>{od.objectName}</strong>
                        <span className={`abap-bv-pill ${pillCls}`}>{statusLabel}</span>
                        {od.hasInactiveInDev && <span className="abap-bv-pill err">未激活</span>}
                        {od.otherOpenTrs && od.otherOpenTrs.length > 0 && (
                          <span className="abap-bv-pill warn">
                            并行 TR: {od.otherOpenTrs.map((t) => t.trkorr).join(', ')}
                          </span>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'var(--abap-mono)', fontSize: 11.5 }}>
                        {od.additions > 0 && <span style={{ color: 'var(--abap-ok)' }}>+{od.additions}</span>}
                        {od.deletions > 0 && <span style={{ color: 'var(--abap-err)' }}>-{od.deletions}</span>}
                      </div>
                    </div>

                    {od.riskNote && (
                      <div style={{ padding: '0 12px 8px', fontSize: 11.5, color: 'var(--abap-warn)' }}>
                        {od.riskNote}
                      </div>
                    )}

                    {isOpen && (od.targetExcerpt || od.devExcerpt) && (
                      <div
                        style={{
                          borderTop: '1px solid var(--abap-border)',
                          display: 'grid',
                          gridTemplateColumns: '1fr 1fr',
                          gap: 1,
                          background: 'var(--abap-border)',
                        }}
                      >
                        <div style={{ background: 'var(--abap-surface)', padding: 9 }}>
                          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--abap-err)', marginBottom: 4 }}>
                            {result.targetServer || '目标系统'} 将被覆盖/移除行
                          </div>
                          <pre style={{ margin: 0, fontFamily: 'var(--abap-mono)', fontSize: 11, whiteSpace: 'pre-wrap' }}>
                            {od.targetExcerpt || '(无移除行)'}
                          </pre>
                        </div>
                        <div style={{ background: 'var(--abap-surface)', padding: 9 }}>
                          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--abap-ok)', marginBottom: 4 }}>
                            {result.sourceServer} 本次新增行
                          </div>
                          <pre style={{ margin: 0, fontFamily: 'var(--abap-mono)', fontSize: 11, whiteSpace: 'pre-wrap' }}>
                            {od.devExcerpt || '(无新增行)'}
                          </pre>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Sub-Tab 3: Checked Dependencies Matrix */}
          {viewTab === 'deps' && (
            <div
              style={{
                border: '1px solid var(--abap-border)',
                borderRadius: 8,
                background: 'var(--abap-surface)',
                overflow: 'auto',
              }}
            >
              <table className="abap-se11-table" style={{ width: '100%' }}>
                <thead>
                  <tr>
                    <th style={{ width: 110 }}>依赖类型</th>
                    <th>自定义对象 / 字段</th>
                    <th style={{ width: 110 }}>源系统开发包</th>
                    <th style={{ width: 105 }}>本请求包含</th>
                    <th style={{ width: 115 }}>{result.targetServer || '目标库'} 已存在</th>
                    <th>其他未释放 TR 占用</th>
                  </tr>
                </thead>
                <tbody>
                  {result.checkedRefs.map((r) => {
                    const isBad = r.devPackage === '$TMP' || (!r.inCurrentTr && !r.existsInTarget);
                    return (
                      <tr
                        key={`${r.refType}:${r.refName}`}
                        style={{ background: isBad ? 'rgba(220, 38, 38, 0.055)' : undefined }}
                      >
                        <td>
                          <span className="abap-diff-type-chip">{r.refType}</span>
                        </td>
                        <td style={{ fontFamily: 'var(--abap-mono)', fontWeight: 600 }}>{r.refName}</td>
                        <td
                          style={{
                            fontFamily: 'var(--abap-mono)',
                            color: r.devPackage === '$TMP' ? 'var(--abap-err)' : undefined,
                            fontWeight: r.devPackage === '$TMP' ? 700 : 400,
                          }}
                        >
                          {r.devPackage || '-'}
                        </td>
                        <td>{r.inCurrentTr ? '是' : '否'}</td>
                        <td>
                          <span className={`abap-bv-pill ${r.existsInTarget ? 'ok' : r.inCurrentTr ? 'info' : 'err'}`}>
                            {r.existsInTarget ? '已存在' : r.inCurrentTr ? '随本TR导入' : '缺失'}
                          </span>
                        </td>
                        <td style={{ fontFamily: 'var(--abap-mono)', fontSize: 11.5 }}>
                          {r.lockedInTr ? `${r.lockedInTr}${r.lockedByOwner ? ` (${r.lockedByOwner})` : ''}` : '-'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
};
