import type { CatalogDatabase } from "./catalog";
import type { CreateOrderInput } from "@/lib/validation/order";

export async function listCheckoutMarkets(db: CatalogDatabase) {
  const { results } = await db.prepare(`
    SELECT code.country_code AS code, code.currency
    FROM sites_market_rates code
    WHERE enabled = 1 AND rate_date = date('now')
      AND EXISTS (SELECT 1 FROM sites_collection_accounts a WHERE a.country_code = code.country_code AND a.enabled = 1)
    ORDER BY country_code
  `).all<{ code: string; currency: string }>();
  return results;
}

export async function createSitesOrder(
  db: CatalogDatabase,
  customerId: string,
  requestId: string,
  input: CreateOrderInput,
) {
  if (input.customer_id || !requestId) return null;
  const cart = input.cart.map((item) => ({ sku_id: item.sku_id, qty: Math.round(item.qty * 100) }));
  if (input.cart.some((item, index) => {
    const scaled = cart[index]?.qty ?? 0;
    return scaled < 1 || Math.abs(item.qty * 100 - scaled) > 0.000001;
  })) return null;
  // A single statement snapshots published prices and the current market rate, so
  // concurrent catalog edits cannot split the order and its payment schedule.
  const id = crypto.randomUUID();
  return db.prepare(`
    WITH demand AS (
      SELECT json_extract(value, '$.sku_id') AS sku_id, sum(json_extract(value, '$.qty')) AS qty
      FROM json_each(?) GROUP BY 1
    ),
    eligible AS (
      SELECT s.id, s.sku_code, s.product_name, d.qty, raw.sell_price_cents AS price, f.id AS factory_id
      FROM demand d
      JOIN sites_public_skus s ON s.id = d.sku_id AND d.qty >= s.moq * 100 AND d.qty <= 100000000
      JOIN sites_skus raw ON raw.id = s.id AND raw.sell_price_cents <= 9000000000
      JOIN sites_factories f ON f.code = s.factory_code
    ),
    priced AS (
      SELECT sum((qty * price + 50) / 100) AS usd_cents, count(*) AS line_count,
        json_group_array(json_object('sku_id',id,'sku_code',sku_code,'factory_id',factory_id,'name',json(product_name),
          'qty',qty / 100.0,'unit_price_cents',price)) AS items
      FROM eligible
    )
    INSERT INTO sites_orders (
      id, customer_id, request_id, country_code, currency, units_per_usd,
      rate_date, plan, consignee, items, total_usd_cents, total_local
    )
    SELECT ?, ?, ?, m.country_code, m.currency, m.units_per_usd, m.rate_date,
      ?, ?, p.items, p.usd_cents, (p.usd_cents * m.units_per_usd + 50) / 100
    FROM priced p CROSS JOIN sites_market_rates m
    WHERE m.country_code = ? AND m.enabled = 1 AND m.rate_date = date('now')
      AND EXISTS (SELECT 1 FROM sites_collection_accounts c WHERE c.country_code = m.country_code AND c.enabled = 1)
      AND p.line_count > 0 AND p.line_count = (SELECT count(*) FROM demand)
      AND p.usd_cents BETWEEN 1 AND 9000000000
      AND (p.usd_cents * m.units_per_usd + 50) / 100 >= 2
      AND EXISTS (
        SELECT 1 FROM sites_accounts WHERE user_id = ? AND role = 'customer' AND is_active = 1
      )
    ON CONFLICT (customer_id,request_id) DO NOTHING
    RETURNING id
  `).bind(JSON.stringify(cart), id, customerId, requestId, input.plan,
    JSON.stringify(input.consignee), input.country, customerId).first<{ id: string }>()
    .then(async (created) => created ?? db.prepare(`
      SELECT o.id FROM sites_orders o JOIN sites_accounts a ON a.user_id = o.customer_id
      WHERE o.customer_id = ? AND o.request_id = ? AND a.role = 'customer' AND a.is_active = 1
    `).bind(customerId, requestId).first<{ id: string }>());
}

export type CustomerOrder = {
  id: string;
  country_code: string;
  currency: string;
  total_local: number;
  plan: CreateOrderInput["plan"];
  payment_state: string;
  created_at: string;
};

export async function listCustomerOrders(db: CatalogDatabase, customerId: string, page = 1) {
  const pageSize = 25;
  const { results } = await db.prepare(`
    SELECT o.id, o.country_code, o.currency, o.total_local, o.plan, o.payment_state, o.created_at
    FROM sites_orders o JOIN sites_accounts a ON a.user_id = o.customer_id
    WHERE o.customer_id = ? AND a.role = 'customer' AND a.is_active = 1
    ORDER BY o.created_at DESC, o.id LIMIT ? OFFSET ?
  `).bind(customerId, pageSize + 1, (page - 1) * pageSize).all<CustomerOrder>();
  return { orders: results.slice(0, pageSize), hasNext: results.length > pageSize };
}

export async function getCustomerOrder(db: CatalogDatabase, customerId: string, orderId: string) {
  const order = await db.prepare(`
    SELECT o.id, o.country_code, o.currency, o.total_local, o.plan, o.payment_state, o.created_at, o.items
    FROM sites_orders o JOIN sites_accounts a ON a.user_id = o.customer_id
    WHERE o.customer_id = ? AND o.id = ? AND a.role = 'customer' AND a.is_active = 1
  `).bind(customerId, orderId).first<CustomerOrder & { items: string }>();
  if (!order) return null;
  const { results: payments } = await db.prepare(`
    SELECT p.id, p.kind, p.due_amount, p.state
    FROM sites_payments p JOIN sites_orders o ON o.id = p.order_id
    JOIN sites_accounts a ON a.user_id = o.customer_id
    WHERE o.id = ? AND o.customer_id = ? AND a.role = 'customer' AND a.is_active = 1
      AND (p.kind <> 'balance' OR o.payment_state IN ('first_confirmed','balance_review','fully_paid'))
    ORDER BY p.id
  `).bind(orderId, customerId).all<{
    id: string; kind: "full" | "deposit" | "balance"; due_amount: number;
    state: "pending" | "submitted" | "partial" | "approved" | "rejected";
  }>();
  const { results: accounts } = await db.prepare(`
    SELECT id, label, account_name, account_no FROM sites_collection_accounts
    WHERE country_code = ? AND enabled = 1 ORDER BY label, id
  `).bind(order.country_code).all<{ id: string; label: string; account_name: string; account_no: string }>();
  return { order, payments, accounts };
}
