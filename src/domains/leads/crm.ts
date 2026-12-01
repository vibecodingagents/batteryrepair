import { GuardedBatch, GuardFailedError } from "../../lib/db/guarded-batch";
import { authorize, CatalogueAdminError } from "../catalogue/admin";
import type { Actor } from "../identity/actor";
import {
  addBusinessMinutes,
  LEAD_TRANSITIONS,
  maskEmail,
  maskPhone,
  REFERENCE_RE,
  type LeadStatus,
} from "./rules";

/**
 * Staff lead inbox (docs 09, 10, 17). Every read and write requires an
 * MFA-assured admin-portal session plus an explicit `leads.intake` grant.
 * Lists are masked; full contact data is returned only by `revealContact`,
 * which writes an audit event first. Writes are version-guarded D1 batches.
 */
export class LeadCrmError extends Error {
  constructor(
    readonly code: "forbidden" | "invalid" | "not_found" | "transition_not_allowed" | "stale",
  ) {
    super(code);
    this.name = "LeadCrmError";
  }
}

export async function authorizeLeads(db: D1Database, actor: Actor | null): Promise<Actor> {
  try {
    return await authorize(db, actor, "leads.intake");
  } catch (err) {
    if (err instanceof CatalogueAdminError) throw new LeadCrmError("forbidden");
    throw err;
  }
}

export const LOST_REASONS = [
  "unreachable",
  "not_interested",
  "price",
  "out_of_area",
  "unsupported_vehicle",
  "chose_other_provider",
  "other",
] as const;
export type LostReason = (typeof LOST_REASONS)[number];
const TERMINAL: ReadonlySet<LeadStatus> = new Set(["lost", "duplicate", "spam", "closed"]);

export interface InboxFilters {
  status?: LeadStatus | "open";
  kind?: "repair" | "quote" | "fleet" | "unserved";
  urgent?: boolean;
  overdue?: boolean;
  reference?: string;
}

export interface InboxRow {
  id: string;
  reference: string;
  kind: string;
  status: LeadStatus;
  priority: "urgent" | "normal";
  score: number;
  city: string | null;
  receivedAt: number;
  firstContactDue: number | null;
  overdue: boolean;
  maskedPhone: string;
  ownerName: string | null;
  isDemo: boolean;
}

export async function listInbox(
  db: D1Database,
  actor: Actor | null,
  filters: InboxFilters,
  now = Date.now(),
): Promise<InboxRow[]> {
  await authorizeLeads(db, actor);
  const status = filters.status ?? "open";
  const ref = filters.reference && REFERENCE_RE.test(filters.reference) ? filters.reference : null;
  const { results } = await db
    .prepare(
      `SELECT l.id, l.reference, l.kind, l.status, l.priority, l.score, l.lead_received_at, l.is_demo,
              ci.name AS city, c.phone_e164, u.name AS owner_name,
              (SELECT MIN(t.due_at) FROM crm_tasks t WHERE t.lead_id = l.id AND t.kind = 'first_contact' AND t.state = 'open') AS due
         FROM leads l
         JOIN lead_contacts c ON c.lead_id = l.id
         LEFT JOIN cities ci ON ci.id = l.city_id
         LEFT JOIN user u ON u.id = l.owner_user_id
        WHERE (?1 = 'open' AND l.status IN ('new','needs_info','qualified','in_house') OR l.status = ?1)
          AND (?2 IS NULL OR l.kind = ?2)
          AND (?3 = 0 OR l.priority = 'urgent')
          AND (?4 IS NULL OR l.reference = ?4)
        ORDER BY (l.priority = 'urgent') DESC, COALESCE(due, l.lead_received_at) ASC
        LIMIT 200`,
    )
    .bind(status, filters.kind ?? null, filters.urgent ? 1 : 0, ref)
    .all<{
      id: string;
      reference: string;
      kind: string;
      status: LeadStatus;
      priority: "urgent" | "normal";
      score: number;
      lead_received_at: number;
      is_demo: number;
      city: string | null;
      phone_e164: string;
      owner_name: string | null;
      due: number | null;
    }>();
  const rows = results.map((r) => ({
    id: r.id,
    reference: r.reference,
    kind: r.kind,
    status: r.status,
    priority: r.priority,
    score: r.score,
    city: r.city,
    receivedAt: r.lead_received_at,
    firstContactDue: r.due,
    overdue: r.due !== null && r.due < now,
    maskedPhone: maskPhone(r.phone_e164),
    ownerName: r.owner_name,
    isDemo: r.is_demo === 1,
  }));
  return filters.overdue ? rows.filter((r) => r.overdue) : rows;
}

export interface LeadDetail {
  id: string;
  reference: string;
  kind: string;
  status: LeadStatus;
  priority: string;
  score: number;
  version: number;
  symptom: string;
  serviceMode: string;
  preferredWindow: string;
  eligibleAtIntake: boolean;
  fleetSize: number | null;
  pin: string | null;
  lostReason: string | null;
  duplicateOfReference: string | null;
  receivedAt: number;
  isDemo: boolean;
  location: { state: string | null; city: string | null; area: string | null };
  vehicle: { category: string | null; variant: string | null; text: string | null };
  service: string | null;
  product: string | null;
  description: string | null;
  owner: { id: string; name: string } | null;
  contact: {
    name: string;
    maskedPhone: string;
    maskedEmail: string | null;
    company: string | null;
  };
  consents: { scope: string; status: string; version: string; at: number }[];
  events: {
    type: string;
    from: string | null;
    to: string | null;
    reason: string | null;
    actor: string | null;
    at: number;
  }[];
  attempts: { channel: string; outcome: string; note: string | null; actor: string; at: number }[];
  tasks: { id: string; kind: string; dueAt: number; state: string; overdue: boolean }[];
  allowedTransitions: LeadStatus[];
  possibleDuplicates: { reference: string; status: string; receivedAt: number }[];
}

export async function getLeadDetail(
  db: D1Database,
  actor: Actor | null,
  reference: string,
  now = Date.now(),
): Promise<LeadDetail | null> {
  await authorizeLeads(db, actor);
  if (!REFERENCE_RE.test(reference)) return null;
  const l = await db
    .prepare(
      `SELECT l.*, s.name AS state_name, ci.name AS city_name, a.name AS area_name, vc.name AS category_name,
              (b.name || ' ' || m.name || ' ' || v.name) AS variant_name, sv.name AS service_name, p.name AS product_name,
              d.reference AS duplicate_ref, u.name AS owner_name,
              c.name AS contact_name, c.phone_e164, c.email, c.company_name,
              n.customer_description, n.vehicle_description
         FROM leads l
         JOIN lead_contacts c ON c.lead_id = l.id
         LEFT JOIN lead_private_notes n ON n.lead_id = l.id
         LEFT JOIN states s ON s.id = l.state_id
         LEFT JOIN cities ci ON ci.id = l.city_id
         LEFT JOIN service_areas a ON a.id = l.area_id
         LEFT JOIN vehicle_categories vc ON vc.id = l.vehicle_category_id
         LEFT JOIN vehicle_variants v ON v.id = l.variant_id
         LEFT JOIN vehicle_models m ON m.id = v.model_id
         LEFT JOIN vehicle_brands b ON b.id = m.brand_id
         LEFT JOIN services sv ON sv.id = l.service_id
         LEFT JOIN products p ON p.id = l.product_id
         LEFT JOIN leads d ON d.id = l.duplicate_of
         LEFT JOIN user u ON u.id = l.owner_user_id
        WHERE l.reference = ?`,
    )
    .bind(reference)
    .first<Record<string, string | number | null>>();
  if (!l) return null;
  const id = String(l.id);
  const [consents, events, attempts, tasks, dupes] = await db.batch([
    db
      .prepare(
        "SELECT scope, status, notice_version AS version, occurred_at AS at FROM lead_consents WHERE lead_id = ? ORDER BY occurred_at",
      )
      .bind(id),
    db
      .prepare(
        `SELECT e.type, e.from_status AS "from", e.to_status AS "to", e.reason, u.name AS actor, e.occurred_at AS at
           FROM lead_events e LEFT JOIN user u ON u.id = e.actor_id WHERE e.lead_id = ? ORDER BY e.occurred_at DESC LIMIT 100`,
      )
      .bind(id),
    db
      .prepare(
        `SELECT a.channel, a.outcome, a.note, u.name AS actor, a.occurred_at AS at
           FROM lead_contact_attempts a JOIN user u ON u.id = a.actor_id WHERE a.lead_id = ? ORDER BY a.occurred_at DESC LIMIT 100`,
      )
      .bind(id),
    db
      .prepare(
        "SELECT id, kind, due_at AS dueAt, state FROM crm_tasks WHERE lead_id = ? ORDER BY due_at",
      )
      .bind(id),
    // Same phone, other non-duplicate leads in the last 30 days (review only; never auto-merged).
    db
      .prepare(
        `SELECT o.reference, o.status, o.lead_received_at AS receivedAt
           FROM leads o JOIN lead_contacts oc ON oc.lead_id = o.id
          WHERE oc.phone_e164 = ?1 AND o.id <> ?2 AND o.status <> 'duplicate' AND o.lead_received_at > ?3
          ORDER BY o.lead_received_at DESC LIMIT 10`,
      )
      .bind(l.phone_e164, id, Number(l.lead_received_at) - 30 * 86400_000),
  ]);
  const status = l.status as LeadStatus;
  return {
    id,
    reference: String(l.reference),
    kind: String(l.kind),
    status,
    priority: String(l.priority),
    score: Number(l.score),
    version: Number(l.version),
    symptom: String(l.symptom),
    serviceMode: String(l.service_mode),
    preferredWindow: String(l.preferred_window),
    eligibleAtIntake: l.eligible_at_intake === 1,
    fleetSize: l.fleet_size === null ? null : Number(l.fleet_size),
    pin: (l.pin as string | null) ?? null,
    lostReason: (l.lost_reason as string | null) ?? null,
    duplicateOfReference: (l.duplicate_ref as string | null) ?? null,
    receivedAt: Number(l.lead_received_at),
    isDemo: l.is_demo === 1,
    location: {
      state: (l.state_name as string | null) ?? null,
      city: (l.city_name as string | null) ?? null,
      area: (l.area_name as string | null) ?? null,
    },
    vehicle: {
      category: (l.category_name as string | null) ?? null,
      variant: (l.variant_name as string | null) ?? null,
      text: (l.vehicle_description as string | null) ?? null,
    },
    service: (l.service_name as string | null) ?? null,
    product: (l.product_name as string | null) ?? null,
    description: (l.customer_description as string | null) ?? null,
    owner: l.owner_user_id ? { id: String(l.owner_user_id), name: String(l.owner_name) } : null,
    contact: {
      name: String(l.contact_name),
      maskedPhone: maskPhone(String(l.phone_e164)),
      maskedEmail: maskEmail((l.email as string | null) ?? null),
      company: (l.company_name as string | null) ?? null,
    },
    consents: consents!.results as LeadDetail["consents"],
    events: events!.results as LeadDetail["events"],
    attempts: attempts!.results as LeadDetail["attempts"],
    tasks: (tasks!.results as { id: string; kind: string; dueAt: number; state: string }[]).map(
      (t) => ({ ...t, overdue: t.state === "open" && t.dueAt < now }),
    ),
    allowedTransitions: LEAD_TRANSITIONS[status],
    possibleDuplicates: dupes!.results as LeadDetail["possibleDuplicates"],
  };
}

function audit(
  db: D1Database,
  actorId: string,
  action: string,
  leadId: string,
  requestId: string,
  metadata: Record<string, unknown>,
  now: number,
) {
  return db
    .prepare(
      "INSERT INTO audit_events (id, actor_id, action, resource_type, resource_id, request_id, outcome, metadata, occurred_at) VALUES (?, ?, ?, 'lead', ?, ?, 'success', ?, ?)",
    )
    .bind(crypto.randomUUID(), actorId, action, leadId, requestId, JSON.stringify(metadata), now);
}

async function leadIdFor(db: D1Database, reference: string): Promise<string> {
  if (!REFERENCE_RE.test(reference)) throw new LeadCrmError("not_found");
  const row = await db
    .prepare("SELECT id FROM leads WHERE reference = ?")
    .bind(reference)
    .first<{ id: string }>();
  if (!row) throw new LeadCrmError("not_found");
  return row.id;
}

/** Full contact details for a permitted staff member; the audit row is written first. */
export async function revealContact(
  db: D1Database,
  actor: Actor | null,
  reference: string,
  requestId: string,
  now = Date.now(),
): Promise<{ phone: string; email: string | null }> {
  const a = await authorizeLeads(db, actor);
  const leadId = await leadIdFor(db, reference);
  await audit(db, a.userId, "lead.contact_revealed", leadId, requestId, {}, now).run();
  const c = await db
    .prepare("SELECT phone_e164, email FROM lead_contacts WHERE lead_id = ?")
    .bind(leadId)
    .first<{ phone_e164: string; email: string | null }>();
  if (!c) throw new LeadCrmError("not_found");
  return { phone: c.phone_e164, email: c.email };
}

export async function transitionLead(
  db: D1Database,
  actor: Actor | null,
  input: {
    reference: string;
    to: LeadStatus;
    version: number;
    reason?: string;
    lostReason?: LostReason;
    duplicateOf?: string;
  },
  requestId: string,
  now = Date.now(),
): Promise<void> {
  const a = await authorizeLeads(db, actor);
  const lead = await db
    .prepare("SELECT id, status, version FROM leads WHERE reference = ?")
    .bind(input.reference)
    .first<{ id: string; status: LeadStatus; version: number }>();
  if (!lead) throw new LeadCrmError("not_found");
  if (lead.version !== input.version) throw new LeadCrmError("stale");
  if (!LEAD_TRANSITIONS[lead.status].includes(input.to))
    throw new LeadCrmError("transition_not_allowed");
  const reason = input.reason?.trim() || null;
  if (input.to === "lost" && !input.lostReason) throw new LeadCrmError("invalid");
  if ((input.to === "spam" || lead.status === "lost") && !reason) throw new LeadCrmError("invalid");
  let duplicateOf: string | null = null;
  if (input.to === "duplicate") {
    if (!input.duplicateOf || input.duplicateOf === input.reference)
      throw new LeadCrmError("invalid");
    const target = await db
      .prepare("SELECT id FROM leads WHERE reference = ? AND status <> 'duplicate'")
      .bind(input.duplicateOf)
      .first<{ id: string }>();
    if (!target) throw new LeadCrmError("invalid");
    duplicateOf = target.id;
  }
  const batch = new GuardedBatch(db)
    .guarded(
      db
        .prepare(
          `UPDATE leads SET status = ?1, version = version + 1, updated_at = ?2,
                  lost_reason = CASE WHEN ?1 = 'lost' THEN ?3 WHEN ?1 = 'new' THEN NULL ELSE lost_reason END,
                  duplicate_of = CASE WHEN ?1 = 'duplicate' THEN ?4 ELSE duplicate_of END
            WHERE id = ?5 AND status = ?6 AND version = ?7`,
        )
        .bind(
          input.to,
          now,
          input.lostReason ?? null,
          duplicateOf,
          lead.id,
          lead.status,
          input.version,
        ),
      "lead_version",
    )
    .add(
      db
        .prepare(
          "INSERT INTO lead_events (id, lead_id, actor_id, type, from_status, to_status, reason, details, occurred_at) VALUES (?, ?, ?, 'lead.status_changed', ?, ?, ?, ?, ?)",
        )
        .bind(
          crypto.randomUUID(),
          lead.id,
          a.userId,
          lead.status,
          input.to,
          reason,
          JSON.stringify(input.lostReason ? { lostReason: input.lostReason } : {}),
          now,
        ),
    )
    .add(
      audit(
        db,
        a.userId,
        "lead.status_changed",
        lead.id,
        requestId,
        {
          from: lead.status,
          to: input.to,
        },
        now,
      ),
    )
    .add(
      db
        .prepare(
          "INSERT INTO analytics_domain_outbox (id, event_key, event_type, entity_type, entity_id, dimensions, occurred_at, status, attempts) VALUES (?, ?, 'lead.status_changed', 'lead', ?, ?, ?, 'pending', 0)",
        )
        .bind(
          crypto.randomUUID(),
          `lead.status_changed:${lead.id}:${input.version + 1}`,
          lead.id,
          JSON.stringify({ from: lead.status, to: input.to }),
          now,
        ),
    );
  if (TERMINAL.has(input.to)) {
    batch.add(
      db
        .prepare(
          "UPDATE crm_tasks SET state = 'cancelled', completed_at = ?, completed_by = ? WHERE lead_id = ? AND state = 'open'",
        )
        .bind(now, a.userId, lead.id),
    );
  }
  try {
    await batch.run();
  } catch (err) {
    if (err instanceof GuardFailedError) throw new LeadCrmError("stale");
    throw err;
  }
}

/** Claim ownership. Ownership changes never reset the first-attempt clock (doc 17). */
export async function assignToSelf(
  db: D1Database,
  actor: Actor | null,
  input: { reference: string; version: number },
  requestId: string,
  now = Date.now(),
): Promise<void> {
  const a = await authorizeLeads(db, actor);
  const leadId = await leadIdFor(db, input.reference);
  try {
    await new GuardedBatch(db)
      .guarded(
        db
          .prepare(
            `UPDATE leads SET owner_user_id = ?1, version = version + 1, updated_at = ?2
              WHERE id = ?3 AND version = ?4 AND status IN ('new','needs_info','qualified','in_house') AND (owner_user_id IS NULL OR owner_user_id <> ?1)`,
          )
          .bind(a.userId, now, leadId, input.version),
        "lead_version",
      )
      .add(
        db
          .prepare(
            "INSERT INTO lead_events (id, lead_id, actor_id, type, details, occurred_at) VALUES (?, ?, ?, 'lead.assigned', ?, ?)",
          )
          .bind(crypto.randomUUID(), leadId, a.userId, JSON.stringify({ owner: a.userId }), now),
      )
      .add(audit(db, a.userId, "lead.assigned", leadId, requestId, { owner: a.userId }, now))
      .run();
  } catch (err) {
    if (err instanceof GuardFailedError) throw new LeadCrmError("stale");
    throw err;
  }
}

export const ATTEMPT_CHANNELS = ["phone", "email", "whatsapp_manual", "in_person"] as const;
export const ATTEMPT_OUTCOMES = [
  "connected",
  "no_answer",
  "voicemail",
  "wrong_number",
  "message_sent",
] as const;
const FOLLOW_UP_MINUTES = 240;

/**
 * Record an actual human contact attempt. The first attempt completes the
 * first-contact task; unanswered attempts schedule one follow-up.
 */
export async function logContactAttempt(
  db: D1Database,
  actor: Actor | null,
  input: {
    reference: string;
    channel: (typeof ATTEMPT_CHANNELS)[number];
    outcome: (typeof ATTEMPT_OUTCOMES)[number];
    note?: string;
  },
  requestId: string,
  now = Date.now(),
): Promise<void> {
  const a = await authorizeLeads(db, actor);
  const lead = await db
    .prepare("SELECT id, status FROM leads WHERE reference = ?")
    .bind(input.reference)
    .first<{ id: string; status: LeadStatus }>();
  if (!lead) throw new LeadCrmError("not_found");
  if (TERMINAL.has(lead.status) || lead.status === "won")
    throw new LeadCrmError("transition_not_allowed");
  const attemptId = crypto.randomUUID();
  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        "INSERT INTO lead_contact_attempts (id, lead_id, actor_id, channel, outcome, note, occurred_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        attemptId,
        lead.id,
        a.userId,
        input.channel,
        input.outcome,
        input.note?.trim() || null,
        now,
      ),
    db
      .prepare(
        "INSERT INTO lead_events (id, lead_id, actor_id, type, details, occurred_at) VALUES (?, ?, ?, 'lead.contact_attempted', ?, ?)",
      )
      .bind(
        crypto.randomUUID(),
        lead.id,
        a.userId,
        JSON.stringify({ channel: input.channel, outcome: input.outcome }),
        now,
      ),
    db
      .prepare(
        "UPDATE crm_tasks SET state = 'done', completed_at = ?, completed_by = ? WHERE lead_id = ? AND kind = 'first_contact' AND state = 'open'",
      )
      .bind(now, a.userId, lead.id),
    audit(
      db,
      a.userId,
      "lead.contact_attempted",
      lead.id,
      requestId,
      {
        channel: input.channel,
        outcome: input.outcome,
      },
      now,
    ),
  ];
  if (input.outcome === "no_answer" || input.outcome === "voicemail") {
    stmts.push(
      db
        .prepare(
          `INSERT INTO crm_tasks (id, lead_id, kind, assigned_user_id, due_at, state, note, created_at, dedupe_key)
           SELECT ?1, ?2, 'follow_up', ?3, ?4, 'open', NULL, ?5, ?6
            WHERE NOT EXISTS (SELECT 1 FROM crm_tasks WHERE lead_id = ?2 AND kind = 'follow_up' AND state = 'open')`,
        )
        .bind(
          crypto.randomUUID(),
          lead.id,
          a.userId,
          addBusinessMinutes(now, FOLLOW_UP_MINUTES),
          now,
          `follow_up:${attemptId}`,
        ),
    );
  }
  await db.batch(stmts);
}

export async function completeTask(
  db: D1Database,
  actor: Actor | null,
  input: { reference: string; taskId: string },
  requestId: string,
  now = Date.now(),
): Promise<void> {
  const a = await authorizeLeads(db, actor);
  const leadId = await leadIdFor(db, input.reference);
  try {
    await new GuardedBatch(db)
      .guarded(
        db
          .prepare(
            "UPDATE crm_tasks SET state = 'done', completed_at = ?, completed_by = ? WHERE id = ? AND lead_id = ? AND state = 'open' AND kind <> 'first_contact'",
          )
          .bind(now, a.userId, input.taskId, leadId),
        "task_open",
      )
      .add(
        audit(
          db,
          a.userId,
          "lead.task_completed",
          leadId,
          requestId,
          { taskId: input.taskId },
          now,
        ),
      )
      .run();
  } catch (err) {
    // First-contact tasks close only through a recorded attempt.
    if (err instanceof GuardFailedError) throw new LeadCrmError("transition_not_allowed");
    throw err;
  }
}

export interface InboxSummary {
  open: number;
  newToday: number;
  urgentOpen: number;
  overdueFirstContact: number;
  firstAttempt: { sample: number; p50Ms: number | null; p90Ms: number | null; awaiting: number };
}

function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)]!;
}

/**
 * Dashboard counts from canonical D1. `lead_received_to_first_attempt_ms`
 * (doc 17): one duration per canonical lead received in the cohort (excludes
 * duplicate/spam), earliest human attempt after receipt; leads without an
 * attempt are reported as `awaiting`, never imputed.
 */
export async function inboxSummary(
  db: D1Database,
  actor: Actor | null,
  opts: { cohortStart: number; now?: number },
): Promise<InboxSummary> {
  await authorizeLeads(db, actor);
  const now = opts.now ?? Date.now();
  const dayStart = now - ((now + 5.5 * 3600_000) % 86400_000);
  const [counts, durations] = await db.batch([
    db
      .prepare(
        `SELECT
           SUM(status IN ('new','needs_info','qualified','in_house')) AS open,
           SUM(lead_received_at >= ?1 AND status NOT IN ('duplicate','spam')) AS new_today,
           SUM(priority = 'urgent' AND status IN ('new','needs_info','qualified','in_house')) AS urgent_open,
           (SELECT COUNT(*) FROM crm_tasks t JOIN leads x ON x.id = t.lead_id
             WHERE t.kind = 'first_contact' AND t.state = 'open' AND t.due_at < ?2 AND x.status IN ('new','needs_info','qualified','in_house')) AS overdue
         FROM leads`,
      )
      .bind(dayStart, now),
    db
      .prepare(
        `SELECT (SELECT MIN(a.occurred_at) FROM lead_contact_attempts a WHERE a.lead_id = l.id AND a.occurred_at >= l.lead_received_at) - l.lead_received_at AS ms
           FROM leads l WHERE l.lead_received_at >= ?1 AND l.status NOT IN ('duplicate','spam')`,
      )
      .bind(opts.cohortStart),
  ]);
  const c = counts!.results[0] as Record<string, number | null>;
  const all = (durations!.results as { ms: number | null }[]).map((r) => r.ms);
  const done = all.filter((m): m is number => m !== null).sort((x, y) => x - y);
  return {
    open: c.open ?? 0,
    newToday: c.new_today ?? 0,
    urgentOpen: c.urgent_open ?? 0,
    overdueFirstContact: c.overdue ?? 0,
    firstAttempt: {
      sample: done.length,
      p50Ms: percentile(done, 50),
      p90Ms: percentile(done, 90),
      awaiting: all.length - done.length,
    },
  };
}
