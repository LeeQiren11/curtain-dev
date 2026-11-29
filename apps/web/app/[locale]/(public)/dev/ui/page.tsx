import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  FloatingContact,
  Input,
  LanguageSwitcher,
  Pagination,
  PriceTag,
  Select,
  Stepper,
  Table,
  Timeline,
} from "@/components/ui";
import { CUSTOMS_NODES, progressTones } from "@/lib/status";
import { UiPreviewInteractive } from "./UiPreviewInteractive";

/**
 * 组件预览页（T05 验收用）：/{locale}/dev/ui，仅开发环境可见。
 * 用 vi / id 语言打开即可检查越南语、印尼语长文案是否溢出或被裁切。
 */
export default async function UiPreview({ params }: { params: Promise<{ locale: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations();
  const tones = progressTones(CUSTOMS_NODES, "released");
  return (
    <div className="flex flex-col gap-10">
      <h1 className="text-xl font-medium">{t("page.uiPreview")}</h1>

      <section className="flex flex-wrap gap-3">
        <Button>{t("common.submit")}</Button>
        <Button variant="outline">{t("common.cancel")}</Button>
        <Button variant="text">{t("common.back")}</Button>
        <Button disabled>{t("common.loading")}</Button>
      </section>

      <section className="flex flex-wrap gap-2">
        <Badge tone="done">{t("payment.state.approved")}</Badge>
        <Badge tone="active">{t("payment.state.submitted")}</Badge>
        <Badge tone="todo">{t("payment.state.pending")}</Badge>
        <Badge tone="alert">{t("payment.state.rejected")}</Badge>
        <Badge tone="active">{t("payment.state.partial")}</Badge>
      </section>

      <section className="grid max-w-xl gap-4">
        <Input name="demo" label={t("nav.account")} placeholder={t("common.search")} />
        <Input name="demo-err" label={t("nav.account")} error={t("errors.upload_too_large")} />
        <Select
          name="plan"
          label={t("payment.plan.full")}
          options={(["full", "deposit30", "deposit50"] as const).map((p) => ({ value: p, label: t(`payment.plan.${p}`) }))}
        />
      </section>

      <section className="grid grid-cols-2 gap-4 tablet:grid-cols-3 desktop:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <Card key={i} title={`${t("category.curtain")} #${i}`} meta="F-0001 · 280cm · 300gsm">
            <PriceTag usd={12.3456} unit="m" local={{ currency: locale === "id" ? "IDR" : "VND", usdToLocal: locale === "id" ? 16000 : 25000 }} />
          </Card>
        ))}
      </section>

      <section>
        <Stepper
          current={2}
          steps={(["pending_payment", "payment_review", "confirmed", "in_fulfillment", "shipped", "delivered"] as const).map((s) => ({
            key: s,
            label: t(`order.status.${s}`),
          }))}
        />
      </section>

      <section className="max-w-md">
        <Timeline
          items={CUSTOMS_NODES.map((n, i) => ({ key: n, title: t(`customs.node.${n}`), tone: tones[i] ?? "todo", time: i < 3 ? "2026-11-27 10:00" : undefined }))}
        />
        <p className="mt-2 text-xs text-gray-700">{t("gps.notice")}</p>
      </section>

      <section>
        <Table
          rowKey={(r) => r.code}
          rows={[{ code: "FO261127-0001", qty: 120 }, { code: "FO261127-0002", qty: 45.5 }]}
          columns={[
            { key: "code", header: t("page.factoryDispatches"), cell: (r) => r.code },
            { key: "qty", header: "Qty", numeric: true, cell: (r) => r.qty },
          ]}
        />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-medium">{t("page.uiPreview")} · Pagination / LanguageSwitcher / FloatingContact</h2>
        <Pagination page={2} total={5} hrefFor={(p) => `#page-${p}`} />
        <div className="flex items-center gap-4">
          <LanguageSwitcher />
        </div>
        <div className="relative h-16 w-full">
          <FloatingContact
            channels={[
              { channel: "whatsapp", value: "https://wa.me/0000000000" },
              { channel: "zalo", value: "https://zalo.me/0000000000" },
              { channel: "wechat", value: "" },
            ]}
          />
        </div>
      </section>

      <EmptyState title={t("common.empty")} />
      <UiPreviewInteractive />
    </div>
  );
}
