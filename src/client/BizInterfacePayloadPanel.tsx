import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  SapFunctionExecuteResult,
  SapInterfaceFieldStatus,
  SapInterfaceLogRowItem,
  SapInterfaceXrayResult,
} from '../shared/types.ts';
import { abapDiffApi } from './api.ts';
import {
  buildDemoInterfaceXrayResult,
  INTERFACE_XRAY_DEMO_SCENARIOS,
} from './biz-interface-samples.ts';
import {
  getCopilotSendButtonLabel,
  sendToCopilotChat,
  syncCopilotModelContext,
} from './copilot-bridge.ts';
import { CustomSelect, type CustomSelectOption } from './CustomSelect.tsx';

interface BizInterfacePayloadPanelProps {
  serverName: string;
  initialFunctionName?: string;
  initialDemoId?: string;
  onOpenTable: (tableName: string, whereClause?: string) => void;
  onOpenInBapiVerifier?: (payload: {
    functionName: string;
    params: Record<string, unknown>;
    tables: Record<string, Array<Record<string, unknown>>>;
  }) => void;
  onOpenObjectSource?: (objectType: string, objectName: string, line?: number) => void;
  onNotice?: (msg: string) => void;
}

type XrayFilterKey = 'all' | 'issues' | 'unmapped' | 'db';

const STATUS_BADGE: Record<SapInterfaceFieldStatus, { label: string; cls: string }> = {
  landed_match: { label: '实库一致', cls: 'ok' },
  value_transformed: { label: '转换落库', cls: 'info' },
  mapped_ready: { label: '入参匹配', cls: 'ok' },
  unmapped_drop: { label: '未映射', cls: 'err' },
  truncated_risk: { label: '超长截断', cls: 'warn' },
  missing_alpha: { label: '未补零风险', cls: 'err' },
  validation_blocked: { label: '校验不通过', cls: 'err' },
  db_mismatch: { label: '实库不一致', cls: 'warn' },
};

export const BizInterfacePayloadPanel: React.FC<BizInterfacePayloadPanelProps> = ({
  serverName,
  initialFunctionName,
  initialDemoId,
  onOpenTable,
  onOpenInBapiVerifier,
  onOpenObjectSource,
  onNotice,
}) => {
  const defaultScenario =
    INTERFACE_XRAY_DEMO_SCENARIOS.find((s) => s.id === initialDemoId) ?? INTERFACE_XRAY_DEMO_SCENARIOS[0];

  const [modeId, setModeId] = useState<string>(initialFunctionName ? '__LIVE__' : defaultScenario.id);
  const activeDemo = useMemo(
    () => INTERFACE_XRAY_DEMO_SCENARIOS.find((s) => s.id === modeId) ?? null,
    [modeId],
  );

  const [functionName, setFunctionName] = useState<string>(
    initialFunctionName?.toUpperCase() || defaultScenario.functionName,
  );
  const [selectedLogId, setSelectedLogId] = useState<string>(defaultScenario.logRows[0].id);
  const [payloadText, setPayloadText] = useState<string>(defaultScenario.logRows[0].payloadText);
  const [showEditor, setShowEditor] = useState<boolean>(true);
  const [filterKey, setFilterKey] = useState<XrayFilterKey>('all');

  // Live Z*LOG puller state
  const [logPullOpen, setLogPullOpen] = useState<boolean>(false);
  const [logTableInput, setLogTableInput] = useState<string>('ZSDTI005_LOG');
  const [logWhereInput, setLogWhereInput] = useState<string>('');
  const [pullingLogs, setPullingLogs] = useState<boolean>(false);
  const [liveLogRows, setLiveLogRows] = useState<SapInterfaceLogRowItem[]>([]);

  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SapInterfaceXrayResult | null>(() =>
    initialFunctionName ? null : buildDemoInterfaceXrayResult(defaultScenario, defaultScenario.logRows[0].id, undefined, serverName),
  );

  const [replaying, setReplaying] = useState<boolean>(false);
  const [replayResult, setReplayResult] = useState<SapFunctionExecuteResult | null>(null);

  useEffect(() => {
    if (initialFunctionName) {
      setModeId('__LIVE__');
      setFunctionName(initialFunctionName.toUpperCase());
    }
  }, [initialFunctionName]);

  useEffect(() => {
    if (initialDemoId) {
      const found = INTERFACE_XRAY_DEMO_SCENARIOS.find((s) => s.id === initialDemoId);
      if (found) {
        setModeId(found.id);
        setFunctionName(found.functionName);
        const firstRow = found.logRows[0];
        setSelectedLogId(firstRow.id);
        setPayloadText(firstRow.payloadText);
        setReplayResult(null);
        setError(null);
        setResult(buildDemoInterfaceXrayResult(found, firstRow.id, firstRow.payloadText, serverName));
      }
    }
  }, [initialDemoId, serverName]);

  // Sync compact context with Antigravity model
  useEffect(() => {
    if (!result) return;
    const issueFacts = result.items
      .filter((i) => i.issueHint)
      .slice(0, 3)
      .map((i) => `${i.externalPath} -> ${i.rfcField || 'UNMAPPED'}${i.codeLine ? ` (L${i.codeLine})` : ''}: ${i.issueHint}`);
    syncCopilotModelContext({
      view: 'business/interface-xray',
      serverName: result.isDemo ? `${serverName} (demo)` : serverName,
      objectType: 'FUNC',
      objectName: result.functionName,
      headline: result.headline,
      facts: issueFacts.length > 0 ? issueFacts : [result.summary],
    });
  }, [result, serverName]);

  const modeOptions = useMemo<CustomSelectOption[]>(
    () => [
      ...INTERFACE_XRAY_DEMO_SCENARIOS.map((s) => ({
        value: s.id,
        label: s.label,
      })),
      {
        value: '__LIVE__',
        label: `实库报文核对 (${serverName})`,
      },
    ],
    [serverName],
  );

  const handleModeChange = (nextMode: string) => {
    setModeId(nextMode);
    setReplayResult(null);
    setError(null);
    setFilterKey('all');
    const demo = INTERFACE_XRAY_DEMO_SCENARIOS.find((s) => s.id === nextMode);
    if (demo) {
      const first = demo.logRows[0];
      setFunctionName(demo.functionName);
      setSelectedLogId(first.id);
      setPayloadText(first.payloadText);
      setResult(buildDemoInterfaceXrayResult(demo, first.id, first.payloadText, serverName));
    } else {
      setSelectedLogId('');
    }
  };

  const runAnalysis = useCallback(
    async (overridePayload?: string, overrideFn?: string, overrideLogId?: string) => {
      const text = (overridePayload ?? payloadText).trim();
      const fn = (overrideFn ?? functionName).trim().toUpperCase();
      if (!fn) {
        setError('请输入目标 RFC 接口函数名');
        return;
      }
      if (!text) {
        setError('请粘贴 JSON / XML 报文或从日志行选取');
        return;
      }

      setError(null);
      setReplayResult(null);

      if (activeDemo && fn === activeDemo.functionName) {
        try {
          const demoRes = buildDemoInterfaceXrayResult(
            activeDemo,
            overrideLogId ?? selectedLogId,
            text,
            serverName,
          );
          setResult(demoRes);
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err));
        }
        return;
      }

      setAnalyzing(true);
      try {
        const liveRes = await abapDiffApi.analyzeInterfaceXray({
          serverName,
          functionName: fn,
          payloadText: text,
        });
        setResult(liveRes);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setAnalyzing(false);
      }
    },
    [activeDemo, functionName, payloadText, selectedLogId, serverName],
  );

  const handlePullLiveLogs = async () => {
    const tbl = logTableInput.trim().toUpperCase();
    if (!tbl) return;
    setPullingLogs(true);
    setError(null);
    try {
      const res = await abapDiffApi.pullInterfaceLogs({
        serverName,
        logTableName: tbl,
        whereClause: logWhereInput.trim() || undefined,
        maxRows: 12,
      });
      setLiveLogRows(res.rows);
      setModeId('__LIVE__');
      if (res.rows[0]) {
        const first = res.rows[0];
        setSelectedLogId(first.id);
        setPayloadText(first.payloadText);
        if (first.functionName) {
          setFunctionName(first.functionName);
        }
        if (first.functionName || functionName.trim()) {
          void runAnalysis(first.payloadText, first.functionName || functionName, first.id);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPullingLogs(false);
    }
  };

  const handleRunTestReplay = async () => {
    if (!result) return;
    setReplaying(true);
    setError(null);
    try {
      if (activeDemo && result.isDemo) {
        const sim = activeDemo.simulateReplay(selectedLogId, payloadText);
        setReplayResult(sim);
      } else {
        const execRes = await abapDiffApi.executeSapFunction({
          serverName,
          functionName: result.functionName,
          params: result.compiledRfcArgs.params,
          tables: result.compiledRfcArgs.tables,
          mode: 'rfc',
          testRun: true,
          commit: false,
        });
        setReplayResult(execRes);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setReplaying(false);
    }
  };

  const handleSendToCopilot = async () => {
    if (!result) return;
    const problemLines = result.items
      .filter((i) => i.status !== 'landed_match' && i.status !== 'mapped_ready')
      .map(
        (i) =>
          `- [${STATUS_BADGE[i.status].label}] 外部字段 \`${i.externalPath}\` (原值 \`${i.rawValue}\`) -> RFC \`${i.rfcParam ? `${i.rfcParam}-${i.rfcField}` : '无匹配字段'}\`${i.codeLine ? ` @ L${i.codeLine}` : ''}${i.targetTable ? ` -> 底表 ${i.targetTable}-${i.targetField} (实库=${i.liveDbValue ?? '未读'})` : ''}：${i.issueHint || i.transformSummary || ''}`,
      );
    for (const req of result.missingRequired) {
      problemLines.push(`- [必填缺失] \`${req.rfcParam}-${req.rfcField}\` @ L${req.checkedAtLine ?? '?'}：${req.reason}`);
    }

    const prompt = [
      `请基于以下 SAP 接口报文映射与落库核对结果，给出修复建议（系统: ${serverName}，接口函数: ${result.functionName}）：`,
      `结论：${result.headline}`,
      ...(problemLines.length > 0 ? ['异常与转换明细：', ...problemLines] : [`全部 ${result.stats.mappedCount} 个字段均已匹配。`]),
      '请指出需要调整的外部字段名或 ABAP 代码行（如补零、字段长度或结构属性）。',
    ].join('\n');

    const outcome = await sendToCopilotChat(prompt);
    onNotice?.(outcome === 'sent' ? '已发送到左侧对话' : '已复制报文核对结果给 AI');
  };

  const activeLogRows = activeDemo ? activeDemo.logRows : liveLogRows;

  const filteredItems = useMemo(() => {
    if (!result) return [];
    if (filterKey === 'unmapped') return result.items.filter((i) => i.status === 'unmapped_drop');
    if (filterKey === 'issues') {
      return result.items.filter(
        (i) =>
          i.status === 'unmapped_drop' ||
          i.status === 'truncated_risk' ||
          i.status === 'missing_alpha' ||
          i.status === 'validation_blocked' ||
          i.status === 'db_mismatch',
      );
    }
    if (filterKey === 'db') return result.items.filter((i) => i.liveDbValue !== undefined);
    return result.items;
  }, [filterKey, result]);

  const issueCount = useMemo(
    () =>
      result
        ? result.items.filter(
            (i) =>
              i.status === 'unmapped_drop' ||
              i.status === 'truncated_risk' ||
              i.status === 'missing_alpha' ||
              i.status === 'validation_blocked' ||
              i.status === 'db_mismatch',
          ).length
        : 0,
    [result],
  );

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', padding: 12, gap: 9, overflow: 'hidden' }}>
      {/* Top Single-Row Action Bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <CustomSelect
            options={modeOptions}
            value={modeId}
            onChange={handleModeChange}
            menuMinWidth={270}
          />
          <input
            type="text"
            className="abap-diff-search"
            style={{ width: 175, paddingLeft: 9, fontFamily: 'var(--abap-mono)', fontWeight: 600 }}
            placeholder="RFC 函数名，如 ZFN_BP_MAINTAIN"
            value={functionName}
            onChange={(e) => {
              const v = e.target.value.toUpperCase();
              setFunctionName(v);
              if (activeDemo && v !== activeDemo.functionName) {
                setModeId('__LIVE__');
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void runAnalysis();
            }}
          />
          <button
            type="button"
            className="abap-diff-btn sm primary"
            disabled={analyzing || !functionName.trim() || !payloadText.trim()}
            onClick={() => void runAnalysis()}
          >
            {analyzing ? '解析中...' : '解析核对'}
          </button>
          <button
            type="button"
            className={`abap-diff-btn sm ${logPullOpen ? 'active' : ''}`}
            onClick={() => setLogPullOpen((v) => !v)}
          >
            读取日志表
          </button>
          <button
            type="button"
            className={`abap-diff-btn sm ghost`}
            onClick={() => setShowEditor((v) => !v)}
          >
            {showEditor ? '收起报文' : '展开报文'}
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {result && (
            <>
              <button
                type="button"
                className="abap-diff-btn sm"
                disabled={replaying}
                onClick={() => void handleRunTestReplay()}
                title="使用自动匹配后的函数入参执行无提交模拟校验 (TestRun)"
              >
                {replaying ? '校验中...' : '模拟校验 (TestRun)'}
              </button>
              {onOpenInBapiVerifier && (
                <button
                  type="button"
                  className="abap-diff-btn sm"
                  onClick={() =>
                    onOpenInBapiVerifier({
                      functionName: result.functionName,
                      params: result.compiledRfcArgs.params,
                      tables: result.compiledRfcArgs.tables,
                    })
                  }
                >
                  转入 BAPI 验证
                </button>
              )}
              <button type="button" className="abap-diff-btn sm" onClick={() => void handleSendToCopilot()}>
                {getCopilotSendButtonLabel(true)}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Inline Z*LOG Table Pull Bar */}
      {logPullOpen && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            flexWrap: 'wrap',
            padding: '6px 10px',
            borderRadius: 7,
            border: '1px solid var(--abap-border)',
            background: 'var(--abap-surface-subtle)',
          }}
        >
          <input
            type="text"
            className="abap-diff-search"
            style={{ width: 150, paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
            placeholder="日志表名，如 ZSDTI005_LOG"
            value={logTableInput}
            onChange={(e) => setLogTableInput(e.target.value.toUpperCase())}
          />
          <input
            type="text"
            className="abap-diff-search"
            style={{ width: 250, paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
            placeholder="可选 WHERE，如 ZSTATUS = 'E'"
            value={logWhereInput}
            onChange={(e) => setLogWhereInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handlePullLiveLogs();
            }}
          />
          <button
            type="button"
            className="abap-diff-btn sm primary"
            disabled={pullingLogs || !logTableInput.trim()}
            onClick={() => void handlePullLiveLogs()}
          >
            {pullingLogs ? '读取中...' : `拉取 ${serverName} 最近日志`}
          </button>
        </div>
      )}

      {/* 1-Click Log Row Selector Chips */}
      {activeLogRows.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {activeLogRows.map((row) => {
            const isSelected = selectedLogId === row.id;
            const st = (row.status || '').toUpperCase();
            const toneColor =
              st === 'E' || st === 'ERR'
                ? 'var(--abap-err)'
                : st === 'W'
                  ? 'var(--abap-warn)'
                  : 'var(--abap-ok)';
            return (
              <button
                key={row.id}
                type="button"
                className={`abap-biz-preset-chip ${isSelected ? 'active' : ''}`}
                onClick={() => {
                  setSelectedLogId(row.id);
                  setPayloadText(row.payloadText);
                  if (row.functionName) setFunctionName(row.functionName);
                  void runAnalysis(row.payloadText, row.functionName || functionName, row.id);
                }}
                title={row.message || row.id}
              >
                {row.status && (
                  <span style={{ fontWeight: 700, color: toneColor, marginRight: 4 }}>{row.status}</span>
                )}
                <span style={{ fontFamily: 'var(--abap-mono)', fontWeight: 600 }}>{row.docKey || row.id}</span>
                {row.bizType && (
                  <span style={{ opacity: 0.72, marginLeft: 5, fontSize: 11 }}>{row.bizType}</span>
                )}
                {row.message && (
                  <span style={{ opacity: 0.82, marginLeft: 6, maxWidth: 210, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {row.message}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {error && <div className="abap-diff-error">{error}</div>}

      {/* Replay TestRun Banner */}
      {replayResult && (
        <div
          className={`abap-funnel-verdict ${replayResult.success ? 'st-ok' : 'st-err'}`}
          style={{ padding: '7px 12px' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className={`abap-bv-pill ${replayResult.success ? 'ok' : 'err'}`}>
                {replayResult.success ? 'TestRun 模拟通过' : 'TestRun 触发拦截'}
              </span>
              <span style={{ fontSize: 12 }}>
                {replayResult.returnMessages[0]?.message || replayResult.rawText.slice(0, 140)}
              </span>
              <span style={{ fontSize: 11, color: 'var(--abap-text-3)', fontFamily: 'var(--abap-mono)' }}>
                {replayResult.durationMs} ms · 未提交落库
              </span>
            </div>
            <button type="button" className="abap-diff-btn sm ghost" onClick={() => setReplayResult(null)}>
              关闭
            </button>
          </div>
        </div>
      )}

      {/* Verdict & Filter Strip */}
      {result && (
        <div
          className={`abap-funnel-verdict ${
            result.verdict === 'has_drops_or_blocks'
              ? 'st-err'
              : result.verdict === 'has_warnings'
                ? 'st-warn'
                : 'st-ok'
          }`}
          style={{ padding: '8px 12px' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0 }}>
              <span
                className={`abap-bv-pill ${
                  result.verdict === 'has_drops_or_blocks'
                    ? 'err'
                    : result.verdict === 'has_warnings'
                      ? 'warn'
                      : 'ok'
                }`}
              >
                {result.payloadFormat.toUpperCase()}
              </span>
              <strong style={{ fontSize: 12.5 }}>{result.headline}</strong>
              {result.detectedKeySummary && (
                <span className="abap-diff-type-chip" style={{ fontFamily: 'var(--abap-mono)' }}>
                  {result.detectedKeySummary}
                </span>
              )}
            </div>

            <div className="abap-diff-segmented">
              <button
                type="button"
                className={`abap-diff-seg-btn ${filterKey === 'all' ? 'active' : ''}`}
                onClick={() => setFilterKey('all')}
              >
                全部 ({result.items.length})
              </button>
              <button
                type="button"
                className={`abap-diff-seg-btn ${filterKey === 'issues' ? 'active' : ''}`}
                onClick={() => setFilterKey('issues')}
              >
                异常与风险 ({issueCount})
              </button>
              <button
                type="button"
                className={`abap-diff-seg-btn ${filterKey === 'unmapped' ? 'active' : ''}`}
                onClick={() => setFilterKey('unmapped')}
              >
                未映射 ({result.stats.unmappedDropCount})
              </button>
              <button
                type="button"
                className={`abap-diff-seg-btn ${filterKey === 'db' ? 'active' : ''}`}
                onClick={() => setFilterKey('db')}
              >
                已核实库 ({result.stats.dbVerifiedCount})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Split Body: Left Payload Editor + Right 4-Column X-Ray Matrix */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: 10, overflow: 'hidden' }}>
        {showEditor && (
          <div
            style={{
              width: 280,
              flexShrink: 0,
              display: 'flex',
              flexDirection: 'column',
              border: '1px solid var(--abap-border)',
              borderRadius: 8,
              background: 'var(--abap-surface)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                padding: '6px 10px',
                borderBottom: '1px solid var(--abap-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: 11.5,
                fontWeight: 600,
              }}
            >
              <span>外部报文 (JSON / XML)</span>
              <button
                type="button"
                className="abap-diff-btn sm ghost"
                onClick={() => void runAnalysis()}
              >
                重新解析
              </button>
            </div>
            <textarea
              value={payloadText}
              onChange={(e) => setPayloadText(e.target.value)}
              spellCheck={false}
              placeholder="在此粘贴 MES / OA / WMS JSON 或 XML 报文..."
              style={{
                flex: 1,
                width: '100%',
                border: 'none',
                outline: 'none',
                resize: 'none',
                padding: 10,
                background: 'transparent',
                color: 'var(--abap-text)',
                fontFamily: 'var(--abap-mono)',
                fontSize: 11.5,
                lineHeight: 1.48,
              }}
            />
          </div>
        )}

        <div
          style={{
            flex: 1,
            minWidth: 0,
            border: '1px solid var(--abap-border)',
            borderRadius: 8,
            background: 'var(--abap-surface)',
            overflow: 'auto',
          }}
        >
          {!result ? (
            <div className="abap-diff-empty">粘贴 JSON / XML 报文并点击「解析核对」</div>
          ) : (
            <table className="abap-se11-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={{ width: '23%' }}>报文路径与原值</th>
                  <th style={{ width: '24%' }}>函数入参字段</th>
                  <th style={{ width: '27%' }}>代码转换 / 校验</th>
                  <th style={{ width: '26%' }}>目标表字段与实库值</th>
                </tr>
              </thead>
              <tbody>
                {result.missingRequired.map((req, idx) => (
                  <tr
                    key={`req-${idx}`}
                    style={{ background: 'rgba(220, 38, 38, 0.06)' }}
                  >
                    <td style={{ color: 'var(--abap-err)', fontWeight: 600 }}>
                      (报文中缺失)
                    </td>
                    <td>
                      <div style={{ fontFamily: 'var(--abap-mono)', fontWeight: 600 }}>
                        {req.rfcParam}-{req.rfcField}
                      </div>
                      {req.label && <div style={{ fontSize: 11, color: 'var(--abap-text-2)' }}>{req.label}</div>}
                    </td>
                    <td colSpan={2} style={{ color: 'var(--abap-err)' }}>
                      <span className="abap-bv-pill err" style={{ marginRight: 6 }}>必填阻断</span>
                      {req.reason}
                    </td>
                  </tr>
                ))}

                {filteredItems.map((item) => {
                  const badge = STATUS_BADGE[item.status];
                  const isErrRow =
                    item.status === 'unmapped_drop' ||
                    item.status === 'missing_alpha' ||
                    item.status === 'validation_blocked';
                  const isWarnRow = item.status === 'truncated_risk' || item.status === 'db_mismatch';

                  return (
                    <tr
                      key={item.id}
                      style={{
                        background: isErrRow
                          ? 'rgba(220, 38, 38, 0.055)'
                          : isWarnRow
                            ? 'rgba(217, 119, 6, 0.06)'
                            : undefined,
                      }}
                    >
                      {/* Stage 1: External JSON / XML */}
                      <td style={{ verticalAlign: 'top' }}>
                        <div style={{ fontFamily: 'var(--abap-mono)', fontWeight: 600, fontSize: 11.5 }}>
                          {item.externalPath}
                        </div>
                        <div
                          style={{
                            marginTop: 3,
                            fontFamily: 'var(--abap-mono)',
                            fontSize: 11.5,
                            color: 'var(--abap-text-2)',
                            wordBreak: 'break-all',
                          }}
                        >
                          &apos;{item.rawValue}&apos;
                        </div>
                      </td>

                      {/* Stage 2: RFC Input Parameter */}
                      <td style={{ verticalAlign: 'top' }}>
                        {item.matchConfidence === 'unmapped' ? (
                          <div>
                            <span className="abap-bv-pill err">未映射</span>
                            {item.issueHint && (
                              <div style={{ marginTop: 4, fontSize: 11, color: 'var(--abap-err)', lineHeight: 1.4 }}>
                                {item.issueHint}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                              <span style={{ fontFamily: 'var(--abap-mono)', fontWeight: 600, fontSize: 11.5 }}>
                                {item.rfcParam && item.rfcParam !== item.rfcField
                                  ? `${item.rfcParam}-${item.rfcField}`
                                  : item.rfcField}
                              </span>
                              {item.ddicType && (
                                <span className="abap-diff-type-chip">
                                  {item.ddicType}
                                  {item.ddicLength ? `(${item.ddicLength})` : ''}
                                </span>
                              )}
                            </div>
                            {item.rfcFieldLabel && (
                              <div style={{ marginTop: 2, fontSize: 11, color: 'var(--abap-text-2)' }}>
                                {item.rfcFieldLabel}
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Stage 3: ABAP Transformation & Validation */}
                      <td style={{ verticalAlign: 'top' }}>
                        {item.matchConfidence === 'unmapped' ? (
                          <span style={{ color: 'var(--abap-text-3)', fontSize: 11 }}>未进入函数逻辑</span>
                        ) : (
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                              {item.codeLine && (
                                <button
                                  type="button"
                                  className="abap-diff-type-chip"
                                  style={{ cursor: onOpenObjectSource && !result.isDemo ? 'pointer' : 'default' }}
                                  onClick={() => {
                                    if (onOpenObjectSource && !result.isDemo) {
                                      onOpenObjectSource('FUNC', result.functionName, item.codeLine);
                                    }
                                  }}
                                  title={item.codeSnippet || `L${item.codeLine}`}
                                >
                                  L{item.codeLine}
                                </button>
                              )}
                              <span style={{ fontSize: 11.5 }}>{item.transformSummary || '直传'}</span>
                            </div>
                            {item.transformedValue !== undefined && (
                              <div
                                style={{
                                  marginTop: 3,
                                  fontFamily: 'var(--abap-mono)',
                                  fontSize: 11,
                                  color: item.status === 'truncated_risk' ? 'var(--abap-warn)' : 'var(--abap-accent)',
                                  wordBreak: 'break-all',
                                }}
                              >
                                → &apos;{item.transformedValue}&apos;
                              </div>
                            )}
                            {item.issueHint && (
                              <div
                                style={{
                                  marginTop: 3,
                                  fontSize: 11,
                                  color: isErrRow ? 'var(--abap-err)' : 'var(--abap-warn)',
                                  lineHeight: 1.4,
                                }}
                              >
                                {item.issueHint}
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Stage 4: Physical SAP Table & Live DB Verification */}
                      <td style={{ verticalAlign: 'top' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                          <span className={`abap-bv-pill ${badge.cls}`}>{badge.label}</span>
                          {item.targetTable && (
                            <button
                              type="button"
                              className="abap-diff-btn sm ghost"
                              style={{ padding: '1px 6px', height: 20, fontFamily: 'var(--abap-mono)', fontSize: 11 }}
                              onClick={() => onOpenTable(item.targetTable!)}
                              title={`在数据查询中打开 ${item.targetTable}`}
                            >
                              {item.targetTable}
                              {item.targetField ? `-${item.targetField}` : ''}
                            </button>
                          )}
                        </div>
                        {item.viaBapi && (
                          <div style={{ marginTop: 2, fontSize: 10.5, color: 'var(--abap-text-3)', fontFamily: 'var(--abap-mono)' }}>
                            经 {item.viaBapi}
                          </div>
                        )}
                        {item.liveDbValue !== undefined && (
                          <div
                            style={{
                              marginTop: 3,
                              fontFamily: 'var(--abap-mono)',
                              fontSize: 11,
                              color: item.status === 'db_mismatch' ? 'var(--abap-warn)' : 'var(--abap-text-2)',
                              wordBreak: 'break-all',
                            }}
                          >
                            实库: &apos;{item.liveDbValue}&apos;
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
