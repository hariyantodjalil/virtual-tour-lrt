import assert from "node:assert/strict";
import test from "node:test";
import { renoChatRequestSchema, redactRenoText } from "./reno-request";
import { resolveMatchUnit } from "./reno-tools";
import { providerMatchCriteria, readMatchCriteria } from "./smart-match-criteria";
import { smartMatchInput } from "./smart-match";

const userMessage = { role: "user", parts: [{ type: "text", text: "Ada ruang usaha di Cawang?" }] };

test("Reno accepts text chat and keeps only inventory identifiers from browser context", () => {
  const request = renoChatRequestSchema.parse({
    messages: [userMessage],
    matchContext: { matches: [{ id: "unit-1", monthlyRent: 1 }] },
    unitFocus: { id: "unit-1", name: "Client label" },
  });
  assert.deepEqual(request.matchContext, { matches: [{ id: "unit-1" }] });
  assert.deepEqual(request.unitFocus, { id: "unit-1" });
});

test("Reno rejects unsupported attachments and chat roles", () => {
  assert.equal(renoChatRequestSchema.safeParse({
    messages: [{ ...userMessage, parts: [...userMessage.parts, { type: "file" }] }],
  }).success, false);
  assert.equal(renoChatRequestSchema.safeParse({
    messages: [{ ...userMessage, role: "system" }, userMessage],
  }).success, false);
});

test("Reno preserves business context while redacting common identifiers", () => {
  assert.equal(redactRenoText("Sewa 4 m2. mitra@example.test"), "Sewa 4 m2. [redacted]");
});

test("an explicit unit lookup cannot fall back to a different recommendation", () => {
  const first = {
    id: "first", code: "CWG-01", name: "Unit 1", type: "KIOS",
    area: 4, monthlyRent: null, location: "Concourse",
    preferredUses: ["F&B"], description: null, powerSupply: null, waterAccess: false,
    match: "any" as const,
    station: { slug: "cawang", name: "Cawang" },
  };
  const context = { matches: [first] };
  assert.equal(resolveMatchUnit(context, { code: "CWG-02" }), null);
  assert.equal(resolveMatchUnit(context, { unitId: "first", code: "CWG-02" }), null);
  assert.equal(resolveMatchUnit(context, { rank: 2 }), null);
  assert.equal(resolveMatchUnit(context, { code: "cwg-01" }), first);
});

test("Smart Match provider receives extracted criteria without free-text notes", () => {
  const input = smartMatchInput.parse({ notes: "Sewa hingga Rp 5 juta. mitra@example.test" });
  const criteria = readMatchCriteria(input, []);
  const context = providerMatchCriteria({ ...input, maxRent: criteria.maxRent }, criteria);
  assert.equal(context.maxRent, 5_000_000);
  assert.doesNotMatch(JSON.stringify(context), /example|notes|partnerNotes/i);
});
