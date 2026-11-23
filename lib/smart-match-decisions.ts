import { z } from "zod";
import type { MatchResult, SmartMatchInput } from "./smart-match";
import { DEFAULT_DECISIONS_MODEL } from "./smart-match-models";
import { providerMatchCriteria, type MatchCriteria } from "./smart-match-criteria";

const SCORE_CRITERIA = [
  "Poor fit relative to the request",
  "Acceptable fit with clear compromises",
  "Good fit: meets needs with little excess",
  "Excellent fit: meets needs, published rent, minimal excess",
] as const;

const scoreAnswerSchema = z.object({
  type: z.literal("score"),
  score: z.number(),
  confidence: z.number().optional(),
  probabilities: z.record(z.string(), z.number()).optional(),
}).passthrough();

const decisionsResponseSchema = z.object({
  id: z.string().optional(),
  model: z.string().optional(),
  answers: z.record(z.string(), z.unknown()),
  usage: z.object({
    input_tokens: z.number().optional(),
    output_tokens: z.number().optional(),
    cost: z.number().optional(),
  }).optional(),
}).passthrough();

export type DecisionsRankResult = {
  order: string[];
  model: string;
  cost?: number;
};

function stationGroups(candidates: MatchResult[]): Map<string, number> {
  const stations = [...new Set(candidates.map((unit) => unit.station.slug))];
  return new Map(stations.map((slug, index) => [slug, index]));
}

export function buildDecisionsPayload(
  candidates: MatchResult[],
  input: SmartMatchInput,
  modelId = DEFAULT_DECISIONS_MODEL,
  criteria?: MatchCriteria,
) {
  const groups = stationGroups(candidates);
  const units: Record<string, {
    unitType: string;
    areaM2: number | null;
    monthlyRentIdr: number | null;
    location: string;
    floor: string | null;
    nearestExit: string | null;
    nearbyFacilities: string[];
    powerSupply: string | null;
    waterAccess: boolean | null;
    airConditioning: boolean;
    stationGroup: number;
  }> = {};
  const questions: Record<string, {
    type: "score";
    instructions: string;
    criteria: readonly string[];
  }> = {};

  for (const unit of candidates) {
    units[unit.code] = {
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
      stationGroup: groups.get(unit.station.slug) ?? 0,
    };
    questions[unit.code] = {
      type: "score",
      instructions:
        `How well does commercial unit \`units.${unit.code}\` fit \`request\` for lease matching? `
        + "Prefer meeting minArea with little excess area and a published rent. "
        + "Respect the supplied business criteria. "
        + "Use only supplied facts.",
      criteria: SCORE_CRITERIA,
    };
  }

  return {
    model: modelId,
    state: {
      request: providerMatchCriteria(input, criteria),
      units,
    },
    questions,
  };
}

export function orderFromScoreAnswers(
  candidates: MatchResult[],
  answers: Record<string, unknown>,
): string[] | null {
  const scored: Array<{ code: string; score: number; confidence: number; inventoryIndex: number }> = [];

  for (const [index, unit] of candidates.entries()) {
    const raw = answers[unit.code];
    const parsed = scoreAnswerSchema.safeParse(raw);
    if (!parsed.success) return null;
    scored.push({
      code: unit.code,
      score: parsed.data.score,
      confidence: parsed.data.confidence ?? 0,
      inventoryIndex: index,
    });
  }

  if (scored.length !== candidates.length) return null;

  scored.sort((a, b) =>
    b.score - a.score
    || b.confidence - a.confidence
    || a.inventoryIndex - b.inventoryIndex
  );

  return scored.map((row) => row.code);
}

/** Diversify first slots across station groups when equally suitable / station not locked. */
export function diversifyByStation(units: MatchResult[], stationRestricted: boolean): MatchResult[] {
  if (stationRestricted || units.length < 2) return units;
  const remaining = [...units];
  const picked: MatchResult[] = [];
  const seen = new Set<string>();

  while (remaining.length && picked.length < 3) {
    const nextIndex = remaining.findIndex((unit) => !seen.has(unit.station.slug));
    const index = nextIndex >= 0 ? nextIndex : 0;
    const [unit] = remaining.splice(index, 1);
    picked.push(unit);
    seen.add(unit.station.slug);
  }

  return [...picked, ...remaining];
}

export function applyCodeOrder(candidates: MatchResult[], order: string[]): MatchResult[] | null {
  if (
    order.length !== candidates.length
    || new Set(order).size !== order.length
  ) {
    return null;
  }
  const byCode = new Map(candidates.map((unit) => [unit.code, unit]));
  const ordered: MatchResult[] = [];
  for (const code of order) {
    const unit = byCode.get(code);
    if (!unit) return null;
    ordered.push(unit);
  }
  return ordered;
}

export async function requestDecisionsRank(
  apiKey: string,
  candidates: MatchResult[],
  input: SmartMatchInput,
  modelId = DEFAULT_DECISIONS_MODEL,
  criteria?: MatchCriteria,
  signal?: AbortSignal,
): Promise<DecisionsRankResult | null> {
  const payload = buildDecisionsPayload(candidates, input, modelId, criteria);
  const timeout = AbortSignal.timeout(5000);

  try {
    const response = await fetch("https://openrouter.ai/api/alpha/decisions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "https://lrtjabodebek.co.id",
        "X-Title": "LRT Jabodebek Smart Match",
      },
      body: JSON.stringify(payload),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (!response.ok) return null;
    const json: unknown = await response.json();
    const parsed = decisionsResponseSchema.safeParse(json);
    if (!parsed.success) return null;

    const order = orderFromScoreAnswers(candidates, parsed.data.answers);
    if (!order) return null;

    return {
      order,
      model: parsed.data.model ?? modelId,
      cost: parsed.data.usage?.cost,
    };
  } catch {
    return null;
  }
}
