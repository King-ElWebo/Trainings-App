import { parseEnv } from "@neon/env";
import { Files } from "files-sdk";
import { neon as neonStorage } from "files-sdk/neon";
import neonConfig from "../../neon";

export const UPLOADS_BUCKET_NAME = "uploads" as const;

let cachedStorage: Files | null = null;

/**
 * Lazy-Initialisierung von Neon Object Storage (`uploads`-Bucket, access: "private")
 * über `files-sdk/neon` und `@neon/env`.
 */
export function getUploadsStorage(): Files {
  if (cachedStorage) {
    return cachedStorage;
  }

  const { storage } = parseEnv(neonConfig, [
    "AWS_ACCESS_KEY_ID",
    "AWS_SECRET_ACCESS_KEY",
    "AWS_ENDPOINT_URL_S3",
    "AWS_REGION",
  ]);

  cachedStorage = new Files({
    adapter: neonStorage({
      bucket: UPLOADS_BUCKET_NAME,
      endpoint: storage.endpoint,
      region: storage.region,
      accessKeyId: storage.accessKeyId,
      secretAccessKey: storage.secretAccessKey,
    }),
  });

  return cachedStorage;
}
