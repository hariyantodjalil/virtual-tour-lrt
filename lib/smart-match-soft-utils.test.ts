import assert from "node:assert/strict";
import test from "node:test";
import { rankMatchUnits, smartMatchInput, type MatchUnit } from "./smart-match";
import { readMatchCriteria } from "./smart-match-criteria";

function unit(partial: Partial<MatchUnit> & Pick<MatchUnit, "id" | "code">): MatchUnit {
  return {
    name: partial.name ?? partial.code,
    type: partial.type ?? "KIOS",
    area: partial.area ?? 12,
    monthlyRent: partial.monthlyRent ?? null,
    location: partial.location ?? "Concourse Unpaid",
    preferredUses: partial.preferredUses ?? [],
    description: partial.description ?? null,
    powerSupply: partial.powerSupply ?? null,
    waterAccess: partial.waterAccess ?? false,
    airConditioning: partial.airConditioning ?? false,
    floor: partial.floor ?? "G",
    nearestExit: partial.nearestExit ?? null,
    nearbyFacilities: partial.nearbyFacilities ?? [],
    concourseSlot: partial.concourseSlot ?? { access: "UNP" },
    station: partial.station ?? { slug: "cawang", name: "Cawang" },
    panoramaUrl: null,
    ...partial,
  };
}

test("soft utilities: butuh listrik+air tidak mengosongkan hasil bila flag master data kosong", () => {
  const input = smartMatchInput.parse({
    categories: ["food"],
    stations: ["cawang"],
    notes: "usaha kopi kecil butuh listrik dan air",
  });
  const criteria = readMatchCriteria(input, [{ slug: "cawang", name: "Cawang" }]);
  assert.equal(criteria.needsPower, true);
  assert.equal(criteria.needsWater, true);

  const ranked = rankMatchUnits([
    unit({ id: "a", code: "A-1", preferredUses: ["F&B / Coffee"], waterAccess: false, powerSupply: null }),
    unit({ id: "b", code: "B-1", preferredUses: ["F&B"], waterAccess: true, powerSupply: "2200 VA" }),
  ], input, criteria);

  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].code, "B-1");
  assert.deepEqual(ranked[0].preferredUses, ["F&B"]);
});

test("MatchResult membawa preferredUses dan description", () => {
  const input = smartMatchInput.parse({ categories: ["flexible"] });
  const criteria = readMatchCriteria(input, []);
  const ranked = rankMatchUnits([
    unit({
      id: "c",
      code: "C-1",
      preferredUses: ["Retail"],
      description: "Dekat koridor utama",
    }),
  ], input, criteria);
  assert.equal(ranked[0].preferredUses[0], "Retail");
  assert.equal(ranked[0].description, "Dekat koridor utama");
});
