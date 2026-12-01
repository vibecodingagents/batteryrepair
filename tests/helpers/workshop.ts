import { env } from "cloudflare:test";
import type { Actor } from "../../src/domains/identity/actor";
import { transitionLead } from "../../src/domains/leads/crm";
import { submitEnquiry } from "../../src/domains/leads/intake";
import { SERVICE_NOTICE_VERSION } from "../../src/domains/leads/rules";
import { WorkshopError } from "../../src/domains/workshop/access";
import { createBookingFromLead, transitionBooking } from "../../src/domains/workshop/bookings";
import { assignTechnician, checkIn, transitionJob } from "../../src/domains/workshop/intake";
import { getRepairDetail } from "../../src/domains/workshop/queries";
import { parseServerConfig } from "../../src/lib/env";
import { actor, insertUser } from "./fixtures";

export const config = () => parseServerConfig(env as unknown as Record<string, unknown>);
export const code = (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e: unknown) => (e instanceof WorkshopError ? e.code : String(e)),
  );

export async function grant(userId: string, perms: string[]) {
  for (const p of perms)
    await env.DB.prepare(
      "INSERT INTO user_permissions (id,user_id,permission,active,created_at) VALUES (?,?,?,1,0)",
    )
      .bind(crypto.randomUUID(), userId, p)
      .run();
}
export async function member(userId: string, role: string, branchId: string | null) {
  await env.DB.prepare(
    "INSERT INTO role_memberships (id,user_id,role,branch_scope,branch_id,active,created_at,updated_at) VALUES (?,?,?,?,?,1,0,0)",
  )
    .bind(crypto.randomUUID(), userId, role, branchId ?? "", branchId)
    .run();
}
export const adminOf = (id: string) =>
  actor(id, { roles: ["admin"], twoFactorEnabled: true, mfaAssured: true });

export async function staffWith(key: string, perms: string[]) {
  const id = await insertUser(key);
  await member(id, "admin", null);
  await grant(id, perms);
  return adminOf(id);
}

let seq = 0;
/** Qualified repair lead; pass a customer actor to link the lead to an account. */
export async function qualifiedLead(
  mgr: Actor,
  customer: Actor | null = null,
  over: Record<string, unknown> = {},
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
      name: "Helper Demo",
      phone: `93${String(10000000 + seq).slice(-8)}`,
      email: "",
      noticeAccepted: true,
      noticeVersion: SERVICE_NOTICE_VERSION,
      marketingOptIn: false,
      referralInterest: false,
      website: "",
      ...over,
    },
    { ip: `100.64.${Math.floor(seq / 250)}.${seq % 250}`, actor: customer, guestToken: null },
  );
  if (!r.ok) throw new Error(r.code);
  await transitionLead(env.DB, mgr, { reference: r.reference, to: "qualified", version: 1 }, "t");
  return r.reference;
}

/** Booking checked in, technician assigned and diagnosis started. Returns the booking reference. */
export async function jobInDiagnosis(
  mgr: Actor,
  technicianId: string,
  customer: Actor | null = null,
) {
  const lead = await qualifiedLead(mgr, customer);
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
  await checkIn(
    env.DB,
    mgr,
    {
      bookingReference: reference,
      bookingVersion: 2,
      idempotencyKey: crypto.randomUUID(),
      asset: { mode: "new", kind: "pack" },
      conditionCode: "intact",
      accessories: [],
      handedOverBy: "customer",
      ownership: "customer",
      acknowledgementRef: "DEMO-FORM",
      safetyClass: "high_voltage",
    },
    "t",
  );
  let job = (await getRepairDetail(env.DB, mgr, reference))!.job!;
  await assignTechnician(
    env.DB,
    mgr,
    { bookingReference: reference, jobVersion: job.version, technicianId },
    "t",
  );
  job = (await getRepairDetail(env.DB, mgr, reference))!.job!;
  await transitionJob(
    env.DB,
    mgr,
    { bookingReference: reference, to: "diagnosing", version: job.version },
    "t",
  );
  return reference;
}

export async function jobVersion(mgr: Actor, reference: string) {
  return (await getRepairDetail(env.DB, mgr, reference))!.job!;
}
