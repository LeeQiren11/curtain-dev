# 窗帘软装共享选材平台

开发与部署的唯一依据是 `docs/窗帘软装共享选材平台_开发手册_V1_1_最终版.docx`（下称“手册”）。
`docs/FRAMEWORK.md` 仅为手册之下的代码组织约定；发生冲突时以手册为准。`docs/STATUS.md`、`docs/QUESTIONS.md`、`docs/CHANGELOG.md` 是待核实的实现声明与记录，不得替代手册。
低成本上线步骤见 **`docs/DEPLOY.md`**；框架阶段发现、需要项目负责人确认的问题见 `docs/QUESTIONS.md`。

## 快速开始（本地）

```bash
# 需要 Node.js 20+（推荐 22）
npm ci                                   # 必须用 npm ci（使用锁文件），见 docs/FRAMEWORK.md §9
cp .env.example apps/web/.env.local      # 填入 dev 项目的 Supabase 三项
npm run dev                              # http://localhost:3000/en
```

数据库（Supabase dev 项目）：

```bash
npx supabase login
npx supabase init                        # 仅首次，生成 supabase/config.toml（不会覆盖 migrations）
npx supabase link --project-ref <dev项目ref>
npx supabase db push                     # 当前基线包含 0001–0010，必须先确认链接的是 dev，不能指向 prod
# 导入测试数据：在 dev 项目 SQL Editor 执行 supabase/seed.sql
SEED_ALLOW=yes node --env-file=apps/web/.env.local apps/web/scripts/seed-users.mjs
npm run db:types -w apps/web             # 生成数据库类型，覆盖 lib/supabase/database.types.ts
```

## 一条命令验收

```bash
npm run verify   # i18n 键一致 → lint → 类型检查 → 单元测试 → 构建 → 构建产物密钥检查
```

## 当前状态（2026-11-29，代码基线 25e3e24）

**不是完整上线产品，也尚未完成 staging 验收。本次修复与预发布只允许 staging，全程不得连接或操作 prod。**

“已实现”只表示代码存在；“已运行”要求具体提交和实际命令结果；“已验收”还要求任务全部标准满足并经项目负责人确认。feat 提交、单测成功和构建成功均不能单独作为业务验收证据。

| 部分 | 已实现 | 已运行 / 未完成 | 已验收 |
| --- | --- | --- | --- |
| T01–T03 | 骨架、0001–0010迁移、39张表RLS、主流程数据库函数 | 历史dev有288断言通过记录；NULL角色和仓库成本旁路待修，数据库CI读取文件失败 | 不能认定全部验收 |
| T04 | 登录、注册、找回与角色守卫（6a24991），不是占位 | 应用代码限流与finance/admin AAL2缺失，7角色真实登录未验收 | 未完成 |
| T05–T07 | 组件预览、国家语言切换、公开图册与产品页（87c65d7、769362d、8843342） | 有编译及单测证据；专项响应式/偏好/接口安全验收仍需补齐 | 未完整验收 |
| T07A | 仅部分数据库函数 | 工厂产品与资料页仍占位 | 未完成 |
| T08 | 定价管理页（ec39780）、自动重算触发器 | 不是占位；完整验收待复验 | 未完整验收 |
| T09 | 购物车、结算与下单（c7681fb），不是占位 | 种子SKU被严格UUID校验拒绝 | 未完成 |
| T10 | 付款账户展示、凭证上传与提交（c3b5742），不是占位 | 可空RPC参数被省略、输入校验与错误映射待修，真实PostgREST未验收 | 未完成 |
| T11 | 财务审核、对账、私有凭证短时链接、邮件处理（ed8f1f6，WIP） | 提醒/重复凭证通知、真实投递、站内信及全链路未完成 | 未完成 |
| T12及后续 | 有部分提前导入的数据库/适配代码 | 仍有21个PagePlaceholder页，E2E仅5个smoke用例；财务报表属第三期 | 不代表任务已完成，本次不提前补做 |

25e3e24 在独立克隆中实际完成：npm ci、lint、typecheck、82条单元测试、277个四语键一致、生产构建、构建产物变量名检查。该构建没有真实环境密钥，不证明真实服务集成可运行。同提交 GitHub web CI 成功，database CI 失败（postgres 读取 supabase-stub.sql 时 Permission denied），不能称所有CI通过。原开发目录的构建缓存安全拦截与代码能否在干净克隆构建是不同问题。

详见 **[docs/STATUS.md](docs/STATUS.md)** 的运行来源、逐任务状态及A01–A19复核证据。任务0只对账文档；后续严格按负责人指定的任务1–6逐项建分支、先测试后实现、运行验收并汇报，等确认后才合并main和继续下一任务。任务7仅在前置确认和staging专用配置齐备后开始；密钥只由负责人填入环境文件和GitHub Secrets，不发到对话。
