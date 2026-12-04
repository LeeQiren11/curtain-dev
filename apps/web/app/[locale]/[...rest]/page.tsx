import { notFound } from "next/navigation";

/** 任何不存在的站内地址都走到 [locale]/not-found.tsx（本地化的 404，而不是框架自带的英文页）。 */
export default function CatchAll() {
  notFound();
}
