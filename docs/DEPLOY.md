# 低成本上线部署指南

手册 14.2 允许“Vercel 或自建 Node 服务”。本框架默认**自建单机 + Cloudflare**，Vercel 作为备选。
费用以各平台当前报价为准，本文不写价格；上线前由 WorkBuddy 按本文的组件清单核对并给出月度成本（手册 14.2）。

## 1. 推荐方案：起步档

| 组件 | 放在哪里 | 为什么省钱 |
| --- | --- | --- |
| Web 应用（Next.js） | 一台 2 核 4G 海外云服务器（新加坡或就近），Docker | 与 Chatwoot 共用一台机器；手册本来就要求为 Chatwoot 准备这台服务器 |
| Chatwoot | 同一台服务器，Docker | 已在 compose 中限制各容器内存 |
| 数据库、登录、文件存储 | Supabase（新加坡区域） | dev、staging 可先用免费档；prod 见 §7 |
| HTTPS、加速、防护、限流 | Cloudflare 免费档 + Cloudflare Tunnel | 不开放公网端口、不用管证书、不用单独买负载均衡 |
| 定时任务 | 服务器上的 cron 容器 | 不依赖付费平台的定时功能 |
| 镜像构建 | GitHub Actions → GHCR | 小内存服务器不必自己编译 |
| 邮件 | Resend（免费额度内）或企业邮箱 SMTP | |
| 监控 | 免费可用性监控服务轮询 `/api/health` | |
| 备份 | `infra/backup/pg_dump.sh` 每日导出 | Supabase 免费档无可下载备份时的替代 |

框架中为省钱做的设计：

- 构建为 `output: "standalone"`，镜像只含运行所需文件，Web 容器内存限制为 768 MB。
- 不使用运行时图片优化（不产生按次费用、不占服务器 CPU）；缩略图在上传时一次生成（T07A）。
- 公开页面不访问 Supabase（proxy 只对需要登录的路径刷新会话），减少数据库请求和免费额度消耗。
- 频率限制在进程内计数，单机即可生效，不需要 Redis；同时在 Cloudflare 上配置规则作为第一层。
- 翻译按 `hash(text, from, to)` 缓存，并设每日上限 `TRANSLATE_DAILY_LIMIT`（Q8）。
- 地图使用 OpenStreetMap 免费瓦片；流量变大后需改用自有或付费瓦片服务（遵守 OSM 瓦片使用政策）。

**内存提示**：2 核 4G 同时跑 Chatwoot 与 Web 比较紧，务必按 §3 开启 2 GB swap，并观察 `docker stats`。长期内存占用超过 85% 时，升级到 2 核 8G 或把 Web 移到 Vercel（§6）。

## 2. 域名与 Cloudflare

1. 域名接入 Cloudflare（DNS 托管）。
2. Zero Trust → Networks → Tunnels → 新建 Tunnel，复制 Tunnel Token。
3. 在该 Tunnel 的 Public Hostnames 中添加：
   - `www.example.com` → `http://web:3000`
   - `chat.example.com` → `http://rails:3000`
4. SSL/TLS → 模式选 Full；开启 Always Use HTTPS。
5. 安全 → WAF → 频率限制规则：对 `/api/upload`、`/api/chatwoot/identity`、`/*/login` 设置每 IP 每分钟上限（手册 14.4）。
6. Cloudflare 会把 `CF-IPCountry` 头传给应用，T06 用它预选国家。

## 3. 服务器初始化（一次性）

```bash
# Ubuntu 22.04/24.04，root 或 sudo
apt-get update && apt-get install -y docker.io docker-compose-v2 git
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
ufw default deny incoming && ufw allow OpenSSH && ufw enable    # 只开放 SSH；网站经 Tunnel 访问
git clone <仓库地址> /opt/curtain
docker network create curtain-edge
```

## 4. 部署 Chatwoot（T16）

```bash
cd /opt/curtain/infra/chatwoot
cp .env.example .env        # 填 CHATWOOT_VERSION（固定版本号）、SECRET_KEY_BASE、密码、FRONTEND_URL
docker compose run --rm rails bundle exec rails db:chatwoot_prepare
docker compose up -d
```

在 Chatwoot 后台：建语言团队 team-vi / team-id / team-en / team-zh（12.3）；开启网站收件箱的身份校验并取得 HMAC 密钥（填入 `CHATWOOT_IDENTITY_SECRET`）；配置 Webhook 指向 `https://www.example.com/api/chatwoot/route`。

## 5. 部署 Web 应用

1. GitHub 仓库设置 Environments（staging、production），按 `.github/workflows/image.yml` 文件头的说明填 Variables 与 Secrets。
2. Actions → image → Run workflow，选择环境，得到镜像 `ghcr.io/<owner 小写>/curtain-web:<环境>`。
3. 服务器上：

```bash
cd /opt/curtain/infra/server
cp .env.example .env        # 把仓库根目录 .env.example 的全部变量复制进来并填值，再填 WEB_IMAGE、TUNNEL_TOKEN
echo <GitHub PAT(read:packages)> | docker login ghcr.io -u <用户名> --password-stdin   # 私有镜像时需要
docker compose pull && docker compose up -d
curl -s http://127.0.0.1:3000/api/health || docker compose logs web
```

4. Supabase 付款 Webhook（9.4）：Database → Webhooks → 新建，表 `payments`，事件 UPDATE，地址 `https://www.example.com/api/webhooks/payment`，自定义请求头 `x-webhook-secret: <PAYMENT_WEBHOOK_SECRET>`。
5. 更新版本：重新运行 image 工作流 → 服务器 `docker compose pull && docker compose up -d`。
6. 回滚：工作流同时推送了以提交哈希为标签的镜像，把 `WEB_IMAGE` 改成上一个哈希标签后 `docker compose up -d`（手册 14.3）。

## 6. 备选：Web 放在 Vercel

把 `apps/web` 设为 Vercel 项目根目录即可，`vercel.json` 已配置定时任务（Vercel 会自动带上 `Authorization: Bearer <CRON_SECRET>`）。注意：

- 请以 Vercel 官网当前条款为准确认免费档是否允许商业用途、定时任务的最小间隔；若定时任务间隔受限，保留服务器 cron 容器调用 Vercel 上的接口即可。
- Vercel 上进程内频率限制只能尽力而为，以 Cloudflare 规则为准。
- 此时服务器只跑 Chatwoot 与 cron，4G 内存更宽裕。

## 7. 数据库环境（14.3）

- dev、staging、prod 三个 Supabase 项目，密钥互不相同，数据不混用。
- 迁移顺序：本地/dev → staging（跑全部权限测试）→ prod：`npx supabase link --project-ref <ref> && npx supabase db push`。
- 免费档的限制（如长期无活动会暂停、不提供可下载的每日备份）以 Supabase 官网当前说明为准。**prod 上线时建议使用带每日备份的付费档**；如暂用免费档，必须启用 §8 的自备备份，并用可用性监控保持访问。
- finance、admin 账号开启二步验证（Supabase Auth 的 MFA，T20 落实）。

## 8. 备份与恢复演练（16.4 必做）

```bash
# 服务器宿主机 crontab -e
0 19 * * * cd /opt/curtain/infra/backup && ./pg_dump.sh >> backup.log 2>&1
```

恢复演练（在一个新建的空 Supabase 项目或本地库上做，**绝不在 prod 上做**）：

```bash
docker run --rm -v /opt/curtain/backups:/b postgres:17-alpine \
  pg_restore --no-owner --no-privileges --schema=public -d "<演练库连接串>" /b/curtain-<时间>.dump
```

恢复后抽查订单、付款、审计日志条数与原库一致，记录耗时，写入 T20 报告。

## 9. 国内工厂访问（Q10）

Cloudflare 免费档在中国大陆的访问质量不作保证。工厂端已按轻量设计（服务端渲染、无地图、无大图、分页、字体自托管）。T20 前请 2–3 家工厂用手机 4G 和宽带实测“打开备货单列表、接单、上传发货照片”。若不稳定，备选方案（由 WorkBuddy 提出、项目负责人决定）：

- 工厂端单独域名接入具备大陆加速能力的 CDN（通常需要 ICP 备案）；
- 上传改为直传对象存储的签名地址，减少经过源站的流量。

## 10. 上线检查清单（摘自手册 16.4，逐项打勾）

- [ ] T01–T20 全部验收通过并留有记录
- [ ] 16.1 权限矩阵自动化测试全部通过
- [ ] prod 与 staging 密钥互相独立；`npm run check:secrets` 通过（镜像构建时已自动执行）
- [ ] 备份已开启并完成一次恢复演练
- [ ] 各国收款账户已由财务核对（Q3），seed 中的占位数据未进入 prod
- [ ] 税率、发票字段已由会计确认（Q1）
- [ ] 四种语言关键页面已由母语或懂业务的人校对
- [ ] 财务和管理员账号已开启二步验证
- [ ] 工厂访问实测报告已提交
- [ ] 回滚方案已演练（§5 第 6 步）
- [ ] 月度成本清单已按 §1 组件核对并提交
