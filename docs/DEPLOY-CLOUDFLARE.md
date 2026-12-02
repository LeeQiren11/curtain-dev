# 部署到 Cloudflare Workers

网站（apps/web）用 OpenNext 构建，部署为 Cloudflare Worker `velunofabrics-web`，绑定域名 velunofabrics.com。

## 自动部署
- main 有新提交且改动了 `apps/web/**` 时，GitHub Actions 工作流 `cloudflare-web` 自动构建并部署，部署后检查 workers.dev 地址上的几个关键页面。
- Cloudflare 凭据沿用 GitHub 环境 `veluno-medusa-staging` 的 `CLOUDFLARE_API_TOKEN` 和 `CLOUDFLARE_ACCOUNT_ID`。

## 配置
- 公开变量（构建时写入页面）：`NEXT_PUBLIC_SUPABASE_URL`、`NEXT_PUBLIC_SUPABASE_ANON_KEY`，写在工作流里。
- `NEXT_PUBLIC_STAGE_B_OPEN` 故意不设：注册、购物车、结算、订单入口保持关闭。要开放时在工作流 env 里设为 `true` 再部署一次。
- 运行时普通变量在 `apps/web/wrangler.jsonc` 的 `vars`：`APP_BASE_URL`、`GPS_PROVIDER`。
- 服务端密钥用 `npx wrangler secret put <名字>` 设置，不进仓库。上传照片、付款凭证等功能需要 `SUPABASE_SERVICE_ROLE_KEY`。

## 回滚
- 代码：Cloudflare 控制台 → Workers → velunofabrics-web → Deployments，选上一个版本回滚。
- 域名：把 velunofabrics.com 的 Worker 自定义域名删掉，恢复原来的两条 A 记录（172.66.3.26、162.159.143.30，未代理），网站回到 ChatGPT Sites。
