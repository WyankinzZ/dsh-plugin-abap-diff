import type { TouchedObjectRecord } from '../shared/types.ts';

const DEFAULT_TR_KEY = 'abap-diff:default-transport';

export function readDefaultTransportPref(): string {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(DEFAULT_TR_KEY) ?? '';
    }
  } catch {
    // ignore storage errors
  }
  return '';
}

export function writeDefaultTransportPref(tr: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const cleaned = tr.trim().toUpperCase();
      if (cleaned) window.localStorage.setItem(DEFAULT_TR_KEY, cleaned);
      else window.localStorage.removeItem(DEFAULT_TR_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function formatObjLine(r: TouchedObjectRecord): string {
  const inc = r.includeType ? ` (${r.includeType})` : '';
  const tr = r.transport ? ` · TR: ${r.transport}` : '';
  return `- [${r.serverName}] ${r.objectType} ${r.objectName}${inc}${tr}`;
}

export function buildBatchActivatePrompt(
  files: TouchedObjectRecord[],
  defaultTr = readDefaultTransportPref(),
): string {
  const inactive = files.filter((f) => f.active === false);
  const targets = inactive.length > 0 ? inactive : files;
  return [
    `请帮我在 SAP 系统中按依赖顺序批量激活以下 ABAP 对象，并确认激活后无语法错误或遗漏依赖：`,
    ...(defaultTr ? [`- 优先关联传输请求（TR）：\`${defaultTr}\``] : []),
    '',
    ...targets.map(formatObjLine),
  ].join('\n');
}

export function buildFixQualityPrompt(files: TouchedObjectRecord[]): string {
  const issues = files.filter((f) => {
    const q = f.quality;
    if (!q) return false;
    return [q.syntax, q.atc, q.unitTest].some(
      (b) => b && (b.status === 'fail' || b.status === 'error' || b.status === 'warn'),
    );
  });
  const targets = issues.length > 0 ? issues : files;
  return [
    `请帮我逐一修复以下 ABAP 对象的语法 / ATC / 单元测试问题，修复后重新运行对应检查验证全部通过：`,
    '',
    ...targets.map((r) => {
      const notes: string[] = [];
      if (r.quality?.syntax && r.quality.syntax.status !== 'pass') {
        notes.push(`语法: ${r.quality.syntax.summary}`);
      }
      if (r.quality?.atc && r.quality.atc.status !== 'pass') {
        notes.push(`ATC: ${r.quality.atc.summary}`);
      }
      if (r.quality?.unitTest && r.quality.unitTest.status !== 'pass') {
        notes.push(`单测: ${r.quality.unitTest.summary}`);
      }
      return `${formatObjLine(r)}${notes.length > 0 ? ` — 问题: ${notes.join(' | ')}` : ''}`;
    }),
  ].join('\n');
}

export function buildAddUnitTestsPrompt(
  files: TouchedObjectRecord[],
  extra?: { methodNames?: string[]; unifiedPatch?: string },
): string {
  const testable = files.filter((f) =>
    ['CLAS', 'PROG', 'FUGR', 'FUNC'].includes(f.objectType.toUpperCase()),
  );
  const targets = testable.length > 0 ? testable : files;
  return [
    `请为以下修改过的 ABAP 对象补充或完善 ABAP Unit 单元测试（覆盖核心正常分支与边界异常分支），写完后运行 RunUnitTests 验证通过：`,
    ...targets.map(formatObjLine),
    ...(extra?.methodNames && extra.methodNames.length > 0
      ? ['', `本次重点改动结构：${extra.methodNames.join('、')}`]
      : []),
    ...(extra?.unifiedPatch?.trim()
      ? ['', '```diff', extra.unifiedPatch.trim().slice(0, 4000), '```']
      : []),
  ].join('\n');
}

export function buildTsChecklistPrompt(
  sessionTitle: string,
  files: TouchedObjectRecord[],
  defaultTr = readDefaultTransportPref(),
): string {
  return [
    `请根据以下 ABAP 变更清单，帮我整理一份可直接粘贴到技术设计说明书（TS）或提测单的「开发对象清单 & 自测要点」：`,
    `- 需求/会话：${sessionTitle}`,
    ...(defaultTr ? [`- 传输请求（TR）：\`${defaultTr}\``] : []),
    '',
    '| 系统 | 对象类型 | 对象名 | 变更类型 | TR | 激活 | 增删行 |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...files.map(
      (r) =>
        `| ${r.serverName} | ${r.objectType} | ${r.objectName}${r.includeType ? `.${r.includeType}` : ''} | ${r.changeKind} | ${r.transport || defaultTr || '-'} | ${r.active === true ? '已激活' : r.active === false ? '未激活' : '-'} | +${r.additions}/-${r.deletions} |`,
    ),
  ].join('\n');
}
