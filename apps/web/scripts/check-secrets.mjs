// 构建产物检查（14.4、16.4、20.2）：浏览器包中不得出现 service_role 密钥或其变量名。
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..", ".next", "static");
if (!existsSync(root)) { console.error("✗ 未找到 .next/static，请先 npm run build"); process.exit(1); }

const needles = ["SUPABASE_SERVICE_ROLE_KEY"];
for (const k of ["SUPABASE_SERVICE_ROLE_KEY", "CHATWOOT_API_TOKEN", "CHATWOOT_IDENTITY_SECRET", "DEEPSEEK_API_KEY",
  "CRON_SECRET", "PAYMENT_WEBHOOK_SECRET", "CS_SIDEBAR_SIGNING_SECRET", "GPS_API_KEY", "GPS_WEBHOOK_SECRET", "RESEND_API_KEY"]) {
  const v = process.env[k];
  if (v && v.length >= 8) needles.push(v);
}

const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
let hits = 0;
for (const file of walk(root)) {
  const text = readFileSync(file, "utf8");
  for (const n of needles) if (text.includes(n)) { console.error(`✗ ${file} 中发现敏感内容`); hits++; }
}
if (hits) process.exit(1);
console.log(`✓ secrets: 检查 ${needles.length} 项，浏览器构建产物中未发现服务端密钥`);
