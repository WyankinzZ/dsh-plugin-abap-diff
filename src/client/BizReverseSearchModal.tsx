import React, { useEffect, useState } from 'react';
import type { SapReverseTableSearchResult, SapValueProbeResult } from '../shared/types.ts';
import { abapDiffApi } from './api.ts';

const PROBE_BUNDLES: Array<{ id: string; label: string; tables: string[] }> = [
  {
    id: 'mm',
    label: 'MM 采购库存 (EKKO/EKPO/EKBE/MKPF/MSEG/RSEG/MARA)',
    tables: ['EKKO', 'EKPO', 'EKBE', 'MKPF', 'MSEG', 'RBKP', 'RSEG', 'EBAN', 'MARA', 'MARC', 'LFA1'],
  },
  {
    id: 'sd',
    label: 'SD 销售开票 (VBAK/VBAP/VBFA/LIKP/LIPS/VBRK/VBRP)',
    tables: ['VBAK', 'VBAP', 'VBFA', 'LIKP', 'LIPS', 'VBRK', 'VBRP', 'KNA1'],
  },
  {
    id: 'fi',
    label: 'FI/PP 财务工单 (BKPF/BSEG/ACDOCA/AUFK/AFKO/RESB)',
    tables: ['BKPF', 'BSEG', 'ACDOCA', 'AUFK', 'AFKO', 'AFPO', 'RESB'],
  },
];

interface BizReverseSearchModalProps {
  serverName: string;
  onSelectTable: (spec: { tableName: string; whereClause?: string }) => void;
  onClose: () => void;
}

export function BizReverseSearchModal({
  serverName,
  onSelectTable,
  onClose,
}: BizReverseSearchModalProps) {
  const [mode, setMode] = useState<'text' | 'value'>('text');

  // Mode A: reverse search by Chinese / English description
  const [kw, setKw] = useState('');
  const [prefix, setPrefix] = useState('');
  const [textLoading, setTextLoading] = useState(false);
  const [textError, setTextError] = useState<string | null>(null);
  const [textResult, setTextResult] = useState<SapReverseTableSearchResult | null>(null);

  // Mode B: probe value across candidate tables
  const [probeVal, setProbeVal] = useState('4500155753');
  const [bundleId, setBundleId] = useState('mm');
  const [customTables, setCustomTables] = useState('');
  const [probeLoading, setProbeLoading] = useState(false);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [probeResult, setProbeResult] = useState<SapValueProbeResult | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const runReverseSearch = async () => {
    if (!kw.trim() || !serverName) return;
    setTextLoading(true);
    setTextError(null);
    try {
      const res = await abapDiffApi.searchSapTablesByFieldText(serverName, {
        keyword: kw.trim(),
        tablePrefix: prefix.trim() || undefined,
        limit: 35,
      });
      setTextResult(res);
    } catch (err) {
      setTextError(err instanceof Error ? err.message : String(err));
    } finally {
      setTextLoading(false);
    }
  };

  const runValueProbe = async () => {
    if (!probeVal.trim() || !serverName) return;
    setProbeLoading(true);
    setProbeError(null);
    try {
      const customList = customTables
        .split(/[,，;\s]+/)
        .map((t) => t.trim().toUpperCase())
        .filter(Boolean);
      const bundle = PROBE_BUNDLES.find((b) => b.id === bundleId);
      const tables = bundleId === 'custom' ? customList : bundle?.tables;
      const res = await abapDiffApi.probeSapValueAcrossTables({
        serverName,
        value: probeVal.trim(),
        tables,
      });
      setProbeResult(res);
    } catch (err) {
      setProbeError(err instanceof Error ? err.message : String(err));
    } finally {
      setProbeLoading(false);
    }
  };

  const loadDemoReverse = () => {
    setTextError(null);
    setProbeError(null);
    if (mode === 'text') {
      setKw('最终发票');
      setTextResult({
        serverName: `${serverName} (演示)`,
        keyword: '最终发票',
        items: [
          { tableName: 'EKPO', tableDesc: '采购凭证项目', fieldName: 'EREKZ', fieldDesc: '最终发票标识', dataElement: 'EREKZ', isKey: false, matchKind: 'field' },
          { tableName: 'RSEG', tableDesc: '凭证项目：收到的发票', fieldName: 'EREKZ', fieldDesc: '最终发票标识', dataElement: 'EREKZ', isKey: false, matchKind: 'field' },
          { tableName: 'EKBE', tableDesc: '采购凭证历史', fieldName: 'EREKZ', fieldDesc: '最终发票标识', dataElement: 'EREKZ', isKey: false, matchKind: 'field' },
        ],
      });
    } else {
      setProbeVal('4500155753');
      setProbeResult({
        serverName: `${serverName} (演示)`,
        value: '4500155753',
        scannedCount: 11,
        hits: [
          { tableName: 'EKKO', tableDesc: '采购凭证抬头', matchedFields: ['EBELN'], rowCount: 1, truncated: false, whereClause: "ebeln = '4500155753'", sampleRow: { EBELN: '4500155753', BSART: 'NB', LIFNR: '0000810082' } },
          { tableName: 'EKPO', tableDesc: '采购凭证项目', matchedFields: ['EBELN'], rowCount: 1, truncated: false, whereClause: "ebeln = '4500155753'", sampleRow: { EBELN: '4500155753', EBELP: '00010', MATNR: '000000000047010903' } },
          { tableName: 'EKBE', tableDesc: '采购凭证历史', matchedFields: ['EBELN'], rowCount: 5, truncated: true, whereClause: "ebeln = '4500155753'", sampleRow: { EBELN: '4500155753', BELNR: '5001886757', VGABE: '1' } },
          { tableName: 'MSEG', tableDesc: '凭证段：物料', matchedFields: ['EBELN'], rowCount: 2, truncated: false, whereClause: "ebeln = '4500155753'", sampleRow: { MBLNR: '5001886757', BWART: '101', EBELN: '4500155753' } },
          { tableName: 'RSEG', tableDesc: '凭证项目：收到的发票', matchedFields: ['EBELN'], rowCount: 1, truncated: false, whereClause: "ebeln = '4500155753'", sampleRow: { BELNR: '5200152304', GJAHR: '2026', EBELN: '4500155753' } },
        ],
        fetchedAt: new Date().toISOString(),
      });
    }
  };

  return (
    <div className="abap-conn-modal-backdrop" onClick={onClose}>
      <div
        className="abap-conn-modal"
        style={{ width: 'min(760px, 100%)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 13.5 }}>反向搜表</strong>
            <div className="abap-diff-segmented">
              <button
                type="button"
                className={`abap-diff-seg-btn ${mode === 'text' ? 'active' : ''}`}
                onClick={() => setMode('text')}
              >
                按中文反查字段/表
              </button>
              <button
                type="button"
                className={`abap-diff-seg-btn ${mode === 'value' ? 'active' : ''}`}
                onClick={() => setMode('value')}
              >
                按单号探测落表
              </button>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 5 }}>
            <button type="button" className="abap-diff-btn sm ghost" onClick={loadDemoReverse}>
              示例
            </button>
            <button type="button" className="abap-diff-btn sm ghost" onClick={onClose}>
              ✕
            </button>
          </div>
        </div>

        {mode === 'text' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <input
                type="text"
                className="abap-diff-search"
                style={{ flex: 1, minWidth: 200, paddingLeft: 9 }}
                placeholder="关键字（如 最终发票、交货冻结）"
                value={kw}
                onChange={(e) => setKw(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void runReverseSearch();
                }}
                autoFocus
              />
              <input
                type="text"
                className="abap-diff-search"
                style={{ width: 120, paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
                placeholder="表前缀 (Z* / EK*)"
                value={prefix}
                onChange={(e) => setPrefix(e.target.value.toUpperCase())}
              />
              <button
                type="button"
                className="abap-diff-btn sm primary"
                disabled={textLoading || kw.trim().length < 2}
                onClick={() => void runReverseSearch()}
              >
                {textLoading ? '检索中…' : '反查'}
              </button>
            </div>
            {textError && <div className="abap-diff-error">{textError}</div>}
            <div style={{ maxHeight: 330, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 5 }}>
              {textResult ? (
                textResult.items.length === 0 ? (
                  <div style={{ fontSize: 12, color: 'var(--abap-text-3)', padding: 12 }}>
                    未找到匹配「{textResult.keyword}」的透明表或字段
                  </div>
                ) : (
                  textResult.items.map((item, idx) => (
                    <div
                      key={`${item.tableName}-${item.fieldName ?? 'T'}-${idx}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '6px 9px',
                        borderRadius: 6,
                        border: '1px solid var(--abap-border)',
                        background: 'var(--abap-surface-subtle)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap', fontSize: 12 }}>
                        <span className="abap-biz-preset-chip" style={{ fontSize: 10 }}>
                          {item.matchKind === 'table' ? '表名匹配' : item.isKey ? '主键字段' : '字段匹配'}
                        </span>
                        <strong style={{ fontFamily: 'var(--abap-mono)', color: 'var(--abap-accent)' }}>
                          {item.tableName}
                        </strong>
                        {item.tableDesc && <span style={{ color: 'var(--abap-text-2)' }}>{item.tableDesc}</span>}
                        {item.fieldName && (
                          <code style={{ fontFamily: 'var(--abap-mono)', fontSize: 11 }}>
                            .{item.fieldName}
                            {item.fieldDesc ? ` (${item.fieldDesc})` : ''}
                          </code>
                        )}
                      </div>
                      <button
                        type="button"
                        className="abap-diff-btn sm"
                        onClick={() => {
                          onSelectTable({ tableName: item.tableName });
                          onClose();
                        }}
                      >
                        打开此表
                      </button>
                    </div>
                  ))
                )
              ) : (
                <div style={{ fontSize: 11.5, color: 'var(--abap-text-3)', padding: 8 }}>
                  输入关键字反查透明表或字段
                </div>
              )}
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <input
                type="text"
                className="abap-diff-search"
                style={{ width: 175, paddingLeft: 9, fontFamily: 'var(--abap-mono)' }}
                placeholder="单号/物料号如 4500155753"
                value={probeVal}
                onChange={(e) => setProbeVal(e.target.value.toUpperCase())}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void runValueProbe();
                }}
              />
              <select
                className="abap-diff-btn sm"
                style={{ flex: 1, minWidth: 200 }}
                value={bundleId}
                onChange={(e) => setBundleId(e.target.value)}
              >
                {PROBE_BUNDLES.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
                <option value="custom">自定义探测表清单...</option>
              </select>
              <button
                type="button"
                className="abap-diff-btn sm primary"
                disabled={probeLoading || !probeVal.trim()}
                onClick={() => void runValueProbe()}
              >
                {probeLoading ? '嗅探中…' : '并发嗅探'}
              </button>
            </div>
            {bundleId === 'custom' && (
              <input
                type="text"
                className="abap-diff-search"
                style={{ paddingLeft: 9, fontFamily: 'var(--abap-mono)' }}
                placeholder="输入表名列表，逗号或空格分隔（最多 18 张），如：ZMM_LOG, EKKO, EKBE"
                value={customTables}
                onChange={(e) => setCustomTables(e.target.value.toUpperCase())}
              />
            )}
            {probeError && <div className="abap-diff-error">{probeError}</div>}
            <div style={{ maxHeight: 310, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
              {probeResult ? (
                probeResult.hits.length === 0 ? (
                  <div style={{ fontSize: 12, color: 'var(--abap-text-3)', padding: 12 }}>
                    已扫描 {probeResult.scannedCount} 张表，均未命中「{probeResult.value}」
                  </div>
                ) : (
                  <>
                    <div style={{ fontSize: 11, color: 'var(--abap-text-3)' }}>
                      共扫描 {probeResult.scannedCount} 张表，命中 <strong>{probeResult.hits.length}</strong> 张：
                    </div>
                    {probeResult.hits.map((hit) => (
                      <div
                        key={hit.tableName}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          padding: '7px 10px',
                          borderRadius: 6,
                          border: '1px solid var(--abap-border)',
                          background: 'var(--abap-surface-subtle)',
                        }}
                      >
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 12 }}>
                            <strong style={{ fontFamily: 'var(--abap-mono)', color: 'var(--abap-accent)' }}>
                              {hit.tableName}
                            </strong>
                            {hit.tableDesc && <span style={{ color: 'var(--abap-text-2)' }}>{hit.tableDesc}</span>}
                            <span className="abap-biz-preset-chip" style={{ fontSize: 10.5 }}>
                              命中字段: {hit.matchedFields.join(', ')} · {hit.rowCount}
                              {hit.truncated ? '+' : ''} 行
                            </span>
                          </div>
                          <div style={{ fontSize: 10.5, fontFamily: 'var(--abap-mono)', color: 'var(--abap-text-3)', marginTop: 2 }}>
                            WHERE {hit.whereClause}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="abap-diff-btn sm primary"
                          onClick={() => {
                            onSelectTable({ tableName: hit.tableName, whereClause: hit.whereClause });
                            onClose();
                          }}
                        >
                          查看明细
                        </button>
                      </div>
                    ))}
                  </>
                )
              ) : (
                <div style={{ fontSize: 11.5, color: 'var(--abap-text-3)', padding: 8 }}>
                  输入单号或物料号扫描命中的表
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
