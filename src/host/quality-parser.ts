import type { QualityCheckBadge, QualityCheckKind } from '../shared/types.ts';
import {
  asString,
  buildShadowFilePath,
  normalizeObjectType,
  parseAdtUrl,
  parseTargetPair,
} from './tool-registry.ts';

export interface QualityCheckIntent {
  kind: QualityCheckKind;
  serverName: string;
  objectType: string;
  objectName: string;
  includeType?: string;
  parent?: string;
  filePath: string;
}

function resolveTargetFromArgs(
  serverName: string,
  args: Record<string, unknown>,
  rawTargetStr?: string,
): Omit<QualityCheckIntent, 'kind'> | null {
  const url = asString(args.object_url) ?? asString(args.url);
  if (url) {
    const parsed = parseAdtUrl(url);
    if (parsed) {
      return {
        serverName,
        objectType: parsed.objectType,
        objectName: parsed.objectName,
        includeType: parsed.includeType,
        parent: parsed.parent,
        filePath: buildShadowFilePath(serverName, parsed),
      };
    }
  }

  const pair = rawTargetStr ? parseTargetPair(rawTargetStr) : { kind: '', name: undefined };
  const rawType =
    asString(args.object_type) ??
    (pair.kind && !/^(SYNTAX|ATC|UNIT|TEST|CHECK)$/i.test(pair.kind) ? pair.kind : undefined) ??
    (asString(args.class_name) ? 'CLAS' : asString(args.program_name) ? 'PROG' : undefined);
  const rawName =
    asString(args.name) ??
    asString(args.object_name) ??
    asString(args.class_name) ??
    asString(args.program_name) ??
    pair.name;

  if (!rawName) return null;
  const objectType = normalizeObjectType(rawType ?? 'OBJ');
  const objectName = rawName.toUpperCase();
  const includeType = asString(args.include)?.toLowerCase();
  const parent = asString(args.parent)?.toUpperCase();
  return {
    serverName,
    objectType,
    objectName,
    includeType: includeType && includeType !== 'main' ? includeType : undefined,
    parent,
    filePath: buildShadowFilePath(serverName, {
      objectType,
      objectName,
      includeType,
      parent,
    }),
  };
}

export function resolveQualityCheckIntent(
  serverName: string,
  rawToolName: string,
  rawArgs: unknown,
): QualityCheckIntent | null {
  const args = (rawArgs && typeof rawArgs === 'object' ? rawArgs : {}) as Record<string, unknown>;

  if (rawToolName === 'SyntaxCheck') {
    const target = resolveTargetFromArgs(serverName, args);
    return target ? { kind: 'syntax', ...target } : null;
  }
  if (rawToolName === 'RunATCCheck') {
    const target = resolveTargetFromArgs(serverName, args);
    return target ? { kind: 'atc', ...target } : null;
  }
  if (rawToolName === 'RunUnitTests') {
    const target = resolveTargetFromArgs(serverName, args);
    return target ? { kind: 'unitTest', ...target } : null;
  }

  if (rawToolName === 'SAP') {
    const action = (asString(args.action) ?? '').toLowerCase();
    const targetStr = asString(args.target) ?? '';
    const params = (args.params && typeof args.params === 'object' ? args.params : {}) as Record<string, unknown>;
    const pType = (asString(params.type) ?? '').toLowerCase();
    if (action !== 'test' && action !== 'check' && !(action === 'analyze' && pType.includes('syntax'))) {
      return null;
    }
    const combined = `${pType} ${targetStr.toLowerCase()}`;

    let kind: QualityCheckKind = 'unitTest';
    if (combined.includes('syntax')) kind = 'syntax';
    else if (combined.includes('atc')) kind = 'atc';
    else if (action === 'check' && !combined.includes('unit')) kind = 'syntax';

    const target = resolveTargetFromArgs(serverName, params, targetStr);
    return target ? { kind, ...target } : null;
  }

  return null;
}

function tryParseJson(text: string): unknown | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

function parseSyntaxOutput(text: string, checkedAt: string, mcpEventId?: string): QualityCheckBadge {
  const parsed = tryParseJson(text);
  if (parsed && typeof parsed === 'object') {
    const obj = !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
    const list = Array.isArray(parsed)
      ? parsed
      : obj
        ? Array.isArray(obj.errors)
          ? obj.errors
          : Array.isArray(obj.messages)
            ? obj.messages
            : Array.isArray(obj.results)
              ? obj.results
              : null
        : null;
    if (list) {
      let errors = 0;
      let warnings = 0;
      for (const item of list) {
        if (!item || typeof item !== 'object') {
          if (typeof item === 'string' && item.trim()) errors++;
          continue;
        }
        const rec = item as Record<string, unknown>;
        const sev = String(rec.severity ?? rec.type ?? rec.level ?? 'E').toUpperCase();
        if (sev === 'W' || sev === 'WARNING' || sev === 'WARN') warnings++;
        else if (sev === 'I' || sev === 'INFO') continue;
        else errors++;
      }
      if (errors > 0) {
        return { status: 'fail', summary: `${errors} 错误`, errors, warnings, checkedAt, stale: false, mcpEventId };
      }
      if (warnings > 0) {
        return { status: 'warn', summary: `${warnings} 告警`, errors: 0, warnings, checkedAt, stale: false, mcpEventId };
      }
      return { status: 'pass', summary: '通过', errors: 0, warnings: 0, checkedAt, stale: false, mcpEventId };
    }
    if (obj) {
      if (obj.hasErrors === true || obj.valid === false) {
        return { status: 'fail', summary: '存在语法错误', errors: 1, checkedAt, stale: false, mcpEventId };
      }
      if (obj.hasErrors === false || obj.valid === true) {
        return { status: 'pass', summary: '通过', errors: 0, warnings: 0, checkedAt, stale: false, mcpEventId };
      }
    }
  }

  if (/\bno\s+syntax\s+errors\b|\b0\s+errors?\b|\bsyntax\s+check\s+passed\b|语法检查通过|无语法错误/i.test(text)) {
    return { status: 'pass', summary: '通过', errors: 0, warnings: 0, checkedAt, stale: false, mcpEventId };
  }
  const errMatch = /(\d+)\s+errors?\b/i.exec(text);
  const warnMatch = /(\d+)\s+warnings?\b/i.exec(text);
  const errors = errMatch ? Number.parseInt(errMatch[1], 10) : /\bsyntax\s+error\b|语法错误/i.test(text) ? 1 : 0;
  const warnings = warnMatch ? Number.parseInt(warnMatch[1], 10) : 0;
  if (errors > 0) {
    return { status: 'fail', summary: `${errors} 错误`, errors, warnings, checkedAt, stale: false, mcpEventId };
  }
  if (warnings > 0) {
    return { status: 'warn', summary: `${warnings} 告警`, errors: 0, warnings, checkedAt, stale: false, mcpEventId };
  }
  return { status: 'pass', summary: '通过', errors: 0, warnings: 0, checkedAt, stale: false, mcpEventId };
}

function parseAtcOutput(text: string, checkedAt: string, mcpEventId?: string): QualityCheckBadge {
  const parsed = tryParseJson(text);
  if (parsed && typeof parsed === 'object') {
    const list = Array.isArray(parsed)
      ? parsed
      : ((parsed as Record<string, unknown>).findings ??
        (parsed as Record<string, unknown>).results ??
        (parsed as Record<string, unknown>).items);
    if (Array.isArray(list)) {
      let errors = 0;
      let warnings = 0;
      let infos = 0;
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const p = String(rec.priority ?? rec.severity ?? rec.level ?? '2').toUpperCase();
        if (p === '1' || p === 'E' || p === 'ERROR' || p === 'HIGH') errors++;
        else if (p === '2' || p === 'W' || p === 'WARNING' || p === 'WARN' || p === 'MEDIUM') warnings++;
        else infos++;
      }
      if (errors > 0) {
        return { status: 'fail', summary: `${errors} 错误`, errors, warnings, infos, checkedAt, stale: false, mcpEventId };
      }
      if (warnings > 0) {
        return { status: 'warn', summary: `${warnings} 告警`, errors: 0, warnings, infos, checkedAt, stale: false, mcpEventId };
      }
      return {
        status: 'pass',
        summary: infos > 0 ? `通过 (${infos} 提示)` : '通过',
        errors: 0,
        warnings: 0,
        infos,
        checkedAt,
        stale: false,
        mcpEventId,
      };
    }
  }

  if (/\b0\s+findings\b|\bno\s+findings\b|\bno\s+atc\b|无\s*ATC\s*问题/i.test(text)) {
    return { status: 'pass', summary: '通过', errors: 0, warnings: 0, checkedAt, stale: false, mcpEventId };
  }

  let errors = 0;
  let warnings = 0;
  let hasSummaryP1 = false;
  let hasSummaryP2 = false;

  for (const m of text.matchAll(/\bpriority\s*1\s*[:=]\s*(\d+)\b/gi)) {
    hasSummaryP1 = true;
    errors += Number.parseInt(m[1], 10);
  }
  for (const m of text.matchAll(/\bpriority\s*2\s*[:=]\s*(\d+)\b/gi)) {
    hasSummaryP2 = true;
    warnings += Number.parseInt(m[1], 10);
  }

  const explicitErrLabel = /\berrors?\s*[:=]\s*(\d+)\b/i.exec(text);
  const explicitErrBefore = /(\d+)\s+(?:errors?|priority\s*1)\b/i.exec(text);
  if (!hasSummaryP1 && explicitErrLabel) {
    hasSummaryP1 = true;
    errors = Number.parseInt(explicitErrLabel[1], 10);
  } else if (!hasSummaryP1 && explicitErrBefore) {
    hasSummaryP1 = true;
    errors = Number.parseInt(explicitErrBefore[1], 10);
  }

  const explicitWarnLabel = /\bwarnings?\s*[:=]\s*(\d+)\b/i.exec(text);
  const explicitWarnBefore = /(\d+)\s+(?:warnings?|priority\s*2)\b/i.exec(text);
  if (!hasSummaryP2 && explicitWarnLabel) {
    hasSummaryP2 = true;
    warnings = Number.parseInt(explicitWarnLabel[1], 10);
  } else if (!hasSummaryP2 && explicitWarnBefore) {
    hasSummaryP2 = true;
    warnings = Number.parseInt(explicitWarnBefore[1], 10);
  }

  if (!hasSummaryP1) {
    const p1Matches = text.match(/\bPriority\s*1\b(?!\s*[:=]\s*\d)|\[E\]/gi);
    if (p1Matches) errors += p1Matches.length;
  }
  if (!hasSummaryP2) {
    const p2Matches = text.match(/\bPriority\s*2\b(?!\s*[:=]\s*\d)|\[W\]/gi);
    if (p2Matches) warnings += p2Matches.length;
  }

  if (errors > 0) {
    return { status: 'fail', summary: `${errors} 错误`, errors, warnings, checkedAt, stale: false, mcpEventId };
  }
  if (warnings > 0) {
    return { status: 'warn', summary: `${warnings} 告警`, errors: 0, warnings, checkedAt, stale: false, mcpEventId };
  }
  return { status: 'pass', summary: '通过', errors: 0, warnings: 0, checkedAt, stale: false, mcpEventId };
}

function parseUnitTestOutput(text: string, checkedAt: string, mcpEventId?: string): QualityCheckBadge {
  const parsed = tryParseJson(text);
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const obj = parsed as Record<string, unknown>;
    let passed = typeof obj.passed === 'number' ? obj.passed : undefined;
    let failed = typeof obj.failed === 'number' ? obj.failed : undefined;
    const total = typeof obj.total === 'number' ? obj.total : undefined;

    if (passed === undefined && failed === undefined && Array.isArray(obj.test_classes ?? obj.methods)) {
      const items = (obj.test_classes ?? obj.methods) as Array<Record<string, unknown>>;
      passed = 0;
      failed = 0;
      for (const it of items) {
        if (!it || typeof it !== 'object') continue;
        if (typeof it.passed === 'number') passed += it.passed;
        if (typeof it.failed === 'number') failed += it.failed;
        if (Array.isArray(it.methods)) {
          for (const m of it.methods as Array<Record<string, unknown>>) {
            const st = String(m?.status ?? '').toLowerCase();
            if (st === 'fail' || st === 'failed' || st === 'error') failed++;
            else if (st === 'pass' || st === 'passed' || st === 'ok') passed++;
          }
        }
      }
    }

    if (passed !== undefined || failed !== undefined || total !== undefined) {
      const f = failed ?? 0;
      const p = passed ?? (total !== undefined ? Math.max(0, total - f) : 0);
      const t = total ?? p + f;
      if (t === 0) {
        return { status: 'warn', summary: '无单测', passed: 0, failed: 0, checkedAt, stale: false, mcpEventId };
      }
      if (f > 0) {
        return { status: 'fail', summary: `${f}/${t} 失败`, passed: p, failed: f, checkedAt, stale: false, mcpEventId };
      }
      return { status: 'pass', summary: `${p}/${t} 通过`, passed: p, failed: 0, checkedAt, stale: false, mcpEventId };
    }
  }

  if (/\bno\s+(?:unit\s+)?tests?\b|\b0\s+(?:unit\s+)?tests?\b|\b0\/0\b/i.test(text)) {
    return { status: 'warn', summary: '无单测', passed: 0, failed: 0, checkedAt, stale: false, mcpEventId };
  }

  const ratioMatch = /(\d+)\s*\/\s*(\d+)\s*(?:unit\s*)?tests?\s*passed/i.exec(text);
  if (ratioMatch) {
    const passed = Number.parseInt(ratioMatch[1], 10);
    const total = Number.parseInt(ratioMatch[2], 10);
    const failed = Math.max(0, total - passed);
    if (total === 0) {
      return { status: 'warn', summary: '无单测', passed: 0, failed: 0, checkedAt, stale: false, mcpEventId };
    }
    if (failed > 0) {
      return { status: 'fail', summary: `${failed}/${total} 失败`, passed, failed, checkedAt, stale: false, mcpEventId };
    }
    return { status: 'pass', summary: `${passed}/${total} 通过`, passed, failed: 0, checkedAt, stale: false, mcpEventId };
  }

  const passMatch = /(?:(\d+)\s+passed\b|\bpassed\s*[:=]\s*(\d+))/i.exec(text);
  const failMatch = /(?:(\d+)\s+failed\b|\bfailed\s*[:=]\s*(\d+))/i.exec(text);
  if (passMatch || failMatch) {
    const passed = passMatch ? Number.parseInt(passMatch[1] ?? passMatch[2], 10) : 0;
    const failed = failMatch ? Number.parseInt(failMatch[1] ?? failMatch[2], 10) : 0;
    const total = passed + failed;
    if (passMatch && total === 0) {
      return { status: 'warn', summary: '无单测', passed: 0, failed: 0, checkedAt, stale: false, mcpEventId };
    }
    if (failed > 0) {
      return { status: 'fail', summary: `${failed}/${total} 失败`, passed, failed, checkedAt, stale: false, mcpEventId };
    }
    if (passMatch) {
      return { status: 'pass', summary: `${passed}/${total} 通过`, passed, failed: 0, checkedAt, stale: false, mcpEventId };
    }
  }

  if (
    /\b(?:tests?|unit\s*tests?)\s+failed\b|\bfailed\b/i.test(text) &&
    !/(?:\b0\s+failed\b|\bfailed\s*[:=]\s*0\b)/i.test(text)
  ) {
    return { status: 'fail', summary: '单测失败', failed: 1, checkedAt, stale: false, mcpEventId };
  }
  return { status: 'pass', summary: '通过', checkedAt, stale: false, mcpEventId };
}

export function parseQualityCheckOutput(
  kind: QualityCheckKind,
  outputText: string | null,
  toolError: string | null,
  mcpEventId?: string,
): QualityCheckBadge {
  const checkedAt = new Date().toISOString();
  if (toolError) {
    return {
      status: 'error',
      summary: '检查失败',
      checkedAt,
      stale: false,
      mcpEventId,
    };
  }
  const text = outputText ?? '';
  if (kind === 'syntax') return parseSyntaxOutput(text, checkedAt, mcpEventId);
  if (kind === 'atc') return parseAtcOutput(text, checkedAt, mcpEventId);
  return parseUnitTestOutput(text, checkedAt, mcpEventId);
}
