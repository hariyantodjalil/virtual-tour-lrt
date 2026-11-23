import { tool } from "ai";
import { z } from "zod";
import type { RenoMatchContext } from "@/lib/reno-explain";

export const RENO_SHOW_UNIT_TOOL = "showRecommendedUnit" as const;
export const RENO_OFFER_ACTIONS_TOOL = "offerPortalActions" as const;

export const showRecommendedUnitInputSchema = z.object({
  rank: z
    .number()
    .int()
    .min(1)
    .max(3)
    .optional()
    .describe("Urutan rekomendasi Smart Match (1 = teratas). Default 1 jika tidak disebut."),
  code: z
    .string()
    .max(64)
    .optional()
    .describe("Kode unit bila mitra menyebut kode eksplisit."),
  unitId: z
    .string()
    .max(64)
    .optional()
    .describe("ID unit internal bila diketahui."),
});

export type ShowRecommendedUnitInput = z.infer<typeof showRecommendedUnitInputSchema>;

/** Tombol generative UI di bubble Reno (bukan link markdown). */
export const renoPortalActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("smart_match"),
    label: z.string().max(48).optional().describe("Label tombol, mis. Ke Smart Match"),
  }),
  z.object({
    type: z.literal("login"),
    label: z.string().max(48).optional().describe("Label tombol login mitra"),
  }),
  z.object({
    type: z.literal("open_unit"),
    rank: z.number().int().min(1).max(3).optional(),
    code: z.string().max(64).optional(),
    label: z.string().max(48).optional().describe("Label, mis. Lihat unit #1"),
  }),
]);

export const offerPortalActionsInputSchema = z.object({
  actions: z
    .array(renoPortalActionSchema)
    .min(1)
    .max(4)
    .describe("1–4 tombol aksi portal untuk ditampilkan di chat."),
});

export type RenoPortalAction = z.infer<typeof renoPortalActionSchema>;
export type OfferPortalActionsInput = z.infer<typeof offerPortalActionsInputSchema>;

export type RenoMatchUnit = RenoMatchContext["matches"][number];

/** Tool client-side — tanpa execute; UI yang mengubah tampilan tur/halaman. */
export function renoChatTools() {
  return {
    [RENO_SHOW_UNIT_TOOL]: tool({
      description:
        "Tampilkan tombol konfirmasi untuk membuka unit rekomendasi Smart Match di virtual tour. " +
        "Pakai saat mitra sudah jelas minta diarahkan/dibuka. Jangan kirim URL/link di teks chat.",
      inputSchema: showRecommendedUnitInputSchema,
    }),
    [RENO_OFFER_ACTIONS_TOOL]: tool({
      description:
        "Tampilkan tombol aksi di UI chat (generative UI). Pakai saat menyarankan langkah berikutnya: " +
        "ke Smart Match, login mitra, atau lihat unit rekomendasi #1/#2/#3. " +
        "Jangan tulis URL/markdown link — cukup panggil tool ini bersama teks singkat.",
      inputSchema: offerPortalActionsInputSchema,
    }),
  };
}

export function resolveMatchUnit(
  context: RenoMatchContext | null | undefined,
  input: ShowRecommendedUnitInput,
): RenoMatchUnit | null {
  const matches = context?.matches;
  if (!matches?.length) return null;

  const code = input.code?.trim().toLowerCase();
  if (input.unitId || code) {
    return matches.find((item) => (
      (!input.unitId || item.id === input.unitId)
      && (!code || item.code.toLowerCase() === code)
    )) ?? null;
  }

  const rank = input.rank ?? 1;
  return matches[rank - 1] ?? null;
}

export type ShowRecommendedUnitResult =
  | {
      ok: true;
      code: string;
      stationSlug: string;
      stationName: string;
      mode: "tour" | "route";
    }
  | {
      ok: false;
      error: "NO_MATCH_CONTEXT" | "UNIT_NOT_FOUND";
    };
