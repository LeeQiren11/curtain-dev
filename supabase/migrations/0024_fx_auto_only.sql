-- =====================================================================
-- 0024_fx_auto_only.sql  汇率完全自动：不需要任何人手动录入
--
-- 0023 的保护规则是“与上一条相差超过 15% 拒收”，上一条若是早先手填/测试的旧值（如 IDR 16000），
-- 真实汇率永远进不来。改为：只和最近 72 小时内的自动汇率比对；
--   - 上一条是手动录入（含种子数据）→ 直接采用数据源汇率；
--   - 上一条是自动汇率但已超过 72 小时 → 直接采用（汇率确实大幅变化时，最多被拦 3 天）；
--   - 上一条是 72 小时内的自动汇率且相差超过 15% → 拒收并记审计日志（防数据源异常），下次再试。
-- 回退：重新执行 0023 中 fn_fx_record_rates 的定义。
-- =====================================================================

create or replace function public.fn_fx_record_rates(p_rates jsonb, p_source text, p_min_hours numeric default 20)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_cur text;
  v_rate numeric;
  v_prev fx_rates%rowtype;
  v_ins text[] := '{}';
  v_skip text[] := '{}';
  v_rej text[] := '{}';
begin
  if p_rates is null or jsonb_typeof(p_rates) <> 'object' then raise exception 'invalid_input'; end if;
  for v_cur in select distinct currency from countries where enabled and currency not in ('USD', 'CNY') loop
    if not (p_rates ? v_cur) or jsonb_typeof(p_rates->v_cur) <> 'number' then
      v_skip := v_skip || v_cur;
      continue;
    end if;
    v_rate := round((p_rates->>v_cur)::numeric, 6);
    if v_rate <= 0 then v_rej := v_rej || v_cur; continue; end if;
    select * into v_prev from fx_rates where quote = v_cur order by effective_at desc limit 1;
    if found and v_prev.effective_at > now() - make_interval(secs => p_min_hours * 3600) then
      v_skip := v_skip || v_cur;
      continue;
    end if;
    -- 只拿“最近 72 小时内的自动汇率”做比对：旧的手填/测试值不拦，汇率真的大幅变动 3 天后也会自动采用
    if found and v_prev.source <> 'manual' and v_prev.effective_at > now() - interval '72 hours'
       and abs(v_rate / v_prev.rate - 1) > 0.15 then
      v_rej := v_rej || v_cur;
      insert into audit_logs (actor, actor_role, action, table_name, record_id, after)
      values (null, null, 'fx_rate_rejected', 'fx_rates', v_cur,
              jsonb_build_object('previous', v_prev.rate, 'fetched', v_rate, 'source', p_source));
      continue;
    end if;
    insert into fx_rates (quote, rate, source) values (v_cur, v_rate, coalesce(nullif(trim(p_source), ''), 'auto'));
    v_ins := v_ins || v_cur;
  end loop;
  return jsonb_build_object('inserted', to_jsonb(v_ins), 'skipped', to_jsonb(v_skip), 'rejected', to_jsonb(v_rej));
end $$;
revoke all on function fn_fx_record_rates(jsonb, text, numeric) from public, anon, authenticated;
grant execute on function fn_fx_record_rates(jsonb, text, numeric) to service_role;
