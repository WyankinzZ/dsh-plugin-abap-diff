import type { SavedBizQuery, SavedPanoramaFavorite } from '../shared/types.ts';
import { CLIENT_100_PANORAMA_PRESETS } from './biz-sample-data.ts';

export const SAVED_QUERIES_KEY = 'abap-diff:biz-saved-queries-v2';
export const LEGACY_SAVED_QUERIES_KEY = 'abap-diff:biz-saved-queries';
export const SAVED_PANORAMA_FAVS_KEY = 'abap-diff:biz-pano-favorites-v1';

export const DEFAULT_STARTER_QUERIES: SavedBizQuery[] = [
  { id: 'starter-t001', label: 'T001 公司代码', tableName: 'T001', maxRows: 50, pinned: true },
  {
    id: 'starter-mara',
    label: 'MARA 物料主数据',
    tableName: 'MARA',
    filters: [{ field: 'LVORM', op: 'empty', value: '' }],
    maxRows: 50,
    pinned: true,
  },
  { id: 'starter-ekko', label: 'EKKO 采购订单', tableName: 'EKKO', maxRows: 50 },
  { id: 'starter-mseg', label: 'MSEG 物料凭证', tableName: 'MSEG', maxRows: 50 },
  {
    id: 'starter-ztab',
    label: 'Z自定义表清单',
    tableName: 'DD02T',
    sql: "SELECT tabname, ddtext FROM dd02t WHERE tabname LIKE 'Z%' AND ddlanguage = @sy-langu AND as4local = 'A'",
    maxRows: 100,
  },
];

export const DEFAULT_SAMPLE_PANORAMA_FAVORITES: SavedPanoramaFavorite[] = CLIENT_100_PANORAMA_PRESETS.map(
  (item) => ({
    id: `sample-${item.id}`,
    label: item.label,
    docType: item.docType,
    docNumber: item.docNumber,
    ...(item.companyCode ? { companyCode: item.companyCode } : {}),
    ...(item.fiscalYear ? { fiscalYear: item.fiscalYear } : {}),
    serverName: 'abap-adt-cspc-100',
    note: item.hint,
  }),
);

export function sortFavoritesByPin<T extends { pinned?: boolean }>(list: T[]): T[] {
  return [...list].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
}

export function isFavoriteVisibleForServer(
  favServer: string | undefined,
  activeServer: string,
): boolean {
  const scope = (favServer ?? '').trim();
  if (!scope || scope === '*') return true;
  if (!activeServer) return true;
  return scope === activeServer;
}

export function filterQueryFavorites(
  list: SavedBizQuery[],
  opts: { keyword?: string; mode?: 'all' | 'pinned' | 'server'; serverName?: string } = {},
): SavedBizQuery[] {
  const q = (opts.keyword ?? '').trim().toLowerCase();
  const mode = opts.mode ?? 'all';
  return sortFavoritesByPin(list).filter((item) => {
    if (mode === 'pinned' && !item.pinned) return false;
    if (mode === 'server' && opts.serverName && item.serverName !== opts.serverName) return false;
    if (!q) return true;
    const joinsText = (item.joins ?? []).map((j) => j.tableName).join(' ').toLowerCase();
    return (
      item.label.toLowerCase().includes(q) ||
      (item.tableName ?? '').toLowerCase().includes(q) ||
      (item.whereClause ?? '').toLowerCase().includes(q) ||
      (item.sql ?? '').toLowerCase().includes(q) ||
      (item.note ?? '').toLowerCase().includes(q) ||
      (item.serverName ?? '').toLowerCase().includes(q) ||
      joinsText.includes(q)
    );
  });
}

export function filterPanoramaFavorites(
  list: SavedPanoramaFavorite[],
  opts: { keyword?: string; mode?: 'all' | 'pinned' | 'server'; serverName?: string } = {},
): SavedPanoramaFavorite[] {
  const q = (opts.keyword ?? '').trim().toLowerCase();
  const mode = opts.mode ?? 'all';
  return sortFavoritesByPin(list).filter((item) => {
    if (mode === 'pinned' && !item.pinned) return false;
    if (mode === 'server' && opts.serverName && item.serverName !== opts.serverName) return false;
    if (!q) return true;
    return (
      item.label.toLowerCase().includes(q) ||
      item.docNumber.toLowerCase().includes(q) ||
      item.docType.toLowerCase().includes(q) ||
      (item.companyCode ?? '').toLowerCase().includes(q) ||
      (item.fiscalYear ?? '').toLowerCase().includes(q) ||
      (item.note ?? '').toLowerCase().includes(q) ||
      (item.serverName ?? '').toLowerCase().includes(q)
    );
  });
}

export function upsertFavoriteItem<T extends { id: string; pinned?: boolean }>(
  list: T[],
  item: T,
): T[] {
  const idx = list.findIndex((x) => x.id === item.id);
  const next = idx >= 0 ? list.map((x, i) => (i === idx ? item : x)) : [item, ...list];
  return sortFavoritesByPin(next);
}

export function deleteFavoriteItem<T extends { id: string; pinned?: boolean }>(
  list: T[],
  id: string,
): T[] {
  return sortFavoritesByPin(list.filter((x) => x.id !== id));
}

export function readSavedQueries(): SavedBizQuery[] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(SAVED_QUERIES_KEY);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return sortFavoritesByPin(parsed);
      }
      const legacyRaw = window.localStorage.getItem(LEGACY_SAVED_QUERIES_KEY);
      let migrated: SavedBizQuery[] = [];
      if (legacyRaw) {
        const parsedLegacy = JSON.parse(legacyRaw);
        if (Array.isArray(parsedLegacy)) migrated = parsedLegacy;
      }
      const merged = sortFavoritesByPin([
        ...migrated,
        ...DEFAULT_STARTER_QUERIES.filter((d) => !migrated.some((m) => m.id === d.id || m.label === d.label)),
      ]);
      window.localStorage.setItem(SAVED_QUERIES_KEY, JSON.stringify(merged));
      return merged;
    }
  } catch {
    // ignore storage errors
  }
  return sortFavoritesByPin(DEFAULT_STARTER_QUERIES);
}

export function writeSavedQueries(list: SavedBizQuery[]): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SAVED_QUERIES_KEY, JSON.stringify(sortFavoritesByPin(list).slice(0, 80)));
    }
  } catch {
    // ignore storage errors
  }
}

export function readSavedPanoramaFavorites(): SavedPanoramaFavorite[] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(SAVED_PANORAMA_FAVS_KEY);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return sortFavoritesByPin(parsed);
      }
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

export function writeSavedPanoramaFavorites(list: SavedPanoramaFavorite[]): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(
        SAVED_PANORAMA_FAVS_KEY,
        JSON.stringify(sortFavoritesByPin(list).slice(0, 80)),
      );
    }
  } catch {
    // ignore storage errors
  }
}
