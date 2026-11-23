/**
 * Benchmark token Reno: current (all-LLM) vs hybrid policies.
 * Satu metodologi: hitung input+output estimasi per turn di sesi mitra tipikal.
 * Estimator: ceil(chars/4) — cukup untuk banding relatif; bukan usage OpenRouter live.
 *
 * Run: npx tsx scripts/reno-token-benchmark.ts
 */
import {
  buildFallbackExplanation,
  buildFallbackUnitExplanation,
  renoInstructionsWithContext,
  type RenoMatchContext,
  type RenoUnitFocus,
} from "../lib/reno-explain";
import {
  renoFollowUpReplies,
  renoGreetingReplies,
  type RenoQuickReply,
} from "../lib/reno-chat-ux";
import {
  RENO_EXPLAIN_USER_PROMPT,
  RENO_UNIT_EXPLAIN_USER_PROMPT,
} from "../lib/reno-persona";
import { wrapRenoUserContent } from "../lib/reno-guard";

type Policy = "current" | "hybrid_safe" | "aggressive_all_chip";

type TurnKind =
  | "silent_match_explain"
  | "silent_unit_explain"
  | "chip"
  | "free_text";

type Turn = {
  id: string;
  kind: TurnKind;
  chipId?: string;
  userText: string;
  /** Estimasi output tokens bila LLM (atau panjang template bila bypass). */
  expectedOutputChars: number;
};

const RUNS = 5;

/** Estimator teks Latin/ID — relatif antar skenario. */
function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / 4);
}

function fixtureMatch(): RenoMatchContext {
  return {
    matches: [
      {
        id: "u1",
        code: "BEK-CON-UNP-F-005",
        name: "Kios Bekasi Barat 005",
        type: "KIOS",
        area: 1.6,
        monthlyRent: 7_500_000,
        location: "Concourse",
        floor: "Concourse",
        nearestExit: "Exit A",
        nearbyFacilities: ["Toilet", "Mushola", "Gate"],
        powerSupply: "2200 Watt",
        waterAccess: false,
        airConditioning: true,
        panoramaUrl: "https://cdn.example.com/pano/bekasi-barat/very-long-path/scene-01/equirect.jpg?sig=abcdefghijklmnopqrstuvwxyz0123456789",
        match: "declared",
        station: { slug: "bekasi-barat", name: "Bekasi Barat" },
      },
      {
        id: "u2",
        code: "CK2-CON-PAD-F-002",
        name: "Kios Cikunir 2 002",
        type: "KIOS",
        area: 4,
        monthlyRent: 8_000_000,
        location: "Concourse",
        floor: "Concourse",
        nearestExit: "Exit B",
        nearbyFacilities: ["Retail", "ATM"],
        powerSupply: "4000 Watt",
        waterAccess: true,
        airConditioning: true,
        panoramaUrl: "https://cdn.example.com/pano/cikunir-2/scene-02/equirect.jpg?sig=longsignaturevaluehere",
        match: "type",
        station: { slug: "cikunir-2", name: "Cikunir 2" },
      },
      {
        id: "u3",
        code: "BEK-CON-PAD-F-004",
        name: "Padatan Bekasi Barat 004",
        type: "PADATAN",
        area: 4,
        monthlyRent: 6_500_000,
        location: "Concourse",
        floor: "Concourse",
        nearestExit: "Exit C",
        nearbyFacilities: ["Food court"],
        powerSupply: "4000 Watt",
        waterAccess: true,
        airConditioning: false,
        panoramaUrl: null,
        match: "review",
        station: { slug: "bekasi-barat", name: "Bekasi Barat" },
      },
    ],
    criteria: {
      stations: [{ slug: "bekasi-barat", name: "Bekasi Barat" }],
      categories: ["food"],
      minArea: 1,
      maxRent: 8_000_000,
    },
  };
}

function fixtureFocus(match: RenoMatchContext): RenoUnitFocus {
  const top = match.matches[0]!;
  return {
    id: top.id,
    code: top.code,
    name: top.name,
    type: top.type,
    area: top.area,
    monthlyRent: top.monthlyRent,
    location: top.location,
    floor: top.floor,
    nearestExit: top.nearestExit,
    nearbyFacilities: top.nearbyFacilities,
    station: top.station,
  };
}

function templateFacilities(match: RenoMatchContext): string {
  const lines = match.matches.map((unit) => {
    const bits = [
      unit.code,
      unit.powerSupply ? `listrik ${unit.powerSupply}` : null,
      unit.waterAccess ? "air ada" : "air tidak tercatat",
      unit.airConditioning ? "AC ada" : "AC tidak tercatat",
      unit.nearestExit ? `exit ${unit.nearestExit}` : null,
    ].filter(Boolean);
    return `• ${bits.join(" · ")}`;
  });
  return `Ringkas fasilitas rekomendasi:\n${lines.join("\n")}`;
}

function templateRent(match: RenoMatchContext): string {
  const lines = match.matches.map((unit) => {
    const rent = unit.monthlyRent != null
      ? `Rp ${unit.monthlyRent.toLocaleString("id-ID")}/bulan`
      : "sewa belum dipublikasikan";
    return `• ${unit.code}: ${unit.area} m² · ${rent}`;
  });
  return `Luas & sewa dari data Smart Match:\n${lines.join("\n")}`;
}

function templateOpen(code: string): string {
  return `Sudah kubuka ${code} di virtual tour. Putar panoramanya ya.`;
}

function templateFaq(chipId: string): string {
  if (chipId === "how-smart-match") {
    return "Smart Match cocokin kriteria usahamu (kategori, stasiun, luas/budget) ke inventori unit tersedia, lalu aku bantu jelasin hasilnya.";
  }
  if (chipId === "what-reno") {
    return "Aku bisa jelasin rekomendasi unit, bandingkan opsi, ringkas fasilitas, dan arahkan kamu ke unit di virtual tour.";
  }
  return "Login mitra diperlukan supaya Smart Match & Reno bisa pakai data sesi pencarianmu.";
}

/** Chip / silent yang boleh bypass di hybrid_safe tanpa merusak narasi. */
const HYBRID_SAFE_BYPASS = new Set([
  "open-first",
  "fu-open-2",
  "facilities",
  "fu-rent",
  "how-smart-match",
  "what-reno",
  "ask-login",
]);

/** Aggressive: semua chip + first explain — risiko dull di naratif. */
const AGGRESSIVE_BYPASS = new Set([
  ...HYBRID_SAFE_BYPASS,
  "silent_match_explain",
  "silent_unit_explain",
  "why-fit",
  "compare",
  "fu-why",
  "focus-position",
  "focus-nearby",
  "focus-other",
  "fu-start",
]);

function bypassKey(turn: Turn): string {
  if (turn.kind === "silent_match_explain") return "silent_match_explain";
  if (turn.kind === "silent_unit_explain") return "silent_unit_explain";
  return turn.chipId ?? turn.id;
}

function shouldBypass(policy: Policy, turn: Turn): boolean {
  if (policy === "current") return false;
  if (turn.kind === "free_text") return false;
  const key = bypassKey(turn);
  if (policy === "hybrid_safe") return HYBRID_SAFE_BYPASS.has(key);
  return AGGRESSIVE_BYPASS.has(key);
}

function bypassText(turn: Turn, match: RenoMatchContext, focus: RenoUnitFocus): string {
  const key = bypassKey(turn);
  if (key === "silent_match_explain") return buildFallbackExplanation(match, "id");
  if (key === "silent_unit_explain") return buildFallbackUnitExplanation(focus, "id");
  if (key === "open-first") return templateOpen(match.matches[0]!.code);
  if (key === "fu-open-2") return templateOpen(match.matches[1]!.code);
  if (key === "facilities") return templateFacilities(match);
  if (key === "fu-rent") return templateRent(match);
  if (key === "why-fit" || key === "fu-why" || key === "compare" || key === "focus-other") {
    return buildFallbackExplanation(match, "id");
  }
  if (key === "focus-position" || key === "focus-nearby") {
    return buildFallbackUnitExplanation(focus, "id");
  }
  return templateFaq(key);
}

function slimInstructions(match: RenoMatchContext, focus: RenoUnitFocus | null): string {
  const slim: RenoMatchContext = {
    ...match,
    matches: match.matches.map(({ panoramaUrl: _p, ...rest }) => rest),
  };
  return renoInstructionsWithContext(slim, "id", focus);
}

function buildSession(match: RenoMatchContext, focus: RenoUnitFocus): Turn[] {
  const greeting = renoGreetingReplies(true, true);
  const follow = renoFollowUpReplies({ hasMatches: true, unitFocus: null });
  const focusFollow = renoFollowUpReplies({ hasMatches: true, unitFocus: focus });
  const byId = (...lists: RenoQuickReply[][]) => {
    const map = new Map<string, RenoQuickReply>();
    for (const list of lists) for (const item of list) map.set(item.id, item);
    return map;
  };
  const chips = byId(greeting, follow, focusFollow);

  const pick = (id: string, outChars: number): Turn => {
    const chip = chips.get(id)!;
    return {
      id,
      kind: "chip",
      chipId: id,
      userText: chip.prompt,
      expectedOutputChars: outChars,
    };
  };

  return [
    {
      id: "explain-match",
      kind: "silent_match_explain",
      userText: RENO_EXPLAIN_USER_PROMPT,
      expectedOutputChars: 420,
    },
    pick("why-fit", 380),
    pick("facilities", 280),
    pick("open-first", 120),
    {
      id: "explain-unit",
      kind: "silent_unit_explain",
      userText: RENO_UNIT_EXPLAIN_USER_PROMPT,
      expectedOutputChars: 320,
    },
    pick("fu-rent", 220),
    pick("compare", 420),
    pick("fu-open-2", 120),
    {
      id: "free-detail",
      kind: "free_text",
      userText: "Kalau buat coffee corner, mana yang paling masuk dari segi exit dan listrik?",
      expectedOutputChars: 400,
    },
  ];
}

type TurnResult = {
  id: string;
  llm: boolean;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  dullRisk: boolean;
};

type PolicyResult = {
  policy: Policy;
  turns: TurnResult[];
  llmCalls: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  dullRiskTurns: number;
};

function simulate(
  policy: Policy,
  options: { trimHistory: boolean; slimPanorama: boolean },
): PolicyResult {
  const match = fixtureMatch();
  const focus = fixtureFocus(match);
  const session = buildSession(match, focus);
  const history: { role: "user" | "assistant"; text: string }[] = [];
  const turns: TurnResult[] = [];

  for (const turn of session) {
    const bypass = shouldBypass(policy, turn);
    const dullRisk = bypass && (
      turn.chipId === "why-fit"
      || turn.chipId === "compare"
      || turn.chipId === "fu-why"
      || turn.chipId === "focus-nearby"
      || turn.chipId === "focus-other"
      || turn.kind === "silent_match_explain"
      || turn.kind === "silent_unit_explain"
    );

    if (bypass) {
      const text = bypassText(turn, match, focus);
      history.push({ role: "user", text: turn.userText });
      history.push({ role: "assistant", text });
      const outTok = estimateTokens(text);
      turns.push({
        id: turn.id,
        llm: false,
        inputTokens: 0,
        outputTokens: outTok,
        totalTokens: outTok,
        dullRisk,
      });
      continue;
    }

    const unitFocus =
      turn.kind === "silent_unit_explain"
      || turn.chipId?.startsWith("focus-")
        ? focus
        : null;
    const instructions = options.slimPanorama
      ? slimInstructions(match, unitFocus)
      : renoInstructionsWithContext(match, "id", unitFocus);

    let hist = history;
    if (options.trimHistory && hist.length > 8) {
      hist = hist.slice(-8);
    }

    const wrappedUser = wrapRenoUserContent(turn.userText);
    const promptParts = [
      instructions,
      ...hist.flatMap((message) => [`${message.role}: ${message.text}`]),
      `user: ${wrappedUser}`,
    ];
    const inputTokens = estimateTokens(promptParts.join("\n"));
    const outputTokens = estimateTokens("x".repeat(turn.expectedOutputChars));
    history.push({ role: "user", text: turn.userText });
    history.push({
      role: "assistant",
      text: "x".repeat(Math.min(turn.expectedOutputChars, 160)),
    });

    turns.push({
      id: turn.id,
      llm: true,
      inputTokens,
      outputTokens,
      totalTokens: inputTokens + outputTokens,
      dullRisk: false,
    });
  }

  return {
    policy,
    turns,
    llmCalls: turns.filter((turn) => turn.llm).length,
    inputTokens: turns.reduce((sum, turn) => sum + turn.inputTokens, 0),
    outputTokens: turns.reduce((sum, turn) => sum + turn.outputTokens, 0),
    totalTokens: turns.reduce((sum, turn) => sum + turn.totalTokens, 0),
    dullRiskTurns: turns.filter((turn) => turn.dullRisk).length,
  };
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

function runPolicy(
  policy: Policy,
  options: { trimHistory: boolean; slimPanorama: boolean },
) {
  const samples: PolicyResult[] = [];
  for (let i = 0; i < RUNS; i += 1) {
    samples.push(simulate(policy, options));
  }
  const totals = samples.map((sample) => sample.totalTokens);
  const inputs = samples.map((sample) => sample.inputTokens);
  const llmCalls = samples.map((sample) => sample.llmCalls);
  const dull = samples.map((sample) => sample.dullRiskTurns);
  return {
    policy,
    options,
    sample: samples[0]!,
    medianTotal: median(totals),
    minTotal: Math.min(...totals),
    maxTotal: Math.max(...totals),
    medianInput: median(inputs),
    medianLlmCalls: median(llmCalls),
    medianDull: median(dull),
    runs: RUNS,
  };
}

function pctSaved(base: number, next: number): string {
  if (base <= 0) return "n/a";
  return `${(((base - next) / base) * 100).toFixed(1)}%`;
}

function main() {
  const variants = [
    runPolicy("current", { trimHistory: false, slimPanorama: false }),
    runPolicy("hybrid_safe", { trimHistory: false, slimPanorama: false }),
    runPolicy("hybrid_safe", { trimHistory: true, slimPanorama: true }),
    runPolicy("aggressive_all_chip", { trimHistory: true, slimPanorama: true }),
  ];

  const baseline = variants[0]!;
  console.log("=== Reno token benchmark (estimator chars/4, 1 sesi tipikal, 9 turn) ===");
  console.log(`Runs per policy: ${RUNS} (deterministik → range biasanya 0)`);
  console.log("Limiter: jumlah panggilan LLM × ukuran instructions+history+user");
  console.log("");

  for (const variant of variants) {
    const label = `${variant.policy}`
      + (variant.options.trimHistory ? "+trim+slim" : "");
    console.log(`## ${label}`);
    console.log(`  median total tokens: ${variant.medianTotal} (range ${variant.minTotal}–${variant.maxTotal})`);
    console.log(`  median input tokens: ${variant.medianInput}`);
    console.log(`  median LLM calls:    ${variant.medianLlmCalls} / 9 turn`);
    console.log(`  dull-risk turns:     ${variant.medianDull}`);
    console.log(`  vs current:          hemat ${pctSaved(baseline.medianTotal, variant.medianTotal)} total`);
    console.log("  per turn:");
    for (const turn of variant.sample.turns) {
      const mode = turn.llm ? "LLM" : "local";
      const dull = turn.dullRisk ? " DULL?" : "";
      console.log(
        `    - ${turn.id.padEnd(14)} ${mode.padEnd(5)} in=${String(turn.inputTokens).padStart(5)} out=${String(turn.outputTokens).padStart(4)} total=${String(turn.totalTokens).padStart(5)}${dull}`,
      );
    }
    console.log("");
  }

  const recommended = variants[2]!;
  console.log("=== Quality spot-check (hybrid_safe templates, bukan naratif) ===");
  const match = fixtureMatch();
  console.log(templateOpen(match.matches[0]!.code));
  console.log("---");
  console.log(templateRent(match));
  console.log("---");
  console.log(templateFacilities(match));
  console.log("");
  console.log("=== Recommendation ===");
  console.log(
    `Best: hybrid_safe + trim history(8) + slim panoramaUrl → ~${pctSaved(baseline.medianTotal, recommended.medianTotal)} hemat token sesi, LLM calls ${baseline.medianLlmCalls}→${recommended.medianLlmCalls}, dull-risk 0.`,
  );
  console.log(
    "Jangan pakai aggressive_all_chip: hemat lebih besar tapi first-explain/why/compare jadi template → dull.",
  );
}

main();
