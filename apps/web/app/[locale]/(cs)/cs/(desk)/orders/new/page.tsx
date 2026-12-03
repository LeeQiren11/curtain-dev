import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/site/PageHero";
import { AssistedOrderForm } from "@/components/cs/AssistedOrderForm";
import { loadCsToolData } from "@/lib/cs/tools-data";

// 代客下单（11.5、12.6）：客服代客户创建订单，同一个 fn_create_order，金额由数据库计算；下单后进入客服审核
export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ customer?: string }> }) {
  const { locale } = await params;
  const { customer } = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations("csTools");
  const tb = await getTranslations("backoffice");
  const data = await loadCsToolData(customer);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader crumbs={[{ href: "/admin", label: tb("nav.dashboard") }, { label: t("newOrderTitle") }]} title={t("newOrderTitle")} meta={t("newOrderIntro")} />
      <AssistedOrderForm skus={data.skus} countries={data.countries} initialCustomer={data.customer} />
    </div>
  );
}
