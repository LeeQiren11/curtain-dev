import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { getSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { AREA_ROLES, type Area, type Role } from "@/lib/auth/roles";

type Stage = {
  key: string;
  owner: Area;
  href: string;
  count: (db: Awaited<ReturnType<typeof createClient>>) => PromiseLike<{ count: number | null; error: unknown }>;
};

/**
 * 订单全流程（一个订单号贯穿）：每个环节由谁负责、现在积压多少。
 * 计数在当前登录角色身份下查询，RLS 决定能看到多少；看不到的环节显示“—”。
 */
const STAGES: Stage[] = [
  { key: "csReview", owner: "cs", href: "/cs/review",
    count: (db) => db.from("orders").select("id", { count: "exact", head: true }).eq("status", "pending_payment").eq("cs_review", "pending") },
  { key: "awaitPayment", owner: "cs", href: "/cs/review?tab=approved",
    count: (db) => db.from("orders").select("id", { count: "exact", head: true }).eq("status", "pending_payment").eq("cs_review", "approved") },
  { key: "finReview", owner: "finance", href: "/finance/payments",
    count: (db) => db.from("orders").select("id", { count: "exact", head: true }).in("payment_state", ["first_review", "balance_review"]) },
  { key: "production", owner: "factory", href: "/factory/dispatches",
    count: (db) => db.from("sub_orders").select("id", { count: "exact", head: true }).in("status", ["dispatched", "accepted", "in_production"]) },
  { key: "inbound", owner: "warehouse", href: "/warehouse/inbound",
    count: (db) => db.from("sub_orders").select("id", { count: "exact", head: true }).eq("status", "shipped_to_warehouse") },
  { key: "packing", owner: "warehouse", href: "/warehouse/labels",
    count: (db) => db.from("sub_orders").select("id", { count: "exact", head: true }).in("status", ["received", "ready_for_batch"]) },
  { key: "transit", owner: "cs", href: "/cs/shipments",
    count: (db) => db.from("orders").select("id", { count: "exact", head: true }).eq("status", "shipped") },
  { key: "delivered", owner: "cs", href: "/cs/shipments",
    count: (db) => db.from("orders").select("id", { count: "exact", head: true }).in("status", ["delivered", "completed"]) },
];

function canEnter(role: Role, area: Area) {
  return (AREA_ROLES[area] as readonly Role[]).includes(role);
}

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const tb = await getTranslations("backoffice");
  const ta = await getTranslations("area");
  const session = await getSession();
  if (!session) return null;
  const db = await createClient();

  const counts = await Promise.all(
    STAGES.map(async (s) => {
      try {
        const { count, error } = await s.count(db);
        return error ? null : count ?? 0;
      } catch {
        return null;
      }
    }),
  );

  const mine = STAGES.map((s, i) => ({ s, n: counts[i] ?? null }))
    .filter(({ s }) => canEnter(session.role, s.owner) && (session.role === "admin" ? s.owner !== "factory" : true));

  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-col gap-2">
        <span className="eyebrow">{tb(`roles.${session.role}`)}</span>
        <h1 className="font-display text-2xl">{tb("dashboard.title")}</h1>
        <p className="max-w-2xl text-sm text-gray-700">{tb(`dashboard.intro.${session.role}`)}</p>
      </header>

      <section className="flex flex-col gap-4">
        <h2 className="text-sm uppercase tracking-[0.2em] text-gray-500">{tb("dashboard.myTasks")}</h2>
        <div className="grid gap-4 tablet:grid-cols-2 desktop:grid-cols-3">
          {mine.map(({ s, n }) => (
            <Link key={s.key} href={s.href} className="group flex flex-col gap-3 border border-gray-100 bg-paper p-5 hover:border-accent">
              <span className="text-sm text-gray-700">{tb(`stages.${s.key}.title`)}</span>
              <span className="font-display text-2xl tabular-nums">{n ?? "—"}</span>
              <span className="text-xs text-gray-500">{tb(`stages.${s.key}.desc`)}</span>
              <span className="text-sm text-accent-deep">{tb("dashboard.open")} <span className="inline-block transition group-hover:translate-x-1">→</span></span>
            </Link>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-sm uppercase tracking-[0.2em] text-gray-500">{tb("dashboard.pipeline")}</h2>
        <p className="text-sm text-gray-700">{tb("dashboard.pipelineDesc")}</p>
        <ol className="grid gap-px bg-gray-100 tablet:grid-cols-4">
          {STAGES.map((s, i) => {
            const n = counts[i];
            const enter = canEnter(session.role, s.owner) && !(session.role === "admin" && s.owner === "factory");
            const body = (
              <>
                <span className="font-display text-sm text-accent-deep">{String(i + 1).padStart(2, "0")}</span>
                <span className="text-sm">{tb(`stages.${s.key}.title`)}</span>
                <span className="text-xs text-gray-500">{ta(s.owner)}</span>
                <span className="mt-auto font-display text-xl tabular-nums">{n ?? "—"}</span>
              </>
            );
            return (
              <li key={s.key} className="flex">
                {enter ? (
                  <Link href={s.href} className="flex min-h-[132px] w-full flex-col gap-1 bg-paper p-4 hover:bg-sand">{body}</Link>
                ) : (
                  <div className="flex min-h-[132px] w-full flex-col gap-1 bg-paper p-4 opacity-70">{body}</div>
                )}
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
