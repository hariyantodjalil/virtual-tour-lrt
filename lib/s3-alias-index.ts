import { ListObjectsV2Command } from "@aws-sdk/client-s3";
import { getS3Client, getBucketName } from "@/lib/s3";
import {
  assetAliasId,
  isPublicAssetKey,
  lookupRegisteredAlias,
  PUBLIC_ASSET_PREFIXES,
} from "./s3-alias";

const FRESH_MS = 10 * 60_000;

let index: Map<string, string> | undefined;
let builtAt = 0;
let building: Promise<Map<string, string>> | undefined;

async function listPublicKeys(): Promise<string[]> {
  const client = getS3Client();
  const bucket = getBucketName();
  const keys: string[] = [];
  for (const prefix of PUBLIC_ASSET_PREFIXES) {
    let continuationToken: string | undefined;
    do {
      const res = await client.send(
        new ListObjectsV2Command({
          Bucket: bucket,
          Prefix: prefix,
          ContinuationToken: continuationToken,
        }),
      );
      for (const obj of res.Contents ?? []) {
        if (obj.Key) keys.push(obj.Key);
      }
      continuationToken = res.IsTruncated ? res.NextContinuationToken : undefined;
    } while (continuationToken);
  }
  return keys;
}

async function buildIndex(): Promise<Map<string, string>> {
  const keys = await listPublicKeys();
  const map = new Map<string, string>();
  for (const key of keys) {
    if (isPublicAssetKey(key)) map.set(assetAliasId(key), key);
  }
  return map;
}

function rebuild(): Promise<Map<string, string>> {
  building ??= buildIndex()
    .then((next) => {
      index = next;
      builtAt = Date.now();
      return next;
    })
    .finally(() => {
      building = undefined;
    });
  return building;
}

/**
 * Resolve alias id → key S3 publik.
 * Prioritas: key yang baru diunggah di proses ini (registerAssetAlias),
 * lalu index hasil listing S3.
 */
export async function resolveAssetAlias(id: string): Promise<string | undefined> {
  const fresh = lookupRegisteredAlias(id);
  if (fresh) return fresh;

  const now = Date.now();
  if (!index) await rebuild();
  else if (now - builtAt > FRESH_MS) void rebuild().catch(() => undefined);

  return index?.get(id);
}
