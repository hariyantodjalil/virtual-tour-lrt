import assert from "node:assert/strict";
import test from "node:test";
import { mergeRenoMatchContext } from "./reno-context-client";
import type { RenoMatchContext } from "./reno-explain";

const baseUnit = {
  id: "u1",
  code: "CWG-01",
  name: "Unit 1",
  type: "KIOS",
  area: 12,
  monthlyRent: null as number | null,
  location: "Concourse Unpaid",
  station: { slug: "cawang", name: "Cawang" },
};

test("mergeRenoMatchContext overlay preferredUses tanpa mengubah match label", () => {
  const local: RenoMatchContext = {
    matches: [{
      ...baseUnit,
      preferredUses: [],
      description: null,
      match: "declared",
    }],
    criteria: { stations: [{ slug: "cawang", name: "Cawang" }], needsWater: true },
  };
  const server: RenoMatchContext = {
    matches: [{
      ...baseUnit,
      preferredUses: ["F&B / Coffee"],
      description: "Dekat exit A",
      powerSupply: "2200 VA",
      waterAccess: true,
      match: "any",
    }],
  };

  const merged = mergeRenoMatchContext(local, server);
  assert.equal(merged.matches[0].match, "declared");
  assert.deepEqual(merged.matches[0].preferredUses, ["F&B / Coffee"]);
  assert.equal(merged.matches[0].description, "Dekat exit A");
  assert.equal(merged.criteria?.needsWater, true);
});
