import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { GuardedBatch, GuardFailedError } from "../../src/lib/db/guarded-batch";

/**
 * Doc 28 spike: proves in workerd D1 that `changes()` in the guard statement
 * reflects the immediately preceding UPDATE inside one batch, and that a failed
 * guard rolls back every statement. Uses test-only tables (not migrations).
 */
async function setup() {
  await env.DB.batch([
    env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS t_inventory (id TEXT PRIMARY KEY, on_hand INTEGER NOT NULL, reserved INTEGER NOT NULL, version INTEGER NOT NULL, CHECK (reserved >= 0 AND reserved <= on_hand))",
    ),
    env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS t_reservations (id TEXT PRIMARY KEY, inventory_id TEXT NOT NULL, quantity INTEGER NOT NULL CHECK (quantity > 0))",
    ),
    env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS t_outbox (id TEXT PRIMARY KEY, dedupe_key TEXT NOT NULL UNIQUE)",
    ),
    env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS t_assignments (id TEXT PRIMARY KEY, lead_id TEXT NOT NULL, vendor_id TEXT NOT NULL, state TEXT NOT NULL)",
    ),
    env.DB.prepare(
      "CREATE UNIQUE INDEX IF NOT EXISTS t_one_active ON t_assignments (lead_id) WHERE state IN ('offered','accepted','contacted','in_progress')",
    ),
    env.DB.prepare("DELETE FROM t_inventory"),
    env.DB.prepare("DELETE FROM t_reservations"),
    env.DB.prepare("DELETE FROM t_outbox"),
    env.DB.prepare("DELETE FROM t_assignments"),
    env.DB.prepare("INSERT INTO t_inventory VALUES ('sku1', 1, 0, 1), ('sku2', 1, 1, 1)"),
  ]);
}

function reserve(inventoryId: string, qty: number, expectedVersion: number) {
  const id = crypto.randomUUID();
  return new GuardedBatch(env.DB)
    .guarded(
      env.DB.prepare(
        "UPDATE t_inventory SET reserved = reserved + ?1, version = version + 1 WHERE id = ?2 AND version = ?3 AND on_hand - reserved >= ?1",
      ).bind(qty, inventoryId, expectedVersion),
      `reserve:${inventoryId}`,
    )
    .add(env.DB.prepare("INSERT INTO t_reservations VALUES (?, ?, ?)").bind(id, inventoryId, qty));
}

describe("guarded atomic D1 batches", () => {
  beforeEach(setup);

  it("commits when the guarded update affects one row", async () => {
    await reserve("sku1", 1, 1).run();
    const inv = await env.DB.prepare(
      "SELECT reserved, version FROM t_inventory WHERE id = 'sku1'",
    ).first();
    expect(inv).toEqual({ reserved: 1, version: 2 });
    expect((await env.DB.prepare("SELECT count(*) n FROM t_reservations").first())?.n).toBe(1);
    expect((await env.DB.prepare("SELECT count(*) n FROM mutation_guards").first())?.n).toBe(0);
  });

  it("rolls back every statement when a guard fails (zero-row UPDATE)", async () => {
    // sku1 succeeds, sku2 has no available stock -> whole order must roll back.
    const batch = new GuardedBatch(env.DB)
      .guarded(
        env.DB.prepare(
          "UPDATE t_inventory SET reserved = reserved + 1, version = version + 1 WHERE id = 'sku1' AND on_hand - reserved >= 1",
        ),
      )
      .add(env.DB.prepare("INSERT INTO t_reservations VALUES ('r1','sku1',1)"))
      .guarded(
        env.DB.prepare(
          "UPDATE t_inventory SET reserved = reserved + 1, version = version + 1 WHERE id = 'sku2' AND on_hand - reserved >= 1",
        ),
      )
      .add(env.DB.prepare("INSERT INTO t_reservations VALUES ('r2','sku2',1)"))
      .add(env.DB.prepare("INSERT INTO t_outbox VALUES ('o1','order:1')"));
    await expect(batch.run()).rejects.toBeInstanceOf(GuardFailedError);
    expect(
      await env.DB.prepare("SELECT reserved, version FROM t_inventory WHERE id = 'sku1'").first(),
    ).toEqual({ reserved: 0, version: 1 });
    expect((await env.DB.prepare("SELECT count(*) n FROM t_reservations").first())?.n).toBe(0);
    expect((await env.DB.prepare("SELECT count(*) n FROM t_outbox").first())?.n).toBe(0);
    expect((await env.DB.prepare("SELECT count(*) n FROM mutation_guards").first())?.n).toBe(0);
  });

  it("allows at most one success for concurrent last-stock reservations", async () => {
    const attempts = await Promise.allSettled(
      Array.from({ length: 5 }, () => reserve("sku1", 1, 1).run()),
    );
    expect(attempts.filter((a) => a.status === "fulfilled")).toHaveLength(1);
    expect(
      attempts
        .filter((a) => a.status === "rejected")
        .every((a) => (a as PromiseRejectedResult).reason instanceof GuardFailedError),
    ).toBe(true);
    expect(
      await env.DB.prepare("SELECT reserved FROM t_inventory WHERE id = 'sku1'").first(),
    ).toEqual({ reserved: 1 });
  });

  it("rejects a stale version even when stock is available", async () => {
    await expect(reserve("sku1", 1, 99).run()).rejects.toBeInstanceOf(GuardFailedError);
  });

  it("partial unique index allows only one active assignment per lead under concurrency", async () => {
    const assign = (vendor: string) =>
      env.DB.prepare("INSERT INTO t_assignments VALUES (?, 'lead1', ?, 'offered')")
        .bind(crypto.randomUUID(), vendor)
        .run();
    const results = await Promise.allSettled([
      assign("vendorA"),
      assign("vendorB"),
      assign("vendorC"),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    // A closed assignment does not block a fresh offer.
    await env.DB.prepare(
      "UPDATE t_assignments SET state = 'declined' WHERE lead_id = 'lead1'",
    ).run();
    await expect(assign("vendorB")).resolves.toBeTruthy();
  });

  it("idempotent outbox dedupe key rejects duplicates inside a batch", async () => {
    await env.DB.prepare("INSERT INTO t_outbox VALUES ('o1','evt:1')").run();
    await expect(
      env.DB.batch([
        env.DB.prepare("INSERT INTO t_reservations VALUES ('rX','sku1',1)"),
        env.DB.prepare("INSERT INTO t_outbox VALUES ('o2','evt:1')"),
      ]),
    ).rejects.toThrow(/UNIQUE/);
    expect((await env.DB.prepare("SELECT count(*) n FROM t_reservations").first())?.n).toBe(0);
  });
});
