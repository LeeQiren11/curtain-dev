"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";

type Spread = [number | null, number | null];
const FLIP_MS = 650;

/** 双页模式：第 0 页（封面）单独在右侧，之后每次两页 [奇, 偶] */
function spreadOf(start: number, total: number): Spread {
  if (start <= 0) return [null, total > 0 ? 0 : null];
  return [start < total ? start : null, start + 1 < total ? start + 1 : null];
}
function nextStart(start: number) {
  return start <= 0 ? 1 : start + 2;
}
function prevStart(start: number) {
  return start <= 1 ? 0 : start - 2;
}

function Page({ src, alt, side }: { src: string | null | undefined; alt: string; side: "left" | "right" | "single" }) {
  if (!src) return <div className="h-full w-full" />;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- 图册页面为存储桶公开图片
    <img src={src} alt={alt} draggable={false}
      className={`h-full w-full select-none bg-white object-contain ${side === "left" ? "shadow-[inset_-12px_0_18px_-14px_rgba(0,0,0,0.35)]" : side === "right" ? "shadow-[inset_12px_0_18px_-14px_rgba(0,0,0,0.35)]" : ""}`} />
  );
}

/**
 * 电子相册翻页器：桌面为双页展开 + 3D 翻页动画，手机为单页滑动。
 * 支持键盘左右键、触屏左右滑、缩略图跳页、全屏、下载原始 PDF。
 */
export function Flipbook({ pages, title, pdfUrl }: { pages: string[]; title: string; pdfUrl?: string | null }) {
  const t = useTranslations("albums");
  const total = pages.length;
  const rootRef = useRef<HTMLDivElement>(null);
  const [double, setDouble] = useState(false);
  const [start, setStart] = useState(0); // 双页模式下当前展开的起始页；单页模式下当前页
  const [flip, setFlip] = useState<null | { dir: "next" | "prev"; to: number }>(null);
  const [ratio, setRatio] = useState(0.707); // 宽 / 高，默认 A4 竖版
  const touch = useRef<number | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 900px)");
    const apply = () => setDouble(mq.matches && total > 1);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [total]);

  // 以封面图的实际比例排版
  useEffect(() => {
    if (!pages[0]) return;
    const img = new Image();
    img.onload = () => img.naturalHeight > 0 && setRatio(img.naturalWidth / img.naturalHeight);
    img.src = pages[0];
  }, [pages]);

  // 切换单双页时对齐到合法的起始页
  useEffect(() => {
    setStart((s) => (double ? (s <= 0 ? 0 : s % 2 === 1 ? s : s - 1) : s));
  }, [double]);

  // 预加载前后几页
  useEffect(() => {
    for (let i = Math.max(0, start - 2); i < Math.min(total, start + 4); i++) {
      const img = new Image();
      img.src = pages[i]!;
    }
  }, [start, pages, total]);

  const canPrev = start > 0;
  const canNext = double ? nextStart(start) < total : start + 1 < total;

  const go = useCallback((dir: "next" | "prev") => {
    if (flip) return;
    if (dir === "next" && !canNext) return;
    if (dir === "prev" && !canPrev) return;
    if (!double) {
      setStart((s) => (dir === "next" ? s + 1 : s - 1));
      return;
    }
    const to = dir === "next" ? nextStart(start) : prevStart(start);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setStart(to);
      return;
    }
    setFlip({ dir, to });
    window.setTimeout(() => {
      setStart(to);
      setFlip(null);
    }, FLIP_MS);
  }, [flip, canNext, canPrev, double, start]);

  const jump = (i: number) => {
    if (flip) return;
    setStart(double ? (i <= 0 ? 0 : i % 2 === 1 ? i : i - 1) : i);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "ArrowRight") go("next");
      if (e.key === "ArrowLeft") go("prev");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go]);

  const fullscreen = () => {
    const el = rootRef.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen?.();
  };

  if (total === 0) return null;

  const alt = (i: number) => t("pageAlt", { title, n: i + 1 });
  const cur = spreadOf(start, total);
  const target = flip ? spreadOf(flip.to, total) : cur;
  const label = double
    ? cur[0] === null ? `1 / ${total}` : `${(cur[0] ?? 0) + 1}${cur[1] !== null ? `–${(cur[1] ?? 0) + 1}` : ""} / ${total}`
    : `${start + 1} / ${total}`;

  return (
    <div ref={rootRef} className="flex flex-col gap-4 bg-sand p-3 [&:fullscreen]:justify-center [&:fullscreen]:p-6">
      <div
        className="relative mx-auto w-full select-none"
        style={{ maxWidth: double ? `min(100%, calc(78vh * ${ratio * 2}))` : `min(100%, calc(72vh * ${ratio}))` }}
        onTouchStart={(e) => (touch.current = e.touches[0]?.clientX ?? null)}
        onTouchEnd={(e) => {
          const x0 = touch.current;
          const x1 = e.changedTouches[0]?.clientX;
          touch.current = null;
          if (x0 === null || x1 === undefined || Math.abs(x1 - x0) < 40) return;
          go(x1 < x0 ? "next" : "prev");
        }}
      >
        {double ? (
          <div className="relative grid grid-cols-2 [perspective:2200px]" style={{ aspectRatio: `${ratio * 2}` }}>
            {/* 底层：动画期间左侧保持当前页（向后翻时显示目标页），右侧显示目标页（向前翻时） */}
            <div className="relative overflow-hidden">
              <Page src={pages[(flip?.dir === "prev" ? target[0] : cur[0]) ?? -1]} alt={alt(cur[0] ?? 0)} side="left" />
            </div>
            <div className="relative overflow-hidden">
              <Page src={pages[(flip?.dir === "next" ? target[1] : cur[1]) ?? -1]} alt={alt(cur[1] ?? 0)} side="right" />
            </div>
            {/* 翻动的那一页：正面是当前页，背面是目标页 */}
            {flip && (
              <div
                className="absolute top-0 h-full w-1/2 [transform-style:preserve-3d]"
                style={{
                  left: flip.dir === "next" ? "50%" : "0",
                  transformOrigin: flip.dir === "next" ? "left center" : "right center",
                  animation: `${flip.dir === "next" ? "vf-flip-next" : "vf-flip-prev"} ${FLIP_MS}ms ease-in-out forwards`,
                }}
              >
                <div className="absolute inset-0 [backface-visibility:hidden]">
                  <Page src={pages[(flip.dir === "next" ? cur[1] : cur[0]) ?? -1]} alt="" side={flip.dir === "next" ? "right" : "left"} />
                </div>
                <div className="absolute inset-0 [backface-visibility:hidden] [transform:rotateY(180deg)]">
                  <Page src={pages[(flip.dir === "next" ? target[0] : target[1]) ?? -1]} alt="" side={flip.dir === "next" ? "left" : "right"} />
                </div>
              </div>
            )}
            <div aria-hidden className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-black/10" />
          </div>
        ) : (
          <div className="relative overflow-hidden bg-white" style={{ aspectRatio: `${ratio}` }}>
            <div className="flex h-full transition-transform duration-300 ease-out" style={{ transform: `translateX(-${start * 100}%)` }}>
              {pages.map((p, i) => (
                <div key={p + i} className="h-full w-full shrink-0">
                  {Math.abs(i - start) <= 2 ? <Page src={p} alt={alt(i)} side="single" /> : null}
                </div>
              ))}
            </div>
          </div>
        )}

        <button type="button" onClick={() => go("prev")} disabled={!canPrev} aria-label={t("prev")}
          className="absolute left-0 top-1/2 flex h-14 w-10 -translate-y-1/2 items-center justify-center bg-paper/80 text-xl disabled:opacity-0">‹</button>
        <button type="button" onClick={() => go("next")} disabled={!canNext} aria-label={t("next")}
          className="absolute right-0 top-1/2 flex h-14 w-10 -translate-y-1/2 items-center justify-center bg-paper/80 text-xl disabled:opacity-0">›</button>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3 text-sm">
        <span className="tabular-nums text-gray-700" aria-live="polite">{label}</span>
        <button type="button" onClick={fullscreen} className="min-h-[40px] border border-gray-300 bg-paper px-3">{t("fullscreen")}</button>
        <a href={pages[double ? (cur[1] ?? cur[0] ?? 0) : start]} target="_blank" rel="noopener noreferrer"
          className="inline-flex min-h-[40px] items-center border border-gray-300 bg-paper px-3">{t("zoom")}</a>
        {pdfUrl && (
          <a href={pdfUrl} target="_blank" rel="noopener noreferrer" download
            className="inline-flex min-h-[40px] items-center bg-ink px-3 text-paper">{t("downloadPdf")}</a>
        )}
      </div>

      {total > 1 && (
        <ol className="flex gap-2 overflow-x-auto pb-1" aria-label={t("thumbnails")}>
          {pages.map((p, i) => {
            const active = double ? i === cur[0] || i === cur[1] : i === start;
            return (
              <li key={p + i} className="shrink-0">
                <button type="button" onClick={() => jump(i)} aria-label={t("goToPage", { n: i + 1 })} aria-current={active ? "page" : undefined}
                  className={`block h-16 border-2 ${active ? "border-ink" : "border-transparent opacity-70 hover:opacity-100"}`} style={{ aspectRatio: `${ratio}` }}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- 缩略图 */}
                  <img src={p} alt="" loading="lazy" className="h-full w-full bg-white object-cover" />
                </button>
              </li>
            );
          })}
        </ol>
      )}

      <style>{`
        @keyframes vf-flip-next { from { transform: rotateY(0deg); } to { transform: rotateY(-180deg); } }
        @keyframes vf-flip-prev { from { transform: rotateY(0deg); } to { transform: rotateY(180deg); } }
      `}</style>
    </div>
  );
}
