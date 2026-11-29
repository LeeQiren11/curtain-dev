// 创建 7 种角色的测试账号（T02 种子数据）。只允许对 dev/staging 运行。
// 用法：node --env-file=.env.local scripts/seed-users.mjs
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) { console.error("缺少 NEXT_PUBLIC_SUPABASE_URL 或 SUPABASE_SERVICE_ROLE_KEY"); process.exit(1); }
if (process.env.SEED_ALLOW !== "yes") { console.error("为防误操作生产库，请显式设置 SEED_ALLOW=yes"); process.exit(1); }

const db = createClient(url, key, { auth: { persistSession: false } });
const PASSWORD = process.env.SEED_PASSWORD ?? "Test-" + Math.random().toString(36).slice(2, 10) + "!9";
const FACTORY_ID = "00000000-0000-0000-0000-00000000f001"; // 与 supabase/seed.sql 一致

const users = [
  { email: "customer.vn@test.local", role: "customer", country_code: "VN", locale: "vi" },
  { email: "customer.id@test.local", role: "customer", country_code: "ID", locale: "id" },
  { email: "factory@test.local", role: "factory", factory_id: FACTORY_ID, locale: "zh" },
  { email: "warehouse@test.local", role: "warehouse", locale: "zh" },
  { email: "finance@test.local", role: "finance", locale: "zh" },
  { email: "cs.vn@test.local", role: "cs", agent_languages: ["vi", "en"], agent_countries: ["VN"], locale: "vi" },
  { email: "cs.id@test.local", role: "cs", agent_languages: ["id", "en"], agent_countries: ["ID"], locale: "id" },
  { email: "cs.lead@test.local", role: "cs_lead", agent_languages: ["zh", "en"], agent_countries: ["VN", "ID"], locale: "zh" },
  { email: "admin@test.local", role: "admin", locale: "zh" },
];

for (const u of users) {
  const { email, ...profile } = u;
  const { data, error } = await db.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  if (error && !/already/i.test(error.message)) { console.error(email, error.message); continue; }
  const id = data?.user?.id ?? (await findUserId(email));
  if (!id) { console.error(email, "未找到用户"); continue; }
  const { error: e2 } = await db.from("profiles").update(profile).eq("id", id);
  console.log(e2 ? `✗ ${email} ${e2.message}` : `✓ ${email} (${u.role})`);
}
console.log(`测试账号密码：${PASSWORD}（请存入密码管理器，不要提交到仓库）`);

async function findUserId(email) {
  const { data } = await db.auth.admin.listUsers({ perPage: 1000 });
  return data.users.find((x) => x.email === email)?.id;
}
