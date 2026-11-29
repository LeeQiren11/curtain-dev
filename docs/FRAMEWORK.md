# 框架说明与续写规范

本文件是手册之下的“代码层约定”。手册规定**做什么**，本文件规定**写在哪里、怎么写**。
两者冲突时以手册为准，并在 `docs/QUESTIONS.md` 中报告。所有后续任务必须遵守本文件，不得另起结构。

---

## 1. 技术栈与版本（已锁定）

| 层 | 选型 | 说明 |
| --- | --- | --- |
| 运行环境 | Node.js 22（最低 20） | 镜像与 CI 均用 22 |
| 框架 | Next.js 16（App Router）+ React 19 + TypeScript 5.9 | Next 16 中原 `middleware.ts` 改名为 `proxy.ts` |
| 样式 | Tailwind CSS 3.4 | 使用 `tailwind.config.ts`（手册 10.2） |
| 多语言 | next-intl 4 | |
| 表单校验 | react-hook-form + zod 4 | schema 放 `lib/validation/`，前后端共用 |
| 数据库 | @supabase/supabase-js + @supabase/ssr | |
| 地图 | leaflet 1.9（不使用 react-leaflet） | |
| 测试 | Vitest（单元）+ Playwright（端到端） | |
| 字体 | @fontsource-variable/inter（自托管，含越南语子集） | 不依赖 Google Fonts，国内也能加载 |

依赖版本全部写死（无 `^`），由 `package-lock.json` 锁定。新增依赖须先在任务汇报里说明理由（手册第 0 章）。

## 2. 目录与“代码放哪里”

```
apps/web/
├─ proxy.ts                     语言前缀 + 受保护路径刷新会话（不做角色判断）
├─ app/[locale]/
│  ├─ layout.tsx                根布局（html/lang、文案、Toast）
│  ├─ (public)/                 首页、厂家、产品、登录注册、403、dev/ui 组件预览
│  ├─ (customer)/               cart、checkout、orders、account
│  ├─ (factory)/factory/        layout.tsx 守卫 factory
│  ├─ (warehouse)/warehouse/    layout.tsx 守卫 warehouse
│  ├─ (finance)/finance/        layout.tsx 守卫 finance
│  ├─ (cs)/cs/(desk)/           inbox、quotes、orders/new，layout.tsx 守卫 cs/cs_lead
│  ├─ (cs)/cs/sidebar/          Chatwoot 侧栏：用签名令牌，不用登录会话
│  └─ (admin)/admin/            layout.tsx 守卫 admin
├─ app/api/                     只放 Webhook、定时任务、上传、翻译、Chatwoot 身份等“非页面”接口
├─ components/ui/               设计系统组件（只从 components/ui 引入）
├─ components/layout/           站点外壳、占位页、Chatwoot 小组件
├─ components/map/              Leaflet 地图（客户端组件）
├─ lib/
│  ├─ env.public.ts             浏览器可见变量（仅 NEXT_PUBLIC_*）
│  ├─ env.server.ts             服务端变量（zod 校验，server-only）
│  ├─ supabase/                 client.ts（浏览器）、server.ts（登录用户，RLS 生效）、admin.ts（service_role）、proxy.ts
│  ├─ auth/                     roles.ts、session.ts、guard.ts
│  ├─ i18n/                     config、routing、navigation、request、merge、pick、format
│  ├─ rpc.ts                    fn_* 白名单与统一调用、错误码解析
│  ├─ status.ts                 状态值清单 → 图形与 i18n 键
│  ├─ validation/               zod schema（consignee、order …）
│  ├─ pricing/                  只做价格“展示”换算，不计算应付
│  ├─ storage/buckets.ts        存储桶与上传限制常量
│  ├─ security/                 hmac、http（401/鉴权）、rate-limit、upload
│  ├─ translate/                Translator 接口、deepseek 实现、占位符保护、术语表
│  ├─ gps/                      GpsProvider 接口、mock、tive、入库、客户可见过滤
│  ├─ notify/                   邮件发送、通知事件清单（模板放 lib/notify/templates/）
│  └─ chatwoot/                 身份 HMAC、侧栏令牌
├─ messages/{en,zh,vi,id}.json  界面文案（键必须一致）
├─ scripts/                     check-i18n、check-secrets、seed-users
└─ tests/unit、tests/e2e
supabase/
├─ migrations/                  0001–0005 已建；后续编号见 §6
├─ seed.sql                     dev/staging 测试数据
└─ tests/                       pgTAP 权限测试
infra/
├─ server/                      web + cron + cloudflared（单机部署）
├─ chatwoot/                    Chatwoot 自建
└─ backup/                      业务库每日备份脚本
```

## 3. 硬约束（违反即视为任务未完成）

1. **金额只在数据库算**。前端与 API 不计算售价、订单金额、定金、尾款；只提交 sku_id 与数量。`lib/pricing/` 只允许做显示换算。
2. **状态只经 fn_\***。orders、payments、sub_orders 不得直接 insert/update/delete（迁移 0003 已对客户端收回写权限）。调用一律经 `callRpc()`（`lib/rpc.ts`），函数名必须在 `RPC` 白名单中，且名字以手册为准。
3. **默认用登录用户身份访问数据库**（`lib/supabase/server.ts`），让 RLS 生效。`createAdminClient()` 只允许出现在：`app/api/webhooks/*`、`app/api/cron/*`、`app/api/gps/*`、`app/api/upload`、`lib/gps/ingest.ts`、`scripts/`。新增使用处必须在汇报中说明。
4. **服务端密钥只经 `lib/env.server.ts` 读取**（ESLint 已拦截直接读取 `SUPABASE_SERVICE_ROLE_KEY`）。该文件有 `import "server-only"`，被浏览器代码引用时构建失败。
5. **公开数据只读 v_public_\* 视图**；仓库拼货只读 `v_warehouse_pick`。
6. **页面守卫 + RLS 双层**。各端 layout 调用 `requireArea()` 只是入口拦截，真正的隔离靠 RLS；任何新表都必须开启 RLS。
7. **组件里不写任何语言的文字**。文案走 `messages/*.json`，四个文件的键必须一致（`npm run check:i18n`）。状态值不直接展示，经 `order.status.*`、`order.state.*`、`payment.state.*` 等键映射。
8. **“已到账”铁律**。`payment.state.submitted/partial/pending`、`order.state.first_review/balance_review/unpaid` 的四语文案已有单元测试拦截“到账”类措辞，不得为通过测试而修改测试。
9. **颜色只用设计变量**（`ink / paper / gray-50…700`），字号只用 `xs sm base lg xl 2xl`（=12/14/16/20/28/40）。状态用 `Badge` / `Timeline` 的图形 + 文字表达，不用颜色。
10. **外部输入一律 zod 校验**；Webhook 一律验签，失败调用 `unauthorized()` 返回 401，不记录请求内容。
11. **日志不写**完整银行账号、凭证地址、令牌。
12. **不新增**手册之外的表、字段、状态值、角色、环境变量；确需新增先写 `TODO(question)` 并在 `docs/QUESTIONS.md` 登记。

## 4. 常见操作的标准写法

**新增/实现一个页面**：在已有的路由文件里把 `<PagePlaceholder …/>` 替换为真实内容；不要移动路由文件。服务端组件开头保持：

```tsx
const { locale } = await params;
setRequestLocale(locale);
const supabase = await createClient();          // RLS 生效
```

客户页面（cart 除外）在页面里调用 `requireArea(locale, "customer", "/路径")`；内部各端已在 layout 中守卫。

**调用业务函数**：

```ts
const r = await callRpc<{ order_id: string }>(supabase, "fn_create_order", { cart, country, plan, consignee });
if (!r.ok) return { error: r.code };            // 页面用 t(`errors.${code}`) 展示
```

数据库函数抛错统一写成 `raise exception 'error_code: 说明'`，并在四个文案文件的 `errors` 下加同名键。

**表单**：schema 写在 `lib/validation/xxx.ts`，客户端 `useForm({ resolver: zodResolver(schema) })`，Server Action 中再 `schema.parse()` 一次。

**上传文件**：前端 `POST /api/upload`（multipart：`file`、`purpose`），拿回 `{ bucket, path, hash }`。凭证提交时把 `path` 与 `hash` 传给 `fn_submit_payment`。私有文件查看由服务端生成签名链接（有效期 `SIGNED_URL_TTL_SECONDS`）。

**新增数据库对象**：只新增迁移文件，不改已执行过的迁移；每个文件头写“回退说明”；新表必须 `enable row level security`，涉及金额/状态/审核的表挂 `fn_audit()` 触发器。

**新增界面文案**：四个文件同时加同一个键；越南语、印尼语先写草稿，标记由母语人员校对（16.4）。

**新增通知**：事件名加到 `lib/notify/events.ts`，模板写 `lib/notify/templates/<event>.ts`，导出 `(locale, data) => { subject, html, text }`，四种语言齐全。

**换翻译或 GPS 供应商**：新增 `lib/translate/<name>.ts` 或 `lib/gps/providers/<name>.ts` 并在对应 `index.ts` 的 switch 中登记，业务代码零改动。

**显示金额**：`formatMoney()`（VND/IDR 自动 0 位小数）；价格组件统一用 `PriceTag`，始终带“含税”标注。

## 5. 数据访问权限速查

| 客户端 | 何时用 | RLS |
| --- | --- | --- |
| `lib/supabase/client.ts` | 浏览器组件中的读（尽量少用，优先服务端渲染） | 生效 |
| `lib/supabase/server.ts` | 服务端组件、Server Action、普通 API | 生效 |
| `lib/supabase/admin.ts` | 见 §3 第 3 条的白名单位置 | 绕过 |

## 6. 迁移编号规划

已执行：`0001_base`、`0002_catalog`、`0003_orders`、`0004_logistics`、`0005_cs`。后续按任务新增，**一个任务只新增自己的文件**：

| 文件 | 任务 | 内容 |
| --- | --- | --- |
| 0006_rls_policies.sql | T03 | 全部表的 RLS 策略（7 种角色 + 匿名），配套 `supabase/tests/010_*.test.sql` 起的矩阵测试 |
| 0007_fn_catalog.sql | T07A、T08 | fn_factory_submit_product、fn_factory_submit_profile；售价自动重算触发器与管理员重算函数 |
| 0008_fn_orders.sql | T09 | fn_create_order（含付款单生成、单号与备注码规则） |
| 0009_fn_payments.sql | T10、T11 | fn_submit_payment、fn_review_payment、fn_cancel_order |
| 0010_fn_fulfillment.sql | T12、T13 | fn_dispatch_order、fn_factory_accept/start/ship、fn_wh_receive、fn_wh_release、结算记录 |
| 0011_fn_logistics.sql | T14 | fn_wh_add_to_batch、fn_wh_bind_gps、批次与报关节点流转 |
| 0012_fn_admin_review.sql | T17A | fn_admin_publish_product、fn_admin_review_profile |

函数一律 `security definer set search_path = public`，第一步校验 `auth_role()` 与当前状态；执行权限只授予需要的角色（`revoke … from public, anon` 后再 `grant`）。

## 7. 任务 → 文件对照表

| 任务 | 主要落点 |
| --- | --- |
| T01 | 已完成 |
| T02 | `supabase/migrations/0001–0005`、`supabase/seed.sql`、`scripts/seed-users.mjs`、`npm run db:types` |
| T03 | `0006_rls_policies.sql`、`supabase/tests/`、CI 中启用 db 测试 |
| T04 | `(public)/login`、`register`、`forgot-password`；登录后按 `ROLE_HOME` 跳转并把 `profiles.locale` 写回 Cookie |
| T05 | `components/ui/*`、`/dev/ui` 预览页、`globals.css`、`tailwind.config.ts` |
| T06 | `LanguageSwitcher` 写回资料、国家选择弹窗（`COUNTRY_COOKIE`、CF-IPCountry 预选）、`(customer)/account` |
| T07 | `(public)/page.tsx`、`factories`、`factories/[code]`、`products/[id]`，只读 `v_public_*` |
| T07A | `(factory)/factory/products`、`profile`、`/api/upload` 缩略图、`0007` |
| T08 | `(admin)/admin/pricing`、`0007` |
| T09 | `(customer)/cart`、`checkout`、`lib/validation/order.ts`、`0008` |
| T10 | `checkout` 付款部分、`0009`、`/api/upload`（purpose=paymentProofs） |
| T11 | `(finance)/finance/payments`、`orders`、`/api/webhooks/payment`、`/api/cron/payment-reminders`、`lib/notify/templates/` |
| T12 | `(factory)/factory/dispatches*`、`0010` |
| T13 | `(warehouse)/warehouse/inbound*`、`(finance)/finance/settlements`（只读）、`0010` |
| T14 | `(warehouse)/warehouse/batches*`、`lib/gps/*`、`/api/gps/webhook`、`/api/cron/gps-sync`、`0011` |
| T15 | `(customer)/orders/[id]`：`Stepper`、`Timeline`、`TrackMap`（`next/dynamic` 且 `ssr:false`）、`toCustomerTrack()` |
| T16 | `infra/chatwoot`、`ChatwootWidget`、`FloatingContact` 接 `contact_channels` |
| T17 | `/api/chatwoot/route`、`/api/translate`、`(cs)/cs/*`、`lib/chatwoot/*`、`lib/translate/*` |
| T17A | `(admin)/admin/products`、`0012` |
| T18 | `(admin)/admin/factories`、`countries`、`users`、`audit` |
| T19 | `tests/e2e/*` |
| T20 | `docs/DEPLOY.md` 检查清单逐项执行 |

## 8. 验收与汇报

- 每个任务结束运行 `npm run verify`，涉及数据库的任务另跑 `supabase test db`，结果原样贴进汇报。
- 汇报格式沿用手册 16.5。
- 涉及金额、权限、状态流转：先写测试再写实现（手册第 0 章规则 3）。

## 9. 已知环境注意事项

- **安装依赖只用 `npm ci`**。Node 20/22 自带的 npm 10 在“无锁文件全新解析”时会因 vite 可选依赖触发 npm 自身的 bug（`Cannot read properties of null (reading 'edgesOut')`）。有锁文件的 `npm ci` 不受影响。需要升级依赖时用 `npx npm@11 install <包>@<版本>` 更新锁文件。
- `NEXT_PUBLIC_*` 在**构建时**写入浏览器包：改了这些值必须重新构建镜像。
- 受保护页面通过 `getSession()` 中的 `connection()` 强制按请求渲染，不会在构建时被预渲染。新写的需要登录的页面若不经 `requireArea/getSession`，必须自己调用 `connection()` 或读取 cookies。
- 数据库类型文件 `lib/supabase/database.types.ts` 目前是占位（any）；T02 跑通后立即用 `npm run db:types` 生成，之后表名/列名写错会在类型检查时报错。
