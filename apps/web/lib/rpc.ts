import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * 业务状态变更的唯一入口（手册第 5 章第 4 条、9.2）。
 * 订单、付款、备货单只能通过下列 fn_* 数据库函数修改；前端/接口不得直接 update 这三张表。
 * 新增函数时：先在迁移里建函数，再把名字加到这里（名字以手册为准，不得自造）。
 */
export const RPC = [
  // 订单与付款（6.2、8.1、9.2）
  "fn_create_order",
  "fn_submit_payment",
  "fn_review_payment",
  "fn_cancel_order",
  // 客服审核订单并生成收款信息（2026-12-02 负责人新增流程，0016）
  "fn_cs_review_order",
  // 网页实时对话（2026-12-03 负责人新增，0017）
  "fn_chat_agent_send",
  "fn_chat_agent_update",
  // 在线支付、税费、手续费（2026-12-03 负责人新增，0021）
  "fn_payment_start",
  "fn_admin_save_gateway",
  "fn_admin_gateway_secret_keys",
  "fn_gateway_payment_succeeded", // 只给 service_role（网关回调）
  // fn_dispatch_order 只在 fn_review_payment 内部调用，不对任何客户端角色开放，因此不在白名单内
  "fn_expire_unpaid_orders", // 定时任务以 service_role 调用（9.3 第 6 条）
  "fn_fx_record_rates", // 每日汇率，定时任务以 service_role 调用（2026-12-03 负责人新增，0023）
  // 工厂（8.2、7.4）
  "fn_factory_accept",
  "fn_factory_start",
  "fn_factory_ship",
  "fn_factory_submit_product",
  "fn_factory_submit_profile",
  // 仓库（8.2）
  "fn_wh_receive",
  "fn_wh_release",
  "fn_wh_add_to_batch",
  "fn_wh_bind_gps",
  // 管理员审核（7.4）
  "fn_admin_publish_product",
  "fn_admin_review_profile",
  // 仓库批次与报关（8.3、13.2、13.6）
  "fn_wh_create_batch",
  "fn_wh_customs_event",
  "fn_wh_advance_batch",
  // 2026-12-03 补齐占位页（0019）：电子图册、工厂结算、报表、批次、报价
  "fn_submit_album",
  "fn_admin_review_album",
  "fn_factory_delete_album",
  "fn_fin_mark_settlements_paid",
  "fn_fin_report",
  "fn_wh_register_gps_tags",
  "fn_wh_unbind_gps",
  "fn_wh_update_batch",
  "fn_wh_add_customs_doc",
  "fn_factory_add_shipping_photos",
  "fn_cs_find_customers",
  "fn_cs_create_quote",
  "fn_cs_cancel_quote",
  "fn_quote_by_token",
  "fn_quote_accept",
  "fn_customer_confirm_received",
  "fn_auto_complete_orders",
  "fn_factory_rework",
  "fn_overdue_payment_reviews",
  // 工具
  "auth_role",
  "auth_factory_id",
] as const;
export type RpcName = (typeof RPC)[number];

/**
 * 数据库函数抛错约定：raise exception '<error_code>: <可选说明>'。
 * 这里把 error_code 取出，页面用 i18n 键 errors.<error_code> 展示，不把数据库原文透给用户。
 */
export type RpcResult<T> = { ok: true; data: T } | { ok: false; code: string };

export async function callRpc<T = unknown>(
  client: SupabaseClient,
  name: RpcName,
  args: Record<string, unknown> = {},
): Promise<RpcResult<T>> {
  const { data, error } = await client.rpc(name, args);
  if (error) return { ok: false, code: parseErrorCode(error.message) };
  return { ok: true, data: data as T };
}

export function parseErrorCode(message: string | undefined): string {
  const m = /^([a-z][a-z0-9_]*)(?::|$)/.exec((message ?? "").trim());
  return m?.[1] ?? "unknown_error";
}
