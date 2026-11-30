import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { getWarehouseShipmentBatch, listCustomerCustomsEvents, listCustomerMockTrackWindows, listCustomerShipmentMilestones, listWarehouseShipmentBatches } from "@/lib/sites-backend/shipment-tracking";
import { addShipmentDispatch, advanceShipmentBatch, attachShipmentGps, createShipmentBatch,
  listEligibleDispatches, recordShipmentCustoms } from "@/lib/sites-backend/shipment-operations";
import { expect, it } from "vitest";

it("requires paid and released dispatches, valid GPS and sequential shipment milestones", async () => {
  const db = new DatabaseSync(":memory:");
  try {
    const journal = JSON.parse(readFileSync(new URL("../../../../drizzle/meta/_journal.json", import.meta.url), "utf8")) as {
      entries: { tag: string }[];
    };
    for (const { tag } of journal.entries) {
      db.exec(readFileSync(new URL(`../../../../drizzle/${tag}.sql`, import.meta.url), "utf8"));
    }
    db.exec(`
      INSERT INTO sites_accounts(user_id,role) VALUES ('staff','warehouse'),('buyer','customer'),('other','customer');
      INSERT INTO sites_factories(id,code,name) VALUES ('f','F','{}');
      INSERT INTO sites_market_rates(country_code,currency,units_per_usd,rate_date) VALUES ('ID','IDR',10000,date('now'));
      INSERT INTO sites_orders(id,customer_id,request_id,country_code,currency,units_per_usd,rate_date,plan,consignee,items,total_usd_cents,total_local,payment_state)
        VALUES ('o','buyer','r','ID','IDR',10000,date('now'),'full','{}','[{}]',100,10000,'fully_paid');
      INSERT INTO sites_dispatches(id,order_id,factory_id,items,state) VALUES ('d','o','f','[]','received');
    `);
    expect(() => db.exec("INSERT INTO sites_shipment_batches(id,batch_no,mode,dest_country,actor_id) VALUES ('b','B','road','ID','buyer')"))
      .toThrow("shipment_forbidden");
    db.exec("INSERT INTO sites_shipment_batches(id,batch_no,mode,dest_country,actor_id) VALUES ('b','B','road','ID','staff')");
    const parcel = "INSERT INTO sites_shipment_parcels(id,batch_id,dispatch_id,label_no) VALUES ('p','b','d','P')";
    expect(() => db.exec(parcel)).toThrow("dispatch_not_ready");
    db.exec("UPDATE sites_dispatches SET state='ready_for_batch', actor_id='staff' WHERE id='d'");
    db.exec(parcel);
    expect(db.prepare("SELECT state FROM sites_dispatches WHERE id='d'").get()).toMatchObject({state:"batched"});
    const catalogDb = {
      prepare(sql: string) {
        const statement = db.prepare(sql);
        let parameters: (string | number)[] = [];
        return {
          bind(...values: (string | number)[]) { parameters = values; return this; },
          async first<T>() { return (statement.get(...parameters) as T | undefined) ?? null; },
          async all<T>() { return { results: statement.all(...parameters) as T[] }; },
        };
      },
    };
    expect(await listWarehouseShipmentBatches(catalogDb, "staff")).toEqual({
      batches: [{ id: "b", batch_no: "B", dest_country: "ID", status: "packing" }],
      hasNext: false,
    });
    expect(await listWarehouseShipmentBatches(catalogDb, "staff", 2)).toEqual({ batches: [], hasNext: false });
    expect(await listWarehouseShipmentBatches(catalogDb, "buyer")).toEqual({ batches: [], hasNext: false });
    expect(await getWarehouseShipmentBatch(catalogDb, "buyer", "b")).toBeNull();
    expect(await getWarehouseShipmentBatch(catalogDb, "staff", "missing")).toBeNull();
    expect((await getWarehouseShipmentBatch(catalogDb, "staff", "b"))?.parcels)
      .toEqual([{ label_no: "P", gps_tag: null }]);
    await expect(createShipmentBatch(catalogDb, "buyer", { number: "DENIED", mode: "road", country: "ID" })).resolves.toBeNull();
    const second = await createShipmentBatch(catalogDb, "staff", { number: "B2", mode: "road", country: "ID" });
    expect(second?.id).toBeTruthy();
    expect(await listEligibleDispatches(catalogDb, "staff", second!.id)).toEqual([]);
    expect(await addShipmentDispatch(catalogDb, "buyer", second!.id, "d", "B2-P")).toBeNull();
    await expect(addShipmentDispatch(catalogDb, "staff", second!.id, "d", "B2-P")).rejects.toThrow("dispatch_not_ready");
    expect(await attachShipmentGps(catalogDb, "buyer", "b", "P", "MOCK-1")).toBeNull();
    const milestones = (actor: string) => listCustomerShipmentMilestones(catalogDb, actor, "o");
    const change = (status: string) => db.prepare("UPDATE sites_shipment_batches SET status=? WHERE id='b'").run(status);
    expect(() => change("in_transit")).toThrow("shipment_transition_denied");
    expect(() => change("gps_attached")).toThrow("shipment_transition_denied");
    expect(await attachShipmentGps(catalogDb, "staff", "b", "P", "MOCK-1")).toEqual({ id: "p" });
    expect(await advanceShipmentBatch(catalogDb, "staff", "b", "packing")).toEqual({ id: "b" });
    expect(await advanceShipmentBatch(catalogDb, "staff", "b", "packing")).toBeNull();
    change("export_customs");
    expect(await milestones("buyer")).toEqual([]);
    expect(await listCustomerMockTrackWindows(catalogDb, "buyer", "o")).toEqual([]);
    expect(() => change("in_transit")).toThrow("customs_transition_denied");
    const record = (node: string) => db.prepare(
      "INSERT INTO sites_customs_events(batch_id,node,actor_id) VALUES ('b',?,'staff')"
    ).run(node);
    expect(() => record("released")).toThrow("customs_transition_denied");
    expect(await recordShipmentCustoms(catalogDb, "buyer", "b", "pending_export")).toBeNull();
    for (const node of ["pending_export", "exported", "released"]) {
      expect(await recordShipmentCustoms(catalogDb, "staff", "b", node)).toEqual({ batch_id: "b" });
    }
    change("in_transit");
    change("dest_customs");
    expect(() => change("delivered")).toThrow("customs_transition_denied");
    for (const node of ["dest_clearing", "cleared"]) record(node);
    change("delivered");
    const warehouseBatch = await getWarehouseShipmentBatch(catalogDb, "staff", "b");
    expect(warehouseBatch?.parcels).toEqual([{ label_no: "P", gps_tag: "MOCK-1" }]);
    expect(warehouseBatch?.events.map((event) => event.status))
      .toEqual(["gps_attached", "export_customs", "in_transit", "dest_customs", "delivered"]);
    const trackWindows = await listCustomerMockTrackWindows(catalogDb, "buyer", "o");
    expect(trackWindows).toHaveLength(1);
    expect(Object.keys(trackWindows[0] ?? {}).sort()).toEqual(
      ["batch_no", "delivered_at", "departed_at", "dest_country", "label_no"],
    );
    expect(await listCustomerMockTrackWindows(catalogDb, "other", "o")).toEqual([]);
    expect(await listCustomerCustomsEvents(catalogDb, "other", "o")).toEqual([]);
    expect((await listCustomerCustomsEvents(catalogDb, "buyer", "o")).map(({ node }) => node))
      .toEqual(["pending_export", "exported", "released", "dest_clearing", "cleared"]);
    const visible = await milestones("buyer");
    expect(visible.map((event) => event.status)).toEqual(["export_customs","in_transit","dest_customs","delivered"]);
    expect(Object.keys(visible[0] ?? {}).sort()).toEqual(["batch_no","created_at","label_no","status"]);
    expect(await milestones("other")).toEqual([]);
    expect(await milestones("staff")).toEqual([]);
    db.exec("UPDATE sites_accounts SET is_active=0, changed_by='staff' WHERE user_id='buyer'");
    expect(await milestones("buyer")).toEqual([]);
    expect(await listCustomerMockTrackWindows(catalogDb, "buyer", "o")).toEqual([]);
    expect(db.prepare("SELECT count(*) AS n FROM sites_shipment_events").get()).toMatchObject({n:5});
    expect(() => db.exec("DELETE FROM sites_shipment_events")).toThrow("append_only");
    expect(() => db.exec("UPDATE sites_shipment_parcels SET gps_tag='GPS-2' WHERE id='p'")).toThrow("shipment_parcel_locked");
  } finally {
    db.close();
  }
});
