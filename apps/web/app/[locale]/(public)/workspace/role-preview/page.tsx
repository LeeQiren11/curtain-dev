import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { currentSitesAccount } from "@/lib/sites-backend/identity";
import { isLocale } from "@/lib/i18n/config";
import { redirect } from "@/lib/i18n/navigation";
import { isVelunoStaging } from "@/lib/sites-backend/staging";
import { RolePreview } from "./RolePreview";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale) || !isVelunoStaging()) notFound();
  setRequestLocale(locale);
  const session = await currentSitesAccount();
  if (session.status === "anonymous") return redirect({ href: "/workspace", locale });
  if (session.status !== "signed-in" || session.account.role !== "admin") notFound();
  return <RolePreview />;
}
