import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import {
  firstPartySummary,
  integrationStatuses,
  lastCompletedIstDays,
  PANELS,
} from "../../src/domains/analytics/overview";
import { parseServerConfig } from "../../src/lib/env";

const cfg = (flags = "") =>
  parseServerConfig({ ...(env as unknown as Record<string, unknown>), FEATURE_FLAGS: flags });

describe("analytics overview (doc 16)", () => {
  it("unconfigured sources are labelled, never zero", async () => {
    const off = await firstPartySummary(env.DB, cfg(), lastCompletedIstDays());
    expect(off).toMatchObject({ status: "unconfigured", events: [], sessions: null });
    expect(integrationStatuses(cfg()).find((i) => i.provider.startsWith("GA4"))?.status).toBe(
      "unconfigured",
    );
    expect(PANELS.filter((p) => p.status === "unavailable").length).toBeGreaterThan(5);
    const empty = await firstPartySummary(
      env.DB,
      cfg("first_party_analytics"),
      lastCompletedIstDays(),
    );
    expect(empty.status).toBe("no_data");
  });

  it("aggregates consented events and suppresses small cells", async () => {
    const i = lastCompletedIstDays();
    const at = i.startMs + 3600_000;
    const stmts = [];
    for (let n = 0; n < 7; n++)
      stmts.push(
        env.DB.prepare(
          "INSERT INTO analytics_events (event_id,event_name,schema_version,occurred_at,received_at,session_key,route_group,dimensions,is_demo) VALUES (?, 'page_view', 1, ?, ?, ?, 'home', '{}', 1)",
        ).bind(crypto.randomUUID(), at, at, `s${n}`.padEnd(32, "0")),
      );
    for (let n = 0; n < 2; n++)
      stmts.push(
        env.DB.prepare(
          "INSERT INTO analytics_events (event_id,event_name,schema_version,occurred_at,received_at,session_key,route_group,dimensions,is_demo) VALUES (?, 'search_no_results', 1, ?, ?, NULL, 'search', '{}', 1)",
        ).bind(crypto.randomUUID(), at, at),
      );
    // Outside the window: excluded.
    stmts.push(
      env.DB.prepare(
        "INSERT INTO analytics_events (event_id,event_name,schema_version,occurred_at,received_at,session_key,route_group,dimensions,is_demo) VALUES (?, 'page_view', 1, ?, ?, NULL, 'home', '{}', 1)",
      ).bind(crypto.randomUUID(), i.endMs + 10, i.endMs + 10),
    );
    await env.DB.batch(stmts);
    const s = await firstPartySummary(env.DB, cfg("first_party_analytics"), i);
    expect(s.status).toBe("ready");
    expect(s.events).toEqual([
      { label: "page_view", count: 7 },
      { label: "search_no_results", count: null },
    ]);
    expect(s.sessions).toBe(7);
    expect(s.pageGroups).toEqual([{ label: "home", count: 7 }]);
    // Production never counts demo rows.
    const prod = parseServerConfig({
      APP_ENV: "production",
      APP_BASE_URL: "https://batteryrepair.in",
      BETTER_AUTH_URL: "https://batteryrepair.in",
      BETTER_AUTH_SECRET: "p".repeat(40),
      FEATURE_FLAGS: "first_party_analytics",
    });
    expect((await firstPartySummary(env.DB, prod, i)).status).toBe("no_data");
  });
});
