import type { McpBehaviorCategory } from '../shared/types.ts';
import {
  asString,
  normalizeObjectType,
  parseAdtUrl,
  parseTargetPair,
  type WriteIntent,
} from './tool-registry.ts';

export interface AnalyzedMcpCall {
  category: McpBehaviorCategory;
  readOnly: boolean;
  purpose: string;
  targetLabel?: string;
  objectType?: string;
  objectName?: string;
  transport?: string;
  argsSummary: string;
}

const SENSITIVE_KEY_RE = /(?:pass(?:word|wd)?|secret|token|api[-_]?key|auth(?:orization)?|cookie|credential|private[-_]?key)/i;
const SOURCE_KEY_RE = /^(?:source|class_source|test_source|content|new_string|old_string|body|code)$/i;

export function redactSecretsInText(text: string): string {
  return text
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9\-._~+/]+=*/gi, '$1 [REDACTED]')
    .replace(
      /\b(sap-password|password|passwd|secret|token|api[-_]?key|apikey|authorization)\s*([=:])\s*([^\s"',;&}]+)/gi,
      '$1$2[REDACTED]',
    );
}

function sanitizeValue(key: string, value: unknown, depth = 0): unknown {
  if (SENSITIVE_KEY_RE.test(key)) {
    return '[REDACTED]';
  }
  if (typeof value === 'string') {
    const redacted = redactSecretsInText(value);
    const lineCount = redacted.split(/\r?\n/).length;
    if (SOURCE_KEY_RE.test(key) && redacted.length > 160) {
      return `${redacted.slice(0, 140)}… [共 ${lineCount} 行, ${redacted.length} 字符]`;
    }
    if (redacted.length > 260) {
      return `${redacted.slice(0, 240)}… [共 ${redacted.length} 字符]`;
    }
    return redacted;
  }
  if (Array.isArray(value)) {
    if (depth >= 2) return `[Array(${value.length})]`;
    const sliced = value.slice(0, 6).map((item, idx) => sanitizeValue(String(idx), item, depth + 1));
    if (value.length > 6) sliced.push(`… (+${value.length - 6} 项)`);
    return sliced;
  }
  if (value && typeof value === 'object') {
    if (depth >= 2) return '{...}';
    const out: Record<string, unknown> = {};
    const entries = Object.entries(value as Record<string, unknown>);
    for (const [k, v] of entries.slice(0, 12)) {
      if (v !== undefined) out[k] = sanitizeValue(k, v, depth + 1);
    }
    if (entries.length > 12) {
      out.__more__ = `+${entries.length - 12} 个字段`;
    }
    return out;
  }
  return value;
}

export function formatArgsSummary(rawArgs: unknown): string {
  if (!rawArgs || typeof rawArgs !== 'object') return '{}';
  try {
    const sanitized = sanitizeValue('root', rawArgs, 0);
    const json = JSON.stringify(sanitized, null, 2);
    return json.length > 1800 ? `${json.slice(0, 1800)}\n…(已截断)` : json;
  } catch {
    return '{}';
  }
}

export function summarizeToolResult(outputText: string | null, errorMessage?: string | null): string | undefined {
  if (errorMessage) {
    return redactSecretsInText(errorMessage).replace(/\s+/g, ' ').trim().slice(0, 240);
  }
  if (!outputText) return undefined;
  const cleaned = redactSecretsInText(outputText).replace(/\s+/g, ' ').trim();
  if (!cleaned) return undefined;
  const lineCount = outputText.split(/\r?\n/).length;
  if (cleaned.length <= 220) return cleaned;
  return `${cleaned.slice(0, 210)}… (共 ${lineCount} 行)`;
}

function extractPrimaryTargetFromArgs(args: Record<string, unknown>): {
  objectType?: string;
  objectName?: string;
  targetLabel?: string;
  transport?: string;
} {
  const transport = asString(args.transport);
  const url = asString(args.object_url) ?? asString(args.url);
  if (url) {
    const parsed = parseAdtUrl(url);
    if (parsed) {
      const targetLabel = `${parsed.objectType} ${parsed.objectName}${parsed.includeType ? ` (${parsed.includeType})` : ''}`;
      return {
        objectType: parsed.objectType,
        objectName: parsed.objectName,
        targetLabel,
        transport,
      };
    }
    return { targetLabel: url, transport };
  }

  const name =
    asString(args.object_name) ??
    asString(args.name) ??
    asString(args.class_name) ??
    asString(args.program_name) ??
    asString(args.interface_name) ??
    asString(args.table_name) ??
    asString(args.structure_name) ??
    asString(args.function_name) ??
    asString(args.include_name) ??
    asString(args.type_name) ??
    asString(args.package_name) ??
    asString(args.package) ??
    asString(args.app_name) ??
    asString(args.target_name);
  const rawType = asString(args.object_type) ?? asString(args.type);
  const objectType = rawType ? normalizeObjectType(rawType) : undefined;
  if (name) {
    const upperName = name.toUpperCase();
    return {
      objectType,
      objectName: upperName,
      targetLabel: objectType ? `${objectType} ${upperName}` : upperName,
      transport,
    };
  }

  const query =
    asString(args.query) ??
    asString(args.pattern) ??
    asString(args.sql) ??
    asString(args.file_path) ??
    asString(args.path) ??
    asString(args.transport);
  return {
    targetLabel: query,
    transport,
  };
}

function analyzeWriteIntentBehavior(
  intent: WriteIntent,
  args: Record<string, unknown>,
): Omit<AnalyzedMcpCall, 'argsSummary'> {
  const first = intent.targets[0];
  const targetLabel = first
    ? `${first.objectType} ${first.objectName}${first.includeType ? ` (${first.includeType})` : ''}`
    : intent.packageName
      ? `PACKAGE ${intent.packageName}`
      : undefined;
  const transport = first?.transport ?? asString(args.transport);

  if (intent.kind === 'activate' || intent.kind === 'activate-package') {
    const detail =
      intent.targets.length > 1
        ? `${intent.targets.length} 个对象 (${intent.targets
            .slice(0, 3)
            .map((t) => t.objectName)
            .join(', ')}${intent.targets.length > 3 ? '…' : ''})`
        : targetLabel ?? intent.packageName ?? 'ABAP 对象';
    return {
      category: 'activate',
      readOnly: false,
      purpose: `激活 ${detail}`,
      targetLabel: detail,
      objectType: first?.objectType,
      objectName: first?.objectName,
      transport,
    };
  }

  if (intent.kind === 'create') {
    const isClone = intent.rawToolName === 'CloneObject' || intent.rawToolName === 'SAP:create:CLONE';
    const label = targetLabel ?? 'ABAP 对象';
    return {
      category: 'create',
      readOnly: false,
      purpose: isClone ? `克隆创建 ${label}` : `新建 ${label}${first?.autoActivated ? '（含自动激活）' : ''}`,
      targetLabel,
      objectType: first?.objectType,
      objectName: first?.objectName,
      transport,
    };
  }

  if (intent.kind === 'delete') {
    const label = targetLabel ?? 'ABAP 对象';
    return {
      category: 'delete',
      readOnly: false,
      purpose: `删除 ${label}`,
      targetLabel,
      objectType: first?.objectType,
      objectName: first?.objectName,
      transport,
    };
  }

  // edit
  if (intent.rawToolName === 'RenameObject' || intent.rawToolName === 'SAP:system:rename') {
    const newName = asString(args.new_name)?.toUpperCase();
    const label = newName ? `${first?.objectName ?? ''} → ${newName}` : targetLabel ?? '对象';
    return {
      category: 'write',
      readOnly: false,
      purpose: `重命名对象 ${label}`,
      targetLabel: label,
      objectType: first?.objectType,
      objectName: newName ?? first?.objectName,
      transport,
    };
  }
  if (intent.rawToolName === 'MoveObject' || intent.rawToolName === 'SAP:system:move') {
    return {
      category: 'write',
      readOnly: false,
      purpose: `移动 ${targetLabel ?? '对象'} 至包 ${intent.packageName ?? ''}`.trim(),
      targetLabel,
      objectType: first?.objectType,
      objectName: first?.objectName,
      transport,
    };
  }
  if (intent.rawToolName === 'PrettyPrint' || intent.rawToolName === 'SAP:system:pretty_print') {
    return {
      category: 'write',
      readOnly: false,
      purpose: `格式化 ABAP 代码 ${targetLabel ?? ''}`.trim(),
      targetLabel,
      objectType: first?.objectType,
      objectName: first?.objectName,
      transport,
    };
  }
  const methodHint = first?.methodName ? ` · 方法 ${first.methodName}` : '';
  return {
    category: 'write',
    readOnly: false,
    purpose: `修改 ${targetLabel ?? 'ABAP 对象'}${methodHint}`,
    targetLabel,
    objectType: first?.objectType,
    objectName: first?.objectName,
    transport,
  };
}

function analyzeHyperfocusedSapNonWrite(
  args: Record<string, unknown>,
): Omit<AnalyzedMcpCall, 'argsSummary'> {
  const action = (asString(args.action) ?? '').toLowerCase();
  const targetStr = asString(args.target) ?? '';
  const params = (args.params && typeof args.params === 'object' ? args.params : {}) as Record<string, unknown>;
  const { kind, name } = parseTargetPair(targetStr);
  const extracted = extractPrimaryTargetFromArgs(params);
  const targetLabel = targetStr || extracted.targetLabel;
  const objectType = kind && kind !== 'OBJECT' ? normalizeObjectType(kind) : extracted.objectType;
  const objectName = name ?? extracted.objectName;

  switch (action) {
    case 'read':
      return {
        category: 'read',
        readOnly: true,
        purpose: `读取 ${targetLabel || 'SAP 对象'} 源码或元数据`,
        targetLabel,
        objectType,
        objectName,
        transport: extracted.transport,
      };
    case 'search':
    case 'grep':
    case 'find':
      return {
        category: 'search',
        readOnly: true,
        purpose: `检索 SAP 对象/引用 (${asString(params.query) ?? asString(params.pattern) ?? targetLabel ?? '全局'})`,
        targetLabel,
        objectType,
        objectName,
      };
    case 'test':
    case 'check':
      return {
        category: 'test',
        readOnly: true,
        purpose: `执行语法/ATC/单元测试 (${targetLabel || '对象'})`,
        targetLabel,
        objectType,
        objectName,
      };
    case 'analyze':
      return {
        category: 'search',
        readOnly: true,
        purpose: `分析调用链/依赖结构 (${targetLabel || '对象'})`,
        targetLabel,
        objectType,
        objectName,
      };
    case 'debug':
    case 'trace':
      return {
        category: 'debug',
        readOnly: true,
        purpose: `调试/跟踪或排查 Dump (${targetLabel || 'SAP'})`,
        targetLabel,
        objectType,
        objectName,
      };
    case 'edit':
      return {
        category: kind === 'COMPARE_SOURCE' ? 'read' : 'system',
        readOnly: kind === 'COMPARE_SOURCE',
        purpose:
          kind === 'LOCK'
            ? `锁定 SAP 对象 ${extracted.targetLabel ?? ''}`.trim()
            : kind === 'UNLOCK'
              ? `解锁 SAP 对象 ${extracted.targetLabel ?? ''}`.trim()
              : kind === 'COMPARE_SOURCE'
                ? `对比源码差异 ${extracted.targetLabel ?? ''}`.trim()
                : `执行 SAP 编辑辅助动作 (${targetLabel || 'edit'})`,
        targetLabel,
        objectType,
        objectName,
        transport: extracted.transport,
      };
    case 'transport':
      return {
        category: 'transport',
        readOnly: !/create|release|delete/i.test(targetStr),
        purpose: `传输请求(TR)操作: ${targetLabel || '查询'}`,
        targetLabel,
        transport: extracted.transport,
      };
    case 'i18n':
      return {
        category: 'read',
        readOnly: true,
        purpose: `查询多语言文本/消息类 (${asString(params.op) ?? targetLabel ?? ''})`,
        targetLabel,
        objectType,
        objectName,
      };
    case 'system':
      return {
        category: 'system',
        readOnly: true,
        purpose: `查询 SAP 系统信息/组件 (${asString(params.type) ?? targetLabel ?? ''})`,
        targetLabel,
      };
    default:
      return {
        category: 'other',
        readOnly: true,
        purpose: `调用 SAP(${action || 'unknown'}) ${targetLabel ?? ''}`.trim(),
        targetLabel,
        objectType,
        objectName,
      };
  }
}

const EXPERT_TOOL_MAP: Array<{
  pattern: RegExp;
  category: McpBehaviorCategory;
  readOnly: boolean;
  verb: string;
}> = [
  { pattern: /^GetTableContents$/i, category: 'read', readOnly: true, verb: '查询表数据预览' },
  { pattern: /^Get(Source|Program|Class|ClassInclude|ClassComponents|ClassInfo|Interface|Include|Function|FunctionGroup|Structure|Table|TypeInfo|Package|TextElements|Messages|ObjectStructure|Variants|PrettyPrinterSettings)$/i, category: 'read', readOnly: true, verb: '读取源码/元数据' },
  { pattern: /^(SearchObject|GrepObject|GrepObjects|GrepPackage|GrepPackages|FindDefinition|FindReferences|GetCallersOf|GetCalleesOf|GetCallGraph|CompareCallGraphs|AnalyzeCallGraph|GetTypeHierarchy|GetCDSDependencies|ListDependencies|CompareSource|CodeCompletion)$/i, category: 'search', readOnly: true, verb: '代码搜索/引用与依赖分析' },
  { pattern: /^(SyntaxCheck|RunATCCheck|GetATCCustomizing|RunUnitTests)$/i, category: 'test', readOnly: true, verb: '运行语法/ATC/单元测试' },
  { pattern: /^(GetTransport|GetTransportInfo|GetUserTransports|ListTransports)$/i, category: 'transport', readOnly: true, verb: '查询传输请求(TR)' },
  { pattern: /^(CreateTransport|ReleaseTransport|DeleteTransport)$/i, category: 'transport', readOnly: false, verb: '管理传输请求(TR)' },
  { pattern: /^(ExecuteABAP|RunReport|RunReportAsync|CallRFC)$/i, category: 'debug', readOnly: false, verb: '执行 ABAP 程序 / RFC 调用' },
  { pattern: /^(GetDump|ListDumps|GetTrace|ListTraces|ListSQLTraces|GetSQLTraceState|RunQuery|GetAsyncResult)$/i, category: 'debug', readOnly: true, verb: '只读 SQL 查询 / Trace / Dump 分析' },
  { pattern: /^(Debugger|AMDP)/i, category: 'debug', readOnly: false, verb: 'ABAP / AMDP 调试操作' },
  { pattern: /^(LockObject|UnlockObject|PublishServiceBinding|UnpublishServiceBinding|InstallAbapGit|InstallDummyTest|InstallZADTVSP)$/i, category: 'system', readOnly: false, verb: '锁 / 服务发布 / 安装高危操作' },
  { pattern: /^(GetSystemInfo|GetConnectionInfo|GetInstalledComponents|GetFeatures|GetAbapHelp|GetTransaction|GetInactiveObjects)$/i, category: 'system', readOnly: true, verb: '查询系统信息 / 未激活清单' },
  { pattern: /^(UI5Get|UI5List)/i, category: 'read', readOnly: true, verb: '读取 UI5 应用信息' },
  { pattern: /^(Git|ExportToFile|SaveToFile)/i, category: 'system', readOnly: true, verb: 'abapGit/导出辅助操作' },
];

export function analyzeMcpBehavior(input: {
  serverName: string;
  rawToolName: string;
  args: unknown;
  isAbapServer: boolean;
  writeIntent: WriteIntent | null;
}): AnalyzedMcpCall {
  const argsObj = (input.args && typeof input.args === 'object' ? input.args : {}) as Record<string, unknown>;
  const argsSummary = formatArgsSummary(argsObj);

  if (input.writeIntent) {
    return {
      ...analyzeWriteIntentBehavior(input.writeIntent, argsObj),
      argsSummary,
    };
  }

  if (input.isAbapServer && input.rawToolName === 'SAP') {
    return {
      ...analyzeHyperfocusedSapNonWrite(argsObj),
      argsSummary,
    };
  }

  const extracted = extractPrimaryTargetFromArgs(argsObj);

  if (input.isAbapServer) {
    for (const rule of EXPERT_TOOL_MAP) {
      if (rule.pattern.test(input.rawToolName)) {
        return {
          category: rule.category,
          readOnly: rule.readOnly,
          purpose: `${rule.verb}${extracted.targetLabel ? `: ${extracted.targetLabel}` : ''}`,
          ...extracted,
          argsSummary,
        };
      }
    }
    return {
      category: 'other',
      readOnly: !/^(create|update|write|edit|delete|deploy|import|clone|move|rename)/i.test(input.rawToolName),
      purpose: `调用 ABAP 工具 ${input.rawToolName}${extracted.targetLabel ? ` (${extracted.targetLabel})` : ''}`,
      ...extracted,
      argsSummary,
    };
  }

  // Generic non-ABAP MCP server heuristics
  const lower = input.rawToolName.toLowerCase();
  const genericTarget =
    asString(argsObj.query) ??
    asString(argsObj.topic) ??
    asString(argsObj.libraryName) ??
    asString(argsObj.url) ??
    asString(argsObj.path) ??
    asString(argsObj.file_path) ??
    asString(argsObj.name) ??
    asString(argsObj.id) ??
    asString(argsObj.title) ??
    asString(argsObj.command);

  let category: McpBehaviorCategory = 'other';
  let readOnly = true;
  let verb = '调用工具';

  if (/search|find|query|grep|lookup|resolve/i.test(lower)) {
    category = 'search';
    verb = '检索/查询';
  } else if (/get|read|list|fetch|show|inspect|view|describe/i.test(lower)) {
    category = 'read';
    verb = '读取/获取';
  } else if (/create|add|new|insert|post/i.test(lower)) {
    category = 'create';
    readOnly = false;
    verb = '创建';
  } else if (/delete|remove|drop|destroy/i.test(lower)) {
    category = 'delete';
    readOnly = false;
    verb = '删除';
  } else if (/update|edit|write|set|patch|save|upload|put|modify/i.test(lower)) {
    category = 'write';
    readOnly = false;
    verb = '修改/写入';
  } else if (/run|exec|test|check|lint|build/i.test(lower)) {
    category = 'test';
    readOnly = false;
    verb = '执行/检查';
  }

  return {
    category,
    readOnly,
    purpose: `[${input.serverName}] ${verb} ${input.rawToolName}${genericTarget ? `: ${genericTarget}` : ''}`,
    targetLabel: genericTarget,
    argsSummary,
  };
}
