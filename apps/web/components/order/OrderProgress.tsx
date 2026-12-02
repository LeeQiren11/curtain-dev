import { getTranslations } from "next-intl/server";

type StepState = "done" | "active" | "todo";

/** 订单进度（点 + 线，10.4）：同一个订单号从下单一直到送达 */
export function progressSteps(status: string, paymentState: string, csReview: string): { key: string; state: StepState }[] {
  const after = (list: string[]) => list.includes(status);
  const steps: [string, boolean, boolean][] = [
    ["placed", true, false],
    ["review", csReview === "approved" || paymentState !== "unpaid", csReview === "pending"],
    ["pay", paymentState !== "unpaid", csReview === "approved" && paymentState === "unpaid"],
    ["verify", ["first_confirmed", "balance_review", "fully_paid"].includes(paymentState), paymentState === "first_review"],
    ["produce", after(["shipped", "delivered", "completed"]), after(["confirmed", "in_fulfillment"])],
    ["ship", after(["delivered", "completed"]), after(["shipped"])],
    ["deliver", after(["delivered", "completed"]), false],
  ];
  return steps.map(([key, done, active]) => ({ key, state: done ? "done" : active ? "active" : "todo" }));
}

export async function OrderProgress({ status, paymentState, csReview }: { status: string; paymentState: string; csReview: string }) {
  const t = await getTranslations("progress");
  const cancelled = status === "cancelled";
  const steps = progressSteps(status, paymentState, csReview);
  return (
    <section aria-label={t("title")} className="overflow-x-auto">
      <ol className="flex min-w-[640px] items-start">
        {steps.map((s, i) => {
          const mark = cancelled ? "○" : s.state === "done" ? "●" : s.state === "active" ? "◐" : "○";
          return (
            <li key={s.key} className="flex flex-1 flex-col items-center gap-2 text-center">
              <div className="flex w-full items-center">
                <span className={`h-px flex-1 ${i === 0 ? "opacity-0" : s.state === "todo" || cancelled ? "border-t border-dashed border-gray-300" : "bg-ink"}`} />
                <span aria-hidden className={`text-base ${s.state === "todo" || cancelled ? "text-gray-300" : "text-ink"}`}>{mark}</span>
                <span className={`h-px flex-1 ${i === steps.length - 1 ? "opacity-0" : steps[i + 1]?.state === "todo" || cancelled ? "border-t border-dashed border-gray-300" : "bg-ink"}`} />
              </div>
              <span className={`px-1 text-xs ${s.state === "active" && !cancelled ? "font-medium text-ink" : "text-gray-700"}`}>
                {t(`steps.${s.key}`)}
                <span className="sr-only"> · {t(`state.${cancelled ? "todo" : s.state}`)}</span>
              </span>
            </li>
          );
        })}
      </ol>
      {cancelled && <p className="mt-3 text-sm">■ {t("cancelled")}</p>}
    </section>
  );
}
