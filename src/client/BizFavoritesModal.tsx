import React, { useEffect, useMemo, useState } from 'react';
import type {
  SapDocPanoramaType,
  SapJoinClauseInput,
  SavedBizQuery,
  SavedBizQueryFilterRule,
  SavedPanoramaFavorite,
} from '../shared/types.ts';
import {
  DEFAULT_SAMPLE_PANORAMA_FAVORITES,
  DEFAULT_STARTER_QUERIES,
  deleteFavoriteItem,
  filterPanoramaFavorites,
  filterQueryFavorites,
  sortFavoritesByPin,
  upsertFavoriteItem,
} from './biz-favorites-store.ts';
import { CustomSelect, type CustomSelectOption } from './CustomSelect.tsx';

type FavoritesTab = 'data' | 'panorama';

export interface CurrentQuerySnapshot {
  tableName: string;
  joins: SapJoinClauseInput[];
  selectedFields: string[];
  whereClause: string;
  filters: SavedBizQueryFilterRule[];
  filterJoin: 'AND' | 'OR';
  sql: string;
  maxRows: number;
}

export interface CurrentPanoramaSnapshot {
  docType: SapDocPanoramaType;
  docNumber: string;
  companyCode: string;
  fiscalYear: string;
}

interface BizFavoritesModalProps {
  initialTab: FavoritesTab;
  serverName: string;
  servers: string[];
  queryFavorites: SavedBizQuery[];
  panoramaFavorites: SavedPanoramaFavorite[];
  currentQuery: CurrentQuerySnapshot;
  currentPanorama: CurrentPanoramaSnapshot;
  onSaveQueryFavorites: (next: SavedBizQuery[]) => void;
  onApplyQueryFavorite: (item: SavedBizQuery) => void;
  onSavePanoramaFavorites: (next: SavedPanoramaFavorite[]) => void;
  onApplyPanoramaFavorite: (item: SavedPanoramaFavorite) => void;
  onClose: () => void;
}

const DOC_TYPES: Array<[SapDocPanoramaType, string]> = [
  ['PO', 'PO'],
  ['SO', 'SO'],
  ['MATDOC', '物料凭证'],
  ['FI', '会计凭证'],
];

const MAX_ROWS_OPTIONS: CustomSelectOption[] = [
  { value: '50', label: '50 行' },
  { value: '100', label: '100 行' },
  { value: '200', label: '200 行' },
  { value: '500', label: '500 行' },
];

function createEmptyQueryDraft(): {
  id: string | null;
  label: string;
  serverName: string;
  tableName: string;
  whereClause: string;
  sql: string;
  maxRows: number;
  note: string;
  pinned: boolean;
  joins?: SapJoinClauseInput[];
  selectedFields?: string[];
  filters?: SavedBizQueryFilterRule[];
  filterJoin?: 'AND' | 'OR';
} {
  return {
    id: null,
    label: '',
    serverName: '',
    tableName: '',
    whereClause: '',
    sql: '',
    maxRows: 100,
    note: '',
    pinned: false,
  };
}

function createEmptyPanoDraft(): {
  id: string | null;
  label: string;
  docType: SapDocPanoramaType;
  docNumber: string;
  companyCode: string;
  fiscalYear: string;
  serverName: string;
  note: string;
  pinned: boolean;
} {
  return {
    id: null,
    label: '',
    docType: 'PO',
    docNumber: '',
    companyCode: '',
    fiscalYear: '',
    serverName: '',
    note: '',
    pinned: false,
  };
}

export function BizFavoritesModal({
  initialTab,
  serverName,
  servers,
  queryFavorites,
  panoramaFavorites,
  currentQuery,
  currentPanorama,
  onSaveQueryFavorites,
  onApplyQueryFavorite,
  onSavePanoramaFavorites,
  onApplyPanoramaFavorite,
  onClose,
}: BizFavoritesModalProps) {
  const [tab, setTab] = useState<FavoritesTab>(initialTab);
  const [searchText, setSearchText] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'pinned' | 'server'>('all');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importJson, setImportJson] = useState('');

  const [queryDraft, setQueryDraft] = useState(createEmptyQueryDraft);
  const [panoDraft, setPanoDraft] = useState(createEmptyPanoDraft);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const envOptions = useMemo<CustomSelectOption[]>(() => {
    const allServers = Array.from(
      new Set([
        ...servers,
        serverName,
        queryDraft.serverName,
        panoDraft.serverName,
      ].map((s) => s.trim()).filter(Boolean)),
    );
    return [
      { value: '', label: '全部环境' },
      ...allServers.map((srv) => ({
        value: srv,
        label: srv,
        ...(srv === serverName ? { badge: '当前' } : {}),
      })),
    ];
  }, [panoDraft.serverName, queryDraft.serverName, serverName, servers]);

  const visibleQueries = useMemo(
    () => filterQueryFavorites(queryFavorites, { keyword: searchText, mode: filterMode, serverName }),
    [filterMode, queryFavorites, searchText, serverName],
  );

  const visiblePanoFavs = useMemo(
    () =>
      filterPanoramaFavorites(panoramaFavorites, {
        keyword: searchText,
        mode: filterMode,
        serverName,
      }),
    [filterMode, panoramaFavorites, searchText, serverName],
  );

  const selectQueryItem = (item: SavedBizQuery) => {
    setErrorMsg(null);
    setQueryDraft({
      id: item.id,
      label: item.label,
      serverName: item.serverName ?? '',
      tableName: item.tableName ?? '',
      whereClause: item.whereClause ?? '',
      sql: item.sql ?? '',
      maxRows: item.maxRows ?? 100,
      note: item.note ?? '',
      pinned: Boolean(item.pinned),
      joins: item.joins,
      selectedFields: item.selectedFields,
      filters: item.filters,
      filterJoin: item.filterJoin,
    });
  };

  const selectPanoItem = (item: SavedPanoramaFavorite) => {
    setErrorMsg(null);
    setPanoDraft({
      id: item.id,
      label: item.label,
      docType: item.docType,
      docNumber: item.docNumber,
      companyCode: item.companyCode ?? '',
      fiscalYear: item.fiscalYear ?? '',
      serverName: item.serverName ?? '',
      note: item.note ?? '',
      pinned: Boolean(item.pinned),
    });
  };

  const fillFromCurrent = () => {
    setErrorMsg(null);
    if (tab === 'data') {
      const tbl = currentQuery.tableName.trim().toUpperCase();
      const joinSuffix =
        currentQuery.joins.length > 0 ? `+${currentQuery.joins.map((j) => j.tableName).join('+')}` : '';
      setQueryDraft({
        id: null,
        label: currentQuery.sql.trim()
          ? `${tbl || 'SQL'} 自定义查询`
          : tbl
            ? `${tbl}${joinSuffix} 查询`
            : '新建查询收藏',
        serverName,
        tableName: tbl,
        whereClause: currentQuery.whereClause,
        sql: currentQuery.sql,
        maxRows: currentQuery.maxRows || 100,
        note: '',
        pinned: false,
        joins: currentQuery.joins.length > 0 ? currentQuery.joins : undefined,
        selectedFields: currentQuery.selectedFields.length > 0 ? currentQuery.selectedFields : undefined,
        filters: currentQuery.filters.length > 0 ? currentQuery.filters : undefined,
        filterJoin: currentQuery.filters.length > 0 ? currentQuery.filterJoin : undefined,
      });
    } else {
      const doc = currentPanorama.docNumber.trim().toUpperCase();
      setPanoDraft({
        id: null,
        label: doc ? `${currentPanorama.docType} ${doc}` : '新建单据收藏',
        docType: currentPanorama.docType,
        docNumber: doc,
        companyCode: currentPanorama.companyCode,
        fiscalYear: currentPanorama.fiscalYear,
        serverName,
        note: '',
        pinned: false,
      });
    }
  };

  const buildQueryRecord = (): SavedBizQuery | null => {
    const label = queryDraft.label.trim();
    const tbl = queryDraft.tableName.trim().toUpperCase();
    const sql = queryDraft.sql.trim();
    if (!label) {
      setErrorMsg('请输入收藏名称');
      return null;
    }
    if (!tbl && !sql) {
      setErrorMsg('请填写主表名或自定义 SQL');
      return null;
    }
    return {
      id: queryDraft.id ?? `fav-q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label,
      ...(tbl ? { tableName: tbl } : {}),
      ...(queryDraft.serverName.trim() ? { serverName: queryDraft.serverName.trim() } : {}),
      ...(queryDraft.whereClause.trim() ? { whereClause: queryDraft.whereClause.trim() } : {}),
      ...(sql ? { sql } : {}),
      maxRows: queryDraft.maxRows || 100,
      ...(queryDraft.joins?.length ? { joins: queryDraft.joins } : {}),
      ...(queryDraft.selectedFields?.length ? { selectedFields: queryDraft.selectedFields } : {}),
      ...(queryDraft.filters?.length ? { filters: queryDraft.filters, filterJoin: queryDraft.filterJoin ?? 'AND' } : {}),
      ...(queryDraft.note.trim() ? { note: queryDraft.note.trim() } : {}),
      pinned: queryDraft.pinned,
      updatedAt: new Date().toISOString(),
    };
  };

  const buildPanoRecord = (): SavedPanoramaFavorite | null => {
    const docNumber = panoDraft.docNumber.trim().toUpperCase();
    if (!docNumber) {
      setErrorMsg('请输入单据编号');
      return null;
    }
    const label = panoDraft.label.trim() || `${panoDraft.docType} ${docNumber}`;
    return {
      id: panoDraft.id ?? `fav-p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label,
      docType: panoDraft.docType,
      docNumber,
      ...(panoDraft.companyCode.trim() ? { companyCode: panoDraft.companyCode.trim().toUpperCase() } : {}),
      ...(panoDraft.fiscalYear.trim() ? { fiscalYear: panoDraft.fiscalYear.trim() } : {}),
      ...(panoDraft.serverName.trim() ? { serverName: panoDraft.serverName.trim() } : {}),
      ...(panoDraft.note.trim() ? { note: panoDraft.note.trim() } : {}),
      pinned: panoDraft.pinned,
      updatedAt: new Date().toISOString(),
    };
  };

  const handleSave = (runAfter: boolean) => {
    setErrorMsg(null);
    if (tab === 'data') {
      const rec = buildQueryRecord();
      if (!rec) return;
      const next = upsertFavoriteItem(queryFavorites, rec);
      onSaveQueryFavorites(next);
      selectQueryItem(rec);
      setFeedback(`已保存 ${rec.label}`);
      if (runAfter) {
        onApplyQueryFavorite(rec);
        onClose();
      }
    } else {
      const rec = buildPanoRecord();
      if (!rec) return;
      const next = upsertFavoriteItem(panoramaFavorites, rec);
      onSavePanoramaFavorites(next);
      selectPanoItem(rec);
      setFeedback(`已保存 ${rec.label}`);
      if (runAfter) {
        onApplyPanoramaFavorite(rec);
        onClose();
      }
    }
  };

  const handleRestoreDefaults = () => {
    if (tab === 'data') {
      const merged = sortFavoritesByPin([
        ...queryFavorites,
        ...DEFAULT_STARTER_QUERIES.filter((d) => !queryFavorites.some((s) => s.id === d.id)),
      ]);
      onSaveQueryFavorites(merged);
      setFeedback('已补齐默认表查询收藏');
    } else {
      const merged = sortFavoritesByPin([
        ...panoramaFavorites,
        ...DEFAULT_SAMPLE_PANORAMA_FAVORITES.filter(
          (d) => !panoramaFavorites.some((s) => s.docType === d.docType && s.docNumber === d.docNumber),
        ),
      ]);
      onSavePanoramaFavorites(merged);
      setFeedback('已导入 Client 100 示例单据');
    }
  };

  const handleExportJson = () => {
    const payload = tab === 'data' ? queryFavorites : panoramaFavorites;
    const text = JSON.stringify(payload, null, 2);
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(text);
    }
    setFeedback(`已复制 ${payload.length} 条收藏 JSON`);
  };

  const handleImportJson = () => {
    setErrorMsg(null);
    try {
      const parsed = JSON.parse(importJson);
      if (!Array.isArray(parsed)) throw new Error('JSON 需为数组');
      if (tab === 'data') {
        const items: SavedBizQuery[] = [];
        for (const row of parsed) {
          if (!row || typeof row !== 'object') continue;
          const r = row as Record<string, unknown>;
          const label = String(r.label ?? '').trim();
          const tbl = String(r.tableName ?? '').trim().toUpperCase();
          const sql = String(r.sql ?? '').trim();
          if (!label || (!tbl && !sql)) continue;
          items.push({
            id: String(r.id || `imp-q-${Date.now()}-${items.length}`),
            label,
            ...(tbl ? { tableName: tbl } : {}),
            ...(sql ? { sql } : {}),
            ...(r.whereClause ? { whereClause: String(r.whereClause) } : {}),
            ...(r.serverName ? { serverName: String(r.serverName) } : {}),
            ...(r.note ? { note: String(r.note) } : {}),
            maxRows: Number(r.maxRows) > 0 ? Number(r.maxRows) : 100,
            pinned: Boolean(r.pinned),
          });
        }
        onSaveQueryFavorites(sortFavoritesByPin([...items, ...queryFavorites]));
        setFeedback(`已导入 ${items.length} 条查询收藏`);
      } else {
        const items: SavedPanoramaFavorite[] = [];
        for (const row of parsed) {
          if (!row || typeof row !== 'object') continue;
          const r = row as Record<string, unknown>;
          const docNumber = String(r.docNumber ?? '').trim().toUpperCase();
          const docTypeRaw = String(r.docType ?? 'PO').toUpperCase();
          const docType: SapDocPanoramaType =
            docTypeRaw === 'SO' || docTypeRaw === 'MATDOC' || docTypeRaw === 'FI' ? docTypeRaw : 'PO';
          if (!docNumber) continue;
          items.push({
            id: String(r.id || `imp-p-${Date.now()}-${items.length}`),
            label: String(r.label ?? '').trim() || `${docType} ${docNumber}`,
            docType,
            docNumber,
            ...(r.companyCode ? { companyCode: String(r.companyCode).toUpperCase() } : {}),
            ...(r.fiscalYear ? { fiscalYear: String(r.fiscalYear) } : {}),
            ...(r.serverName ? { serverName: String(r.serverName) } : {}),
            ...(r.note ? { note: String(r.note) } : {}),
            pinned: Boolean(r.pinned),
          });
        }
        onSavePanoramaFavorites(sortFavoritesByPin([...items, ...panoramaFavorites]));
        setFeedback(`已导入 ${items.length} 条单据收藏`);
      }
      setImportOpen(false);
      setImportJson('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="abap-conn-modal-backdrop" onMouseDown={onClose}>
      <div
        className="abap-conn-modal"
        style={{ width: 'min(900px, calc(100vw - 32px))', maxHeight: '90vh', overflow: 'visible' }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <strong style={{ fontSize: 14 }}>收藏夹</strong>
            <div className="abap-diff-segmented">
              <button
                type="button"
                className={`abap-diff-seg-btn ${tab === 'data' ? 'active' : ''}`}
                onClick={() => {
                  setTab('data');
                  setErrorMsg(null);
                  setFeedback(null);
                }}
              >
                数据查询 ({queryFavorites.length})
              </button>
              <button
                type="button"
                className={`abap-diff-seg-btn ${tab === 'panorama' ? 'active' : ''}`}
                onClick={() => {
                  setTab('panorama');
                  setErrorMsg(null);
                  setFeedback(null);
                }}
              >
                单据全景 ({panoramaFavorites.length})
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <button type="button" className="abap-diff-btn sm" onClick={handleExportJson}>
              导出
            </button>
            <button type="button" className="abap-diff-btn sm" onClick={() => setImportOpen((v) => !v)}>
              导入
            </button>
            <button type="button" className="abap-diff-btn sm ghost" onClick={handleRestoreDefaults}>
              {tab === 'data' ? '恢复默认' : '导入示例'}
            </button>
            <button type="button" className="abap-diff-btn sm ghost" onClick={onClose}>
              ✕
            </button>
          </div>
        </div>

        {importOpen && (
          <div
            style={{
              padding: 8,
              borderRadius: 6,
              border: '1px solid var(--abap-border)',
              background: 'var(--abap-surface-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <textarea
              rows={3}
              style={{
                width: '100%',
                fontFamily: 'var(--abap-mono)',
                fontSize: 11,
                padding: 6,
                borderRadius: 5,
                border: '1px solid var(--abap-border)',
                background: 'var(--abap-surface)',
                color: 'var(--abap-text)',
              }}
              placeholder="粘贴 JSON 数组"
              value={importJson}
              onChange={(e) => setImportJson(e.target.value)}
            />
            <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
              <button type="button" className="abap-diff-btn sm primary" onClick={handleImportJson}>
                确定导入
              </button>
              <button type="button" className="abap-diff-btn sm ghost" onClick={() => setImportOpen(false)}>
                取消
              </button>
            </div>
          </div>
        )}

        {feedback && <div style={{ fontSize: 11.5, color: 'var(--abap-accent)' }}>{feedback}</div>}
        {errorMsg && <div className="abap-diff-error">{errorMsg}</div>}

        <div className="abap-fav-modal-grid">
          {/* Left: Search, Filter & List */}
          <div className="abap-fav-modal-pane">
            <div style={{ display: 'flex', gap: 5, minWidth: 0 }}>
              <input
                type="text"
                className="abap-diff-search"
                style={{ flex: 1, minWidth: 0, padding: '0 9px' }}
                placeholder={tab === 'data' ? '搜索名称、表名、条件...' : '搜索名称、单号、公司...'}
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
              />
              <button
                type="button"
                className="abap-diff-btn sm"
                style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
                onClick={() => {
                  setErrorMsg(null);
                  if (tab === 'data') setQueryDraft(createEmptyQueryDraft());
                  else setPanoDraft(createEmptyPanoDraft());
                }}
              >
                + 新建
              </button>
              <button
                type="button"
                className="abap-diff-btn sm"
                style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
                onClick={fillFromCurrent}
              >
                从当前
              </button>
            </div>

            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {(
                [
                  ['all', '全部'],
                  ['pinned', '置顶'],
                  ['server', serverName],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  className={`abap-diff-btn sm ${filterMode === m ? 'active' : 'ghost'}`}
                  style={{ height: 22, padding: '0 8px', fontSize: 10.5, whiteSpace: 'nowrap' }}
                  onClick={() => setFilterMode(m)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div style={{ flex: 1, maxHeight: 330, minHeight: 200, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6, paddingRight: 2 }}>
              {tab === 'data' ? (
                visibleQueries.length === 0 ? (
                  <div style={{ fontSize: 11.5, color: 'var(--abap-text-3)', padding: 12 }}>暂无匹配收藏</div>
                ) : (
                  visibleQueries.map((item) => {
                    const isAct = queryDraft.id === item.id;
                    const joinStr = item.joins?.length
                      ? ` + ${item.joins.map((j) => j.tableName).join('+')}`
                      : '';
                    return (
                      <div
                        key={item.id}
                        onClick={() => selectQueryItem(item)}
                        style={{
                          padding: '7px 9px',
                          borderRadius: 6,
                          border: `1px solid ${isAct ? 'var(--abap-accent)' : 'var(--abap-border)'}`,
                          background: isAct ? 'var(--abap-accent-soft, rgba(59,130,246,0.08))' : 'var(--abap-surface)',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 3,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                          <button
                            type="button"
                            className="abap-diff-btn sm ghost"
                            style={{ padding: '0 2px', height: 18, fontSize: 11, flexShrink: 0 }}
                            onClick={(e) => {
                              e.stopPropagation();
                              onSaveQueryFavorites(
                                sortFavoritesByPin(
                                  queryFavorites.map((q) => (q.id === item.id ? { ...q, pinned: !q.pinned } : q)),
                                ),
                              );
                            }}
                          >
                            {item.pinned ? '★' : '☆'}
                          </button>
                          <span className="abap-diff-type-chip" style={{ flexShrink: 0 }}>
                            {item.tableName || 'SQL'}
                          </span>
                          <strong
                            style={{
                              flex: 1,
                              minWidth: 0,
                              fontSize: 12,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                            title={item.label}
                          >
                            {item.label}
                          </strong>
                          <button
                            type="button"
                            className="abap-diff-btn sm"
                            style={{ height: 22, padding: '0 7px', fontSize: 10.5, whiteSpace: 'nowrap', flexShrink: 0 }}
                            onClick={(e) => {
                              e.stopPropagation();
                              onApplyQueryFavorite(item);
                              onClose();
                            }}
                          >
                            查询
                          </button>
                          <button
                            type="button"
                            className="abap-diff-btn sm ghost"
                            style={{ color: 'var(--abap-err)', padding: '0 5px', height: 22, flexShrink: 0 }}
                            onClick={(e) => {
                              e.stopPropagation();
                              onSaveQueryFavorites(deleteFavoriteItem(queryFavorites, item.id));
                              if (queryDraft.id === item.id) setQueryDraft(createEmptyQueryDraft());
                            }}
                          >
                            ✕
                          </button>
                        </div>

                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            paddingLeft: 22,
                            minWidth: 0,
                          }}
                        >
                          <span
                            style={{
                              flex: 1,
                              minWidth: 0,
                              fontSize: 10.5,
                              color: 'var(--abap-text-3)',
                              fontFamily: 'var(--abap-mono)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {item.tableName ? `${item.tableName}${joinStr}` : 'SQL'}
                            {item.whereClause ? ` · ${item.whereClause}` : ''}
                          </span>
                          {item.serverName && (
                            <span className="abap-tr-pill muted" style={{ fontSize: 9.5 }}>
                              {item.serverName}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })
                )
              ) : visiblePanoFavs.length === 0 ? (
                <div style={{ fontSize: 11.5, color: 'var(--abap-text-3)', padding: 12 }}>暂无单据收藏</div>
              ) : (
                visiblePanoFavs.map((item) => {
                  const isAct = panoDraft.id === item.id;
                  return (
                    <div
                      key={item.id}
                      onClick={() => selectPanoItem(item)}
                      style={{
                        padding: '7px 9px',
                        borderRadius: 6,
                        border: `1px solid ${isAct ? 'var(--abap-accent)' : 'var(--abap-border)'}`,
                        background: isAct ? 'var(--abap-accent-soft, rgba(59,130,246,0.08))' : 'var(--abap-surface)',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 3,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                        <button
                          type="button"
                          className="abap-diff-btn sm ghost"
                          style={{ padding: '0 2px', height: 18, fontSize: 11, flexShrink: 0 }}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSavePanoramaFavorites(
                              sortFavoritesByPin(
                                panoramaFavorites.map((p) => (p.id === item.id ? { ...p, pinned: !p.pinned } : p)),
                              ),
                            );
                          }}
                        >
                          {item.pinned ? '★' : '☆'}
                        </button>
                        <span className="abap-diff-type-chip" style={{ flexShrink: 0 }}>
                          {item.docType}
                        </span>
                        <strong
                          style={{
                            flex: 1,
                            minWidth: 0,
                            fontSize: 12,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                          title={item.label}
                        >
                          {item.label}
                        </strong>
                        <button
                          type="button"
                          className="abap-diff-btn sm"
                          style={{ height: 22, padding: '0 7px', fontSize: 10.5, whiteSpace: 'nowrap', flexShrink: 0 }}
                          onClick={(e) => {
                            e.stopPropagation();
                            onApplyPanoramaFavorite(item);
                            onClose();
                          }}
                        >
                          诊断
                        </button>
                        <button
                          type="button"
                          className="abap-diff-btn sm ghost"
                          style={{ color: 'var(--abap-err)', padding: '0 5px', height: 22, flexShrink: 0 }}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSavePanoramaFavorites(deleteFavoriteItem(panoramaFavorites, item.id));
                            if (panoDraft.id === item.id) setPanoDraft(createEmptyPanoDraft());
                          }}
                        >
                          ✕
                        </button>
                      </div>

                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          paddingLeft: 22,
                          minWidth: 0,
                        }}
                      >
                        <span
                          style={{
                            flex: 1,
                            minWidth: 0,
                            fontSize: 10.5,
                            color: 'var(--abap-text-3)',
                            fontFamily: 'var(--abap-mono)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {item.docNumber}
                          {item.companyCode ? ` · ${item.companyCode}` : ''}
                          {item.fiscalYear ? ` · ${item.fiscalYear}` : ''}
                        </span>
                        {item.serverName && (
                          <span className="abap-tr-pill muted" style={{ fontSize: 9.5 }}>
                            {item.serverName}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Create / Edit Form */}
          <div className="abap-fav-modal-pane form">
            {tab === 'data' ? (
              <>
                <div className="abap-conn-form-grid">
                  <label className="abap-conn-field" style={{ gridColumn: '1 / -1' }}>
                    <span>名称 *</span>
                    <input
                      type="text"
                      className="abap-diff-search"
                      style={{ padding: '0 9px' }}
                      placeholder="例如：EKKO 采购抬头"
                      value={queryDraft.label}
                      onChange={(e) => setQueryDraft({ ...queryDraft, label: e.target.value })}
                    />
                  </label>
                  <label className="abap-conn-field">
                    <span>主表名</span>
                    <input
                      type="text"
                      className="abap-diff-search"
                      style={{ fontFamily: 'var(--abap-mono)', padding: '0 9px' }}
                      placeholder="EKKO / MARA / Z*"
                      value={queryDraft.tableName}
                      onChange={(e) => setQueryDraft({ ...queryDraft, tableName: e.target.value.toUpperCase() })}
                    />
                  </label>
                  <div className="abap-conn-field">
                    <span>返回行数</span>
                    <CustomSelect
                      fullWidth
                      menuMinWidth={140}
                      options={MAX_ROWS_OPTIONS}
                      value={String(queryDraft.maxRows)}
                      onChange={(val) => setQueryDraft({ ...queryDraft, maxRows: Number(val) || 100 })}
                    />
                  </div>
                  <div className="abap-conn-field">
                    <span>适用环境</span>
                    <CustomSelect
                      fullWidth
                      menuMinWidth={200}
                      options={envOptions}
                      value={queryDraft.serverName}
                      onChange={(val) => setQueryDraft({ ...queryDraft, serverName: val })}
                    />
                  </div>
                  <label
                    className="abap-conn-field"
                    style={{ justifyContent: 'flex-end', flexDirection: 'row', alignItems: 'center', gap: 6, cursor: 'pointer', paddingTop: 14 }}
                  >
                    <input
                      type="checkbox"
                      checked={queryDraft.pinned}
                      onChange={(e) => setQueryDraft({ ...queryDraft, pinned: e.target.checked })}
                    />
                    <span>置顶到收藏栏</span>
                  </label>
                </div>

                <label className="abap-conn-field">
                  <span>WHERE 条件</span>
                  <input
                    type="text"
                    className="abap-diff-search"
                    style={{ fontFamily: 'var(--abap-mono)', padding: '0 9px' }}
                    placeholder="如 BUKRS = '1000'"
                    value={queryDraft.whereClause}
                    onChange={(e) => setQueryDraft({ ...queryDraft, whereClause: e.target.value })}
                  />
                </label>

                <label className="abap-conn-field">
                  <span>自定义 SQL</span>
                  <textarea
                    rows={3}
                    style={{
                      width: '100%',
                      fontFamily: 'var(--abap-mono)',
                      fontSize: 11.5,
                      padding: 7,
                      borderRadius: 6,
                      border: '1px solid var(--abap-border)',
                      background: 'var(--abap-surface)',
                      color: 'var(--abap-text)',
                      resize: 'vertical',
                    }}
                    placeholder="SELECT ... FROM ... WHERE ..."
                    value={queryDraft.sql}
                    onChange={(e) => setQueryDraft({ ...queryDraft, sql: e.target.value })}
                  />
                </label>

                {(queryDraft.joins?.length || queryDraft.filters?.length) ? (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11, color: 'var(--abap-text-2)' }}>
                    <span>
                      已包含 {queryDraft.joins?.length ?? 0} 个联查表 · {queryDraft.filters?.length ?? 0} 条可视化筛选
                    </span>
                    <button
                      type="button"
                      className="abap-diff-btn sm ghost"
                      onClick={() =>
                        setQueryDraft({ ...queryDraft, joins: undefined, filters: undefined, selectedFields: undefined })
                      }
                    >
                      清除结构化配置
                    </button>
                  </div>
                ) : null}

                <label className="abap-conn-field">
                  <span>备注</span>
                  <input
                    type="text"
                    className="abap-diff-search"
                    style={{ padding: '0 9px' }}
                    value={queryDraft.note}
                    onChange={(e) => setQueryDraft({ ...queryDraft, note: e.target.value })}
                  />
                </label>
              </>
            ) : (
              <>
                <div className="abap-conn-form-grid">
                  <label className="abap-conn-field" style={{ gridColumn: '1 / -1' }}>
                    <span>名称 *</span>
                    <input
                      type="text"
                      className="abap-diff-search"
                      style={{ padding: '0 9px' }}
                      placeholder="例如：PO 4500155753 收货发票"
                      value={panoDraft.label}
                      onChange={(e) => setPanoDraft({ ...panoDraft, label: e.target.value })}
                    />
                  </label>

                  <div className="abap-conn-field" style={{ gridColumn: '1 / -1' }}>
                    <span>单据类型</span>
                    <div className="abap-diff-segmented" style={{ width: 'fit-content' }}>
                      {DOC_TYPES.map(([dt, text]) => (
                        <button
                          key={dt}
                          type="button"
                          className={`abap-diff-seg-btn ${panoDraft.docType === dt ? 'active' : ''}`}
                          onClick={() => setPanoDraft({ ...panoDraft, docType: dt })}
                        >
                          {text}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="abap-conn-field">
                    <span>单据编号 *</span>
                    <input
                      type="text"
                      className="abap-diff-search"
                      style={{ fontFamily: 'var(--abap-mono)', padding: '0 9px' }}
                      placeholder="单据号"
                      value={panoDraft.docNumber}
                      onChange={(e) => setPanoDraft({ ...panoDraft, docNumber: e.target.value.toUpperCase() })}
                    />
                  </label>

                  <div className="abap-conn-field">
                    <span>适用环境</span>
                    <CustomSelect
                      fullWidth
                      menuMinWidth={200}
                      options={envOptions}
                      value={panoDraft.serverName}
                      onChange={(val) => setPanoDraft({ ...panoDraft, serverName: val })}
                    />
                  </div>

                  <label className="abap-conn-field">
                    <span>公司代码</span>
                    <input
                      type="text"
                      className="abap-diff-search"
                      style={{ fontFamily: 'var(--abap-mono)', padding: '0 9px' }}
                      placeholder="可选"
                      value={panoDraft.companyCode}
                      onChange={(e) => setPanoDraft({ ...panoDraft, companyCode: e.target.value.toUpperCase() })}
                    />
                  </label>

                  <label className="abap-conn-field">
                    <span>会计年度</span>
                    <input
                      type="text"
                      className="abap-diff-search"
                      style={{ fontFamily: 'var(--abap-mono)', padding: '0 9px' }}
                      placeholder="可选"
                      value={panoDraft.fiscalYear}
                      onChange={(e) => setPanoDraft({ ...panoDraft, fiscalYear: e.target.value })}
                    />
                  </label>
                </div>

                <label
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}
                >
                  <input
                    type="checkbox"
                    checked={panoDraft.pinned}
                    onChange={(e) => setPanoDraft({ ...panoDraft, pinned: e.target.checked })}
                  />
                  <span>置顶到收藏栏</span>
                </label>

                <label className="abap-conn-field">
                  <span>备注</span>
                  <input
                    type="text"
                    className="abap-diff-search"
                    style={{ padding: '0 9px' }}
                    value={panoDraft.note}
                    onChange={(e) => setPanoDraft({ ...panoDraft, note: e.target.value })}
                  />
                </label>
              </>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, marginTop: 'auto', paddingTop: 6 }}>
              {(tab === 'data' ? queryDraft.id : panoDraft.id) && (
                <button
                  type="button"
                  className="abap-diff-btn sm ghost"
                  onClick={() => {
                    if (tab === 'data') setQueryDraft(createEmptyQueryDraft());
                    else setPanoDraft(createEmptyPanoDraft());
                  }}
                >
                  重置
                </button>
              )}
              <button type="button" className="abap-diff-btn sm" onClick={() => handleSave(false)}>
                {(tab === 'data' ? queryDraft.id : panoDraft.id) ? '保存修改' : '保存收藏'}
              </button>
              <button type="button" className="abap-diff-btn sm primary" onClick={() => handleSave(true)}>
                {tab === 'data' ? '保存并查询' : '保存并诊断'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
