import type { CatalogDatabase } from "./catalog";

export async function listDispatchWork(db: CatalogDatabase, actor: string) {
  const { results } = await db.prepare(`
    SELECT d.id,d.state,d.items,d.carrier,d.tracking_no,d.expected_arrival,d.gross_grams,d.volume_cm3,
      CASE WHEN a.role = 'warehouse' THEN o.payment_state = 'fully_paid' END AS release_ready
    FROM sites_dispatches d JOIN sites_orders o ON o.id = d.order_id
    JOIN sites_accounts a ON a.user_id = ? AND a.is_active = 1
    WHERE (a.role = 'factory' AND a.factory_id = d.factory_id)
      OR (a.role = 'warehouse' AND d.state IN ('shipped_to_warehouse','received','qc_failed','ready_for_batch'))
    ORDER BY d.id LIMIT 100
  `).bind(actor).all<{
    id: string; state: string; items: string; carrier: string | null; tracking_no: string | null;
    expected_arrival: string | null; gross_grams: number | null; volume_cm3: number | null;
    release_ready: number | null;
  }>();
  return results;
}

export async function advanceDispatch(db: CatalogDatabase, actor: string, input: {
  id: string; next: string; carrier: string; tracking: string; arrival: string; grams: number; volume: number;
}) {
  if (!/^[0-9a-f]{32}$/.test(input.id)) return null;
  const carrier = input.carrier.trim();
  const tracking = input.tracking.trim();
  if (input.next === "shipped_to_warehouse" && (!carrier || !tracking || carrier.length > 100
    || tracking.length > 128 || !/^\d{4}-\d{2}-\d{2}$/.test(input.arrival))) return null;
  if (input.next === "received" && (!Number.isSafeInteger(input.grams) || input.grams <= 0
    || !Number.isSafeInteger(input.volume) || input.volume <= 0)) return null;
  return db.prepare(`
    WITH operator AS (SELECT role,factory_id FROM sites_accounts WHERE user_id = ? AND is_active = 1)
    UPDATE sites_dispatches SET state = ?, actor_id = ?,
      carrier = CASE WHEN ? = 'shipped_to_warehouse' THEN ? ELSE carrier END,
      tracking_no = CASE WHEN ? = 'shipped_to_warehouse' THEN ? ELSE tracking_no END,
      expected_arrival = CASE WHEN ? = 'shipped_to_warehouse' THEN ? ELSE expected_arrival END,
      gross_grams = CASE WHEN ? = 'received' THEN ? ELSE gross_grams END,
      volume_cm3 = CASE WHEN ? = 'received' THEN ? ELSE volume_cm3 END
    WHERE id = ? AND (
      ((SELECT role FROM operator) = 'factory' AND factory_id = (SELECT factory_id FROM operator)
        AND ((state = 'dispatched' AND ? = 'accepted') OR (state = 'accepted' AND ? = 'in_production')
          OR (state = 'in_production' AND ? = 'shipped_to_warehouse' AND date(?) = ?)))
      OR ((SELECT role FROM operator) = 'warehouse' AND (
        (state = 'shipped_to_warehouse' AND ? IN ('received','qc_failed'))
        OR (state = 'received' AND ? = 'ready_for_batch' AND EXISTS (
          SELECT 1 FROM sites_orders WHERE id = sites_dispatches.order_id AND payment_state = 'fully_paid'
        ))))
    )
    RETURNING id
  `).bind(actor,input.next,actor,input.next,carrier,input.next,tracking,input.next,input.arrival,
    input.next,input.grams,input.next,input.volume,input.id,input.next,input.next,input.next,
    input.arrival,input.arrival,input.next,input.next).first<{ id: string }>();
}
