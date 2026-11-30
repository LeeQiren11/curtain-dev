import "server-only";
import { headers } from "next/headers";
import { ensureCustomerAccount, bootstrapAdminAccount, findSitesAccount } from "./accounts";
import { sitesRuntime } from "./runtime";

export function sitesSignInPath(locale: string, returnTo = `/${locale}/workspace`) {
  return `/signin-with-chatgpt?return_to=${encodeURIComponent(returnTo)}`;
}

export function sitesSignOutPath(locale: string) {
  return `/signout-with-chatgpt?return_to=${encodeURIComponent(`/${locale}`)}`;
}

/** Identity originates at Sites dispatch and is used only with its Worker D1 binding. */
export async function currentSitesAccount(register = false) {
  const env = sitesRuntime();
  if (!env?.DB) return { status: "unavailable" } as const;
  const requestHeaders = await headers();
  const id = requestHeaders.get("oai-authenticated-user-id");
  const email = requestHeaders.get("oai-authenticated-user-email");
  if (!id || !email) return { status: "anonymous" } as const;

  const account = register
    ? (await bootstrapAdminAccount(env.DB, { id, email }, env.SITES_BOOTSTRAP_ADMIN_ID ?? "")
       ?? await ensureCustomerAccount(env.DB, { id, email }))
    : await findSitesAccount(env.DB, id);
  return account
    ? { status: "signed-in", account, db: env.DB } as const
    : { status: "denied" } as const;
}
