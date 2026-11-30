"use client";
import { useRouter } from "@/lib/i18n/navigation";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Modal } from "./Modal";

/**
 * 悬浮联系按钮组（10.7）。渠道与链接来自配置表 contact_channels（按国家，带 sort），不写死在代码里。
 * 排序：数据库 sort 为准；中文页面把微信提到最前。网页聊天打开 Chatwoot 窗口。
 */
export type ContactChannel = { channel: "webchat" | "whatsapp" | "messenger" | "zalo" | "wechat"; value: string };

export function FloatingContact({ channels }: { channels: ContactChannel[] }) {
  const t = useTranslations("contact");
  const tc = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [qr, setQr] = useState<string | null>(null);

  const list = [{ channel: "webchat", value: "" } as ContactChannel, ...channels.filter((c) => c.channel !== "webchat")];
  if (locale === "zh") list.sort((a, b) => (a.channel === "wechat" ? -1 : b.channel === "wechat" ? 1 : 0));

  const act = (c: ContactChannel) => {
    if (c.channel === "webchat") {
      setOpen(false);
      if (window.$chatwoot?.toggle) window.$chatwoot.toggle("open");
      else router.push("/support");
    }
    else if (c.channel === "wechat") setQr(c.value);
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
