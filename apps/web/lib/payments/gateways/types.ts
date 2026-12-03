import type { OnlineMethod, ProviderId } from "../catalog";

export type GatewayConfig = {
  provider: ProviderId;
  enabled: boolean;
  mode: "test" | "live";
  methods: OnlineMethod[];
  countries: string[];
  chargeCurrency: "local" | "USD";
  publicConfig: Record<string, string>;
  secrets: Record<string, string>;
  sort: number;
};

export type CheckoutInput = {
  /** payment_gateway_sessions.id，网关回调时据此找回 */
  sessionId: string;
  orderNo: string;
  referenceCode: string;
  kind: string;
  method: OnlineMethod;
  amount: number;
  currency: string;
  description: string;
  returnUrl: string;
  cancelUrl: string;
  notifyUrl: string;
  locale: string;
  customerEmail?: string | null;
};

export type CheckoutResult = { externalId: string; url: string };

export type WebhookEvent =
  | { kind: "succeeded"; sessionId?: string; externalId?: string; amount: number; currency: string; providerRef: string; raw?: unknown }
  | { kind: "failed"; sessionId?: string; externalId?: string; raw?: unknown }
  | { kind: "ignored" };

export type WebhookRequest = { body: string; headers: Headers; path: string };

export interface Gateway {
  id: ProviderId;
  createCheckout(cfg: GatewayConfig, input: CheckoutInput): Promise<CheckoutResult>;
  /** 验签失败抛出 Error("signature_invalid") */
  parseWebhook(cfg: GatewayConfig, req: WebhookRequest): Promise<WebhookEvent>;
  /** 网关要求的成功应答（默认 200 {"ok":true}） */
  ack?(): Response;
}

export class GatewayError extends Error {
  constructor(code: string, readonly detail?: string) {
    super(code);
  }
}
