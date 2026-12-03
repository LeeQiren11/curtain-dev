import { getTranslations } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import type { createAdminClient } from "@/lib/supabase/admin";
import { formatDate, formatMoney } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/config";

type Db = Awaited<ReturnType<typeof createClient>> | ReturnType<typeof createAdminClient>;

/**
 * 客服侧栏（12.5）：当前会话关联客户的资料、最近订单与报价，以及“新建报价 / 代客下单”入口。
 * 只显示售价与订单金额，不含出厂价、加价率（12.7）。
 * 收件箱用登录客服的会话（RLS 限本人负责国家）；/cs/sidebar 用签名令牌 + 管理客户端（只读）。
 */
export async function CustomerPanel({ conversationId, locale, client, compact }: { conversationId: string; locale: string; client?: Db; compact?: boolean }) {
  const t = await getTranslations("csPanel");
  const to = await getTranslations("order");
  const tq = await getTranslations("csTools");
  const tc = await getTranslations("contact");
  const l = locale as Locale;
  const db = client ?? (await createClient());
  const { data: conv } = await db.from("chat_conversations").select("customer_id, visitor_name, visitor_contact, country_code").eq("id", conversationId).maybeSingle();
  if (!conv) return null;

  const box = `flex flex-col gap-3 border-gray-100 bg-paper p-4 text-sm ${compact ? "" : "border-t"}`;
  if (!conv.customer_id) {
    return (
      <section className={box} aria-label={t("title")}>
        <h2 className="font-medium">{t("title")}</h2>
        <p className="text-gray-500">{t("notLinked")}</p>
        <Link href="/cs/quotes" className="self-start text-xs underline">{t("quoteForVisitor")}</Link>
      </section>
    );
  }

  const cid = conv.customer_id;
  const [{ data: p }, { data: orders }, { data: quotes }] = await Promise.all([
    db.from("profiles").select("full_name, company, phone, country_code, locale, created_at").eq("id", cid).maybeSingle(),
    db.from("orders").select("id, order_no, created_at, total_usd, status").eq("customer_id", cid).order("created_at", { ascending: false }).limit(5),
    db.from("quotes").select("id, quote_no, status, total_usd, valid_until, share_token").eq("customer_id", cid).order("created_at", { ascending: false }).limit(5),
  ]);
  const usd = (n: number) => formatMoney(Number(n), "USD", l);

  return (
    <section className={box} aria-label={t("title")}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-medium">{t("title")}</h2>
        {!compact && (
          <div className="flex gap-3 text-xs">
            <Link href={`/cs/quotes?customer=${cid}`} className="underline">{t("newQuote")}</Link>
            <Link href={`/cs/orders/new?customer=${cid}`} className="underline">{t("newOrder")}</Link>
          </div>
        )}
      </div>
      {p ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
          <dt className="text-gray-500">{t("name")}</dt><dd>{p.full_name || "—"}{p.company ? ` · ${p.company}` : ""}</dd>
          <dt className="text-gray-500">{t("phone")}</dt><dd>{p.phone || conv.visitor_contact || "—"}</dd>
          <dt className="text-gray-500">{t("country")}</dt><dd>{p.country_code ? (tc.has(`countries.${p.country_code}`) ? tc(`countries.${p.country_code}`) : p.country_code) : "—"} · {(p.locale ?? "").toUpperCase()}</dd>
          <dt className="text-gray-500">{t("since")}</dt><dd>{formatDate(p.created_at, l)}</dd>
        </dl>
      ) : <p className="text-xs text-gray-500">{t("noAccess")}</p>}
      <div className="grid gap-3 tablet:grid-cols-2">
        <div className="flex flex-col gap-1">
          <h3 className="text-xs text-gray-500">{t("recentOrders")}</h3>
          {(orders ?? []).length === 0 ? <p className="text-xs text-gray-500">{t("none")}</p> : (
            <ul className="flex flex-col gap-1 text-xs">
              {(orders ?? []).map((o) => (
                <li key={o.id} className="flex justify-between gap-2">
                  {compact ? <span className="font-mono">{o.order_no}</span> : <Link href={`/cs/review/${o.id}`} className="font-mono underline-offset-2 hover:underline">{o.order_no}</Link>}
                  <span className="tabular-nums text-gray-700">{usd(o.total_usd)} · {to(`status.${o.status}`)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex flex-col gap-1">
          <h3 className="text-xs text-gray-500">{t("recentQuotes")}</h3>
          {(quotes ?? []).length === 0 ? <p className="text-xs text-gray-500">{t("none")}</p> : (
            <ul className="flex flex-col gap-1 text-xs">
              {(quotes ?? []).map((q) => (
                <li key={q.id} className="flex justify-between gap-2">
                  <Link href={`/quote/${q.share_token}`} target="_blank" className="font-mono underline-offset-2 hover:underline">{q.quote_no}</Link>
                  <span className="tabular-nums text-gray-700">{usd(q.total_usd)} · {tq(`quoteStatus.${q.status}`)}{q.valid_until ? ` · ${formatDate(q.valid_until, l)}` : ""}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
