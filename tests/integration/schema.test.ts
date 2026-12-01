import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";

const now = Date.now();

describe("D1 schema and migrations", () => {
  it("creates the foundation tables", async () => {
    const { results } = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
    ).all<{ name: string }>();
    const names = results.map((r) => r.name);
    for (const t of [
      "user",
      "session",
      "account",
      "verification",
      "two_factor",
      "profiles",
      "role_memberships",
      "session_assurance",
      "states",
      "cities",
      "service_areas",
      "branches",
      "audit_events",
      "auth_audit_events",
      "mutation_guards",
      "job_registry",
      "job_runs",
      "file_objects",
      "analytics_events",
      "analytics_domain_outbox",
    ]) {
      expect(names).toContain(t);
    }
  });

  it("enforces foreign keys", async () => {
    await expect(
      env.DB.prepare(
        "INSERT INTO cities (id,state_id,name,slug,publish_status,is_demo,created_at,updated_at) VALUES ('c1','missing','X','x','draft',1,?,?)",
      )
        .bind(now, now)
        .run(),
    ).rejects.toThrow(/FOREIGN KEY/i);
  });

  it("rejects invalid slugs, statuses and booleans via CHECK constraints", async () => {
    const ins = (slug: string, status = "draft", demo = 1) =>
      env.DB.prepare(
        "INSERT INTO states (id,name,slug,type,publish_status,is_demo,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)",
      )
        .bind(crypto.randomUUID(), "S", slug, "state", status, demo, now, now)
        .run();
    await expect(ins("Bad Slug")).rejects.toThrow(/CHECK/i);
    await expect(ins("ok-slug", "live")).rejects.toThrow(/CHECK/i);
    await expect(ins("ok-slug-2", "draft", 2)).rejects.toThrow(/CHECK/i);
    await expect(ins("karnataka")).resolves.toBeTruthy();
    await expect(ins("karnataka")).rejects.toThrow(/UNIQUE/i);
  });

  it("keeps audit tables append-only", async () => {
    await env.DB.prepare(
      "INSERT INTO audit_events (id,actor_id,action,resource_type,resource_id,request_id,outcome,metadata,occurred_at) VALUES ('a1',NULL,'test','system',NULL,NULL,'success',NULL,?)",
    )
      .bind(now)
      .run();
    await expect(
      env.DB.prepare("UPDATE audit_events SET action = 'x' WHERE id = 'a1'").run(),
    ).rejects.toThrow(/append-only/);
    await expect(env.DB.prepare("DELETE FROM audit_events WHERE id = 'a1'").run()).rejects.toThrow(
      /append-only/,
    );
  });

  it("normalizes membership scope so NULL branch cannot duplicate global roles", async () => {
    await env.DB.prepare(
      "INSERT INTO user (id,name,email,email_verified,created_at,updated_at) VALUES ('u1','U','u1@example.test',1,?,?)",
    )
      .bind(now, now)
      .run();
    const add = (scope: string, branch: string | null) =>
      env.DB.prepare(
        "INSERT INTO role_memberships (id,user_id,role,branch_scope,branch_id,active,created_at,updated_at) VALUES (?, 'u1','admin',?,?,1,?,?)",
      )
        .bind(crypto.randomUUID(), scope, branch, now, now)
        .run();
    await add("", null);
    await expect(add("", null)).rejects.toThrow(/UNIQUE/i);
    await expect(add("b1", null)).rejects.toThrow(/CHECK/i);
  });

  it("seeds only the registered job rows", async () => {
    const { results } = await env.DB.prepare(
      "SELECT job_key, enabled FROM job_registry ORDER BY job_key",
    ).all();
    expect(results).toEqual([
      { job_key: "auth.cleanup", enabled: 1 },
      { job_key: "notifications.deliver", enabled: 1 },
      { job_key: "system.heartbeat", enabled: 1 },
    ]);
  });
});
