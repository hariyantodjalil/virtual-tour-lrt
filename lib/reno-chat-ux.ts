import type { RenoMatchContext, RenoUnitFocus } from "@/lib/reno-explain";

export type RenoQuickReply = {
  id: string;
  label: string;
  prompt: string;
};

const CATEGORY_SHORT: Record<string, string> = {
  food: "F&B",
  retail: "Ritel",
  services: "Jasa",
  atm: "ATM",
  vending: "Vending",
};

/** Chip cepat saat chat kosong / setelah sapaan. */
export function renoGreetingReplies(hasMatches: boolean, canChat: boolean): RenoQuickReply[] {
  if (!canChat) {
    return [
      {
        id: "ask-login",
        label: "Kenapa perlu login?",
        prompt: "Kenapa saya perlu login mitra untuk pakai Reno dan Smart Match?",
      },
    ];
  }
  if (!hasMatches) {
    return [
      {
        id: "how-smart-match",
        label: "Cara Smart Match",
        prompt: "Jelaskan singkat cara kerja Smart Match dan apa yang perlu saya isi.",
      },
      {
        id: "what-reno",
        label: "Reno bisa bantu apa?",
        prompt: "Apa saja yang bisa kamu bantu terkait unit komersial dan virtual tour?",
      },
    ];
  }
  return [
    {
      id: "why-fit",
      label: "Kenapa cocok?",
      prompt: "Kenapa rekomendasi Smart Match ini cocok untuk usaha saya? Ringkas saja.",
    },
    {
      id: "compare",
      label: "Bandingkan unit",
      prompt: "Bandingkan singkat rekomendasi #1, #2, dan #3: posisi, luas, dan keunggulan masing-masing.",
    },
    {
      id: "facilities",
      label: "Fasilitas & listrik",
      prompt: "Ringkas fasilitas penting (listrik, air, AC, exit terdekat) untuk unit rekomendasi.",
    },
    {
      id: "open-first",
      label: "Arahkan ke #1",
      prompt: "Arahkan saya ke rekomendasi pertama di virtual tour.",
    },
  ];
}

/** Follow-up setelah jawaban asisten terakhir. */
export function renoFollowUpReplies(input: {
  hasMatches: boolean;
  unitFocus: RenoUnitFocus | null;
}): RenoQuickReply[] {
  if (input.unitFocus) {
    return [
      {
        id: "focus-position",
        label: "Posisi unit ini",
        prompt: "Jelaskan lagi posisi unit yang sedang saya lihat (lantai, lokasi, exit terdekat).",
      },
      {
        id: "focus-nearby",
        label: "Sekitar unit",
        prompt: "Fasilitas atau area sekitar unit ini apa saja yang relevan untuk usaha?",
      },
      {
        id: "focus-other",
        label: "Lihat opsi lain",
        prompt: "Bandingkan unit ini dengan rekomendasi Smart Match lainnya.",
      },
    ];
  }
  if (input.hasMatches) {
    return [
      {
        id: "fu-why",
        label: "Lebih detail",
        prompt: "Jelaskan lebih detail kenapa unit teratas paling cocok.",
      },
      {
        id: "fu-open-2",
        label: "Buka unit #2",
        prompt: "Arahkan saya ke rekomendasi kedua di virtual tour.",
      },
      {
        id: "fu-rent",
        label: "Luas & sewa",
        prompt: "Ringkas luas dan estimasi sewa tiap rekomendasi dari data yang ada.",
      },
    ];
  }
  return [
    {
      id: "fu-start",
      label: "Mulai Smart Match",
      prompt: "Saya siap mencari unit. Apa kriteria penting yang harus saya siapkan sebelum Smart Match?",
    },
  ];
}

export function renoContextStrip(
  matchContext: RenoMatchContext | null,
  unitFocus: RenoUnitFocus | null,
): string | null {
  if (unitFocus) {
    const bits = [
      unitFocus.code,
      unitFocus.station.name,
      unitFocus.floor,
      unitFocus.location,
    ].filter(Boolean);
    return bits.join(" · ");
  }
  const matches = matchContext?.matches ?? [];
  if (!matches.length) return null;
  const stations = [...new Set(matches.map((unit) => unit.station.name))];
  const criteria = matchContext?.criteria;
  const categories = (criteria?.categories?.length
    ? criteria.categories
    : criteria?.category
      ? [criteria.category]
      : []
  ).map((value) => CATEGORY_SHORT[value] ?? value);
  const bits = [
    `${matches.length} rekomendasi`,
    stations.slice(0, 2).join(", "),
    categories.length ? categories.join(", ") : null,
  ].filter(Boolean);
  return bits.join(" · ");
}
