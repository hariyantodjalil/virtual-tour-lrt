import "server-only";
import { createOpenAI } from "@ai-sdk/openai";
import { generateText, Output } from "ai";
import { z } from "zod";
import type { MatchResult, SmartMatchInput } from "./smart-match";
import { providerMatchCriteria, type MatchCriteria } from "./smart-match-criteria";
import {
  applyCodeOrder,
  diversifyByStation,
  requestDecisionsRank,
} from "./smart-match-decisions";
import {
  resolveOllamaModel,
  resolveOpenRouterMode,
  resolveOpenRouterModel,
  type SmartMatchAiOptions,
  type SmartMatchChatProvider,
  type SmartMatchMethod,
} from "./smart-match-models";

const orderSchema = z.object({
  order: z.array(z.number().int().nonnegative()).min(2).max(6),
}).strict();

type MatchOrder = {
  units: MatchResult[];
  method: SmartMatchMethod;
  model: string;
};

const CHAT_INSTRUCTIONS =
  "Rank the supplied eligible commercial lease units. Use only supplied facts. "
  + "Prefer meeting the minimum area with little excess and a published rent. "
  + "Respect the supplied business criteria. "
  + 'Return JSON only as {"order":[indices]}, using every supplied index exactly once. '
  + "Do not invent diversification; the server applies station diversification after ranking.";

let ollamaRetryAt = 0;

function buildUserPrompt(candidates: MatchResult[], input: SmartMatchInput, criteria: MatchCriteria): string {
  const stations = [...new Set(candidates.map(unit => unit.station.slug))];
  const facts = candidates.map((unit, index) => ({
    index,
    code: unit.code,
    stationGroup: stations.indexOf(unit.station.slug),
    unitType: unit.type,
    areaM2: unit.area > 0 ? unit.area : null,
    monthlyRentIdr: unit.monthlyRent,
      location: unit.location,
      floor: unit.floor ?? null,
      nearestExit: unit.nearestExit ?? null,
      nearbyFacilities: unit.nearbyFacilities?.slice(0, 8) ?? [],
      powerSupply: unit.powerSupply ?? null,
      waterAccess: unit.waterAccess ?? null,
      airConditioning: unit.airConditioning ?? false,
  }));
  return JSON.stringify({
    request: providerMatchCriteria(input, criteria),
    candidates: facts,
  });
}

function applyIndexOrder(candidates: MatchResult[], order: number[]): MatchResult[] | null {
  if (
    order.length !== candidates.length
    || new Set(order).size !== order.length
    || order.some(index => index >= candidates.length)
  ) {
    return null;
  }
  return order.map(index => candidates[index]);
}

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

async function requestChatMatchOrder(
  provider: SmartMatchChatProvider,
  apiKey: string,
  modelId: string,
  prompt: string,
  candidateCount: number,
  signal: AbortSignal,
): Promise<{ order: number[] } | null> {
  const client = provider === "ollama" ? ollamaClient(apiKey) : openRouterClient(apiKey);
  const schema = z.object({
    order: z.array(z.number().int().min(0).max(candidateCount - 1)).length(candidateCount),
  }).strict();

  try {
    const result = await generateText({
      model: client.chat(modelId),
      instructions: CHAT_INSTRUCTIONS,
      prompt,
      temperature: 0,
      maxOutputTokens: 96,
      maxRetries: 0,
      abortSignal: AbortSignal.any([signal, AbortSignal.timeout(provider === "ollama" ? 8000 : 5000)]),
      output: Output.object({
        name: "smart_match_order",
        description: "Permutation of candidate indices",
        schema,
      }),
    });
    if (!result.output) return null;
    const parsed = orderSchema.safeParse(result.output);
    return parsed.success ? parsed.data : null;
  } catch (error) {
    if (
      provider === "ollama"
      && error
      && typeof error === "object"
      && "statusCode" in error
      && error.statusCode === 429
    ) {
      ollamaRetryAt = Date.now() + 60_000;
    }
    return null;
  }
}

function finalizeRank(
  ordered: MatchResult[],
  input: SmartMatchInput,
  method: SmartMatchMethod,
  model: string,
): MatchOrder {
  return {
    units: diversifyByStation(ordered, Boolean(input.station)),
    method,
    model,
  };
}

type RankOptions = {
  criteria: MatchCriteria;
  signal: AbortSignal;
  ai?: SmartMatchAiOptions;
  reserveProvider: (provider: SmartMatchChatProvider) => Promise<boolean>;
};

async function tryOllamaRank(
  candidates: MatchResult[],
  input: SmartMatchInput,
  prompt: string,
  ollamaModel: string,
  options: RankOptions,
): Promise<MatchOrder | null> {
  const ollamaKey = process.env.OLLAMA_API_KEY?.trim();
  if (!ollamaKey || Date.now() < ollamaRetryAt || options.signal.aborted || !await options.reserveProvider("ollama")) return null;
  const response = await requestChatMatchOrder("ollama", ollamaKey, ollamaModel, prompt, candidates.length, options.signal);
  const units = response && applyIndexOrder(candidates, response.order);
  return units ? finalizeRank(units, input, "ollama", ollamaModel) : null;
}

async function tryOpenRouterRank(
  candidates: MatchResult[],
  input: SmartMatchInput,
  prompt: string,
  openRouterMode: ReturnType<typeof resolveOpenRouterMode>,
  openRouterModel: string,
  options: RankOptions,
): Promise<MatchOrder | null> {
  const openRouterKey = process.env.OPEN_ROUTER_API_KEY?.trim();
  if (!openRouterKey || options.signal.aborted || !await options.reserveProvider("openrouter")) return null;

  if (openRouterMode === "decisions") {
    const ranked = await requestDecisionsRank(openRouterKey, candidates, input, openRouterModel, options.criteria, options.signal);
    const units = ranked && applyCodeOrder(candidates, ranked.order);
    return units ? finalizeRank(units, input, "openrouter-decisions", ranked.model) : null;
  }

  const response = await requestChatMatchOrder("openrouter", openRouterKey, openRouterModel, prompt, candidates.length, options.signal);
  const units = response && applyIndexOrder(candidates, response.order);
  return units ? finalizeRank(units, input, "openrouter", openRouterModel) : null;
}

/**
 * Cascade (setelah hard filter inventori):
 * - mode decisions (default prod): OpenRouter Jev Decisions → Ollama chat → inventori
 * - mode chat (lab lokal): Ollama chat → OpenRouter chat → inventori
 * Reno chat cascade (MiMo→Gemma→Flash) terpisah di lib/reno-chat-model.ts.
 */
export async function rerankMatchUnits(
  candidates: MatchResult[],
  input: SmartMatchInput,
  options: RankOptions,
): Promise<MatchOrder | null> {
  if (candidates.length < 2 || candidates.length > 6) return null;

  const { ai } = options;
  const prompt = buildUserPrompt(candidates, input, options.criteria);
  const ollamaModel = resolveOllamaModel(ai?.ollamaModel, ai?.tier);
  const openRouterMode = resolveOpenRouterMode(ai?.openRouterMode);
  const openRouterModel = resolveOpenRouterModel(ai?.openRouterModel, ai?.tier, openRouterMode);

  if (openRouterMode === "decisions") {
    return (
      await tryOpenRouterRank(candidates, input, prompt, openRouterMode, openRouterModel, options)
      ?? await tryOllamaRank(candidates, input, prompt, ollamaModel, options)
    );
  }

  return (
    await tryOllamaRank(candidates, input, prompt, ollamaModel, options)
    ?? await tryOpenRouterRank(candidates, input, prompt, openRouterMode, openRouterModel, options)
  );
}
