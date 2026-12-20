import type { SapSearchHit } from '../shared/types.ts';

export interface Se80CategoryGroup {
  id: string;
  label: string;
  items: SapSearchHit[];
}

export interface Se80NavTarget {
  objectType: string;
  objectName: string;
  label: string;
}

export interface Se11FieldRow {
  fieldName: string;
  isKey: boolean;
  dataType: string;
  notNull: boolean;
  description?: string;
}

const INCLUDE_STMT_RE = /^\s*INCLUDE\s+([A-Z0-9_/$~-]+)\s*(?:\.|,)/gim;
const COMMENT_LINE_RE = /^\s*(?:\*|")/;

/** Extract unique ordered INCLUDE names declared in ABAP program/FUGR source. */
export function extractIncludesFromSource(sourceText: string): string[] {
  if (!sourceText) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const rawLine of sourceText.split(/\r?\n/)) {
    if (COMMENT_LINE_RE.test(rawLine)) continue;
    const codePart = rawLine.split('"')[0] ?? rawLine;
    INCLUDE_STMT_RE.lastIndex = 0;
    const m = INCLUDE_STMT_RE.exec(codePart);
    if (!m?.[1]) continue;
    const name = m[1].toUpperCase();
    // Skip standard SAP placeholders/macros if obvious system include tokens are not desired
    if (seen.has(name)) continue;
    seen.add(name);
    out.push(name);
  }
  return out;
}

/** Extract clickable SE80 forward-navigation target(s) from one ABAP source line. */
export function extractLineNavTargets(line: string): Se80NavTarget[] {
  if (!line || COMMENT_LINE_RE.test(line)) return [];
  const code = (line.split('"')[0] ?? line).trim();
  if (!code) return [];
  const out: Se80NavTarget[] = [];
  const seen = new Set<string>();
  const push = (objectType: string, rawName: string) => {
    const objectName = rawName.trim().toUpperCase();
    if (!objectName) return;
    const key = `${objectType}:${objectName}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ objectType, objectName, label: `${objectType} ${objectName}` });
  };

  const incM = /^\s*INCLUDE\s+([A-Z0-9_/$~-]+)\b/i.exec(code);
  if (incM?.[1]) push('INCL', incM[1]);

  const fmRe = /\bCALL\s+FUNCTION\s+'([A-Z0-9_/$~-]+)'/gi;
  let fmM: RegExpExecArray | null;
  while ((fmM = fmRe.exec(code)) !== null) {
    if (fmM[1]) push('FUNC', fmM[1]);
  }

  const subM = /^\s*SUBMIT\s+([A-Z0-9_/$~-]+)\b/i.exec(code);
  if (subM?.[1]) push('PROG', subM[1]);

  const classRe = /\b(?:TYPE\s+REF\s+TO|CREATE\s+OBJECT\s+\S+\s+TYPE|NEW)\s+([ZY][A-Z0-9_/$~]*|CL_[A-Z0-9_/$~]+|IF_[A-Z0-9_/$~]+)\b/gi;
  let clsM: RegExpExecArray | null;
  while ((clsM = classRe.exec(code)) !== null) {
    if (clsM[1]) {
      const upper = clsM[1].toUpperCase();
      push(upper.startsWith('ZIF_') || upper.startsWith('YIF_') || upper.startsWith('IF_') ? 'INTF' : 'CLAS', upper);
    }
  }

  return out;
}

const SE80_BUCKETS: Array<{ id: string; label: string; types: Set<string> }> = [
  { id: 'DEVC', label: '开发包 (DEVC)', types: new Set(['DEVC']) },
  { id: 'PROG', label: '程序与包含 (PROG / INCL)', types: new Set(['PROG', 'INCL']) },
  { id: 'OO', label: '类与接口 (CLAS / INTF)', types: new Set(['CLAS', 'INTF']) },
  { id: 'FUGR', label: '函数组与模块 (FUGR / FUNC)', types: new Set(['FUGR', 'FUNC']) },
  {
    id: 'DDIC',
    label: '数据字典与 CDS (TABL / STRU / DDLS)',
    types: new Set(['TABL', 'STRU', 'DTEL', 'DOMA', 'DDLS', 'VIEW', 'TTYP', 'BDEF', 'SRVD', 'SRVB']),
  },
  { id: 'TRAN', label: '事务码与消息 (TRAN / MSAG)', types: new Set(['TRAN', 'MSAG', 'ENHO']) },
];

export function groupObjectsBySe80Category(objects: SapSearchHit[]): Se80CategoryGroup[] {
  const buckets = new Map<string, SapSearchHit[]>();
  for (const b of SE80_BUCKETS) buckets.set(b.id, []);
  const other: SapSearchHit[] = [];

  for (const item of objects) {
    const t = String(item.objectType || '').toUpperCase();
    const matched = SE80_BUCKETS.find((b) => b.types.has(t));
    if (matched) {
      buckets.get(matched.id)!.push(item);
    } else {
      other.push(item);
    }
  }

  const out: Se80CategoryGroup[] = [];
  for (const b of SE80_BUCKETS) {
    const list = buckets.get(b.id)!;
    if (list.length > 0) {
      out.push({ id: b.id, label: b.label, items: list });
    }
  }
  if (other.length > 0) {
    out.push({ id: 'OTHER', label: '其他对象', items: other });
  }
  return out;
}

/** Parse TABL/STRU DDL or JSON metadata into structured SE11 field rows. */
export function parseSe11Fields(sourceText: string): Se11FieldRow[] {
  const trimmed = String(sourceText || '').trim();
  if (!trimmed) return [];

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object'
          ? ((parsed as Record<string, unknown>).fields ??
            (parsed as Record<string, unknown>).Columns ??
            (parsed as Record<string, unknown>).columns)
          : null;
      if (Array.isArray(list)) {
        const rows: Se11FieldRow[] = [];
        for (const entry of list) {
          if (!entry || typeof entry !== 'object') continue;
          const rec = entry as Record<string, unknown>;
          const fieldName = String(rec.name ?? rec.Name ?? rec.fieldName ?? rec.field ?? '').trim();
          if (!fieldName) continue;
          const dataType = String(rec.type ?? rec.Type ?? rec.dataType ?? rec.rollname ?? '').trim();
          const len = rec.length ?? rec.Length;
          rows.push({
            fieldName,
            isKey: Boolean(rec.key ?? rec.isKey ?? rec.IsKey),
            dataType: len && dataType && !dataType.includes('(') ? `${dataType}(${len})` : dataType,
            notNull: Boolean(rec.notNull ?? rec.not_null ?? rec.key ?? rec.isKey ?? rec.IsKey),
            description:
              typeof (rec.description ?? rec.Description) === 'string'
                ? String(rec.description ?? rec.Description)
                : undefined,
          });
        }
        if (rows.length > 0) return rows;
      }
    } catch {
      // fall through to DDL parser
    }
  }

  // Parse ABAP Dictionary DDL (`key mandt : mandt not null;` / `field : type;`)
  const rows: Se11FieldRow[] = [];
  let pendingDesc: string | undefined;
  let inBlock = false;
  for (const rawLine of trimmed.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const labelM = /@EndUserText\.label\s*:\s*'([^']*)'/i.exec(line);
    if (labelM && inBlock) {
      pendingDesc = labelM[1];
      continue;
    }
    if (line.includes('{')) {
      inBlock = true;
      continue;
    }
    if (!inBlock) continue;
    if (line.startsWith('}')) break;
    if (line.startsWith('@') || line.startsWith('//') || line.startsWith('/*')) continue;

    // Include structure directive: `include zstr;`
    const incM = /^(?:key\s+)?include\s+([a-z0-9_/]+)\b/i.exec(line);
    if (incM) {
      rows.push({
        fieldName: `.INCLUDE ${incM[1].toUpperCase()}`,
        isKey: /^key\s+/i.test(line),
        dataType: 'INCLUDE',
        notNull: false,
        ...(pendingDesc ? { description: pendingDesc } : {}),
      });
      pendingDesc = undefined;
      continue;
    }

    const fieldM = /^(key\s+)?([a-z0-9_/]+)\s*:\s*([^;]+?)(?:;|$)/i.exec(line);
    if (!fieldM) continue;
    const isKey = Boolean(fieldM[1]);
    const fieldName = fieldM[2];
    let rawType = fieldM[3].trim();
    const notNull = /\bnot\s+null\b/i.test(rawType);
    rawType = rawType.replace(/\bnot\s+null\b/gi, '').trim();
    rows.push({
      fieldName,
      isKey,
      dataType: rawType,
      notNull,
      ...(pendingDesc ? { description: pendingDesc } : {}),
    });
    pendingDesc = undefined;
  }
  return rows;
}
