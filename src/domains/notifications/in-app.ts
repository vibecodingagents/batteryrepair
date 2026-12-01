import { REFERENCE_RE } from "../leads/rules";

/**
 * In-app notification outbox delivery (docs 30, 32, 26). Only the `in_app`
 * channel is implemented; email/SMS/WhatsApp rows are never claimed here and
 * stay pending until their adapters pass their own release gates.
 * Templates render from non-PII payload fields only.
 */
const LEASE_MS = 60_000;
const MAX_ATTEMPTS = 5;
const PERMISSION_RECIPIENTS = new Set(["leads.intake"]);

interface Claimed {
  id: string;
  recipient_ref: string;
  template_id: string;
  payload: string;
  attempts: number;
  lease_until: number;
}

type Rendered = { kind: string; title: string; linkPath: string | null };

export function renderTemplate(templateId: string, payload: unknown): Rendered | null {
  if (templateId !== "lead_created_v1" || !payload || typeof payload !== "object") return null;
  const p = payload as { reference?: unknown; urgent?: unknown; kind?: unknown };
  if (typeof p.reference !== "string" || !REFERENCE_RE.test(p.reference)) return null;
  const kind = typeof p.kind === "string" && /^[a-z]{3,12}$/.test(p.kind) ? p.kind : "enquiry";
  return {
    kind: p.urgent === true ? "lead.urgent" : "lead.created",
    title:
      p.urgent === true
        ? `Urgent ${kind} enquiry ${p.reference} — safety concern reported`
        : `New ${kind} enquiry ${p.reference}`,
    linkPath: `/admin/leads/${p.reference}`,
  };
}

async function resolveRecipients(db: D1Database, ref: string): Promise<string[] | null> {
  const [type, value] = ref.split(":", 2) as [string, string | undefined];
  if (type === "permission" && value && PERMISSION_RECIPIENTS.has(value)) {
    // Current grant + active profile + active staff/admin membership, checked at delivery time.
    const { results } = await db
      .prepare(
        `SELECT DISTINCT p.user_id AS id FROM user_permissions p
           JOIN profiles pr ON pr.id = p.user_id AND pr.status = 'active'
          WHERE p.permission = ? AND p.active = 1
            AND EXISTS (SELECT 1 FROM role_memberships m WHERE m.user_id = p.user_id AND m.active = 1 AND m.role IN ('super_admin','admin','staff'))
          LIMIT 200`,
      )
      .bind(value)
      .all<{ id: string }>();
    return results.map((r) => r.id);
  }
  if (type === "user" && value) {
    const row = await db
      .prepare("SELECT id FROM profiles WHERE id = ? AND status = 'active'")
      .bind(value)
      .first<{ id: string }>();
    return row ? [row.id] : [];
  }
  return null;
}

export interface DeliveryResult {
  delivered: number;
  suppressed: number;
  dead: number;
  retried: number;
}

/** Bounded run: claims at most `limit` due in-app rows under a lease. */
export async function deliverInApp(
  db: D1Database,
  opts: { now?: number; limit?: number } = {},
): Promise<DeliveryResult> {
  const now = opts.now ?? Date.now();
  const leaseUntil = now + LEASE_MS;
  const { results } = await db
    .prepare(
      `UPDATE notification_outbox SET lease_until = ?1, attempts = attempts + 1
        WHERE id IN (SELECT id FROM notification_outbox
                      WHERE status = 'pending' AND channel = 'in_app' AND next_attempt_at <= ?2
                        AND (lease_until IS NULL OR lease_until <= ?2)
                      ORDER BY next_attempt_at LIMIT ?3)
        RETURNING id, recipient_ref, template_id, payload, attempts, lease_until`,
    )
    .bind(leaseUntil, now, opts.limit ?? 50)
    .all<Claimed>();
  const out: DeliveryResult = { delivered: 0, suppressed: 0, dead: 0, retried: 0 };
  const finish = (row: Claimed, status: string, category: string | null) =>
    db
      .prepare(
        "UPDATE notification_outbox SET status = ?1, last_error_category = ?2, lease_until = NULL WHERE id = ?3 AND lease_until = ?4 AND status = 'pending'",
      )
      .bind(status, category, row.id, row.lease_until);

  for (const row of results) {
    let payload: unknown = null;
    try {
      payload = JSON.parse(row.payload);
    } catch {
      payload = null;
    }
    const rendered = renderTemplate(row.template_id, payload);
    const recipients = rendered ? await resolveRecipients(db, row.recipient_ref) : null;
    if (!rendered || recipients === null) {
      await finish(row, "dead", rendered ? "unknown_recipient" : "invalid_template").run();
      out.dead++;
      continue;
    }
    if (recipients.length === 0) {
      await finish(row, "suppressed", "no_recipients").run();
      out.suppressed++;
      continue;
    }
    try {
      await db.batch([
        ...recipients.map((userId) =>
          db
            .prepare(
              "INSERT INTO in_app_notifications (id, user_id, kind, title, link_path, outbox_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (outbox_id, user_id) DO NOTHING",
            )
            .bind(
              crypto.randomUUID(),
              userId,
              rendered.kind,
              rendered.title,
              rendered.linkPath,
              row.id,
              now,
            ),
        ),
        finish(row, "delivered", null),
      ]);
      out.delivered++;
    } catch {
      const dead = row.attempts >= MAX_ATTEMPTS;
      await db
        .prepare(
          "UPDATE notification_outbox SET status = CASE WHEN ?1 = 1 THEN 'dead' ELSE status END, last_error_category = 'write_failed', next_attempt_at = ?2, lease_until = NULL WHERE id = ?3 AND lease_until = ?4",
        )
        .bind(dead ? 1 : 0, now + 2 ** row.attempts * 60_000, row.id, row.lease_until)
        .run();
      if (dead) out.dead++;
      else out.retried++;
    }
  }
  return out;
}

export interface MyNotification {
  id: string;
  kind: string;
  title: string;
  linkPath: string | null;
  createdAt: number;
  read: boolean;
}

/** Strictly the caller's own notifications. */
export async function listMyNotifications(
  db: D1Database,
  userId: string,
  limit = 50,
): Promise<{ items: MyNotification[]; unread: number }> {
  const [items, unread] = await db.batch([
    db
      .prepare(
        "SELECT id, kind, title, link_path AS linkPath, created_at AS createdAt, read_at IS NOT NULL AS read FROM in_app_notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ?",
      )
      .bind(userId, limit),
    db
      .prepare(
        "SELECT COUNT(*) AS n FROM in_app_notifications WHERE user_id = ? AND read_at IS NULL",
      )
      .bind(userId),
  ]);
  return {
    items: (items!.results as (Omit<MyNotification, "read"> & { read: number })[]).map((r) => ({
      ...r,
      read: r.read === 1,
    })),
    unread: (unread!.results[0] as { n: number }).n,
  };
}

/** Marks one (or all, when id is null) of the caller's own notifications read. */
export async function markRead(
  db: D1Database,
  userId: string,
  id: string | null,
  now = Date.now(),
): Promise<number> {
  const res = await db
    .prepare(
      "UPDATE in_app_notifications SET read_at = ?1 WHERE user_id = ?2 AND read_at IS NULL AND (?3 IS NULL OR id = ?3)",
    )
    .bind(now, userId, id)
    .run();
  return res.meta.changes;
}
