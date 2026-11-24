import { assetAliasUrl, isPublicAssetKey, normalizeS3Key } from "./s3-alias";

// Root-level folder yang disimpan di S3 (new structure + legacy backward compat)
const S3_ROOT_FOLDERS = [
  // Struktur baru (terorganisir per kategori)
  "/virtual-tour/",
  "/stations/",
  "/spaces/",
  "/misc/",
  // Legacy paths (backward compat untuk data lama)
  "/panoramas/",
  "/floorplans/",
  "/thumbnails/",
];

/** Ambil key S3 dari URL `/api/s3-proxy/{key}` bila cocok, selain itu null. */
function keyFromProxyUrl(s3Url: string): string | null {
  const idx = s3Url.indexOf("/api/s3-proxy/");
  if (idx === -1) return null;
  return s3Url.slice(idx + "/api/s3-proxy/".length);
}

/**
 * F5 prod menolak key S3 ≥ 86 char. Semua asset publik kini disajikan lewat
 * alias pendek `/api/a/{id}` (deterministik dari key), bukan `/api/s3-proxy/...`.
 * Asset privat (dokumen pengajuan, dll.) tetap lewat `/api/s3-proxy` yang ber-auth.
 */
export function getS3ProxyUrl(s3Url: string): string {
  if (!s3Url) return s3Url;
  if (s3Url.startsWith("data:")) return s3Url;
  if (s3Url.includes("/api/a/")) return s3Url;
  if (s3Url.startsWith("http://") || s3Url.startsWith("https://")) return s3Url;

  // Legacy `/api/s3-proxy/{key}` — short juga bila public.
  const proxied = keyFromProxyUrl(s3Url);
  if (proxied !== null) {
    const key = normalizeS3Key(proxied);
    return isPublicAssetKey(key) ? assetAliasUrl(key) : s3Url;
  }

  if (S3_ROOT_FOLDERS.some((prefix) => s3Url.startsWith(prefix))) {
    const key = normalizeS3Key(s3Url);
    // Tile multires punya jalur alias sendiri (`/api/t`).
    if (key.startsWith("virtual-tour/panorama-tiles/")) {
      return `/api/s3-proxy/${key}`;
    }
    return isPublicAssetKey(key) ? assetAliasUrl(key) : `/api/s3-proxy/${key}`;
  }

  return s3Url;
}

export function resolvePublicAssetUrl(url: string): string {
  if (!url) return url;
  if (url.startsWith("/brand/") || url.startsWith("/images/")) return url;
  return getS3ProxyUrl(url);
}

export function shouldUnoptimizeImage(url: string): boolean {
  return url.startsWith("/api/") || url.startsWith("http://") || url.startsWith("https://");
}

export function getImageUrl(s3Url: string): string {
  return getS3ProxyUrl(s3Url);
}

export function toS3Path(key: string): string {
  return key.startsWith("/") ? key : `/${key}`;
}
