import type { CatalogDatabase } from "./catalog";

export const SHIPMENT_MODES = ["sea_lcl", "sea_fcl", "air", "road"] as const;
export const CUSTOMS_NODES = ["pending_export", "exported", "released", "dest_clearing", "cleared"] as const;
export const NEXT_SHIPMENT_STATUS = {
  packing: "gps_attached", gps_attached: "export_customs", export_customs: "in_transit",
  in_transit: "dest_customs", dest_customs: "delivered", delivered: null,
} as const;
const access = "EXISTS (SELECT 1 FROM sites_accounts WHERE user_id=? AND is_active=1 AND role IN ('warehouse','admin'))";

export async function listEligibleDispatches(db: CatalogDatabase, actor: string, batchId: string) {
  const { results } = await db.prepare(`
    SELECT d.id FROM sites_dispatches d
    JOIN sites_orders o ON o.id=d.order_id
    JOIN sites_shipment_batches b ON b.id=? AND b.dest_country=o.country_code AND b.status='packing'
    WHERE d.state='ready_for_batch' AND o.payment_state='fully_paid' AND ${access}
    ORDER BY d.id LIMIT 100
  `).bind(batchId, actor).all<{ id: string }>();
  return results;
}

export async function listShipmentDestinations(db: CatalogDatabase, actor: string) {
  const { results } = await db.prepare(`
    SELECT country_code FROM sites_market_rates WHERE ${access} ORDER BY country_code
  `).bind(actor).all<{ country_code: string }>();
  return results;
}

export async function createShipmentBatch(
  db: CatalogDatabase, actor: string, input: { number: string; mode: string; country: string },
) {
  const id = crypto.randomUUID();
  return db.prepare(`
    INSERT INTO sites_shipment_batches(id,batch_no,mode,dest_country,actor_id)
    SELECT ?,?,?,?,? WHERE ${access}
    RETURNING id
  `).bind(id, input.number, input.mode, input.country, actor, actor).first<{ id: string }>();
}

export async function addShipmentDispatch(
  db: CatalogDatabase, actor: string, id: string, dispatch: string, label: string,
) {
  return db.prepare(`
    INSERT INTO sites_shipment_parcels(id,batch_id,dispatch_id,label_no)
    SELECT ?,?,?,? WHERE ${access}
    RETURNING id
  `).bind(crypto.randomUUID(), id, dispatch, label, actor).first<{ id: string }>();
}

export async function attachShipmentGps(
  db: CatalogDatabase, actor: string, id: string, label: string, tag: string,
) {
  return db.prepare(`
    UPDATE sites_shipment_parcels SET gps_tag=?
    WHERE batch_id=? AND label_no=? AND ${access}
    RETURNING id
  `).bind(tag, id, label, actor).first<{ id: string }>();
}

export async function advanceShipmentBatch(
  db: CatalogDatabase, actor: string, id: string, current: keyof typeof NEXT_SHIPMENT_STATUS,
) {
  const next = NEXT_SHIPMENT_STATUS[current];
  if (!next) return null;
  return db.prepare(`
    UPDATE sites_shipment_batches SET status=?,actor_id=?
    WHERE id=? AND status=? AND ${access}
    RETURNING id
  `).bind(next, actor, id, current, actor).first<{ id: string }>();
}

export async function recordShipmentCustoms(
  db: CatalogDatabase, actor: string, id: string, node: string,
) {
  return db.prepare(`
    INSERT INTO sites_customs_events(batch_id,node,actor_id)
    SELECT ?,?,? WHERE ${access}
    RETURNING batch_id
  `).bind(id, node, actor, actor).first<{ batch_id: string }>();
}
