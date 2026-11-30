import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { serializeConsent } from "../../src/domains/analytics/consent";
import { ingestEvents } from "../../src/domains/analytics/intake";
import { parseServerConfig } from "../../src/lib/env";

const on = () =>
  parseServerConfig({
    ...(env as unknown as Record<string, unknown>),
    FEATURE_FLAGS: "first_party_analytics",
  });
const off = () => parseServerConfig(env as unknown as Record<string, unknown>);
const yes = serializeConsent({ analytics: true, advertising: false });
const ev = (name: string, payload: Record<string, string>, id = crypto.randomUUID()) => ({
  id,
  name,
  occurredAt: Date.now(),
  payload,
});
const body = (events: unknown[], consent = yes) => ({
  consent,
  sessionKey: "a".repeat(32),
  events,
});

describe("first-party event intake (doc 17)", () => {
  it("is off unless the flag is enabled", async () => {
    expect(
      await ingestEvents(
        env.DB,
        off(),
        body([ev("search_no_results", { search_type: "all" })]),
        "1.1.1.1",
      ),
    ).toEqual({ status: 404, error: "not_enabled" });
  });

  it("requires current explicit analytics consent", async () => {
    expect(
      (
        await ingestEvents(
          env.DB,
          on(),
          body(
            [ev("page_view", { page_group: "home", page_template: "/" })],
            serializeConsent({ analytics: false, advertising: false }),
          ),
          "1.1.1.2",
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await ingestEvents(
          env.DB,
          on(),
          body([ev("page_view", { page_group: "home", page_template: "/" })], "v=old|a=1|ad=0"),
          "1.1.1.2",
        )
      ).status,
    ).toBe(403);
  });

  it("rejects unexpected shapes and keys; drops non-allowlisted and server-only events", async () => {
    expect((await ingestEvents(env.DB, on(), { ...body([]), extra: 1 }, "1.1.1.3")).status).toBe(
      400,
    );
    expect(
      (await ingestEvents(env.DB, on(), body([{ ...ev("page_view", {}), ip: "x" }]), "1.1.1.3"))
        .status,
    ).toBe(400);
    const r = await ingestEvents(
      env.DB,
      on(),
      body([
        ev("page_view", { page_group: "home", page_template: "/" }),
        ev("generate_lead", { lead_kind: "repair" }),
        ev("search", {
          search_term: "my phone 9876543210",
          search_type: "all",
          result_count_bucket: "0",
        }),
        ev("cta_clicked", { cta_id: "book", placement: "hero" }),
        ev("search_no_results", { search_type: "all" }),
      ]),
      "1.1.1.3",
    );
    // page_view + search_no_results stored; generate_lead (server-only), raw text search and GA4-only cta rejected.
    expect(r).toEqual({ status: 202, accepted: 2, rejected: 3 });
  });

  it("deduplicates event IDs and stores no IP or free text", async () => {
    const id = crypto.randomUUID();
    await ingestEvents(
      env.DB,
      on(),
      body([ev("search_no_results", { search_type: "all" }, id)]),
      "203.0.113.77",
    );
    await ingestEvents(
      env.DB,
      on(),
      body([ev("search_no_results", { search_type: "all" }, id)]),
      "203.0.113.77",
    );
    const rows = await env.DB.prepare("SELECT * FROM analytics_events WHERE event_id = ?")
      .bind(id)
      .all();
    expect(rows.results).toHaveLength(1);
    expect(JSON.stringify(rows.results)).not.toContain("203.0.113.77");
  });

  it("rate limits per IP", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 122; i++)
      statuses.push(
        (
          await ingestEvents(
            env.DB,
            on(),
            body([ev("search_no_results", { search_type: "all" })]),
            "198.51.100.200",
          )
        ).status,
      );
    expect(statuses.filter((s) => s === 202)).toHaveLength(120);
    expect(statuses.at(-1)).toBe(429);
  });
});
