/** True when this idempotency key was already committed for the given scope. */
export async function findIdempotentScoped(
  db: D1Database,
  key: string,
  scope: string,
): Promise<boolean> {
  const row = await db
    .prepare("SELECT 1 AS ok FROM idempotency_keys WHERE key = ? AND scope = ? AND expires_at > ?")
    .bind(key, scope, Date.now())
    .first();
  return row !== null;
}
