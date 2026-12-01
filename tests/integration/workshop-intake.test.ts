import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { transitionLead } from "../../src/domains/leads/crm";
import { submitEnquiry } from "../../src/domains/leads/intake";
import { SERVICE_NOTICE_VERSION } from "../../src/domains/leads/rules";
import { WorkshopError } from "../../src/domains/workshop/access";
import { createBookingFromLead, transitionBooking } from "../../src/domains/workshop/bookings";
import {
  assignTechnician,
  checkIn,
  placeHold,
  releaseHold,
  transitionJob,
  type CheckInInput,
} from "../../src/domains/workshop/intake";
import {
  getAsset,
  getRepairDetail,
  listAssets,
  listRepairs,
} from "../../src/domains/workshop/queries";
import { parseServerConfig } from "../../src/lib/env";
import { seedCatalogue } from "../helpers/catalogue-fixtures";
import { actor, insertUser } from "../helpers/fixtures";

const config = () => parseServerConfig(env as unknown as Record<string, unknown>);
const ALL = [
  "leads.intake",
  "repairs.manage",
  "repairs.diagnose",
  "asset.read",
  "asset.intake",
  "asset.hold.place",
  "asset.hold.release",
  "asset.identity.review",
];
const code = (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e: unknown) => (e instanceof WorkshopError ? e.code : String(e)),
  );

async function grant(userId: string, perms: string[]) {
  for (const p of perms)
    await env.DB.prepare(
      "INSERT INTO user_permissions (id,user_id,permission,active,created_at) VALUES (?,?,?,1,0)",
    )
      .bind(crypto.randomUUID(), userId, p)
      .run();
}
async function member(userId: string, role: string, branchId: string | null) {
  await env.DB.prepare(
    "INSERT INTO role_memberships (id,user_id,role,branch_scope,branch_id,active,created_at,updated_at) VALUES (?,?,?,?,?,1,0,0)",
  )
    .bind(crypto.randomUUID(), userId, role, branchId ?? "", branchId)
    .run();
}
const adminOf = (id: string, branchId: string | null = null) =>
  actor(id, {
    roles: ["admin"],
    twoFactorEnabled: true,
    mfaAssured: true,
    ...(branchId ? {} : {}),
  });

let mgr: ReturnType<typeof actor>;
let tech: string;
let otherBranchTech: string;
let limited: ReturnType<typeof actor>;
let scopedOther: ReturnType<typeof actor>;
let seq = 0;

async function qualifiedLead(over: Record<string, unknown> = {}) {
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
      name: "Workshop Demo",
      phone: `95${String(10000000 + seq).slice(-8)}`,
      email: "",
      noticeAccepted: true,
      noticeVersion: SERVICE_NOTICE_VERSION,
      marketingOptIn: false,
      referralInterest: false,
      website: "",
      ...over,
    },
    { ip: `198.18.0.${seq}`, actor: null, guestToken: null },
  );
  if (!r.ok) throw new Error(r.code);
  await transitionLead(env.DB, mgr, { reference: r.reference, to: "qualified", version: 1 }, "t");
  return r.reference;
}

async function scheduledBooking(over: Record<string, unknown> = {}) {
  const lead = await qualifiedLead(over);
  const { reference } = await createBookingFromLead(
    env.DB,
    config(),
    mgr,
    { leadReference: lead, leadVersion: 2, branchId: "b-1" },
    "t",
  );
  await transitionBooking(
    env.DB,
    mgr,
    { reference, to: "scheduled", version: 1, scheduledAt: Date.now() + 86400_000 },
    "t",
  );
  return reference;
}

function intake(reference: string, over: Partial<CheckInInput> = {}): CheckInInput {
  return {
    bookingReference: reference,
    bookingVersion: 2,
    idempotencyKey: crypto.randomUUID(),
    asset: { mode: "new", kind: "pack" },
    conditionCode: "intact",
    accessories: ["charger"],
    handedOverBy: "customer",
    ownership: "customer",
    acknowledgementRef: "Signed intake form #DEMO-1",
    safetyClass: "high_voltage",
    ...over,
  };
}

beforeAll(async () => {
  await seedCatalogue();
  await env.DB.prepare(
    "INSERT INTO branches (id,city_id,name,active,is_demo,created_at,updated_at) VALUES ('b-2','c-blr','Demo branch 2',0,1,0,0) ON CONFLICT DO NOTHING",
  ).run();
  const m = await insertUser("mgr");
  await member(m, "admin", null);
  await grant(m, ALL);
  mgr = adminOf(m);
  tech = await insertUser("tech");
  await member(tech, "technician", "b-1");
  otherBranchTech = await insertUser("tech2");
  await member(otherBranchTech, "technician", "b-2");
  const l = await insertUser("limited");
  await grant(l, ["asset.read"]);
  limited = adminOf(l);
  const so = await insertUser("scoped");
  await grant(so, ALL);
  scopedOther = actor(so, { twoFactorEnabled: true, mfaAssured: true });
  scopedOther.memberships = [{ role: "admin", branchId: "b-2" }];
});

describe("repair bookings (doc 08)", () => {
  it("creates exactly one booking per qualified lead and moves the lead in-house", async () => {
    const lead = await qualifiedLead();
    const results = await Promise.all([
      code(
        createBookingFromLead(
          env.DB,
          config(),
          mgr,
          { leadReference: lead, leadVersion: 2, branchId: "b-1" },
          "a",
        ),
      ),
      code(
        createBookingFromLead(
          env.DB,
          config(),
          mgr,
          { leadReference: lead, leadVersion: 2, branchId: "b-1" },
          "b",
        ),
      ),
    ]);
    expect(results.filter((r) => r === "ok")).toHaveLength(1);
    const status = await env.DB.prepare("SELECT status FROM leads WHERE reference = ?")
      .bind(lead)
      .first<{ status: string }>();
    expect(status!.status).toBe("in_house");
    const n = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM repair_bookings b JOIN leads l ON l.id = b.lead_id WHERE l.reference = ?",
    )
      .bind(lead)
      .first<{ n: number }>();
    expect(n!.n).toBe(1);
  });

  it("refuses new leads, unready branches, other-branch scope and missing permission", async () => {
    seq++;
    const r = await submitEnquiry(
      env.DB,
      config(),
      {
        kind: "repair",
        idempotencyKey: crypto.randomUUID(),
        categorySlug: "electric-scooters",
        symptom: "other",
        safety: { heat: false, smoke: false, swelling: false, water: false, fire: false },
        stateSlug: "karnataka",
        serviceMode: "workshop",
        preferredWindow: "flexible",
        name: "New Lead",
        phone: `94${String(10000000 + seq).slice(-8)}`,
        email: "",
        noticeAccepted: true,
        noticeVersion: SERVICE_NOTICE_VERSION,
        marketingOptIn: false,
        referralInterest: false,
        website: "",
      },
      { ip: "198.18.1.1", actor: null, guestToken: null },
    );
    if (!r.ok) throw new Error(r.code);
    expect(
      await code(
        createBookingFromLead(
          env.DB,
          config(),
          mgr,
          { leadReference: r.reference, leadVersion: 1, branchId: "b-1" },
          "t",
        ),
      ),
    ).toBe("transition_not_allowed");
    const lead = await qualifiedLead();
    const prod = parseServerConfig({
      ...(env as unknown as Record<string, unknown>),
      APP_ENV: "production",
      APP_BASE_URL: "https://example.test",
      BETTER_AUTH_URL: "https://example.test",
      BETTER_AUTH_SECRET: "z".repeat(48),
    });
    expect(
      await code(
        createBookingFromLead(
          env.DB,
          prod,
          mgr,
          { leadReference: lead, leadVersion: 2, branchId: "b-1" },
          "t",
        ),
      ),
    ).toBe("branch_not_ready");
    expect(
      await code(
        createBookingFromLead(
          env.DB,
          config(),
          scopedOther,
          { leadReference: lead, leadVersion: 2, branchId: "b-1" },
          "t",
        ),
      ),
    ).toBe("not_found");
    expect(
      await code(
        createBookingFromLead(
          env.DB,
          config(),
          limited,
          { leadReference: lead, leadVersion: 2, branchId: "b-1" },
          "t",
        ),
      ),
    ).toBe("forbidden");
    expect(
      await code(
        createBookingFromLead(
          env.DB,
          config(),
          null,
          { leadReference: lead, leadVersion: 2, branchId: "b-1" },
          "t",
        ),
      ),
    ).toBe("forbidden");
  });

  it("schedules only with a real time, needs reasons to close and never checks in manually", async () => {
    const lead = await qualifiedLead();
    const { reference } = await createBookingFromLead(
      env.DB,
      config(),
      mgr,
      { leadReference: lead, leadVersion: 2, branchId: "b-1" },
      "t",
    );
    expect(
      await code(transitionBooking(env.DB, mgr, { reference, to: "scheduled", version: 1 }, "t")),
    ).toBe("invalid");
    expect(
      await code(
        transitionBooking(
          env.DB,
          mgr,
          { reference, to: "scheduled", version: 1, scheduledAt: Date.now() - 2 * 86400_000 },
          "t",
        ),
      ),
    ).toBe("invalid");
    expect(
      await code(transitionBooking(env.DB, mgr, { reference, to: "checked_in", version: 1 }, "t")),
    ).toBe("transition_not_allowed");
    expect(
      await code(transitionBooking(env.DB, mgr, { reference, to: "cancelled", version: 1 }, "t")),
    ).toBe("invalid");
    expect(
      await code(
        transitionBooking(
          env.DB,
          mgr,
          { reference, to: "scheduled", version: 1, scheduledAt: Date.now() + 3600_000 },
          "t",
        ),
      ),
    ).toBe("ok");
    expect(
      await code(
        transitionBooking(
          env.DB,
          mgr,
          { reference, to: "scheduled", version: 2, scheduledAt: Date.now() + 7200_000 },
          "t",
        ),
      ),
    ).toBe("ok");
    const d = await getRepairDetail(env.DB, mgr, reference);
    expect(d!.timeline.map((e) => e.type)).toEqual([
      "booking.rescheduled",
      "booking.status_changed",
      "booking.created",
    ]);
    expect(d!.timeline[0]!.publicMessage).toMatch(/^Appointment confirmed for /);
  });
});

describe("physical intake and custody (doc 57)", () => {
  it("creates job, asset, intake, custody event and link atomically; unknown serial stays unknown", async () => {
    const ref = await scheduledBooking();
    const r = await checkIn(
      env.DB,
      mgr,
      intake(ref, { asset: { mode: "new", kind: "pack", serial: "n/a" } }),
      "t",
    );
    expect(r).toMatchObject({ holds: [], replayed: false });
    expect(r.assetTag).toMatch(/^AT-/);
    const a = await getAsset(env.DB, mgr, r.assetTag);
    expect(a).toMatchObject({
      serial: null,
      identificationStatus: "unknown",
      ownerKind: "customer",
      custodyState: "in_custody",
    });
    expect(a!.custody.map((c) => [c.sequence, c.type])).toEqual([[1, "received"]]);
    const d = await getRepairDetail(env.DB, mgr, ref);
    expect(d!.booking.status).toBe("checked_in");
    expect(d!.job!.status).toBe("checked_in");
    expect(d!.assets[0]).toMatchObject({
      tag: r.assetTag,
      condition: "intact",
      accessories: ["charger"],
    });
    // Customer property is owned by the guest lead, never by a placeholder user.
    const own = await env.DB.prepare(
      "SELECT owner_user_id, owner_lead_id FROM battery_assets WHERE internal_tag = ?",
    )
      .bind(r.assetTag)
      .first<{ owner_user_id: string | null; owner_lead_id: string | null }>();
    expect(own!.owner_user_id).toBeNull();
    expect(own!.owner_lead_id).not.toBeNull();
  });

  it("replays the same idempotency key without a second job or asset, even concurrently", async () => {
    const ref = await scheduledBooking();
    const input = intake(ref);
    const [x, y] = await Promise.all([
      checkIn(env.DB, mgr, input, "a"),
      checkIn(env.DB, mgr, input, "b"),
    ]);
    expect(x.jobId).toBe(y.jobId);
    expect(x.assetTag).toBe(y.assetTag);
    const again = await checkIn(env.DB, mgr, input, "c");
    expect(again).toMatchObject({ jobId: x.jobId, replayed: true });
    const n = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM repair_jobs j JOIN repair_bookings b ON b.id = j.booking_id WHERE b.reference = ?",
    )
      .bind(ref)
      .first<{ n: number }>();
    expect(n!.n).toBe(1);
    // A different key for an already checked-in booking is refused.
    expect(await code(checkIn(env.DB, mgr, intake(ref, { bookingVersion: 3 }), "d"))).toBe(
      "transition_not_allowed",
    );
  });

  it("puts reported or observed hazards and unknown ownership on hold automatically", async () => {
    const urgentRef = await scheduledBooking({
      safety: { heat: false, smoke: false, swelling: true, water: false, fire: false },
    });
    const u = await checkIn(env.DB, mgr, intake(urgentRef), "t");
    expect(u.holds).toEqual(["safety"]);
    expect((await getRepairDetail(env.DB, mgr, urgentRef))!.job).toMatchObject({
      status: "safety_hold",
      holdReturnStatus: "checked_in",
    });

    const hazRef = await scheduledBooking();
    const h = await checkIn(
      env.DB,
      mgr,
      intake(hazRef, { conditionCode: "swollen", ownership: "unknown" }),
      "t",
    );
    expect(h.holds.sort()).toEqual(["ownership", "safety"]);
    const asset = await getAsset(env.DB, mgr, h.assetTag);
    expect(asset!.ownerKind).toBe("unknown");
    expect(asset!.custody.map((c) => c.sequence)).toEqual([3, 2, 1]);
  });

  it("flags a possible duplicate serial for review without merging another owner's item", async () => {
    const r1 = await checkIn(
      env.DB,
      mgr,
      intake(await scheduledBooking(), {
        asset: { mode: "new", kind: "pack", serial: "DMX-0042-77" },
      }),
      "t",
    );
    const r2 = await checkIn(
      env.DB,
      mgr,
      intake(await scheduledBooking(), {
        asset: { mode: "new", kind: "pack", serial: "dmx 0042 77" },
      }),
      "t",
    );
    expect(r2.assetTag).not.toBe(r1.assetTag);
    expect(r2.holds).toEqual(["identity"]);
    expect((await getAsset(env.DB, mgr, r2.assetTag))!.identificationStatus).toBe("disputed");
    expect((await getAsset(env.DB, mgr, r1.assetTag))!.identificationStatus).toBe("recorded");
  });

  it("refuses re-intake of an item owned by someone else or still in custody", async () => {
    const first = await checkIn(env.DB, mgr, intake(await scheduledBooking()), "t");
    const v = (await getAsset(env.DB, mgr, first.assetTag))!.version;
    expect(
      await code(
        checkIn(
          env.DB,
          mgr,
          intake(await scheduledBooking(), {
            asset: { mode: "existing", tag: first.assetTag, version: v },
          }),
          "t",
        ),
      ),
    ).toBe("forbidden");
  });

  it("keeps custody history append-only and holds undeletable", async () => {
    const r = await checkIn(
      env.DB,
      mgr,
      intake(await scheduledBooking(), { conditionCode: "leaking" }),
      "t",
    );
    const id = (await env.DB.prepare("SELECT id FROM battery_assets WHERE internal_tag = ?")
      .bind(r.assetTag)
      .first<{ id: string }>())!.id;
    await expect(
      env.DB.prepare("UPDATE asset_custody_events SET reason = 'x' WHERE asset_id = ?")
        .bind(id)
        .run(),
    ).rejects.toThrow();
    await expect(
      env.DB.prepare("DELETE FROM asset_holds WHERE asset_id = ?").bind(id).run(),
    ).rejects.toThrow();
    await expect(env.DB.prepare("DELETE FROM repair_events").run()).rejects.toThrow();
  });
});

describe("holds and job control (docs 08, 57 §4)", () => {
  it("releasing one of two safety holds keeps the job held; the last release returns it", async () => {
    const ref = await scheduledBooking({
      safety: { heat: true, smoke: false, swelling: false, water: false, fire: false },
    });
    const r = await checkIn(env.DB, mgr, intake(ref), "t");
    let a = (await getAsset(env.DB, mgr, r.assetTag))!;
    await placeHold(
      env.DB,
      mgr,
      {
        assetTag: r.assetTag,
        assetVersion: a.version,
        type: "safety",
        reason: "technician_concern",
      },
      "t",
    );
    a = (await getAsset(env.DB, mgr, r.assetTag))!;
    const [h1, h2] = a.holds.filter((h) => h.state === "active");
    expect(
      await code(
        releaseHold(
          env.DB,
          mgr,
          {
            holdId: h1!.id,
            holdVersion: 1,
            assetVersion: a.version,
            reason: "Reviewed",
            evidenceRef: "",
          },
          "t",
        ),
      ),
    ).toBe("invalid");
    expect(
      await code(
        releaseHold(
          env.DB,
          limited,
          {
            holdId: h1!.id,
            holdVersion: 1,
            assetVersion: a.version,
            reason: "Reviewed",
            evidenceRef: "SR-1",
          },
          "t",
        ),
      ),
    ).toBe("forbidden");
    await releaseHold(
      env.DB,
      mgr,
      {
        holdId: h1!.id,
        holdVersion: 1,
        assetVersion: a.version,
        reason: "Reviewed",
        evidenceRef: "SR-1",
      },
      "t",
    );
    expect((await getRepairDetail(env.DB, mgr, ref))!.job!.status).toBe("safety_hold");
    a = (await getAsset(env.DB, mgr, r.assetTag))!;
    await releaseHold(
      env.DB,
      mgr,
      {
        holdId: h2!.id,
        holdVersion: 1,
        assetVersion: a.version,
        reason: "Reviewed",
        evidenceRef: "SR-2",
      },
      "t",
    );
    const d = await getRepairDetail(env.DB, mgr, ref);
    expect(d!.job).toMatchObject({ status: "checked_in", holdReturnStatus: null });
    expect(d!.timeline[0]!.type).toBe("job.safety_hold_released");
    // Released holds cannot be re-released or reactivated.
    a = (await getAsset(env.DB, mgr, r.assetTag))!;
    expect(
      await code(
        releaseHold(
          env.DB,
          mgr,
          {
            holdId: h1!.id,
            holdVersion: 2,
            assetVersion: a.version,
            reason: "x",
            evidenceRef: "y",
          },
          "t",
        ),
      ),
    ).toBe("transition_not_allowed");
    await expect(
      env.DB.prepare("UPDATE asset_holds SET state = 'active', released_at = NULL WHERE id = ?")
        .bind(h1!.id)
        .run(),
    ).rejects.toThrow();
  });

  it("placing a safety hold pauses an active job; concurrent placements serialize on the asset version", async () => {
    const ref = await scheduledBooking();
    const r = await checkIn(env.DB, mgr, intake(ref), "t");
    const a = (await getAsset(env.DB, mgr, r.assetTag))!;
    const results = await Promise.all([
      code(
        placeHold(
          env.DB,
          mgr,
          {
            assetTag: r.assetTag,
            assetVersion: a.version,
            type: "safety",
            reason: "technician_concern",
          },
          "a",
        ),
      ),
      code(
        placeHold(
          env.DB,
          mgr,
          { assetTag: r.assetTag, assetVersion: a.version, type: "quality", reason: "awaiting_qa" },
          "b",
        ),
      ),
    ]);
    expect(results.sort()).toEqual(["ok", "stale"]);
    const after = (await getAsset(env.DB, mgr, r.assetTag))!;
    expect(after.custody.map((c) => c.sequence)).toEqual([2, 1]);
  });

  it("identity holds need identity review authority", async () => {
    const r1 = await checkIn(
      env.DB,
      mgr,
      intake(await scheduledBooking(), {
        asset: { mode: "new", kind: "pack", serial: "IDH-9911" },
      }),
      "t",
    );
    const r2 = await checkIn(
      env.DB,
      mgr,
      intake(await scheduledBooking(), { asset: { mode: "new", kind: "pack", serial: "IDH9911" } }),
      "t",
    );
    expect(r1.holds).toEqual([]);
    const a = (await getAsset(env.DB, mgr, r2.assetTag))!;
    const hold = a.holds.find((h) => h.type === "identity")!;
    const noIdent = await insertUser("noident");
    await grant(noIdent, ["asset.hold.release", "asset.read"]);
    expect(
      await code(
        releaseHold(
          env.DB,
          adminOf(noIdent),
          {
            holdId: hold.id,
            holdVersion: 1,
            assetVersion: a.version,
            reason: "Checked label",
            evidenceRef: "photo-1",
          },
          "t",
        ),
      ),
    ).toBe("forbidden");
  });

  it("assigns only technicians of the job's branch; diagnosis needs an assigned technician", async () => {
    const ref = await scheduledBooking();
    await checkIn(env.DB, mgr, intake(ref), "t");
    let job = (await getRepairDetail(env.DB, mgr, ref))!.job!;
    expect(
      await code(
        transitionJob(
          env.DB,
          mgr,
          { bookingReference: ref, to: "diagnosing", version: job.version },
          "t",
        ),
      ),
    ).toBe("invalid");
    expect(
      await code(
        assignTechnician(
          env.DB,
          mgr,
          { bookingReference: ref, jobVersion: job.version, technicianId: otherBranchTech },
          "t",
        ),
      ),
    ).toBe("invalid");
    await assignTechnician(
      env.DB,
      mgr,
      { bookingReference: ref, jobVersion: job.version, technicianId: tech },
      "t",
    );
    job = (await getRepairDetail(env.DB, mgr, ref))!.job!;
    expect(
      await code(
        transitionJob(
          env.DB,
          mgr,
          { bookingReference: ref, to: "quality_check", version: job.version },
          "t",
        ),
      ),
    ).toBe("transition_not_allowed");
    expect(
      await code(
        transitionJob(
          env.DB,
          mgr,
          { bookingReference: ref, to: "diagnosing", version: job.version },
          "t",
        ),
      ),
    ).toBe("ok");
  });

  it("branch-scoped staff cannot read or act on another branch; lists are scoped", async () => {
    const ref = await scheduledBooking();
    const r = await checkIn(env.DB, mgr, intake(ref), "t");
    expect(await getRepairDetail(env.DB, scopedOther, ref)).toBeNull();
    expect(await getAsset(env.DB, scopedOther, r.assetTag)).toBeNull();
    expect((await listRepairs(env.DB, scopedOther)).map((x) => x.reference)).not.toContain(ref);
    expect((await listAssets(env.DB, scopedOther)).map((x) => x.tag)).not.toContain(r.assetTag);
    const a = (await getAsset(env.DB, mgr, r.assetTag))!;
    expect(
      await code(
        placeHold(
          env.DB,
          scopedOther,
          { assetTag: r.assetTag, assetVersion: a.version, type: "quality", reason: "awaiting_qa" },
          "t",
        ),
      ),
    ).toBe("not_found");
    expect((await listRepairs(env.DB, mgr)).map((x) => x.reference)).toContain(ref);
  });

  it("declining a held job needs supervisor hold authority and a reason", async () => {
    const ref = await scheduledBooking();
    await checkIn(env.DB, mgr, intake(ref, { conditionCode: "burnt" }), "t");
    const job = (await getRepairDetail(env.DB, mgr, ref))!.job!;
    expect(job.status).toBe("safety_hold");
    const diag = await insertUser("diag");
    await grant(diag, ["repairs.diagnose", "repairs.manage"]);
    expect(
      await code(
        transitionJob(
          env.DB,
          adminOf(diag),
          {
            bookingReference: ref,
            to: "declined",
            version: job.version,
            reason: "Unsafe to repair",
          },
          "t",
        ),
      ),
    ).toBe("forbidden");
    expect(
      await code(
        transitionJob(
          env.DB,
          mgr,
          { bookingReference: ref, to: "declined", version: job.version },
          "t",
        ),
      ),
    ).toBe("invalid");
    expect(
      await code(
        transitionJob(
          env.DB,
          mgr,
          {
            bookingReference: ref,
            to: "declined",
            version: job.version,
            reason: "Unsafe to repair",
          },
          "t",
        ),
      ),
    ).toBe("ok");
  });
});
