# 开发手册 V1.1 修订说明（2026-12-03）

负责人 2026-12-03 要求“完善网站让各个功能正常，对齐手册，可修订手册”。以下是本轮对手册的修订与补充，实现见迁移 0018、0019 与对应页面。手册正文（docx）未改动，以本文件为准，下次出 V1.2 时合并。

## 1. 任务顺序调整

| 原计划 | 修订 | 原因 |
| --- | --- | --- |
| T23 工厂结算付款登记（第二期） | 提前到第一期完成 | 负责人要求；验收合格后已自动生成应付，缺付款登记无法闭环 |
| 第三期 报表 | 提前完成（按国家、工厂、月份的销售、收款、毛利，客服绩效） | 负责人要求 |
| T13 finance/settlements 只读 | 与 T23 合并为一个页面：待付款 / 已付款 / 全部，按工厂汇总，批量登记付款 | 避免同一页面做两次 |

## 2. 新增功能：电子图册（新增，原手册无）

- 工厂后台“电子图册”：上传 PDF（单个最大 30MB）或一组图片，浏览器内逐页渲染成 JPEG（最长边 1600px），自动生成翻页图册。
- 工厂提交后状态为“待审核”，管理员在“图册审核”发布、驳回或下架；管理员上传直接发布。
- 前台“样本/厂家”页按分类（窗帘、窗纱、沙发布、其他）展示已发布图册；图册页桌面双页翻书、手机单页滑动，可全屏、可下载原 PDF。
- 存储：公开桶 `catalog-albums`（jpeg/png/webp/pdf，30MB）；表 `catalog_albums`，视图 `v_public_albums`（不含工厂内部字段）。
- 函数：`fn_submit_album`、`fn_admin_review_album`、`fn_factory_delete_album`、`fn_album_url_ok`（只接受本桶链接）。

## 3. 工厂结算（11.4，T13/T23）

- `settlements` 增加 `created_at`、`paid_amount_cny`、`paid_ref`（银行流水号）、`paid_note`、`paid_by`。
- 视图 `v_fin_settlements`：仅财务、管理员可读。
- `fn_fin_mark_settlements_paid(p_ids, p_paid_at, p_ref, p_note, p_amount_cny)`：批量登记；实付金额只能在单条时填写；付款日期不能晚于今天；已付的不能重复登记。

## 4. 报表（第三期）

- `fn_fin_report(p_from, p_to)`，最长两年。销售额按下单金额（美元，不含取消）；成本 = 出厂价人民币 ÷ 当前汇率；毛利 = 销售额 − 成本；收款按财务确认到账。
- 客服绩效：对话数、平均首次回复分钟数、审核订单、代客下单、报价数、报价成交数。

## 5. 出货批次与 GPS（T14）

- 页面：批次列表（新建、在仓分单放行、GPS 标签入库）与批次详情（装入分单、逐包绑定 GPS 附照片、解绑、推进状态、清关节点、报关资料上传）。
- 新函数：`fn_wh_register_gps_tags`、`fn_wh_unbind_gps`、`fn_wh_update_batch`、`fn_wh_add_customs_doc`；视图 `v_warehouse_parcels`。
- 工厂发货可附出货照片：`sub_orders.shipping_photos`、`fn_factory_add_shipping_photos`。

## 6. 客服工具（T17）——对手册 12.4–12.6 的调整

- **站内对话替代 Chatwoot 作为主要客服台**：现有网站在线聊天（访客机器人 + 人工接管）已在用，T17 的侧栏、报价、代客下单都接在站内收件箱 `/cs/inbox`。`/cs/sidebar?token=` 保留，可被外部客服工具 iframe 嵌入（签名令牌含会话号，只读）。
- **客户资料侧栏**：收件箱右侧显示已登录访客的客户资料、最近订单与报价，并可一键“新建报价 / 代客下单”。不含出厂价、加价率（12.7）。
- **翻译**：访客消息可一键翻译成客服界面语言（标注“机器翻译”）；回复框“预览译文”，客服确认后才替换输入内容，再由客服发送（先预览、后发送）。
  - 供应商：配置 `DEEPSEEK_API_KEY` 时用 DeepSeek；未配置时默认用 Cloudflare Workers AI（免费额度，无需密钥）。可用 `TRANSLATE_PROVIDER=deepseek|workers-ai` 指定。
  - 每日上限：`TRANSLATE_DAILY_LIMIT`；使用 Workers AI 且未设置时默认每天 300 次实际调用（缓存命中不计）。
- **报价单（12.6）**：客服选产品（单价取系统售价，不能改价）、可不指定客户，生成报价号 `QT年月日-序号`与分享链接 `/{语言}/quote/{令牌}`，有效期 1–60 天。客户打开链接查看，点“按此报价下单”后购物车被替换并进入结算；下单成功后报价自动标为“已成交”并关联订单。
  - 函数：`fn_cs_find_customers`、`fn_cs_create_quote`、`fn_cs_cancel_quote`、`fn_quote_by_token`（匿名可读，仅公开字段）、`fn_quote_accept`。
  - 报价状态：`draft / sent / accepted / expired / cancelled`。
- **代客下单**：客服为本人负责国家的已注册客户下单，走同一个 `fn_create_order`（带 `p_customer_id`），金额由数据库计算，下单后进入客服审核。

## 7. 订单收尾、返工与定时任务（迁移 0022）

- **确认收货与自动完成（8.3、T15）**：订单送达时记录 `orders.delivered_at`；客户在订单页“确认收货”（`fn_customer_confirm_received`），或送达满 `auto_complete_days`（默认 7 天）由定时任务自动完成（`fn_auto_complete_orders`）。订单完成后，关联订单都已完成的分单置为 `closed`。
- **质检不合格返工（T12）**：工厂在备货单详情看到仓库意见，点“返工重做”回到生产中（`fn_factory_rework`），再重新登记发货。
- **客户包裹位置（T15、13.4）**：订单页列出包裹与最新 GPS 位置（出库之后的点，OpenStreetMap 链接），不引入地图库。
- **工厂对账页**：`/factory/settlements`，工厂只看本厂应付与已付。
- **定时任务**：手册原设计为服务器 crontab / Vercel Cron。现站点运行在 Cloudflare Worker，改为 Worker 自带的 Cron Trigger（每 30 分钟），在 Worker 内部调用 `/api/cron/payment-reminders`：付款超时取消、送达自动完成、凭证超时未审邮件提醒管理员（`fn_overdue_payment_reviews`，每天最多一次，需配置邮件）。内部调用的令牌由服务端密钥按小时派生，不需另设 CRON_SECRET。GPS 同步要等接入真实 GPS 供应商（T21）后再加入，mock 供应商不在正式站运行。

## 8. 已修复的问题（同日）

- 结算页“This page couldn't load”：购物车读取每次返回新数组导致无限重渲染，已改为缓存快照。
- 加价率无法保存（ON CONFLICT 报错）：改为按范围查找后更新或新增。

## 9. 客户本币显示与每日汇率（2026-12-03 负责人新增，迁移 0023）

- **后台仍以 USD 为标准**；客户在购物车、结算、付款、报价单上看到本国货币（VND、IDR、THB、MYR…），换算口径与数据库一致：round(USD × 汇率, 2)。
- **每日汇率**：Worker 定时任务每 30 分钟调用 `/api/cron/fx-rates`，数据库保证每个币种约 20 小时才写一条（实际每天一次）。数据源 ExchangeRate-API 开放接口（免费、无需密钥，页面注明来源），备用 fawazahmed0/exchange-api。只和 72 小时内的自动汇率比对，相差超过 15% 的暂不采用并记审计日志；上一条是手填或测试值、或已超过 72 小时的，直接采用数据源汇率（0024），不需要人工录入。CNY 不自动更新（决定 SKU 的 USD 售价）。
- **汇率锁定**：订单下单时锁定（原有，9.3）；报价单生成时锁定（`quotes.currency / fx_usd_to_local`）；客户按报价下单且尚未付款时，订单改用报价单的汇率。
- **在线支付**：Antom 默认改为按客户本币扣款（Antom 以 USD 结算给商户），实际扣款 = 页面显示的本币金额；若某网关在后台设为按 USD 扣款，付款页会写明美元扣款金额。
