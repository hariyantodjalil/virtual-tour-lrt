import "server-only";
import { prisma } from "@/lib/prisma";
import type { RenoMatchContext, RenoUnitFocus } from "./reno-explain";

const unitSelect = {
  id: true,
  code: true,
  name: true,
  type: true,
  area: true,
  monthlyRent: true,
  location: true,
  floor: true,
  nearestExit: true,
  nearbyFacilities: true,
  preferredUses: true,
  description: true,
  powerSupply: true,
  waterAccess: true,
  airConditioning: true,
  station: { select: { slug: true, name: true } },
} as const;

type CatalogUnit = {
  id: string;
  code: string;
  name: string;
  type: string;
  area: number;
  monthlyRent: number | null;
  location: string;
  floor: string;
  nearestExit: string | null;
  nearbyFacilities: string[];
  preferredUses: string[];
  description: string | null;
  powerSupply: string | null;
  waterAccess: boolean;
  airConditioning: boolean;
  station: { slug: string; name: string };
};

function mapUnit(unit: CatalogUnit) {
  return {
    id: unit.id,
    code: unit.code,
    name: unit.name,
    type: unit.type,
    area: unit.area,
    monthlyRent: unit.monthlyRent && unit.monthlyRent > 0 ? unit.monthlyRent : null,
    location: unit.location,
    floor: unit.floor,
    nearestExit: unit.nearestExit,
    nearbyFacilities: unit.nearbyFacilities.slice(0, 8),
    preferredUses: unit.preferredUses.slice(0, 8),
    description: unit.description?.trim()
      ? unit.description.trim().slice(0, 800)
      : null,
    powerSupply: unit.powerSupply,
    waterAccess: unit.waterAccess,
    airConditioning: unit.airConditioning,
    station: unit.station,
  };
}

export type RenoDataCoverage = {
  withRent: number;
  withExit: number;
  withFacilities: number;
  withPreferredUses: number;
  withDescription: number;
  withPower: number;
  withWater: number;
  withAc: number;
  total: number;
};

function coverageFor(units: ReturnType<typeof mapUnit>[]): RenoDataCoverage {
  return {
    total: units.length,
    withRent: units.filter((unit) => unit.monthlyRent != null).length,
    withExit: units.filter((unit) => Boolean(unit.nearestExit)).length,
    withFacilities: units.filter((unit) => unit.nearbyFacilities.length > 0).length,
    withPreferredUses: units.filter((unit) => unit.preferredUses.length > 0).length,
    withDescription: units.filter((unit) => Boolean(unit.description)).length,
    withPower: units.filter((unit) => Boolean(unit.powerSupply?.trim())).length,
    withWater: units.filter((unit) => unit.waterAccess).length,
    withAc: units.filter((unit) => unit.airConditioning).length,
  };
}

/**
 * Muat ulang inventori server-side untuk Reno (anti-tamper + field lengkap untuk penjelasan).
 * Dipakai `/api/reno/chat` dan `/api/reno/context`.
 */
export async function getRenoCatalogContext(matchIds: string[], focusId?: string): Promise<{
  matchContext: RenoMatchContext | null;
  unitFocus: RenoUnitFocus | null;
  coverage: RenoDataCoverage;
}> {
  const ids = [...new Set([...matchIds, ...(focusId ? [focusId] : [])])];
  if (ids.length === 0) {
    return {
      matchContext: null,
      unitFocus: null,
      coverage: {
        total: 0,
        withRent: 0,
        withExit: 0,
        withFacilities: 0,
        withPreferredUses: 0,
        withDescription: 0,
        withPower: 0,
        withWater: 0,
        withAc: 0,
      },
    };
  }

  const units = await prisma.commercialSpace.findMany({
    where: {
      id: { in: ids },
      status: "TERSEDIA",
      occupancy: null,
      type: { in: ["KIOS", "RUKO", "ATM", "VENDING"] },
      station: { isActive: true },
    },
    select: unitSelect,
  });
  const byId = new Map(units.map((unit) => [unit.id, mapUnit(unit)]));
  const matches = [...new Set(matchIds)].flatMap((id) => {
    const unit = byId.get(id);
    return unit ? [{ ...unit, match: "any" as const }] : [];
  });
  const focus = focusId ? byId.get(focusId) ?? null : null;

  return {
    matchContext: matches.length ? { matches } : null,
    unitFocus: focus,
    coverage: coverageFor([
      ...matches,
      ...(focus && !matches.some((unit) => unit.id === focus.id) ? [focus] : []),
    ]),
  };
}
