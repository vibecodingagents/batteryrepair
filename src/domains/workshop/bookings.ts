import type { ServerConfig } from "../../lib/env";
import { GuardedBatch, GuardFailedError } from "../../lib/db/guarded-batch";
import { includeDemo } from "../catalogue/visibility";
import type { Actor } from "../identity/actor";
import { REFERENCE_RE } from "../leads/rules";
import {
  assertBranch,
  audit,
  authorizeWorkshop,
  outbox,
  repairEvent,
  WorkshopError,
} from "./access";
import {
  BOOKING_CLOSE_STATES,
  BOOKING_REF_RE,
  BOOKING_TRANSITIONS,
  newReference,
  type BookingStatus,
} from "./rules";

/**
 * A branch can take bookings only when it is active and its readiness was
 * verified (doc 60). Demo branches are usable only where demo data is shown.
 */
export async function eligibleBranches(
  db: D1Database,
  config: ServerConfig,
): Promise<{ id: string; name: string; city: string }[]> {
  const { results } = await db
    .prepare(
      `SELECT b.id, b.name, c.name AS city FROM branches b JOIN cities c ON c.id = b.city_id
        WHERE (b.active = 1 AND b.readiness_verified_at IS NOT NULL AND b.is_demo = 0) OR (b.is_demo = 1 AND ?1 = 1)
        ORDER BY c.name, b.name LIMIT 100`,
    )
    .bind(includeDemo(config))
    .all<{ id: string; name: string; city: string }>();
  return results;
}

async function assertEligibleBranch(db: D1Database, config: ServerConfig, branchId: string) {
  const ok = (await eligibleBranches(db, config)).some((b) => b.id === branchId);
  if (!ok) throw new WorkshopError("branch_not_ready");
}

/**
 * Create the repair booking for a qualified/in-house lead (doc 08 step 6).
 * One booking per lead (unique lead_id); the lead moves to in_house in the
 * same guarded batch. Customer/guest ownership is carried from the lead.
 */
export async function createBookingFromLead(
  db: D1Database,
  config: ServerConfig,
  actor: Actor | null,
  input: { leadReference: string; leadVersion: number; branchId: string },
  requestId: string,
  now = Date.now(),
): Promise<{ reference: string }> {
  const scope = await authorizeWorkshop(db, actor, ["repairs.manage"]);
  assertBranch(scope, input.branchId);
  if (!REFERENCE_RE.test(input.leadReference)) throw new WorkshopError("not_found");
  const lead = await db
    .prepare(
      "SELECT id, status, version, customer_user_id, service_id, variant_id, kind, urgent_safety, is_demo FROM leads WHERE reference = ?",
    )
    .bind(input.leadReference)
    .first<{
      id: string;
      status: string;
      version: number;
      customer_user_id: string | null;
      service_id: string | null;
      variant_id: string | null;
      kind: string;
      urgent_safety: number;
      is_demo: number;
    }>();
  if (!lead) throw new WorkshopError("not_found");
  if (lead.version !== input.leadVersion) throw new WorkshopError("stale");
  if (lead.status !== "qualified" && lead.status !== "in_house")
    throw new WorkshopError("transition_not_allowed");
  if (lead.kind === "quote") throw new WorkshopError("transition_not_allowed");
  const existing = await db
    .prepare("SELECT reference FROM repair_bookings WHERE lead_id = ?")
    .bind(lead.id)
    .first<{ reference: string }>();
  if (existing) throw new WorkshopError("conflict");
  await assertEligibleBranch(db, config, input.branchId);

  const bookingId = crypto.randomUUID();
  const reference = newReference("RB");
  const a = scope.actor;
  try {
    await new GuardedBatch(db)
      .guarded(
        db
          .prepare(
            `UPDATE leads SET status = 'in_house', version = version + 1, updated_at = ?1
              WHERE id = ?2 AND version = ?3 AND status IN ('qualified','in_house')`,
          )
          .bind(now, lead.id, input.leadVersion),
        "lead_version",
      )
      .add(
        db
          .prepare(
            `INSERT INTO repair_bookings (id, reference, lead_id, customer_user_id, branch_id, service_id, variant_id, status, version, created_by, created_at, updated_at, is_demo)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'triage', 1, ?, ?, ?, ?)`,
          )
          .bind(
            bookingId,
            reference,
            lead.id,
            lead.customer_user_id,
            input.branchId,
            lead.service_id,
            lead.variant_id,
            a.userId,
            now,
            now,
            lead.is_demo,
          ),
      )
      .add(
        repairEvent(
          db,
          {
            bookingId,
            type: "booking.created",
            to: "triage",
            actorId: a.userId,
            publicMessage: "Your request is being reviewed by our workshop team.",
          },
          now,
        ),
      )
      .add(
        db
          .prepare(
            "INSERT INTO lead_events (id, lead_id, actor_id, type, from_status, to_status, details, occurred_at) VALUES (?, ?, ?, 'lead.booking_created', ?, 'in_house', ?, ?)",
          )
          .bind(
            crypto.randomUUID(),
            lead.id,
            a.userId,
            lead.status,
            JSON.stringify({ booking: reference }),
            now,
          ),
      )
      .add(
        audit(
          db,
          a.userId,
          "repair.booking_created",
          "repair_booking",
          bookingId,
          requestId,
          {
            lead: input.leadReference,
            branchId: input.branchId,
          },
          now,
        ),
      )
      .add(
        outbox(
          db,
          `booking.created:${bookingId}`,
          "booking.created",
          "repair_booking",
          bookingId,
          { urgent: lead.urgent_safety === 1 },
          now,
        ),
      )
      .run();
  } catch (err) {
    if (err instanceof GuardFailedError) throw new WorkshopError("stale");
    if (err instanceof Error && /UNIQUE.*lead_id/i.test(err.message))
      throw new WorkshopError("conflict");
    throw err;
  }
  return { reference };
}

const PUBLIC_MESSAGES: Partial<Record<BookingStatus, string>> = {
  needs_info: "We need a little more information. Our team will contact you.",
  triage: "Your request is being reviewed by our workshop team.",
  cancelled: "This booking has been cancelled.",
  declined: "We are unable to take on this repair. Our team will explain the reason.",
  no_show: "The appointment was missed. Contact us to arrange a new time.",
};

/** Pre-check-in booking transitions (doc 08). `checked_in` only via physical intake. */
export async function transitionBooking(
  db: D1Database,
  actor: Actor | null,
  input: {
    reference: string;
    to: BookingStatus;
    version: number;
    scheduledAt?: number;
    reason?: string;
  },
  requestId: string,
  now = Date.now(),
): Promise<void> {
  const scope = await authorizeWorkshop(db, actor, ["repairs.manage"]);
  if (!BOOKING_REF_RE.test(input.reference)) throw new WorkshopError("not_found");
  const b = await db
    .prepare("SELECT id, branch_id, status, version FROM repair_bookings WHERE reference = ?")
    .bind(input.reference)
    .first<{ id: string; branch_id: string; status: BookingStatus; version: number }>();
  if (!b) throw new WorkshopError("not_found");
  assertBranch(scope, b.branch_id);
  if (b.version !== input.version) throw new WorkshopError("stale");
  if (!BOOKING_TRANSITIONS[b.status].includes(input.to))
    throw new WorkshopError("transition_not_allowed");
  const reason = input.reason?.trim() || null;
  if (BOOKING_CLOSE_STATES.has(input.to) && !reason) throw new WorkshopError("invalid");
  let scheduledAt: number | null = null;
  if (input.to === "scheduled") {
    // Appointment must be a real staff-confirmed time, not in the past.
    if (
      !input.scheduledAt ||
      input.scheduledAt < now - 3600_000 ||
      input.scheduledAt > now + 180 * 86400_000
    )
      throw new WorkshopError("invalid");
    scheduledAt = input.scheduledAt;
  }
  const message =
    input.to === "scheduled"
      ? `Appointment confirmed for ${new Date(scheduledAt!).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })} IST.`
      : (PUBLIC_MESSAGES[input.to] ?? null);
  const a = scope.actor;
  try {
    await new GuardedBatch(db)
      .guarded(
        db
          .prepare(
            `UPDATE repair_bookings SET status = ?1, version = version + 1, updated_at = ?2,
                    scheduled_at = CASE WHEN ?1 = 'scheduled' THEN ?3 ELSE scheduled_at END,
                    close_reason = CASE WHEN ?1 IN ('cancelled','declined','no_show') THEN ?4 ELSE close_reason END
              WHERE id = ?5 AND status = ?6 AND version = ?7`,
          )
          .bind(input.to, now, scheduledAt, reason, b.id, b.status, input.version),
        "booking_version",
      )
      .add(
        repairEvent(
          db,
          {
            bookingId: b.id,
            type:
              b.status === "scheduled" && input.to === "scheduled"
                ? "booking.rescheduled"
                : "booking.status_changed",
            from: b.status,
            to: input.to,
            actorId: a.userId,
            publicMessage: message,
            internalNote: reason,
          },
          now,
        ),
      )
      .add(
        audit(
          db,
          a.userId,
          "repair.booking_status_changed",
          "repair_booking",
          b.id,
          requestId,
          {
            from: b.status,
            to: input.to,
          },
          now,
        ),
      )
      .run();
  } catch (err) {
    if (err instanceof GuardFailedError) throw new WorkshopError("stale");
    throw err;
  }
}
