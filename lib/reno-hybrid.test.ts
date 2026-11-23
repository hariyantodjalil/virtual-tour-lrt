import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { RenoMatchContext } from "./reno-explain";
import {
  isRenoHybridSafeChipId,
  resolveRenoHybridReply,
  renoHybridFacilitiesCopy,
  renoHybridRentCopy,
} from "./reno-hybrid";

const match: RenoMatchContext = {
  matches: [
    {
      id: "u1",
      code: "BEK-CON-UNP-F-005",
      name: "Kios 005",
      type: "KIOS",
      area: 1.6,
      monthlyRent: 7_500_000,
      location: "Concourse",
      floor: "Concourse",
      nearestExit: "Exit A",
      nearbyFacilities: ["Toilet"],
      powerSupply: "2200 Watt",
      waterAccess: false,
      airConditioning: true,
      panoramaUrl: "https://cdn.example.com/long.jpg",
      match: "declared",
      station: { slug: "bekasi-barat", name: "Bekasi Barat" },
    },
    {
      id: "u2",
      code: "CK2-CON-PAD-F-002",
      name: "Kios 002",
      type: "KIOS",
      area: 4,
      monthlyRent: 8_000_000,
      location: "Concourse",
      floor: "Concourse",
      nearestExit: "Exit B",
      nearbyFacilities: [],
      powerSupply: "4000 Watt",
      waterAccess: true,
      airConditioning: true,
      panoramaUrl: null,
      match: "type",
      station: { slug: "cikunir-2", name: "Cikunir 2" },
    },
  ],
  criteria: {
    stations: [{ slug: "bekasi-barat", name: "Bekasi Barat" }],
    categories: ["food"],
  },
};

describe("reno-hybrid", () => {
  it("hanya chip hybrid-safe yang diizinkan", () => {
    assert.equal(isRenoHybridSafeChipId("open-first"), true);
    assert.equal(isRenoHybridSafeChipId("why-fit"), false);
    assert.equal(isRenoHybridSafeChipId("compare"), false);
  });

  it("open-first mengembalikan copy + rank 1", () => {
    const reply = resolveRenoHybridReply({ chipId: "open-first", matchContext: match });
    assert.ok(reply);
    assert.equal(reply!.openRank, 1);
    assert.match(reply!.text, /BEK-CON-UNP-F-005/);
  });

  it("fu-open-2 mengembalikan rank 2", () => {
    const reply = resolveRenoHybridReply({ chipId: "fu-open-2", matchContext: match });
    assert.ok(reply);
    assert.equal(reply!.openRank, 2);
    assert.match(reply!.text, /CK2-CON-PAD-F-002/);
  });

  it("facilities & rent template berisi kode unit", () => {
    assert.match(renoHybridFacilitiesCopy(match), /2200 Watt/);
    assert.match(renoHybridRentCopy(match), /1\.6 m²/);
    assert.match(renoHybridRentCopy(match), /7\.500\.000/);
  });

  it("chip naratif tidak di-bypass", () => {
    assert.equal(resolveRenoHybridReply({ chipId: "why-fit", matchContext: match }), null);
    assert.equal(resolveRenoHybridReply({ chipId: "compare", matchContext: match }), null);
  });
});
