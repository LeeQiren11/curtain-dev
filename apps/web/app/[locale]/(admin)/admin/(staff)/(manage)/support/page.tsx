import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { PageHeader } from "@/components/site/PageHero";
import { AdminForm } from "@/components/backoffice/AdminForm";
import { CheckField, ImageField, TextField } from "@/components/backoffice/Fields";
import { createClient } from "@/lib/supabase/server";
import { deleteChannelAction, saveBusinessHoursAction, saveChannelAction } from "@/lib/admin/cms-actions";
import { formatChinaTime, hoursStatus, weekdaysLabel, HOURS_TZ } from "@/lib/chat/hours";
import { loadBusinessHours } from "@/lib/chat/hours-server";

type Ch = { id: string; country_code: string; channel: string; value: string; enabled: boolean; sort: number };
const CHANNELS = ["whatsapp", "zalo", "wechat", "email", "facebook", "instagram", "messenger", "line", "telegram"];

async function ChannelFields({ ch }: { ch?: Ch }) {
  const t = await getTranslations("cmsAdmin");
  return (
    <>
      {ch && <input type="hidden" name="id" value={ch.id} />}
      <div className="grid gap-3 tablet:grid-cols-4">
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-gray-700">{t("pay.country")}</span>
          <select name="country_code" defaultValue={ch?.country_code ?? "VN"} className="min-h-[40px] rounded-field border border-gray-300 bg-paper px-2">
            {["VN", "ID", "MY", "TH"].map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-gray-700">{t("support.channel")}</span>
          <select name="channel" defaultValue={ch?.channel ?? "whatsapp"} className="min-h-[40px] rounded-field border border-gray-300 bg-paper px-2">
            {CHANNELS.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <TextField name="value" label={t("support.value")} value={ch?.value} hint={t("support.valueHint")} />
        <TextField name="sort" label={t("fields.sort")} value={ch?.sort ?? 0} type="number" />
      </div>
      <ImageField name="qr" label={t("support.wechatQr")} current={ch?.channel === "wechat" ? ch.value : null} />
      <CheckField name="enabled" label={t("fields.active")} checked={ch ? ch.enabled : true} />
    </>
  );
}

/** 客服上班时间（中国时间）：上下班时间、每周上班日、法定节假日、调休上班日 */
async function HoursSection({ locale }: { locale: string }) {
  const t = await getTranslations("cmsAdmin");
  const h = await loadBusinessHours(true);
  const st = hoursStatus(h);
  const nowText = new Intl.DateTimeFormat(locale, { timeZone: HOURS_TZ, month: "short", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
  const status = st.online ? t("hours.statusOnline") : st.nextOpen ? t("hours.statusOffline", { next: formatChinaTime(st.nextOpen, locale) }) : t("hours.statusOfflineNoNext");
  const area = "rounded-field border border-gray-300 bg-paper p-2 font-mono text-sm";
  return (
    <section className="flex flex-col gap-3 border border-gray-100 bg-paper p-5">
      <h2 className="text-base font-medium">{t("hours.title")}</h2>
      <p className="text-sm text-gray-500">{t("hours.intro")}</p>
      <p className="text-sm">{t("hours.now", { time: nowText, status })}</p>
      <AdminForm action={saveBusinessHoursAction} submitLabel={t("save")}>
        <div className="grid gap-3 tablet:grid-cols-2">
          <TextField name="open" label={t("hours.open")} value={h.open} type="time" required />
          <TextField name="close" label={t("hours.close")} value={h.close} type="time" required />
        </div>
        <fieldset className="flex flex-col gap-1 text-sm">
          <legend className="mb-1 text-gray-700">{t("hours.weekdays")}</legend>
          <div className="flex flex-wrap gap-x-4">
            {[1, 2, 3, 4, 5, 6, 7].map((d) => (
              <label key={d} className="flex min-h-[40px] items-center gap-2">
                <input type="checkbox" name="weekdays" value={d} defaultChecked={h.weekdays.includes(d)} /> {weekdaysLabel([d], locale, "")}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-3 tablet:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-gray-700">{t("hours.holidays")}</span>
            <textarea name="holidays" rows={10} defaultValue={h.holidays.join("\n")} className={area} />
            <span className="text-xs text-gray-500">{t("hours.holidaysHint")}</span>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-gray-700">{t("hours.workdays")}</span>
            <textarea name="workdays" rows={10} defaultValue={h.workdays.join("\n")} className={area} />
            <span className="text-xs text-gray-500">{t("hours.workdaysHint")}</span>
          </label>
        </div>
      </AdminForm>
    </section>
  );
}

// 客服联系渠道（悬浮联系按钮）：按国家配置 WhatsApp、Zalo、Messenger、微信二维码
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("cmsAdmin");
  const tb = await getTranslations("backoffice");
  const db = await createClient();
  const { data } = await db.from("contact_channels").select("id, country_code, channel, value, enabled, sort").order("country_code").order("sort");
  const list = (data ?? []) as Ch[];
  return (
    <div className="flex flex-col gap-6">
      <PageHeader crumbs={[{ href: "/admin", label: tb("nav.dashboard") }, { label: tb("nav.adminSupport") }]}
        title={tb("nav.adminSupport")}
        meta={<>{t("support.intro")} <Link href="/admin/cms/support" className="text-accent-deep underline-offset-4 hover:underline">{t("kinds.support.title")} →</Link></>} />
      <HoursSection locale={locale} />
      <ul className="flex flex-col gap-3">
        {list.map((c) => (
          <li key={c.id} className="border border-gray-100 bg-paper">
            <details>
              <summary className="flex min-h-touch cursor-pointer list-none items-center justify-between gap-2 px-4 py-2 text-sm">
                <span>{c.country_code} · {c.channel} · <span className="text-gray-500">{c.value.slice(0, 48)}</span></span>
                <span className="text-xs text-gray-500">{c.enabled ? `● ${t("active")}` : `○ ${t("inactive")}`}</span>
              </summary>
              <div className="flex flex-col gap-4 border-t border-gray-100 p-4">
                <AdminForm action={saveChannelAction} submitLabel={t("save")}><ChannelFields ch={c} /></AdminForm>
                <AdminForm action={deleteChannelAction} submitLabel={t("delete")} danger confirmText={t("confirmDelete")}>
                  <input type="hidden" name="id" value={c.id} />
                </AdminForm>
              </div>
            </details>
          </li>
        ))}
      </ul>
      <section className="flex flex-col gap-3 border border-dashed border-gray-300 bg-paper p-5">
        <h2 className="text-base font-medium">{t("addNew")}</h2>
        <AdminForm action={saveChannelAction} submitLabel={t("create")}><ChannelFields /></AdminForm>
      </section>
    </div>
  );
}
