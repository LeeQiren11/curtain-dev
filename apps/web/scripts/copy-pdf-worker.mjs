// 把 pdf.js 的 worker 复制到 public/pdfjs/，供工厂端“上传 PDF 自动生成电子图册”在浏览器里逐页渲染。
// 由 npm 的 prebuild / predev 自动执行；public/pdfjs 不进仓库（版本随 package.json 中的 pdfjs-dist）。
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const src = require.resolve("pdfjs-dist/build/pdf.worker.min.mjs");
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "pdfjs");
mkdirSync(dir, { recursive: true });
copyFileSync(src, path.join(dir, "pdf.worker.min.mjs"));
console.log("✓ pdf.js worker →", path.relative(process.cwd(), path.join(dir, "pdf.worker.min.mjs")));
