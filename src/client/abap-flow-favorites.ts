import type { SapSearchHit } from '../shared/types.ts';

export const FLOW_FAVORITES_STORAGE_KEY = 'abap-diff:flow-favorites-v1';

export interface SavedFlowFavorite {
  id: string;
  label: string;
  objectType: string;
  objectName: string;
  parent?: string;
  serverName?: string;
  pinned?: boolean;
  note?: string;
  updatedAt?: string;
}

export interface MergedSourceLineOrigin {
  file: string;
  originalLine: number;
}

export interface MergedAbapBundleResult {
  mergedSource: string;
  lineOrigins: MergedSourceLineOrigin[];
  includedFiles: string[];
}

export function sortFlowFavoritesByPin(list: SavedFlowFavorite[]): SavedFlowFavorite[] {
  return [...list].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
}

export function readFlowFavorites(): SavedFlowFavorite[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(FLOW_FAVORITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sortFlowFavoritesByPin(
      parsed.filter(
        (x): x is SavedFlowFavorite =>
          Boolean(x) &&
          typeof x.id === 'string' &&
          typeof x.objectName === 'string' &&
          typeof x.objectType === 'string',
      ),
    );
  } catch {
    return [];
  }
}

export function writeFlowFavorites(list: SavedFlowFavorite[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(FLOW_FAVORITES_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

export function upsertFlowFavorite(
  list: SavedFlowFavorite[],
  item: SavedFlowFavorite,
): SavedFlowFavorite[] {
  const stamped: SavedFlowFavorite = {
    ...item,
    objectType: item.objectType.trim().toUpperCase(),
    objectName: item.objectName.trim().toUpperCase(),
    label: item.label.trim() || item.objectName.trim().toUpperCase(),
    updatedAt: new Date().toISOString(),
  };
  const idx = list.findIndex(
    (x) =>
      x.id === stamped.id ||
      (x.objectType === stamped.objectType &&
        x.objectName === stamped.objectName &&
        (x.serverName ?? '') === (stamped.serverName ?? '')),
  );
  const next = idx >= 0 ? list.map((x, i) => (i === idx ? { ...x, ...stamped, id: x.id } : x)) : [stamped, ...list];
  return sortFlowFavoritesByPin(next);
}

export function deleteFlowFavorite(list: SavedFlowFavorite[], id: string): SavedFlowFavorite[] {
  return list.filter((x) => x.id !== id);
}

/**
 * Normalizes user search input so typing "ZMMC0019" or "ZFG_MES" automatically
 * fetches the main object along with its *_F01 / *_TOP / *_SEL includes or members.
 */
export function normalizeFlowSearchQuery(raw: string): string {
  const clean = String(raw ?? '').trim().toUpperCase();
  if (!clean) return '';
  if (clean.includes('*') || clean.includes('%')) return clean;
  return `${clean}*`;
}

export type IncludeRoleKind = 'logic' | 'sel' | 'top' | 'screen' | 'other';

export function classifyIncludeRole(includeName: string): { kind: IncludeRoleKind; label: string } {
  const up = String(includeName ?? '').trim().toUpperCase();
  if (/(?:_TOP|TOP\d*)$/.test(up) || /^L[A-Z0-9_]+TOP$/i.test(up)) {
    return { kind: 'top', label: '数据定义' };
  }
  if (/(?:_SEL|_S0\d|_SCR)$/.test(up)) {
    return { kind: 'sel', label: '选择屏幕' };
  }
  if (/(?:_O0\d|_I0\d|_PBO|_PAI)$/.test(up)) {
    return { kind: 'screen', label: 'PBO/PAI' };
  }
  if (/(?:_F\d+|_FRM|_FORM|_M\d+|_C\d+|_E\d+|_MAIN|_IMPL)$/.test(up) || /^L[A-Z0-9_]+F\d+$/i.test(up)) {
    return { kind: 'logic', label: '核心逻辑' };
  }
  return { kind: 'other', label: '包含程序' };
}

export function isLogicInclude(includeName: string): boolean {
  const up = String(includeName ?? '').trim().toUpperCase();
  if (!up || up.startsWith('<') || up === 'ICON') return false;
  // Standard SAP utility includes like RSALV*, RMM*, etc. are usually not custom logic
  if (!/^(?:Z|Y|LZ|LY|\/[A-Z0-9]+\/)/i.test(up)) return false;
  const role = classifyIncludeRole(up);
  return role.kind === 'logic' || role.kind === 'other';
}

const OBJECT_TYPE_RANK: Record<string, number> = {
  PROG: 1,
  FUGR: 2,
  CLAS: 3,
  FUNC: 4,
  INTF: 5,
  INCL: 6,
};

/**
 * Ranks SAP search hits so root objects (PROG / FUGR / CLAS / FUNC) and exact query matches
 * appear first, while child includes (_F01 / _SEL / _TOP) follow cleanly below.
 */
export function rankFlowSearchHits(hits: SapSearchHit[], rawQuery: string): SapSearchHit[] {
  const base = String(rawQuery ?? '').trim().toUpperCase().replace(/\*+/g, '');
  const codeHits = hits.filter((h) =>
    /^(PROG|FUGR|FUNC|CLAS|INTF|INCL)/i.test(String(h.objectType || '')),
  );
  const pool = codeHits.length > 0 ? codeHits : hits;

  return [...pool].sort((a, b) => {
    const na = String(a.objectName || '').toUpperCase();
    const nb = String(b.objectName || '').toUpperCase();
    const ta = String(a.objectType || '').toUpperCase();
    const tb = String(b.objectType || '').toUpperCase();

    const exactA = na === base ? 0 : 1;
    const exactB = nb === base ? 0 : 1;
    if (exactA !== exactB) return exactA - exactB;

    const ra = OBJECT_TYPE_RANK[ta] ?? 9;
    const rb = OBJECT_TYPE_RANK[tb] ?? 9;
    if (ra !== rb) return ra - rb;

    // Among includes, put logic includes (_F01) before _SEL and _TOP
    if (ta === 'INCL' && tb === 'INCL') {
      const roleRank = (name: string) => {
        const k = classifyIncludeRole(name).kind;
        return k === 'logic' ? 0 : k === 'other' ? 1 : k === 'sel' ? 2 : k === 'screen' ? 3 : 4;
      };
      const rka = roleRank(na);
      const rkb = roleRank(nb);
      if (rka !== rkb) return rka - rkb;
    }

    return na.localeCompare(nb);
  });
}

/**
 * Merges a main program (or Function Module) with its business INCLUDE sources so that
 * START-OF-SELECTION -> PERFORM calls resolve seamlessly across files while preserving
 * exact per-line file & line-number origin metadata for the synced source drawer.
 */
export function mergeAbapProgramBundle(
  mainName: string,
  mainSource: string,
  includeSources: Array<{ name: string; source: string }>,
): MergedAbapBundleResult {
  const outLines: string[] = [];
  const lineOrigins: MergedSourceLineOrigin[] = [];
  const includedFiles: string[] = [mainName];

  const appendBlock = (fileName: string, text: string, addSeparator: boolean) => {
    if (addSeparator) {
      outLines.push(`*=== [${fileName}] ===`);
      lineOrigins.push({ file: fileName, originalLine: 1 });
    }
    const lines = (text || '').split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      outLines.push(lines[i]);
      lineOrigins.push({ file: fileName, originalLine: i + 1 });
    }
  };

  appendBlock(mainName, mainSource, false);
  for (const inc of includeSources) {
    if (!inc.source || !inc.source.trim()) continue;
    includedFiles.push(inc.name);
    appendBlock(inc.name, inc.source, true);
  }

  return {
    mergedSource: outLines.join('\n'),
    lineOrigins,
    includedFiles,
  };
}
