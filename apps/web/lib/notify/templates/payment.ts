import type { NotifyEvent } from "@/lib/notify/events";

/**
 * 付款通知邮件模板（9.4）。模板按语言各一套，按客户语言选择。
 * 文案铁律（1.3、8.4、9.6 第 4 条）：财务确认之前不得出现「已到账」；
 * partial 不得出现「已到账」。这里所有模板都遵守。
 * 日志与邮件正文均不出现完整凭证地址；正文只给订单号与备注码，凭证由财务端查看。
 */

export type PaymentNotifyContext = {
  orderNo: string;
  referenceCode: string;
  amount: string; // 已格式化，含币种
  currency: string;
  rejectReason?: string;
  confirmedAmount?: string;
  difference?: string;
};

type Locale = "en" | "zh" | "vi" | "id";

const SUBJECT: Record<Locale, Record<NotifyEvent, string>> = {
  en: {
    payment_submitted: "Payment submitted — awaiting your review",
    payment_approved: "Your payment has been confirmed",
    payment_rejected: "Your payment was rejected — please resubmit",
    payment_partial: "Part of your payment has been confirmed",
    payment_review_overdue: "Payment awaiting review",
    payment_fully_paid: "Order fully paid — ready for release",
    order_cancelled_timeout: "Order cancelled — payment expired",
    balance_due: "Balance payment due",
    batch_status_changed: "Shipment status updated",
    gps_signal_abnormal: "GPS signal abnormal",
    inbound_overdue: "Inbound overdue",
  },
  zh: {
    payment_submitted: "客户已提交付款，待您核实",
    payment_approved: "您的付款已确认",
    payment_rejected: "付款被驳回，请重新提交",
    payment_partial: "已确认部分款项",
    payment_review_overdue: "有付款待审核",
    payment_fully_paid: "订单已付清，可放行",
    order_cancelled_timeout: "订单已取消（付款超时）",
    balance_due: "请支付尾款",
    batch_status_changed: "物流状态更新",
    gps_signal_abnormal: "GPS 信号异常",
    inbound_overdue: "入库超时",
  },
  vi: {
    payment_submitted: "Đã gửi thanh toán — chờ bạn xác minh",
    payment_approved: "Khoản thanh toán của bạn đã được xác nhận",
    payment_rejected: "Khoản thanh toán bị từ chối — vui lòng gửi lại",
    payment_partial: "Đã xác nhận một phần khoản thanh toán",
    payment_review_overdue: "Có khoản thanh toán chờ xác minh",
    payment_fully_paid: "Đơn hàng đã thanh toán đủ — sẵn sàng xuất kho",
    order_cancelled_timeout: "Đơn hàng bị hủy — hết hạn thanh toán",
    balance_due: "Đến hạn thanh toán khoản còn lại",
    batch_status_changed: "Trạng thái lô hàng đã cập nhật",
    gps_signal_abnormal: "Tín hiệu GPS bất thường",
    inbound_overdue: "Nhập kho quá hạn",
  },
  id: {
    payment_submitted: "Pembayaran dikirim — menunggu verifikasi Anda",
    payment_approved: "Pembayaran Anda telah dikonfirmasi",
    payment_rejected: "Pembayaran ditolak — mohon kirim ulang",
    payment_partial: "Sebagian pembayaran telah dikonfirmasi",
    payment_review_overdue: "Ada pembayaran menunggu verifikasi",
    payment_fully_paid: "Pesanan lunas — siap dirilis",
    order_cancelled_timeout: "Pesanan dibatalkan — pembayaran kedaluwarsa",
    balance_due: "Pelunasan jatuh tempo",
    batch_status_changed: "Status pengiriman diperbarui",
    gps_signal_abnormal: "Sinyal GPS abnormal",
    inbound_overdue: "Barang masuk terlambat",
  },
};

function body(locale: Locale, event: NotifyEvent, c: PaymentNotifyContext): string {
  const lines: Record<Locale, Record<NotifyEvent, string>> = {
    en: {
      payment_submitted: `Order ${c.orderNo} has submitted a payment.\nReference: ${c.referenceCode}\nAmount: ${c.amount}\nPlease review the proof in the finance console.`,
      payment_approved: `Your payment for order ${c.orderNo} has been confirmed by our finance team.\nReference: ${c.referenceCode}\nAmount: ${c.amount}`,
      payment_rejected: `Your payment for order ${c.orderNo} was rejected.\nReason: ${c.rejectReason ?? ""}\nPlease resubmit with a valid proof.`,
      payment_partial: `Part of your payment for order ${c.orderNo} has been confirmed.\nConfirmed: ${c.confirmedAmount ?? ""}\nRemaining difference: ${c.difference ?? ""}\nPlease pay the difference.`,
      payment_review_overdue: `A payment for order ${c.orderNo} has been awaiting review for too long. Please review it.`,
      payment_fully_paid: `Order ${c.orderNo} is fully paid and ready for release.`,
      order_cancelled_timeout: `Order ${c.orderNo} was cancelled because the first payment was not submitted in time.`,
      balance_due: `The balance for order ${c.orderNo} is now due.\nAmount: ${c.amount}`,
      batch_status_changed: `Shipment status for order ${c.orderNo} has changed.`,
      gps_signal_abnormal: `GPS signal abnormal for order ${c.orderNo}.`,
      inbound_overdue: `Order ${c.orderNo} is overdue for inbound.`,
    },
    zh: {
      payment_submitted: `订单 ${c.orderNo} 已提交付款。\n备注码：${c.referenceCode}\n金额：${c.amount}\n请在财务端核对凭证。`,
      payment_approved: `您订单 ${c.orderNo} 的付款已由财务确认。\n备注码：${c.referenceCode}\n金额：${c.amount}`,
      payment_rejected: `您订单 ${c.orderNo} 的付款被驳回。\n原因：${c.rejectReason ?? ""}\n请重新提交有效凭证。`,
      payment_partial: `您订单 ${c.orderNo} 的部分款项已确认。\n已确认：${c.confirmedAmount ?? ""}\n差额：${c.difference ?? ""}\n请补缴差额。`,
      payment_review_overdue: `订单 ${c.orderNo} 的付款长时间待审核，请及时处理。`,
      payment_fully_paid: `订单 ${c.orderNo} 已付清，可放行。`,
      order_cancelled_timeout: `订单 ${c.orderNo} 因首付款超时未提交已取消。`,
      balance_due: `订单 ${c.orderNo} 的尾款已到缴纳时间。\n金额：${c.amount}`,
      batch_status_changed: `订单 ${c.orderNo} 的物流状态已更新。`,
      gps_signal_abnormal: `订单 ${c.orderNo} 的 GPS 信号异常。`,
      inbound_overdue: `订单 ${c.orderNo} 已超时未入库。`,
    },
    vi: {
      payment_submitted: `Đơn hàng ${c.orderNo} đã gửi thanh toán.\nMã tham chiếu: ${c.referenceCode}\nSố tiền: ${c.amount}\nVui lòng xác minh chứng từ ở trang tài chính.`,
      payment_approved: `Khoản thanh toán cho đơn ${c.orderNo} đã được bộ phận tài chính xác nhận.\nMã tham chiếu: ${c.referenceCode}\nSố tiền: ${c.amount}`,
      payment_rejected: `Khoản thanh toán cho đơn ${c.orderNo} bị từ chối.\nLý do: ${c.rejectReason ?? ""}\nVui lòng gửi lại chứng từ hợp lệ.`,
      payment_partial: `Một phần khoản thanh toán cho đơn ${c.orderNo} đã được xác nhận.\nĐã xác nhận: ${c.confirmedAmount ?? ""}\nChênh lệch: ${c.difference ?? ""}\nVui lòng thanh toán phần còn lại.`,
      payment_review_overdue: `Khoản thanh toán cho đơn ${c.orderNo} đã chờ xác minh quá lâu.`,
      payment_fully_paid: `Đơn ${c.orderNo} đã thanh toán đủ, sẵn sàng xuất kho.`,
      order_cancelled_timeout: `Đơn ${c.orderNo} bị hủy vì chưa gửi thanh toán đúng hạn.`,
      balance_due: `Khoản còn lại của đơn ${c.orderNo} đến hạn thanh toán.\nSố tiền: ${c.amount}`,
      batch_status_changed: `Trạng thái lô hàng của đơn ${c.orderNo} đã thay đổi.`,
      gps_signal_abnormal: `Tín hiệu GPS của đơn ${c.orderNo} bất thường.`,
      inbound_overdue: `Đơn ${c.orderNo} quá hạn nhập kho.`,
    },
    id: {
      payment_submitted: `Pesanan ${c.orderNo} telah mengirim pembayaran.\nKode referensi: ${c.referenceCode}\nJumlah: ${c.amount}\nMohon verifikasi bukti di konsol keuangan.`,
      payment_approved: `Pembayaran untuk pesanan ${c.orderNo} telah dikonfirmasi tim keuangan.\nKode referensi: ${c.referenceCode}\nJumlah: ${c.amount}`,
      payment_rejected: `Pembayaran untuk pesanan ${c.orderNo} ditolak.\nAlasan: ${c.rejectReason ?? ""}\nMohon kirim ulang bukti yang valid.`,
      payment_partial: `Sebagian pembayaran untuk pesanan ${c.orderNo} telah dikonfirmasi.\nTerkonfirmasi: ${c.confirmedAmount ?? ""}\nSelisih: ${c.difference ?? ""}\nMohon bayar selisihnya.`,
      payment_review_overdue: `Pembayaran untuk pesanan ${c.orderNo} sudah terlalu lama menunggu verifikasi.`,
      payment_fully_paid: `Pesanan ${c.orderNo} lunas, siap dirilis.`,
      order_cancelled_timeout: `Pesanan ${c.orderNo} dibatalkan karena pembayaran pertama tidak dikirim tepat waktu.`,
      balance_due: `Pelunasan pesanan ${c.orderNo} jatuh tempo.\nJumlah: ${c.amount}`,
      batch_status_changed: `Status pengiriman pesanan ${c.orderNo} berubah.`,
      gps_signal_abnormal: `Sinyal GPS pesanan ${c.orderNo} abnormal.`,
      inbound_overdue: `Pesanan ${c.orderNo} terlambat masuk gudang.`,
    },
  };
  return lines[locale][event];
}

export function paymentEmail(
  event: NotifyEvent,
  locale: string,
  c: PaymentNotifyContext,
): { subject: string; text: string } {
  const l: Locale = locale === "vi" ? "vi" : locale === "id" ? "id" : locale === "zh" ? "zh" : "en";
  return { subject: SUBJECT[l][event], text: body(l, event, c) };
}
