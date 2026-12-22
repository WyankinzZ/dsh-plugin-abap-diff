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

export function buildBusinessUatChecklistPrompt(
  sessionTitle: string,
  files: TouchedObjectRecord[],
  defaultTr = readDefaultTransportPref(),
): string {
  return [
    `请站在 SAP 功能顾问与业务关键用户的视角，结合以下技术变更对象与源码逻辑，为我生成一份通俗易懂的「业务变更影响 & UAT 验收测试清单」：`,
    `- 需求/会话：${sessionTitle}`,
    ...(defaultTr ? [`- 传输请求（TR）：\`${defaultTr}\``] : []),
    '',
    '请用业务语言（避免纯代码行堆砌）输出以下 4 个部分：',
    '1. 本次改造影响到的业务流程、单据类型与关联事务码（T-Code）；',
    '2. 业务规则或校验逻辑发生了哪些变化（新增/放宽/收紧了哪些检查）；',
    '3. 需要提前准备的测试主数据或配置前置条件（如工厂、移动类型、权限、配置表）；',
    '4. 至少 3~5 条可直接发给关键用户的「UAT 测试步骤与预期结果」表格。',
    '',
    '关联变更对象：',
    ...files.map(formatObjLine),
  ].join('\n');
}

export function buildBusinessSqlPrompt(
  serverName: string,
  question: string,
  tableName?: string,
  fields: Array<{ fieldName: string; description?: string }> = [],
): string {
  const dictPreview = fields
    .slice(0, 30)
    .map((f) => `${f.fieldName}${f.description ? `(${f.description})` : ''}`)
    .join(', ');
  return [
    `请基于 SAP 系统 [${serverName}] 帮我编写并执行一条只读 ABAP SQL（SELECT）查询，用表格展示结果后顺便给出核心 SQL 以便我复制到业务查数台保存：`,
    `- 查询需求：${question}`,
    ...(tableName ? [`- 参考主表：\`${tableName}\``] : []),
    ...(dictPreview ? [`- 已知字段参考：${dictPreview}`] : []),
    '- 约束：仅允许只读 SELECT 查询（禁止 MODIFY/DELETE/UPDATE），注意 SAP 前导零及日期格式 YYYYMMDD。',
  ].join('\n');
}

export function buildBusinessComparePrompt(
  serverA: string,
  serverB: string,
  tableName: string,
  summary: { onlyA: number; onlyB: number; diff: number; same: number },
): string {
  return [
    `我在 [${serverA}] 与 [${serverB}] 上对比了表 \`${tableName}\` 的数据一致性，结果如下：`,
    `- 仅左侧 [${serverA}] 存在：${summary.onlyA} 条`,
    `- 仅右侧 [${serverB}] 存在：${summary.onlyB} 条`,
    `- 主键相同但字段值存在差异：${summary.diff} 条`,
    `- 两端完全一致：${summary.same} 条`,
    '',
    `请帮我分析这些差异是否会影响业务流程（如漏传输配置或主数据未同步），并确认应通过哪个定制/配置 TR 补齐。`,
  ].join('\n');
}

export function buildBusinessErrorDiagnosisPrompt(
  serverName: string,
  contextTitle: string,
  errorDetail: string,
): string {
  return [
    `在 SAP 系统 [${serverName}] 的业务运行中出现以下日志/异常，请用业务与功能顾问能看懂的白话帮我诊断（先给“业务操作建议”，再附必要的技术核查点）：`,
    `- 来源：${contextTitle}`,
    '```text',
    errorDetail.slice(0, 3000),
    '```',
  ].join('\n');
}

export function buildBusinessBatchCreatePrompt(
  serverName: string,
  functionName: string,
  testRun: boolean,
  paramsJson: string,
  tableName?: string,
  rowsJson?: string,
): string {
  return [
    `请在测试系统 [${serverName}] 中协助执行以下受控 BAPI / 接口${testRun ? '试跑校验（TESTRUN = X，不要正式提交）' : '测试造数'}，并汇总返回消息与生成的业务单号：`,
    `- 函数 / BAPI：\`${functionName}\``,
    `- 主参数：\`\`\`json\n${paramsJson.slice(0, 2000)}\n\`\`\``,
    ...(tableName && rowsJson
      ? [`- 行项目表 \`${tableName}\`：\`\`\`json\n${rowsJson.slice(0, 2000)}\n\`\`\``]
      : []),
  ].join('\n');
}
