"use client";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Modal } from "./Modal";
import { orderChannels, type ContactChannel } from "@/lib/contact/order";

export type { ContactChannel };

/**
 * 悬浮联系按钮组（10.7）。渠道与链接来自配置表 contact_channels（按国家，带 sort），不写死在代码里。
 * 排序规则见 lib/contact/order.ts：中文置顶微信、越南置顶 Zalo、印尼置顶 WhatsApp。
 * 站内网页聊天已取消（2026-12-01 负责人决定）：Chatwoot 若日后接入，用它自带的气泡入口，不再由本组件提供。
 * 没有可用外部渠道时整个入口不渲染，避免露出点了没反应的按钮。
 */
export function FloatingContact({ channels, country }: { channels: ContactChannel[]; country?: string }) {
  const t = useTranslations("contact");
  const tc = useTranslations("common");
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [qr, setQr] = useState<string | null>(null);

  const list = orderChannels(channels, { country, locale });
  if (list.length === 0) return null;

  const act = (c: ContactChannel) => {
    if (c.channel === "wechat") setQr(c.value);
    else window.open(c.value, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="fixed bottom-[calc(16px+env(safe-area-inset-bottom))] right-4 z-40 flex flex-col items-end gap-2">
      {open &&
        list.map((c) => (
          <button
            key={c.channel}
            onClick={() => act(c)}
            className="min-h-touch border border-ink bg-paper px-4 text-sm text-ink hover:bg-gray-50"
          >
            {t(c.channel)}
          </button>
        ))}
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={t("open")}
        className="h-14 w-14 rounded-full bg-ink text-lg text-paper"
      >
        {open ? "×" : "●"}
      </button>
      <Modal open={qr !== null} onClose={() => setQr(null)} title={t("wechatScan")} closeLabel={tc("close")}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {qr && <img src={qr} alt={t("wechat")} className="mx-auto h-56 w-56" />}
      </Modal>
    </div>
  );
}
