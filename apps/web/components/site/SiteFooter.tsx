import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { getItems } from "@/lib/cms/content";
import { pick } from "@/lib/i18n/pick";
import type { Locale } from "@/lib/i18n/config";
import { ABOUT_LINKS } from "./SiteHeader";
import { weekdaysLabel } from "@/lib/chat/hours";
import { loadBusinessHours } from "@/lib/chat/hours-server";

/**
 * 全站页尾：合作酒店 logo 墙 + 海外办公室 + 站内链接 + 后台登录入口。
 * logo 墙的条目来自后台“合作酒店”（cms_items.kind = partner）。默认只放中性占位文字：
 * 真实酒店品牌的标志受商标保护，须取得授权后由管理员上传图片替换。
 */
export async function SiteFooter() {
  const l = (await getLocale()) as Locale;
  const ts = await getTranslations("site");
  const tp = await getTranslations("privacy");
  const th = await getTranslations("hours");
  const [partners, offices, hours] = await Promise.all([getItems("partner"), getItems("office"), loadBusinessHours()]);

  return (
    <footer className="mt-24 bg-ink text-paper no-print">
      {partners.length > 0 && (
        <section className="border-b border-white/10">
          <div className="mx-auto max-w-6xl px-4 py-12">
            <p className="eyebrow !text-accent-soft">{ts("footer.partnersEyebrow")}</p>
            <h2 className="mt-2 font-display text-xl">{ts("footer.partnersTitle")}</h2>
            <ul className="mt-8 grid grid-cols-2 gap-px bg-white/10 tablet:grid-cols-4">
              {partners.map((p) => {
                const name = pick(p.title, l);
                const inner = p.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element -- 管理员上传的已授权 logo
                  <img src={p.image_url} alt={name} loading="lazy" className="max-h-12 max-w-[70%] object-contain opacity-80 brightness-0 invert" />
                ) : (
                  <span className="flex flex-col items-center gap-2 text-center">
                    <span aria-hidden className="flex h-9 w-9 items-center justify-center rounded-full border border-white/30 font-display text-sm">
                      {name.replace(/[^A-Za-z一-龥]/g, "").slice(0, 1) || "H"}
                    </span>
                    <span className="font-display text-sm tracking-[0.2em] text-white/70">{name}</span>
                  </span>
                );
                return (
                  <li key={p.id} className="flex h-28 items-center justify-center bg-ink">
                    {p.link_url ? <a href={p.link_url} rel="noopener noreferrer" target="_blank">{inner}</a> : inner}
                  </li>
                );
              })}
            </ul>
          </div>
        </section>
      )}

      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 tablet:grid-cols-2 desktop:grid-cols-4">
        <div className="flex flex-col gap-3">
          <span className="font-display text-xl font-semibold tracking-[0.18em]">VELUNO</span>
          <p className="text-sm text-white/70">{ts("footer.tagline")}</p>
          <div className="mt-2 flex flex-col gap-0.5 text-sm">
            <h3 className="mb-1 text-xs uppercase tracking-[0.22em] text-accent-soft">{th("title")}</h3>
            <span className="text-white/80">{th("line", { days: weekdaysLabel(hours.weekdays, l, th("daysSep")), open: hours.open, close: hours.close })}</span>
            <span className="text-white/60">{th("closed")}</span>
          </div>
        </div>

        <nav className="flex flex-col gap-1 text-sm" aria-label={ts("footer.explore")}>
          <h3 className="mb-2 text-xs uppercase tracking-[0.22em] text-accent-soft">{ts("footer.explore")}</h3>
          <Link href="/factories" className="text-white/80 hover:text-white">{ts("nav.catalog")}</Link>
          {ABOUT_LINKS.map((a) => (
            <Link key={a.href} href={a.href} className="text-white/80 hover:text-white">{ts(`nav.${a.key}`)}</Link>
          ))}
          <Link href="/service" className="text-white/80 hover:text-white">{ts("nav.service")}</Link>
        </nav>

        <div className="flex flex-col gap-3 text-sm desktop:col-span-2">
          <h3 className="text-xs uppercase tracking-[0.22em] text-accent-soft">{ts("nav.offices")}</h3>
          <ul className="grid gap-4 tablet:grid-cols-2">
            {offices.map((o) => (
              <li key={o.id} className="flex flex-col gap-0.5">
                <span className="text-white">{pick(o.title, l)}</span>
                <span className="text-white/60">{pick(o.body, l)}</span>
                {o.meta.phone && <span className="text-white/60 tabular-nums">{o.meta.phone}</span>}
                {o.meta.email && <span className="text-white/60">{o.meta.email}</span>}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-xs text-white/60 tablet:flex-row tablet:items-center tablet:justify-between">
          <span>© {new Date().getFullYear()} Veluno Fabrics. {ts("footer.rights")}</span>
          <div className="flex gap-4">
            <Link href="/privacy" className="hover:text-white">{tp("title")}</Link>
            <Link href="/login" className="hover:text-white">{ts("footer.customerLogin")}</Link>
            <Link href="/admin/login" className="hover:text-white">{ts("staffLogin")}</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
