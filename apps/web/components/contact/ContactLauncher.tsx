"use client";
import { useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { channelHref, isImageValue, orderChannels, type ChannelKey, type ContactChannel } from "@/lib/contact/order";
import { ChatWidget, chatStarted, lastSeenId } from "./ChatWidget";

export const CONTACT_EVENT = "veluno:contact";
const COUNTRIES = ["VN", "MY", "ID", "TH"] as const;

/** 渠道的品牌色字母徽标（只用文字缩写，不使用对方商标图形） */
const BADGE: Record<ChannelKey, { bg: string; text: string }> = {
  webchat: { bg: "bg-ink", text: "●" },
  whatsapp: { bg: "bg-[#1f9e55]", text: "W" },
  zalo: { bg: "bg-[#0068ff]", text: "Z" },
  wechat: { bg: "bg-[#07a35a]", text: "微" },
  email: { bg: "bg-[#6b5b45]", text: "@" },
  facebook: { bg: "bg-[#1877f2]", text: "f" },
  instagram: { bg: "bg-[#c13584]", text: "IG" },
  messenger: { bg: "bg-[#0a7cff]", text: "M" },
  line: { bg: "bg-[#06a94d]", text: "L" },
  telegram: { bg: "bg-[#229ed9]", text: "T" },
};

function Badge({ channel }: { channel: ChannelKey }) {
  const b = BADGE[channel];
  return (
    <span aria-hidden className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white ${b.bg}`}>
      {b.text}
    </span>
  );
}

type View = { kind: "menu" } | { kind: "chat" } | { kind: "wechat"; value: string };

/**
 * 全站“联系客服”入口：右下角按钮 + 面板。
 * 访客所在国家来自已选国家或 IP（服务端判断后传入），对应国家的客服渠道排在面板里；
 * 第一项固定是站内在线咨询（客服在后台实时回复），其余是后台“客服联系方式”配置的外部渠道。
 * 页头的“联系客服”按钮通过自定义事件打开同一个面板。
 */
export function ContactLauncher({ channels, country }: {
  channels: Partial<Record<string, ContactChannel[]>>;
  country: string | null;
}) {
  const t = useTranslations("contact");
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>({ kind: "menu" });
  const [selected, setSelected] = useState<string | null>(country);
  const [unread, setUnread] = useState(0);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onOpen = (e: Event) => {
      setOpen(true);
      setView((e as CustomEvent<{ chat?: boolean }>).detail?.chat ? { kind: "chat" } : { kind: "menu" });
    };
    window.addEventListener(CONTACT_EVENT, onOpen);
    return () => window.removeEventListener(CONTACT_EVENT, onOpen);
  }, []);

  // 面板关着时，已经开始过对话的访客每 30 秒查一次有没有客服新回复（显示红点）
  useEffect(() => {
    if (open || !chatStarted()) return;
    let alive = true;
    const check = async () => {
      try {
        const res = await fetch(`/api/chat?after=${lastSeenId()}`, { cache: "no-store" });
        if (!res.ok || !alive) return;
        const data = (await res.json()) as { messages?: { sender: string }[] };
        setUnread((data.messages ?? []).filter((m) => m.sender !== "visitor").length);
      } catch {
        /* 忽略 */
      }
    };
    void check();
    const id = window.setInterval(check, 30_000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [open]);

  const list = useMemo(
    () => orderChannels(selected ? channels[selected] ?? [] : [], { country: selected ?? undefined, locale }),
    [channels, selected, locale],
  );
  const countryLabel = selected ? t(`countries.${selected}`) : null;

  const act = (c: ContactChannel) => {
    if (c.channel === "wechat") {
      setView({ kind: "wechat", value: c.value });
      return;
    }
    const href = channelHref(c);
    if (!href) return;
    if (href.startsWith("mailto:")) window.location.assign(href);
    else window.open(href, "_blank", "noopener,noreferrer");
  };

  const copy = async (v: string) => {
    try {
      await navigator.clipboard.writeText(v);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* 浏览器不允许时用户可手动复制 */
    }
  };

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            setUnread(0);
            setView(unread > 0 ? { kind: "chat" } : { kind: "menu" });
          }}
          className="fixed bottom-[calc(16px+env(safe-area-inset-bottom))] right-4 z-40 inline-flex min-h-[48px] items-center gap-2 bg-ink px-5 text-sm text-paper shadow-lg hover:bg-gray-700 no-print"
        >
          <span aria-hidden className="relative flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-60" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-accent" />
          </span>
          {t("button")}
          {!open && unread > 0 && (
            <span className="ml-1 inline-flex min-w-[20px] items-center justify-center rounded-full bg-[#d92d20] px-1.5 text-[11px] text-white">
              {unread}
            </span>
          )}
        </button>
      )}

      {open && (
        <div
          role="dialog"
          aria-label={t("title")}
          className="fixed inset-x-0 bottom-0 z-50 flex h-[min(640px,88dvh)] flex-col border border-gray-100 bg-paper shadow-2xl tablet:inset-x-auto tablet:bottom-4 tablet:right-4 tablet:w-[380px] no-print"
        >
          <header className="flex items-center gap-2 bg-ink px-4 py-3 text-paper">
            {view.kind !== "menu" && (
              <button type="button" onClick={() => setView({ kind: "menu" })} className="-ml-2 inline-flex min-h-touch min-w-touch items-center justify-center" aria-label={t("back")}>
                ←
              </button>
            )}
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="font-display text-base tracking-wide">{view.kind === "chat" ? t("webchat") : t("title")}</span>
              <span className="truncate text-xs text-white/70">
                {countryLabel ? t("servedBy", { country: countryLabel }) : t("pickCountry")}
              </span>
            </div>
            <button type="button" onClick={() => setOpen(false)} className="-mr-2 inline-flex min-h-touch min-w-touch items-center justify-center text-lg" aria-label={t("close")}>
              ×
            </button>
          </header>

          {view.kind === "menu" && (
            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
              <label className="flex items-center justify-between gap-3 text-sm">
                <span className="text-gray-700">{t("yourCountry")}</span>
                <select
                  value={selected ?? ""}
                  onChange={(e) => setSelected(e.target.value || null)}
                  className="min-h-[40px] rounded-field border border-gray-300 bg-paper px-2"
                >
                  <option value="">{t("pickCountry")}</option>
                  {COUNTRIES.map((c) => (
                    <option key={c} value={c}>{t(`countries.${c}`)}</option>
                  ))}
                </select>
              </label>

              <button type="button" onClick={() => setView({ kind: "chat" })}
                className="flex items-center gap-3 border border-ink bg-ink px-4 py-3 text-left text-paper hover:bg-gray-700">
                <Badge channel="webchat" />
                <span className="flex flex-col">
                  <span className="text-sm font-medium">{t("webchat")}</span>
                  <span className="text-xs text-white/70">{t("webchatDesc")}</span>
                </span>
              </button>

              {list.length > 0 ? (
                <ul className="flex flex-col divide-y divide-gray-100 border border-gray-100">
                  {list.map((c, i) => (
                    <li key={`${c.channel}-${i}`}>
                      <button type="button" onClick={() => act(c)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-sand">
                        <Badge channel={c.channel} />
                        <span className="flex min-w-0 flex-col">
                          <span className="text-sm">{t(c.channel)}</span>
                          <span className="truncate text-xs text-gray-500">{t(`desc.${c.channel}`)}</span>
                        </span>
                        <span aria-hidden className="ml-auto text-gray-500">→</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-gray-500">{selected ? t("noChannels") : t("pickCountryHint")}</p>
              )}
            </div>
          )}

          {view.kind === "chat" && <ChatWidget country={selected} countryLabel={countryLabel} />}

          {view.kind === "wechat" && (
            <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
              {isImageValue(view.value) ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element -- 后台上传的微信二维码 */}
                  <img src={view.value} alt={t("wechat")} className="h-56 w-56 object-contain" />
                  <p className="text-sm text-gray-700">{t("wechatScan")}</p>
                </>
              ) : (
                <>
                  <p className="text-sm text-gray-700">{t("wechatId")}</p>
                  <p className="font-mono text-lg">{view.value}</p>
                  <button type="button" onClick={() => copy(view.value)} className="min-h-touch border border-ink px-5 text-sm">
                    {copied ? t("copied") : t("copy")}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}

/** 页头等处的“联系客服”按钮：打开同一个面板 */
export function ContactTrigger({ className, label }: { className?: string; label: string }) {
  return (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new CustomEvent(CONTACT_EVENT))}>
      {label}
    </button>
  );
}
