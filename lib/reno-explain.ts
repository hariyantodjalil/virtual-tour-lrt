import { z } from "zod";
import type { MatchCriteria } from "./smart-match-criteria";
import type { MatchResult } from "./smart-match";
import type { SmartMatchMethod } from "./smart-match-models";
import { renoSystemPrompt } from "./reno-persona";
import type { TourLanguage } from "./tour-language";

const matchStationSchema = z.object({
  slug: z.string().max(100),
  name: z.string().max(120),
});

const matchUnitSchema = z.object({
  id: z.string().max(64),
  code: z.string().max(64),
  name: z.string().max(160),
  type: z.string().max(64),
  area: z.number(),
  monthlyRent: z.number().nullable(),
  location: z.string().max(120),
  floor: z.string().max(64).optional(),
  nearestExit: z.string().max(120).nullable().optional(),
  nearbyFacilities: z.array(z.string().max(80)).max(12).optional(),
  preferredUses: z.array(z.string().max(80)).max(12).optional(),
  description: z.string().max(800).nullable().optional(),
  powerSupply: z.string().max(80).nullable().optional(),
  waterAccess: z.boolean().optional(),
  airConditioning: z.boolean().optional(),
  panoramaUrl: z.string().max(500).nullable().optional(),
  match: z.enum(["declared", "type", "review", "any"]),
  station: matchStationSchema,
}).strict();

const criteriaSchema = z.object({
  stations: z.array(matchStationSchema).max(20),
  categories: z.array(z.string().max(40)).max(6).optional(),
  category: z.string().max(40).optional(),
  minRent: z.number().optional(),
  maxRent: z.number().optional(),
  minArea: z.number().optional(),
  maxArea: z.number().optional(),
  zone: z.enum(["PAD", "UNP"]).optional(),
  needsPower: z.boolean().optional(),
  needsWater: z.boolean().optional(),
  needsAc: z.boolean().optional(),
}).strict();

export const renoMatchContextSchema = z.object({
  matches: z.array(matchUnitSchema).max(3),
  criteria: criteriaSchema.optional(),
  method: z.enum(["inventory", "ollama", "openrouter", "openrouter-decisions"]).optional(),
  model: z.string().max(120).nullable().optional(),
}).strict();

export const renoUnitFocusSchema = z.object({
  id: z.string().max(64),
  code: z.string().max(64),
  name: z.string().max(160),
  type: z.string().max(64).optional(),
  area: z.number().optional(),
  monthlyRent: z.number().nullable().optional(),
  location: z.string().max(120).optional(),
  floor: z.string().max(64).optional(),
  nearestExit: z.string().max(120).nullable().optional(),
  nearbyFacilities: z.array(z.string().max(80)).max(12).optional(),
  preferredUses: z.array(z.string().max(80)).max(12).optional(),
  description: z.string().max(800).nullable().optional(),
  powerSupply: z.string().max(80).nullable().optional(),
  waterAccess: z.boolean().optional(),
  airConditioning: z.boolean().optional(),
  station: matchStationSchema,
}).strict();

export const renoLanguageSchema = z.enum(["id", "en"]);

export type RenoMatchContext = z.infer<typeof renoMatchContextSchema>;
export type RenoUnitFocus = z.infer<typeof renoUnitFocusSchema>;

export type RenoExplainInput = {
  matches: MatchResult[];
  criteria?: MatchCriteria;
  method?: SmartMatchMethod;
  model?: string | null;
};

export type RenoUnitExplainInput = {
  unit: RenoUnitFocus;
};

function formatRent(value: number | null | undefined, language: TourLanguage) {
  if (value == null || value <= 0) {
    return language === "en" ? "published rent not listed" : "harga sewa belum dipublikasikan";
  }
  const amount = `Rp ${value.toLocaleString(language === "en" ? "en-GB" : "id-ID")}`;
  return language === "en" ? `${amount}/month` : `${amount}/bulan`;
}

function formatArea(value: number, language: TourLanguage) {
  if (!(value > 0)) {
    return language === "en" ? "area not listed" : "luas belum tercatat";
  }
  return `${value} m²`;
}

function slimMatch(unit: MatchResult) {
  return {
    id: unit.id,
    code: unit.code,
    name: unit.name,
    type: unit.type,
    area: unit.area,
    monthlyRent: unit.monthlyRent,
    location: unit.location,
    floor: unit.floor,
    nearestExit: unit.nearestExit ?? null,
    nearbyFacilities: unit.nearbyFacilities?.slice(0, 8) ?? [],
    preferredUses: unit.preferredUses?.slice(0, 8) ?? [],
    description: unit.description?.trim()
      ? unit.description.trim().slice(0, 800)
      : null,
    powerSupply: unit.powerSupply ?? null,
    waterAccess: unit.waterAccess,
    airConditioning: unit.airConditioning,
    panoramaUrl: unit.panoramaUrl ?? null,
    match: unit.match,
    station: { slug: unit.station.slug, name: unit.station.name },
  };
}

export function toRenoMatchContext(input: RenoExplainInput): RenoMatchContext {
  // method/model sengaja tidak ikut ke konteks chat mitra (hindari bocor ke prompt/Network).
  return renoMatchContextSchema.parse({
    matches: input.matches.slice(0, 3).map(slimMatch),
    criteria: input.criteria
      ? {
          stations: input.criteria.stations.slice(0, 20),
          categories: input.criteria.categories?.slice(0, 6),
          category: input.criteria.category,
          minRent: input.criteria.minRent,
          maxRent: input.criteria.maxRent,
          minArea: input.criteria.minArea,
          maxArea: input.criteria.maxArea,
          zone: input.criteria.zone,
          needsPower: input.criteria.needsPower,
          needsWater: input.criteria.needsWater,
          needsAc: input.criteria.needsAc,
        }
      : undefined,
  });
}

/** Konteks publik untuk model chat — tanpa method/model/provider internal. */
function publicMatchContext(context: RenoMatchContext) {
  return {
    // panoramaUrl hanya untuk thumbnail UI — buang dari prompt (bloat token, model tidak melihat gambar).
    matches: context.matches.map(({ panoramaUrl: _panoramaUrl, ...rest }) => rest),
    criteria: context.criteria,
  };
}

export function buildRenoContextPrompt(context: RenoMatchContext, language: TourLanguage = "id"): string {
  const payload = JSON.stringify(publicMatchContext(context));
  if (language === "en") {
    return [
      "SMART MATCH DATA (facts only — do not invent):",
      payload,
      "",
      "Task: explain the results above for a prospective commercial tenant. Lead with the top unit; mention station/code/area/rent/preferredUses when present.",
      "Null/empty fields mean not recorded in inventory — say so; never invent rent, exits, facilities, or intended uses.",
      "Remember the full ranked list for this session. If the user asks about the 2nd/3rd recommendation (or another code in the list), answer from that same data — do not pretend you only know the first unit.",
      "Never mention internal ranking engines, model names, providers, or pipeline method labels.",
    ].join("\n");
  }
  return [
    "DATA SMART MATCH (fakta saja, jangan menambah):",
    payload,
    "",
    "Tugas: jelaskan hasil di atas untuk mitra calon penyewa. Fokus unit teratas dulu, sebut stasiun/kode/luas/sewa/peruntukan (preferredUses) bila ada.",
    "Field null/kosong = belum tercatat di inventori — akui keterbatasan, jangan mengarang harga, exit, fasilitas, atau peruntukan.",
    "Ingat seluruh daftar ranking di sesi ini. Jika mitra tanya rekomendasi ke-2/ke-3 (atau kode lain di daftar), jawab dari data yang sama — jangan seolah hanya tahu unit pertama.",
    "Jangan sebut mesin ranking internal, nama model, provider, atau label method pipeline.",
  ].join("\n");
}

export function buildFallbackExplanation(
  context: RenoMatchContext,
  language: TourLanguage = "id",
): string {
  const top = context.matches[0];
  if (!top) {
    return language === "en"
      ? "No unit matches your current filters. Try relaxing Smart Match criteria, or ask the commercial team via the phone button beside me."
      : "Belum ada unit yang cocok dari filter sekarang. Coba longgarkan kriteria Smart Match, atau tanya tim komersial lewat tombol telepon di sampingku.";
  }

  const extras: string[] = [];
  if (context.criteria?.minArea) {
    extras.push(
      language === "en"
        ? `min. area ~${context.criteria.minArea} m²`
        : `minimal luas ~${context.criteria.minArea} m²`,
    );
  }
  if (context.criteria?.maxRent) {
    const rent = `Rp ${context.criteria.maxRent.toLocaleString(language === "en" ? "en-GB" : "id-ID")}`;
    extras.push(
      language === "en" ? `budget up to ${rent}/month` : `budget hingga ${rent}/bulan`,
    );
  }
  if (context.criteria?.stations?.length) {
    const places = context.criteria.stations.map((s) => s.name).join(", ");
    extras.push(language === "en" ? `location at ${places}` : `lokasi di ${places}`);
  }

  const why = extras.length
    ? (language === "en" ? ` Matches your search (${extras.join("; ")}).` : ` Sesuai pencarianmu (${extras.join("; ")}).`)
    : "";
  const more = context.matches.length > 1
    ? (language === "en"
      ? ` Other options: ${context.matches.slice(1).map((m) => `${m.code} at ${m.station.name}`).join(" · ")}.`
      : ` Ada juga opsi lain: ${context.matches.slice(1).map((m) => `${m.code} di ${m.station.name}`).join(" · ")}.`)
    : "";

  if (language === "en") {
    return `Hi! My top pick: ${top.code} (${top.name}) at ${top.station.name} Station — ${formatArea(top.area, language)}, ${formatRent(top.monthlyRent, language)}.${why}${more} Ask me for details here, or reach the commercial team via the phone button.`;
  }

  return `Hai! Rekomendasi utamaku: ${top.code} (${top.name}) di Stasiun ${top.station.name} — ${formatArea(top.area, language)}, ${formatRent(top.monthlyRent, language)}.${why}${more} Kalau mau, tanya aja detailnya di sini, atau hubungi tim komersial lewat tombol telepon.`;
}

export function buildUnitFocusPrompt(unit: RenoUnitFocus, language: TourLanguage = "id"): string {
  const payload = JSON.stringify(unit);
  if (language === "en") {
    return [
      "FOCUSED UNIT IN VIRTUAL TOUR (facts only — do not invent):",
      payload,
      "",
      "Task: the partner switched/opened this Smart Match unit in the station tour. Jump straight to where it sits (location, floor, nearest exit, nearby facilities). Do not re-introduce yourself.",
      "If SMART MATCH DATA is also present, keep answering follow-ups about other ranked units from that list while noting this is the unit currently open in the tour.",
      "Never mention internal ranking engines, model names, or providers.",
    ].join("\n");
  }
  return [
    "UNIT FOKUS DI VIRTUAL TOUR (fakta saja, jangan menambah):",
    payload,
    "",
    "Tugas: mitra memindah/membuka unit rekomendasi Smart Match di tur stasiun. Langsung jelaskan posisi (lokasi, lantai, exit terdekat, fasilitas sekitar). Jangan perkenalkan diri lagi.",
    "Jika DATA SMART MATCH juga ada, tetap jawab follow-up soal unit ranking lain dari daftar itu, sambil ingat unit ini yang sedang dibuka di tur.",
    "Jangan sebut mesin ranking internal, nama model, atau provider.",
  ].join("\n");
}

export function buildFallbackUnitExplanation(unit: RenoUnitFocus, language: TourLanguage = "id"): string {
  const place = [
    unit.location,
    unit.floor ? (language === "en" ? `floor ${unit.floor}` : `lantai ${unit.floor}`) : null,
    unit.nearestExit
      ? (language === "en" ? `near exit ${unit.nearestExit}` : `dekat exit ${unit.nearestExit}`)
      : null,
  ].filter(Boolean).join(" · ");

  if (language === "en") {
    return `You're looking at ${unit.code} (${unit.name}) at ${unit.station.name} Station${place ? ` — ${place}` : ""}. Explore the panorama around you, or ask me if you need another angle.`;
  }
  return `Kamu lagi lihat ${unit.code} (${unit.name}) di Stasiun ${unit.station.name}${place ? ` — ${place}` : ""}. Coba putar panoramanya, atau tanya aku kalau mau detail lain.`;
}

export function renoInstructionsWithContext(
  context?: RenoMatchContext | null,
  language: TourLanguage = "id",
  unitFocus?: RenoUnitFocus | null,
): string {
  const base = renoSystemPrompt(language);
  const parts = [base];
  if (context?.matches.length) parts.push(buildRenoContextPrompt(context, language));
  if (unitFocus) parts.push(buildUnitFocusPrompt(unitFocus, language));
  return parts.join("\n\n");
}
