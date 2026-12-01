import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { listCustomerEnquiries } from "../../src/domains/leads/customer";
import { submitEnquiry } from "../../src/domains/leads/intake";
import { SERVICE_NOTICE_VERSION } from "../../src/domains/leads/rules";
import {
  deliverInApp,
  listMyNotifications,
  markRead,
  renderTemplate,
} from "../../src/domains/notifications/in-app";
import { parseServerConfig } from "../../src/lib/env";
import { seedCatalogue } from "../helpers/catalogue-fixtures";
import { actor, insertUser } from "../helpers/fixtures";

const config = () => parseServerConfig(env as unknown as Record<string, unknown>);
let seq = 0;
async function lead(
  over: Record<string, unknown> = {},
  who: ReturnType<typeof actor> | null = null,
) {
  seq++;
  const r = await submitEnquiry(
    env.DB,
    config(),
    {
      kind: "repair",
      idempotencyKey: crypto.randomUUID(),
      categorySlug: "electric-scooters",
      symptom: "not_charging",
      safety: { heat: false, smoke: false, swelling: false, water: false, fire: false },
      stateSlug: "karnataka",
      citySlug: "bangalore",
      serviceMode: "workshop",
      preferredWindow: "asap",
      name: "Secret Name",
      phone: `96${String(10000000 + seq).slice(-8)}`,
      email: "",
      noticeAccepted: true,
      noticeVersion: SERVICE_NOTICE_VERSION,
      marketingOptIn: false,
      referralInterest: false,
      website: "",
      ...over,
    },
    { ip: `192.0.2.${seq}`, actor: who, guestToken: null },
  );
  if (!r.ok) throw new Error(r.code);
  return r.reference;
}

async function staffUser(
  key: string,
  opts: { perm?: boolean; role?: string; status?: string } = {},
) {
  const id = await insertUser(key, opts.status ? { status: opts.status } : {});
  await env.DB.prepare(
    "INSERT INTO role_memberships (id,user_id,role,branch_id,active,created_at,updated_at) VALUES (?,?,?,NULL,1,0,0)",
  )
    .bind(crypto.randomUUID(), id, opts.role ?? "admin")
    .run();
  if (opts.perm !== false)
    await env.DB.prepare(
      "INSERT INTO user_permissions (id,user_id,permission,active,created_at) VALUES (?,?,'leads.intake',1,0)",
    )
      .bind(crypto.randomUUID(), id)
      .run();
  return id;
}

let a: string, b: string, noPerm: string, suspended: string;
beforeAll(async () => {
  await seedCatalogue();
  a = await staffUser("na");
  b = await staffUser("nb", { role: "staff" });
  noPerm = await staffUser("nc", { perm: false });
  suspended = await staffUser("nd", { status: "suspended" });
});

describe("in-app notification delivery (docs 30, 32)", () => {
  it("renders only non-PII fields and rejects malformed payloads", () => {
    expect(
      renderTemplate("lead_created_v1", { reference: "BR-ABCDEFGH", urgent: true, kind: "repair" }),
    ).toEqual({
      kind: "lead.urgent",
      title: "Urgent repair enquiry BR-ABCDEFGH — safety concern reported",
      linkPath: "/admin/leads/BR-ABCDEFGH",
    });
    expect(renderTemplate("lead_created_v1", { reference: "<script>" })).toBeNull();
    expect(renderTemplate("unknown_v1", { reference: "BR-ABCDEFGH" })).toBeNull();
  });

  it("fans out to current leads.intake holders only, once, and is idempotent", async () => {
    const ref = await lead({
      safety: { heat: true, smoke: false, swelling: false, water: false, fire: false },
    });
    const r1 = await deliverInApp(env.DB);
    expect(r1.delivered).toBeGreaterThanOrEqual(1);
    const r2 = await deliverInApp(env.DB);
    expect(r2).toEqual({ delivered: 0, suppressed: 0, dead: 0, retried: 0 });
    const rows = await env.DB.prepare(
      "SELECT user_id, title FROM in_app_notifications WHERE link_path = ? ORDER BY user_id",
    )
      .bind(`/admin/leads/${ref}`)
      .all<{ user_id: string; title: string }>();
    expect(rows.results.map((r) => r.user_id).sort()).toEqual([a, b].sort());
    for (const r of rows.results) expect(r.title).not.toMatch(/Secret Name|\+91/);
    expect(rows.results[0]!.title).toContain("Urgent");
    for (const id of [noPerm, suspended])
      expect((await listMyNotifications(env.DB, id)).items).toHaveLength(0);
  });

  it("leaves external channels untouched and marks bad rows dead", async () => {
    const now = Date.now();
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO notification_outbox (id, event_type, channel, recipient_ref, template_id, payload, dedupe_key, status, attempts, next_attempt_at, created_at) VALUES ('ob-email', 'lead.created', 'email', 'user:x', 'lead_created_v1', '{}', 'k-email', 'pending', 0, ?, ?)",
      ).bind(now, now),
      env.DB.prepare(
        "INSERT INTO notification_outbox (id, event_type, channel, recipient_ref, template_id, payload, dedupe_key, status, attempts, next_attempt_at, created_at) VALUES ('ob-bad', 'lead.created', 'in_app', 'role:everyone', 'lead_created_v1', '{\"reference\":\"BR-ABCDEFGH\"}', 'k-bad', 'pending', 0, ?, ?)",
      ).bind(now, now),
    ]);
    const r = await deliverInApp(env.DB);
    expect(r.dead).toBe(1);
    const st = await env.DB.prepare(
      "SELECT id, status, attempts FROM notification_outbox WHERE id IN ('ob-email','ob-bad') ORDER BY id",
    ).all();
    expect(st.results).toEqual([
      { id: "ob-bad", status: "dead", attempts: 1 },
      { id: "ob-email", status: "pending", attempts: 0 },
    ]);
  });

  it("does not double-deliver rows claimed under a live lease", async () => {
    await lead();
    const now = Date.now();
    const [x, y] = await Promise.all([
      deliverInApp(env.DB, { now }),
      deliverInApp(env.DB, { now }),
    ]);
    expect(x.delivered + y.delivered).toBe(1);
  });

  it("lets users read and mark only their own notifications", async () => {
    const mine = await listMyNotifications(env.DB, a);
    const theirs = await listMyNotifications(env.DB, b);
    expect(mine.unread).toBeGreaterThan(0);
    const target = theirs.items[0]!;
    expect(await markRead(env.DB, a, target.id)).toBe(0);
    expect(await markRead(env.DB, b, target.id)).toBe(1);
    expect(await markRead(env.DB, a, null)).toBe(mine.unread);
    expect((await listMyNotifications(env.DB, a)).unread).toBe(0);
  });
});

describe("customer enquiries (doc 50 ownership)", () => {
  it("lists only the signed-in customer's own enquiries with customer-facing status", async () => {
    const c1 = await insertUser("cust-a");
    const c2 = await insertUser("cust-b");
    const ref = await lead({}, actor(c1));
    await lead({}, actor(c2));
    const list = await listCustomerEnquiries(env.DB, actor(c1));
    expect(list.map((l) => l.reference)).toEqual([ref]);
    expect(list[0]).toMatchObject({ status: "received", kind: "repair" });
    expect(JSON.stringify(list)).not.toMatch(/score|owner|Secret/);
    expect(await listCustomerEnquiries(env.DB, null)).toEqual([]);
    expect(await listCustomerEnquiries(env.DB, actor(c1, { profileStatus: "suspended" }))).toEqual(
      [],
    );
  });
});
