import type { Actor } from "../identity/actor";
import { BOOKING_REF_RE, type BookingStatus, type JobStatus } from "./rules";

export interface ReportView {
  version: number;
  recommendation: string;
  safetyDecision: string;
  customerSummary: string;
  createdAt: number;
  publishedAt: number | null;
  author: string | null;
  /** Private fields: staff projection only. */
  findings?: string;
  measurements?: string | null;
  suspectedCause?: string | null;
}

export interface QuoteView {
  quoteVersion: number;
  status: string;
  totalPaise: number;
  termsVersion: string;
  terms: string;
  note: string | null;
  expiresAt: number | null;
  snapshotHash: string | null;
  rowVersion: number;
  sentAt: number | null;
  items: {
    lineNo: number;
    kind: string;
    description: string;
    quantity: number;
    unitPaise: number;
    amountPaise: number;
  }[];
  decision: { decision: string; mode: string; decidedAt: number } | null;
}

export interface PendingAuthorization {
  id: string;
  quoteVersion: number;
  action: string;
  method: string;
  evidenceRef: string;
  recordedBy: string;
  recordedById: string;
  expiresAt: number;
  version: number;
}

/**
 * Loads reports and quotes for an already-authorized job. `audience` controls
 * the projection: customers see only published summaries and non-draft quotes.
 */
export async function loadDiagnosisAndQuotes(
  db: D1Database,
  ids: { jobId: string; bookingId: string },
  audience: "staff" | "customer",
): Promise<{ reports: ReportView[]; quotes: QuoteView[]; pending: PendingAuthorization[] }> {
  const customer = audience === "customer";
  const [reports, quotes, items, decisions, pending] = await db.batch([
    db
      .prepare(
        `SELECT r.version, r.recommendation, r.safety_decision AS safetyDecision, r.customer_summary AS customerSummary, r.created_at AS createdAt,
                r.published_at AS publishedAt, u.name AS author, r.findings, r.measurements, r.suspected_cause AS suspectedCause
           FROM diagnostic_reports r LEFT JOIN user u ON u.id = r.author_id
          WHERE r.job_id = ?1 AND (?2 = 0 OR r.published_at IS NOT NULL) ORDER BY r.version DESC`,
      )
      .bind(ids.jobId, customer ? 1 : 0),
    db
      .prepare(
        `SELECT id, quote_version AS quoteVersion, status, total_paise AS totalPaise, terms_version AS termsVersion, terms_snapshot AS terms,
                customer_note AS note, expires_at AS expiresAt, snapshot_hash AS snapshotHash, version AS rowVersion, sent_at AS sentAt
           FROM repair_quotes WHERE booking_id = ?1 AND (?2 = 0 OR status <> 'draft') ORDER BY quote_version DESC`,
      )
      .bind(ids.bookingId, customer ? 1 : 0),
    db
      .prepare(
        `SELECT i.quote_id, i.line_no AS lineNo, i.kind, i.description, i.quantity, i.unit_paise AS unitPaise, i.amount_paise AS amountPaise
           FROM quote_items i JOIN repair_quotes q ON q.id = i.quote_id WHERE q.booking_id = ? ORDER BY i.line_no`,
      )
      .bind(ids.bookingId),
    db
      .prepare(
        `SELECT d.quote_id, d.decision, d.approval_mode AS mode, d.decided_at AS decidedAt
           FROM quote_decisions d JOIN repair_quotes q ON q.id = d.quote_id WHERE q.booking_id = ?`,
      )
      .bind(ids.bookingId),
    db
      .prepare(
        `SELECT a.id, q.quote_version AS quoteVersion, a.action, a.acknowledgement_method AS method, a.evidence_ref AS evidenceRef,
                u.name AS recordedBy, a.recorded_by AS recordedById, a.expires_at AS expiresAt, a.version
           FROM assisted_customer_authorizations a JOIN repair_quotes q ON q.id = a.resource_id AND a.resource_type = 'repair_quote'
           JOIN user u ON u.id = a.recorded_by
          WHERE q.booking_id = ?1 AND a.status = 'pending' AND ?2 = 0 ORDER BY a.created_at DESC`,
      )
      .bind(ids.bookingId, customer ? 1 : 0),
  ]);
  const itemRows = items!.results as (QuoteView["items"][number] & { quote_id: string })[];
  const decisionRows = decisions!.results as ({ quote_id: string } & NonNullable<
    QuoteView["decision"]
  >)[];
  return {
    reports: (reports!.results as (ReportView & { findings: string })[]).map((r) =>
      customer
        ? {
            version: r.version,
            recommendation: r.recommendation,
            safetyDecision: r.safetyDecision,
            customerSummary: r.customerSummary,
            createdAt: r.createdAt,
            publishedAt: r.publishedAt,
            author: null,
          }
        : r,
    ),
    quotes: (quotes!.results as (Omit<QuoteView, "items" | "decision"> & { id: string })[]).map(
      ({ id, ...q }) => {
        const d = decisionRows.find((x) => x.quote_id === id);
        return {
          ...q,
          items: itemRows.filter((i) => i.quote_id === id).map(({ quote_id: _q, ...i }) => i),
          decision: d ? { decision: d.decision, mode: d.mode, decidedAt: d.decidedAt } : null,
        };
      },
    ),
    pending: pending!.results as PendingAuthorization[],
  };
}

export interface CustomerRepair {
  reference: string;
  bookingStatus: BookingStatus;
  jobStatus: JobStatus | null;
  scheduledAt: number | null;
  branch: string;
  timeline: { message: string; at: number }[];
  reports: ReportView[];
  quotes: QuoteView[];
}

/** The verified owning customer's repair view; null for anyone else (no enumeration). */
export async function getCustomerRepair(
  db: D1Database,
  actor: Actor | null,
  reference: string,
): Promise<CustomerRepair | null> {
  if (!actor || actor.profileStatus !== "active" || !BOOKING_REF_RE.test(reference)) return null;
  const b = await db
    .prepare(
      `SELECT b.id, b.reference, b.status, b.scheduled_at, br.name AS branch, j.id AS job_id, j.status AS job_status
         FROM repair_bookings b JOIN branches br ON br.id = b.branch_id LEFT JOIN repair_jobs j ON j.booking_id = b.id
        WHERE b.reference = ?1 AND b.customer_user_id = ?2`,
    )
    .bind(reference, actor.userId)
    .first<{
      id: string;
      reference: string;
      status: BookingStatus;
      scheduled_at: number | null;
      branch: string;
      job_id: string | null;
      job_status: JobStatus | null;
    }>();
  if (!b) return null;
  const { results } = await db
    .prepare(
      "SELECT public_message AS message, occurred_at AS at FROM repair_events WHERE booking_id = ? AND public_message IS NOT NULL ORDER BY occurred_at DESC, rowid DESC LIMIT 100",
    )
    .bind(b.id)
    .all<{ message: string; at: number }>();
  const extra = b.job_id
    ? await loadDiagnosisAndQuotes(db, { jobId: b.job_id, bookingId: b.id }, "customer")
    : { reports: [], quotes: [] };
  return {
    reference: b.reference,
    bookingStatus: b.status,
    jobStatus: b.job_status,
    scheduledAt: b.scheduled_at,
    branch: b.branch,
    timeline: results,
    reports: extra.reports,
    quotes: extra.quotes,
  };
}

export async function listCustomerRepairs(db: D1Database, actor: Actor | null) {
  if (!actor || actor.profileStatus !== "active") return [];
  const { results } = await db
    .prepare(
      `SELECT b.reference, b.status AS bookingStatus, j.status AS jobStatus, b.scheduled_at AS scheduledAt, b.updated_at AS updatedAt
         FROM repair_bookings b LEFT JOIN repair_jobs j ON j.booking_id = b.id WHERE b.customer_user_id = ? ORDER BY b.created_at DESC LIMIT 100`,
    )
    .bind(actor.userId)
    .all<{
      reference: string;
      bookingStatus: BookingStatus;
      jobStatus: JobStatus | null;
      scheduledAt: number | null;
      updatedAt: number;
    }>();
  return results;
}
