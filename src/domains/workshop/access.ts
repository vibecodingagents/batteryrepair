import type { Permission } from "../../db/schema";
import { loadPermissions } from "../catalogue/admin";
import { ADMIN_ROLES, type Actor } from "../identity/actor";
import { decidePortalAccess } from "../identity/policy";

export type WorkshopErrorCode =
  | "forbidden"
  | "invalid"
  | "not_found"
  | "transition_not_allowed"
  | "stale"
  | "blocked_by_hold"
  | "conflict"
  | "branch_not_ready";

export class WorkshopError extends Error {
  constructor(readonly code: WorkshopErrorCode) {
    super(code);
    this.name = "WorkshopError";
  }
}

export interface WorkshopScope {
  actor: Actor;
  /** null = every branch (unscoped admin membership); otherwise the allowed branch IDs. */
  branches: ReadonlySet<string> | null;
  permissions: ReadonlySet<Permission>;
}

/**
 * MFA-assured admin portal + explicit permission grant(s) + branch scope
 * (doc 09). Any of `anyOf` suffices. Branch-scoped admin memberships limit
 * every read and write to those branches; a branch ID in a request body
 * never grants access.
 */
export async function authorizeWorkshop(
  db: D1Database,
  actor: Actor | null,
  anyOf: Permission[],
): Promise<WorkshopScope> {
  if (!decidePortalAccess(actor, "admin").allow) throw new WorkshopError("forbidden");
  const a = actor!;
  const permissions = await loadPermissions(db, a.userId);
  if (!anyOf.some((p) => permissions.has(p))) throw new WorkshopError("forbidden");
  const adminMemberships = a.memberships.filter((m) => ADMIN_ROLES.includes(m.role));
  const unscoped = adminMemberships.some((m) => m.branchId === null);
  const branches = unscoped
    ? null
    : new Set(adminMemberships.map((m) => m.branchId).filter((b): b is string => b !== null));
  return { actor: a, branches, permissions };
}

export function assertBranch(scope: WorkshopScope, branchId: string | null): void {
  if (scope.branches === null) return;
  // Unknown branch is out of scope for a branch-scoped actor (deny, don't project).
  if (!branchId || !scope.branches.has(branchId)) throw new WorkshopError("not_found");
}

export function has(scope: WorkshopScope, p: Permission): boolean {
  return scope.permissions.has(p);
}

export function audit(
  db: D1Database,
  actorId: string,
  action: string,
  resourceType: string,
  resourceId: string,
  requestId: string,
  metadata: Record<string, unknown>,
  now: number,
) {
  return db
    .prepare(
      "INSERT INTO audit_events (id, actor_id, action, resource_type, resource_id, request_id, outcome, metadata, occurred_at) VALUES (?, ?, ?, ?, ?, ?, 'success', ?, ?)",
    )
    .bind(
      crypto.randomUUID(),
      actorId,
      action,
      resourceType,
      resourceId,
      requestId,
      JSON.stringify(metadata),
      now,
    );
}

export function outbox(
  db: D1Database,
  eventKey: string,
  eventType: string,
  entityType: string,
  entityId: string,
  dimensions: Record<string, string | number | boolean>,
  now: number,
) {
  return db
    .prepare(
      "INSERT INTO analytics_domain_outbox (id, event_key, event_type, entity_type, entity_id, dimensions, occurred_at, status, attempts) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 0)",
    )
    .bind(
      crypto.randomUUID(),
      eventKey,
      eventType,
      entityType,
      entityId,
      JSON.stringify(dimensions),
      now,
    );
}

export function repairEvent(
  db: D1Database,
  e: {
    bookingId: string;
    jobId?: string | null;
    type: string;
    from?: string | null;
    to?: string | null;
    actorId: string | null;
    publicMessage?: string | null;
    internalNote?: string | null;
  },
  now: number,
) {
  return db
    .prepare(
      "INSERT INTO repair_events (id, booking_id, job_id, event_type, from_status, to_status, actor_id, public_message, internal_note, occurred_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(
      crypto.randomUUID(),
      e.bookingId,
      e.jobId ?? null,
      e.type,
      e.from ?? null,
      e.to ?? null,
      e.actorId,
      e.publicMessage ?? null,
      e.internalNote ?? null,
      now,
    );
}
