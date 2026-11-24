import { createOpenAI } from "@ai-sdk/openai";
import { defaultModelForTier, resolveOpenRouterModel } from "@/lib/smart-match-models";

export type RenoChatProvider = "ollama" | "openrouter";

export type RenoChatModel = {
  model: ReturnType<ReturnType<typeof createOpenAI>["chat"]>;
  modelId: string;
  provider: RenoChatProvider;
};

const DEFAULT_RENO_OLLAMA_PRIMARY = "mimo-v2.6-flash";
const DEFAULT_RENO_OLLAMA_FALLBACK = "gemma4:31b";
const DEFAULT_RENO_OPENROUTER = "google/gemini-3.1-flash-lite";

const TAGS_TTL_MS = 5 * 60 * 1000;
let ollamaTagsCache: { at: number; ids: Set<string> } | null = null;

function openRouterClient(apiKey: string) {
  return createOpenAI({
    apiKey,
    baseURL: "https://openrouter.ai/api/v1",
    name: "openrouter",
  });
}

function ollamaClient(apiKey: string) {
  return createOpenAI({
    apiKey,
    baseURL: "https://ollama.com/v1",
    name: "ollama",
  });
}

function uniqueModelIds(ids: string[]) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of ids) {
    const trimmed = id.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

/** Reno chat Ollama chain: MiMo → Gemma (env-overridable). */
export function renoOllamaModelChain(): string[] {
  const primary = process.env.OLLAMA_CHAT_MODEL?.trim() || DEFAULT_RENO_OLLAMA_PRIMARY;
  const fallback =
    process.env.OLLAMA_FALLBACK_MODEL?.trim()
    || process.env.OLLAMA_MODEL?.trim()
    || DEFAULT_RENO_OLLAMA_FALLBACK;
  return uniqueModelIds([primary, fallback]);
}

async function loadOllamaCloudModelIds(apiKey: string): Promise<Set<string> | null> {
  if (ollamaTagsCache && Date.now() - ollamaTagsCache.at < TAGS_TTL_MS) {
    return ollamaTagsCache.ids;
  }
  try {
    const response = await fetch("https://ollama.com/api/tags", {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(4_000),
    });
    if (!response.ok) return ollamaTagsCache?.ids ?? null;
    const payload = await response.json() as { models?: Array<{ name?: string }> };
    const ids = new Set(
      (payload.models ?? [])
        .map((model) => model.name?.trim())
        .filter((name): name is string => Boolean(name)),
    );
    ollamaTagsCache = { at: Date.now(), ids };
    return ids;
  } catch {
    return ollamaTagsCache?.ids ?? null;
  }
}

function modelAvailable(ids: Set<string> | null, modelId: string) {
  if (!ids || ids.size === 0) return true;
  if (ids.has(modelId)) return true;
  const base = modelId.split(":")[0];
  for (const id of ids) {
    if (id === base || id.startsWith(`${base}:`)) return true;
  }
  return false;
}

/**
 * Urutan Reno chat:
 * 1) Ollama MiMo (primary)
 * 2) Ollama Gemma (fallback)
 * 3) OpenRouter Gemini Flash Lite
 *
 * Smart Match decisions/Jev tidak diubah di sini.
 */
export async function resolveRenoChatModel(): Promise<RenoChatModel | null> {
  const ollamaKey = process.env.OLLAMA_API_KEY?.trim();
  if (ollamaKey) {
    const available = await loadOllamaCloudModelIds(ollamaKey);
    for (const modelId of renoOllamaModelChain()) {
      if (!modelAvailable(available, modelId)) continue;
      return {
        model: ollamaClient(ollamaKey).chat(modelId),
        modelId,
        provider: "ollama",
      };
    }
  }

  const openRouterKey = process.env.OPEN_ROUTER_API_KEY?.trim();
  if (openRouterKey) {
    const modelId = resolveOpenRouterModel(DEFAULT_RENO_OPENROUTER, undefined, "chat")
      || defaultModelForTier("openrouter", "low", "chat");
    return {
      model: openRouterClient(openRouterKey).chat(modelId),
      modelId,
      provider: "openrouter",
    };
  }

  return null;
}
