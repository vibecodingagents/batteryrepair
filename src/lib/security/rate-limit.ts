/**
 * Atomic fixed-window rate limiter on D1 (docs 24, 29). One statement both
 * increments and enforces the cap, so concurrent requests cannot overshoot.
 * Identifiers (IP, email) are HMACed with the server secret; raw values are
 * never stored.
 */
export interface RateRule {
  scope: string;
  limit: number;
  windowMs: number;
}

async function hmacHex(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Returns true when the request is allowed (and counted), false when limited. */
export async function consumeRate(
  db: D1Database,
  secret: string,
  rule: RateRule,
  identifier: string,
  now = Date.now(),
): Promise<boolean> {
  const keyHash = await hmacHex(secret, `${rule.scope}:${identifier}`);
  const windowStart = Math.floor(now / rule.windowMs) * rule.windowMs;
  const row = await db
    .prepare(
      `INSERT INTO auth_rate_buckets (scope_key_hash, window_start, count, expires_at) VALUES (?1, ?2, 1, ?3)
       ON CONFLICT(scope_key_hash, window_start) DO UPDATE SET count = count + 1 WHERE count < ?4
       RETURNING count`,
    )
    .bind(keyHash, windowStart, windowStart + rule.windowMs, rule.limit)
    .first<{ count: number }>();
  return row !== null;
}

/** Bounded cleanup for the scheduled worker. */
export async function purgeExpiredBuckets(
  db: D1Database,
  now = Date.now(),
  limit = 500,
): Promise<number> {
  const res = await db
    .prepare(
      "DELETE FROM auth_rate_buckets WHERE rowid IN (SELECT rowid FROM auth_rate_buckets WHERE expires_at <= ? LIMIT ?)",
    )
    .bind(now, limit)
    .run();
  return res.meta.changes;
}
