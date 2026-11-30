import { GUEST_ACTIONS, GUEST_RESOURCE_TYPES } from "../../db/schema";

/**
 * Scoped guest sessions (doc 50 §6). A guest is NOT an authenticated user:
 * the cookie holds a high-entropy random token; only its SHA-256 hash is
 * stored. Access to a resource requires an explicit, unexpired, unrevoked
 * grant for that exact (resource, action). Phone, email or a public reference
 * are never bearer credentials.
 */
export const GUEST_COOKIE = "br_guest";
export const GUEST_SESSION_TTL_MS = 24 * 3600_000;

export type GuestResourceType = (typeof GUEST_RESOURCE_TYPES)[number];
export type GuestAction = (typeof GUEST_ACTIONS)[number];

function toHex(buf: ArrayBuffer | Uint8Array): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function hashGuestToken(token: string): Promise<string> {
  return toHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
}

const TOKEN_RE = /^[0-9a-f]{64}$/;

export async function createGuestSession(db: D1Database, now = Date.now()) {
  const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const id = crypto.randomUUID();
  const expiresAt = now + GUEST_SESSION_TTL_MS;
  await db
    .prepare(
      "INSERT INTO guest_sessions (id, token_hash, created_at, expires_at) VALUES (?, ?, ?, ?)",
    )
    .bind(id, await hashGuestToken(token), now, expiresAt)
    .run();
  return { id, token, expiresAt };
}

export async function resolveGuestSession(
  db: D1Database,
  token: string | undefined | null,
  now = Date.now(),
) {
  if (!token || !TOKEN_RE.test(token)) return null;
  return db
    .prepare(
      "SELECT id, expires_at AS expiresAt FROM guest_sessions WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > ?",
    )
    .bind(await hashGuestToken(token), now)
    .first<{ id: string; expiresAt: number }>();
}

/**
 * Rotate on sensitive transitions (prevents fixation): the old token stops
 * working and its grants move to the new session atomically.
 */
export async function rotateGuestSession(db: D1Database, oldSessionId: string, now = Date.now()) {
  const next = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const id = crypto.randomUUID();
  const expiresAt = now + GUEST_SESSION_TTL_MS;
  await db.batch([
    db
      .prepare(
        "INSERT INTO guest_sessions (id, token_hash, created_at, expires_at) VALUES (?, ?, ?, ?)",
      )
      .bind(id, await hashGuestToken(next), now, expiresAt),
    db
      .prepare(
        "UPDATE guest_resource_grants SET session_id = ? WHERE session_id = ? AND revoked_at IS NULL",
      )
      .bind(id, oldSessionId),
    db
      .prepare("UPDATE guest_sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL")
      .bind(now, oldSessionId),
  ]);
  return { id, token: next, expiresAt };
}

export async function grantGuestAccess(
  db: D1Database,
  sessionId: string,
  grant: {
    resourceType: GuestResourceType;
    resourceId: string;
    action: GuestAction;
    ttlMs?: number;
  },
  now = Date.now(),
) {
  await db
    .prepare(
      `INSERT INTO guest_resource_grants (id, session_id, resource_type, resource_id, permitted_action, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(session_id, resource_type, resource_id, permitted_action) DO UPDATE SET expires_at = excluded.expires_at, revoked_at = NULL`,
    )
    .bind(
      crypto.randomUUID(),
      sessionId,
      grant.resourceType,
      grant.resourceId,
      grant.action,
      now + (grant.ttlMs ?? GUEST_SESSION_TTL_MS),
      now,
    )
    .run();
}

/** True only for an exact, current grant on a live session. */
export async function guestMay(
  db: D1Database,
  token: string | undefined | null,
  check: { resourceType: GuestResourceType; resourceId: string; action: GuestAction },
  now = Date.now(),
): Promise<boolean> {
  if (!token || !TOKEN_RE.test(token)) return false;
  const row = await db
    .prepare(
      `SELECT 1 AS ok FROM guest_resource_grants g JOIN guest_sessions s ON s.id = g.session_id
        WHERE s.token_hash = ?1 AND s.revoked_at IS NULL AND s.expires_at > ?2
          AND g.resource_type = ?3 AND g.resource_id = ?4 AND g.permitted_action = ?5
          AND g.revoked_at IS NULL AND g.expires_at > ?2`,
    )
    .bind(await hashGuestToken(token), now, check.resourceType, check.resourceId, check.action)
    .first();
  return row !== null;
}

export function guestCookieAttributes(secure: boolean, maxAgeSeconds: number): string {
  return `Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure ? "; Secure" : ""}`;
}
