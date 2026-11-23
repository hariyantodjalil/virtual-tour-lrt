import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  defaultModelForTier,
  isAllowedOllamaModel,
  isAllowedOpenRouterModel,
  resolveOpenRouterMode,
  smartMatchAiOptions,
  type OpenRouterMode,
  type SmartMatchAiOptions,
  type SmartMatchTier,
} from "./smart-match-models";

const STORE_PATH = path.join(process.cwd(), ".data", "smart-match-ai.json");

export type SmartMatchAiSettings = {
  tier: SmartMatchTier;
  openRouterMode: OpenRouterMode;
  ollamaModel: string;
  openRouterModel: string;
  updatedBy: string | null;
  updatedAt: string | null;
};

const DEFAULTS: SmartMatchAiSettings = {
  tier: "low",
  openRouterMode: "decisions",
  ollamaModel: defaultModelForTier("ollama", "low"),
  openRouterModel: defaultModelForTier("openrouter", "low", "decisions"),
  updatedBy: null,
  updatedAt: null,
};

let cache: SmartMatchAiSettings | null = null;

function normalize(raw: unknown): SmartMatchAiSettings {
  const parsed = smartMatchAiOptions.safeParse(raw ?? {});
  const tier = (parsed.success && parsed.data.tier) || DEFAULTS.tier;
  const openRouterMode = resolveOpenRouterMode(
    parsed.success ? parsed.data.openRouterMode : undefined,
  );
  const ollamaModel =
    parsed.success && parsed.data.ollamaModel && isAllowedOllamaModel(parsed.data.ollamaModel)
      ? parsed.data.ollamaModel
      : defaultModelForTier("ollama", tier);
  const openRouterModel =
    parsed.success
    && parsed.data.openRouterModel
    && isAllowedOpenRouterModel(parsed.data.openRouterModel, openRouterMode)
      ? parsed.data.openRouterModel
      : defaultModelForTier("openrouter", tier, openRouterMode);
  const meta = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  return {
    tier,
    openRouterMode,
    ollamaModel,
    openRouterModel,
    updatedBy: typeof meta.updatedBy === "string" ? meta.updatedBy : null,
    updatedAt: typeof meta.updatedAt === "string" ? meta.updatedAt : null,
  };
}

async function readStore(): Promise<SmartMatchAiSettings> {
  try {
    const text = await readFile(STORE_PATH, "utf8");
    return normalize(JSON.parse(text));
  } catch {
    return { ...DEFAULTS };
  }
}

export async function getSmartMatchAiSettings(): Promise<SmartMatchAiSettings> {
  if (cache) return cache;
  cache = await readStore();
  return cache;
}

export async function updateSmartMatchAiSettings(
  input: SmartMatchAiOptions,
  updatedBy: string | null,
): Promise<SmartMatchAiSettings> {
  const next = normalize({
    ...input,
    updatedBy,
    updatedAt: new Date().toISOString(),
  });
  await mkdir(path.dirname(STORE_PATH), { recursive: true });
  await writeFile(STORE_PATH, JSON.stringify(next, null, 2), "utf8");
  cache = next;
  return next;
}

/** Opsi AI aktif untuk runtime Smart Match (lab lokal). */
export async function resolveRuntimeSmartMatchAi(): Promise<SmartMatchAiOptions | undefined> {
  if (process.env.NODE_ENV !== "development") return undefined;
  const settings = await getSmartMatchAiSettings();
  return {
    tier: settings.tier,
    openRouterMode: settings.openRouterMode,
    ollamaModel: settings.ollamaModel,
    openRouterModel: settings.openRouterModel,
  };
}
