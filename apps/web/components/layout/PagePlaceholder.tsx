import { useTranslations } from "next-intl";
import { EmptyState } from "@/components/ui/EmptyState";

/**
 * 页面占位：框架阶段每个路由都已建好并能打开，具体内容在对应任务中替换。
 * 替换时删除本组件引用即可，路由文件位置不要变。
 */
export function PagePlaceholder({ titleKey, task }: { titleKey: string; task: string }) {
  const t = useTranslations("page");
  const c = useTranslations("common");
  return (
    <section className="flex flex-col gap-6">
      <h1 className="text-xl font-medium">{t(titleKey)}</h1>
      <EmptyState title={c("placeholder", { task })} />
    </section>
  );
}
