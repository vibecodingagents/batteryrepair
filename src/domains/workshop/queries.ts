import type { Actor } from "../identity/actor";
import { maskPhone } from "../leads/rules";
import { assertBranch, authorizeWorkshop, has, WorkshopError } from "./access";
import { ASSET_TAG_RE, BOOKING_REF_RE, type BookingStatus, type JobStatus } from "./rules";

/**
 * Read projections for the workshop (docs 08, 57). Every read authorizes the
 * actor and applies branch scope in SQL before anything is projected.
 * Serial numbers appear only with asset.read; contact data is masked.
 */
export interface RepairRow {
  reference: string;
  leadReference: string | null;
  branch: string;
  bookingStatus: BookingStatus;
  jobStatus: JobStatus | null;
  scheduledAt: number | null;
  technician: string | null;
  urgent: boolean;
  updatedAt: number;
  isDemo: boolean;
}

export async function listRepairs(
  db: D1Database,
  actor: Actor | null,
  filter: { view?: "open" | "all" } = {},
): Promise<RepairRow[]> {
  const scope = await authorizeWorkshop(db, actor, [
    "repairs.manage",
    "repairs.diagnose",
    "asset.intake",
    "repairs.qa",
  ]);
  const branchList = scope.branches === null ? null : JSON.stringify([...scope.branches]);
  const { results } = await db
    .prepare(
      `SELECT b.reference, l.reference AS lead_reference, br.name AS branch, b.status AS booking_status, j.status AS job_status,
              b.scheduled_at, u.name AS technician, COALESCE(l.urgent_safety, 0) AS urgent,
              MAX(b.updated_at, COALESCE(j.updated_at, 0)) AS updated_at, b.is_demo
         FROM repair_bookings b
         JOIN branches br ON br.id = b.branch_id
         LEFT JOIN leads l ON l.id = b.lead_id
         LEFT JOIN repair_jobs j ON j.booking_id = b.id
         LEFT JOIN user u ON u.id = j.assigned_technician_id
        WHERE (?1 IS NULL OR b.branch_id IN (SELECT value FROM json_each(?1)))
          AND (?2 = 'all' OR (b.status IN ('triage','needs_info','scheduled')
               OR (b.status = 'checked_in' AND j.status NOT IN ('completed','cancelled','declined','rejected','expired'))))
        ORDER BY (j.status = 'safety_hold') DESC, urgent DESC, updated_at DESC
        LIMIT 200`,
    )
    .bind(branchList, filter.view ?? "open")
    .all<{
      reference: string;
      lead_reference: string | null;
      branch: string;
      booking_status: BookingStatus;
      job_status: JobStatus | null;
      scheduled_at: number | null;
      technician: string | null;
      urgent: number;
      updated_at: number;
      is_demo: number;
    }>();
  return results.map((r) => ({
    reference: r.reference,
    leadReference: r.lead_reference,
    branch: r.branch,
    bookingStatus: r.booking_status,
    jobStatus: r.job_status,
    scheduledAt: r.scheduled_at,
    technician: r.technician,
    urgent: r.urgent === 1,
    updatedAt: r.updated_at,
    isDemo: r.is_demo === 1,
  }));
}

export interface HoldView {
  id: string;
  type: string;
  reason: string;
  state: string;
  version: number;
  placedAt: number;
  placedBy: string | null;
  releasedAt: number | null;
  releaseReason: string | null;
}

export interface RepairDetail {
  reference: string;
  bookingId: string;
  jobId: string | null;
  booking: {
    status: BookingStatus;
    version: number;
    scheduledAt: number | null;
    closeReason: string | null;
    branchId: string;
    branch: string;
    service: string | null;
    vehicle: string | null;
    createdAt: number;
    isDemo: boolean;
  };
  lead: { reference: string; urgent: boolean; symptom: string } | null;
  customer: { name: string; maskedPhone: string; account: boolean } | null;
  job: {
    status: JobStatus;
    version: number;
    holdReturnStatus: JobStatus | null;
    technicianId: string | null;
    technician: string | null;
    safetyClass: string;
    checkedInAt: number;
    closeReason: string | null;
  } | null;
  assets: {
    tag: string;
    kind: string;
    version: number;
    identificationStatus: string;
    custodyState: string;
    storageLocation: string | null;
    condition: string | null;
    accessories: string[];
    holds: HoldView[];
  }[];
  timeline: {
    type: string;
    from: string | null;
    to: string | null;
    actor: string | null;
    publicMessage: string | null;
    internalNote: string | null;
    at: number;
  }[];
  technicians: { id: string; name: string }[];
}

export async function getRepairDetail(
  db: D1Database,
  actor: Actor | null,
  reference: string,
): Promise<RepairDetail | null> {
  const scope = await authorizeWorkshop(db, actor, [
    "repairs.manage",
    "repairs.diagnose",
    "asset.intake",
    "repairs.qa",
  ]);
  if (!BOOKING_REF_RE.test(reference)) return null;
  const r = await db
    .prepare(
      `SELECT b.id, b.reference, b.status, b.version, b.scheduled_at, b.close_reason, b.branch_id, br.name AS branch_name,
              s.name AS service_name, (vb.name || ' ' || vm.name || ' ' || vv.name) AS vehicle, b.created_at, b.is_demo,
              b.customer_user_id, l.reference AS lead_reference, l.urgent_safety, l.symptom, c.name AS contact_name, c.phone_e164,
              j.id AS job_id, j.status AS job_status, j.version AS job_version, j.hold_return_status, j.assigned_technician_id,
              tu.name AS technician_name, j.safety_class, j.checked_in_at, j.close_reason AS job_close_reason
         FROM repair_bookings b
         JOIN branches br ON br.id = b.branch_id
         LEFT JOIN services s ON s.id = b.service_id
         LEFT JOIN vehicle_variants vv ON vv.id = b.variant_id
         LEFT JOIN vehicle_models vm ON vm.id = vv.model_id
         LEFT JOIN vehicle_brands vb ON vb.id = vm.brand_id
         LEFT JOIN leads l ON l.id = b.lead_id
         LEFT JOIN lead_contacts c ON c.lead_id = l.id
         LEFT JOIN repair_jobs j ON j.booking_id = b.id
         LEFT JOIN user tu ON tu.id = j.assigned_technician_id
        WHERE b.reference = ?`,
    )
    .bind(reference)
    .first<Record<string, string | number | null>>();
  if (!r) return null;
  try {
    assertBranch(scope, String(r.branch_id));
  } catch {
    return null;
  }
  const bookingId = String(r.id);
  const jobId = r.job_id ? String(r.job_id) : null;
  const [assets, holds, timeline, techs] = await db.batch([
    db
      .prepare(
        `SELECT a.id, a.internal_tag AS tag, a.kind, a.version, a.identification_status AS identificationStatus, a.custody_state AS custodyState,
                a.storage_location AS storageLocation, i.condition_code AS condition, i.accessories
           FROM asset_job_links l JOIN battery_assets a ON a.id = l.asset_id
           LEFT JOIN asset_intakes i ON i.asset_id = a.id AND i.job_id = l.job_id
          WHERE l.job_id = ?1 AND l.role = 'received' ORDER BY l.linked_at`,
      )
      .bind(jobId),
    db
      .prepare(
        `SELECT h.asset_id, h.id, h.type, h.reason_code AS reason, h.state, h.version, h.placed_at AS placedAt, pu.name AS placedBy,
                h.released_at AS releasedAt, h.release_reason AS releaseReason
           FROM asset_holds h JOIN asset_job_links l ON l.asset_id = h.asset_id AND l.job_id = ?1 AND l.role = 'received'
           LEFT JOIN user pu ON pu.id = h.placed_by ORDER BY h.placed_at DESC`,
      )
      .bind(jobId),
    db
      .prepare(
        `SELECT e.event_type AS type, e.from_status AS "from", e.to_status AS "to", u.name AS actor, e.public_message AS publicMessage,
                e.internal_note AS internalNote, e.occurred_at AS at
           FROM repair_events e LEFT JOIN user u ON u.id = e.actor_id WHERE e.booking_id = ? ORDER BY e.occurred_at DESC, e.rowid DESC LIMIT 200`,
      )
      .bind(bookingId),
    db
      .prepare(
        `SELECT DISTINCT u.id, u.name FROM role_memberships m JOIN user u ON u.id = m.user_id JOIN profiles p ON p.id = u.id AND p.status = 'active'
          WHERE m.active = 1 AND ((m.role IN ('technician','staff') AND m.branch_id = ?1) OR (m.role IN ('super_admin','admin') AND m.branch_id IS NULL))
          ORDER BY u.name LIMIT 100`,
      )
      .bind(String(r.branch_id)),
  ]);
  const holdRows = holds!.results as (HoldView & { asset_id: string })[];
  return {
    reference: String(r.reference),
    bookingId,
    jobId,
    booking: {
      status: r.status as BookingStatus,
      version: Number(r.version),
      scheduledAt: r.scheduled_at === null ? null : Number(r.scheduled_at),
      closeReason: (r.close_reason as string | null) ?? null,
      branchId: String(r.branch_id),
      branch: String(r.branch_name),
      service: (r.service_name as string | null) ?? null,
      vehicle: (r.vehicle as string | null) ?? null,
      createdAt: Number(r.created_at),
      isDemo: r.is_demo === 1,
    },
    lead: r.lead_reference
      ? {
          reference: String(r.lead_reference),
          urgent: r.urgent_safety === 1,
          symptom: String(r.symptom),
        }
      : null,
    customer: r.contact_name
      ? {
          name: String(r.contact_name),
          maskedPhone: maskPhone(String(r.phone_e164)),
          account: r.customer_user_id !== null,
        }
      : null,
    job: jobId
      ? {
          status: r.job_status as JobStatus,
          version: Number(r.job_version),
          holdReturnStatus: (r.hold_return_status as JobStatus | null) ?? null,
          technicianId: (r.assigned_technician_id as string | null) ?? null,
          technician: (r.technician_name as string | null) ?? null,
          safetyClass: String(r.safety_class),
          checkedInAt: Number(r.checked_in_at),
          closeReason: (r.job_close_reason as string | null) ?? null,
        }
      : null,
    assets: (
      assets!.results as {
        id: string;
        tag: string;
        kind: string;
        version: number;
        identificationStatus: string;
        custodyState: string;
        storageLocation: string | null;
        condition: string | null;
        accessories: string | null;
      }[]
    ).map((a) => ({
      tag: a.tag,
      kind: a.kind,
      version: a.version,
      identificationStatus: a.identificationStatus,
      custodyState: a.custodyState,
      storageLocation: a.storageLocation,
      condition: a.condition,
      accessories: a.accessories ? (JSON.parse(a.accessories) as string[]) : [],
      holds: holdRows.filter((h) => h.asset_id === a.id).map(({ asset_id: _drop, ...h }) => h),
    })),
    timeline: timeline!.results as RepairDetail["timeline"],
    technicians: techs!.results as { id: string; name: string }[],
  };
}

export interface AssetRow {
  tag: string;
  kind: string;
  identificationStatus: string;
  ownerKind: string;
  custodyState: string;
  branch: string | null;
  activeHolds: number;
  updatedAt: number;
  isDemo: boolean;
}

export async function listAssets(db: D1Database, actor: Actor | null): Promise<AssetRow[]> {
  const scope = await authorizeWorkshop(db, actor, ["asset.read"]);
  const branchList = scope.branches === null ? null : JSON.stringify([...scope.branches]);
  const { results } = await db
    .prepare(
      `SELECT a.internal_tag AS tag, a.kind, a.identification_status AS identificationStatus, a.owner_kind AS ownerKind,
              a.custody_state AS custodyState, br.name AS branch, a.updated_at AS updatedAt, a.is_demo AS isDemo,
              (SELECT COUNT(*) FROM asset_holds h WHERE h.asset_id = a.id AND h.state = 'active') AS activeHolds
         FROM battery_assets a LEFT JOIN branches br ON br.id = a.current_branch_id
        WHERE ?1 IS NULL OR a.current_branch_id IN (SELECT value FROM json_each(?1))
        ORDER BY activeHolds DESC, a.updated_at DESC LIMIT 200`,
    )
    .bind(branchList)
    .all<Omit<AssetRow, "isDemo"> & { isDemo: number }>();
  return results.map((r) => ({ ...r, isDemo: r.isDemo === 1 }));
}

export interface AssetDetail {
  tag: string;
  kind: string;
  version: number;
  manufacturer: string | null;
  serial: string | null;
  identificationStatus: string;
  ownerKind: string;
  custodyState: string;
  branch: string | null;
  storageLocation: string | null;
  vehicle: string | null;
  isDemo: boolean;
  holds: HoldView[];
  custody: {
    sequence: number;
    type: string;
    from: string | null;
    to: string | null;
    actor: string | null;
    reason: string | null;
    at: number;
  }[];
  jobs: { bookingReference: string; role: string; jobStatus: string; at: number }[];
  intakes: {
    condition: string;
    accessories: string[];
    handedOverBy: string;
    receivedAt: number;
    receivedBy: string;
  }[];
  canPlaceHold: boolean;
  canReleaseHold: boolean;
  canReviewIdentity: boolean;
}

export async function getAsset(
  db: D1Database,
  actor: Actor | null,
  tag: string,
): Promise<AssetDetail | null> {
  const scope = await authorizeWorkshop(db, actor, ["asset.read"]);
  if (!ASSET_TAG_RE.test(tag)) return null;
  const a = await db
    .prepare(
      `SELECT a.*, br.name AS branch_name, (vb.name || ' ' || vm.name || ' ' || vv.name) AS vehicle
         FROM battery_assets a LEFT JOIN branches br ON br.id = a.current_branch_id
         LEFT JOIN vehicle_variants vv ON vv.id = a.variant_id
         LEFT JOIN vehicle_models vm ON vm.id = vv.model_id
         LEFT JOIN vehicle_brands vb ON vb.id = vm.brand_id
        WHERE a.internal_tag = ?`,
    )
    .bind(tag)
    .first<Record<string, string | number | null>>();
  if (!a) return null;
  try {
    assertBranch(scope, (a.current_branch_id as string | null) ?? null);
  } catch (err) {
    if (err instanceof WorkshopError) return null;
    throw err;
  }
  const id = String(a.id);
  const [holds, custody, jobs, intakes] = await db.batch([
    db
      .prepare(
        `SELECT h.id, h.type, h.reason_code AS reason, h.state, h.version, h.placed_at AS placedAt, pu.name AS placedBy,
                h.released_at AS releasedAt, h.release_reason AS releaseReason
           FROM asset_holds h LEFT JOIN user pu ON pu.id = h.placed_by WHERE h.asset_id = ? ORDER BY h.state, h.placed_at DESC`,
      )
      .bind(id),
    db
      .prepare(
        `SELECT e.sequence, e.event_type AS type, e.from_custodian AS "from", e.to_custodian AS "to", u.name AS actor, e.reason, e.occurred_at AS at
           FROM asset_custody_events e LEFT JOIN user u ON u.id = e.actor_id WHERE e.asset_id = ? ORDER BY e.sequence DESC LIMIT 200`,
      )
      .bind(id),
    db
      .prepare(
        `SELECT b.reference AS bookingReference, l.role, j.status AS jobStatus, l.linked_at AS at
           FROM asset_job_links l JOIN repair_jobs j ON j.id = l.job_id JOIN repair_bookings b ON b.id = j.booking_id
          WHERE l.asset_id = ? ORDER BY l.linked_at DESC LIMIT 50`,
      )
      .bind(id),
    db
      .prepare(
        `SELECT i.condition_code AS condition, i.accessories, i.handed_over_by AS handedOverBy, i.received_at AS receivedAt, u.name AS receivedBy
           FROM asset_intakes i JOIN user u ON u.id = i.received_by WHERE i.asset_id = ? ORDER BY i.received_at DESC LIMIT 50`,
      )
      .bind(id),
  ]);
  return {
    tag: String(a.internal_tag),
    kind: String(a.kind),
    version: Number(a.version),
    manufacturer: (a.manufacturer as string | null) ?? null,
    serial: (a.serial as string | null) ?? null,
    identificationStatus: String(a.identification_status),
    ownerKind: String(a.owner_kind),
    custodyState: String(a.custody_state),
    branch: (a.branch_name as string | null) ?? null,
    storageLocation: (a.storage_location as string | null) ?? null,
    vehicle: (a.vehicle as string | null) ?? null,
    isDemo: a.is_demo === 1,
    holds: holds!.results as HoldView[],
    custody: await withBranchNames(db, custody!.results as AssetDetail["custody"]),
    jobs: jobs!.results as AssetDetail["jobs"],
    intakes: (
      intakes!.results as {
        condition: string;
        accessories: string;
        handedOverBy: string;
        receivedAt: number;
        receivedBy: string;
      }[]
    ).map((i) => ({ ...i, accessories: JSON.parse(i.accessories) as string[] })),
    canPlaceHold: has(scope, "asset.hold.place"),
    canReleaseHold: has(scope, "asset.hold.release"),
    canReviewIdentity: has(scope, "asset.identity.review"),
  };
}

/** Show "Workshop: <branch name>" instead of internal custodian IDs. */
async function withBranchNames(db: D1Database, rows: AssetDetail["custody"]) {
  const ids = [
    ...new Set(
      rows
        .flatMap((r) => [r.from, r.to])
        .filter((v): v is string => !!v && v.startsWith("branch:"))
        .map((v) => v.slice(7)),
    ),
  ];
  if (ids.length === 0) return rows;
  const { results } = await db
    .prepare("SELECT id, name FROM branches WHERE id IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify(ids))
    .all<{ id: string; name: string }>();
  const names = new Map(results.map((r) => [r.id, r.name]));
  const show = (v: string | null) =>
    v?.startsWith("branch:") ? `Workshop: ${names.get(v.slice(7)) ?? "unknown branch"}` : v;
  return rows.map((r) => ({ ...r, from: show(r.from), to: show(r.to) }));
}
