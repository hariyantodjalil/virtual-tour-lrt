import type { TourLanguage } from "@/lib/tour-language";
import type { RenoMatchContext } from "@/lib/reno-explain";

/**
 * Chip yang aman dijawab lokal (hybrid_safe) — aksi/fakta/FAQ.
 * Naratif (why-fit, compare, fu-why, focus-*) tetap LLM.
 */
export const RENO_HYBRID_SAFE_CHIP_IDS = [
  "open-first",
  "fu-open-2",
  "facilities",
  "fu-rent",
  "how-smart-match",
  "what-reno",
  "ask-login",
] as const;

export type RenoHybridSafeChipId = (typeof RENO_HYBRID_SAFE_CHIP_IDS)[number];

export type RenoHybridReply = {
  text: string;
  /** Bila chip navigasi: buka unit ranking ini di tur (tanpa LLM). */
  openRank?: 1 | 2 | 3;
};

export function isRenoHybridSafeChipId(value: string): value is RenoHybridSafeChipId {
  return (RENO_HYBRID_SAFE_CHIP_IDS as readonly string[]).includes(value);
}

function formatRent(value: number | null | undefined, language: TourLanguage) {
  if (value == null || value <= 0) {
    return language === "en" ? "published rent not listed" : "sewa belum dipublikasikan";
  }
  const amount = `Rp ${value.toLocaleString(language === "en" ? "en-GB" : "id-ID")}`;
  return language === "en" ? `${amount}/month` : `${amount}/bulan`;
}

export function renoHybridOpenCopy(code: string, language: TourLanguage = "id"): string {
  return language === "en"
    ? `Opened ${code} in the virtual tour. Look around the panorama.`
    : `Sudah kubuka ${code} di virtual tour. Putar panoramanya ya.`;
}

export function renoHybridFacilitiesCopy(
  context: RenoMatchContext,
  language: TourLanguage = "id",
): string {
  if (!context.matches.length) {
    return language === "en"
      ? "No recommendation data yet. Run Smart Match first."
      : "Belum ada data rekomendasi. Coba Smart Match dulu ya.";
  }
  const lines = context.matches.map((unit) => {
    const bits = [
      unit.code,
      unit.powerSupply
        ? (language === "en" ? `power ${unit.powerSupply}` : `listrik ${unit.powerSupply}`)
        : null,
      unit.waterAccess == null
        ? null
        : unit.waterAccess
          ? (language === "en" ? "water yes" : "air ada")
          : (language === "en" ? "water not listed" : "air tidak tercatat"),
      unit.airConditioning == null
        ? null
        : unit.airConditioning
          ? (language === "en" ? "AC yes" : "AC ada")
          : (language === "en" ? "AC not listed" : "AC tidak tercatat"),
      unit.nearestExit
        ? (language === "en" ? `exit ${unit.nearestExit}` : `exit ${unit.nearestExit}`)
        : null,
    ].filter(Boolean);
    return `• ${bits.join(" · ")}`;
  });
  const title = language === "en"
    ? "Facilities snapshot from Smart Match:"
    : "Ringkas fasilitas rekomendasi:";
  return `${title}\n${lines.join("\n")}`;
}

export function renoHybridRentCopy(
  context: RenoMatchContext,
  language: TourLanguage = "id",
): string {
  if (!context.matches.length) {
    return language === "en"
      ? "No recommendation data yet. Run Smart Match first."
      : "Belum ada data rekomendasi. Coba Smart Match dulu ya.";
  }
  const lines = context.matches.map((unit) => {
    const uses = unit.preferredUses?.filter(Boolean).slice(0, 3) ?? [];
    const useLabel = uses.length
      ? (language === "en" ? ` · for ${uses.join(", ")}` : ` · peruntukan ${uses.join(", ")}`)
      : "";
    return `• ${unit.code}: ${unit.area} m² · ${formatRent(unit.monthlyRent, language)}${useLabel}`;
  });
  const title = language === "en"
    ? "Area & rent from Smart Match data:"
    : "Luas & sewa dari data Smart Match:";
  return `${title}\n${lines.join("\n")}`;
}

export function renoHybridFaqCopy(chipId: RenoHybridSafeChipId, language: TourLanguage = "id"): string {
  if (chipId === "how-smart-match") {
    return language === "en"
      ? "Smart Match matches your business criteria (category, station, area/budget) to available units, then I help explain the results."
      : "Smart Match mencocokkan kriteria usahamu (kategori, stasiun, luas/budget) ke inventori unit tersedia, lalu aku bantu jelasin hasilnya.";
  }
  if (chipId === "what-reno") {
    return language === "en"
      ? "I can explain unit recommendations, compare options, summarize facilities, and open a unit in the virtual tour."
      : "Aku bisa jelasin rekomendasi unit, bandingkan opsi, ringkas fasilitas, dan arahkan kamu ke unit di virtual tour.";
  }
  return language === "en"
    ? "Partner login is needed so Smart Match and Reno can use your search session data."
    : "Login mitra diperlukan supaya Smart Match & Reno bisa pakai data sesi pencarianmu.";
}

export function resolveRenoHybridReply(input: {
  chipId: string;
  matchContext?: RenoMatchContext | null;
  language?: TourLanguage;
}): RenoHybridReply | null {
  if (!isRenoHybridSafeChipId(input.chipId)) return null;
  const language = input.language ?? "id";
  const match = input.matchContext ?? null;

  if (input.chipId === "open-first") {
    const code = match?.matches[0]?.code;
    if (!code) {
      return {
        text: language === "en"
          ? "No top recommendation yet. Run Smart Match first."
          : "Belum ada rekomendasi #1. Coba Smart Match dulu ya.",
      };
    }
    return { text: renoHybridOpenCopy(code, language), openRank: 1 };
  }

  if (input.chipId === "fu-open-2") {
    const code = match?.matches[1]?.code;
    if (!code) {
      return {
        text: language === "en"
          ? "No #2 recommendation in this list."
          : "Belum ada rekomendasi #2 di daftar ini.",
      };
    }
    return { text: renoHybridOpenCopy(code, language), openRank: 2 };
  }

  if (input.chipId === "facilities") {
    if (!match) {
      return {
        text: language === "en"
          ? "No recommendation data yet. Run Smart Match first."
          : "Belum ada data rekomendasi. Coba Smart Match dulu ya.",
      };
    }
    return { text: renoHybridFacilitiesCopy(match, language) };
  }

  if (input.chipId === "fu-rent") {
    if (!match) {
      return {
        text: language === "en"
          ? "No recommendation data yet. Run Smart Match first."
          : "Belum ada data rekomendasi. Coba Smart Match dulu ya.",
      };
    }
    return { text: renoHybridRentCopy(match, language) };
  }

  return { text: renoHybridFaqCopy(input.chipId, language) };
}
