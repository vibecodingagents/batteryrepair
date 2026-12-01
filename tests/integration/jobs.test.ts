import {
  createScheduledController,
  createExecutionContext,
  env,
  waitOnExecutionContext,
} from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import worker, { runScheduled } from "../../workers/jobs/index";
import { acquireLease, checkpoint, finishLease } from "../../src/domains/jobs/lease";

describe("scheduled worker leases (doc 26)", () => {
  beforeEach(async () => {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM job_runs"),
      env.DB.prepare(
        "UPDATE job_registry SET enabled = 1, lease_owner = NULL, lease_until = NULL, fencing_token = 0, cursor = NULL, attempt = 0, last_success_at = NULL",
      ),
    ]);
  });

  it("scheduled handler runs the heartbeat through a lease", async () => {
    const ctx = createExecutionContext();
    await worker.scheduled(createScheduledController({ cron: "*/5 * * * *" }), env, ctx);
    await waitOnExecutionContext(ctx);
    const row = await env.DB.prepare(
      "SELECT lease_owner, last_success_at, fencing_token FROM job_registry WHERE job_key = 'system.heartbeat'",
    ).first<{
      lease_owner: string | null;
      last_success_at: number | null;
      fencing_token: number;
    }>();
    expect(row?.lease_owner).toBeNull();
    expect(row?.last_success_at).toBeGreaterThan(0);
    expect(row?.fencing_token).toBe(1);
    const run = await env.DB.prepare(
      "SELECT status FROM job_runs WHERE job_key = 'system.heartbeat'",
    ).first();
    expect(run).toEqual({ status: "succeeded" });
  });

  it("duplicate invocation while leased is skipped", async () => {
    const lease = await acquireLease(env.DB, "system.heartbeat", { owner: "w1", leaseMs: 60_000 });
    expect(lease).not.toBeNull();
    expect(
      await acquireLease(env.DB, "system.heartbeat", { owner: "w2", leaseMs: 60_000 }),
    ).toBeNull();
    expect(await runScheduled("*/5 * * * *", env, "w3")).toEqual([
      { jobKey: "system.heartbeat", status: "skipped" },
      { jobKey: "notifications.deliver", status: "succeeded" },
    ]);
  });

  it("expired lease is recovered and the stale owner is fenced out", async () => {
    const t0 = Date.now();
    const stale = await acquireLease(env.DB, "system.heartbeat", {
      owner: "old",
      leaseMs: 1000,
      now: t0,
    });
    const fresh = await acquireLease(env.DB, "system.heartbeat", {
      owner: "new",
      leaseMs: 60_000,
      now: t0 + 5000,
    });
    expect(fresh!.fencingToken).toBe(stale!.fencingToken + 1);
    expect(await checkpoint(env.DB, stale!, "cursor-from-stale")).toBe(false);
    expect(await finishLease(env.DB, stale!, { status: "succeeded", itemsProcessed: 1 })).toBe(
      false,
    );
    expect(await checkpoint(env.DB, fresh!, "cursor-2")).toBe(true);
    expect(await finishLease(env.DB, fresh!, { status: "succeeded", itemsProcessed: 1 })).toBe(
      true,
    );
    const row = await env.DB.prepare(
      "SELECT cursor FROM job_registry WHERE job_key = 'system.heartbeat'",
    ).first();
    expect(row).toEqual({ cursor: "cursor-2" });
  });

  it("auth cleanup purges only expired buckets and guest sessions", async () => {
    const now = Date.now();
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO auth_rate_buckets VALUES ('old', 0, 1, 1), ('live', ?, 1, ?)",
      ).bind(now, now + 60_000),
      env.DB.prepare(
        "INSERT INTO guest_sessions (id, token_hash, created_at, expires_at) VALUES ('g-old', 'h-old', 0, 1), ('g-live', 'h-live', ?, ?)",
      ).bind(now, now + 60_000),
    ]);
    expect(await runScheduled("17 * * * *", env, "w")).toEqual([
      { jobKey: "auth.cleanup", status: "succeeded" },
    ]);
    const buckets = await env.DB.prepare("SELECT scope_key_hash FROM auth_rate_buckets").all();
    expect(buckets.results).toEqual([{ scope_key_hash: "live" }]);
    const guests = await env.DB.prepare("SELECT id FROM guest_sessions").all();
    expect(guests.results).toEqual([{ id: "g-live" }]);
  });

  it("disabled jobs never acquire a lease", async () => {
    await env.DB.prepare("UPDATE job_registry SET enabled = 0").run();
    expect(
      await acquireLease(env.DB, "system.heartbeat", { owner: "w", leaseMs: 1000 }),
    ).toBeNull();
  });
});
