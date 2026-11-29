/**
 * 通知事件清单（9.4、13.3、13.5）。模板按语言各一套，放在 lib/notify/templates/<event>.ts（T11 起逐个实现）。
 * 文案铁律（1.3、8.4）：财务确认之前，任何模板都不得出现“已到账”。
 * TODO(question): 手册要求“站内信”，但未定义站内信数据表；在 T11 前需确认表结构后再加迁移。
 */
export const NOTIFY_EVENTS = [
  "payment_submitted", // → 财务：站内信 + 邮件
  "payment_approved", // → 客户、对应国家客服：站内信 + 邮件 + 聊天提示
  "payment_rejected", // → 客户：附原因与重新提交入口
  "payment_partial", // → 客户：附已确认金额、差额、补缴入口
  "payment_review_overdue", // → admin：邮件，每天最多一次
  "payment_fully_paid", // → 仓库、客服：站内信（可放行）
  "order_cancelled_timeout", // → 客户
  "balance_due", // → 客户：仓库验收合格后提醒付尾款
  "batch_status_changed", // → 相关客户
  "gps_signal_abnormal", // → 仓库、客服
  "inbound_overdue", // → 仓库、客服：超过预计到仓日期未收货
] as const;
export type NotifyEvent = (typeof NOTIFY_EVENTS)[number];
