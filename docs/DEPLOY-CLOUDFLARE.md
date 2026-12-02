# 部署到 Cloudflare Workers

网站（apps/web）用 OpenNext 构建，部署为 Cloudflare Worker `velunofabrics-web`，绑定域名 velunofabrics.com。

## 怎么发布
- 部署工作流 `cloudflare-web.yml` 放在分支 `deploy/veluno-medusa-staging` 上，因为 Cloudflare 凭据所在的 GitHub 环境 `veluno-medusa-staging` 只允许这个分支部署。
- 工作流每次构建的是 **main 的最新代码**。要发布：在 `deploy/veluno-medusa-staging` 分支上改一下 `cloudflare-web.yml` 里的 `DEPLOY_NOTE`（写上日期和原因）并推送。
- 只改动这两个工作流文件时，Medusa 的部署工作流不会运行。
- 部署后工作流会检查 workers.dev 地址上的关键页面，结果在这次运行的注释里。

## 配置
- 公开变量（构建时写入页面）：`NEXT_PUBLIC_SUPABASE_URL`、`NEXT_PUBLIC_SUPABASE_ANON_KEY`，写在工作流里。
- `NEXT_PUBLIC_STAGE_B_OPEN` 故意不设：注册、购物车、结算、订单入口保持关闭。要开放时在工作流 env 里设为 `true` 再部署一次。
- 运行时普通变量在 `apps/web/wrangler.jsonc` 的 `vars`：`APP_BASE_URL`、`GPS_PROVIDER`。
- 服务端密钥用 `npx wrangler secret put <名字>` 设置，不进仓库。上传照片、付款凭证等功能需要 `SUPABASE_SERVICE_ROLE_KEY`。

## 回滚
- 代码：Cloudflare 控制台 → Workers → velunofabrics-web → Deployments，选上一个版本回滚。
- 域名：把 velunofabrics.com 的 Worker 自定义域名删掉，恢复原来的两条 A 记录（172.66.3.26、162.159.143.30，未代理），网站回到 ChatGPT Sites。
