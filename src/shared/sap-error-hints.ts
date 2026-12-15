export interface SapErrorHint {
  category: string;
  title: string;
  advice: string;
}

interface ErrorPatternRule {
  category: string;
  pattern: RegExp;
  title: string;
  advice: string;
}

const ERROR_RULES: ErrorPatternRule[] = [
  {
    category: 'readonly-lock',
    pattern: /READONLY_LOCKED|只读保护锁定|readOnlyLock|禁止.*写|只读模式/i,
    title: '只读保护拦截',
    advice: '可在设置中关闭该系统的只读锁定',
  },
  {
    category: 'lock-conflict',
    pattern: /locked by|being edited|foreign lock|enqueue|MC_ENQUEUE|锁定|正在编辑/i,
    title: 'SM12 锁冲突',
    advice: '对象正被占用，请等待释放或在 SM12 检查',
  },
  {
    category: 'transport',
    pattern: /transport|TRKORR|local object|\$TMP|devclass|request required|传输请求|需指定.*TR/i,
    title: '缺少传输请求',
    advice: '非 $TMP 对象需指定 Workbench TR',
  },
  {
    category: 'authorization',
    pattern: /\b403\b|not authorized|no authorization|authority|S_DEVELOP|S_RFC|SU53|权限不足|无权/i,
    title: '权限不足 (SU53)',
    advice: '在 SAP GUI 执行 SU53 检查缺失权限',
  },
  {
    category: 'auth-token',
    pattern: /\b401\b|CSRF|logon failed|authentication|unauthorized|token.*invalid|会话过期/i,
    title: '认证 / Token 失效',
    advice: '核对 ADT 凭据或重连 MCP Server',
  },
  {
    category: 'not-found',
    pattern: /\b404\b|does not exist|not found|不存在|未找到/i,
    title: '对象不存在 (404)',
    advice: '核对对象名、函数组或 Include 路径',
  },
  {
    category: 'etag-conflict',
    pattern: /\b412\b|etag|precondition failed|version conflict|modified concurrently|并发修改/i,
    title: 'ETag 并发冲突 (412)',
    advice: '重新读取最新源码后再写入',
  },
  {
    category: 'syntax-activate',
    pattern: /syntax error|activation failed|not activated|无法激活|语法错误|激活失败/i,
    title: '语法 / 激活失败',
    advice: '运行语法检查定位报错行或未激活依赖',
  },
  {
    category: 'short-dump',
    pattern: /short dump|\bST22\b|CX_SY_|uncaught exception|ASSERTION_FAILED|运行时异常/i,
    title: '运行时 Dump (ST22)',
    advice: '在「速查 · ST22」查看调用栈',
  },
  {
    category: 'network-timeout',
    pattern: /ETIMEDOUT|ECONNREFUSED|ENOTFOUND|ECONNRESET|timeout|超时|\b50[234]\b/i,
    title: '网络异常 / 超时',
    advice: '检查内网/VPN 与 ICM 端口，或单对象重试',
  },
];

/**
 * Match a raw SAP ADT / MCP error message against known operational categories
 * and return an actionable Chinese explanation for the UI.
 */
export function explainSapError(errorText?: string | null): SapErrorHint | null {
  if (!errorText || !errorText.trim()) return null;
  for (const rule of ERROR_RULES) {
    if (rule.pattern.test(errorText)) {
      return {
        category: rule.category,
        title: rule.title,
        advice: rule.advice,
      };
    }
  }
  return null;
}
