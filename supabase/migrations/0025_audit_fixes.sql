-- =====================================================================
-- 0025_audit_fixes.sql  网站审计（2026-12-04）后的数据库修补
--
-- 1. 在线支付换方式后的手续费对账：fn_gateway_payment_succeeded 按“实际付款的方式”重算手续费，
--    避免客户在旧支付页付款时，付款单记录的手续费/金额与实际扣款不一致。
-- 2. WhatsApp 验证码全站上限：每小时最多向 60 个不同号码发码（每条模板消息 Meta 都收费），
--    防止被人用脚本批量刷号码；单个号码原有的 60 秒冷却与每小时 5 次不变。
-- 3. 网页客服防刷：chat_conversations 记录访客 IP 的哈希（不存明文 IP），
--    同一 IP 一小时内最多新开 8 个对话（限制在 /api/chat 里执行）。
-- 4. 两个函数补上固定 search_path（Supabase 安全检查提示）。
--
-- 全部可重复执行。回退：重新执行 0021 中 fn_gateway_payment_succeeded、0020 中 fn_whatsapp_otp_issue 的定义；
--   alter table chat_conversations drop column visitor_ip_hash;
-- =====================================================================

-- 1 -------------------------------------------------------------------
create or replace function public.fn_gateway_payment_succeeded(
  p_session_id uuid,
  p_provider_ref text,
  p_amount numeric,
  p_currency text,
  p_result jsonb default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s payment_gateway_sessions%rowtype;
  p payments%rowtype;
  o orders%rowtype;
  v_ok boolean;
  v_new_state payment_state;
  v_snap jsonb;
  f payment_method_fees%rowtype;
  v_base numeric;
  v_fee numeric;
begin
  select * into s from payment_gateway_sessions where id = p_session_id for update;
  if not found then raise exception 'session_not_found'; end if;
  if s.status = 'succeeded' then return jsonb_build_object('ok', true, 'code', 'already_processed'); end if;

  if upper(coalesce(p_currency, '')) <> upper(s.currency) or p_amount is null or abs(p_amount - s.amount) > 0.01 then
    update payment_gateway_sessions set status = 'mismatch', provider_ref = p_provider_ref, completed_at = now(),
      result = jsonb_build_object('amount', p_amount, 'currency', p_currency) || coalesce(p_result, '{}'::jsonb)
    where id = s.id;
    insert into audit_logs (actor, actor_role, action, table_name, record_id, after)
    values (null, null, 'gateway_amount_mismatch', 'payment_gateway_sessions', s.id::text,
            jsonb_build_object('expected', s.amount, 'expected_currency', s.currency, 'paid', p_amount, 'paid_currency', p_currency, 'ref', p_provider_ref));
    return jsonb_build_object('ok', false, 'code', 'amount_mismatch');
  end if;

  select * into p from payments where id = s.payment_id for update;
  select * into o from orders where id = p.order_id for update;

  if p.kind in ('full', 'deposit') then
    v_ok := o.payment_state in ('unpaid', 'first_review');
  else
    v_ok := o.payment_state in ('first_confirmed', 'balance_review');
  end if;
  if o.status = 'cancelled' or p.status not in ('pending', 'rejected', 'partial', 'submitted') or not v_ok then
    -- 已取消或已用其他方式付清：钱已收到，记录下来交财务退款或冲抵
    update payment_gateway_sessions set status = 'late', provider_ref = p_provider_ref, completed_at = now(), result = p_result
    where id = s.id;
    insert into audit_logs (actor, actor_role, action, table_name, record_id, after)
    values (null, null, 'gateway_paid_needs_refund', 'payment_gateway_sessions', s.id::text,
            jsonb_build_object('order_no', o.order_no, 'amount', p_amount, 'currency', p_currency, 'ref', p_provider_ref));
    return jsonb_build_object('ok', false, 'code', 'needs_refund');
  end if;

  -- 0025：客户先开了 A 方式的支付页，又换成 B 方式（或银行转账），最后却在 A 的页面付了款。
  -- 付款单上的手续费此时是按 B 算的，与实际扣款不符：按实际付款方式重算手续费与应付金额。
  if p.method is distinct from s.method and p.actual_amount = 0 then
    select * into f from payment_method_fees where method = s.method;
    if found then
      v_base := p.amount_usd - p.method_fee_usd;
      v_fee := round(v_base * f.fee_percent + f.fee_fixed_usd, 2);
      update payments set method = s.method, method_fee_usd = v_fee,
        amount_usd = v_base + v_fee, amount_local = round((v_base + v_fee) * o.fx_usd_to_local, 2)
      where id = p.id
      returning * into p;
    end if;
  end if;

  update payment_gateway_sessions set status = 'succeeded', provider_ref = p_provider_ref, completed_at = now(), result = p_result
  where id = s.id;

  v_snap := jsonb_build_object('provider', s.provider, 'method', s.method, 'session_id', s.id,
                               'amount', s.amount, 'currency', s.currency, 'ref', p_provider_ref);

  -- 与人工流程相同的两步：先“已提交”，再“已确认”（触发同样的通知与客服审核校验）
  if p.status <> 'submitted' then
    update payments set status = 'submitted', account_id = null, account_snapshot = v_snap,
      paid_amount = p.amount_local - p.actual_amount, paid_at = now(),
      submitted_by = s.created_by, submitted_at = now(), submit_note = 'online:' || s.provider || ':' || s.method,
      reviewed_by = null, reviewed_at = null, reject_reason = null
    where id = p.id;
  end if;
  update payments set status = 'approved', actual_amount = p.amount_local, bank_txn_ref = p_provider_ref,
    method = s.method, reviewed_at = now(),
    account_snapshot = case when p.status = 'submitted' then coalesce(account_snapshot, '{}'::jsonb) || jsonb_build_object('online', v_snap) else account_snapshot end
  where id = p.id;

  if p.kind = 'deposit' then v_new_state := 'first_confirmed'; else v_new_state := 'fully_paid'; end if;
  update orders set payment_state = v_new_state where id = o.id;
  if p.kind in ('full', 'deposit') then
    update orders set status = 'confirmed' where id = o.id;
    perform fn_dispatch_order(o.id);
    update orders set status = 'in_fulfillment' where id = o.id;
  end if;

  return jsonb_build_object('ok', true, 'payment_state', v_new_state);
end $$;
revoke all on function fn_gateway_payment_succeeded(uuid, text, numeric, text, jsonb) from public, anon, authenticated;
grant execute on function fn_gateway_payment_succeeded(uuid, text, numeric, text, jsonb) to service_role;

-- 2 -------------------------------------------------------------------
create or replace function public.fn_whatsapp_otp_issue(p_phone text, p_code_hash text) returns text
language plpgsql security definer set search_path = public as $$
declare r whatsapp_otps;
begin
  select * into r from whatsapp_otps where phone = p_phone for update;
  if not found then
    -- 0025：全站每小时最多向 60 个不同号码发码
    if (select count(*) from whatsapp_otps where last_sent_at > now() - interval '1 hour') >= 60 then
      return 'too_many';
    end if;
    insert into whatsapp_otps (phone, code_hash, expires_at)
    values (p_phone, p_code_hash, now() + interval '10 minutes');
    return 'ok';
  end if;
  if r.last_sent_at > now() - interval '60 seconds' then
    return 'cooldown';
  end if;
  if r.window_started_at > now() - interval '1 hour' and r.sends_in_window >= 5 then
    return 'too_many';
  end if;
  if r.last_sent_at <= now() - interval '1 hour'
     and (select count(*) from whatsapp_otps where last_sent_at > now() - interval '1 hour') >= 60 then
    return 'too_many';
  end if;
  update whatsapp_otps set
    code_hash = p_code_hash,
    expires_at = now() + interval '10 minutes',
    attempts = 0,
    last_sent_at = now(),
    window_started_at = case when r.window_started_at > now() - interval '1 hour' then r.window_started_at else now() end,
    sends_in_window = case when r.window_started_at > now() - interval '1 hour' then r.sends_in_window + 1 else 1 end
  where phone = p_phone;
  return 'ok';
end $$;
revoke execute on function public.fn_whatsapp_otp_issue(text, text) from public, anon, authenticated;
grant execute on function public.fn_whatsapp_otp_issue(text, text) to service_role;
create index if not exists whatsapp_otps_last_sent_idx on whatsapp_otps (last_sent_at);

-- 3 -------------------------------------------------------------------
alter table chat_conversations add column if not exists visitor_ip_hash text;
create index if not exists chat_conversations_ip_created_idx on chat_conversations (visitor_ip_hash, created_at)
  where visitor_ip_hash is not null;

-- 4 -------------------------------------------------------------------
alter function public.fn_audit_logs_immutable() set search_path = public;
alter function public.fn_request_ip() set search_path = public;
