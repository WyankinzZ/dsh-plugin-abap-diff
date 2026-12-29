import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  buildCompactAiExplainPrompts,
  parseCompactAiExplainJson,
} from '../shared/abap-flow-ai-prompt.ts';
import type {
  AbapAiExplainRequest,
  AbapAiExplainResult,
  DshLlmModelOption,
  DshLlmModelsResponse,
  SapLensLlmConfigInput,
  SapLensLlmConfigStatus,
} from '../shared/types.ts';

interface PersistedLlmConfig {
  provider: string;
  label?: string;
  baseUrl: string;
  model: string;
  apiKey: string;
  updatedAt: string;
}

const LLM_CONFIG_FILENAME = 'llm-config.json';

export function resolveLlmConfigPath(dataDir: string): string {
  return path.join(dataDir, LLM_CONFIG_FILENAME);
}

async function readPersistedLlmConfig(dataDir: string): Promise<PersistedLlmConfig | null> {
  const filePath = resolveLlmConfigPath(dataDir);
  if (!existsSync(filePath)) return null;
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedLlmConfig>;
    if (!parsed || typeof parsed !== 'object') return null;
    const baseUrl = String(parsed.baseUrl ?? '').trim().replace(/\/+$/, '');
    const model = String(parsed.model ?? '').trim();
    const apiKey = String(parsed.apiKey ?? '').trim();
    if (!baseUrl || !model || !apiKey) return null;
    return {
      provider: String(parsed.provider ?? 'custom').trim() || 'custom',
      ...(parsed.label ? { label: String(parsed.label).trim() } : {}),
      baseUrl,
      model,
      apiKey,
      updatedAt: String(parsed.updatedAt ?? ''),
    };
  } catch {
    return null;
  }
}

function readEnvLlmFallback(): PersistedLlmConfig | null {
  const customKey = (process.env.SAP_LENS_LLM_API_KEY || '').trim();
  const customBase = (process.env.SAP_LENS_LLM_BASE_URL || '').trim().replace(/\/+$/, '');
  const customModel = (process.env.SAP_LENS_LLM_MODEL || '').trim();
  if (customKey && customBase && customModel) {
    return {
      provider: 'env-custom',
      label: customModel,
      baseUrl: customBase,
      model: customModel,
      apiKey: customKey,
      updatedAt: '',
    };
  }

  const dsKey = (process.env.DEEPSEEK_API_KEY || '').trim();
  if (dsKey) {
    return {
      provider: 'deepseek',
      label: 'DeepSeek Chat',
      baseUrl: (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1').trim().replace(/\/+$/, ''),
      model: (process.env.DEEPSEEK_MODEL || 'deepseek-chat').trim(),
      apiKey: dsKey,
      updatedAt: '',
    };
  }

  const oaKey = (process.env.OPENAI_API_KEY || '').trim();
  if (oaKey) {
    return {
      provider: 'openai',
      label: 'OpenAI',
      baseUrl: (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').trim().replace(/\/+$/, ''),
      model: (process.env.OPENAI_MODEL || 'gpt-4o-mini').trim(),
      apiKey: oaKey,
      updatedAt: '',
    };
  }

  return null;
}

export async function resolveEffectiveDirectLlmConfig(dataDir: string): Promise<PersistedLlmConfig | null> {
  const persisted = await readPersistedLlmConfig(dataDir);
  if (persisted) return persisted;
  return readEnvLlmFallback();
}

export async function getStandaloneLlmConfigStatus(dataDir: string): Promise<SapLensLlmConfigStatus> {
  const persisted = await readPersistedLlmConfig(dataDir);
  if (persisted) {
    return {
      configured: true,
      source: 'file',
      provider: persisted.provider,
      label: persisted.label || persisted.model,
      baseUrl: persisted.baseUrl,
      model: persisted.model,
      hasApiKey: true,
    };
  }
  const envCfg = readEnvLlmFallback();
  if (envCfg) {
    return {
      configured: true,
      source: 'env',
      provider: envCfg.provider,
      label: envCfg.label || envCfg.model,
      baseUrl: envCfg.baseUrl,
      model: envCfg.model,
      hasApiKey: true,
    };
  }
  return {
    configured: false,
    source: 'none',
    provider: 'deepseek',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    hasApiKey: false,
  };
}

export async function saveStandaloneLlmConfig(
  dataDir: string,
  input: SapLensLlmConfigInput,
): Promise<SapLensLlmConfigStatus> {
  const filePath = resolveLlmConfigPath(dataDir);
  if (input.clear) {
    await fs.unlink(filePath).catch(() => {});
    return getStandaloneLlmConfigStatus(dataDir);
  }

  const existing = await readPersistedLlmConfig(dataDir);
  const baseUrl = String(input.baseUrl ?? existing?.baseUrl ?? '').trim().replace(/\/+$/, '');
  const model = String(input.model ?? existing?.model ?? '').trim();
  const apiKey = String(input.apiKey ?? '').trim() || existing?.apiKey || '';
  const provider = String(input.provider ?? existing?.provider ?? 'custom').trim() || 'custom';
  const label = String(input.label ?? '').trim() || model;

  if (!baseUrl || !/^https?:\/\//i.test(baseUrl)) {
    throw new Error('请填写有效的 HTTP/HTTPS 模型接口地址 (Base URL)');
  }
  if (!model) {
    throw new Error('请填写模型名称（例如 deepseek-chat 或 gpt-4o-mini）');
  }
  if (!apiKey) {
    throw new Error('请填写 API Key');
  }

  await fs.mkdir(dataDir, { recursive: true });
  const payload: PersistedLlmConfig = {
    provider,
    label,
    baseUrl,
    model,
    apiKey,
    updatedAt: new Date().toISOString(),
  };
  const tmpPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  await fs.writeFile(tmpPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  await fs.rename(tmpPath, filePath);
  if (process.platform !== 'win32') {
    await fs.chmod(filePath, 0o600).catch(() => {});
  }

  return getStandaloneLlmConfigStatus(dataDir);
}

export async function listStandaloneLlmModels(opts: {
  dataDir: string;
  includeAntigravity?: boolean;
}): Promise<DshLlmModelsResponse> {
  const models: DshLlmModelOption[] = [];
  const direct = await resolveEffectiveDirectLlmConfig(opts.dataDir);

  if (direct) {
    models.push({
      provider: direct.provider,
      model: direct.model,
      label: direct.label || `${direct.model} (直连 API)`,
      isFast: true,
    });
  }

  if (opts.includeAntigravity) {
    models.push(
      {
        provider: 'antigravity',
        model: 'background',
        label: 'Antigravity 后台解读',
        isFast: true,
      },
      {
        provider: 'antigravity',
        model: 'current',
        label: 'Antigravity 当前对话',
        isFast: true,
      },
    );
  }

  const recommended = models[0] ? { provider: models[0].provider, model: models[0].model } : undefined;
  return {
    available: models.length > 0,
    models,
    ...(recommended ? { recommended } : {}),
  };
}

/**
 * Calls any standard OpenAI-compatible `/chat/completions` endpoint (DeepSeek, OpenAI, Qwen, SiliconFlow, etc.)
 * with strict low-token prompt & JSON parsing.
 */
export async function runDirectOpenAiAbapExplain(
  dataDir: string,
  req: AbapAiExplainRequest,
): Promise<AbapAiExplainResult> {
  const cfg = await resolveEffectiveDirectLlmConfig(dataDir);
  if (!cfg) {
    throw new Error('未配置直连 AI 模型 API，请点击「模型设置」配置或切换至右侧分屏使用 Antigravity AI 解读');
  }

  const startedAt = Date.now();
  const { system, user, estimatedPromptTokens } = buildCompactAiExplainPrompts(req);
  const endpoint = cfg.baseUrl.endsWith('/chat/completions')
    ? cfg.baseUrl
    : `${cfg.baseUrl}/chat/completions`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 35_000);

  let rawJson: Record<string, unknown>;
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        temperature: 0.1,
        max_tokens: req.scope === 'node' ? 400 : 560,
      }),
      signal: controller.signal,
    });
    const text = await resp.text();
    if (!resp.ok) {
      throw new Error(`模型 API 返回 ${resp.status}：${text.slice(0, 180)}`);
    }
    rawJson = JSON.parse(text) as Record<string, unknown>;
  } finally {
    clearTimeout(timer);
  }

  const choices = Array.isArray(rawJson.choices) ? (rawJson.choices as Array<Record<string, unknown>>) : [];
  const firstMsg = choices[0]?.message as Record<string, unknown> | undefined;
  const content = typeof firstMsg?.content === 'string' ? firstMsg.content : '';
  if (!content.trim()) {
    throw new Error(`模型 ${cfg.model} 未返回有效解析文本`);
  }

  const parsed = parseCompactAiExplainJson(content);
  const usageRec = rawJson.usage as Record<string, unknown> | undefined;
  const inTok = Number(usageRec?.prompt_tokens);
  const outTok = Number(usageRec?.completion_tokens);
  const totTok = Number(usageRec?.total_tokens);

  return {
    scope: req.scope,
    ...(req.targetId ? { targetId: req.targetId } : {}),
    ...(req.targetName ? { targetName: req.targetName } : {}),
    ...parsed,
    provider: cfg.provider,
    model: cfg.model,
    usage: {
      ...(Number.isFinite(inTok) && inTok > 0 ? { inputTokens: inTok } : {}),
      ...(Number.isFinite(outTok) && outTok > 0 ? { outputTokens: outTok } : {}),
      ...(Number.isFinite(totTok) && totTok > 0 ? { totalTokens: totTok } : {}),
      estimatedPromptTokens,
    },
    durationMs: Date.now() - startedAt,
    generatedAt: new Date().toISOString(),
  };
}
