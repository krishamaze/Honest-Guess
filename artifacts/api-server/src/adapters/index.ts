import { InstagramAdapter } from "./instagram-adapter";
import { ThreadsAdapter } from "./threads-adapter";
import type { PlatformAdapter, Platform, PlatformCredentials } from "./platform-adapter";
import { decrypt } from "../lib/crypto";

const adapterCache = new Map<string, PlatformAdapter>();

export function createAdapter(platform: Platform): PlatformAdapter {
  switch (platform) {
    case "instagram":
      return new InstagramAdapter();
    case "threads":
      return new ThreadsAdapter();
    default:
      throw new Error(`Unsupported platform: ${platform}`);
  }
}

export async function getAuthenticatedAdapter(
  platform: Platform,
  encryptedCredentials: string,
  cacheKey: string
): Promise<PlatformAdapter> {
  const cached = adapterCache.get(cacheKey);
  if (cached) return cached;

  const credentialsJson = decrypt(encryptedCredentials);
  const credentials: PlatformCredentials = JSON.parse(credentialsJson);

  const adapter = createAdapter(platform);
  await adapter.login(credentials);
  adapterCache.set(cacheKey, adapter);

  setTimeout(() => adapterCache.delete(cacheKey), 30 * 60 * 1000);

  return adapter;
}

export function invalidateCache(cacheKey: string): void {
  adapterCache.delete(cacheKey);
}

export type { PlatformAdapter, Platform, PlatformCredentials };
