import { isVelunoStaging } from "@/lib/sites-backend/staging";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound, redirect } from "next/navigation";
import { ROLES } from "@/lib/auth/roles";
import { Link } from "@/lib/i18n/navigation";
import { isLocale } from "@/lib/i18n/config";
import { listManagedAccounts } from "@/lib/sites-backend/account-admin";
import { currentSitesAccount, sitesSignOutPath } from "@/lib/sites-backend/identity";
import { DispatchQueue } from "./DispatchQueue";
import { MarketSettings } from "./MarketSettings";
import { FinanceQueue } from "./FinanceQueue";
import { saveRole } from "./actions";

export const dynamic = "force-dynamic";

export default async function WorkspacePage({ params, searchParams }: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ saved?: string; error?: string; review?: string; dispatch?: string; market?: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);

  const session = await currentSitesAccount(true);
  if (session.status === "unavailable") notFound();
  if (session.status === "anonymous") redirect(`/${locale}/login`);
  if (session.status === "denied") redirect(`/${locale}/403`);
  const t = await getTranslations("workspace");
  const { account, db } = session;
  const warehouseAccess = account.role === "warehouse" || account.role === "admin";
  const support = await getTranslations("support");
  const quotes = await getTranslations("quotesSites");
  const pages = await getTranslations("page");
  const managed = account.role === "admin" ? await listManagedAccounts(db, account.userId) : [];
  const feedback = await searchParams;
  const action = saveRole.bind(null, locale);

  return (
    <section className="mx-auto max-w-4xl space-y-6 py-8">
      <h1 className="text-2xl font-medium">{t(`role.${account.role}`)}</h1>
      <p>{account.email}</p>
      {process.env.APP_BASE_URL?.includes("veluno-staging.") && (
        <p className="break-all text-sm">{(await getTranslations("catalogAdmin"))("accountId")} · {account.userId}</p>
      )}
      <a className="underline" href={sitesSignOutPath(locale)} target="_top">{t("signOut")}</a>
      {account.role === "admin" && isVelunoStaging() && <Link className="block underline" href="/workspace/role-preview">{(await getTranslations("rolePreview"))("title")}</Link>}
      {account.role === "customer" && <Link className="block underline" href="/orders">{pages("orders")}</Link>}
      {account.role === "admin" && <Link className="block underline" href="/admin/products">{pages("adminProducts")}</Link>}
      {["customer","cs","cs_lead","admin"].includes(account.role) && <Link className="block underline" href="/quotes">{quotes("title")}</Link>}
      {["customer","cs","cs_lead","admin"].includes(account.role) && <Link className="block underline" href="/support">{support("title")}</Link>}
      {warehouseAccess && <Link className="block underline" href="/warehouse/batches">{pages("whBatches")}</Link>}
      {(account.role === "factory" || account.role === "warehouse") && (
        <DispatchQueue db={db} actor={account.userId} role={account.role} locale={locale} feedback={feedback.dispatch} />
      )}
      {(account.role === "finance" || account.role === "admin") && (
        <FinanceQueue db={db} actorId={account.userId} locale={locale} feedback={feedback.review} />
      )}
      {account.role === "admin" && <MarketSettings db={db} actor={account.userId} locale={locale} feedback={feedback.market} />}
      {account.role === "admin" && (
        <section className="space-y-4 border-t pt-6">
          <h2 className="text-lg font-medium">{t("manage")}</h2>
          {feedback.saved && <p role="status">{t("saved")}</p>}
          {feedback.error && <p role="alert">{t("error")}</p>}
          {managed.filter((user) => user.user_id !== account.userId).map((user) => (
            <form key={user.user_id} action={action} className="grid gap-3 border p-4 tablet:grid-cols-2">
              <p className="font-medium tablet:col-span-2">{user.email ?? user.user_id}</p>
              <input type="hidden" name="userId" value={user.user_id} />
              <label className="grid gap-1">{t("roleLabel")}
                <select name="role" defaultValue={user.role} className="min-h-touch border px-2">
                  {ROLES.map((role) => <option key={role} value={role}>{t(`role.${role}`)}</option>)}
                </select>
              </label>
              <label className="grid gap-1">{t("factory")}
                <input name="factoryId" defaultValue={user.factory_id ?? ""} className="min-h-touch border px-2" />
              </label>
              <label className="grid gap-1">{t("countries")}
                <input name="countries" defaultValue={(JSON.parse(user.assigned_countries) as string[]).join(", ")} className="min-h-touch border px-2" />
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" name="active" defaultChecked={user.is_active === 1} />{t("active")}
              </label>
              <button type="submit" className="min-h-touch bg-ink px-4 text-paper">{t("save")}</button>
            </form>
          ))}
        </section>
      )}
    </section>
  );
}
