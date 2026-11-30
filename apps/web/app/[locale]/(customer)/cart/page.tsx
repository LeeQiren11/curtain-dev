import { redirect } from "@/lib/i18n/navigation";
import { isLocale } from "@/lib/i18n/config";

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return redirect({ href: "/factories", locale: isLocale(locale) ? locale : "en" });
}
