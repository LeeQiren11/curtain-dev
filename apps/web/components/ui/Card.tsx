import type { ReactNode } from "react";

/** 图册卡（面）：图片是页面唯一的彩色来源（10.1）。图片用缩略图，懒加载。 */
export function Card({ image, title, meta, children }: {
  image?: string | null;
  title: ReactNode;
  meta?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <article className="flex flex-col bg-gray-50">
      <div className="aspect-[4/5] w-full bg-gray-100">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element -- 缩略图在上传时生成，不走运行时优化（低成本）
          <img src={image} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
        ) : (
          <div className="h-full w-full bg-dots bg-dotgrid" aria-hidden />
        )}
      </div>
      <div className="flex flex-col gap-1 p-3">
        <h3 className="text-base font-medium text-ink">{title}</h3>
        {meta && <div className="text-xs text-gray-700">{meta}</div>}
        {children}
      </div>
    </article>
  );
}
