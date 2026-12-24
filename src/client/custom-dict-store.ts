import type { CustomFieldDictEntry } from '../shared/types.ts';

const CUSTOM_DICT_KEY = 'abap-diff:biz-custom-dict-v1';

export const DEFAULT_CUSTOM_DICT_ENTRIES: CustomFieldDictEntry[] = [
  {
    id: 'dict-zmm-zstat',
    tableName: 'ZMM_LOG',
    fieldName: 'ZSTAT',
    fieldLabel: '接口处理状态',
    statusMap: {
      P: '待发送',
      S: '处理成功',
      E: '处理报错',
      R: '待重推',
      C: '已人工关闭',
    },
    note: '项目自建接口日志状态示例，可按实际 Z* 表修改或复制',
    updatedAt: '2026-12-24T00:00:00Z',
  },
  {
    id: 'dict-ekbe-bwart',
    tableName: 'EKBE',
    fieldName: 'BWART',
    fieldLabel: '移动类型',
    statusMap: {
      '101': '采购订单收货',
      '102': '收货冲销',
      '122': '退回供应商',
      '161': '退货采购订单收货',
      '201': '成本中心领料',
      '261': '生产工单发料',
      '311': '库内移库',
    },
    note: '常用采购/库存移动类型快捷译文',
    updatedAt: '2026-12-24T00:00:00Z',
  },
  {
    id: 'dict-mseg-bwart',
    tableName: 'MSEG',
    fieldName: 'BWART',
    fieldLabel: '移动类型',
    statusMap: {
      '101': '采购订单收货',
      '102': '收货冲销',
      '122': '退回供应商',
      '161': '退货采购订单收货',
      '201': '成本中心领料',
      '261': '生产工单发料',
      '262': '工单发料退回',
      '301': '工厂间一步移库',
      '311': '库内移库',
    },
    note: '物料凭证高频移动类型译文',
    updatedAt: '2026-12-24T00:00:00Z',
  },
];

export function readCustomDictEntries(): CustomFieldDictEntry[] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(CUSTOM_DICT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
      window.localStorage.setItem(CUSTOM_DICT_KEY, JSON.stringify(DEFAULT_CUSTOM_DICT_ENTRIES));
    }
  } catch {
    // ignore storage failures
  }
  return DEFAULT_CUSTOM_DICT_ENTRIES;
}

export function writeCustomDictEntries(list: CustomFieldDictEntry[]): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(CUSTOM_DICT_KEY, JSON.stringify(list.slice(0, 200)));
    }
  } catch {
    // ignore storage failures
  }
}

export function parseStatusMapText(rawText: string): Record<string, string> {
  const out: Record<string, string> = {};
  const lines = String(rawText ?? '')
    .split(/[\r\n,;，；]+/)
    .map((l) => l.trim())
    .filter(Boolean);
  for (const line of lines) {
    const m = /^([^=:：]+?)\s*[=:：]\s*(.+)$/.exec(line);
    if (!m) continue;
    const code = m[1].trim();
    const label = m[2].trim();
    if (code && label) out[code] = label;
  }
  return out;
}

export function formatStatusMapText(statusMap: Record<string, string>): string {
  return Object.entries(statusMap)
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
}

export function resolveCustomDictForField(
  entries: CustomFieldDictEntry[],
  tableName: string | undefined,
  fieldName: string | undefined,
): { fieldLabel?: string; statusMap?: Record<string, string>; entry?: CustomFieldDictEntry } | null {
  const tbl = String(tableName ?? '')
    .trim()
    .toUpperCase();
  const fld = String(fieldName ?? '')
    .trim()
    .toUpperCase()
    .replace(/^[A-Z0-9_]+~/, '');
  if (!fld) return null;

  const wildcard = entries.find((e) => e.tableName === '*' && e.fieldName === fld);
  const exact = tbl ? entries.find((e) => e.tableName === tbl && e.fieldName === fld) : undefined;
  const hit = exact ?? wildcard;
  if (!hit) return null;

  const mergedStatus: Record<string, string> = {
    ...(wildcard?.statusMap ?? {}),
    ...(exact?.statusMap ?? {}),
  };
  const fieldLabel = exact?.fieldLabel || wildcard?.fieldLabel;
  return {
    ...(fieldLabel ? { fieldLabel } : {}),
    ...(Object.keys(mergedStatus).length > 0 ? { statusMap: mergedStatus } : {}),
    entry: hit,
  };
}
