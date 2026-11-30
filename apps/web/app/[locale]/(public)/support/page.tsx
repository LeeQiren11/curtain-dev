import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link, redirect } from "@/lib/i18n/navigation";
import { isLocale } from "@/lib/i18n/config";
import { currentSitesAccount, sitesSignInPath } from "@/lib/sites-backend/identity";
import { listSupportThreads, readSupportThread } from "@/lib/sites-backend/support";
import { sendSupportMessage } from "./actions";
import { RefreshMessages } from "./RefreshMessages";

export const dynamic = "force-dynamic";

export default async function Page({ params, searchParams }: {
  params: Promise<{locale: string}>;
  searchParams: Promise<{country?: string; thread?: string; error?: string}>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) return redirect({ href: "/", locale: "en" });
  setRequestLocale(locale);
  const [session, t, quote, query] = await Promise.all([
    currentSitesAccount(true), getTranslations("support"), getTranslations("quotesSites"), searchParams,
  ]);
  if (session.status === "anonymous") {
    return <a href={sitesSignInPath(locale, `/${locale}/support`)} target="_top" className="underline">{t("signIn")}</a>;
  }
  if (session.status !== "signed-in") return redirect({ href: "/403", locale });
  const { account, db } = session;
  const customer = account.role === "customer";
  if (!customer && !["cs", "cs_lead", "admin"].includes(account.role)) return redirect({ href: "/403", locale });
  const country = query.country === "ID" || query.country === "VN" ? query.country : (locale === "vi" ? "VN" : "ID");
  const threads = customer ? [] : await listSupportThreads(db, account.userId);
  const thread = threads.find((row) => row.customer_id === query.thread && row.country_code === country);
  const id = customer ? account.userId : thread?.customer_id;
  const messages = id ? await readSupportThread(db, account.userId, id, country) : [];
  const formatDate = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

  return <section className="mx-auto max-w-3xl space-y-4">
    <RefreshMessages />
    <h1 className="text-xl font-medium">{t("title")}</h1>
    {customer ? (
      <nav className="flex gap-4">
        {(["ID","VN"] as const).map((code) => (
          <Link key={code} href={{ pathname: "/support", query: { country: code } }} aria-current={country === code ? "page" : undefined} className="underline">
            {quote(code === "ID" ? "indonesia" : "vietnam")}
          </Link>
        ))}
      </nav>
    ) : (
      <nav className="grid gap-2">
        {threads.map((row) => <Link key={JSON.stringify([row.customer_id,row.country_code])}
          href={{ pathname:"/support", query:{ thread:row.customer_id, country:row.country_code } }} className="underline">
          {row.email ?? t("customer")} · {row.country_code}
        </Link>)}
      </nav>
    )}
    {query.error && <p role="alert">{t("failed")}</p>}
    {messages.length === 0 && <p>{t(customer ? "start" : "select")}</p>}
    <ol className="grid gap-2">
      {messages.map((message) => {
        const time = message.created_at.replace(" ", "T") + "Z";
        return <li key={message.id} className="space-y-1 rounded border p-3">
          <p className="text-sm">{t(message.from_staff ? "staff" : "customer")} · <time dateTime={time}>{formatDate.format(new Date(time))}</time></p>
          <p className="whitespace-pre-wrap break-words">{message.body}</p>
        </li>;
      })}
    </ol>
    {id && <form action={sendSupportMessage.bind(null,locale)} className="grid gap-2">
      <input type="hidden" name="customer" value={id} />
      <input type="hidden" name="country" value={country} />
      <label>{t("message")}<textarea className="block w-full rounded border p-2" name="message" required maxLength={2000} rows={3} /></label>
      <button className="w-fit bg-ink px-4 py-2 text-paper">{t("send")}</button>
    </form>}
  </section>;
}
