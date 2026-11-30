import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link, redirect } from "@/lib/i18n/navigation";
import { isLocale } from "@/lib/i18n/config";
import { currentSitesAccount, sitesSignInPath } from "@/lib/sites-backend/identity";
import { getPublicCatalog } from "@/lib/sites-backend/catalog-server";
import { listCatalogQuotes } from "@/lib/sites-backend/catalog-quotes";
import { saveQuote } from "./actions";

export const dynamic = "force-dynamic";

export default async function Page({ params, searchParams }: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ sku?: string; result?: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) return redirect({ href: "/", locale: "en" });
  setRequestLocale(locale);
  const [session, t, common, query] = await Promise.all([
    currentSitesAccount(true), getTranslations("quotesSites"), getTranslations("common"), searchParams,
  ]);
  if (session.status === "anonymous") {
    const back = `/${locale}/quotes${query.sku ? `?sku=${encodeURIComponent(query.sku)}` : ""}`;
    const signIn = sitesSignInPath(locale, back);
    return <section className="space-y-4"><h1>{t("title")}</h1><a href={signIn} className="underline" target="_top">{t("signIn")}</a></section>;
  }
  if (session.status !== "signed-in") return redirect({ href: "/workspace", locale });
  const { account, db } = session;
  const customer = account.role === "customer";
  if (!customer && !["cs","cs_lead","admin"].includes(account.role)) return redirect({ href: "/403", locale });
  const catalog = customer && query.sku ? await getPublicCatalog() : null;
  const sku = catalog && query.sku ? await catalog.getSku(query.sku) : null;
  const list = await listCatalogQuotes(db, account.userId);
  const action = saveQuote.bind(null, locale);
  const input = "block w-full border px-2 py-2";
  const button = "w-fit bg-ink px-4 py-2 text-paper";

  return (
    <section className="space-y-5">
      <Link href="/workspace" className="underline">{common("back")}</Link>
      <h1 className="text-xl font-medium">{t("title")}</h1>
      {query.result === "saved" && <p role="status">{t("saved")}</p>}
      {query.result === "invalid" && <p role="alert">{t("invalid")}</p>}
      {sku && <form action={action} className="grid gap-3 border p-4">
        <input type="hidden" name="sku" value={sku.id} />
        <p>{sku.sku_code}</p>
        <label>{t("market")}<select className={input} name="country"><option value="ID">{t("indonesia")}</option><option value="VN">{t("vietnam")}</option></select></label>
        <label>{t("quantity")}<input className={input} name="quantity" type="number" min={sku.moq} defaultValue={sku.moq} required /></label>
        <label>{t("note")}<textarea className={input} name="note" maxLength={1000} /></label>
        <button className={button}>{t("request")}</button>
      </form>}
      {list.length === 0 && <p>{common("empty")}</p>}
      {list.map((row) => {
        const currency = row.country_code === "VN" ? "VND" : "IDR";
        return <article key={row.id} className="space-y-3 border p-4">
          <Link href={`/products/${encodeURIComponent(row.sku_id)}`} className="underline">{row.sku_code}</Link>
          <p>{t("quantity")} · {row.quantity} · {row.country_code}</p>
          {row.note && <p className="whitespace-pre-wrap">{row.note}</p>}
          {row.amount === null ? <p>{t("pending")}</p> : <>
            <p>{new Intl.NumberFormat(locale, { style: "currency", currency }).format(row.amount)}</p>
            <p className="whitespace-pre-wrap">{row.reply}</p>
          </>}
          {!customer && row.amount === null && <form action={action} className="grid gap-3">
            <input type="hidden" name="quote" value={row.id} />
            <label>{t("amount", { currency })}<input className={input} name="amount" type="number" min="1" required /></label>
            <label>{t("terms")}<textarea className={input} name="reply" maxLength={2000} required /></label>
            <button className={button}>{t("send")}</button>
          </form>}
        </article>;
      })}
    </section>
  );
}
