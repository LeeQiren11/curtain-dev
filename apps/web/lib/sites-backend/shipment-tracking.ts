import type { CatalogDatabase } from "./catalog";

export async function listCustomerShipmentMilestones(
  db: CatalogDatabase,
  customerId: string,
  orderId: string,
) {
  const { results } = await db.prepare(`
    SELECT b.batch_no, p.label_no, e.status, e.created_at
    FROM sites_orders o
    JOIN sites_accounts a ON a.user_id = o.customer_id
    JOIN sites_dispatches d ON d.order_id = o.id
    JOIN sites_shipment_parcels p ON p.dispatch_id = d.id
    JOIN sites_shipment_batches b ON b.id = p.batch_id
    JOIN sites_shipment_events e ON e.batch_id = b.id
    WHERE o.id = ? AND o.customer_id = ? AND a.role = 'customer' AND a.is_active = 1
      AND p.gps_tag IS NOT NULL
      AND b.status IN ('in_transit','dest_customs','delivered')
      AND e.status IN ('export_customs','in_transit','dest_customs','delivered')
    ORDER BY b.batch_no, p.label_no, e.id
  `).bind(orderId, customerId).all<{
    batch_no: string;
    label_no: string;
    status: "export_customs" | "in_transit" | "dest_customs" | "delivered";
    created_at: string;
  }>();
  return results;
}
