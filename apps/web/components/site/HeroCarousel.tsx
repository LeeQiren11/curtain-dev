"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "@/lib/i18n/navigation";
import { FabricArt, isFabricTone } from "./FabricArt";

export type HeroSlide = {
  id: string;
  title: string;
  subtitle: string;
  href: string | null;
  image: string | null;
  tone: string | undefined;
};

/**
 * 首页轮播：自动播放（6 秒），悬停/聚焦暂停，支持左右键与圆点切换；
 * 系统开启“减少动态效果”时不自动播放。没有上传图片的轮播用面料垂褶图形占位。
 */
export function HeroCarousel({ slides, labels }: {
  slides: HeroSlide[];
  labels: { prev: string; next: string; cta: string; goTo: string; region: string };
}) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = slides.length;
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const go = useCallback((i: number) => setIndex(((i % count) + count) % count), [count]);

  useEffect(() => {
    if (count < 2 || paused) return;
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    timer.current = setInterval(() => setIndex((i) => (i + 1) % count), 6000);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [count, paused]);

  if (count === 0) return null;

  return (
    <section
      aria-roledescription="carousel"
      aria-label={labels.region}
      className="relative isolate h-[72vh] min-h-[460px] max-h-[760px] w-full overflow-hidden bg-ink text-paper"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") go(index - 1);
        if (e.key === "ArrowRight") go(index + 1);
      }}
    >
      {slides.map((s, i) => {
        const active = i === index;
        return (
          <div
            key={s.id}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} / ${count}`}
            aria-hidden={!active}
            className={`absolute inset-0 transition-opacity duration-1000 ${active ? "opacity-100" : "pointer-events-none opacity-0"}`}
          >
            {s.image ? (
              // eslint-disable-next-line @next/next/no-img-element -- 后台上传的图片，直接展示
              <img src={s.image} alt="" className="absolute inset-0 h-full w-full object-cover" />
            ) : (
              <FabricArt id={`hero-${i}`} tone={isFabricTone(s.tone) ? s.tone : "charcoal"} className="absolute inset-0 h-full w-full" />
            )}
            <div className="absolute inset-0 bg-gradient-to-r from-black/65 via-black/35 to-transparent" />
            <div className="relative mx-auto flex h-full max-w-6xl flex-col justify-end gap-5 px-4 pb-20 tablet:justify-center tablet:pb-0">
              <span className="eyebrow !text-accent-soft">Veluno Fabrics</span>
              <h2 className="max-w-2xl font-display text-2xl font-medium tablet:text-3xl">{s.title}</h2>
              {s.subtitle && <p className="max-w-xl text-base text-white/85">{s.subtitle}</p>}
              {s.href && (
                <div>
                  <Link
                    href={s.href}
                    tabIndex={active ? 0 : -1}
                    className="inline-flex min-h-touch items-center gap-3 border border-white/70 px-6 text-sm tracking-wide hover:bg-paper hover:text-ink"
                  >
                    {labels.cta} <span aria-hidden>→</span>
                  </Link>
                </div>
              )}
            </div>
          </div>
        );
      })}

      {count > 1 && (
        <div className="absolute inset-x-0 bottom-6 z-10 mx-auto flex max-w-6xl items-center justify-between px-4">
          <div className="flex items-center gap-2">
            {slides.map((s, i) => (
              <button
                key={s.id}
                type="button"
                onClick={() => go(i)}
                aria-label={labels.goTo.replace("{n}", String(i + 1))}
                aria-current={i === index}
                className="flex min-h-touch min-w-touch items-center justify-center"
              >
                <span className={`block h-px transition-all ${i === index ? "w-10 bg-paper" : "w-5 bg-white/50"}`} />
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => go(index - 1)} aria-label={labels.prev}
              className="flex min-h-touch min-w-touch items-center justify-center border border-white/40 hover:bg-white/10">←</button>
            <button type="button" onClick={() => go(index + 1)} aria-label={labels.next}
              className="flex min-h-touch min-w-touch items-center justify-center border border-white/40 hover:bg-white/10">→</button>
          </div>
        </div>
      )}
    </section>
  );
}
