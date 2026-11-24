import { NextResponse } from "next/server";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getBucketName, getS3Client } from "@/lib/s3";
import { ASSET_ALIAS_ID_PATTERN } from "@/lib/s3-alias";
import { resolveAssetAlias } from "@/lib/s3-alias-index";

const CONTENT_TYPE_MAP: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".json": "application/json",
};

function notFound() {
  return new NextResponse("Resource not found", { status: 404 });
}

function getContentType(path: string): string {
  const ext = path.substring(path.lastIndexOf(".")).toLowerCase();
  return CONTENT_TYPE_MAP[ext] || "application/octet-stream";
}

/** Hanya image (dan json) yang dilayani langsung — selaras s3-proxy publik. */
function shouldServeDirectly(path: string): boolean {
  const ext = path.substring(path.lastIndexOf(".")).toLowerCase();
  return [".jpg", ".jpeg", ".png", ".webp", ".json"].includes(ext);
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path } = await params;
  if (path.length !== 1 || !ASSET_ALIAS_ID_PATTERN.test(path[0])) return notFound();
  const id = path[0];

  try {
    const key = await resolveAssetAlias(id);
    if (!key) return notFound();
    if (!shouldServeDirectly(key)) return notFound();

    const object = await getS3Client().send(
      new GetObjectCommand({ Bucket: getBucketName(), Key: key }),
    );
    const stream = object.Body?.transformToWebStream();
    if (!stream) return notFound();

    const headers = new Headers({
      "Content-Type": getContentType(key),
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "cross-origin",
    });
    if (typeof object.ContentLength === "number") {
      headers.set("Content-Length", String(object.ContentLength));
    }
    if (object.ETag) headers.set("ETag", object.ETag);
    return new NextResponse(stream, { headers });
  } catch (error) {
    console.error("Asset alias error:", error);
    return notFound();
  }
}
