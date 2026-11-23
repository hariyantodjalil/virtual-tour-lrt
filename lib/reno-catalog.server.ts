import "server-only";
import { prisma } from "@/lib/prisma";
import type { RenoMatchContext, RenoUnitFocus } from "./reno-explain";

export async function getRenoCatalogContext(matchIds: string[], focusId?: string): Promise<{
  matchContext: RenoMatchContext | null;
  unitFocus: RenoUnitFocus | null;
}> {
  const ids = [...new Set([...matchIds, ...(focusId ? [focusId] : [])])];
  if (ids.length === 0) return { matchContext: null, unitFocus: null };

  const units = await prisma.commercialSpace.findMany({
    where: {
      id: { in: ids },
      status: "TERSEDIA",
      occupancy: null,
      type: { in: ["KIOS", "RUKO", "ATM", "VENDING"] },
      station: { isActive: true },
    },
    select: {
      id: true, code: true, name: true, type: true, area: true,
      monthlyRent: true, location: true, floor: true, nearestExit: true,
      nearbyFacilities: true, powerSupply: true, waterAccess: true,
      airConditioning: true, station: { select: { slug: true, name: true } },
    },
  });
  const byId = new Map(units.map(unit => [unit.id, {
    ...unit,
    monthlyRent: unit.monthlyRent && unit.monthlyRent > 0 ? unit.monthlyRent : null,
    nearbyFacilities: unit.nearbyFacilities.slice(0, 8),
  }]));
  const matches = [...new Set(matchIds)].flatMap(id => {
    const unit = byId.get(id);
    return unit ? [{ ...unit, match: "any" as const }] : [];
  });

  return {
    matchContext: matches.length ? { matches } : null,
    unitFocus: focusId ? byId.get(focusId) ?? null : null,
  };
}
