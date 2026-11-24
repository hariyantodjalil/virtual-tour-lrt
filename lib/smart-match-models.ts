import { z } from "zod";

export const SMART_MATCH_TIERS = ["low", "medium", "high"] as const;
export type SmartMatchTier = (typeof SMART_MATCH_TIERS)[number];
export const OPENROUTER_MODES = ["chat", "decisions"] as const;
export type OpenRouterMode = (typeof OPENROUTER_MODES)[number];
export type SmartMatchChatProvider = "ollama" | "openrouter";
export type SmartMatchMethod = "inventory" | "ollama" | "openrouter" | "openrouter-decisions";

export type SmartMatchModelOption = {
  id: string;
  label: string;
  tier: SmartMatchTier;
  note?: string;
};

/** Model chat cocok untuk ranking JSON singkat (cepat → akurat). */
export const OPENROUTER_CHAT_MODELS: SmartMatchModelOption[] = [
  { id: "google/gemini-2.5-flash-lite", label: "Gemini 2.5 Flash Lite", tier: "low", note: "Cepat & hemat" },
  { id: "google/gemini-3.1-flash-lite", label: "Gemini 3.1 Flash Lite", tier: "low", note: "Default chat" },
  { id: "openai/gpt-4.1-nano", label: "GPT-4.1 Nano", tier: "low" },
  { id: "google/gemini-2.5-flash", label: "Gemini 2.5 Flash", tier: "medium" },
  { id: "openai/gpt-4.1-mini", label: "GPT-4.1 Mini", tier: "medium" },
  { id: "anthropic/claude-haiku-4.5", label: "Claude Haiku 4.5", tier: "medium" },
  { id: "google/gemini-2.5-pro", label: "Gemini 2.5 Pro", tier: "high" },
  { id: "openai/gpt-4.1", label: "GPT-4.1", tier: "high" },
  { id: "anthropic/claude-sonnet-4.5", label: "Claude Sonnet 4.5", tier: "high" },
];

/** Decision models — Decisions API only (bukan chat/completions). Tier-agnostic; selalu tersedia. */
export const OPENROUTER_DECISIONS_MODELS: SmartMatchModelOption[] = [
  {
    id: "typesafe/jev-1.14",
    label: "TypeSafe Jev 1.14",
    tier: "medium",
    note: "Decisions API · Score per unit",
  },
];

/** @deprecated gunakan OPENROUTER_CHAT_MODELS / OPENROUTER_DECISIONS_MODELS */
export const OPENROUTER_MATCH_MODELS = OPENROUTER_CHAT_MODELS;

export const OLLAMA_MATCH_MODELS: SmartMatchModelOption[] = [
  { id: "mimo-v2.6-flash", label: "MiMo V2.6 Flash", tier: "low", note: "Reno primary · Xiaomi MoE" },
  { id: "gemma3:4b", label: "Gemma 3 4B", tier: "low", note: "Ringan" },
  { id: "llama3.2:3b", label: "Llama 3.2 3B", tier: "low" },
  { id: "qwen2.5:3b", label: "Qwen 2.5 3B", tier: "low" },
  { id: "gemma3:12b", label: "Gemma 3 12B", tier: "medium" },
  { id: "llama3.1:8b", label: "Llama 3.1 8B", tier: "medium" },
  { id: "qwen2.5:14b", label: "Qwen 2.5 14B", tier: "medium" },
  { id: "gemma4:31b", label: "Gemma 4 31B", tier: "high", note: "Reno / Smart Match Ollama fallback" },
  { id: "qwen2.5:32b", label: "Qwen 2.5 32B", tier: "high" },
  { id: "llama3.3:70b", label: "Llama 3.3 70B", tier: "high" },
];

const openRouterChatIds = new Set(OPENROUTER_CHAT_MODELS.map((m) => m.id));
const openRouterDecisionsIds = new Set(OPENROUTER_DECISIONS_MODELS.map((m) => m.id));
const ollamaIds = new Set(OLLAMA_MATCH_MODELS.map((m) => m.id));

export const DEFAULT_DECISIONS_MODEL = "typesafe/jev-1.14";

export const smartMatchAiOptions = z.object({
  tier: z.enum(SMART_MATCH_TIERS).optional(),
  openRouterMode: z.enum(OPENROUTER_MODES).optional(),
  openRouterModel: z.string().trim().min(1).max(120).optional(),
  ollamaModel: z.string().trim().min(1).max(120).optional(),
}).strict();

export type SmartMatchAiOptions = z.infer<typeof smartMatchAiOptions>;

export function modelsForTier(
  provider: "ollama" | "openrouter-chat" | "openrouter-decisions",
  tier: SmartMatchTier,
): SmartMatchModelOption[] {
  if (provider === "openrouter-decisions") return OPENROUTER_DECISIONS_MODELS;
  const catalog = provider === "ollama" ? OLLAMA_MATCH_MODELS : OPENROUTER_CHAT_MODELS;
  return catalog.filter((model) => model.tier === tier);
}

export function defaultModelForTier(
  provider: "ollama" | "openrouter" | "openrouter-chat" | "openrouter-decisions",
  tier: SmartMatchTier,
  mode: OpenRouterMode = "decisions",
): string {
  if (provider === "ollama") {
    return modelsForTier("ollama", tier)[0]?.id ?? "gemma4:31b";
  }
  if (provider === "openrouter-decisions" || (provider === "openrouter" && mode === "decisions")) {
    return modelsForTier("openrouter-decisions", tier)[0]?.id ?? DEFAULT_DECISIONS_MODEL;
  }
  return modelsForTier("openrouter-chat", tier)[0]?.id ?? "google/gemini-3.1-flash-lite";
}

export function resolveOpenRouterMode(preferred?: OpenRouterMode): OpenRouterMode {
  return preferred ?? "decisions";
}

export function resolveOpenRouterModel(
  preferred?: string,
  tier?: SmartMatchTier,
  mode: OpenRouterMode = "decisions",
): string {
  const allow = mode === "decisions" ? openRouterDecisionsIds : openRouterChatIds;
  if (preferred && allow.has(preferred)) return preferred;
  if (tier) return defaultModelForTier("openrouter", tier, mode);
  if (mode === "decisions") return DEFAULT_DECISIONS_MODEL;
  const envDefault = process.env.OPEN_ROUTER_MODEL?.trim();
  if (envDefault && openRouterChatIds.has(envDefault)) return envDefault;
  return envDefault || "google/gemini-3.1-flash-lite";
}

export function resolveOllamaModel(preferred?: string, tier?: SmartMatchTier): string {
  const envDefault = process.env.OLLAMA_MODEL?.trim();
  if (preferred && ollamaIds.has(preferred)) return preferred;
  if (tier) return defaultModelForTier("ollama", tier);
  if (envDefault && ollamaIds.has(envDefault)) return envDefault;
  return envDefault || "gemma4:31b";
}

export function isAllowedOllamaModel(id: string): boolean {
  return ollamaIds.has(id);
}

export function isAllowedOpenRouterModel(id: string, mode: OpenRouterMode = "decisions"): boolean {
  return mode === "decisions" ? openRouterDecisionsIds.has(id) : openRouterChatIds.has(id);
}

/** Legacy helper — chat catalog only. */
export function isAllowedOpenRouterChatModel(id: string): boolean {
  return openRouterChatIds.has(id);
}
