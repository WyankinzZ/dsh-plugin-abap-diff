import type { SapJoinClauseInput, SapTableColumnMeta } from '../shared/types.ts';

export interface ErTableTheme {
  color: string;
  soft: string;
  border: string;
}

export const ER_ALIAS_THEMES: ErTableTheme[] = [
  { color: '#2563eb', soft: 'rgba(37, 99, 235, 0.08)', border: 'rgba(37, 99, 235, 0.30)' },
  { color: '#059669', soft: 'rgba(5, 150, 105, 0.08)', border: 'rgba(5, 150, 105, 0.30)' },
  { color: '#d97706', soft: 'rgba(217, 119, 6, 0.08)', border: 'rgba(217, 119, 6, 0.30)' },
  { color: '#7c3aed', soft: 'rgba(124, 58, 237, 0.08)', border: 'rgba(124, 58, 237, 0.30)' },
  { color: '#db2777', soft: 'rgba(219, 39, 119, 0.08)', border: 'rgba(219, 39, 119, 0.30)' },
  { color: '#0891b2', soft: 'rgba(8, 145, 178, 0.08)', border: 'rgba(8, 145, 178, 0.30)' },
];

export function getErAliasTheme(alias: string): ErTableTheme {
  const num = Number.parseInt(alias.replace(/^T/i, ''), 10);
  if (!Number.isFinite(num) || num < 1) return ER_ALIAS_THEMES[0];
  return ER_ALIAS_THEMES[(num - 1) % ER_ALIAS_THEMES.length];
}

export interface ErLayoutNode {
  alias: string;
  tableName: string;
  parentAlias: string | null;
  depth: number;
  x: number;
  y: number;
  width: number;
  height: number;
  theme: ErTableTheme;
  join?: SapJoinClauseInput;
}

export interface ErLayoutEdge {
  id: string;
  fromAlias: string;
  toAlias: string;
  joinType: 'INNER' | 'LEFT';
  onSummary: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  midX: number;
  midY: number;
  pathD: string;
  color: string;
}

export interface ErCanvasLayout {
  nodes: ErLayoutNode[];
  edges: ErLayoutEdge[];
  canvasWidth: number;
  canvasHeight: number;
}

export const ER_NODE_WIDTH = 224;
export const ER_NODE_HEIGHT = 188;
export const ER_COL_GAP = 108;
export const ER_ROW_GAP = 20;
export const ER_PAD_X = 20;
export const ER_PAD_Y = 18;

/**
 * Computes a clean non-overlapping Star/Tree ER graph layout from T1 + joins.
 * Automatically adapts node height & vertical spacing to the subtree leaf count
 * so 2-3 stacked branches display in full without vertical clipping.
 */
export function computeErCanvasLayout(
  baseTable: string,
  joins: SapJoinClauseInput[],
): ErCanvasLayout {
  const rootTable = (baseTable || '').trim().toUpperCase() || 'T1';
  const validAliases = new Set<string>(['T1', ...joins.map((j) => j.alias)]);

  const childrenMap = new Map<string, SapJoinClauseInput[]>();
  const addChild = (parent: string, j: SapJoinClauseInput) => {
    const arr = childrenMap.get(parent) ?? [];
    arr.push(j);
    childrenMap.set(parent, arr);
  };

  // Resolve parent alias safely (avoiding self/cycle references)
  const resolvedParent = new Map<string, string>();
  const seen = new Set<string>(['T1']);
  for (const j of joins) {
    const cand = j.onPairs[0]?.leftAlias?.trim().toUpperCase() || 'T1';
    const parent = cand !== j.alias && validAliases.has(cand) && seen.has(cand) ? cand : 'T1';
    resolvedParent.set(j.alias, parent);
    addChild(parent, j);
    seen.add(j.alias);
  }

  // Count leaf slots per subtree for vertical centering
  const leafCount = new Map<string, number>();
  const measureLeaves = (alias: string): number => {
    const kids = childrenMap.get(alias) ?? [];
    if (kids.length === 0) {
      leafCount.set(alias, 1);
      return 1;
    }
    let sum = 0;
    for (const k of kids) sum += measureLeaves(k.alias);
    const total = Math.max(1, sum);
    leafCount.set(alias, total);
    return total;
  };
  const totalLeaves = measureLeaves('T1');

  // Adaptive vertical density based on branch count
  const nodeHeight = totalLeaves <= 1 ? 184 : totalLeaves === 2 ? 150 : 122;
  const rowGap = totalLeaves <= 1 ? 18 : totalLeaves === 2 ? 14 : 12;
  const padY = totalLeaves <= 1 ? 16 : 12;

  const nodes: ErLayoutNode[] = [];
  const nodeByAlias = new Map<string, ErLayoutNode>();
  const slotStep = nodeHeight + rowGap;

  const placeNode = (
    alias: string,
    tableName: string,
    parentAlias: string | null,
    depth: number,
    slotStart: number,
    join?: SapJoinClauseInput,
  ) => {
    const span = leafCount.get(alias) ?? 1;
    const centerSlot = slotStart + (span - 1) / 2;
    const x = ER_PAD_X + depth * (ER_NODE_WIDTH + ER_COL_GAP);
    const y = padY + Math.round(centerSlot * slotStep);
    const node: ErLayoutNode = {
      alias,
      tableName: tableName.trim().toUpperCase() || alias,
      parentAlias,
      depth,
      x,
      y,
      width: ER_NODE_WIDTH,
      height: nodeHeight,
      theme: getErAliasTheme(alias),
      ...(join ? { join } : {}),
    };
    nodes.push(node);
    nodeByAlias.set(alias, node);

    const kids = childrenMap.get(alias) ?? [];
    let cursor = slotStart;
    for (const k of kids) {
      const kSpan = leafCount.get(k.alias) ?? 1;
      placeNode(k.alias, k.tableName, alias, depth + 1, cursor, k);
      cursor += kSpan;
    }
  };

  placeNode('T1', rootTable, null, 0, 0);

  const edges: ErLayoutEdge[] = [];
  for (const j of joins) {
    const parentAlias = resolvedParent.get(j.alias) ?? 'T1';
    const src = nodeByAlias.get(parentAlias);
    const dst = nodeByAlias.get(j.alias);
    if (!src || !dst) continue;

    const fromX = src.x + src.width;
    const fromY = src.y + Math.round(src.height * 0.36);
    const toX = dst.x;
    const toY = dst.y + Math.round(dst.height * 0.36);
    const ctrlOffset = Math.max(36, Math.round((toX - fromX) * 0.48));
    const pathD = `M ${fromX} ${fromY} C ${fromX + ctrlOffset} ${fromY}, ${toX - ctrlOffset} ${toY}, ${toX} ${toY}`;
    const midX = Math.round((fromX + toX) / 2);
    const midY = Math.round((fromY + toY) / 2);
    const onFields = j.onPairs
      .filter((p) => p.leftField || p.rightField)
      .map((p) => (p.leftField === p.rightField ? p.leftField : `${p.leftField}=${p.rightField}`));
    const onSummary = onFields.length > 0 ? onFields.slice(0, 2).join('+') + (onFields.length > 2 ? '…' : '') : '未配置';

    edges.push({
      id: `${parentAlias}->${j.alias}`,
      fromAlias: parentAlias,
      toAlias: j.alias,
      joinType: j.joinType,
      onSummary,
      fromX,
      fromY,
      toX,
      toY,
      midX,
      midY,
      pathD,
      color: dst.theme.color,
    });
  }

  const maxRight = nodes.reduce((m, n) => Math.max(m, n.x + n.width), 0);
  const maxBottom = nodes.reduce((m, n) => Math.max(m, n.y + n.height), 0);
  return {
    nodes,
    edges,
    canvasWidth: Math.max(520, maxRight + ER_PAD_X + 20),
    canvasHeight: Math.max(nodeHeight + padY * 2, maxBottom + padY),
  };
}

export interface TableColumnGroup {
  key: string;
  alias: string;
  tableName: string;
  colSpan: number;
  theme: ErTableTheme;
  join?: SapJoinClauseInput;
}

/**
 * Consecutively groups query result columns by source table alias
 * for Excel / Airtable-style dual-row grouped table headers.
 */
export function groupQueryColumnsByAlias(
  columns: SapTableColumnMeta[],
  baseTable: string,
  joins: SapJoinClauseInput[],
): TableColumnGroup[] {
  const joinByAlias = new Map(joins.map((j) => [j.alias, j]));
  const groups: TableColumnGroup[] = [];
  for (const col of columns) {
    const alias = col.sourceAlias || 'T1';
    const join = joinByAlias.get(alias);
    const tbl = (col.sourceTable || join?.tableName || baseTable || alias).trim().toUpperCase();
    const last = groups[groups.length - 1];
    if (last && last.alias === alias && last.tableName === tbl) {
      last.colSpan += 1;
    } else {
      groups.push({
        key: `${alias}:${tbl}:${groups.length}`,
        alias,
        tableName: tbl,
        colSpan: 1,
        theme: getErAliasTheme(alias),
        ...(join ? { join } : {}),
      });
    }
  }
  return groups;
}
