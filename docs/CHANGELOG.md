# 变更记录

| 版本 | 日期 | 内容 |
| --- | --- | --- |
| 框架 0.1 | 2026-11-27 | 按手册 V1.1 建立框架：T01 骨架完成；T02 迁移 0001–0005 与种子数据；部署基础设施（Docker、Cloudflare Tunnel、Chatwoot、定时任务、备份脚本）；CI 与镜像构建工作流；docs/FRAMEWORK.md、docs/DEPLOY.md、docs/QUESTIONS.md |
| 框架 0.2 | 2026-11-28 | 代码核对后的修正：新增 0006 RLS 策略（T03 的策略部分，覆盖手册 16.1 矩阵）与 0007 审计补挂；来源 IP 只信任 cf-connecting-ip；侧栏嵌入改用 CSP frame-ancestors；Chatwoot 路由解析失败返回 400；新增 supabase/scripts/verify-local.sh 与 010_rls_matrix.test.sql（61 条断言）；CI 增加数据库验证任务。尚未完成：fn_* 业务函数（B1）、T03 中 profiles 更新策略的字段白名单、登录注册限流（A4）、GPS 生产环境 mock 防护（A2）。 |
| 框架 0.3 | 2026-11-28 | 对照手册 V1.1 的第二轮核对修正：新增 0010_review_fixes.sql（profiles 字段白名单、客服字段不可自改、fn_setting_numeric 收回权限、尾款单在定金确认后可见、收款账户按角色限定、工厂可读送货仓库、财务读取范围、客户轨迹仅显示出库后的点、凭证必须已在 Storage 且哈希一致、产品译文标记待校对、拼货只累计合格验收、订单发运条件补全、缺出厂价拆单报错、加价与汇率变更自动重算售价）；翻译每日上限与 message_translations 缓存（A5）；生产环境启动时校验 APP_BASE_URL、GPS_PROVIDER、TRANSLATE_DAILY_LIMIT（A2、A5、A7，instrumentation.ts）；付款提醒统一为每 30 分钟（A6）；新增 040_review_fixes.test.sql（37 条断言）与翻译、环境校验单元测试。尚未完成：fn_* 的 GPS 贴片登记与解绑、质检不合格后的退回函数、自动完成订单、仓库围栏字段（F2）、登录注册限流（A4，随 T04）。 |
| 2026-12-03 | 2026-12-03 | 修复结算页崩溃与加价率保存；迁移 0019：电子图册、工厂结算付款登记（T23 提前）、报表（第三期提前）、批次/GPS 补全（T14）、报价单（T17）；页面：工厂备货详情、出货批次、工厂结算、报表、电子图册、报价单、代客下单、收件箱客户侧栏与翻译后发送。手册修订见 docs/HANDBOOK-REVISIONS.md |
