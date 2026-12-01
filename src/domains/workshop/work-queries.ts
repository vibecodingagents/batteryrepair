import type { Actor } from "../identity/actor";
import { assertJob, authorizeJobWorker, WorkshopError } from "./access";
import { loadDiagnosisAndQuotes, type QuoteView, type ReportView } from "./quote-queries";
import { BOOKING_REF_RE, type JobStatus } from "./rules";

export interface WorkData {
  workLogs: { summary: string; actor: string; at: number }[];
  parts: {
    id: string;
    description: string;
    quantity: number;
    status: string;
    requestedBy: string;
    at: number;
  }[];
  qa: {
    attempt: number;
    result: string;
    checklist: string[];
    notes: string | null;
    reviewer: string;
    at: number;
  }[];
  handover: {
    id: string;
    outcome: string;
    status: string;
    assets: string[];
    accessories: string[];
    snapshotHash: string;
    version: number;
    preparedAt: number;
    completedAt: number | null;
    recipientMode: string | null;
  } | null;
  pendingHandoverAuth: {
    id: string;
    recordedBy: string;
    recordedById: string;
    evidenceRef: string;
    expiresAt: number;
    version: number;
  }[];
}

/** Work/QA/handover data for an already-authorized job. */
export async function loadWorkData(db: D1Database, jobId: string): Promise<WorkData> {
  const [logs, parts, qa, handovers, pending] = await db.batch([
    db
      .prepare(
        "SELECT w.summary, u.name AS actor, w.occurred_at AS at FROM job_work_logs w JOIN user u ON u.id = w.actor_id WHERE w.job_id = ? ORDER BY w.occurred_at DESC LIMIT 100",
      )
      .bind(jobId),
    db
      .prepare(
        "SELECT p.id, p.description, p.quantity, p.status, u.name AS requestedBy, p.requested_at AS at FROM job_parts p JOIN user u ON u.id = p.requested_by WHERE p.job_id = ? ORDER BY p.requested_at DESC",
      )
      .bind(jobId),
    db
      .prepare(
        "SELECT q.attempt, q.result, q.checklist, q.notes, u.name AS reviewer, q.occurred_at AS at FROM qa_checks q JOIN user u ON u.id = q.reviewer_id WHERE q.job_id = ? ORDER BY q.attempt DESC",
      )
      .bind(jobId),
    db
      .prepare(
        `SELECT id, outcome, status, items_snapshot, snapshot_hash, version, prepared_at, completed_at, recipient_mode
           FROM asset_handovers WHERE job_id = ? AND status <> 'cancelled' ORDER BY prepared_at DESC LIMIT 1`,
      )
      .bind(jobId),
    db
      .prepare(
        `SELECT a.id, u.name AS recordedBy, a.recorded_by AS recordedById, a.evidence_ref AS evidenceRef, a.expires_at AS expiresAt, a.version
           FROM assisted_customer_authorizations a JOIN asset_handovers h ON h.id = a.resource_id AND a.resource_type = 'asset_handover'
           JOIN user u ON u.id = a.recorded_by WHERE h.job_id = ? AND h.status = 'prepared' AND a.status = 'pending' ORDER BY a.created_at DESC`,
      )
      .bind(jobId),
  ]);
  const h = handovers!.results[0] as
    | {
        id: string;
        outcome: string;
        status: string;
        items_snapshot: string;
        snapshot_hash: string;
        version: number;
        prepared_at: number;
        completed_at: number | null;
        recipient_mode: string | null;
      }
    | undefined;
  const snap = h
    ? (JSON.parse(h.items_snapshot) as { assets: string[]; accessories: string[] })
    : null;
  return {
    workLogs: logs!.results as WorkData["workLogs"],
    parts: parts!.results as WorkData["parts"],
    qa: (qa!.results as (Omit<WorkData["qa"][number], "checklist"> & { checklist: string })[]).map(
      (q) => ({
        ...q,
        checklist: JSON.parse(q.checklist) as string[],
      }),
    ),
    handover: h
      ? {
          id: h.id,
          outcome: h.outcome,
          status: h.status,
          assets: snap!.assets,
          accessories: snap!.accessories,
          snapshotHash: h.snapshot_hash,
          version: h.version,
          preparedAt: h.prepared_at,
          completedAt: h.completed_at,
          recipientMode: h.recipient_mode,
        }
      : null,
    pendingHandoverAuth: pending!.results as WorkData["pendingHandoverAuth"],
  };
}

export interface TechnicianJobRow {
  reference: string;
  status: JobStatus;
  branch: string;
  vehicle: string | null;
  updatedAt: number;
  isDemo: boolean;
}

/** Technician portal list: only jobs assigned to this user in their branches. */
export async function listTechnicianJobs(
  db: D1Database,
  actor: Actor | null,
): Promise<TechnicianJobRow[]> {
  const scope = await authorizeJobWorker(db, actor, ["repairs.diagnose"]);
  const branchList = scope.branches === null ? null : JSON.stringify([...scope.branches]);
  const { results } = await db
    .prepare(
      `SELECT b.reference, j.status, br.name AS branch, (vb.name || ' ' || vm.name || ' ' || vv.name) AS vehicle, j.updated_at AS updatedAt, j.is_demo AS isDemo
         FROM repair_jobs j JOIN repair_bookings b ON b.id = j.booking_id JOIN branches br ON br.id = j.branch_id
         LEFT JOIN vehicle_variants vv ON vv.id = b.variant_id LEFT JOIN vehicle_models vm ON vm.id = vv.model_id LEFT JOIN vehicle_brands vb ON vb.id = vm.brand_id
        WHERE j.assigned_technician_id = ?1 AND (?2 IS NULL OR j.branch_id IN (SELECT value FROM json_each(?2)))
          AND j.status NOT IN ('completed','cancelled','declined','rejected','expired')
        ORDER BY (j.status = 'safety_hold') DESC, j.updated_at DESC LIMIT 100`,
    )
    .bind(scope.actor.userId, branchList)
    .all<Omit<TechnicianJobRow, "isDemo"> & { isDemo: number }>();
  return results.map((r) => ({ ...r, isDemo: r.isDemo === 1 }));
}

export interface TechnicianJobDetail {
  reference: string;
  status: JobStatus;
  version: number;
  branch: string;
  vehicle: string | null;
  safetyClass: string;
  symptom: string | null;
  assets: { tag: string; kind: string; condition: string | null; activeHolds: string[] }[];
  reports: ReportView[];
  approvedQuote: QuoteView | null;
  work: WorkData;
}

/**
 * Technician view: no customer name, phone or account details (doc 09);
 * only the approved scope, assets, holds and own working records.
 */
export async function getTechnicianJob(
  db: D1Database,
  actor: Actor | null,
  reference: string,
): Promise<TechnicianJobDetail | null> {
  const scope = await authorizeJobWorker(db, actor, ["repairs.diagnose"]);
  if (!BOOKING_REF_RE.test(reference)) return null;
  const j = await db
    .prepare(
      `SELECT j.id, j.booking_id, j.branch_id, j.assigned_technician_id, j.status, j.version, j.safety_class, br.name AS branch,
              (vb.name || ' ' || vm.name || ' ' || vv.name) AS vehicle, l.symptom
         FROM repair_jobs j JOIN repair_bookings b ON b.id = j.booking_id JOIN branches br ON br.id = j.branch_id
         LEFT JOIN leads l ON l.id = b.lead_id
         LEFT JOIN vehicle_variants vv ON vv.id = b.variant_id LEFT JOIN vehicle_models vm ON vm.id = vv.model_id LEFT JOIN vehicle_brands vb ON vb.id = vm.brand_id
        WHERE b.reference = ?`,
    )
    .bind(reference)
    .first<{
      id: string;
      booking_id: string;
      branch_id: string;
      assigned_technician_id: string | null;
      status: JobStatus;
      version: number;
      safety_class: string;
      branch: string;
      vehicle: string | null;
      symptom: string | null;
    }>();
  if (!j) return null;
  try {
    assertJob(scope, j);
  } catch (err) {
    if (err instanceof WorkshopError) return null;
    throw err;
  }
  const { results: assets } = await db
    .prepare(
      `SELECT a.id, a.internal_tag AS tag, a.kind, i.condition_code AS condition,
              (SELECT group_concat(h.type || ':' || h.reason_code) FROM asset_holds h WHERE h.asset_id = a.id AND h.state = 'active') AS holds
         FROM asset_job_links l JOIN battery_assets a ON a.id = l.asset_id LEFT JOIN asset_intakes i ON i.asset_id = a.id AND i.job_id = l.job_id
        WHERE l.job_id = ? AND l.role = 'received'`,
    )
    .bind(j.id)
    .all<{
      id: string;
      tag: string;
      kind: string;
      condition: string | null;
      holds: string | null;
    }>();
  const dq = await loadDiagnosisAndQuotes(db, { jobId: j.id, bookingId: j.booking_id }, "staff");
  return {
    reference,
    status: j.status,
    version: j.version,
    branch: j.branch,
    vehicle: j.vehicle,
    safetyClass: j.safety_class,
    symptom: j.symptom,
    assets: assets.map((a) => ({
      tag: a.tag,
      kind: a.kind,
      condition: a.condition,
      activeHolds: a.holds ? a.holds.split(",") : [],
    })),
    reports: dq.reports,
    approvedQuote: dq.quotes.find((q) => q.status === "approved") ?? null,
    work: await loadWorkData(db, j.id),
  };
}

/** Customer handover confirmation data (verified owner only). */
export async function customerOpenHandover(db: D1Database, actor: Actor | null, reference: string) {
  if (!actor || actor.profileStatus !== "active" || !BOOKING_REF_RE.test(reference)) return null;
  const row = await db
    .prepare(
      `SELECT h.id, h.outcome, h.items_snapshot, h.snapshot_hash FROM asset_handovers h JOIN repair_jobs j ON j.id = h.job_id
         JOIN repair_bookings b ON b.id = j.booking_id WHERE b.reference = ?1 AND b.customer_user_id = ?2 AND h.status = 'prepared'`,
    )
    .bind(reference, actor.userId)
    .first<{ id: string; outcome: string; items_snapshot: string; snapshot_hash: string }>();
  if (!row) return null;
  const snap = JSON.parse(row.items_snapshot) as { assets: string[]; accessories: string[] };
  return {
    id: row.id,
    outcome: row.outcome,
    assets: snap.assets,
    accessories: snap.accessories,
    snapshotHash: row.snapshot_hash,
  };
}
