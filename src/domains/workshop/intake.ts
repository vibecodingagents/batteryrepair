import { GuardedBatch, GuardFailedError } from "../../lib/db/guarded-batch";
import type { Actor } from "../identity/actor";
import {
  assertBranch,
  audit,
  authorizeWorkshop,
  has,
  outbox,
  repairEvent,
  WorkshopError,
  type WorkshopScope,
} from "./access";
import {
  ASSET_TAG_RE,
  BOOKING_REF_RE,
  canPlaceSafetyHold,
  HAZARD_CONDITIONS,
  HOLD_REASONS,
  JOB_TERMINAL,
  JOB_TRANSITIONS,
  newReference,
  normalizeSerial,
  type AccessoryCode,
  type ConditionCode,
  type HoldType,
  type JobStatus,
} from "./rules";

export interface CheckInInput {
  bookingReference: string;
  bookingVersion: number;
  idempotencyKey: string;
  asset:
    | { mode: "existing"; tag: string; version: number }
    | {
        mode: "new";
        kind: "pack" | "module" | "serialized_component";
        manufacturer?: string;
        serial?: string;
      };
  conditionCode: ConditionCode;
  conditionSummary?: string;
  accessories: AccessoryCode[];
  handedOverBy: "customer" | "customer_representative" | "staff_pickup";
  ownership: "customer" | "unknown";
  ownershipEvidenceRef?: string;
  /** Reference to the customer's intake acknowledgment (signed form, assisted record). */
  acknowledgementRef: string;
  safetyClass: "high_voltage" | "low_voltage" | "unknown";
  storageLocation?: string;
}

interface PlannedHold {
  id: string;
  type: HoldType;
  reason: string;
}

/**
 * Physical intake (docs 08, 57 §3): creates the job, identifies the physical
 * battery (unknown serial stays NULL), records condition, accessories and
 * acknowledgment, starts custody history and places automatic holds — all in
 * one guarded D1 batch. Customer property creates no inventory row.
 * Replaying the same idempotency key returns the original job.
 */
export async function checkIn(
  db: D1Database,
  actor: Actor | null,
  input: CheckInInput,
  requestId: string,
  now = Date.now(),
): Promise<{ jobId: string; assetTag: string; holds: HoldType[]; replayed: boolean }> {
  const scope = await authorizeWorkshop(db, actor, ["asset.intake"]);
  if (!BOOKING_REF_RE.test(input.bookingReference)) throw new WorkshopError("not_found");
  const prior = await db
    .prepare(
      `SELECT i.job_id, a.internal_tag, j.branch_id FROM asset_intakes i JOIN battery_assets a ON a.id = i.asset_id
         JOIN repair_jobs j ON j.id = i.job_id WHERE i.idempotency_key = ?`,
    )
    .bind(input.idempotencyKey)
    .first<{ job_id: string; internal_tag: string; branch_id: string }>();
  if (prior) {
    assertBranch(scope, prior.branch_id);
    const { results } = await db
      .prepare(
        "SELECT h.type FROM asset_holds h JOIN battery_assets a ON a.id = h.asset_id WHERE a.internal_tag = ? AND h.state = 'active'",
      )
      .bind(prior.internal_tag)
      .all<{ type: HoldType }>();
    return {
      jobId: prior.job_id,
      assetTag: prior.internal_tag,
      holds: results.map((r) => r.type),
      replayed: true,
    };
  }

  const b = await db
    .prepare(
      `SELECT b.id, b.branch_id, b.status, b.version, b.customer_user_id, b.lead_id, b.variant_id, b.is_demo, l.urgent_safety
         FROM repair_bookings b LEFT JOIN leads l ON l.id = b.lead_id WHERE b.reference = ?`,
    )
    .bind(input.bookingReference)
    .first<{
      id: string;
      branch_id: string;
      status: string;
      version: number;
      customer_user_id: string | null;
      lead_id: string | null;
      variant_id: string | null;
      is_demo: number;
      urgent_safety: number | null;
    }>();
  if (!b) throw new WorkshopError("not_found");
  assertBranch(scope, b.branch_id);
  if (b.version !== input.bookingVersion) throw new WorkshopError("stale");
  if (b.status !== "scheduled") throw new WorkshopError("transition_not_allowed");
  if (!input.acknowledgementRef.trim()) throw new WorkshopError("invalid");

  // Ownership is carried from the canonical booking owner; never a placeholder user.
  const ownerKnown = input.ownership === "customer" && (b.customer_user_id || b.lead_id);
  const ownerKind = ownerKnown ? "customer" : "unknown";
  const ownerUserId = ownerKnown ? b.customer_user_id : null;
  const ownerLeadId = ownerKnown && !b.customer_user_id ? b.lead_id : null;

  const holds: PlannedHold[] = [];
  const hold = (type: HoldType, reason: string) =>
    holds.push({ id: crypto.randomUUID(), type, reason });
  if (b.urgent_safety === 1) hold("safety", "reported_hazard");
  else if (HAZARD_CONDITIONS.has(input.conditionCode)) hold("safety", "hazard_condition_at_intake");
  if (ownerKind === "unknown") hold("ownership", "ownership_unconfirmed");

  const jobId = crypto.randomUUID();
  const intakeId = crypto.randomUUID();
  const custodian = `branch:${b.branch_id}`;
  const a = scope.actor;
  const batch = new GuardedBatch(db);

  let assetId: string;
  let assetTag: string;
  let seq: number;
  if (input.asset.mode === "existing") {
    if (!ASSET_TAG_RE.test(input.asset.tag)) throw new WorkshopError("invalid");
    const ex = await db
      .prepare(
        `SELECT id, internal_tag, owner_kind, owner_user_id, owner_lead_id, custody_state, custody_sequence, version,
                active_transfer_id, active_disposition_id FROM battery_assets WHERE internal_tag = ?`,
      )
      .bind(input.asset.tag)
      .first<{
        id: string;
        internal_tag: string;
        owner_kind: string;
        owner_user_id: string | null;
        owner_lead_id: string | null;
        custody_state: string;
        custody_sequence: number;
        version: number;
        active_transfer_id: string | null;
        active_disposition_id: string | null;
      }>();
    if (!ex) throw new WorkshopError("not_found");
    // Re-intake only for the same owner's item that is not already held or moving.
    const sameOwner =
      ex.owner_kind === "customer" &&
      ((ex.owner_user_id !== null && ex.owner_user_id === b.customer_user_id) ||
        (ex.owner_lead_id !== null && ex.owner_lead_id === b.lead_id));
    if (!sameOwner) throw new WorkshopError("forbidden");
    if (ex.custody_state === "in_custody" || ex.custody_state === "in_transfer")
      throw new WorkshopError("conflict");
    if (ex.active_transfer_id || ex.active_disposition_id) throw new WorkshopError("conflict");
    if (ex.version !== input.asset.version) throw new WorkshopError("stale");
    assetId = ex.id;
    assetTag = ex.internal_tag;
    seq = ex.custody_sequence;
    batch.guarded(
      db
        .prepare(
          `UPDATE battery_assets SET custody_state = 'in_custody', current_branch_id = ?1, storage_location = ?2,
                  custody_sequence = custody_sequence + ?3, version = version + 1, updated_at = ?4
            WHERE id = ?5 AND version = ?6 AND custody_state NOT IN ('in_custody','in_transfer')
              AND active_transfer_id IS NULL AND active_disposition_id IS NULL`,
        )
        .bind(
          b.branch_id,
          input.storageLocation?.trim() || null,
          1 + holds.length,
          now,
          assetId,
          input.asset.version,
        ),
      "asset_version",
    );
  } else {
    const serial = input.asset.serial?.trim() || null;
    const normalized = normalizeSerial(serial);
    let identification: "unknown" | "recorded" | "disputed" = normalized ? "recorded" : "unknown";
    if (normalized) {
      // Possible duplicate → review; never merge on text similarity (doc 57 §2).
      const dup = await db
        .prepare("SELECT 1 AS ok FROM battery_assets WHERE serial_normalized = ? LIMIT 1")
        .bind(normalized)
        .first();
      if (dup) {
        identification = "disputed";
        hold("identity", "possible_duplicate_serial");
      }
    }
    assetId = crypto.randomUUID();
    assetTag = newReference("AT");
    seq = 0;
    batch.add(
      db
        .prepare(
          `INSERT INTO battery_assets (id, internal_tag, kind, product_id, variant_id, manufacturer, serial, serial_normalized, identification_status,
                                       owner_kind, owner_user_id, owner_lead_id, custody_state, current_branch_id, storage_location,
                                       custody_sequence, version, created_at, updated_at, is_demo)
           VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, 'in_custody', ?, ?, ?, 1, ?, ?, ?)`,
        )
        .bind(
          assetId,
          assetTag,
          input.asset.kind,
          b.variant_id,
          input.asset.manufacturer?.trim() || null,
          normalized ? serial : null,
          normalized,
          identification,
          ownerKind,
          ownerUserId,
          ownerLeadId,
          b.branch_id,
          input.storageLocation?.trim() || null,
          1 + holds.length,
          now,
          now,
          b.is_demo,
        ),
    );
  }

  const safetyHeld = holds.some((h) => h.type === "safety");
  batch
    .guarded(
      db
        .prepare(
          "UPDATE repair_bookings SET status = 'checked_in', version = version + 1, updated_at = ?1 WHERE id = ?2 AND version = ?3 AND status = 'scheduled'",
        )
        .bind(now, b.id, input.bookingVersion),
      "booking_version",
    )
    .add(
      db
        .prepare(
          `INSERT INTO repair_jobs (id, booking_id, branch_id, assigned_technician_id, safety_class, status, hold_return_status, job_kind, version, checked_in_at, updated_at, is_demo)
           VALUES (?, ?, ?, NULL, ?, ?, ?, 'original', 1, ?, ?, ?)`,
        )
        .bind(
          jobId,
          b.id,
          b.branch_id,
          input.safetyClass,
          safetyHeld ? "safety_hold" : "checked_in",
          safetyHeld ? "checked_in" : null,
          now,
          now,
          b.is_demo,
        ),
    )
    .add(
      db
        .prepare(
          `INSERT INTO asset_intakes (id, asset_id, job_id, receiving_branch_id, received_by, received_at, condition_code, condition_summary,
                                      accessories, handed_over_by, ownership_evidence_ref, acknowledgement_ref, idempotency_key, version)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        )
        .bind(
          intakeId,
          assetId,
          jobId,
          b.branch_id,
          a.userId,
          now,
          input.conditionCode,
          input.conditionSummary?.trim() || null,
          JSON.stringify([...new Set(input.accessories)].sort()),
          input.handedOverBy,
          input.ownershipEvidenceRef?.trim() || null,
          input.acknowledgementRef.trim(),
          input.idempotencyKey,
        ),
    )
    .add(
      db
        .prepare(
          `INSERT INTO asset_custody_events (id, asset_id, sequence, event_type, from_custodian, to_custodian, actor_id, occurred_at, recorded_at, intake_id, idempotency_key)
           VALUES (?, ?, ?, 'received', ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          assetId,
          seq + 1,
          input.handedOverBy === "staff_pickup" ? "staff_pickup" : "owner",
          custodian,
          a.userId,
          now,
          now,
          intakeId,
          `intake:${input.idempotencyKey}`,
        ),
    )
    .add(
      db
        .prepare(
          "INSERT INTO asset_job_links (id, job_id, asset_id, role, linked_at, actor_id, event_key) VALUES (?, ?, ?, 'received', ?, ?, ?)",
        )
        .bind(crypto.randomUUID(), jobId, assetId, now, a.userId, `received:${jobId}:${assetId}`),
    );
  holds.forEach((h, i) => {
    batch
      .add(
        db
          .prepare(
            "INSERT INTO asset_holds (id, asset_id, type, reason_code, state, placed_by, placed_at, evidence_ref, version) VALUES (?, ?, ?, ?, 'active', ?, ?, ?, 1)",
          )
          .bind(h.id, assetId, h.type, h.reason, a.userId, now, `intake:${intakeId}`),
      )
      .add(
        db
          .prepare(
            `INSERT INTO asset_custody_events (id, asset_id, sequence, event_type, from_custodian, to_custodian, actor_id, occurred_at, recorded_at, hold_id, reason, idempotency_key)
             VALUES (?, ?, ?, 'hold_placed', ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            crypto.randomUUID(),
            assetId,
            seq + 2 + i,
            custodian,
            custodian,
            a.userId,
            now,
            now,
            h.id,
            h.reason,
            `hold:${h.id}`,
          ),
      );
  });
  batch
    .add(
      repairEvent(
        db,
        {
          bookingId: b.id,
          jobId,
          type: "job.checked_in",
          from: "scheduled",
          to: safetyHeld ? "safety_hold" : "checked_in",
          actorId: a.userId,
          publicMessage: safetyHeld
            ? "We have received your battery. It is held for a safety review before any work starts."
            : "We have received your battery at the workshop.",
        },
        now,
      ),
    )
    .add(
      audit(
        db,
        a.userId,
        "repair.checked_in",
        "repair_job",
        jobId,
        requestId,
        {
          booking: input.bookingReference,
          asset: assetTag,
          holds: holds.map((h) => h.type),
        },
        now,
      ),
    )
    .add(
      outbox(
        db,
        `job.checked_in:${jobId}`,
        "job.checked_in",
        "repair_job",
        jobId,
        {
          safety_hold: safetyHeld,
        },
        now,
      ),
    );

  try {
    await batch.run();
  } catch (err) {
    if (
      err instanceof GuardFailedError ||
      (err instanceof Error && /UNIQUE.*(idempotency_key|booking_id)/i.test(err.message))
    ) {
      // A concurrent retry with the same key (or a second intake for this booking) won.
      const winner = await db
        .prepare(
          "SELECT i.job_id, a.internal_tag FROM asset_intakes i JOIN battery_assets a ON a.id = i.asset_id WHERE i.idempotency_key = ?",
        )
        .bind(input.idempotencyKey)
        .first<{ job_id: string; internal_tag: string }>();
      if (winner)
        return { jobId: winner.job_id, assetTag: winner.internal_tag, holds: [], replayed: true };
      throw new WorkshopError("stale");
    }
    throw err;
  }
  return { jobId, assetTag, holds: holds.map((h) => h.type), replayed: false };
}

async function loadAsset(db: D1Database, scope: WorkshopScope, tag: string) {
  if (!ASSET_TAG_RE.test(tag)) throw new WorkshopError("not_found");
  const asset = await db
    .prepare(
      "SELECT id, current_branch_id, custody_state, custody_sequence, version FROM battery_assets WHERE internal_tag = ?",
    )
    .bind(tag)
    .first<{
      id: string;
      current_branch_id: string | null;
      custody_state: string;
      custody_sequence: number;
      version: number;
    }>();
  if (!asset) throw new WorkshopError("not_found");
  assertBranch(scope, asset.current_branch_id);
  return asset;
}

async function activeJobForAsset(db: D1Database, assetId: string) {
  return db
    .prepare(
      `SELECT j.id, j.booking_id, j.status, j.version FROM asset_job_links l JOIN repair_jobs j ON j.id = l.job_id
        WHERE l.asset_id = ? AND j.status NOT IN ('completed','cancelled','declined','rejected','expired') ORDER BY j.checked_in_at DESC LIMIT 1`,
    )
    .bind(assetId)
    .first<{ id: string; booking_id: string; status: JobStatus; version: number }>();
}

/**
 * Place a quantity-free restriction (doc 57 §4). A safety hold also moves the
 * linked active job to safety_hold, remembering where to return.
 */
export async function placeHold(
  db: D1Database,
  actor: Actor | null,
  input: {
    assetTag: string;
    assetVersion: number;
    type: HoldType;
    reason: string;
    evidenceRef?: string;
  },
  requestId: string,
  now = Date.now(),
): Promise<{ holdId: string }> {
  const scope = await authorizeWorkshop(db, actor, ["asset.hold.place"]);
  if (!HOLD_REASONS[input.type]?.includes(input.reason)) throw new WorkshopError("invalid");
  const asset = await loadAsset(db, scope, input.assetTag);
  if (asset.version !== input.assetVersion) throw new WorkshopError("stale");
  const job = input.type === "safety" ? await activeJobForAsset(db, asset.id) : null;
  const holdId = crypto.randomUUID();
  const custodian = asset.current_branch_id ? `branch:${asset.current_branch_id}` : null;
  const a = scope.actor;
  const batch = new GuardedBatch(db)
    .guarded(
      db
        .prepare(
          "UPDATE battery_assets SET custody_sequence = custody_sequence + 1, version = version + 1, updated_at = ?1 WHERE id = ?2 AND version = ?3",
        )
        .bind(now, asset.id, input.assetVersion),
      "asset_version",
    )
    .add(
      db
        .prepare(
          "INSERT INTO asset_holds (id, asset_id, type, reason_code, state, placed_by, placed_at, evidence_ref, version) VALUES (?, ?, ?, ?, 'active', ?, ?, ?, 1)",
        )
        .bind(
          holdId,
          asset.id,
          input.type,
          input.reason,
          a.userId,
          now,
          input.evidenceRef?.trim() || null,
        ),
    )
    .add(
      db
        .prepare(
          `INSERT INTO asset_custody_events (id, asset_id, sequence, event_type, from_custodian, to_custodian, actor_id, occurred_at, recorded_at, hold_id, reason, idempotency_key)
           VALUES (?, ?, ?, 'hold_placed', ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          asset.id,
          asset.custody_sequence + 1,
          custodian,
          custodian,
          a.userId,
          now,
          now,
          holdId,
          input.reason,
          `hold:${holdId}`,
        ),
    )
    .add(
      audit(
        db,
        a.userId,
        "asset.hold_placed",
        "battery_asset",
        asset.id,
        requestId,
        {
          type: input.type,
          reason: input.reason,
        },
        now,
      ),
    );
  if (job && canPlaceSafetyHold(job.status)) {
    batch
      .guarded(
        db
          .prepare(
            "UPDATE repair_jobs SET status = 'safety_hold', hold_return_status = ?1, version = version + 1, updated_at = ?2 WHERE id = ?3 AND status = ?1 AND version = ?4",
          )
          .bind(job.status, now, job.id, job.version),
        "job_version",
      )
      .add(
        repairEvent(
          db,
          {
            bookingId: job.booking_id,
            jobId: job.id,
            type: "job.safety_hold",
            from: job.status,
            to: "safety_hold",
            actorId: a.userId,
            publicMessage: "Work is paused while our team completes a safety review.",
            internalNote: input.reason,
          },
          now,
        ),
      );
  }
  try {
    await batch.run();
  } catch (err) {
    if (err instanceof GuardFailedError) throw new WorkshopError("stale");
    throw err;
  }
  return { holdId };
}

/**
 * Release one hold with designated authority and evidence. Other holds stay
 * in force; the job leaves safety_hold only when no active safety hold remains
 * on any of its assets (checked inside the same batch).
 */
export async function releaseHold(
  db: D1Database,
  actor: Actor | null,
  input: {
    holdId: string;
    holdVersion: number;
    assetVersion: number;
    reason: string;
    evidenceRef: string;
  },
  requestId: string,
  now = Date.now(),
): Promise<void> {
  const scope = await authorizeWorkshop(db, actor, ["asset.hold.release"]);
  if (!input.reason.trim() || !input.evidenceRef.trim()) throw new WorkshopError("invalid");
  const h = await db
    .prepare(
      `SELECT h.id, h.type, h.state, h.version, h.placed_by, a.id AS asset_id, a.internal_tag, a.current_branch_id, a.custody_sequence, a.version AS asset_version
         FROM asset_holds h JOIN battery_assets a ON a.id = h.asset_id WHERE h.id = ?`,
    )
    .bind(input.holdId)
    .first<{
      id: string;
      type: HoldType;
      state: string;
      version: number;
      placed_by: string | null;
      asset_id: string;
      internal_tag: string;
      current_branch_id: string | null;
      custody_sequence: number;
      asset_version: number;
    }>();
  if (!h) throw new WorkshopError("not_found");
  assertBranch(scope, h.current_branch_id);
  if (h.type === "identity" && !has(scope, "asset.identity.review"))
    throw new WorkshopError("forbidden");
  if (h.state !== "active") throw new WorkshopError("transition_not_allowed");
  if (h.version !== input.holdVersion || h.asset_version !== input.assetVersion)
    throw new WorkshopError("stale");
  const job = h.type === "safety" ? await activeJobForAsset(db, h.asset_id) : null;
  const custodian = h.current_branch_id ? `branch:${h.current_branch_id}` : null;
  const a = scope.actor;
  const batch = new GuardedBatch(db)
    .guarded(
      db
        .prepare(
          `UPDATE asset_holds SET state = 'released', released_by = ?1, released_at = ?2, release_reason = ?3, release_evidence_ref = ?4, version = version + 1
            WHERE id = ?5 AND state = 'active' AND version = ?6`,
        )
        .bind(
          a.userId,
          now,
          input.reason.trim(),
          input.evidenceRef.trim(),
          h.id,
          input.holdVersion,
        ),
      "hold_version",
    )
    .guarded(
      db
        .prepare(
          "UPDATE battery_assets SET custody_sequence = custody_sequence + 1, version = version + 1, updated_at = ?1 WHERE id = ?2 AND version = ?3",
        )
        .bind(now, h.asset_id, input.assetVersion),
      "asset_version",
    )
    .add(
      db
        .prepare(
          `INSERT INTO asset_custody_events (id, asset_id, sequence, event_type, from_custodian, to_custodian, actor_id, occurred_at, recorded_at, hold_id, reason, evidence_ref, idempotency_key)
           VALUES (?, ?, ?, 'hold_released', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          h.asset_id,
          h.custody_sequence + 1,
          custodian,
          custodian,
          a.userId,
          now,
          now,
          h.id,
          input.reason.trim(),
          input.evidenceRef.trim(),
          `hold-release:${h.id}`,
        ),
    )
    .add(
      audit(
        db,
        a.userId,
        "asset.hold_released",
        "battery_asset",
        h.asset_id,
        requestId,
        {
          holdId: h.id,
          type: h.type,
        },
        now,
      ),
    );
  if (job && job.status === "safety_hold") {
    // Conditional, not guarded: returns the job only if no safety hold remains.
    batch.add(
      db
        .prepare(
          `UPDATE repair_jobs SET status = hold_return_status, hold_return_status = NULL, version = version + 1, updated_at = ?1
            WHERE id = ?2 AND status = 'safety_hold' AND version = ?3
              AND NOT EXISTS (SELECT 1 FROM asset_holds x JOIN asset_job_links l ON l.asset_id = x.asset_id
                               WHERE l.job_id = ?2 AND x.type = 'safety' AND x.state = 'active')`,
        )
        .bind(now, job.id, job.version),
    );
    batch.add(
      db
        .prepare(
          `INSERT INTO repair_events (id, booking_id, job_id, event_type, from_status, to_status, actor_id, public_message, internal_note, occurred_at)
           SELECT ?1, ?2, ?3, 'job.safety_hold_released', 'safety_hold', status, ?4, 'The safety review is complete and work can continue.', ?5, ?6
             FROM repair_jobs WHERE id = ?3 AND status <> 'safety_hold' AND version = ?7`,
        )
        .bind(
          crypto.randomUUID(),
          job.booking_id,
          job.id,
          a.userId,
          input.reason.trim(),
          now,
          job.version + 1,
        ),
    );
  }
  try {
    await batch.run();
  } catch (err) {
    if (err instanceof GuardFailedError) throw new WorkshopError("stale");
    throw err;
  }
}

/** Assign (or reassign) the technician; must work at the job's branch or be an unscoped admin. */
export async function assignTechnician(
  db: D1Database,
  actor: Actor | null,
  input: { bookingReference: string; jobVersion: number; technicianId: string },
  requestId: string,
  now = Date.now(),
): Promise<void> {
  const scope = await authorizeWorkshop(db, actor, ["repairs.manage"]);
  const job = await jobForBooking(db, scope, input.bookingReference);
  if (JOB_TERMINAL.has(job.status)) throw new WorkshopError("transition_not_allowed");
  if (job.version !== input.jobVersion) throw new WorkshopError("stale");
  const eligible = await db
    .prepare(
      `SELECT 1 AS ok FROM role_memberships m JOIN profiles p ON p.id = m.user_id AND p.status = 'active'
        WHERE m.user_id = ?1 AND m.active = 1
          AND ((m.role IN ('technician','staff') AND m.branch_id = ?2) OR (m.role IN ('super_admin','admin') AND m.branch_id IS NULL))
        LIMIT 1`,
    )
    .bind(input.technicianId, job.branch_id)
    .first();
  if (!eligible) throw new WorkshopError("invalid");
  const a = scope.actor;
  try {
    await new GuardedBatch(db)
      .guarded(
        db
          .prepare(
            "UPDATE repair_jobs SET assigned_technician_id = ?1, version = version + 1, updated_at = ?2 WHERE id = ?3 AND version = ?4",
          )
          .bind(input.technicianId, now, job.id, input.jobVersion),
        "job_version",
      )
      .add(
        repairEvent(
          db,
          {
            bookingId: job.booking_id,
            jobId: job.id,
            type: "job.technician_assigned",
            actorId: a.userId,
          },
          now,
        ),
      )
      .add(
        audit(
          db,
          a.userId,
          "repair.technician_assigned",
          "repair_job",
          job.id,
          requestId,
          {
            technician: input.technicianId,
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

async function jobForBooking(db: D1Database, scope: WorkshopScope, reference: string) {
  if (!BOOKING_REF_RE.test(reference)) throw new WorkshopError("not_found");
  const job = await db
    .prepare(
      `SELECT j.id, j.booking_id, j.branch_id, j.status, j.version, j.assigned_technician_id
         FROM repair_jobs j JOIN repair_bookings b ON b.id = j.booking_id WHERE b.reference = ?`,
    )
    .bind(reference)
    .first<{
      id: string;
      booking_id: string;
      branch_id: string;
      status: JobStatus;
      version: number;
      assigned_technician_id: string | null;
    }>();
  if (!job) throw new WorkshopError("not_found");
  assertBranch(scope, job.branch_id);
  return job;
}

/**
 * Manual job transitions released in this slice. Quote, approval, QA and
 * handover transitions are only reachable through their own services.
 */
const MANUAL: Partial<Record<JobStatus, JobStatus[]>> = {
  checked_in: ["diagnosing"],
  diagnosing: ["declined"],
  safety_hold: ["declined"],
};

export async function transitionJob(
  db: D1Database,
  actor: Actor | null,
  input: { bookingReference: string; to: JobStatus; version: number; reason?: string },
  requestId: string,
  now = Date.now(),
): Promise<void> {
  const scope = await authorizeWorkshop(db, actor, ["repairs.manage", "repairs.diagnose"]);
  const job = await jobForBooking(db, scope, input.bookingReference);
  if (job.version !== input.version) throw new WorkshopError("stale");
  const allowed = MANUAL[job.status] ?? [];
  if (!allowed.includes(input.to)) throw new WorkshopError("transition_not_allowed");
  if (job.status !== "safety_hold" && !JOB_TRANSITIONS[job.status].includes(input.to))
    throw new WorkshopError("transition_not_allowed");
  const reason = input.reason?.trim() || null;
  if (input.to === "declined") {
    if (!reason) throw new WorkshopError("invalid");
    // Declining needs workshop management authority; a supervisor decides on held jobs.
    if (!has(scope, "repairs.manage")) throw new WorkshopError("forbidden");
    if (job.status === "safety_hold" && !has(scope, "asset.hold.release"))
      throw new WorkshopError("forbidden");
  }
  if (input.to === "diagnosing" && !job.assigned_technician_id) throw new WorkshopError("invalid");
  const a = scope.actor;
  try {
    await new GuardedBatch(db)
      .guarded(
        db
          .prepare(
            `UPDATE repair_jobs SET status = ?1, hold_return_status = NULL, version = version + 1, updated_at = ?2,
                    close_reason = CASE WHEN ?1 = 'declined' THEN ?3 ELSE close_reason END
              WHERE id = ?4 AND status = ?5 AND version = ?6`,
          )
          .bind(input.to, now, reason, job.id, job.status, input.version),
        "job_version",
      )
      .add(
        repairEvent(
          db,
          {
            bookingId: job.booking_id,
            jobId: job.id,
            type: "job.status_changed",
            from: job.status,
            to: input.to,
            actorId: a.userId,
            publicMessage:
              input.to === "diagnosing"
                ? "A technician has started assessing your battery."
                : "We are unable to continue with this repair. Our team will contact you.",
            internalNote: reason,
          },
          now,
        ),
      )
      .add(
        audit(
          db,
          a.userId,
          "repair.job_status_changed",
          "repair_job",
          job.id,
          requestId,
          {
            from: job.status,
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
