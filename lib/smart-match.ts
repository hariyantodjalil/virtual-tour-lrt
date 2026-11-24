import { z } from "zod";
import { powerCapacity, type MatchCriteria } from "./smart-match-criteria";

export const MATCH_PURPOSE_CATEGORIES = ["food", "retail", "services", "atm", "vending"] as const;
export const MATCH_CATEGORIES = [...MATCH_PURPOSE_CATEGORIES, "flexible"] as const;
export type MatchPurposeCategory = (typeof MATCH_PURPOSE_CATEGORIES)[number];
export type MatchCategory = (typeof MATCH_CATEGORIES)[number];

const stationSlug = z.string().max(100).regex(/^(?:[a-z0-9]+(?:-[a-z0-9]+)*)?$/);
const categoryEnum = z.enum(MATCH_CATEGORIES);

/** "Semua kategori" eksklusif; selain itu boleh multi. */
export function normalizeMatchCategories(raw: readonly MatchCategory[]): MatchCategory[] {
  if (raw.includes("flexible") || raw.length === 0) return ["flexible"];
  return [...new Set(raw.filter((category): category is MatchPurposeCategory => category !== "flexible"))];
}

export const smartMatchInput = z.object({
  /** Multi kategori usaha; `flexible` = semua (eksklusif). */
  categories: z.array(categoryEnum).min(1).max(6).optional(),
  /** Legacy single — digabung ke `categories`. */
  category: categoryEnum.optional(),
  /** Multi stasiun; kosong = semua stasiun. */
  stations: z.array(stationSlug.min(1)).max(20).optional(),
  /** Legacy single — digabung ke `stations`. */
  station: stationSlug.optional(),
  minArea: z.number().positive().max(10000).optional(),
  notes: z.string().trim().max(500).optional(),
  maxRent: z.number().int().positive().max(1_000_000_000).optional(),
  zone: z.enum(["PAD", "UNP"]).optional(),
  needsPower: z.boolean().optional(),
  needsWater: z.boolean().optional(),
}).strict().transform((data) => {
  const categories = normalizeMatchCategories(
    data.categories?.length ? data.categories : [data.category ?? "flexible"],
  );
  const stations = [
    ...new Set(
      (data.stations?.length ? data.stations : data.station ? [data.station] : [])
        .map((slug) => slug.trim())
        .filter(Boolean),
    ),
  ];
  return {
    categories,
    stations,
    /** Legacy mirror untuk pemanggil lama / AI prompt. */
    category: categories.includes("flexible") ? ("flexible" as const) : categories[0],
    station: stations[0] ?? "",
    minArea: data.minArea,
    notes: data.notes,
    maxRent: data.maxRent,
    zone: data.zone,
    needsPower: data.needsPower,
    needsWater: data.needsWater,
  };
});

export type SmartMatchInput = z.output<typeof smartMatchInput>;

export type MatchUnit = {
  id: string;
  code: string;
  name: string;
  type: string;
  area: number;
  monthlyRent: number | null;
  location: string;
  panoramaUrl?: string | null;
  preferredUses: string[];
  description?: string | null;
  powerSupply: string | null;
  waterAccess: boolean;
  airConditioning?: boolean;
  floor?: string;
  nearestExit?: string | null;
  nearbyFacilities?: string[];
  concourseSlot: { access: string } | null;
  station: { slug: string; name: string };
};

/** Hasil ranking — preferredUses/description ikut agar Reno bisa jelaskan peruntukan. */
export type MatchResult = Omit<MatchUnit, "concourseSlot"> & {
  match: "declared" | "type" | "review" | "any";
};

const purposePatterns = {
  food: /\bf\s*&\s*b\b|makanan|minuman|kuliner|food|beverage|coffee|kopi|bakery/,
  retail: /retail|ritel|minimarket|toko|eceran/,
  services: /jasa|service|layanan|salon|barber/,
  atm: /\batm\b/,
  vending: /vending/,
};

function categoryMatch(
  preferredUses: string[],
  unitType: string,
  category: MatchPurposeCategory,
): MatchResult["match"] | null {
  const labels = preferredUses.map((use) => use.toLowerCase());
  if (labels.some((use) => purposePatterns[category].test(use))) return "declared";
  if (labels.length > 0) return null;
  if (category === "atm" || category === "vending") {
    return unitType === category.toUpperCase() ? "type" : null;
  }
  return ["KIOS", "RUKO"].includes(unitType) ? "review" : null;
}

export function rankMatchUnits(units: MatchUnit[], input: SmartMatchInput, criteria?: MatchCriteria): MatchResult[] {
  const rank = { declared: 0, type: 0, review: 1, any: 0 };
  const selectedStations = input.stations.length
    ? input.stations
    : criteria?.stations.map((station) => station.slug) ?? [];
  const purposeCategories = (
    criteria?.categories?.length
      ? criteria.categories
      : input.categories.includes("flexible")
        ? []
        : input.categories.filter((category): category is MatchPurposeCategory => category !== "flexible")
  );

  return units.flatMap(({ preferredUses, monthlyRent, concourseSlot, description, ...stored }): MatchResult[] => {
    const unit = {
      ...stored,
      preferredUses,
      description: description ?? null,
      monthlyRent: monthlyRent !== null && monthlyRent > 0 ? monthlyRent : null,
    };
    if (selectedStations.length && !selectedStations.includes(unit.station.slug)) return [];
    if (criteria?.maxArea !== undefined && unit.area > criteria.maxArea) return [];
    if (criteria?.minRent !== undefined && (unit.monthlyRent === null || unit.monthlyRent < criteria.minRent)) return [];
    // Soft utilities: jangan hard-drop unit hanya karena flag AC/air kosong di master data.
    // Hard drop listrik hanya bila ada requirement numerik DAN daya tercatat tapi tidak cukup.
    if (input.minArea !== undefined && !(unit.area >= input.minArea)) return [];
    if (input.maxRent !== undefined && (unit.monthlyRent === null || unit.monthlyRent > input.maxRent)) return [];
    const location = unit.location.trim().toLowerCase();
    const locationAccess = location === "concourse paid" ? "PAD" : location === "concourse unpaid" ? "UNP" : undefined;
    const codedAccess = concourseSlot?.access;
    const access = codedAccess && locationAccess && codedAccess !== locationAccess ? undefined : codedAccess ?? locationAccess;
    if (input.zone && access !== input.zone) return [];
    if (input.needsPower && criteria?.minimumPower) {
      const availablePower = powerCapacity(unit.powerSupply);
      const required = criteria.minimumPower;
      if (
        availablePower
        && (availablePower.unit !== required.unit || availablePower.amount < required.amount)
      ) return [];
    }

    if (purposeCategories.length === 0) return [{ ...unit, match: "any" }];

    const hits = purposeCategories
      .map((category) => categoryMatch(preferredUses, unit.type, category))
      .filter((match): match is MatchResult["match"] => match !== null);
    if (!hits.length) return [];
    hits.sort((a, b) => rank[a] - rank[b]);
    return [{ ...unit, match: hits[0] }];
  }).sort((a, b) => {
    const needsWater = Boolean(input.needsWater || criteria?.needsWater);
    const needsPower = Boolean(input.needsPower || criteria?.needsPower);
    const needsAc = Boolean(criteria?.needsAc);
    return rank[a.match] - rank[b.match]
      || (needsWater ? Number(b.waterAccess) - Number(a.waterAccess) : 0)
      || (needsAc ? Number(Boolean(b.airConditioning)) - Number(Boolean(a.airConditioning)) : 0)
      || (needsPower
        ? Number(Boolean(powerCapacity(b.powerSupply))) - Number(Boolean(powerCapacity(a.powerSupply)))
        : 0)
      || (input.minArea !== undefined ? a.area - b.area : 0)
      || Number(b.monthlyRent !== null) - Number(a.monthlyRent !== null)
      || a.station.slug.localeCompare(b.station.slug)
      || a.code.localeCompare(b.code);
  });
}
