import { GuardedBatch, GuardFailedError } from "../../lib/db/guarded-batch";
import type { Actor } from "../identity/actor";
import {
  assertJob,
  audit,
  authorizeJobWorker,
  authorizeWorkshop,
  outbox,
  repairEvent,
  WorkshopError,
  type WorkshopScope,
} from "./access";
import {
  PAYMENT_POLICY_VERSION,
  QA_CHECKLIST,
  QA_CHECKLIST_VERSION,
  type QaCode,
} from "./policies";
import { sha256Hex } from "./quotes";
import { ACCESSORY_CODES, BOOKING_REF_RE, type AccessoryCode, type JobStatus } from "./rules";

/**
 * Repair work, parts requests, QA and handover (docs 05, 08, 57 §3, 50 §6.1).
 * Parts can only be requested until PARTS-RECEIVING adds stock movements.
 * Completion happens only through a handover that releases each battery to
 * its owner with the recipient verified (account self-service or reviewed
 * assisted record), inside one guarded batch.
 */
interface JobRow {
  id: string;
  booking_id: string;
  branch_id: string;
  status: JobStatus;
  version: number;
  assigned_technician_id: string | null;
  customer_user_id: string | null;
  lead_id: string | null;
}

async function loadJob(
  db: D1Database,
  scope: WorkshopScope | null,
  reference: string,
): Promise<JobRow> {
  if (!BOOKING_REF_RE.test(reference)) throw new WorkshopError("not_found");
  const job = await db
    .prepare(
      `SELECT j.id, j.booking_id, j.branch_id, j.status, j.version, j.assigned_technician_id, b.customer_user_id, b.lead_id
         FROM repair_jobs j JOIN repair_bookings b ON b.id = j.booking_id WHERE b.reference = ?`,
    )
    .bind(reference)
    .first<JobRow>();
  if (!job) throw new WorkshopError("not_found");
  if (scope) assertJob(scope, job);
  return job;
}

const WORK_TRANSITIONS: Partial<Record<JobStatus, JobStatus[]>> = {
  approved: ["repair_in_progress", "parts_pending"],
  repair_in_progress: ["parts_pending", "quality_check"],
  parts_pending: ["repair_in_progress"],
};
const WORK_MESSAGES: Partial<Record<JobStatus, string>> = {
  repair_in_progress: "The repair is in progress.",
  parts_pending: "We are waiting for parts for your repair.",
  quality_check: "The repair is done and is going through final checks.",
};

/** Technician/manager work transitions on approved work. */
export async function workTransition(
  db: D1Database,
  actor: Actor | null,
  input: { bookingReference: string; to: JobStatus; version: number },
  requestId: string,
  now = Date.now(),
): Promise<void> {
  const scope = await authorizeJobWorker(db, actor, ["repairs.diagnose", "repairs.manage"]);
  const job = await loadJob(db, scope, input.bookingReference);
  if (job.version !== input.version) throw new WorkshopError("stale");
  if (!(WORK_TRANSITIONS[job.status] ?? []).includes(input.to))
    throw new WorkshopError("transition_not_allowed");
  if (input.to === "quality_check") {
    // Something must have been recorded since the last QA attempt.
    const ok = await db
      .prepare(
        `SELECT 1 AS ok FROM job_work_logs w WHERE w.job_id = ?1
            AND w.occurred_at >= COALESCE((SELECT MAX(occurred_at) FROM qa_checks WHERE job_id = ?1), 0) LIMIT 1`,
      )
      .bind(job.id)
      .first();
    if (!ok) throw new WorkshopError("invalid");
  }
  const a = scope.actor;
  try {
    await new GuardedBatch(db)
      .guarded(
        db
          .prepare(
            "UPDATE repair_jobs SET status = ?1, version = version + 1, updated_at = ?2 WHERE id = ?3 AND status = ?4 AND version = ?5",
          )
          .bind(input.to, now, job.id, job.status, input.version),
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
            publicMessage: WORK_MESSAGES[input.to] ?? null,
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
          { from: job.status, to: input.to },
          now,
        ),
      )
      .run();
  } catch (err) {
    if (err instanceof GuardFailedError) throw new WorkshopError("stale");
    throw err;
  }
}

/** Append-only work record (what was done). Technical procedures are kept outside this app. */
export async function logWork(
  db: D1Database,
  actor: Actor | null,
  input: { bookingReference: string; summary: string },
  requestId: string,
  now = Date.now(),
): Promise<void> {
  const scope = await authorizeJobWorker(db, actor, ["repairs.diagnose", "repairs.manage"]);
  const job = await loadJob(db, scope, input.bookingReference);
  if (job.status !== "repair_in_progress" && job.status !== "parts_pending")
    throw new WorkshopError("transition_not_allowed");
  const summary = input.summary.trim();
  if (!summary || summary.length > 1000) throw new WorkshopError("invalid");
  const a = scope.actor;
  await db.batch([
    db
      .prepare(
        "INSERT INTO job_work_logs (id, job_id, actor_id, summary, occurred_at) VALUES (?, ?, ?, ?, ?)",
      )
      .bind(crypto.randomUUID(), job.id, a.userId, summary, now),
    audit(db, a.userId, "repair.work_logged", "repair_job", job.id, requestId, {}, now),
  ]);
}

/** Parts request only: issuing stock needs PARTS-RECEIVING (doc 59). */
export async function requestPart(
  db: D1Database,
  actor: Actor | null,
  input: { bookingReference: string; description: string; quantity: number },
  requestId: string,
  now = Date.now(),
): Promise<void> {
  const scope = await authorizeJobWorker(db, actor, ["repairs.diagnose", "repairs.manage"]);
  const job = await loadJob(db, scope, input.bookingReference);
  if (!["approved", "repair_in_progress", "parts_pending"].includes(job.status))
    throw new WorkshopError("transition_not_allowed");
  const description = input.description.trim();
  if (
    !description ||
    description.length > 200 ||
    !Number.isInteger(input.quantity) ||
    input.quantity < 1 ||
    input.quantity > 1000
  )
    throw new WorkshopError("invalid");
  const a = scope.actor;
  await db.batch([
    db
      .prepare(
        "INSERT INTO job_parts (id, job_id, product_id, description, quantity, status, requested_by, requested_at, version) VALUES (?, ?, NULL, ?, ?, 'requested', ?, ?, 1)",
      )
      .bind(crypto.randomUUID(), job.id, description, input.quantity, a.userId, now),
    repairEvent(
      db,
      {
        bookingId: job.booking_id,
        jobId: job.id,
        type: "parts.requested",
        actorId: a.userId,
        internalNote: `${input.quantity} × ${description}`,
      },
      now,
    ),
    audit(
      db,
      a.userId,
      "repair.part_requested",
      "repair_job",
      job.id,
      requestId,
      { quantity: input.quantity },
      now,
    ),
  ]);
}

export { QA_CHECKLIST, type QaCode } from "./policies";

/**
 * QA by an authorized reviewer who is not the assigned technician and did
 * not log work on this job. Pass requires the full checklist and no active
 * hold; fail returns the job to repair with a reason.
 */
export async function recordQa(
  db: D1Database,
  actor: Actor | null,
  input: {
    bookingReference: string;
    jobVersion: number;
    result: "pass" | "fail";
    checklist: QaCode[];
    notes?: string;
  },
  requestId: string,
  now = Date.now(),
): Promise<void> {
  const scope = await authorizeWorkshop(db, actor, ["repairs.qa"]);
  const job = await loadJob(db, scope, input.bookingReference);
  if (job.version !== input.jobVersion) throw new WorkshopError("stale");
  if (job.status !== "quality_check") throw new WorkshopError("transition_not_allowed");
  const a = scope.actor;
  if (job.assigned_technician_id === a.userId) throw new WorkshopError("forbidden");
  const workedOn = await db
    .prepare("SELECT 1 AS ok FROM job_work_logs WHERE job_id = ? AND actor_id = ? LIMIT 1")
    .bind(job.id, a.userId)
    .first();
  if (workedOn) throw new WorkshopError("forbidden");
  const checklist = [...new Set(input.checklist)]
    .filter((c) => (QA_CHECKLIST as readonly string[]).includes(c))
    .sort();
  const notes = input.notes?.trim() || null;
  if (input.result === "pass" && checklist.length !== QA_CHECKLIST.length)
    throw new WorkshopError("invalid");
  if (input.result === "fail" && !notes) throw new WorkshopError("invalid");
  if (input.result === "pass") {
    const held = await db
      .prepare(
        "SELECT 1 AS ok FROM asset_holds h JOIN asset_job_links l ON l.asset_id = h.asset_id WHERE l.job_id = ? AND h.state = 'active' LIMIT 1",
      )
      .bind(job.id)
      .first();
    if (held) throw new WorkshopError("blocked_by_hold");
  }
  const attempt =
    ((
      await db
        .prepare("SELECT COALESCE(MAX(attempt), 0) AS n FROM qa_checks WHERE job_id = ?")
        .bind(job.id)
        .first<{ n: number }>()
    )?.n ?? 0) + 1;
  const to: JobStatus = input.result === "pass" ? "ready" : "repair_in_progress";
  try {
    await new GuardedBatch(db)
      .add(
        db
          .prepare(
            "INSERT INTO qa_checks (id, job_id, attempt, result, checklist, notes, reviewer_id, occurred_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
          )
          .bind(
            crypto.randomUUID(),
            job.id,
            attempt,
            input.result,
            JSON.stringify(checklist),
            notes,
            a.userId,
            now,
          ),
      )
      .guarded(
        db
          .prepare(
            `UPDATE repair_jobs SET status = ?1, version = version + 1, updated_at = ?2
              WHERE id = ?3 AND status = 'quality_check' AND version = ?4
                AND (?1 <> 'ready' OR NOT EXISTS (SELECT 1 FROM asset_holds h JOIN asset_job_links l ON l.asset_id = h.asset_id WHERE l.job_id = ?3 AND h.state = 'active'))`,
          )
          .bind(to, now, job.id, input.jobVersion),
        "job_version",
      )
      .add(
        repairEvent(
          db,
          {
            bookingId: job.booking_id,
            jobId: job.id,
            type: input.result === "pass" ? "qa.passed" : "qa.failed",
            from: "quality_check",
            to,
            actorId: a.userId,
            publicMessage:
              input.result === "pass"
                ? "Your battery has passed our final checks and is ready for collection."
                : null,
            internalNote: notes,
          },
          now,
        ),
      )
      .add(
        audit(
          db,
          a.userId,
          `repair.qa_${input.result}`,
          "repair_job",
          job.id,
          requestId,
          { attempt, checklistVersion: QA_CHECKLIST_VERSION },
          now,
        ),
      )
      .add(
        outbox(db, `qa:${job.id}:${attempt}`, `qa.${input.result}`, "repair_job", job.id, {}, now),
      )
      .run();
  } catch (err) {
    if (err instanceof GuardFailedError) throw new WorkshopError("stale");
    if (err instanceof Error && /UNIQUE/i.test(err.message)) throw new WorkshopError("stale");
    throw err;
  }
}

// ---- Handover --------------------------------------------------------------

const UNREPAIRED_RETURN: ReadonlySet<JobStatus> = new Set([
  "rejected",
  "declined",
  "expired",
  "cancelled",
]);

interface JobAsset {
  id: string;
  internal_tag: string;
  version: number;
  custody_sequence: number;
  custody_state: string;
  current_branch_id: string | null;
  active_transfer_id: string | null;
  active_disposition_id: string | null;
  holds: number;
}

async function jobAssets(db: D1Database, jobId: string): Promise<JobAsset[]> {
  const { results } = await db
    .prepare(
      `SELECT a.id, a.internal_tag, a.version, a.custody_sequence, a.custody_state, a.current_branch_id, a.active_transfer_id, a.active_disposition_id,
              (SELECT COUNT(*) FROM asset_holds h WHERE h.asset_id = a.id AND h.state = 'active') AS holds
         FROM asset_job_links l JOIN battery_assets a ON a.id = l.asset_id WHERE l.job_id = ? AND l.role = 'received' ORDER BY a.internal_tag`,
    )
    .bind(jobId)
    .all<JobAsset>();
  return results;
}

/**
 * Prepare the exact return: which batteries and accessories, outcome and
 * payment-policy confirmation. Nothing is released yet. Any active hold
 * (safety, identity, ownership, quality) blocks preparation and completion.
 */
export async function prepareHandover(
  db: D1Database,
  actor: Actor | null,
  input: {
    bookingReference: string;
    jobVersion: number;
    accessories: AccessoryCode[];
    paymentPolicyConfirmed: boolean;
  },
  requestId: string,
  now = Date.now(),
): Promise<{ handoverId: string }> {
  const scope = await authorizeWorkshop(db, actor, ["repairs.manage"]);
  const job = await loadJob(db, scope, input.bookingReference);
  if (job.version !== input.jobVersion) throw new WorkshopError("stale");
  const outcome =
    job.status === "ready"
      ? "repaired"
      : UNREPAIRED_RETURN.has(job.status)
        ? "returned_unrepaired"
        : null;
  if (!outcome) throw new WorkshopError("transition_not_allowed");
  if (outcome === "repaired") {
    if (!input.paymentPolicyConfirmed) throw new WorkshopError("invalid");
    const qa = await db
      .prepare("SELECT result FROM qa_checks WHERE job_id = ? ORDER BY attempt DESC LIMIT 1")
      .bind(job.id)
      .first<{ result: string }>();
    if (qa?.result !== "pass") throw new WorkshopError("transition_not_allowed");
  }
  const assets = await jobAssets(db, job.id);
  if (
    assets.length === 0 ||
    assets.some(
      (x) => x.custody_state !== "in_custody" || x.active_transfer_id || x.active_disposition_id,
    )
  )
    throw new WorkshopError("conflict");
  if (assets.some((x) => x.holds > 0)) throw new WorkshopError("blocked_by_hold");
  const accessories = [...new Set(input.accessories)]
    .filter((c) => (ACCESSORY_CODES as readonly string[]).includes(c))
    .sort();
  const snapshot = JSON.stringify({
    job: job.id,
    outcome,
    assets: assets.map((x) => x.internal_tag),
    accessories,
    paymentPolicy: outcome === "repaired" ? PAYMENT_POLICY_VERSION : null,
  });
  const hash = await sha256Hex(snapshot);
  const id = crypto.randomUUID();
  const a = scope.actor;
  try {
    await db.batch([
      db
        .prepare(
          `INSERT INTO asset_handovers (id, job_id, outcome, status, items_snapshot, snapshot_hash, payment_policy_confirmed, prepared_by, prepared_at, version)
           VALUES (?, ?, ?, 'prepared', ?, ?, ?, ?, ?, 1)`,
        )
        .bind(
          id,
          job.id,
          outcome,
          snapshot,
          hash,
          input.paymentPolicyConfirmed ? 1 : 0,
          a.userId,
          now,
        ),
      repairEvent(
        db,
        {
          bookingId: job.booking_id,
          jobId: job.id,
          type: "handover.prepared",
          actorId: a.userId,
          publicMessage:
            "Your battery is ready to be handed back. Please bring your booking details when you collect it.",
        },
        now,
      ),
      audit(
        db,
        a.userId,
        "repair.handover_prepared",
        "repair_job",
        job.id,
        requestId,
        { outcome, assets: assets.length },
        now,
      ),
    ]);
  } catch (err) {
    if (err instanceof Error && /UNIQUE/i.test(err.message)) throw new WorkshopError("conflict");
    throw err;
  }
  return { handoverId: id };
}

export async function cancelHandover(
  db: D1Database,
  actor: Actor | null,
  input: { bookingReference: string; handoverId: string; handoverVersion: number; reason: string },
  requestId: string,
  now = Date.now(),
): Promise<void> {
  const scope = await authorizeWorkshop(db, actor, ["repairs.manage"]);
  const job = await loadJob(db, scope, input.bookingReference);
  if (!input.reason.trim()) throw new WorkshopError("invalid");
  const a = scope.actor;
  try {
    await new GuardedBatch(db)
      .guarded(
        db
          .prepare(
            "UPDATE asset_handovers SET status = 'cancelled', version = version + 1 WHERE id = ? AND job_id = ? AND status = 'prepared' AND version = ?",
          )
          .bind(input.handoverId, job.id, input.handoverVersion),
        "handover_prepared",
      )
      .add(
        db
          .prepare(
            "UPDATE assisted_customer_authorizations SET status = 'revoked', version = version + 1 WHERE resource_type = 'asset_handover' AND resource_id = ? AND status = 'pending'",
          )
          .bind(input.handoverId),
      )
      .add(
        repairEvent(
          db,
          {
            bookingId: job.booking_id,
            jobId: job.id,
            type: "handover.cancelled",
            actorId: a.userId,
            internalNote: input.reason.trim(),
          },
          now,
        ),
      )
      .add(
        audit(db, a.userId, "repair.handover_cancelled", "repair_job", job.id, requestId, {}, now),
      )
      .run();
  } catch (err) {
    if (err instanceof GuardFailedError) throw new WorkshopError("stale");
    throw err;
  }
}

interface HandoverRow {
  id: string;
  job_id: string;
  outcome: "repaired" | "returned_unrepaired";
  status: string;
  snapshot_hash: string;
  items_snapshot: string;
  version: number;
}

async function openHandover(
  db: D1Database,
  jobId: string,
  handoverId: string,
): Promise<HandoverRow> {
  const h = await db
    .prepare(
      "SELECT id, job_id, outcome, status, snapshot_hash, items_snapshot, version FROM asset_handovers WHERE id = ? AND job_id = ?",
    )
    .bind(handoverId, jobId)
    .first<HandoverRow>();
  if (!h) throw new WorkshopError("not_found");
  if (h.status !== "prepared") throw new WorkshopError("transition_not_allowed");
  return h;
}

/** Guarded completion: release every listed battery, close the job, record history. */
async function completeHandover(
  db: D1Database,
  p: {
    job: JobRow;
    handover: HandoverRow;
    mode: "account_customer" | "assisted";
    customerUserId: string | null;
    authorizationId: string | null;
    completedBy: string | null;
    actorId: string;
    requestId: string;
    leadingGuard?: (b: GuardedBatch) => void;
  },
  now: number,
): Promise<void> {
  const assets = await jobAssets(db, p.job.id);
  const listed = (JSON.parse(p.handover.items_snapshot) as { assets: string[] }).assets;
  // The physical set must still be exactly what was prepared.
  if (assets.map((x) => x.internal_tag).join(",") !== [...listed].sort().join(","))
    throw new WorkshopError("stale");
  if (assets.some((x) => x.holds > 0)) throw new WorkshopError("blocked_by_hold");
  const batch = new GuardedBatch(db);
  p.leadingGuard?.(batch);
  batch.guarded(
    db
      .prepare(
        `UPDATE asset_handovers SET status = 'completed', recipient_mode = ?1, customer_user_id = ?2, assisted_authorization_id = ?3, completed_by = ?4,
                completed_at = ?5, version = version + 1
          WHERE id = ?6 AND status = 'prepared' AND version = ?7 AND snapshot_hash = ?8`,
      )
      .bind(
        p.mode,
        p.customerUserId,
        p.authorizationId,
        p.completedBy,
        now,
        p.handover.id,
        p.handover.version,
        p.handover.snapshot_hash,
      ),
    "handover_prepared",
  );
  for (const x of assets) {
    batch
      .guarded(
        db
          .prepare(
            `UPDATE battery_assets SET custody_state = 'released', storage_location = NULL, custody_sequence = custody_sequence + 1, version = version + 1, updated_at = ?1
              WHERE id = ?2 AND version = ?3 AND custody_state = 'in_custody' AND active_transfer_id IS NULL AND active_disposition_id IS NULL
                AND NOT EXISTS (SELECT 1 FROM asset_holds h WHERE h.asset_id = ?2 AND h.state = 'active')`,
          )
          .bind(now, x.id, x.version),
        "asset_releasable",
      )
      .add(
        db
          .prepare(
            `INSERT INTO asset_custody_events (id, asset_id, sequence, event_type, from_custodian, to_custodian, actor_id, occurred_at, recorded_at, reason, idempotency_key)
             VALUES (?, ?, ?, 'released_to_owner', ?, 'owner', ?, ?, ?, ?, ?)`,
          )
          .bind(
            crypto.randomUUID(),
            x.id,
            x.custody_sequence + 1,
            x.current_branch_id ? `branch:${x.current_branch_id}` : null,
            p.actorId,
            now,
            now,
            p.mode,
            `handover:${p.handover.id}:${x.id}`,
          ),
      )
      .add(
        db
          .prepare(
            "INSERT INTO asset_job_links (id, job_id, asset_id, role, linked_at, actor_id, event_key) VALUES (?, ?, ?, 'returned', ?, ?, ?)",
          )
          .bind(
            crypto.randomUUID(),
            p.job.id,
            x.id,
            now,
            p.actorId,
            `returned:${p.job.id}:${x.id}`,
          ),
      );
  }
  if (p.handover.outcome === "repaired") {
    batch.guarded(
      db
        .prepare(
          "UPDATE repair_jobs SET status = 'completed', completed_at = ?1, version = version + 1, updated_at = ?1 WHERE id = ?2 AND status = 'ready' AND version = ?3",
        )
        .bind(now, p.job.id, p.job.version),
      "job_ready",
    );
  } else {
    // Unrepaired return: the job stays in its terminal state; guard that it did not change.
    batch.guarded(
      db
        .prepare(
          "UPDATE repair_jobs SET version = version + 1, updated_at = ?1 WHERE id = ?2 AND status = ?3 AND version = ?4",
        )
        .bind(now, p.job.id, p.job.status, p.job.version),
      "job_unchanged",
    );
  }
  batch
    .add(
      repairEvent(
        db,
        {
          bookingId: p.job.booking_id,
          jobId: p.job.id,
          type: "handover.completed",
          from: p.job.status,
          to: p.handover.outcome === "repaired" ? "completed" : p.job.status,
          actorId: p.actorId,
          publicMessage:
            p.handover.outcome === "repaired"
              ? "Your repaired battery has been handed back to you. Thank you."
              : "Your battery has been handed back to you without repair.",
          internalNote:
            p.mode === "assisted"
              ? "Assisted in-person handover"
              : "Customer confirmed collection in their account",
        },
        now,
      ),
    )
    .add(
      audit(
        db,
        p.actorId,
        "repair.handover_completed",
        "repair_job",
        p.job.id,
        p.requestId,
        { mode: p.mode, outcome: p.handover.outcome, assets: assets.length },
        now,
      ),
    )
    .add(
      outbox(
        db,
        `handover.completed:${p.handover.id}`,
        "handover.completed",
        "repair_job",
        p.job.id,
        { outcome: p.handover.outcome },
        now,
      ),
    );
  try {
    await batch.run();
  } catch (err) {
    if (err instanceof GuardFailedError) throw new WorkshopError("stale");
    if (err instanceof Error && /UNIQUE/i.test(err.message)) throw new WorkshopError("stale");
    throw err;
  }
}

/** The verified owning customer confirms collection at the counter in their account. */
export async function confirmHandoverSelfService(
  db: D1Database,
  actor: Actor | null,
  input: { bookingReference: string; handoverId: string; snapshotHash: string },
  requestId: string,
  now = Date.now(),
): Promise<void> {
  if (!actor || actor.profileStatus !== "active" || !actor.emailVerified)
    throw new WorkshopError("forbidden");
  const job = await loadJob(db, null, input.bookingReference);
  if (job.customer_user_id === null || job.customer_user_id !== actor.userId)
    throw new WorkshopError("not_found");
  const h = await openHandover(db, job.id, input.handoverId);
  if (h.snapshot_hash !== input.snapshotHash) throw new WorkshopError("stale");
  await completeHandover(
    db,
    {
      job,
      handover: h,
      mode: "account_customer",
      customerUserId: actor.userId,
      authorizationId: null,
      completedBy: null,
      actorId: actor.userId,
      requestId,
    },
    now,
  );
}

const ASSISTED_TTL_MS = 4 * 3600_000;

/** Counter staff record the in-person recipient check and signed receipt (doc 50 §6.1). */
export async function recordAssistedHandover(
  db: D1Database,
  actor: Actor | null,
  input: {
    bookingReference: string;
    handoverId: string;
    acknowledgementMethod: "in_person_signature" | "in_person_written_acknowledgment";
    ownershipConfirmed: boolean;
    evidenceRef: string;
  },
  requestId: string,
  now = Date.now(),
): Promise<{ authorizationId: string }> {
  const scope = await authorizeWorkshop(db, actor, ["asset.intake"]);
  if (!input.ownershipConfirmed || !input.evidenceRef.trim()) throw new WorkshopError("invalid");
  const job = await loadJob(db, scope, input.bookingReference);
  const h = await openHandover(db, job.id, input.handoverId);
  const ownerUserId = job.customer_user_id;
  const ownerLeadId = ownerUserId ? null : job.lead_id;
  if (!ownerUserId && !ownerLeadId) throw new WorkshopError("invalid");
  const id = crypto.randomUUID();
  const a = scope.actor;
  await db.batch([
    db
      .prepare(
        `INSERT INTO assisted_customer_authorizations (id, resource_type, resource_id, action, owner_user_id, owner_lead_id, expected_resource_version,
                                                       snapshot_hash, acknowledgement_method, acknowledged_at, ownership_check, evidence_ref, recorded_by,
                                                       status, expires_at, created_at, version)
         VALUES (?, 'asset_handover', ?, 'asset_handover', ?, ?, ?, ?, ?, ?, 'matched_booking_and_asset', ?, ?, 'pending', ?, ?, 1)`,
      )
      .bind(
        id,
        h.id,
        ownerUserId,
        ownerLeadId,
        h.version,
        h.snapshot_hash,
        input.acknowledgementMethod,
        now,
        input.evidenceRef.trim(),
        a.userId,
        now + ASSISTED_TTL_MS,
        now,
      ),
    repairEvent(
      db,
      {
        bookingId: job.booking_id,
        jobId: job.id,
        type: "handover.assisted_acknowledgment_recorded",
        actorId: a.userId,
        internalNote: "awaiting review",
      },
      now,
    ),
    audit(
      db,
      a.userId,
      "repair.assisted_handover_recorded",
      "repair_job",
      job.id,
      requestId,
      { authorization: id },
      now,
    ),
  ]);
  return { authorizationId: id };
}

/** A different permitted staff member confirms and completes the handover. */
export async function executeAssistedHandover(
  db: D1Database,
  actor: Actor | null,
  input: { bookingReference: string; authorizationId: string; authorizationVersion: number },
  requestId: string,
  now = Date.now(),
): Promise<void> {
  const scope = await authorizeWorkshop(db, actor, ["repairs.manage"]);
  const job = await loadJob(db, scope, input.bookingReference);
  const auth = await db
    .prepare(
      `SELECT id, resource_id, owner_user_id, owner_lead_id, expected_resource_version, snapshot_hash, recorded_by, status, expires_at, version
         FROM assisted_customer_authorizations WHERE id = ? AND resource_type = 'asset_handover' AND action = 'asset_handover'`,
    )
    .bind(input.authorizationId)
    .first<{
      id: string;
      resource_id: string;
      owner_user_id: string | null;
      owner_lead_id: string | null;
      expected_resource_version: number;
      snapshot_hash: string;
      recorded_by: string;
      status: string;
      expires_at: number;
      version: number;
    }>();
  if (!auth) throw new WorkshopError("not_found");
  if (auth.recorded_by === scope.actor.userId) throw new WorkshopError("forbidden");
  if (auth.status !== "pending" || auth.expires_at <= now)
    throw new WorkshopError("transition_not_allowed");
  if (auth.version !== input.authorizationVersion) throw new WorkshopError("stale");
  const h = await openHandover(db, job.id, auth.resource_id);
  const owner = job.customer_user_id
    ? { u: job.customer_user_id, l: null }
    : { u: null, l: job.lead_id };
  if (owner.u !== auth.owner_user_id || owner.l !== auth.owner_lead_id)
    throw new WorkshopError("stale");
  if (h.version !== auth.expected_resource_version || h.snapshot_hash !== auth.snapshot_hash)
    throw new WorkshopError("stale");
  const a = scope.actor;
  await completeHandover(
    db,
    {
      job,
      handover: h,
      mode: "assisted",
      customerUserId: null,
      authorizationId: auth.id,
      completedBy: a.userId,
      actorId: a.userId,
      requestId,
      leadingGuard: (b) =>
        b.guarded(
          db
            .prepare(
              `UPDATE assisted_customer_authorizations SET status = 'consumed', consumed_at = ?1, reviewed_by = ?2, version = version + 1
                WHERE id = ?3 AND status = 'pending' AND version = ?4 AND expires_at > ?1 AND recorded_by <> ?2`,
            )
            .bind(now, a.userId, auth.id, input.authorizationVersion),
          "authorization_pending",
        ),
    },
    now,
  );
}
