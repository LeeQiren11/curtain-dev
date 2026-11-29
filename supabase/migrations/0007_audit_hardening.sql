-- =====================================================================
-- 0007_audit_hardening.sql  审计补挂与来源 IP 修正（手册 0 章规则 5、6.4、8.2、8.3、14.4）
-- 编号说明：手册把 0006 指定给 RLS 策略，因此本文件顺延为 0007。
-- 回退说明：drop trigger 三条；fn_request_ip 恢复为 0001 中的定义。
-- =====================================================================

-- 批次状态每次变更都要写审计（8.3）
create trigger audit_shipment_batches after insert or update or delete on shipment_batches
  for each row execute function fn_audit();

-- 验收结论与备货单—订单对应关系属于状态与审核相关变动（0 章规则 5、8.2）
create trigger audit_warehouse_receipts after insert or update or delete on warehouse_receipts
  for each row execute function fn_audit();
create trigger audit_sub_order_links after insert or update or delete on sub_order_links
  for each row execute function fn_audit();

-- 来源 IP 只信任 Cloudflare 头 cf-connecting-ip（14.4）。
-- 原先回退到 x-forwarded-for，该头可被客户端伪造，审计 IP 不可信。
-- 源站必须只接受 Cloudflare Tunnel 的来源，否则 cf-connecting-ip 同样可伪造（见报告 A1）。
create or replace function public.fn_request_ip() returns inet
language plpgsql stable as $$
declare
  v_headers jsonb;
  v_ip text;
begin
  v_headers := nullif(current_setting('request.headers', true), '')::jsonb;
  v_ip := trim(coalesce(v_headers->>'cf-connecting-ip', ''));
  return nullif(v_ip, '')::inet;
exception when others then
  return null;
end $$;
