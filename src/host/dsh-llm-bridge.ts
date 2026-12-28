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
} from '../shared/types.ts';
import { resolveCordisPatchPath } from './mcp-config-manager.ts';

interface DshLlmServiceLike {
  listProviders?: () => Promise<unknown[]> | unknown[];
  listModels?: (provider?: string) => Promise<unknown> | unknown;
  discoverModels?: (provider?: string) => Promise<unknown> | unknown;
  resolveModelInfo?: (provider: string, model: string) => Promise<unknown> | unknown;
  stream?: (options: Record<string, unknown>) => AsyncIterable<Record<string, unknown>>;
}

export interface DshLlmBridgeOptions {
  dshHomeDir?: string;
  configPath?: string;
  profileName?: string;
}

const FAST_MODEL_RE = /(?:flash|chat|mini|lite|haiku|fast|nano|small|turbo|v3|gpt-4o-mini|qwen.*turbo)/i;
const HEAVY_REASONING_RE = /(?:reasoner|r1|thinking|opus|o1|o3)/i;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function resolveLlmService(ctx: any): DshLlmServiceLike | null {
  if (!ctx) return null;
  try {
    const direct = ctx.get?.('llm') ?? ctx.root?.get?.('llm') ?? ctx.llm ?? ctx.root?.llm;
    if (direct && typeof direct.stream === 'function') {
      return direct as DshLlmServiceLike;
    }
  } catch {
    // Cordis context may not have llm registered in minimal test harnesses
  }
  return null;
}

function unquoteScalar(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  if (s.startsWith("'") && s.endsWith("'") && s.length >= 2) {
    return s.slice(1, -1).replace(/''/g, "'");
  }
  if (s.startsWith('"') && s.endsWith('"') && s.length >= 2) {
    try {
      return JSON.parse(s);
    } catch {
      return s.slice(1, -1);
    }
  }
  const commentIdx = s.search(/\s+#/);
  return commentIdx >= 0 ? s.slice(0, commentIdx).trim() : s;
}

function extractProviderName(raw: unknown): string {
  if (typeof raw === 'string') return raw.trim();
  if (raw && typeof raw === 'object') {
    const r = raw as Record<string, unknown>;
    return String(r.provider ?? r.id ?? r.name ?? r.route ?? '').trim();
  }
  return '';
}

function extractModelArray(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === 'object') {
    const r = raw as Record<string, unknown>;
    if (Array.isArray(r.models)) return r.models;
    if (Array.isArray(r.items)) return r.items;
    if (Array.isArray(r.data)) return r.data;
  }
  return [];
}

function normalizeModelEntry(provider: string, raw: unknown): DshLlmModelOption | null {
  if (typeof raw === 'string' && raw.trim()) {
    const model = raw.trim();
    return {
      provider,
      model,
      label: model,
      isFast: FAST_MODEL_RE.test(model) && !HEAVY_REASONING_RE.test(model),
    };
  }
  if (raw && typeof raw === 'object') {
    const rec = raw as Record<string, unknown>;
    const prov = String(rec.provider ?? provider ?? '').trim() || provider;
    const model = String(rec.id ?? rec.model ?? rec.modelId ?? rec.name ?? '').trim();
    if (!prov || !model) return null;
    const display = String(rec.displayName ?? rec.label ?? rec.name ?? model).trim() || model;
    return {
      provider: prov,
      model,
      label: display,
      isFast: FAST_MODEL_RE.test(model) && !HEAVY_REASONING_RE.test(model),
    };
  }
  return null;
}

/**
 * Parses ONLY non-secret provider & model identifiers from DSH's documented cordis.patch.yml
 * (agent-default-model and llm-* provider blocks). Never reads API keys or secrets.
 */
export function parseDshConfigModels(yamlContent: string): {
  defaultRoute?: { provider: string; model: string };
  models: DshLlmModelOption[];
} {
  const lines = (yamlContent || '').replace(/\r\n/g, '\n').split('\n');
  const models: DshLlmModelOption[] = [];
  let defaultRoute: { provider: string; model: string } | undefined;

  const pushModel = (provider: string, model: string, label?: string) => {
    const p = provider.trim();
    const m = model.trim();
    if (!p || !m) return;
    if (!models.some((x) => x.provider === p && x.model === m)) {
      models.push({
        provider: p,
        model: m,
        label: label?.trim() || m,
        isFast: FAST_MODEL_RE.test(m) && !HEAVY_REASONING_RE.test(m),
      });
    }
  };

  // Split into top/insert plugin items starting with `- id:` or `- name:`
  const starts: Array<{ lineIdx: number; indent: number }> = [];
  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const indent = raw.length - raw.trimStart().length;
    if (/^-\s+(?:id|name)\s*:/.test(trimmed) && indent <= 6) {
      starts.push({ lineIdx: i, indent });
    }
  }

  for (let s = 0; s < starts.length; s += 1) {
    const cur = starts[s];
    const nextIdx = s + 1 < starts.length ? starts[s + 1].lineIdx : lines.length;
    const blockLines = lines.slice(cur.lineIdx, nextIdx);
    const blockText = blockLines.join('\n');

    let pluginId = '';
    let pluginName = '';
    let disabled = false;
    for (const ln of blockLines) {
      const tr = ln.trim();
      const ind = ln.length - ln.trimStart().length;
      if (ind > cur.indent + 2 && !tr.startsWith('-')) continue;
      const cleaned = tr.startsWith('-') ? tr.slice(1).trim() : tr;
      const kv = /^([A-Za-z0-9_.-]+)\s*:\s*(.*)$/.exec(cleaned);
      if (!kv) continue;
      if (kv[1] === 'id') pluginId = unquoteScalar(kv[2]);
      else if (kv[1] === 'name') pluginName = unquoteScalar(kv[2]);
      else if (kv[1] === 'disabled') disabled = unquoteScalar(kv[2]).toLowerCase() === 'true';
    }
    if (disabled) continue;

    // 1. agent-default-model block
    if (/agent-default-model/i.test(pluginId) || /agent-default-model/i.test(pluginName)) {
      let prov = '';
      let mod = '';
      for (const ln of blockLines) {
        const kv = /^([A-Za-z0-9_.-]+)\s*:\s*(.+)$/.exec(ln.trim());
        if (!kv) continue;
        if (kv[1] === 'provider') prov = unquoteScalar(kv[2]);
        else if (kv[1] === 'model') mod = unquoteScalar(kv[2]);
      }
      if (prov && mod) {
        defaultRoute = { provider: prov, model: mod };
        pushModel(prov, mod);
      }
      continue;
    }

    // 2. llm-pi-ai / multi-provider gateway / custom llm-* plugin blocks
    if (/llm/i.test(pluginId) || /dsh-llm/i.test(pluginName) || /\bproviders\s*:/i.test(blockText)) {
      let providersIndent = -1;
      let currentProvider = '';
      let providerKeyIndent = -1;
      let inModelsList = false;
      let modelsIndent = -1;
      let pendingModelId = '';
      let pendingModelLabel = '';

      const flushPending = () => {
        if (currentProvider && pendingModelId) {
          pushModel(currentProvider, pendingModelId, pendingModelLabel || pendingModelId);
        }
        pendingModelId = '';
        pendingModelLabel = '';
      };

      for (const ln of blockLines) {
        const trimmed = ln.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const ind = ln.length - ln.trimStart().length;

        if (/^providers\s*:\s*$/.test(trimmed)) {
          flushPending();
          providersIndent = ind;
          currentProvider = '';
          providerKeyIndent = -1;
          inModelsList = false;
          continue;
        }

        if (providersIndent >= 0) {
          if (ind <= providersIndent) {
            flushPending();
            providersIndent = -1;
            currentProvider = '';
            inModelsList = false;
            continue;
          }

          // New provider entry directly under `providers:`
          if (
            !trimmed.startsWith('-') &&
            (providerKeyIndent < 0 || ind === providerKeyIndent) &&
            /^([A-Za-z0-9_./@-]+)\s*:\s*$/.test(trimmed)
          ) {
            flushPending();
            providerKeyIndent = ind;
            currentProvider = unquoteScalar(trimmed.replace(/:\s*$/, ''));
            inModelsList = false;
            continue;
          }

          if (currentProvider && /^models\s*:\s*$/.test(trimmed)) {
            flushPending();
            inModelsList = true;
            modelsIndent = ind;
            continue;
          }

          if (inModelsList) {
            if (ind <= modelsIndent && !trimmed.startsWith('-')) {
              flushPending();
              inModelsList = false;
              continue;
            }
            if (trimmed.startsWith('-')) {
              flushPending();
              const rest = trimmed.slice(1).trim();
              const kv = /^([A-Za-z0-9_.-]+)\s*:\s*(.+)$/.exec(rest);
              if (kv) {
                if (kv[1] === 'id' || kv[1] === 'model') pendingModelId = unquoteScalar(kv[2]);
                else if (kv[1] === 'name' || kv[1] === 'label' || kv[1] === 'displayName') {
                  pendingModelLabel = unquoteScalar(kv[2]);
                }
              } else if (rest) {
                pendingModelId = unquoteScalar(rest);
              }
            } else {
              const kv = /^([A-Za-z0-9_.-]+)\s*:\s*(.+)$/.exec(trimmed);
              if (kv) {
                if (kv[1] === 'id' || kv[1] === 'model') pendingModelId = unquoteScalar(kv[2]);
                else if (kv[1] === 'name' || kv[1] === 'label' || kv[1] === 'displayName') {
                  pendingModelLabel = unquoteScalar(kv[2]);
                }
              }
            }
          }
        }
      }
      flushPending();
    }
  }

  return { defaultRoute, models };
}

async function readModelsFromDshProfileConfigs(opts?: DshLlmBridgeOptions): Promise<{
  defaultRoute?: { provider: string; model: string };
  models: DshLlmModelOption[];
}> {
  if (!opts?.dshHomeDir && !opts?.configPath) {
    return { models: [] };
  }
  const { configPath } = resolveCordisPatchPath({
    dshHomeDir: opts.dshHomeDir || '',
    configPath: opts.configPath,
    profileName: opts.profileName,
  });
  const dir = path.dirname(configPath);
  const candidates = [configPath, path.join(dir, 'cordis.yml'), path.join(dir, 'config.yml')];
  const merged: DshLlmModelOption[] = [];
  let defaultRoute: { provider: string; model: string } | undefined;

  for (const fp of candidates) {
    if (!existsSync(fp)) continue;
    try {
      const text = await fs.readFile(fp, 'utf8');
      const parsed = parseDshConfigModels(text);
      if (parsed.defaultRoute && !defaultRoute) defaultRoute = parsed.defaultRoute;
      for (const m of parsed.models) {
        if (!merged.some((x) => x.provider === m.provider && x.model === m.model)) {
          merged.push(m);
        }
      }
    } catch {
      // ignore unreadable optional files
    }
  }

  return { defaultRoute, models: merged };
}

/**
 * Discovers all LLM providers & models configured inside the user's DSH runtime via `ctx.llm`
 * plus documented profile config (`cordis.patch.yml`), recommending the most token-efficient model by default.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function listDshLlmModels(ctx: any, opts?: DshLlmBridgeOptions): Promise<DshLlmModelsResponse> {
  const llm = resolveLlmService(ctx);
  if (!llm) {
    return { available: false, models: [] };
  }

  const models: DshLlmModelOption[] = [];
  const discoveredProviders: string[] = [];
  const pushOption = (opt: DshLlmModelOption | null) => {
    if (!opt) return;
    if (!models.some((m) => m.provider === opt.provider && m.model === opt.model)) {
      models.push(opt);
    }
  };

  // 1. Live runtime discovery via ctx.llm
  try {
    const rawProviders = typeof llm.listProviders === 'function' ? await llm.listProviders() : [];
    const providers = Array.isArray(rawProviders)
      ? rawProviders.map(extractProviderName).filter(Boolean)
      : [];
    discoveredProviders.push(...providers);

    for (const provider of providers) {
      const fns = [llm.listModels, llm.discoverModels].filter(
        (fn): fn is (p?: string) => Promise<unknown> | unknown => typeof fn === 'function',
      );
      for (const fn of fns) {
        try {
          const rawModels = await fn.call(llm, provider);
          for (const item of extractModelArray(rawModels)) {
            pushOption(normalizeModelEntry(provider, item));
          }
        } catch {
          // Try next method cleanly
        }
      }
    }

    // Some adapters return the full catalog when listModels() is called with no provider arg
    if (models.length === 0 && typeof llm.listModels === 'function') {
      try {
        const rawAll = await llm.listModels();
        for (const item of extractModelArray(rawAll)) {
          pushOption(normalizeModelEntry(providers[0] || '', item));
        }
      } catch {
        // ignore
      }
    }
  } catch {
    // Non-fatal
  }

  // 2. Active default-model service on ctx (if mounted)
  let activeDefault: { provider: string; model: string } | undefined;
  for (const key of ['agentDefaultModel', 'defaultModel', 'agent-default-model']) {
    try {
      const svc = ctx?.get?.(key) ?? ctx?.root?.get?.(key);
      if (svc && typeof svc === 'object') {
        const prov = String(svc.provider ?? svc.config?.provider ?? '').trim();
        const mod = String(svc.model ?? svc.config?.model ?? '').trim();
        if (prov && mod) {
          activeDefault = { provider: prov, model: mod };
          pushOption(normalizeModelEntry(prov, mod));
          break;
        }
      }
    } catch {
      // ignore
    }
  }

  // 3. Documented DSH profile config (`cordis.patch.yml` — non-secret provider/model IDs only)
  const fromCfg = await readModelsFromDshProfileConfigs(opts);
  if (!activeDefault && fromCfg.defaultRoute) {
    activeDefault = fromCfg.defaultRoute;
  }
  for (const m of fromCfg.models) {
    // Prefer models whose provider is actually registered in live ctx.llm (when listProviders is non-empty)
    if (discoveredProviders.length === 0 || discoveredProviders.includes(m.provider)) {
      pushOption(m);
    }
  }
  if (models.length === 0) {
    for (const m of fromCfg.models) pushOption(m);
  }

  // 4. Official DeepSeek provider fallback when provider is mounted in ctx.llm without a catalog
  if (models.length === 0 && discoveredProviders.some((p) => /deepseek/i.test(p))) {
    const dsProv = discoveredProviders.find((p) => /deepseek/i.test(p))!;
    for (const cand of ['deepseek-chat', 'deepseek-v4-flash']) {
      if (typeof llm.resolveModelInfo === 'function') {
        try {
          const info = await llm.resolveModelInfo(dsProv, cand);
          if (info) {
            pushOption(normalizeModelEntry(dsProv, cand));
          }
        } catch {
          // ignore
        }
      }
    }
    if (models.length === 0) {
      pushOption(normalizeModelEntry(dsProv, 'deepseek-chat'));
    }
  }

  // Sort token-efficient fast models first, then DSH active default
  models.sort((a, b) => {
    const score = (m: DshLlmModelOption) =>
      (m.isFast ? 20 : 0) +
      (activeDefault && m.provider === activeDefault.provider && m.model === activeDefault.model ? 8 : 0) +
      (HEAVY_REASONING_RE.test(m.model) ? -10 : 0);
    return score(b) - score(a) || a.provider.localeCompare(b.provider) || a.model.localeCompare(b.model);
  });

  const rec = models[0] ? { provider: models[0].provider, model: models[0].model } : activeDefault;
  return {
    available: models.length > 0 || Boolean(rec),
    models,
    ...(rec ? { recommended: rec } : {}),
  };
}

/**
 * Invokes the user's configured DSH model via `ctx.llm.stream` with strict token-saving constraints:
 * compact prompt, pre-fed SAP DDIC facts, low temperature, maxTokens <= 520, and structured JSON output.
 */
export async function runDshAbapAiExplain(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  req: AbapAiExplainRequest,
  opts?: DshLlmBridgeOptions,
): Promise<AbapAiExplainResult> {
  const startedAt = Date.now();
  const llm = resolveLlmService(ctx);
  if (!llm || typeof llm.stream !== 'function') {
    throw new Error('当前 DSH 运行环境未挂载模型服务 (ctx.llm)，无法直接调用模型解析');
  }

  let provider = req.provider?.trim() || '';
  let model = req.model?.trim() || '';
  if (!provider || !model) {
    const catalog = await listDshLlmModels(ctx, opts);
    if (!catalog.recommended) {
      let provHint = '';
      try {
        const rawP = typeof llm.listProviders === 'function' ? await llm.listProviders() : [];
        const names = Array.isArray(rawP) ? rawP.map(extractProviderName).filter(Boolean) : [];
        if (names.length > 0) provHint = `（已检测到 Provider: ${names.join(', ')}，但未返回模型目录）`;
      } catch {
        // ignore
      }
      throw new Error(`未在 DSH 中检测到可用的已配置模型${provHint}，请先在 DSH 设置中配置默认模型`);
    }
    provider = provider || catalog.recommended.provider;
    model = model || catalog.recommended.model;
  }

  const { system, user, estimatedPromptTokens } = buildCompactAiExplainPrompts(req);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 35_000);

  let rawOutput = '';
  let inputTokens: number | undefined;
  let outputTokens: number | undefined;
  let totalTokens: number | undefined;

  try {
    const stream = llm.stream({
      provider,
      model,
      system,
      messages: [
        {
          role: 'user',
          content: [{ type: 'text', text: user }],
        },
      ],
      maxTokens: req.scope === 'node' ? 380 : 520,
      temperature: 0.1,
      signal: controller.signal,
    });

    for await (const chunk of stream) {
      if (!chunk || typeof chunk !== 'object') continue;
      const type = String(chunk.type ?? '').toLowerCase();
      if (type === 'text-delta' || type === 'text' || type === 'content_block_delta') {
        const piece =
          typeof chunk.delta === 'string'
            ? chunk.delta
            : typeof chunk.text === 'string'
              ? chunk.text
              : typeof chunk.content === 'string'
                ? chunk.content
                : '';
        if (piece) rawOutput += piece;
      } else if (type === 'usage' || type === 'finish' || type === 'message_delta') {
        const u = (chunk.usage && typeof chunk.usage === 'object' ? chunk.usage : chunk) as Record<string, unknown>;
        const inTok = Number(u.inputTokens ?? u.promptTokens ?? u.input_tokens ?? u.prompt_tokens);
        const outTok = Number(u.outputTokens ?? u.completionTokens ?? u.output_tokens ?? u.completion_tokens);
        const totTok = Number(u.totalTokens ?? u.total_tokens);
        if (Number.isFinite(inTok) && inTok > 0) inputTokens = inTok;
        if (Number.isFinite(outTok) && outTok > 0) outputTokens = outTok;
        if (Number.isFinite(totTok) && totTok > 0) totalTokens = totTok;
      }
    }
  } finally {
    clearTimeout(timeout);
  }

  if (!rawOutput.trim()) {
    throw new Error(`模型 ${model} 未返回有效解析文本`);
  }

  const parsed = parseCompactAiExplainJson(rawOutput);
  if (totalTokens === undefined && inputTokens !== undefined && outputTokens !== undefined) {
    totalTokens = inputTokens + outputTokens;
  }

  return {
    scope: req.scope,
    ...(req.targetId ? { targetId: req.targetId } : {}),
    ...(req.targetName ? { targetName: req.targetName } : {}),
    ...parsed,
    provider,
    model,
    usage: {
      ...(inputTokens !== undefined ? { inputTokens } : {}),
      ...(outputTokens !== undefined ? { outputTokens } : {}),
      ...(totalTokens !== undefined ? { totalTokens } : {}),
      estimatedPromptTokens,
    },
    durationMs: Date.now() - startedAt,
    generatedAt: new Date().toISOString(),
  };
}
