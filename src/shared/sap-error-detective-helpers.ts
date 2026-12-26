export interface ParsedSapErrorInput {
  arbgb?: string;
  msgnr?: string;
  keyword?: string;
  inferredDoc?: string;
  inferredCompany?: string;
}

export interface AbapThrowContext {
  highlightLine: number;
  startLine: number;
  snippet: string;
  conditionSummary?: string;
  referencedTables: string[];
}

const SKIP_SQL_WORDS = new Set([
  'SINGLE',
  'DISTINCT',
  'INTO',
  'TABLE',
  'CORRESPONDING',
  'FIELDS',
  'OF',
  'WHERE',
  'CLIENT',
  'SPECIFIED',
  'BYPASSING',
  'BUFFER',
  'UP',
  'TO',
  'ROWS',
  'AS',
  'INNER',
  'LEFT',
  'OUTER',
  'JOIN',
  'ON',
  'FOR',
  'ALL',
  'ENTRIES',
  'IN',
  'PACKAGE',
  'SIZE',
]);

/**
 * Parses arbitrary user-pasted SAP error messages into structured message class (ARBGB),
 * message number (MSGNR), and remaining search keywords.
 * Supports: "ZMM 012", "ZMM012 核销规则未维护", "M7 053 记账期间...", "ME(083)", or plain Chinese text.
 */
export function parseSapErrorInput(rawInput: string): ParsedSapErrorInput {
  const text = String(rawInput ?? '').trim();
  if (!text) return {};

  let arbgb: string | undefined;
  let msgnr: string | undefined;
  let remainder = text;

  // Pattern 1: "ZMM 012", "M7 053", "06 076", "ME-083", "ZMM(012)", "F5 201"
  const spacedMatch = /(?:^|[\s:：(\[【])([A-Z0-9_\/]{2,20})[\s\-\/(]+(\d{3})(?:[)\]】]?)(?=\s|$|[:：,，。;；])/i.exec(text);
  if (spacedMatch) {
    const candClass = spacedMatch[1].toUpperCase();
    // Avoid mistaking a 4-digit year like "2026/012" or pure 8-digit doc numbers
    if (!/^\d{4,}$/.test(candClass)) {
      arbgb = candClass;
      msgnr = spacedMatch[2];
      remainder = (text.slice(0, spacedMatch.index) + ' ' + text.slice(spacedMatch.index + spacedMatch[0].length)).trim();
    }
  }

  // Pattern 2: compact "ZMM012" / "ME083" / "F5201" (letter-starting class + 3 digits)
  if (!arbgb) {
    const compactMatch = /(?:^|[\s:：(\[【])([A-Z][A-Z0-9_]{1,15}?)(\d{3})(?=\s|$|[:：,，。;；)\]】])/i.exec(text);
    if (compactMatch) {
      arbgb = compactMatch[1].toUpperCase();
      msgnr = compactMatch[2];
      remainder = (text.slice(0, compactMatch.index) + ' ' + text.slice(compactMatch.index + compactMatch[0].length)).trim();
    }
  }

  // Infer a 10-digit or 8+ digit business document number if embedded in the pasted message
  const docMatch = /\b(\d{8,12})\b/.exec(text);
  const inferredDoc = docMatch ? docMatch[1] : undefined;

  // Infer company code if explicitly mentioned like "公司代码 CN01" or "BUKRS = 1000"
  const compMatch = /(?:公司代码|BUKRS)\s*[:：=]?\s*([A-Z0-9]{4})\b/i.exec(text);
  const inferredCompany = compMatch ? compMatch[1].toUpperCase() : undefined;

  // Clean keyword
  const cleanedKeyword = remainder
    .replace(/^[\s:：\-–—]+/, '')
    .replace(/[\s:：\-–—]+$/, '')
    .trim();

  return {
    ...(arbgb ? { arbgb } : {}),
    ...(msgnr ? { msgnr } : {}),
    ...(cleanedKeyword ? { keyword: cleanedKeyword } : {}),
    ...(inferredDoc ? { inferredDoc } : {}),
    ...(inferredCompany ? { inferredCompany } : {}),
  };
}

/**
 * Inspects ABAP source code to pinpoint the MESSAGE statement matching (arbgb, msgnr),
 * extract a focused code snippet, identify the nearest enclosing IF/CHECK guard,
 * and list SAP DB tables queried immediately before the error is thrown.
 */
export function extractThrowContextFromAbapSource(
  source: string,
  arbgb?: string,
  msgnr?: string,
): AbapThrowContext | null {
  if (!source || !source.trim()) return null;
  const lines = source.split(/\r?\n/);
  const cls = arbgb?.trim().toUpperCase();
  const num = msgnr?.trim();

  let hitIdx = -1;

  // 1. Exact MESSAGE [e|w|a|s|i]NNN(ARBGB) or MESSAGE ID 'ARBGB' ... NUMBER 'NNN'
  if (cls && num) {
    const shortRe = new RegExp(`\\bMESSAGE\\s+[EWASI]${num}\\s*\\(\\s*${cls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\)`, 'i');
    const longIdRe = new RegExp(`\\bMESSAGE\\s+ID\\s+['"]${cls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"]`, 'i');
    const numRe = new RegExp(`\\bNUMBER\\s+['"]?${num}['"]?`, 'i');
    for (let i = 0; i < lines.length; i += 1) {
      const l = lines[i];
      if (/^\s*[*"]/.test(l)) continue;
      if (shortRe.test(l)) {
        hitIdx = i;
        break;
      }
      if (longIdRe.test(l)) {
        const windowText = lines.slice(i, Math.min(lines.length, i + 4)).join(' ');
        if (numRe.test(windowText)) {
          hitIdx = i;
          break;
        }
      }
    }
  }

  // 2. Fallback: match by message number or class alone
  if (hitIdx < 0 && (cls || num)) {
    const fallbackRe = cls
      ? new RegExp(`\\bMESSAGE\\b.*\\b${cls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i')
      : new RegExp(`\\bMESSAGE\\s+[EWASI]${num}\\b`, 'i');
    for (let i = 0; i < lines.length; i += 1) {
      if (/^\s*[*"]/.test(lines[i])) continue;
      if (fallbackRe.test(lines[i])) {
        hitIdx = i;
        break;
      }
    }
  }

  if (hitIdx < 0) return null;

  const startIdx = Math.max(0, hitIdx - 16);
  const endIdx = Math.min(lines.length - 1, hitIdx + 5);
  const snippet = lines.slice(startIdx, endIdx + 1).join('\n');

  // Scan upward up to 45 lines to find referenced DB tables & nearest enclosing IF/CHECK
  const scanStart = Math.max(0, hitIdx - 45);
  const preLines = lines.slice(scanStart, hitIdx);
  let conditionSummary: string | undefined;
  for (let i = preLines.length - 1; i >= 0; i -= 1) {
    const trimmed = preLines[i].trim();
    if (/^\s*[*"]/.test(trimmed)) continue;
    if (/^(IF|ELSEIF|CHECK|WHEN)\b/i.test(trimmed)) {
      conditionSummary = trimmed.replace(/\.\s*$/, '');
      break;
    }
  }

  const tablesSet = new Set<string>();
  const joinedPre = preLines.filter((l) => !/^\s*[*"]/.test(l)).join(' ');
  const fromRe = /\bFROM\s+([A-Z][A-Z0-9_\/]{2,29})\b/gi;
  let m: RegExpExecArray | null;
  while ((m = fromRe.exec(joinedPre)) !== null) {
    const tbl = m[1].toUpperCase();
    if (!SKIP_SQL_WORDS.has(tbl)) {
      tablesSet.add(tbl);
    }
  }
  const joinRe = /\bJOIN\s+([A-Z][A-Z0-9_\/]{2,29})\b/gi;
  while ((m = joinRe.exec(joinedPre)) !== null) {
    const tbl = m[1].toUpperCase();
    if (!SKIP_SQL_WORDS.has(tbl)) {
      tablesSet.add(tbl);
    }
  }

  return {
    highlightLine: hitIdx + 1,
    startLine: startIdx + 1,
    snippet,
    ...(conditionSummary ? { conditionSummary } : {}),
    referencedTables: Array.from(tablesSet).slice(0, 6),
  };
}
