import type { AbapFlowGraph, AbapFlowUnit } from './abap-flow-analyzer.ts';
import type {
  AbapAiExplainRequest,
  AbapAiExplainResult,
  SapFlowEnrichResult,
} from './types.ts';

/**
 * Strips decorative ABAP banner dividers, redundant indentation, blank lines,
 * and verbose ALV fieldcat/UI boilerplate so LLM input tokens drop by 55%~80%.
 */
export function minifyAbapForLlm(rawCode: string, maxChars = 3200): string {
  const lines = (rawCode || '').split(/\r?\n/);
  const kept: string[] = [];
  let skippingFieldcatBlock = false;
  let skippedUiLines = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const lineNo = i + 1;
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed) continue;

    // Drop pure separator banners (*&----*, *====*, "----)
    if (/^[*"]&?[-=_*#~.\s]{4,}$/.test(trimmed)) continue;
    // Drop pure comment lines if they only contain boilerplate headers like Author/Date/ModLog
    if (trimmed.startsWith('*') && /^[*&]+\s*(?:author|date|created|change|history|description\s*:?\s*$)/i.test(trimmed)) {
      continue;
    }

    // Collapse repetitive ALV fieldcat / layout boilerplate lines into a single marker
    const isUiBoilerplate =
      /\b(?:fieldcat|gs_fcat|ls_fcat|lt_fcat|gt_fcat|gs_layout|ls_layout|set\s+pf-status|set\s+titlebar)\b/i.test(trimmed) &&
      !/^(?:FORM|ENDFORM|METHOD|ENDMETHOD|IF|ENDIF|PERFORM)\b/i.test(trimmed);
    if (isUiBoilerplate) {
      if (!skippingFieldcatBlock) {
        skippingFieldcatBlock = true;
        kept.push(`L${lineNo}: [省略 ALV 字段目录/界面布局设置]`);
      }
      skippedUiLines += 1;
      continue;
    }
    skippingFieldcatBlock = false;

    const compact = trimmed.replace(/\s{2,}/g, ' ');
    kept.push(`L${lineNo}: ${compact}`);
  }

  let joined = kept.join('\n');
  if (skippedUiLines > 0 && joined.length > maxChars) {
    joined = joined.replace(/\[省略 ALV 字段目录\/界面布局设置\]/g, '[省略UI设置]');
  }

  if (joined.length <= maxChars) return joined;

  // Preserve head (65%) and tail (30%) so entry logic + final output/error exit are both visible
  const headBudget = Math.floor(maxChars * 0.65);
  const tailBudget = Math.floor(maxChars * 0.28);
  const head = joined.slice(0, headBudget);
  const tail = joined.slice(joined.length - tailBudget);
  return `${head}\n... [已折叠中间 ${joined.length - headBudget - tailBudget} 字符以节省 Token] ...\n${tail}`;
}

/**
 * Builds an ultra-compact structural skeleton for full-program overview analysis:
 * compresses even a 3,000-line ABAP program down to ~350-600 tokens!
 */
export function buildCompactProgramSkeleton(
  graph: AbapFlowGraph,
  liveEnrich?: SapFlowEnrichResult | null,
): string {
  const lines: string[] = [];
  const tblLabel = (t: string) => {
    const desc = liveEnrich?.tableLabels?.[t];
    return desc ? `${t}(${desc})` : t;
  };
  const fmLabel = (fn: string) => {
    const desc = liveEnrich?.fmLabels?.[fn];
    return desc ? `${fn}(${desc})` : fn;
  };

  if (liveEnrich?.programTitle) {
    lines.push(`标题: ${liveEnrich.programTitle}`);
  }
  if (liveEnrich?.tcodes?.length) {
    lines.push(`事务码: ${liveEnrich.tcodes.map((t) => (t.text ? `${t.tcode}(${t.text})` : t.tcode)).join(', ')}`);
  }
  if (graph.interfaceSignature && graph.interfaceSignature.length > 0) {
    const sig = graph.interfaceSignature
      .slice(0, 10)
      .map((p) => `${p.direction[0]}:${p.name}${p.typeName ? `(${p.typeName})` : ''}`)
      .join(', ');
    lines.push(`接口参数: ${sig}`);
  }

  const bizUnits = graph.units.filter((u) => u.category !== 'utility');
  const displayUnits = (bizUnits.length > 0 ? bizUnits : graph.units).slice(0, 18);

  lines.push('模块清单:');
  for (const u of displayUnits) {
    const parts: string[] = [];
    if (u.comment) parts.push(`注:${u.comment}`);
    if (u.readTables.length) parts.push(`读:${u.readTables.slice(0, 5).map(tblLabel).join('/')}`);
    if (u.writeTables.length) parts.push(`写:${u.writeTables.slice(0, 3).map(tblLabel).join('/')}`);
    if (u.bapiCalls.length) parts.push(`调:${u.bapiCalls.slice(0, 4).map(fmLabel).join('/')}`);
    if (u.throws.length) {
      const msgs = u.throws
        .slice(0, 3)
        .map((code) => (liveEnrich?.messageTexts?.[code] ? `${code}:${liveEnrich.messageTexts[code]}` : code));
      parts.push(`错:${msgs.join('/')}`);
    }
    if (u.callsUnits.length) parts.push(`子调用:${u.callsUnits.slice(0, 4).join('→')}`);
    lines.push(`- ${u.name} [L${u.startLine}-L${u.endLine}]: ${parts.join(' | ') || '内部处理'}`);
  }

  if (graph.queries.length > 0) {
    lines.push('核心取数:');
    for (const q of graph.queries.slice(0, 10)) {
      lines.push(
        `- L${q.startLine} ${tblLabel(q.table)} [${q.purposeLabel}]${q.whereClause ? ` WHERE ${q.whereClause.slice(0, 60)}` : ''}`,
      );
    }
  }

  return lines.join('\n').slice(0, 3200);
}

/**
 * Layer 2 (Zero-Token): Synthesizes a readable Chinese behavior summary for an uncommented FORM/METHOD/FUNCTION
 * by combining its actual DB reads/writes, called FMs, error exits, and live SAP DD02T/TFTIT/T100 metadata.
 */
export function synthesizeUnitBehaviorSummary(
  unit: AbapFlowUnit,
  graph: AbapFlowGraph,
  liveEnrich?: SapFlowEnrichResult | null,
): string | undefined {
  if (unit.comment && unit.comment.trim()) return unit.comment.trim();

  const shortTbl = (t: string) => {
    const live = liveEnrich?.tableLabels?.[t];
    if (live) return live.slice(0, 12);
    const n = graph.nodes.find((nd) => (nd.kind === 'table_read' || nd.kind === 'table_write') && nd.title === t);
    if (n?.subtitle && !n.subtitle.startsWith('自定义 Z* 表') && !n.subtitle.startsWith('SAP 数据表')) {
      return n.subtitle.slice(0, 12);
    }
    return t;
  };
  const shortFm = (fn: string) => {
    const live = liveEnrich?.fmLabels?.[fn];
    return live ? live.slice(0, 14) : fn;
  };

  const parts: string[] = [];
  if (unit.readTables.length > 0) {
    const first = shortTbl(unit.readTables[0]);
    const extra = unit.readTables.length > 1 ? `等${unit.readTables.length}表` : '';
    parts.push(`读「${first}」${extra}`);
  }
  if (unit.bapiCalls.length > 0) {
    const first = shortFm(unit.bapiCalls[0]);
    const extra = unit.bapiCalls.length > 1 ? `等${unit.bapiCalls.length}接口` : '';
    parts.push(`调「${first}」${extra}`);
  }
  if (unit.writeTables.length > 0) {
    parts.push(`写「${shortTbl(unit.writeTables[0])}」`);
  }
  if (unit.throws.length > 0) {
    parts.push(`含${unit.throws.length}处校验拦截`);
  }
  if (parts.length === 0 && unit.callsUnits.length > 0) {
    parts.push(`编排 ${unit.callsUnits.slice(0, 3).join(' → ')}`);
  }

  if (parts.length === 0) {
    const unitNodes = graph.nodes.filter((n) => n.unitId === unit.id && n.lane === 'center');
    if (unitNodes.some((n) => n.kind === 'output')) return '输出 ALV 报表展示';
    if (unitNodes.some((n) => n.kind === 'loop')) return '遍历处理内表数据';
    if (unitNodes.some((n) => n.kind === 'branch')) return '条件校验与分支处理';
    return undefined;
  }

  return parts.join(' → ');
}

export function estimateTokensRough(text: string): number {
  if (!text) return 0;
  let cjk = 0;
  let other = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code >= 0x4e00 && code <= 0x9fff) cjk += 1;
    else other += 1;
  }
  return Math.ceil(cjk * 1.4 + other / 3.8);
}

/**
 * Builds an ultra-compact system + user prompt tailored for SAP ABAP explanation with strict JSON output.
 */
export function buildCompactAiExplainPrompts(req: AbapAiExplainRequest): {
  system: string;
  user: string;
  estimatedPromptTokens: number;
} {
  const system =
    '你是资深SAP ABAP顾问。仅基于提供的源码与SAP字典事实，用极简中文解释业务目的，严禁臆测，严禁废话。' +
    '只输出严格JSON（不要markdown代码块）：' +
    '{"purpose":"15-35字业务作用","steps":["每步10-25字，最多5条"],"notes":{"模块名或L行号":"12字内简短标注"},"gotcha":"可选1句关键校验/注意点，无则省略"}';

  const glossaryLines: string[] = [];
  const g = req.glossary;
  if (g?.programTitle) glossaryLines.push(`程序标题:${g.programTitle}`);
  if (g?.tcodes?.length) glossaryLines.push(`事务码:${g.tcodes.slice(0, 4).join(',')}`);
  if (g?.tables && Object.keys(g.tables).length > 0) {
    glossaryLines.push(
      `表字典:${Object.entries(g.tables)
        .slice(0, 12)
        .map(([k, v]) => `${k}=${v}`)
        .join(';')}`,
    );
  }
  if (g?.functions && Object.keys(g.functions).length > 0) {
    glossaryLines.push(
      `函数字典:${Object.entries(g.functions)
        .slice(0, 10)
        .map(([k, v]) => `${k}=${v}`)
        .join(';')}`,
    );
  }
  if (g?.messages && Object.keys(g.messages).length > 0) {
    glossaryLines.push(
      `消息字典:${Object.entries(g.messages)
        .slice(0, 8)
        .map(([k, v]) => `${k}=${v}`)
        .join(';')}`,
    );
  }
  if (g?.textSymbols && Object.keys(g.textSymbols).length > 0) {
    glossaryLines.push(
      `文本符号:${Object.entries(g.textSymbols)
        .slice(0, 6)
        .map(([k, v]) => `TEXT-${k}=${v}`)
        .join(';')}`,
    );
  }

  const scopeHint =
    req.scope === 'overview'
      ? `总结整个对象 ${req.objectType || 'PROG'} ${req.objectName} 的核心业务作用，并在 notes 中为每个模块名给一句12字内业务标注。`
      : req.scope === 'unit'
        ? `解析 ${req.objectName} 中的模块 ${req.targetName || ''} 的业务目的与关键步骤，在 notes 中仅对重要条件/计算行号(如L105)给短标注。`
        : `解析 ${req.objectName} 选中代码片段(${req.targetName || ''})的业务目的、上下游数据含义与拦截条件。`;

  const codeBody =
    req.scope === 'overview'
      ? req.codeSlice.slice(0, 3200)
      : minifyAbapForLlm(req.codeSlice, req.scope === 'node' ? 1600 : 3000);

  const user = [
    scopeHint,
    ...(glossaryLines.length > 0 ? ['[SAP字典]', ...glossaryLines] : []),
    '[代码/骨架]',
    codeBody,
  ].join('\n');

  return {
    system,
    user,
    estimatedPromptTokens: estimateTokensRough(system) + estimateTokensRough(user),
  };
}

/**
 * Resiliently parses JSON output from any LLM provider (handles accidental ```json fences or plain fallback text).
 */
export function parseCompactAiExplainJson(rawText: string): Pick<AbapAiExplainResult, 'purpose' | 'steps' | 'notes' | 'gotcha'> {
  const trimmed = (rawText || '').trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const tryParse = (s: string): Record<string, unknown> | null => {
    try {
      const obj = JSON.parse(s);
      return obj && typeof obj === 'object' && !Array.isArray(obj) ? (obj as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  };

  let rec = tryParse(unfenced);
  if (!rec) {
    const start = unfenced.indexOf('{');
    const end = unfenced.lastIndexOf('}');
    if (start >= 0 && end > start) {
      rec = tryParse(unfenced.slice(start, end + 1));
    }
  }

  if (rec) {
    const purpose = String(rec.purpose ?? '').trim() || '已完成业务语义解析';
    const steps = Array.isArray(rec.steps)
      ? rec.steps.map((s) => String(s ?? '').trim()).filter(Boolean).slice(0, 6)
      : [];
    const notes: Record<string, string> = {};
    if (rec.notes && typeof rec.notes === 'object' && !Array.isArray(rec.notes)) {
      for (const [k, v] of Object.entries(rec.notes as Record<string, unknown>)) {
        const kk = k.trim().toUpperCase();
        const vv = String(v ?? '').trim();
        if (kk && vv) notes[kk] = vv.slice(0, 36);
      }
    }
    const gotcha = typeof rec.gotcha === 'string' && rec.gotcha.trim() ? rec.gotcha.trim() : undefined;
    return {
      purpose,
      steps,
      ...(Object.keys(notes).length > 0 ? { notes } : {}),
      ...(gotcha ? { gotcha } : {}),
    };
  }

  // Plain-text fallback when model ignores JSON formatting
  const cleanLines = unfenced
    .split(/\r?\n/)
    .map((l) => l.replace(/^[\d.\-*•\s]+/, '').trim())
    .filter(Boolean);
  return {
    purpose: (cleanLines[0] || unfenced || '未返回有效内容').slice(0, 80),
    steps: cleanLines.slice(1, 6),
  };
}
