# 窗帘软装共享选材平台

开发与部署的唯一依据是 `docs/窗帘软装共享选材平台_开发手册_V1_1_最终版.docx`（下称“手册”）。
在手册之上，本仓库的代码组织、命名与扩展方式以 **`docs/FRAMEWORK.md`** 为准，后续所有任务都必须在该框架内续写。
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
npx supabase db push                     # 执行 supabase/migrations/0001–0005
# 导入测试数据：在 dev 项目 SQL Editor 执行 supabase/seed.sql
SEED_ALLOW=yes node --env-file=apps/web/.env.local apps/web/scripts/seed-users.mjs
npm run db:types -w apps/web             # 生成数据库类型，覆盖 lib/supabase/database.types.ts
```

## 一条命令验收

```bash
npm run verify   # i18n 键一致 → lint → 类型检查 → 单元测试 → 构建 → 构建产物密钥检查
```

## 框架状态

| 部分 | 状态 |
| --- | --- |
| T01 项目骨架 | 已完成：四种语言路由、全部页面路由占位、角色守卫、设计系统组件、适配层 |
| T02 数据库结构 | 0001–0005 迁移与种子数据已写好（语法已校验），需在 dev 项目执行并验收 |
| T03 及以后 | 按手册第 15 章顺序逐个任务实现，每个任务的落点见 `docs/FRAMEWORK.md` §7 |
