import "server-only";
import type { AccountsDatabase } from "./accounts";
import type { CatalogDatabase } from "./catalog";

type SitesRuntime = {
  DB?: AccountsDatabase & CatalogDatabase;
  SITES_BOOTSTRAP_ADMIN_ID?: string;
};

export function sitesRuntime(): SitesRuntime | undefined {
  const context = (globalThis as Record<symbol, { env?: SitesRuntime } | undefined>)[
    Symbol.for("__cloudflare-context__")
  ];
  return context?.env;
}
