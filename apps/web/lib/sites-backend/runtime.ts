import "server-only";
import type { AccountsDatabase } from "./accounts";
import type { CatalogDatabase, CatalogStatement } from "./catalog";

type SitesRuntime = {
  DB?: CatalogDatabase & AccountsDatabase & { batch(statements: CatalogStatement[]): Promise<unknown> };
  BUCKET?: {
    put(key: string, bytes: Uint8Array, options: { httpMetadata: { contentType: string } }): Promise<unknown>;
    delete(key: string): Promise<void>;
    get(key: string): Promise<{ body: ReadableStream } | null>;
  };
  SITES_BOOTSTRAP_ADMIN_ID?: string;
};

export function sitesRuntime(): SitesRuntime | undefined {
  const context = (globalThis as Record<symbol, { env?: SitesRuntime } | undefined>)[
    Symbol.for("__cloudflare-context__")
  ];
  return context?.env;
}
