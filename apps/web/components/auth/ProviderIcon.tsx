import type { SocialProvider } from "@/lib/auth/social/pure";

/** 各登录方式的识别色块与首字母（不使用第三方商标图片）。 */
const STYLE: Record<SocialProvider, { bg: string; fg: string; mark: string }> = {
  wechat: { bg: "#07C160", fg: "#fff", mark: "W" },
  whatsapp: { bg: "#25D366", fg: "#fff", mark: "W" },
  zalo: { bg: "#0068FF", fg: "#fff", mark: "Z" },
  facebook: { bg: "#1877F2", fg: "#fff", mark: "f" },
  google: { bg: "#fff", fg: "#4285F4", mark: "G" },
  apple: { bg: "#000", fg: "#fff", mark: "A" },
};

export function ProviderIcon({ provider }: { provider: SocialProvider }) {
  const s = STYLE[provider];
  return (
    <span
      aria-hidden
      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-gray-100 text-xs font-bold"
      style={{ background: s.bg, color: s.fg }}
    >
      {s.mark}
    </span>
  );
}
