import { GuardedBatch, GuardFailedError } from "../../lib/db/guarded-batch";
import type { Actor } from "../identity/actor";
import {
  assertJob,
  audit,
  authorizeJobWorker,
  authorizeWorkshop,
  has,
  outbox,
  repairEvent,
  WorkshopError,
  type WorkshopScope,
} from "./access";
import { PAYMENT_POLICY_LINES, PAYMENT_POLICY_VERSION } from "./policies";
import { BOOKING_REF_RE, type JobStatus } from "./rules";

/**
 * Diagnosis, versioned quotes and customer decisions (docs 05, 08, 50 §6.1).
 * A sent quote is frozen (DB triggers); any change is a new version that must
 * be approved again. Approval is only by the verified owning customer
 * (self-service) or a reviewed, one-use assisted authorization recorded by one
 * staff member and executed by a different one.
 */
export const QUOTE_TERMS_VERSION = "2026-12-draft-2";
/** Scope and payment wording are approved; warranty wording is still a DRAFT (owner input). */
export const QUOTE_TERMS_TEXT =
  "The price covers only the work and parts listed in this quote version. No additional work is carried out " +
  "without a new quote version and your approval. Payment (policy " +
  PAYMENT_POLICY_VERSION +
  "): " +
  PAYMENT_POLICY_LINES.join(" ") +
  " Warranty terms: DRAFT — will be stated on the invoice once approved by the business.";

const RECOMMENDATIONS = [
  "repair",
  "replace_component",
  "replace_pack",
  "not_economical",
  "not_repairable",
  "no_fault_found",
] as const;
const SAFETY_DECISIONS = [
  "safe_to_proceed",
  "restricted_handling",
  "unsafe_do_not_proceed",
] as const;
export type Recommendation = (typeof RECOMMENDATIONS)[number];
export type SafetyDecision = (typeof SAFETY_DECISIONS)[number];
export const DIAGNOSIS = { RECOMMENDATIONS, SAFETY_DECISIONS };

/** States from which a (re)quote may be prepared; post-approval states mean a scope change. */
const QUOTABLE: ReadonlySet<JobStatus> = new Set([
  "quote_pending",
  "awaiting_approval",
  "approved",
  "parts_pending",
  "repair_in_progress",
]);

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

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ---- Diagnosis -------------------------------------------------------------

export async function saveDiagnosticReport(
  db: D1Database,
  actor: Actor | null,
  input: {
    bookingReference: string;
    findings: string;
    measurements?: string;
    suspectedCause?: string;
    recommendation: Recommendation;
    safetyDecision: SafetyDecision;
    customerSummary: string;
  },
  requestId: string,
  now = Date.now(),
): Promise<{ version: number }> {
  const scope = await authorizeJobWorker(db, actor, ["repairs.diagnose"]);
  const job = await loadJob(db, scope, input.bookingReference);
  // A technician writes reports for jobs assigned to them; managers may write for any job in scope.
  if (job.assigned_technician_id !== scope.actor.userId && !has(scope, "repairs.manage"))
    throw new WorkshopError("forbidden");
  if (job.status !== "diagnosing" && job.status !== "quote_pending")
    throw new WorkshopError("transition_not_allowed");
  if (!input.findings.trim() || !input.customerSummary.trim()) throw new WorkshopError("invalid");
  const row = await db
    .prepare("SELECT COALESCE(MAX(version), 0) AS v FROM diagnostic_reports WHERE job_id = ?")
    .bind(job.id)
    .first<{ v: number }>();
  const version = (row?.v ?? 0) + 1;
  const a = scope.actor;
  try {
    await db.batch([
      db
        .prepare(
          `INSERT INTO diagnostic_reports (id, job_id, version, findings, measurements, suspected_cause, recommendation, safety_decision, customer_summary, author_id, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          job.id,
          version,
          input.findings.trim(),
          input.measurements?.trim() || null,
          input.suspectedCause?.trim() || null,
          input.recommendation,
          input.safetyDecision,
          input.customerSummary.trim(),
          a.userId,
          now,
        ),
      repairEvent(
        db,
        {
          bookingId: job.booking_id,
          jobId: job.id,
          type: "diagnosis.report_saved",
          actorId: a.userId,
          internalNote: `version ${version}`,
        },
        now,
      ),
      audit(
        db,
        a.userId,
        "repair.diagnosis_saved",
        "repair_job",
        job.id,
        requestId,
        { version },
        now,
      ),
    ]);
  } catch (err) {
    if (err instanceof Error && /UNIQUE/i.test(err.message)) throw new WorkshopError("stale");
    throw err;
  }
  return { version };
}

/**
 * Publish the reviewed customer summary of a report version. Publishing from
 * `diagnosing` moves the job to `quote_pending`. An "unsafe" decision does
 * not start any automatic action; a supervisor decides via holds/decline.
 */
export async function publishDiagnosticReport(
  db: D1Database,
  actor: Actor | null,
  input: { bookingReference: string; reportVersion: number; jobVersion: number },
  requestId: string,
  now = Date.now(),
): Promise<void> {
  const scope = await authorizeWorkshop(db, actor, ["repairs.manage"]);
  const job = await loadJob(db, scope, input.bookingReference);
  if (job.version !== input.jobVersion) throw new WorkshopError("stale");
  if (job.status !== "diagnosing" && job.status !== "quote_pending")
    throw new WorkshopError("transition_not_allowed");
  const report = await db
    .prepare("SELECT id, published_at FROM diagnostic_reports WHERE job_id = ? AND version = ?")
    .bind(job.id, input.reportVersion)
    .first<{ id: string; published_at: number | null }>();
  if (!report) throw new WorkshopError("not_found");
  if (report.published_at !== null) throw new WorkshopError("conflict");
  const a = scope.actor;
  const batch = new GuardedBatch(db)
    .guarded(
      db
        .prepare(
          "UPDATE diagnostic_reports SET published_at = ?1, published_by = ?2 WHERE id = ?3 AND published_at IS NULL",
        )
        .bind(now, a.userId, report.id),
      "report_unpublished",
    )
    .guarded(
      db
        .prepare(
          `UPDATE repair_jobs SET status = CASE WHEN status = 'diagnosing' THEN 'quote_pending' ELSE status END,
                  version = version + 1, updated_at = ?1
            WHERE id = ?2 AND version = ?3 AND status IN ('diagnosing','quote_pending')`,
        )
        .bind(now, job.id, input.jobVersion),
      "job_version",
    )
    .add(
      repairEvent(
        db,
        {
          bookingId: job.booking_id,
          jobId: job.id,
          type: "diagnosis.published",
          from: job.status,
          to: "quote_pending",
          actorId: a.userId,
          publicMessage: "Our diagnosis is ready. We are preparing your quote.",
        },
        now,
      ),
    )
    .add(
      audit(
        db,
        a.userId,
        "repair.diagnosis_published",
        "repair_job",
        job.id,
        requestId,
        { version: input.reportVersion },
        now,
      ),
    )
    .add(
      outbox(
        db,
        `diagnosis.published:${report.id}`,
        "diagnosis.published",
        "repair_job",
        job.id,
        {},
        now,
      ),
    );
  try {
    await batch.run();
  } catch (err) {
    if (err instanceof GuardFailedError) throw new WorkshopError("stale");
    throw err;
  }
}

// ---- Quotes ----------------------------------------------------------------

export interface QuoteItemInput {
  kind: "labour" | "part" | "diagnostic" | "other";
  description: string;
  quantity: number;
  unitPaise: number;
}

export async function createQuoteDraft(
  db: D1Database,
  actor: Actor | null,
  input: { bookingReference: string; items: QuoteItemInput[]; customerNote?: string },
  requestId: string,
  now = Date.now(),
): Promise<{ quoteVersion: number }> {
  const scope = await authorizeWorkshop(db, actor, ["quotes.manage"]);
  const job = await loadJob(db, scope, input.bookingReference);
  if (!QUOTABLE.has(job.status)) throw new WorkshopError("transition_not_allowed");
  if (input.items.length < 1 || input.items.length > 30) throw new WorkshopError("invalid");
  for (const it of input.items) {
    if (!it.description.trim() || it.description.length > 200) throw new WorkshopError("invalid");
    if (!Number.isInteger(it.quantity) || it.quantity < 1 || it.quantity > 1000)
      throw new WorkshopError("invalid");
    if (!Number.isInteger(it.unitPaise) || it.unitPaise < 0 || it.unitPaise > 100_000_000_000)
      throw new WorkshopError("invalid");
  }
  const published = await db
    .prepare(
      "SELECT 1 AS ok FROM diagnostic_reports WHERE job_id = ? AND published_at IS NOT NULL LIMIT 1",
    )
    .bind(job.id)
    .first();
  if (!published) throw new WorkshopError("transition_not_allowed");
  const existingDraft = await db
    .prepare("SELECT 1 AS ok FROM repair_quotes WHERE booking_id = ? AND status = 'draft' LIMIT 1")
    .bind(job.booking_id)
    .first();
  if (existingDraft) throw new WorkshopError("conflict");
  const row = await db
    .prepare("SELECT COALESCE(MAX(quote_version), 0) AS v FROM repair_quotes WHERE booking_id = ?")
    .bind(job.booking_id)
    .first<{ v: number }>();
  const quoteVersion = (row?.v ?? 0) + 1;
  const total = input.items.reduce((s, it) => s + it.quantity * it.unitPaise, 0);
  if (!Number.isSafeInteger(total) || total > 1_000_000_000_000) throw new WorkshopError("invalid");
  const quoteId = crypto.randomUUID();
  const a = scope.actor;
  try {
    await db.batch([
      db
        .prepare(
          `INSERT INTO repair_quotes (id, booking_id, job_id, quote_version, status, total_paise, terms_version, terms_snapshot, customer_note, created_by, created_at, version)
           VALUES (?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, 1)`,
        )
        .bind(
          quoteId,
          job.booking_id,
          job.id,
          quoteVersion,
          total,
          QUOTE_TERMS_VERSION,
          QUOTE_TERMS_TEXT,
          input.customerNote?.trim() || null,
          a.userId,
          now,
        ),
      ...input.items.map((it, i) =>
        db
          .prepare(
            "INSERT INTO quote_items (id, quote_id, line_no, kind, product_id, description, quantity, unit_paise, amount_paise) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?)",
          )
          .bind(
            crypto.randomUUID(),
            quoteId,
            i + 1,
            it.kind,
            it.description.trim(),
            it.quantity,
            it.unitPaise,
            it.quantity * it.unitPaise,
          ),
      ),
      audit(
        db,
        a.userId,
        "repair.quote_drafted",
        "repair_quote",
        quoteId,
        requestId,
        { quoteVersion, total },
        now,
      ),
    ]);
  } catch (err) {
    if (err instanceof Error && /UNIQUE/i.test(err.message)) throw new WorkshopError("stale");
    throw err;
  }
  return { quoteVersion };
}

async function quoteContentHash(
  db: D1Database,
  q: {
    id: string;
    booking_id: string;
    quote_version: number;
    total_paise: number;
    terms_version: string;
    terms_snapshot: string;
    customer_note: string | null;
  },
  expiresAt: number,
): Promise<string> {
  const { results } = await db
    .prepare(
      "SELECT line_no, kind, product_id, description, quantity, unit_paise, amount_paise FROM quote_items WHERE quote_id = ? ORDER BY line_no",
    )
    .bind(q.id)
    .all();
  return sha256Hex(
    JSON.stringify({
      booking: q.booking_id,
      quoteVersion: q.quote_version,
      items: results,
      totalPaise: q.total_paise,
      termsVersion: q.terms_version,
      terms: q.terms_snapshot,
      note: q.customer_note,
      expiresAt,
    }),
  );
}

/**
 * Send a draft: freezes content with an expiry and content hash, supersedes
 * any previously sent version (revoking its pending assisted authorizations)
 * and moves the job to awaiting_approval. Sending after approval is a scope
 * change: work stops until the new version is approved.
 */
export async function sendQuote(
  db: D1Database,
  actor: Actor | null,
  input: {
    bookingReference: string;
    quoteVersion: number;
    rowVersion: number;
    jobVersion: number;
    validDays: number;
  },
  requestId: string,
  now = Date.now(),
): Promise<void> {
  const scope = await authorizeWorkshop(db, actor, ["quotes.manage"]);
  if (!Number.isInteger(input.validDays) || input.validDays < 1 || input.validDays > 30)
    throw new WorkshopError("invalid");
  const job = await loadJob(db, scope, input.bookingReference);
  if (job.version !== input.jobVersion) throw new WorkshopError("stale");
  if (!QUOTABLE.has(job.status)) throw new WorkshopError("transition_not_allowed");
  const q = await db
    .prepare(
      "SELECT id, booking_id, quote_version, status, total_paise, terms_version, terms_snapshot, customer_note, version FROM repair_quotes WHERE booking_id = ? AND quote_version = ?",
    )
    .bind(job.booking_id, input.quoteVersion)
    .first<{
      id: string;
      booking_id: string;
      quote_version: number;
      status: string;
      total_paise: number;
      terms_version: string;
      terms_snapshot: string;
      customer_note: string | null;
      version: number;
    }>();
  if (!q) throw new WorkshopError("not_found");
  if (q.status !== "draft") throw new WorkshopError("transition_not_allowed");
  if (q.version !== input.rowVersion) throw new WorkshopError("stale");
  const expiresAt = now + input.validDays * 86400_000;
  const hash = await quoteContentHash(db, q, expiresAt);
  const scopeChange =
    job.status === "approved" ||
    job.status === "parts_pending" ||
    job.status === "repair_in_progress";
  const a = scope.actor;
  try {
    await new GuardedBatch(db)
      // Revoke pending assisted acknowledgments of the version being replaced.
      .add(
        db
          .prepare(
            `UPDATE assisted_customer_authorizations SET status = 'revoked', version = version + 1
              WHERE status = 'pending' AND resource_type = 'repair_quote'
                AND resource_id IN (SELECT id FROM repair_quotes WHERE booking_id = ? AND status = 'sent')`,
          )
          .bind(job.booking_id),
      )
      .add(
        db
          .prepare(
            "UPDATE repair_quotes SET status = 'superseded', version = version + 1 WHERE booking_id = ? AND status = 'sent'",
          )
          .bind(job.booking_id),
      )
      .guarded(
        db
          .prepare(
            `UPDATE repair_quotes SET status = 'sent', expires_at = ?1, snapshot_hash = ?2, sent_at = ?3, sent_by = ?4, version = version + 1
              WHERE id = ?5 AND status = 'draft' AND version = ?6`,
          )
          .bind(expiresAt, hash, now, a.userId, q.id, input.rowVersion),
        "quote_version",
      )
      .guarded(
        db
          .prepare(
            "UPDATE repair_jobs SET status = 'awaiting_approval', version = version + 1, updated_at = ?1 WHERE id = ?2 AND version = ?3 AND status = ?4",
          )
          .bind(now, job.id, input.jobVersion, job.status),
        "job_version",
      )
      .add(
        repairEvent(
          db,
          {
            bookingId: job.booking_id,
            jobId: job.id,
            type: scopeChange ? "quote.scope_revised" : "quote.sent",
            from: job.status,
            to: "awaiting_approval",
            actorId: a.userId,
            publicMessage: scopeChange
              ? `The scope of work changed. Quote version ${q.quote_version} needs your approval before we continue.`
              : `Quote version ${q.quote_version} is ready for your decision.`,
          },
          now,
        ),
      )
      .add(
        audit(
          db,
          a.userId,
          "repair.quote_sent",
          "repair_quote",
          q.id,
          requestId,
          { quoteVersion: q.quote_version, total: q.total_paise, scopeChange },
          now,
        ),
      )
      .add(
        outbox(
          db,
          `quote.sent:${q.id}`,
          "quote.sent",
          "repair_quote",
          q.id,
          { scope_change: scopeChange },
          now,
        ),
      )
      .run();
  } catch (err) {
    if (err instanceof GuardFailedError) throw new WorkshopError("stale");
    throw err;
  }
}

interface SentQuote {
  id: string;
  status: string;
  version: number;
  expires_at: number;
  snapshot_hash: string;
  quote_version: number;
}

async function currentSentQuote(
  db: D1Database,
  bookingId: string,
  quoteVersion: number,
): Promise<SentQuote> {
  const q = await db
    .prepare(
      "SELECT id, status, version, expires_at, snapshot_hash, quote_version FROM repair_quotes WHERE booking_id = ? AND quote_version = ?",
    )
    .bind(bookingId, quoteVersion)
    .first<SentQuote>();
  if (!q) throw new WorkshopError("not_found");
  return q;
}

function decisionStatements(
  db: D1Database,
  p: {
    job: JobRow;
    quote: SentQuote;
    decision: "approved" | "rejected";
    mode: "self_service" | "assisted";
    customerUserId: string | null;
    ownerLeadId: string | null;
    authorizationId: string | null;
    recorderId: string | null;
    reviewerId: string | null;
    actorId: string;
    requestId: string;
  },
  now: number,
  batch: GuardedBatch,
) {
  const toJob: JobStatus = p.decision === "approved" ? "approved" : "rejected";
  batch
    .guarded(
      db
        .prepare(
          `UPDATE repair_quotes SET status = ?1, version = version + 1
            WHERE id = ?2 AND status = 'sent' AND version = ?3 AND snapshot_hash = ?4 AND expires_at > ?5`,
        )
        .bind(p.decision, p.quote.id, p.quote.version, p.quote.snapshot_hash, now),
      "quote_sent",
    )
    .add(
      db
        .prepare(
          `INSERT INTO quote_decisions (id, quote_id, decision, decided_at, approved_snapshot_hash, approval_mode, customer_user_id, owner_lead_id,
                                        assisted_authorization_id, staff_recorder_id, staff_reviewer_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          p.quote.id,
          p.decision,
          now,
          p.quote.snapshot_hash,
          p.mode,
          p.customerUserId,
          p.ownerLeadId,
          p.authorizationId,
          p.recorderId,
          p.reviewerId,
        ),
    )
    .guarded(
      db
        .prepare(
          `UPDATE repair_jobs SET status = ?1, version = version + 1, updated_at = ?2,
                  close_reason = CASE WHEN ?1 = 'rejected' THEN 'Customer rejected the quote' ELSE close_reason END
            WHERE id = ?3 AND status = 'awaiting_approval'`,
        )
        .bind(toJob, now, p.job.id),
      "job_awaiting",
    )
    .add(
      repairEvent(
        db,
        {
          bookingId: p.job.booking_id,
          jobId: p.job.id,
          type: p.decision === "approved" ? "quote.approved" : "quote.rejected",
          from: "awaiting_approval",
          to: toJob,
          actorId: p.actorId,
          publicMessage:
            p.decision === "approved"
              ? `You approved quote version ${p.quote.quote_version}. We will schedule the work.`
              : `You declined quote version ${p.quote.quote_version}. Our team will arrange the return of your battery.`,
          internalNote:
            p.mode === "assisted"
              ? "Assisted customer decision (in person)"
              : "Customer self-service decision",
        },
        now,
      ),
    )
    .add(
      audit(
        db,
        p.actorId,
        `repair.quote_${p.decision}`,
        "repair_quote",
        p.quote.id,
        p.requestId,
        {
          mode: p.mode,
          quoteVersion: p.quote.quote_version,
          recorder: p.recorderId,
          reviewer: p.reviewerId,
        },
        now,
      ),
    )
    .add(
      outbox(
        db,
        `quote.decided:${p.quote.id}`,
        `quote.${p.decision}`,
        "repair_quote",
        p.quote.id,
        { mode: p.mode },
        now,
      ),
    );
}

/**
 * Verified owning customer decides on the exact displayed version (hash must
 * match). Guests without a verified account use the assisted process.
 */
export async function decideQuoteSelfService(
  db: D1Database,
  actor: Actor | null,
  input: {
    bookingReference: string;
    quoteVersion: number;
    snapshotHash: string;
    decision: "approved" | "rejected";
  },
  requestId: string,
  now = Date.now(),
): Promise<void> {
  if (!actor || actor.profileStatus !== "active" || !actor.emailVerified)
    throw new WorkshopError("forbidden");
  const job = await loadJob(db, null, input.bookingReference).catch(() => {
    throw new WorkshopError("not_found");
  });
  // Ownership: the booking's account owner only; identical "not found" otherwise.
  if (job.customer_user_id === null || job.customer_user_id !== actor.userId)
    throw new WorkshopError("not_found");
  const quote = await currentSentQuote(db, job.booking_id, input.quoteVersion);
  if (quote.status !== "sent" || job.status !== "awaiting_approval")
    throw new WorkshopError("transition_not_allowed");
  if (quote.expires_at <= now) throw new WorkshopError("transition_not_allowed");
  if (quote.snapshot_hash !== input.snapshotHash) throw new WorkshopError("stale");
  const batch = new GuardedBatch(db);
  decisionStatements(
    db,
    {
      job,
      quote,
      decision: input.decision,
      mode: "self_service",
      customerUserId: actor.userId,
      ownerLeadId: null,
      authorizationId: null,
      recorderId: null,
      reviewerId: null,
      actorId: actor.userId,
      requestId,
    },
    now,
    batch,
  );
  try {
    await batch.run();
  } catch (err) {
    if (err instanceof GuardFailedError) throw new WorkshopError("stale");
    if (err instanceof Error && /UNIQUE.*quote_id/i.test(err.message))
      throw new WorkshopError("stale");
    throw err;
  }
}

const ASSISTED_TTL_MS = 24 * 3600_000;

/**
 * Staff record the customer's in-person acknowledgment of one exact quote
 * version (doc 50 §6.1). Creates a pending one-use authorization; it does not
 * decide anything by itself and never creates a login or verifies a phone.
 */
export async function recordAssistedAuthorization(
  db: D1Database,
  actor: Actor | null,
  input: {
    bookingReference: string;
    quoteVersion: number;
    action: "quote_approve" | "quote_reject";
    acknowledgementMethod: "in_person_signature" | "in_person_written_acknowledgment";
    ownershipConfirmed: boolean;
    evidenceRef: string;
  },
  requestId: string,
  now = Date.now(),
): Promise<{ authorizationId: string }> {
  const scope = await authorizeWorkshop(db, actor, ["quotes.manage"]);
  if (!input.ownershipConfirmed || !input.evidenceRef.trim()) throw new WorkshopError("invalid");
  const job = await loadJob(db, scope, input.bookingReference);
  const quote = await currentSentQuote(db, job.booking_id, input.quoteVersion);
  if (quote.status !== "sent" || job.status !== "awaiting_approval" || quote.expires_at <= now)
    throw new WorkshopError("transition_not_allowed");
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
         VALUES (?, 'repair_quote', ?, ?, ?, ?, ?, ?, ?, ?, 'matched_booking_and_asset', ?, ?, 'pending', ?, ?, 1)`,
      )
      .bind(
        id,
        quote.id,
        input.action,
        ownerUserId,
        ownerLeadId,
        quote.version,
        quote.snapshot_hash,
        input.acknowledgementMethod,
        now,
        input.evidenceRef.trim(),
        a.userId,
        Math.min(quote.expires_at, now + ASSISTED_TTL_MS),
        now,
      ),
    repairEvent(
      db,
      {
        bookingId: job.booking_id,
        jobId: job.id,
        type: "quote.assisted_acknowledgment_recorded",
        actorId: a.userId,
        internalNote: `${input.action} · awaiting review`,
      },
      now,
    ),
    audit(
      db,
      a.userId,
      "repair.assisted_ack_recorded",
      "repair_quote",
      quote.id,
      requestId,
      { action: input.action, authorization: id },
      now,
    ),
  ]);
  return { authorizationId: id };
}

/**
 * A different permitted staff member reviews and executes the pending
 * authorization: consumes it once, writes the decision with the customer as
 * decision-maker and both staff identities, all in one guarded batch.
 */
export async function executeAssistedDecision(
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
      `SELECT id, resource_id, action, owner_user_id, owner_lead_id, expected_resource_version, snapshot_hash, recorded_by, status, expires_at, version
         FROM assisted_customer_authorizations WHERE id = ? AND resource_type = 'repair_quote'`,
    )
    .bind(input.authorizationId)
    .first<{
      id: string;
      resource_id: string;
      action: "quote_approve" | "quote_reject";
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
  const quote = await db
    .prepare(
      "SELECT id, status, version, expires_at, snapshot_hash, quote_version, booking_id FROM repair_quotes WHERE id = ?",
    )
    .bind(auth.resource_id)
    .first<SentQuote & { booking_id: string }>();
  if (!quote || quote.booking_id !== job.booking_id) throw new WorkshopError("not_found");
  // The owner, quote version and exact content must still match what the customer acknowledged.
  const owner = job.customer_user_id
    ? { u: job.customer_user_id, l: null }
    : { u: null, l: job.lead_id };
  if (owner.u !== auth.owner_user_id || owner.l !== auth.owner_lead_id)
    throw new WorkshopError("stale");
  if (
    quote.status !== "sent" ||
    quote.version !== auth.expected_resource_version ||
    quote.snapshot_hash !== auth.snapshot_hash
  )
    throw new WorkshopError("stale");
  if (job.status !== "awaiting_approval") throw new WorkshopError("transition_not_allowed");
  const a = scope.actor;
  const batch = new GuardedBatch(db).guarded(
    db
      .prepare(
        `UPDATE assisted_customer_authorizations SET status = 'consumed', consumed_at = ?1, reviewed_by = ?2, version = version + 1
          WHERE id = ?3 AND status = 'pending' AND version = ?4 AND expires_at > ?1 AND recorded_by <> ?2`,
      )
      .bind(now, a.userId, auth.id, input.authorizationVersion),
    "authorization_pending",
  );
  decisionStatements(
    db,
    {
      job,
      quote,
      decision: auth.action === "quote_approve" ? "approved" : "rejected",
      mode: "assisted",
      customerUserId: auth.owner_user_id,
      ownerLeadId: auth.owner_lead_id,
      authorizationId: auth.id,
      recorderId: auth.recorded_by,
      reviewerId: a.userId,
      actorId: a.userId,
      requestId,
    },
    now,
    batch,
  );
  try {
    await batch.run();
  } catch (err) {
    if (err instanceof GuardFailedError) throw new WorkshopError("stale");
    if (err instanceof Error && /UNIQUE/i.test(err.message)) throw new WorkshopError("stale");
    throw err;
  }
}

/** Staff mark an unanswered quote expired after its expiry time (doc 08). */
export async function expireQuote(
  db: D1Database,
  actor: Actor | null,
  input: { bookingReference: string; quoteVersion: number; jobVersion: number },
  requestId: string,
  now = Date.now(),
): Promise<void> {
  const scope = await authorizeWorkshop(db, actor, ["quotes.manage"]);
  const job = await loadJob(db, scope, input.bookingReference);
  if (job.version !== input.jobVersion) throw new WorkshopError("stale");
  const quote = await currentSentQuote(db, job.booking_id, input.quoteVersion);
  if (quote.status !== "sent" || job.status !== "awaiting_approval")
    throw new WorkshopError("transition_not_allowed");
  if (quote.expires_at > now) throw new WorkshopError("transition_not_allowed");
  const a = scope.actor;
  try {
    await new GuardedBatch(db)
      .guarded(
        db
          .prepare(
            "UPDATE repair_quotes SET status = 'expired', version = version + 1 WHERE id = ?1 AND status = 'sent' AND expires_at <= ?2",
          )
          .bind(quote.id, now),
        "quote_sent",
      )
      .add(
        db
          .prepare(
            "UPDATE assisted_customer_authorizations SET status = 'expired', version = version + 1 WHERE resource_type = 'repair_quote' AND resource_id = ? AND status = 'pending'",
          )
          .bind(quote.id),
      )
      .guarded(
        db
          .prepare(
            "UPDATE repair_jobs SET status = 'expired', close_reason = 'Quote expired without a decision', version = version + 1, updated_at = ?1 WHERE id = ?2 AND version = ?3 AND status = 'awaiting_approval'",
          )
          .bind(now, job.id, input.jobVersion),
        "job_version",
      )
      .add(
        repairEvent(
          db,
          {
            bookingId: job.booking_id,
            jobId: job.id,
            type: "quote.expired",
            from: "awaiting_approval",
            to: "expired",
            actorId: a.userId,
            publicMessage: `Quote version ${quote.quote_version} expired. Contact us if you would still like the work done.`,
          },
          now,
        ),
      )
      .add(
        audit(db, a.userId, "repair.quote_expired", "repair_quote", quote.id, requestId, {}, now),
      )
      .run();
  } catch (err) {
    if (err instanceof GuardFailedError) throw new WorkshopError("stale");
    throw err;
  }
}
