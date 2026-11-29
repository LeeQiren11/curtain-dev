"use client";
import { useEffect } from "react";
import { useLocale } from "next-intl";
import { publicEnv } from "@/lib/env.public";

/**
 * Chatwoot 网页小组件（12.1、12.2）。未配置 NEXT_PUBLIC_CHATWOOT_* 时什么也不做。
 * 登录用户：向 /api/chatwoot/identity 取服务端签名后 setUser（HMAC 不在前端生成）。
 * TODO(T16): 传入 country_code、page_url、customer_type 自定义属性。
 */
export function ChatwootWidget() {
  const locale = useLocale();
  useEffect(() => {
    const { chatwootUrl, chatwootWebsiteToken } = publicEnv;
    if (!chatwootUrl || !chatwootWebsiteToken || document.getElementById("chatwoot-sdk")) return;
    window.chatwootSettings = { hideMessageBubble: true, locale, position: "right" };
    const s = document.createElement("script");
    s.id = "chatwoot-sdk";
    s.src = `${chatwootUrl}/packs/js/sdk.js`;
    s.async = true;
    s.onload = () => window.chatwootSDK?.run({ websiteToken: chatwootWebsiteToken, baseUrl: chatwootUrl });
    document.body.appendChild(s);

    const onReady = async () => {
      window.$chatwoot?.setLocale?.(locale);
      const res = await fetch("/api/chatwoot/identity", { method: "POST" });
      if (res.ok) {
        const { identifier, identifier_hash } = (await res.json()) as { identifier: string; identifier_hash: string };
        window.$chatwoot?.setUser?.(identifier, { identifier_hash });
      }
      window.$chatwoot?.setCustomAttributes?.({ locale, page_url: location.href });
    };
    window.addEventListener("chatwoot:ready", onReady);
    return () => window.removeEventListener("chatwoot:ready", onReady);
  }, [locale]);
  return null;
}
