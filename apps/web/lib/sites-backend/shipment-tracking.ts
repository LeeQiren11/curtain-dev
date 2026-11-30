import type { CatalogDatabase } from "./catalog";

export async function listCustomerShipmentMilestones(
  db: CatalogDatabase,
  customerId: string,
  orderId: string,
) {
  const { results } = await db.prepare(`
    SELECT b.batch_no, p.label_no, e.status, e.created_at
    ${customerVisibleShipment}
    JOIN sites_shipment_events e ON e.batch_id = b.id
    WHERE ${customerShipmentScope}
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

type ShipmentStatus = "packing" | "gps_attached" | "export_customs" | "in_transit" | "dest_customs" | "delivered";
type ShipmentBatch = {
  id: string;
  batch_no: string;
  dest_country: string;
  status: ShipmentStatus;
};

const warehouseAccess = `EXISTS (
  SELECT 1 FROM sites_accounts
  WHERE user_id = ? AND is_active = 1 AND role IN ('warehouse', 'admin')
)`;

export async function listWarehouseShipmentBatches(db: CatalogDatabase, actorId: string, page = 1) {
  const pageSize = 25;
  const { results } = await db.prepare(`
    SELECT id, batch_no, dest_country, status
    FROM sites_shipment_batches
    WHERE ${warehouseAccess}
    ORDER BY created_at DESC, id DESC
    LIMIT ? OFFSET ?
  `).bind(actorId, pageSize + 1, (page - 1) * pageSize).all<ShipmentBatch>();
  return { batches: results.slice(0, pageSize), hasNext: results.length > pageSize };
}

export async function getWarehouseShipmentBatch(db: CatalogDatabase, actorId: string, id: string) {
  const batch = await db.prepare(`
    SELECT id, batch_no, dest_country, status
    FROM sites_shipment_batches
    WHERE id = ? AND ${warehouseAccess}
  `).bind(id, actorId).first<ShipmentBatch>();
  if (!batch) return null;

  const [parcels, events, customs] = await Promise.all([
    db.prepare(`
      SELECT label_no, gps_tag
      FROM sites_shipment_parcels
      WHERE batch_id = ? AND ${warehouseAccess}
      ORDER BY label_no
    `).bind(id, actorId).all<{ label_no: string; gps_tag: string | null }>(),
    db.prepare(`
      SELECT id, status, created_at
      FROM sites_shipment_events
      WHERE batch_id = ? AND ${warehouseAccess}
      ORDER BY id
    `).bind(id, actorId).all<{ id: number; status: ShipmentStatus; created_at: string }>(),
    db.prepare(`
      SELECT node, created_at FROM sites_customs_events
      WHERE batch_id = ? AND ${warehouseAccess}
      ORDER BY CASE node WHEN 'pending_export' THEN 1 WHEN 'exported' THEN 2
        WHEN 'released' THEN 3 WHEN 'dest_clearing' THEN 4 ELSE 5 END
    `).bind(id, actorId).all<{ node: string; created_at: string }>(),
  ]);
  return { batch, parcels: parcels.results, events: events.results, customs: customs.results };
}

const customerVisibleShipment = `
  FROM sites_orders o
  JOIN sites_accounts a ON a.user_id = o.customer_id
  JOIN sites_dispatches d ON d.order_id = o.id
  JOIN sites_shipment_parcels p ON p.dispatch_id = d.id
  JOIN sites_shipment_batches b ON b.id = p.batch_id
`;
const customerShipmentScope = `
  o.id = ? AND o.customer_id = ? AND a.role = 'customer' AND a.is_active = 1
  AND p.gps_tag IS NOT NULL AND b.status IN ('in_transit','dest_customs','delivered')
`;

export async function listCustomerCustomsEvents(db: CatalogDatabase, customerId: string, orderId: string) {
  const { results } = await db.prepare(`
    SELECT DISTINCT b.batch_no, c.node, c.created_at
    ${customerVisibleShipment}
    JOIN sites_customs_events c ON c.batch_id = b.id
    WHERE ${customerShipmentScope}
    ORDER BY c.created_at, b.batch_no, CASE c.node WHEN 'pending_export' THEN 1
      WHEN 'exported' THEN 2 WHEN 'released' THEN 3 WHEN 'dest_clearing' THEN 4 ELSE 5 END
  `).bind(orderId, customerId).all<{ batch_no: string; node: string; created_at: string }>();
  return results;
}

export async function listCustomerMockTrackWindows(db: CatalogDatabase, customerId: string, orderId: string) {
  const { results } = await db.prepare(`
    SELECT b.batch_no, p.label_no, b.dest_country, departed.created_at AS departed_at,
      delivered.created_at AS delivered_at
    ${customerVisibleShipment}
    JOIN sites_shipment_events departed ON departed.batch_id = b.id AND departed.status = 'in_transit'
    LEFT JOIN sites_shipment_events delivered ON delivered.batch_id = b.id AND delivered.status = 'delivered'
    WHERE ${customerShipmentScope} AND substr(p.gps_tag, 1, 5) = 'MOCK-'
    ORDER BY b.batch_no, p.label_no
  `).bind(orderId, customerId).all<{
    batch_no: string; label_no: string; dest_country: string; departed_at: string; delivered_at: string | null;
  }>();
  return results;
}
