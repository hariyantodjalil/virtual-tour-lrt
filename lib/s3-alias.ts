/**
 * Alias pendek untuk SELURUH asset publik S3, bukan cuma tile panorama.
 *
 * F5 VIP prod (`virtualtour-lrtjabodebek.kai.id`) menolak URL bila key S3
 * melebihi ~86–88 karakter (WAF). Tile sudah di-short lewat `/api/t/{id}`;
 * modul ini memperluas shorting ke semua asset publik (foto unit, cover stasiun,
 * logo tenant, thumbnail scene, floorplan, ad-creative, dsb.) lewat `/api/a/{id}`.
 *
 * Hash deterministik (FNV-1a 64-bit) sehingga browser dan server menghitung id
 * yang sama dari key S3. Modul ini aman di-import client (tanpa node:crypto).
 */

export const ASSET_ALIAS_ROUTE = "/api/a";
export const ASSET_ALIAS_ID_PATTERN = /^[0-9a-f]{16}$/;

/**
 * Prefix key S3 yang boleh dilayani publik (sama persis dengan PUBLIC_PREFIXES
 * di `/api/s3-proxy`, minus tile yang sudah pakai `/api/t`).
 */
export const PUBLIC_ASSET_PREFIXES = [
  "virtual-tour/panoramas/",
  "virtual-tour/thumbnails/",
  "virtual-tour/floorplans/",
  "virtual-tour/ad-creatives/",
  "stations/covers/",
  "spaces/photos/",
  "spaces/train-rental/",
  "misc/",
  "panoramas/",
  "floorplans/",
  "thumbnails/",
] as const;

export function normalizeS3Key(key: string): string {
  return key.replace(/^\/+/, "").replace(/\/+$/, "");
}

export function isPublicAssetKey(key: string): boolean {
  return PUBLIC_ASSET_PREFIXES.some((prefix) => key.startsWith(prefix));
}

function fnv1a32(text: string, seed: number): string {
  let hash = seed >>> 0;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

/** Id alias deterministik (16 hex) dari key S3 — sama di browser dan server. */
export function assetAliasId(key: string): string {
  const normalized = normalizeS3Key(key);
  return `${fnv1a32(normalized, 0x811c9dc5)}${fnv1a32(normalized, 0x9e3779b9)}`;
}

/** URL pendek untuk sebuah key S3 publik. */
export function assetAliasUrl(key: string): string {
  return `${ASSET_ALIAS_ROUTE}/${assetAliasId(key)}`;
}

// ── Registry yang baru diunggah di proses ini (sebelum index S3 ter-refresh) ──
const registered = new Map<string, string>();

/** Catat key S3 publik yang baru diunggah agar aliasnya langsung bisa di-resolve. */
export function registerAssetAlias(key: string) {
  const normalized = normalizeS3Key(key);
  registered.set(assetAliasId(normalized), normalized);
}

/** Lookup cepat key yang di-register di proses ini (tanpa akses S3). */
export function lookupRegisteredAlias(id: string): string | undefined {
  return registered.get(id);
}
