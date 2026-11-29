// CI 检查（7.3）：四种语言文案文件的键必须完全一致，且不允许空字符串。
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const dir = join(import.meta.dirname, "..", "messages");
const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
const flatten = (o, p = "") =>
  Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? flatten(v, `${p}${k}.`) : [[`${p}${k}`, v]]));

const sets = Object.fromEntries(files.map((f) => [f, new Map(flatten(JSON.parse(readFileSync(join(dir, f), "utf8"))))]));
const all = new Set(Object.values(sets).flatMap((m) => [...m.keys()]));
let failed = false;
for (const [file, map] of Object.entries(sets)) {
  for (const key of all) {
    if (!map.has(key)) { console.error(`✗ ${file} 缺少键 ${key}`); failed = true; }
    else if (map.get(key) === "") { console.error(`✗ ${file} 的 ${key} 为空`); failed = true; }
  }
}
if (failed) process.exit(1);
console.log(`✓ i18n: ${files.length} 个文件，${all.size} 个键，全部一致`);
