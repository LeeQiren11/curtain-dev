import { setRequestLocale } from "next-intl/server";
import { CartClient } from "./CartClient";

// cart — 任务 T09：购物车（客户端组件负责 localStorage 交互）
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <CartClient />;
}
