import { diffLines, diffWordsWithSpace } from 'diff';

export type LineKind = 'context' | 'add' | 'del' | 'empty';
export type DiffLanguage = 'abap' | 'cds' | 'json';

export interface InlineSpan {
  text: string;
  changed: boolean;
}

export interface UnifiedRow {
  kind: 'context' | 'add' | 'del' | 'gap';
  oldLineNo: number | null;
  newLineNo: number | null;
  text: string;
  highlights?: InlineSpan[];
  hunkStart?: number;
  hiddenCount?: number;
  gapId?: string;
  contextLabel?: string;
}

export interface SplitRow {
  kind: 'row' | 'gap';
  leftLineNo: number | null;
  leftText: string;
  leftKind: LineKind;
  leftHighlights?: InlineSpan[];
  rightLineNo: number | null;
  rightText: string;
  rightKind: LineKind;
  rightHighlights?: InlineSpan[];
  hunkStart?: number;
  hiddenCount?: number;
  gapId?: string;
  contextLabel?: string;
}

export interface RawDiffLine {
  kind: 'context' | 'add' | 'del';
  oldLineNo: number | null;
  newLineNo: number | null;
  text: string;
}

export function detectDiffLanguage(filePath?: string): DiffLanguage {
  if (!filePath) return 'abap';
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.json')) return 'json';
  if (/\.(?:ddls|bdef|srvd|srvb|ddlx|dcls)\.abap$/i.test(lower)) return 'cds';
  return 'abap';
}

function splitLinesPreserve(text: string): string[] {
  if (!text) return [];
  const normalized = text.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines;
}

export function buildRawDiffLines(beforeText: string, afterText: string): RawDiffLine[] {
  const parts = diffLines(beforeText.replace(/\r\n/g, '\n'), afterText.replace(/\r\n/g, '\n'));
  const result: RawDiffLine[] = [];
  let oldLine = 1;
  let newLine = 1;

  for (const part of parts) {
    const lines = splitLinesPreserve(part.value);
    for (const line of lines) {
      if (part.added) {
        result.push({ kind: 'add', oldLineNo: null, newLineNo: newLine++, text: line });
      } else if (part.removed) {
        result.push({ kind: 'del', oldLineNo: oldLine++, newLineNo: null, text: line });
      } else {
        result.push({ kind: 'context', oldLineNo: oldLine++, newLineNo: newLine++, text: line });
      }
    }
  }
  return result;
}

function computeVisibleMask(
  lines: RawDiffLine[],
  contextLines: number,
  showAll: boolean,
  expandedGapIds?: ReadonlySet<string>,
): boolean[] {
  if (showAll || lines.length === 0) return lines.map(() => true);
  const visible = new Array<boolean>(lines.length).fill(false);
  let hasChanges = false;

  for (let i = 0; i < lines.length; i++) {
    if (lines[i].kind !== 'context') {
      hasChanges = true;
      const start = Math.max(0, i - contextLines);
      const end = Math.min(lines.length - 1, i + contextLines);
      for (let j = start; j <= end; j++) visible[j] = true;
    }
  }

  if (!hasChanges) {
    return lines.map((_, idx) => idx < 50);
  }

  if (expandedGapIds && expandedGapIds.size > 0) {
    let i = 0;
    while (i < lines.length) {
      if (visible[i]) {
        i++;
        continue;
      }
      const start = i;
      while (i < lines.length && !visible[i]) i++;
      const gapId = `gap-${start}-${i}`;
      if (expandedGapIds.has(gapId)) {
        for (let j = start; j < i; j++) visible[j] = true;
      }
    }
  }
  return visible;
}

const CONTEXT_RE =
  /^\s*(?:METHOD\s+([A-Za-z0-9_~/-]+)|FORM\s+([A-Za-z0-9_/-]+)|FUNCTION\s+([A-Za-z0-9_/-]+)|CLASS\s+([A-Za-z0-9_/-]+)\s+(?:IMPLEMENTATION|DEFINITION)|INTERFACE\s+([A-Za-z0-9_/-]+)|(?:PUBLIC|PROTECTED|PRIVATE)\s+SECTION|DEFINE\s+BEHAVIOR\s+FOR\s+([A-Za-z0-9_/-]+)|(?:ACTION|DETERMINATION|VALIDATION)\s+([A-Za-z0-9_/-]+)|MAPPING\s+FOR\s+([A-Za-z0-9_/-]+)|(?:DEFINE|EXTEND)\s+(?:ROOT\s+)?(?:VIEW(?:\s+ENTITY)?|TABLE\s+FUNCTION|STRUCTURE|TABLE)\s+([A-Za-z0-9_/-]+)|START-OF-SELECTION|END-OF-SELECTION|INITIALIZATION|AT\s+SELECTION-SCREEN|MODULE\s+([A-Za-z0-9_/-]+))/i;

export interface CodeOutlineItem {
  id: string;
  label: string;
  kind: 'class' | 'interface' | 'section' | 'method' | 'form' | 'function' | 'event' | 'cds' | 'module';
  lineNo: number;
  additions: number;
  deletions: number;
}

const OUTLINE_SKIP_RE =
  /^\s*(?:ENDMETHOD|ENDFORM|ENDFUNCTION|ENDCLASS|ENDINTERFACE|ENDMODULE|CLASS\s+[A-Za-z0-9_/-]+\s+(?:DEFINITION\s+)?(?:DEFERRED|LOAD))\b/i;

function matchOutlineHeading(
  rawLine: string,
): { label: string; kind: CodeOutlineItem['kind'] } | null {
  const trimmed = rawLine.trim();
  if (!trimmed || trimmed.startsWith('*') || trimmed.startsWith('"') || trimmed.startsWith('//')) {
    return null;
  }
  if (OUTLINE_SKIP_RE.test(trimmed)) return null;

  const m = CONTEXT_RE.exec(trimmed);
  if (!m) return null;
  const upper = trimmed.toUpperCase();

  if (m[1]) return { kind: 'method', label: `METHOD ${m[1]}` };
  if (m[2]) return { kind: 'form', label: `FORM ${m[2]}` };
  if (m[3]) return { kind: 'function', label: `FUNCTION ${m[3]}` };
  if (m[4]) return { kind: 'class', label: `CLASS ${m[4]}` };
  if (m[5]) return { kind: 'interface', label: `INTERFACE ${m[5]}` };
  if (/^(PUBLIC|PROTECTED|PRIVATE)\s+SECTION\b/i.test(upper)) {
    return {
      kind: 'section',
      label: upper.startsWith('PUBLIC')
        ? 'PUBLIC SECTION'
        : upper.startsWith('PROTECTED')
          ? 'PROTECTED SECTION'
          : 'PRIVATE SECTION',
    };
  }
  if (m[6]) return { kind: 'cds', label: `BEHAVIOR ${m[6]}` };
  if (m[7]) {
    const bdefKind = upper.startsWith('ACTION')
      ? 'ACTION'
      : upper.startsWith('DETERMINATION')
        ? 'DETERMINATION'
        : 'VALIDATION';
    return { kind: 'cds', label: `${bdefKind} ${m[7]}` };
  }
  if (m[8]) return { kind: 'cds', label: `MAPPING ${m[8]}` };
  if (m[9]) return { kind: 'cds', label: `DEFINE ${m[9]}` };
  if (m[10]) return { kind: 'module', label: `MODULE ${m[10]}` };
  if (upper.startsWith('START-OF-SELECTION')) return { kind: 'event', label: 'START-OF-SELECTION' };
  if (upper.startsWith('END-OF-SELECTION')) return { kind: 'event', label: 'END-OF-SELECTION' };
  if (upper.startsWith('INITIALIZATION')) return { kind: 'event', label: 'INITIALIZATION' };
  if (upper.startsWith('AT SELECTION-SCREEN')) return { kind: 'event', label: 'AT SELECTION-SCREEN' };
  return null;
}

export function extractCodeOutline(
  afterText: string,
  rawDiffLines?: RawDiffLine[],
): CodeOutlineItem[] {
  const lines = splitLinesPreserve(afterText);
  if (lines.length === 0) return [];

  const items: CodeOutlineItem[] = [];
  for (let idx = 0; idx < lines.length; idx++) {
    const matched = matchOutlineHeading(lines[idx]);
    if (!matched) continue;
    const lineNo = idx + 1;
    items.push({
      id: `outline-${lineNo}-${matched.kind}`,
      label: matched.label,
      kind: matched.kind,
      lineNo,
      additions: 0,
      deletions: 0,
    });
  }

  if (items.length === 0 || !rawDiffLines || rawDiffLines.length === 0) {
    return items;
  }

  const findOwnerIndex = (anchorNewLine: number): number => {
    let owner = -1;
    for (let i = 0; i < items.length; i++) {
      if (items[i].lineNo <= anchorNewLine) owner = i;
      else break;
    }
    return owner >= 0 ? owner : 0;
  };

  let lastNewLine = 0;
  for (const row of rawDiffLines) {
    if (row.newLineNo !== null) {
      lastNewLine = row.newLineNo;
    }
    if (row.kind === 'add' && row.newLineNo !== null) {
      const owner = findOwnerIndex(row.newLineNo);
      items[owner].additions++;
    } else if (row.kind === 'del') {
      const anchor = Math.max(1, lastNewLine + 1);
      const owner = findOwnerIndex(anchor);
      items[owner].deletions++;
    }
  }

  return items;
}

export function detectAbapContextLabel(lines: Array<{ text: string }>, fromIndex: number): string | undefined {
  const limit = Math.min(lines.length - 1, Math.max(0, fromIndex));
  for (let i = limit; i >= 0; i--) {
    const raw = lines[i].text.trim();
    if (!raw || raw.startsWith('*') || raw.startsWith('"') || raw.startsWith('//')) continue;
    const m = CONTEXT_RE.exec(raw);
    if (!m) continue;
    const upper = raw.toUpperCase();
    if (m[1]) return `METHOD ${m[1]}`;
    if (m[2]) return `FORM ${m[2]}`;
    if (m[3]) return `FUNCTION ${m[3]}`;
    if (m[4]) return `CLASS ${m[4]}`;
    if (m[5]) return `INTERFACE ${m[5]}`;
    if (/^(PUBLIC|PROTECTED|PRIVATE)\s+SECTION/i.test(upper)) {
      return upper.startsWith('PUBLIC')
        ? 'PUBLIC SECTION'
        : upper.startsWith('PROTECTED')
          ? 'PROTECTED SECTION'
          : 'PRIVATE SECTION';
    }
    if (m[6]) return `BEHAVIOR ${m[6]}`;
    if (m[7]) {
      const bdefKind = upper.startsWith('ACTION')
        ? 'ACTION'
        : upper.startsWith('DETERMINATION')
          ? 'DETERMINATION'
          : 'VALIDATION';
      return `${bdefKind} ${m[7]}`;
    }
    if (m[8]) return `MAPPING ${m[8]}`;
    if (m[9]) return `DEFINE ${m[9]}`;
    if (m[10]) return `MODULE ${m[10]}`;
    if (upper.startsWith('START-OF-SELECTION')) return 'START-OF-SELECTION';
    if (upper.startsWith('END-OF-SELECTION')) return 'END-OF-SELECTION';
    if (upper.startsWith('INITIALIZATION')) return 'INITIALIZATION';
    if (upper.startsWith('AT SELECTION-SCREEN')) return 'AT SELECTION-SCREEN';
  }
  return undefined;
}

export function computeIntralineSpans(
  oldLine: string,
  newLine: string,
): { left: InlineSpan[]; right: InlineSpan[] } | null {
  if (!oldLine || !newLine) return null;
  if (oldLine === newLine) return null;
  if (oldLine.length > 800 || newLine.length > 800) return null;

  const parts = diffWordsWithSpace(oldLine, newLine);
  let unchangedChars = 0;
  const left: InlineSpan[] = [];
  const right: InlineSpan[] = [];

  for (const part of parts) {
    if (part.removed) {
      left.push({ text: part.value, changed: true });
    } else if (part.added) {
      right.push({ text: part.value, changed: true });
    } else {
      unchangedChars += part.value.length;
      left.push({ text: part.value, changed: false });
      right.push({ text: part.value, changed: false });
    }
  }

  const minLen = Math.min(oldLine.length, newLine.length);
  if (minLen > 0 && unchangedChars / minLen < 0.25) {
    return null;
  }
  return { left, right };
}

function lineSimilarity(a: string, b: string): number {
  const ta = a.trim().toLowerCase();
  const tb = b.trim().toLowerCase();
  if (!ta || !tb) return 0;
  if (ta === tb) return 1;
  const tokA = ta.match(/[a-z0-9_]+|[^\s]/g) ?? [];
  const tokB = tb.match(/[a-z0-9_]+|[^\s]/g) ?? [];
  if (tokA.length === 0 || tokB.length === 0) return 0;
  const countsB = new Map<string, number>();
  for (const t of tokB) countsB.set(t, (countsB.get(t) ?? 0) + 1);
  let shared = 0;
  for (const t of tokA) {
    const c = countsB.get(t) ?? 0;
    if (c > 0) {
      shared++;
      countsB.set(t, c - 1);
    }
  }
  return (2 * shared) / (tokA.length + tokB.length);
}

/**
 * Greedily pair removed & added lines in small unequal blocks in monotonic order
 * so inserted/removed lines don't desynchronize intraline diff highlights.
 */
function alignBlockPairs(dels: RawDiffLine[], adds: RawDiffLine[]): Array<[number, number]> {
  if (dels.length === 0 || adds.length === 0) return [];
  if (dels.length === adds.length) {
    return dels.map((_, idx) => [idx, idx]);
  }
  if (dels.length > 20 || adds.length > 20) {
    const n = Math.min(dels.length, adds.length);
    return Array.from({ length: n }, (_, idx) => [idx, idx]);
  }

  const pairs: Array<[number, number]> = [];
  let nextAddStart = 0;
  for (let d = 0; d < dels.length && nextAddStart < adds.length; d++) {
    let bestAdd = -1;
    let bestScore = 0.38;
    for (let a = nextAddStart; a < adds.length; a++) {
      const score = lineSimilarity(dels[d].text, adds[a].text);
      if (score > bestScore) {
        bestScore = score;
        bestAdd = a;
      }
    }
    if (bestAdd !== -1) {
      pairs.push([d, bestAdd]);
      nextAddStart = bestAdd + 1;
    }
  }
  return pairs;
}

export interface DiffBuildOptions {
  contextLines?: number;
  showAll?: boolean;
  expandedGapIds?: ReadonlySet<string>;
}

export function buildUnifiedRowsFromRaw(
  raw: RawDiffLine[],
  options: DiffBuildOptions = {},
): UnifiedRow[] {
  const mask = computeVisibleMask(
    raw,
    options.contextLines ?? 3,
    options.showAll ?? false,
    options.expandedGapIds,
  );
  const rows: UnifiedRow[] = [];

  let i = 0;
  let hunkCounter = 0;
  let inChange = false;

  while (i < raw.length) {
    if (!mask[i]) {
      inChange = false;
      const start = i;
      while (i < raw.length && !mask[i]) i++;
      const contextLabel = detectAbapContextLabel(raw, i < raw.length ? i : start);
      rows.push({
        kind: 'gap',
        oldLineNo: null,
        newLineNo: null,
        text: `已折叠 ${i - start} 行未修改代码`,
        hiddenCount: i - start,
        gapId: `gap-${start}-${i}`,
        contextLabel,
      });
      continue;
    }

    if (raw[i].kind === 'context') {
      inChange = false;
      rows.push(raw[i]);
      i++;
      continue;
    }

    const hunkNum = !inChange ? ++hunkCounter : undefined;
    inChange = true;

    const dels: RawDiffLine[] = [];
    const adds: RawDiffLine[] = [];
    while (i < raw.length && mask[i] && raw[i].kind === 'del') {
      dels.push(raw[i]);
      i++;
    }
    while (i < raw.length && mask[i] && raw[i].kind === 'add') {
      adds.push(raw[i]);
      i++;
    }

    const delHighlights = new Array<InlineSpan[] | undefined>(dels.length);
    const addHighlights = new Array<InlineSpan[] | undefined>(adds.length);
    for (const [dIdx, aIdx] of alignBlockPairs(dels, adds)) {
      const spans = computeIntralineSpans(dels[dIdx].text, adds[aIdx].text);
      if (spans) {
        delHighlights[dIdx] = spans.left;
        addHighlights[aIdx] = spans.right;
      }
    }

    let emittedHunk = false;
    for (let k = 0; k < dels.length; k++) {
      rows.push({
        ...dels[k],
        highlights: delHighlights[k],
        ...(hunkNum && !emittedHunk ? { hunkStart: hunkNum } : {}),
      });
      emittedHunk = true;
    }
    for (let k = 0; k < adds.length; k++) {
      rows.push({
        ...adds[k],
        highlights: addHighlights[k],
        ...(hunkNum && !emittedHunk ? { hunkStart: hunkNum } : {}),
      });
      emittedHunk = true;
    }
  }
  return rows;
}

export function buildUnifiedRows(
  beforeText: string,
  afterText: string,
  options: DiffBuildOptions = {},
): UnifiedRow[] {
  return buildUnifiedRowsFromRaw(buildRawDiffLines(beforeText, afterText), options);
}

export function buildSplitRowsFromRaw(
  raw: RawDiffLine[],
  options: DiffBuildOptions = {},
): SplitRow[] {
  const mask = computeVisibleMask(
    raw,
    options.contextLines ?? 3,
    options.showAll ?? false,
    options.expandedGapIds,
  );
  const rows: SplitRow[] = [];

  let i = 0;
  let hunkCounter = 0;
  let inChange = false;

  while (i < raw.length) {
    if (!mask[i]) {
      inChange = false;
      const start = i;
      while (i < raw.length && !mask[i]) i++;
      const contextLabel = detectAbapContextLabel(raw, i < raw.length ? i : start);
      rows.push({
        kind: 'gap',
        leftLineNo: null,
        leftText: `已折叠 ${i - start} 行未修改代码`,
        leftKind: 'context',
        rightLineNo: null,
        rightText: '',
        rightKind: 'context',
        hiddenCount: i - start,
        gapId: `gap-${start}-${i}`,
        contextLabel,
      });
      continue;
    }

    if (raw[i].kind === 'context') {
      inChange = false;
      rows.push({
        kind: 'row',
        leftLineNo: raw[i].oldLineNo,
        leftText: raw[i].text,
        leftKind: 'context',
        rightLineNo: raw[i].newLineNo,
        rightText: raw[i].text,
        rightKind: 'context',
      });
      i++;
      continue;
    }

    const hunkNum = !inChange ? ++hunkCounter : undefined;
    inChange = true;

    const dels: RawDiffLine[] = [];
    const adds: RawDiffLine[] = [];
    while (i < raw.length && mask[i] && raw[i].kind === 'del') {
      dels.push(raw[i]);
      i++;
    }
    while (i < raw.length && mask[i] && raw[i].kind === 'add') {
      adds.push(raw[i]);
      i++;
    }

    const pairs = alignBlockPairs(dels, adds);
    let dCursor = 0;
    let aCursor = 0;
    let emittedHunk = false;

    const pushPairRow = (d: RawDiffLine | undefined, a: RawDiffLine | undefined) => {
      const spans = d && a ? computeIntralineSpans(d.text, a.text) : null;
      rows.push({
        kind: 'row',
        leftLineNo: d ? d.oldLineNo : null,
        leftText: d ? d.text : '',
        leftKind: d ? 'del' : 'empty',
        leftHighlights: spans?.left,
        rightLineNo: a ? a.newLineNo : null,
        rightText: a ? a.text : '',
        rightKind: a ? 'add' : 'empty',
        rightHighlights: spans?.right,
        ...(!emittedHunk && hunkNum ? { hunkStart: hunkNum } : {}),
      });
      emittedHunk = true;
    };

    for (const [dIdx, aIdx] of pairs) {
      while (dCursor < dIdx && aCursor < aIdx) {
        pushPairRow(dels[dCursor++], adds[aCursor++]);
      }
      while (dCursor < dIdx) {
        pushPairRow(dels[dCursor++], undefined);
      }
      while (aCursor < aIdx) {
        pushPairRow(undefined, adds[aCursor++]);
      }
      pushPairRow(dels[dIdx], adds[aIdx]);
      dCursor = dIdx + 1;
      aCursor = aIdx + 1;
    }

    while (dCursor < dels.length || aCursor < adds.length) {
      pushPairRow(dels[dCursor++], adds[aCursor++]);
    }
  }

  return rows;
}

export function buildSplitRows(
  beforeText: string,
  afterText: string,
  options: DiffBuildOptions = {},
): SplitRow[] {
  return buildSplitRowsFromRaw(buildRawDiffLines(beforeText, afterText), options);
}

export interface AbapToken {
  kind: 'plain' | 'keyword' | 'comment' | 'string' | 'number' | 'annotation';
  text: string;
}

export interface StyledSegment {
  kind: AbapToken['kind'];
  changed: boolean;
  text: string;
}

const ABAP_KEYWORDS = new Set([
  'REPORT', 'PROGRAM', 'INCLUDE', 'FUNCTION', 'ENDFUNCTION', 'CLASS', 'ENDCLASS',
  'INTERFACE', 'ENDINTERFACE', 'METHOD', 'ENDMETHOD', 'FORM', 'ENDFORM', 'MODULE', 'ENDMODULE',
  'DEFINITION', 'IMPLEMENTATION', 'PUBLIC', 'PROTECTED', 'PRIVATE', 'SECTION',
  'CREATE', 'INHERITING', 'FROM', 'FOR', 'TESTING', 'RISK', 'LEVEL', 'DURATION',
  'METHODS', 'CLASS-METHODS', 'DATA', 'CLASS-DATA', 'CONSTANTS', 'TYPES', 'BEGIN', 'END', 'OF',
  'FIELD-SYMBOLS', 'FIELD-SYMBOL', 'STATICS', 'PARAMETERS', 'SELECT-OPTIONS', 'TABLES',
  'IMPORTING', 'EXPORTING', 'CHANGING', 'RETURNING', 'RAISING', 'EXCEPTIONS',
  'TYPE', 'LIKE', 'REF', 'TO', 'TABLE', 'STANDARD', 'SORTED', 'HASHED', 'WITH', 'KEY',
  'VALUE', 'CORRESPONDING', 'CONV', 'CAST', 'EXACT', 'NEW', 'COND', 'SWITCH', 'LET', 'IN',
  'FINAL', 'REDUCE', 'FILTER', 'BASE', 'OPTIONAL', 'DEFAULT', 'INIT', 'NEXT', 'THEN', 'UNTIL',
  'LINES', 'LINE_EXISTS', 'LINE_INDEX', 'THROW', 'RESUMABLE',
  'IF', 'ELSEIF', 'ELSE', 'ENDIF', 'CASE', 'WHEN', 'OTHERS', 'ENDCASE',
  'DO', 'ENDDO', 'WHILE', 'ENDWHILE', 'LOOP', 'AT', 'INTO', 'ASSIGNING', 'REFERENCE', 'ENDLOOP',
  'SELECT', 'SINGLE', 'UP', 'ROWS', 'WHERE', 'ORDER', 'BY', 'GROUP', 'HAVING', 'JOIN', 'INNER', 'LEFT', 'ON', 'ENDSELECT',
  'DISTINCT', 'UNION', 'ALL', 'ENTRIES', 'TRANSPORTING', 'NO', 'FIELDS', 'BINARY', 'SEARCH',
  'INSERT', 'UPDATE', 'MODIFY', 'DELETE', 'APPEND', 'CLEAR', 'REFRESH', 'FREE', 'SORT', 'READ',
  'TRY', 'CATCH', 'CLEANUP', 'ENDTRY', 'RAISE', 'EXCEPTION', 'MESSAGE', 'SHORTDUMP',
  'CALL', 'PERFORM', 'SUBMIT', 'RETURN', 'EXIT', 'CONTINUE', 'CHECK', 'ASSERT',
  'AND', 'OR', 'NOT', 'IS', 'INITIAL', 'BOUND', 'ASSIGNED', 'EQ', 'NE', 'LT', 'LE', 'GT', 'GE',
  'ABAP_TRUE', 'ABAP_FALSE', 'SY-SUBRC', 'SY-TABIX', 'ME', 'SUPER',
  'START-OF-SELECTION', 'END-OF-SELECTION', 'INITIALIZATION',
  // RAP / EML & CDS DDL / BDEF
  'ENTITIES', 'ENTITY', 'COMMIT', 'REPORTED', 'FAILED', 'MAPPED', 'LOCAL', 'MODE', 'PRIVILEGED',
  'EXECUTE', 'ACTION', 'ASSOCIATION', 'COMPOSITION', 'PARENT', 'ROOT', 'LINK', 'RESULT',
  'DEFINE', 'VIEW', 'PROJECTION', 'EXTEND', 'ANNOTATE', 'METADATA', 'PROVIDER', 'CONTRACT', 'AS',
  'MANAGED', 'UNMANAGED', 'UNIQUE', 'BEHAVIOR', 'LOCK', 'MASTER', 'AUTHORIZATION', 'ETAG',
  'DETERMINATION', 'VALIDATION', 'SAVE', 'DRAFT', 'USE', 'MAPPING', 'ALIAS', 'KEY',
]);

export function tokenizeAbapLine(line: string): AbapToken[] {
  if (!line) return [];
  if (line.startsWith('*')) {
    return [{ kind: 'comment', text: line }];
  }

  const tokens: AbapToken[] = [];
  const regex =
    /("(?:.*)$)|('(?:''|[^'])*')|(`(?:``|[^`])*`)|(\|(?:\\.|[^|])*\|)|(\b[A-Za-z_][A-Za-z0-9_-]*\b)|(\b\d+\b)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIdx) {
      tokens.push({ kind: 'plain', text: line.slice(lastIdx, match.index) });
    }
    if (match[1] !== undefined) {
      tokens.push({ kind: 'comment', text: match[1] });
    } else if (match[2] !== undefined || match[3] !== undefined || match[4] !== undefined) {
      tokens.push({ kind: 'string', text: match[0] });
    } else if (match[5] !== undefined) {
      const upper = match[5].toUpperCase();
      tokens.push({
        kind: ABAP_KEYWORDS.has(upper) ? 'keyword' : 'plain',
        text: match[5],
      });
    } else if (match[6] !== undefined) {
      tokens.push({ kind: 'number', text: match[6] });
    }
    lastIdx = regex.lastIndex;
  }

  if (lastIdx < line.length) {
    tokens.push({ kind: 'plain', text: line.slice(lastIdx) });
  }
  return tokens;
}

export function tokenizeCdsLine(line: string): AbapToken[] {
  if (!line) return [];
  const tokens: AbapToken[] = [];
  const regex =
    /(\/\/.*$)|(\/\*[\s\S]*?\*\/)|(@[A-Za-z_][A-Za-z0-9_.]*)|('(?:''|[^'])*')|(\b[A-Za-z_][A-Za-z0-9_-]*\b)|(\b\d+\b)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIdx) {
      tokens.push({ kind: 'plain', text: line.slice(lastIdx, match.index) });
    }
    if (match[1] !== undefined || match[2] !== undefined) {
      tokens.push({ kind: 'comment', text: match[0] });
    } else if (match[3] !== undefined) {
      tokens.push({ kind: 'annotation', text: match[3] });
    } else if (match[4] !== undefined) {
      tokens.push({ kind: 'string', text: match[4] });
    } else if (match[5] !== undefined) {
      const upper = match[5].toUpperCase();
      tokens.push({
        kind: ABAP_KEYWORDS.has(upper) ? 'keyword' : 'plain',
        text: match[5],
      });
    } else if (match[6] !== undefined) {
      tokens.push({ kind: 'number', text: match[6] });
    }
    lastIdx = regex.lastIndex;
  }
  if (lastIdx < line.length) {
    tokens.push({ kind: 'plain', text: line.slice(lastIdx) });
  }
  return tokens;
}

export function tokenizeJsonLine(line: string): AbapToken[] {
  if (!line) return [];
  const tokens: AbapToken[] = [];
  const regex =
    /("(?:\\.|[^"\\])*"(?=\s*:))|("(?:\\.|[^"\\])*")|(\b(?:true|false|null)\b)|(-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIdx) {
      tokens.push({ kind: 'plain', text: line.slice(lastIdx, match.index) });
    }
    if (match[1] !== undefined) {
      tokens.push({ kind: 'annotation', text: match[1] });
    } else if (match[2] !== undefined) {
      tokens.push({ kind: 'string', text: match[2] });
    } else if (match[3] !== undefined) {
      tokens.push({ kind: 'keyword', text: match[3] });
    } else if (match[4] !== undefined) {
      tokens.push({ kind: 'number', text: match[4] });
    }
    lastIdx = regex.lastIndex;
  }
  if (lastIdx < line.length) {
    tokens.push({ kind: 'plain', text: line.slice(lastIdx) });
  }
  return tokens;
}

export function tokenizeCodeLine(line: string, language: DiffLanguage = 'abap'): AbapToken[] {
  if (language === 'json') return tokenizeJsonLine(line);
  if (language === 'cds') return tokenizeCdsLine(line);
  return tokenizeAbapLine(line);
}

export function mergeTokensWithHighlights(
  line: string,
  highlights?: InlineSpan[],
  language: DiffLanguage = 'abap',
): StyledSegment[] {
  const tokens = tokenizeCodeLine(line, language);
  if (tokens.length === 0) return [];
  if (!highlights || highlights.length === 0) {
    return tokens.map((t) => ({ kind: t.kind, changed: false, text: t.text }));
  }

  const result: StyledSegment[] = [];
  let tokIdx = 0;
  let tokOffset = 0;
  let spanIdx = 0;
  let spanOffset = 0;

  while (tokIdx < tokens.length && spanIdx < highlights.length) {
    const tok = tokens[tokIdx];
    const span = highlights[spanIdx];
    const tokRemain = tok.text.length - tokOffset;
    const spanRemain = span.text.length - spanOffset;
    const take = Math.min(tokRemain, spanRemain);
    if (take > 0) {
      result.push({
        kind: tok.kind,
        changed: span.changed,
        text: tok.text.slice(tokOffset, tokOffset + take),
      });
    }
    tokOffset += take;
    spanOffset += take;
    if (tokOffset >= tok.text.length) {
      tokIdx++;
      tokOffset = 0;
    }
    if (spanOffset >= span.text.length) {
      spanIdx++;
      spanOffset = 0;
    }
  }

  while (tokIdx < tokens.length) {
    const tok = tokens[tokIdx];
    if (tokOffset < tok.text.length) {
      result.push({ kind: tok.kind, changed: false, text: tok.text.slice(tokOffset) });
    }
    tokIdx++;
    tokOffset = 0;
  }
  return result;
}
