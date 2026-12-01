import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "../../src/domains/identity/actor";
import { loadConfirmation } from "../../src/domains/leads/confirmation";
import { submitEnquiry } from "../../src/domains/leads/intake";
import { SERVICE_NOTICE_VERSION } from "../../src/domains/leads/rules";
import { parseServerConfig } from "../../src/lib/env";
import { seedCatalogue } from "../helpers/catalogue-fixtures";

const config = () => parseServerConfig(env as unknown as Record<string, unknown>);
let ipSeq = 0;
const nextIp = () => `198.51.100.${++ipSeq}`;
let phoneSeq = 0;
const nextPhone = () => `98${String(10000000 + ++phoneSeq).slice(-8)}`;

function body(over: Record<string, unknown> = {}) {
  return {
    kind: "repair",
    idempotencyKey: crypto.randomUUID(),
    categorySlug: "electric-scooters",
    brandSlug: "demo-motors",
    modelSlug: "sample-s1",
    variantSlug: "standard",
    symptom: "not_charging",
    safety: { heat: false, smoke: false, swelling: false, water: false, fire: false },
    stateSlug: "karnataka",
    citySlug: "bangalore",
    serviceMode: "workshop",
    preferredWindow: "this_week",
    name: "Demo Customer",
    phone: nextPhone(),
    email: "",
    noticeAccepted: true,
    noticeVersion: SERVICE_NOTICE_VERSION,
    marketingOptIn: false,
    referralInterest: false,
    website: "",
    ...over,
  };
}
const submit = (
  raw: unknown,
  ctx: Partial<{ ip: string; actor: Actor | null; guestToken: string | null }> = {},
) =>
  submitEnquiry(env.DB, config(), raw, {
    ip: ctx.ip ?? nextIp(),
    actor: ctx.actor ?? null,
    guestToken: ctx.guestToken ?? null,
  });

async function leadByRef(ref: string) {
  return env.DB.prepare("SELECT * FROM leads WHERE reference = ?")
    .bind(ref)
    .first<Record<string, unknown>>();
}

beforeAll(seedCatalogue);

describe("enquiry intake (docs 08, 10, 50)", () => {
  it("creates one canonical lead with contact, consents, event, SLA task, outbox rows and a guest grant", async () => {
    const r = await submit(body({ marketingOptIn: true, description: "Stops charging at 80%" }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r).toMatchObject({ kind: "repair", eligible: true, urgent: false, replayed: false });
    expect(r.guestToken).toMatch(/^[0-9a-f]{64}$/);
    const lead = await leadByRef(r.reference);
    expect(lead).toMatchObject({
      status: "new",
      priority: "normal",
      eligible_at_intake: 1,
      is_demo: 1,
      source: "web_form",
    });
    const id = lead!.id as string;
    const count = async (sql: string) =>
      (await env.DB.prepare(sql).bind(id).first<{ n: number }>())!.n;
    expect(await count("SELECT COUNT(*) AS n FROM lead_contacts WHERE lead_id = ?")).toBe(1);
    expect(await count("SELECT COUNT(*) AS n FROM lead_consents WHERE lead_id = ?")).toBe(2);
    expect(
      await count(
        "SELECT COUNT(*) AS n FROM lead_consents WHERE lead_id = ? AND scope = 'marketing' AND status = 'granted'",
      ),
    ).toBe(1);
    expect(
      await count(
        "SELECT COUNT(*) AS n FROM lead_events WHERE lead_id = ? AND type = 'lead.created'",
      ),
    ).toBe(1);
    expect(
      await count(
        "SELECT COUNT(*) AS n FROM crm_tasks WHERE lead_id = ? AND kind = 'first_contact' AND state = 'open'",
      ),
    ).toBe(1);
    expect(await count("SELECT COUNT(*) AS n FROM lead_private_notes WHERE lead_id = ?")).toBe(1);
    expect(
      await count(
        "SELECT COUNT(*) AS n FROM notification_outbox WHERE dedupe_key = 'lead.created:' || ?",
      ),
    ).toBe(1);
    expect(
      await count(
        "SELECT COUNT(*) AS n FROM analytics_domain_outbox WHERE event_key = 'lead.created:' || ?",
      ),
    ).toBe(1);
    const contact = await env.DB.prepare("SELECT phone_e164 FROM lead_contacts WHERE lead_id = ?")
      .bind(id)
      .first<{ phone_e164: string }>();
    expect(contact!.phone_e164).toMatch(/^\+919/);
    // Analytics dimensions never include contact data.
    const dims = await env.DB.prepare(
      "SELECT dimensions FROM analytics_domain_outbox WHERE entity_id = ?",
    )
      .bind(id)
      .first<{ dimensions: string }>();
    expect(dims!.dimensions).not.toMatch(/\+91|Demo Customer|80%/);
  });

  it("replays by idempotency key, including concurrent retries, without a second lead", async () => {
    const raw = body();
    const results = await Promise.all([submit(raw), submit(raw), submit(raw)]);
    const refs = new Set(results.map((r) => (r.ok ? r.reference : "fail")));
    expect(refs.size).toBe(1);
    expect(refs.has("fail")).toBe(false);
    expect(results.filter((r) => r.ok && !r.replayed)).toHaveLength(1);
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM leads WHERE idempotency_key = ?")
      .bind(raw.idempotencyKey)
      .first<{ n: number }>();
    expect(n!.n).toBe(1);
  });

  it("rejects the honeypot, a missing notice, an old notice version and unknown fields", async () => {
    for (const over of [
      { website: "spam" },
      { noticeAccepted: false },
      { noticeVersion: "old" },
      { extra: 1 },
    ]) {
      const r = await submit(body(over));
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.status).toBe(400);
    }
    const bad = await submit(body({ phone: "12345" }));
    expect(bad.ok === false && bad.fields).toEqual({ phone: "invalid" });
  });

  it("rejects draft or unknown catalogue/location references", async () => {
    for (const [over, field] of [
      [{ stateSlug: "tamil-nadu" }, "stateSlug"],
      [{ citySlug: "mysore" }, "citySlug"],
      [{ variantSlug: "nope" }, "variantSlug"],
      [{ productSlug: "demo-draft-product", kind: "quote" }, "productSlug"],
    ] as const) {
      const r = await submit(body(over));
      expect(r.ok === false && r.fields).toEqual({ [field]: "invalid" });
    }
  });

  it("rate-limits per IP and per phone", async () => {
    const ip = nextIp();
    const codes: (number | "ok")[] = [];
    for (let k = 0; k < 6; k++) {
      const r = await submit(body(), { ip });
      codes.push(r.ok ? "ok" : r.status);
    }
    expect(codes.slice(0, 5).every((c) => c === "ok")).toBe(true);
    expect(codes[5]).toBe(429);
    const phone = nextPhone();
    const p: (number | "ok")[] = [];
    for (let k = 0; k < 4; k++) {
      const r = await submit(body({ phone }));
      p.push(r.ok ? "ok" : r.status);
    }
    expect(p).toEqual(["ok", "ok", "ok", 429]);
  });

  it("marks repair requests outside active coverage as unserved", async () => {
    const r = await submit(
      body({
        categorySlug: "electric-cars",
        brandSlug: undefined,
        modelSlug: undefined,
        variantSlug: undefined,
      }),
    );
    expect(r.ok && r.kind).toBe("unserved");
    expect(r.ok && r.eligible).toBe(false);
    const noCity = await submit(body({ citySlug: undefined }));
    expect(noCity.ok && noCity.kind).toBe("unserved");
  });

  it("treats safety flags as urgent: 30-minute SLA, urgent priority, no pickup", async () => {
    const before = Date.now();
    const r = await submit(
      body({
        safety: { heat: false, smoke: true, swelling: false, water: false, fire: false },
        serviceMode: "pickup",
      }),
    );
    expect(r.ok && r.urgent).toBe(true);
    if (!r.ok) return;
    const lead = await leadByRef(r.reference);
    expect(lead).toMatchObject({ priority: "urgent", urgent_safety: 1, service_mode: "unsure" });
    const task = await env.DB.prepare("SELECT due_at FROM crm_tasks WHERE lead_id = ?")
      .bind(lead!.id)
      .first<{ due_at: number }>();
    expect(task!.due_at).toBeGreaterThan(before);
  });

  it("records referral interest only as interest, never as vendor authorization", async () => {
    const r = await submit(body({ referralInterest: true }));
    if (!r.ok) throw new Error("expected ok");
    const lead = await leadByRef(r.reference);
    const scopes = await env.DB.prepare(
      "SELECT scope FROM lead_consents WHERE lead_id = ? ORDER BY scope",
    )
      .bind(lead!.id)
      .all<{ scope: string }>();
    expect(scopes.results.map((s) => s.scope)).toEqual([
      "marketing",
      "referral_interest",
      "service_notice",
    ]);
  });

  it("keeps consents and events append-only", async () => {
    const r = await submit(body());
    if (!r.ok) throw new Error("expected ok");
    const lead = await leadByRef(r.reference);
    await expect(
      env.DB.prepare("UPDATE lead_consents SET status = 'withdrawn' WHERE lead_id = ?")
        .bind(lead!.id)
        .run(),
    ).rejects.toThrow();
    await expect(
      env.DB.prepare("DELETE FROM lead_events WHERE lead_id = ?").bind(lead!.id).run(),
    ).rejects.toThrow();
  });
});

describe("enquiry confirmation access (doc 50 guest isolation)", () => {
  it("shows a masked view only to the submitting guest session", async () => {
    const r = await submit(body());
    if (!r.ok) throw new Error("expected ok");
    const mine = await loadConfirmation(env.DB, r.reference, {
      actor: null,
      guestToken: r.guestToken,
    });
    expect(mine).toMatchObject({ reference: r.reference, status: "received", urgent: false });
    expect(mine!.maskedPhone).toMatch(/^\+91 ••••• \d{3}$/);
    expect(JSON.stringify(mine)).not.toMatch(/Demo Customer|score|owner/);

    const other = await submit(body());
    if (!other.ok) throw new Error("expected ok");
    expect(
      await loadConfirmation(env.DB, r.reference, { actor: null, guestToken: other.guestToken }),
    ).toBeNull();
    expect(
      await loadConfirmation(env.DB, r.reference, { actor: null, guestToken: null }),
    ).toBeNull();
    expect(
      await loadConfirmation(env.DB, "BR-ZZZZZZZZ", { actor: null, guestToken: r.guestToken }),
    ).toBeNull();
    expect(
      await loadConfirmation(env.DB, "not-a-ref", { actor: null, guestToken: r.guestToken }),
    ).toBeNull();
  });

  it("reuses an existing guest session and grants it each new enquiry", async () => {
    const first = await submit(body());
    if (!first.ok) throw new Error("expected ok");
    const second = await submit(body(), { guestToken: first.guestToken });
    if (!second.ok) throw new Error("expected ok");
    expect(second.guestToken).toBeNull();
    expect(
      await loadConfirmation(env.DB, second.reference, {
        actor: null,
        guestToken: first.guestToken,
      }),
    ).not.toBeNull();
  });

  it("links a signed-in customer's enquiry to their account and no one else's", async () => {
    await env.DB.prepare(
      "INSERT INTO user (id,name,email,email_verified,created_at,updated_at) VALUES ('u-cust','C','cust@example.test',1,0,0) ON CONFLICT DO NOTHING",
    ).run();
    const actor: Actor = {
      userId: "u-cust",
      sessionId: "s",
      emailVerified: true,
      profileStatus: "active",
      memberships: [],
      mfaAssured: false,
      mfaVerifiedAt: null,
      twoFactorEnabled: false,
    };
    const r = await submit(body(), { actor });
    if (!r.ok) throw new Error("expected ok");
    expect(r.guestToken).toBeNull();
    expect((await leadByRef(r.reference))!.customer_user_id).toBe("u-cust");
    expect(await loadConfirmation(env.DB, r.reference, { actor, guestToken: null })).not.toBeNull();
    expect(
      await loadConfirmation(env.DB, r.reference, {
        actor: { ...actor, userId: "u-other" },
        guestToken: null,
      }),
    ).toBeNull();
  });
});

describe("guest booking policy gate (doc 50)", () => {
  it("denies guests when guest booking is switched off; signed-in customers still enquire", async () => {
    const off = parseServerConfig({
      ...(env as unknown as Record<string, unknown>),
      AUTH_DISABLED_METHODS: "auth_guest_booking",
    });
    const guest = await submitEnquiry(env.DB, off, body(), {
      ip: nextIp(),
      actor: null,
      guestToken: null,
    });
    expect(guest).toMatchObject({ ok: false, status: 403, code: "sign_in_required" });
    await env.DB.prepare(
      "INSERT INTO user (id,name,email,email_verified,created_at,updated_at) VALUES ('u-cust2','C','cust2@example.test',1,0,0) ON CONFLICT DO NOTHING",
    ).run();
    const actor: Actor = {
      userId: "u-cust2",
      sessionId: "s",
      emailVerified: true,
      profileStatus: "active",
      memberships: [],
      mfaAssured: false,
      mfaVerifiedAt: null,
      twoFactorEnabled: false,
    };
    const customer = await submitEnquiry(env.DB, off, body(), {
      ip: nextIp(),
      actor,
      guestToken: null,
    });
    expect(customer.ok).toBe(true);
  });
});
