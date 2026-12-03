"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { requestTranslation, type TrLang } from "@/lib/chat/translate-client";

/** 访客消息下的“翻译”按钮：译成客服当前界面语言，标注“机器翻译” */
export function MessageTranslate({ text, from, to }: { text: string; from: TrLang | "auto"; to: TrLang }) {
  const t = useTranslations("chatDesk");
  const [state, setState] = useState<{ busy: boolean; out?: string; err?: boolean }>({ busy: false });
  if (from === to) return null;
  if (state.out) return <p className="border-t border-gray-100 pt-2 text-sm text-gray-700"><span className="mr-1 text-[11px] text-gray-500">{t("machineTranslation")}</span>{state.out}</p>;
  return (
    <button type="button" disabled={state.busy}
      onClick={async () => {
        setState({ busy: true });
        const r = await requestTranslation(text, from, to);
        setState(r.ok ? { busy: false, out: r.text } : { busy: false, err: true });
      }}
      className="self-start text-[11px] text-gray-500 underline-offset-2 hover:underline disabled:opacity-40">
      {state.busy ? t("translating") : state.err ? t("translateFailed") : t("translate")}
    </button>
  );
}
