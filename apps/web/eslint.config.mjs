import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [
  ...nextVitals,
  ...nextTs,
  {
    ignores: [".next/**", ".open-next/**", "public/pdfjs/**", "cloudflare-worker.ts", "node_modules/**", "playwright-report/**", "next-env.d.ts", "lib/supabase/database.types.ts"],
  },
  {
    rules: {
      // 框架约束：服务端密钥只能在 lib/supabase/admin.ts 和 lib/env.server.ts 中读取
      "no-restricted-syntax": [
        "error",
        {
          selector: "MemberExpression[object.object.name='process'][object.property.name='env'][property.name='SUPABASE_SERVICE_ROLE_KEY']",
          message: "只能通过 lib/env.server.ts 读取 SUPABASE_SERVICE_ROLE_KEY。",
        },
      ],
    },
  },
  {
    files: ["lib/env.server.ts", "scripts/**"],
    rules: { "no-restricted-syntax": "off" },
  },
];

export default config;
