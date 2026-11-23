import { z } from "zod";
import { renoLanguageSchema } from "./reno-explain";

export const RENO_HISTORY_LIMIT = 24;

const unitId = z.string().trim().min(1).max(64);
const text = z.object({ type: z.literal("text"), text: z.string().max(1800) });

const message = z.discriminatedUnion("role", [
  z.object({
    role: z.literal("user"),
    parts: z.array(text).min(1).max(8).refine(parts => parts.reduce((length, part) => length + part.text.length, 0) <= 1000),
  }),
  z.object({
    role: z.literal("assistant"),
    parts: z.array(z.discriminatedUnion("type", [
      text,
      z.object({ type: z.literal("step-start") }),
      z.object({ type: z.literal("reasoning") }),
      z.object({ type: z.literal("tool-showRecommendedUnit") }),
      z.object({ type: z.literal("tool-offerPortalActions") }),
    ])).max(24),
  }),
]);

export const renoChatRequestSchema = z.object({
  messages: z.array(message).min(1).max(RENO_HISTORY_LIMIT).refine(items => items.at(-1)?.role === "user"),
  matchContext: z.object({ matches: z.array(z.object({ id: unitId })).max(3) }).optional(),
  unitFocus: z.object({ id: unitId }).optional(),
  language: renoLanguageSchema.optional(),
  chipId: z.string().max(40).optional(),
});

export function redactRenoText(text: string) {
  return text
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[redacted]")
    .replace(/(?:\+62|\b(?:62|0))8(?:[ .()-]*\d){7,11}\b/g, "[redacted]")
    .replace(/\b\d{16}\b/g, "[redacted]");
}
