/**
 * Bandingkan ranking inventori vs OpenRouter Decisions (Jev) vs chat (opsional).
 * Usage: npx tsx scripts/smart-match-eval.ts
 * Needs OPEN_ROUTER_API_KEY in env. Tidak menulis ke DB.
 */
import "dotenv/config";
import { smartMatchInput, type MatchResult } from "../lib/smart-match";
import {
  applyCodeOrder,
  buildDecisionsPayload,
  diversifyByStation,
  orderFromScoreAnswers,
  requestDecisionsRank,
} from "../lib/smart-match-decisions";
import { createOpenAI } from "@ai-sdk/openai";
import { generateText, Output } from "ai";
import { z } from "zod";

function fixtureUnits(): MatchResult[] {
  return [
    {
      id: "1", code: "JTM-CON-PAD-F-002", name: "Kios A", type: "KIOS", area: 4,
      monthlyRent: null, location: "Concourse Paid",
      preferredUses: ["F&B"], description: null, powerSupply: null, waterAccess: false,
      match: "declared",
      station: { slug: "jatimulya", name: "Jatimulya" },
    },
    {
      id: "2", code: "BEK-CON-UNP-F-008", name: "ATM Corner", type: "ATM", area: 1.6,
      monthlyRent: 2_500_000, location: "Concourse Unpaid",
      preferredUses: ["ATM"], description: null, powerSupply: "900 VA", waterAccess: false,
      match: "declared",
      station: { slug: "bekasi-barat", name: "Bekasi Barat" },
    },
    {
      id: "3", code: "CK1-CON-PAD-F-002", name: "Kios B", type: "KIOS", area: 12,
      monthlyRent: 5_000_000, location: "Concourse Paid",
      preferredUses: ["Retail"], description: null, powerSupply: "2200 VA", waterAccess: true,
      match: "declared",
      station: { slug: "cikunir-1", name: "Cikunir 1" },
    },
    {
      id: "4", code: "CWG-CON-UNP-F-002", name: "Kios C", type: "KIOS", area: 44.1,
      monthlyRent: null, location: "Concourse Unpaid",
      preferredUses: [], description: null, powerSupply: null, waterAccess: false,
      match: "review",
      station: { slug: "cawang", name: "Cawang" },
    },
  ];
}

const input = smartMatchInput.parse({
  categories: ["flexible"],
  stations: [],
  minArea: 2,
});

function top3(codes: string[]): string[] {
  return codes.slice(0, 3);
}

function jaccard(a: string[], b: string[]): number {
  const A = new Set(a);
  const B = new Set(b);
  const inter = [...A].filter((x) => B.has(x)).length;
  const union = new Set([...A, ...B]).size;
  return union === 0 ? 1 : inter / union;
}

async function chatOrder(candidates: MatchResult[], modelId: string): Promise<string[] | null> {
  const key = process.env.OPEN_ROUTER_API_KEY?.trim();
  if (!key) return null;
  const client = createOpenAI({
    apiKey: key,
    baseURL: "https://openrouter.ai/api/v1",
    name: "openrouter",
  });
  const stations = [...new Set(candidates.map((u) => u.station.slug))];
  const facts = candidates.map((unit, index) => ({
    index,
    code: unit.code,
    stationGroup: stations.indexOf(unit.station.slug),
    unitType: unit.type,
    areaM2: unit.area > 0 ? unit.area : null,
    rentPublished: unit.monthlyRent !== null,
  }));
  const schema = z.object({
    order: z.array(z.number().int().min(0).max(candidates.length - 1)).length(candidates.length),
  });
  try {
    const result = await generateText({
      model: client.chat(modelId),
      temperature: 0,
      maxOutputTokens: 96,
      abortSignal: AbortSignal.timeout(8000),
      instructions:
        'Rank units. Prefer minArea with little excess and published rent. Return {"order":[indices]} using every index once.',
      prompt: JSON.stringify({
        category: input.category,
        minArea: input.minArea,
        stationRestricted: false,
        candidates: facts,
      }),
      output: Output.object({ name: "order", description: "index order", schema }),
    });
    if (!result.output) return null;
    return result.output.order.map((i) => candidates[i].code);
  } catch (error) {
    console.error("chat fail", error instanceof Error ? error.message : error);
    return null;
  }
}

async function main() {
  const candidates = fixtureUnits();
  const inventory = candidates.map((u) => u.code);
  console.log("inventory", inventory);
  console.log("payload sample", JSON.stringify(buildDecisionsPayload(candidates, input), null, 2));

  const key = process.env.OPEN_ROUTER_API_KEY?.trim();
  if (!key) {
    console.log("SKIP live calls: OPEN_ROUTER_API_KEY missing");
    const fakeAnswers = Object.fromEntries(
      candidates.map((u, i) => [u.code, { type: "score", score: candidates.length - i, confidence: 0.9 }]),
    );
    const order = orderFromScoreAnswers(candidates, fakeAnswers);
    const units = order && applyCodeOrder(candidates, order);
    console.log("local score sort", order);
    console.log("diversify", units && diversifyByStation(units, false).map((u) => u.code));
    return;
  }

  const decisions = await requestDecisionsRank(key, candidates, input);
  console.log("jev", decisions);

  const chatModel = process.env.OPEN_ROUTER_MODEL?.trim() || "google/gemini-2.5-flash-lite";
  const chat = await chatOrder(candidates, chatModel);
  console.log("chat", chatModel, chat);

  if (decisions && chat) {
    const jTop = top3(decisions.order);
    const cTop = top3(chat);
    console.log("metrics", {
      top1Match: jTop[0] === cTop[0],
      top3Jaccard: Number(jaccard(jTop, cTop).toFixed(3)),
      jevCost: decisions.cost,
    });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
