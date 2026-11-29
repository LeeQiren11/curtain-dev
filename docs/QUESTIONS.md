# 框架阶段发现的待确认事项

按手册第 0 章与 20.2 的规则：以下问题只在此报告、在代码中留 `TODO(question)`，不自行修改手册。
确认后由项目负责人更新手册，再在对应任务中实现。

| 编号 | 问题 | 涉及位置 | 框架默认处理 |
| --- | --- | --- | --- |
| F1 | 9.4 要求“站内信”，但手册没有定义站内信数据表 | 9.4、T11 | 只实现邮件；站内信待定义表结构后加迁移 |
| F2 | 13.4 要求过滤“仓库围栏内的点”，但 warehouses 表没有经纬度与半径字段 | 6.3、13.4、T14 | `toCustomerTrack()` 已支持围栏参数，当前传空；先靠“出库前的点不展示”保护仓库位置 |
| F3 | orders.consignee（jsonb）的字段清单未逐项列出 | 6.2、T09 | 定为 name、phone、address、city、postal_code、tax_id（`lib/validation/consignee.ts`）；仓库视图不输出 tax_id |
| F4 | quotes.status 的取值、quote_items 的字段未列出 | 6.5、T17 | quote_items 按 order_items 结构建表；quotes.status 暂为自由文本，默认 draft |
| F5 | Chatwoot Webhook 的签名头与算法因版本而异 | 12.3、T17 | 先按 HMAC-SHA256(body) + `x-chatwoot-signature` 实现，部署时按所用版本核对 |
| F6 | DeepSeek 的模型名与接口地址需以开放平台当前文档为准 | 12.4、T17 | `lib/translate/deepseek.ts` 中为常量，接入时核对 |
| F7 | 产品审核与翻译校对页面（T17A）在 11.5 路由表中没有对应路由 | 11.5、T17A | 增加 `/admin/products` |
| F8 | 手册说“全书数据库函数一律以 fn_ 开头”，但手册自身定义的 auth_role、auth_factory_id、recompute_sell_price 没有前缀 | 6、6.1 | 保留手册原名；框架新增的函数一律 fn_ 前缀 |
| F9 | 订单号、备货单号、付款备注码的生成规则（序号是否按日、按国家重置） | 6.2、9.3 | 在 T09 实现 fn_create_order 前确认 |
| F10 | Supabase 付款 Webhook 原生不签名 | 14.4 | 用自定义请求头 x-webhook-secret 携带 PAYMENT_WEBHOOK_SECRET，服务端常量时间比较 |
