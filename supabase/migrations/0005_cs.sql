-- =====================================================================
-- 0005_cs.sql  客服、报价、翻译、渠道配置（手册 6.5、12）
-- 手册 6.5 只列出“关键字段”，这里按列出的字段建表；标注“框架补充”的列为实现所必需的
-- 主键/外键/时间戳，若与业务意图不符请指出（TODO(question)）。
-- exhibitions / exhibition_slots 属第三期，本迁移不建。
-- 回退说明：drop 本文件创建的表（逆序）。
-- =====================================================================

create table leads (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references profiles(id),
  country_code text references countries(code),
  locale text references locales(code),
  source_channel text,                 -- webchat, whatsapp, messenger, zalo, wechat ...
  interest_category text,
  assigned_to uuid references profiles(id),
  status text not null default 'new'
    check (status in ('new','quoted','pending_payment','won','lost')),
  created_at timestamptz not null default now()   -- 框架补充
);

create table quotes (
  id uuid primary key default gen_random_uuid(),
  quote_no text unique not null,
  customer_id uuid references profiles(id),
  lead_id uuid references leads(id),   -- 框架补充：报价关联询盘（12.6）
  created_by uuid not null references profiles(id),
  valid_until date,
  total_usd numeric(14,2) not null default 0,
  status text not null default 'draft', -- TODO(question): 报价单状态取值手册未列出
  share_token text unique not null default encode(gen_random_bytes(24), 'hex'),
  created_at timestamptz not null default now()   -- 框架补充
);

-- 框架补充：报价明细（手册只写了 quotes / quote_items 表名）
create table quote_items (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references quotes(id) on delete cascade,
  sku_id uuid not null references skus(id),
  qty numeric(12,2) not null check (qty > 0),
  unit_price_usd numeric(12,4) not null,
  line_total_usd numeric(14,2) not null
);

alter table orders add constraint orders_quote_fk foreign key (quote_id) references quotes(id);

create table follow_ups (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references leads(id),
  quote_id uuid references quotes(id),
  due_at timestamptz not null,
  assignee uuid references profiles(id),
  done boolean not null default false,
  check (lead_id is not null or quote_id is not null)
);

create table discount_policies (
  id uuid primary key default gen_random_uuid(),
  role user_role not null,
  max_discount_rate numeric(5,4) not null default 0,
  requires_approval_above numeric(5,4)
);

create table chat_links (
  id uuid primary key default gen_random_uuid(),
  chatwoot_conversation_id bigint unique not null,
  customer_id uuid references profiles(id),
  lead_id uuid references leads(id),
  locale text references locales(code),
  country_code text references countries(code),
  created_at timestamptz not null default now()   -- 框架补充
);

create table translation_settings (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('global','country','agent')),
  scope_id text,                       -- 国家代码或客服 profiles.id；global 时为空
  enabled boolean not null default true,
  agent_lang text,
  preview_before_send boolean not null default true, -- 默认“先预览再发”（12.4）
  provider text not null default 'deepseek'
);
create unique index translation_settings_scope_uk on translation_settings (scope, coalesce(scope_id, ''));

create table message_translations (
  id bigserial primary key,
  chatwoot_message_id bigint,
  source_lang text not null,
  target_lang text not null,
  original text not null,
  translated text not null,
  provider text not null,
  cache_key text,                      -- 框架补充：hash(text, from, to)，用于缓存（12.4）
  created_at timestamptz not null default now()
);
create index message_translations_cache_idx on message_translations (cache_key);

create table canned_responses (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  lang text not null references locales(code),
  body text not null,
  unique (code, lang)
);

create table contact_channels (
  id uuid primary key default gen_random_uuid(),
  country_code text not null references countries(code),
  channel text not null check (channel in ('webchat','whatsapp','messenger','zalo','wechat')),
  value text not null,                 -- 链接，或微信二维码图片地址
  enabled boolean not null default true,
  sort int not null default 0
);

alter table leads enable row level security;
alter table quotes enable row level security;
alter table quote_items enable row level security;
alter table follow_ups enable row level security;
alter table discount_policies enable row level security;
alter table chat_links enable row level security;
alter table translation_settings enable row level security;
alter table message_translations enable row level security;
alter table canned_responses enable row level security;
alter table contact_channels enable row level security;
