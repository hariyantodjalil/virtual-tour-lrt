"use client";

import {
  renoMatchContextSchema,
  renoUnitFocusSchema,
  type RenoMatchContext,
  type RenoUnitFocus,
} from "./reno-explain";

type RenoContextResponse = {
  matchContext: RenoMatchContext | null;
  unitFocus: RenoUnitFocus | null;
  coverage?: Record<string, number>;
};

/**
 * Muat ulang field inventori (preferredUses, description, utilitas) lewat API khusus Reno.
 * Klien hanya kirim ID — server yang mengisi fakta.
 */
export async function fetchRenoCatalogContext(input: {
  matchIds?: string[];
  focusId?: string;
  signal?: AbortSignal;
}): Promise<RenoContextResponse | null> {
  const matchIds = [...new Set((input.matchIds ?? []).filter(Boolean))].slice(0, 3);
  if (!matchIds.length && !input.focusId) return null;

  const response = await fetch("/api/reno/context", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      matchIds,
      ...(input.focusId ? { focusId: input.focusId } : {}),
    }),
    signal: input.signal,
    credentials: "same-origin",
  });
  if (!response.ok) return null;

  const raw = await response.json() as RenoContextResponse;
  return {
    matchContext: raw.matchContext
      ? renoMatchContextSchema.parse(raw.matchContext)
      : null,
    unitFocus: raw.unitFocus
      ? renoUnitFocusSchema.parse(raw.unitFocus)
      : null,
    coverage: raw.coverage,
  };
}

/** Gabungkan kriteria Smart Match lokal dengan fakta unit dari server. */
export function mergeRenoMatchContext(
  local: RenoMatchContext,
  server: RenoMatchContext | null,
): RenoMatchContext {
  if (!server?.matches.length) return local;
  const byId = new Map(server.matches.map((unit) => [unit.id, unit]));
  return renoMatchContextSchema.parse({
    matches: local.matches.map((localUnit) => {
      const fresh = byId.get(localUnit.id);
      if (!fresh) return localUnit;
      return {
        ...fresh,
        // Pertahankan evidence ranking dari Smart Match.
        match: localUnit.match,
        panoramaUrl: localUnit.panoramaUrl ?? fresh.panoramaUrl,
      };
    }),
    criteria: local.criteria,
  });
}
