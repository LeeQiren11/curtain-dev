-- =====================================================================
-- seed.sql  测试数据（T02）。只用于 dev / staging，绝不导入 prod。
-- 测试账号不在这里建（需要走 Auth 接口），见 apps/web/scripts/seed-users.mjs。
-- 标注 Q3 / Q4 / Q9 的数据为占位，上线前由财务、仓库负责人替换（第 17 章）。
-- =====================================================================

insert into locales (code, name, enabled, fallback) values
  ('en', 'English', true, null),
  ('zh', '中文', true, 'en'),
  ('vi', 'Tiếng Việt', true, 'en'),
  ('id', 'Bahasa Indonesia', true, 'en')
on conflict (code) do nothing;

-- 7.1：VN、ID 开；TH、MY 预留关闭
insert into countries (code, name, enabled, default_locale, locales_allowed, currency, timezone, sort) values
  ('VN', '{"en":"Vietnam","zh":"越南","vi":"Việt Nam","id":"Vietnam"}', true,  'vi', '{vi,en,zh}', 'VND', 'Asia/Ho_Chi_Minh', 1),
  ('ID', '{"en":"Indonesia","zh":"印度尼西亚","vi":"Indonesia","id":"Indonesia"}', true, 'id', '{id,en,zh}', 'IDR', 'Asia/Jakarta', 2),
  ('TH', '{"en":"Thailand","zh":"泰国","vi":"Thái Lan","id":"Thailand"}', false, 'en', '{en,zh}', 'THB', 'Asia/Bangkok', 3),
  ('MY', '{"en":"Malaysia","zh":"马来西亚","vi":"Malaysia","id":"Malaysia"}', false, 'en', '{en,zh}', 'MYR', 'Asia/Kuala_Lumpur', 4)
on conflict (code) do nothing;

-- 6.6：系统配置默认值
insert into app_settings (key, value, description) values
  ('payment_expire_hours',       '72',    '首付款单提交凭证的时限（小时，从下单起算），超时订单自动取消'),
  ('payment_variance_threshold', '0.01',  '实收与应付的差额占应付的比例，超过则必须 admin 二次确认'),
  ('auto_complete_days',         '7',     '订单送达后客户无异议自动完成的天数'),
  ('review_reminder_hours',      '24',    '凭证提交后未审核，提醒 admin 的时限（小时）'),
  ('allow_machine_translation',  'false', '前台是否显示未校对的机器翻译')
on conflict (key) do nothing;

-- 全局默认加价率 12%（1.4）
insert into pricing_rules (factory_id, category, markup_rate) values (null, null, 0.12)
on conflict do nothing;

-- Q4：汇率占位（1 USD = rate × quote），管理员每日手工更新
insert into fx_rates (quote, rate) values ('CNY', 7.100000), ('VND', 25000.000000), ('IDR', 16000.000000);

-- Q9：仓库占位
insert into warehouses (id, code, name, address, contact) values
  ('00000000-0000-0000-0000-00000000a001', 'WH-01', '测试仓库（占位）', 'TODO(question) Q9 仓库地址', null)
on conflict (id) do nothing;

-- 测试厂家（seed-users.mjs 中的工厂账号绑定到这里）
insert into factories (id, code, name, intro, is_public) values
  ('00000000-0000-0000-0000-00000000f001', 'F-0001',
   '{"zh":"测试面料厂","en":"Test Fabric Mill"}', '{"zh":"测试数据","en":"Test data"}', true)
on conflict (id) do nothing;
insert into factory_private (factory_id, contact_name, phone, address) values
  ('00000000-0000-0000-0000-00000000f001', '测试联系人', '000', '测试地址（私密，不得出现在任何公开接口）')
on conflict (factory_id) do nothing;

-- 测试产品与 SKU：一个已发布，一个草稿（用于验证公开视图只出现已发布的）
insert into products (id, factory_id, category, name, status) values
  ('00000000-0000-0000-0000-0000000b0001', '00000000-0000-0000-0000-00000000f001', 'curtain',
   '{"zh":"遮光布","en":"Blackout fabric","vi":"Vải cản sáng","id":"Kain blackout"}', 'published'),
  ('00000000-0000-0000-0000-0000000b0002', '00000000-0000-0000-0000-00000000f001', 'sheer',
   '{"zh":"纱帘（草稿）"}', 'draft')
on conflict (id) do nothing;
insert into skus (id, product_id, sku_code, width_cm, weight_gsm, unit, moq, lead_time_days) values
  ('00000000-0000-0000-0000-0000000c0001', '00000000-0000-0000-0000-0000000b0001', 'BO-280-GR', 280, 300, 'meter', 50, 15),
  ('00000000-0000-0000-0000-0000000c0002', '00000000-0000-0000-0000-0000000b0002', 'SH-300-WH', 300, 80, 'meter', 100, 10)
on conflict (id) do nothing;
insert into sku_costs (sku_id, factory_price_cny) values
  ('00000000-0000-0000-0000-0000000c0001', 35.5000),
  ('00000000-0000-0000-0000-0000000c0002', 12.0000)
on conflict (sku_id) do nothing;
select recompute_sell_price('00000000-0000-0000-0000-0000000c0001');
select recompute_sell_price('00000000-0000-0000-0000-0000000c0002');

-- Q3：收款账户占位（上线前由财务替换）
insert into payment_accounts (country_code, type, label, account_name, account_no, currency, details) values
  ('VN', 'bank', '{"en":"Bank transfer (placeholder)","vi":"Chuyển khoản (tạm)","zh":"银行转账（占位）"}', 'PLACEHOLDER', '000000000', 'VND', '{"bank":"TODO Q3"}'),
  ('ID', 'bank', '{"en":"Bank transfer (placeholder)","id":"Transfer bank (sementara)","zh":"银行转账（占位）"}', 'PLACEHOLDER', '000000000', 'IDR', '{"bank":"TODO Q3"}');

-- Q6/Q7：联系渠道占位（10.7：越南突出 Zalo，印尼突出 WhatsApp）
insert into contact_channels (country_code, channel, value, sort) values
  ('VN', 'zalo',      'https://zalo.me/TODO', 1),
  ('VN', 'whatsapp',  'https://wa.me/TODO',   2),
  ('VN', 'messenger', 'https://m.me/TODO',    3),
  ('VN', 'wechat',    'TODO-wechat-qr.png',   4),
  ('ID', 'whatsapp',  'https://wa.me/TODO',   1),
  ('ID', 'messenger', 'https://m.me/TODO',    2),
  ('ID', 'wechat',    'TODO-wechat-qr.png',   3);

insert into translation_settings (scope, scope_id, enabled, preview_before_send, provider)
values ('global', null, true, true, 'deepseek') on conflict do nothing;
