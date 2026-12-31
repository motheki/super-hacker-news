import type { KVNamespace } from "void/cloudflare";

// These tests exercise JSON reads and expiring writes only.
export function fakeKV(
  get: (key: string) => Promise<unknown>,
  put?: (key: string, body: string, options: { expirationTtl: number }) => Promise<void>,
) {
  return { get, put } as KVNamespace;
}
