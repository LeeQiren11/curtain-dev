import "server-only";
import { connection } from "next/server";
import { createCatalog } from "./catalog";
import { sitesRuntime } from "./runtime";

export async function getPublicCatalog() {
  await connection();
  const db = sitesRuntime()?.DB;
  return db ? createCatalog(db) : null;
}
