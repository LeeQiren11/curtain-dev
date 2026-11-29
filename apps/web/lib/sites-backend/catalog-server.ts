import "server-only";
import { connection } from "next/server";
import { createCatalog, type CatalogDatabase } from "./catalog";

export async function getPublicCatalog() {
  await connection();
  const context = (globalThis as Record<symbol, { env?: { DB?: CatalogDatabase } } | undefined>)[
    Symbol.for("__cloudflare-context__")
  ];
  const db = context?.env?.DB;
  return db ? createCatalog(db) : null;
}
