import { cpSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const app = new URL("apps/web/", root);
execFileSync("npm", ["exec", "--", "opennextjs-cloudflare", "build"], {
  cwd: fileURLToPath(app),
  stdio: "inherit",
});

const output = new URL("dist/", root);
rmSync(output, { force: true, recursive: true });
const server = new URL("server/", output);
mkdirSync(server, { recursive: true });
cpSync(new URL(".open-next/", app), server, {
  recursive: true,
  filter: (path) => path !== fileURLToPath(new URL(".open-next/assets", app)),
});
cpSync(new URL(".open-next/assets/", app), new URL("client/", output), { recursive: true });
writeFileSync(new URL("index.js", server), 'export { default } from "./worker.js";\n');
const wranglerConfig = JSON.stringify({
  main: "index.js",
  compatibility_date: "2026-11-29",
  compatibility_flags: ["nodejs_compat"],
  assets: { directory: "../client", binding: "ASSETS" },
}, null, 2) + "\n";
const wranglerPath = new URL("wrangler.json", server);
writeFileSync(wranglerPath, wranglerConfig);

// Sites loads the Worker as ESM. Wrangler resolves the Node built-ins
// referenced by OpenNext's generated CommonJS wrappers before upload.
const bundle = mkdtempSync(join(tmpdir(), "curtain-sites-worker-"));
try {
  execFileSync("npm", ["exec", "--", "wrangler", "deploy", "--dry-run",
    "--config", fileURLToPath(wranglerPath), "--outdir", bundle], {
    cwd: fileURLToPath(root),
    stdio: "inherit",
    env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
  });
  rmSync(server, { recursive: true });
  cpSync(bundle, server, {
    recursive: true,
    filter: (path) => !path.endsWith(".map") && !path.endsWith("/README.md"),
  });
  writeFileSync(wranglerPath, wranglerConfig);
} finally {
  rmSync(bundle, { recursive: true, force: true });
}
