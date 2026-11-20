import assert from "node:assert/strict";
import { test } from "node:test";
import { sanitizeAuthRedirect } from "./auth-redirect";

test("accepts internal login return routes and preserves navigation state", () => {
  for (const path of [
    "/",
    "/cms/virtual-tour/station-id?scene=gate-a#point",
    "/partner/inquiries/inquiry-id",
    "/station/bekasi-barat?pendingFavorite=CWG-CON-001",
    "/train/lrt-jabodebek?scene=gerbong-1",
    "/partner/favorites?returnPath=%2Fstation%2Fcawang",
  ]) {
    assert.equal(sanitizeAuthRedirect(path), path);
  }
});

test("rejects external and non-navigation destinations", () => {
  for (const target of [null, undefined, "", "https://external.invalid/", "//external.invalid/",
    "/api/auth/logout", "/cms-other/dashboard", "/login", "/cms/login/",
  ]) {
    assert.equal(sanitizeAuthRedirect(target), null);
  }
});

test("rejects path input that could change meaning during URL normalization", () => {
  for (const pathname of [
    "/partner/../cms",
    "/partner/%2e%2e",
    "/partner/item%2fid",
    "/partner/item%252fid",
    "/partner/item\\child",
    "/partner/item\tchild",
    "/partner//favorites",
    " /partner",
  ]) {
    assert.equal(sanitizeAuthRedirect(pathname), null);
  }
});
