/**
 * Scheduled job lease with fencing token (doc 26).
 *
 * acquire: one conditional UPDATE claims the job only when enabled and the
 * previous lease is absent/expired, incrementing the fencing token. Only the
 * holder of the current token may checkpoint or finish; a worker whose lease
 * expired and was taken over cannot overwrite the newer owner's state.
 */
export interface Lease {
  jobKey: string;
  owner: string;
  fencingToken: number;
  runId: string;
  leaseUntil: number;
  cursor: string | null;
}

export async function acquireLease(
  db: D1Database,
  jobKey: string,
  opts: { owner: string; leaseMs: number; now?: number },
): Promise<Lease | null> {
  const now = opts.now ?? Date.now();
  const runId = crypto.randomUUID();
  const leaseUntil = now + opts.leaseMs;
  const row = await db
    .prepare(
      `UPDATE job_registry
          SET lease_owner = ?1, lease_until = ?2, fencing_token = fencing_token + 1,
              attempt = attempt + 1, last_run_id = ?3, updated_at = ?4
        WHERE job_key = ?5 AND enabled = 1 AND (lease_until IS NULL OR lease_until <= ?4)
        RETURNING fencing_token, cursor`,
    )
    .bind(opts.owner, leaseUntil, runId, now, jobKey)
    .first<{ fencing_token: number; cursor: string | null }>();
  if (!row) return null;
  await db
    .prepare(
      "INSERT INTO job_runs (id, job_key, fencing_token, started_at, status, items_processed) VALUES (?, ?, ?, ?, 'running', 0)",
    )
    .bind(runId, jobKey, row.fencing_token, now)
    .run();
  return {
    jobKey,
    owner: opts.owner,
    fencingToken: row.fencing_token,
    runId,
    leaseUntil,
    cursor: row.cursor,
  };
}

/** Persist progress; returns false if this lease has been superseded. */
export async function checkpoint(
  db: D1Database,
  lease: Lease,
  cursor: string | null,
  now = Date.now(),
): Promise<boolean> {
  const res = await db
    .prepare(
      "UPDATE job_registry SET cursor = ?1, updated_at = ?2 WHERE job_key = ?3 AND fencing_token = ?4 AND lease_owner = ?5",
    )
    .bind(cursor, now, lease.jobKey, lease.fencingToken, lease.owner)
    .run();
  return res.meta.changes === 1;
}

export async function finishLease(
  db: D1Database,
  lease: Lease,
  outcome: { status: "succeeded" | "failed"; itemsProcessed: number; errorCategory?: string },
  now = Date.now(),
): Promise<boolean> {
  const succeeded = outcome.status === "succeeded";
  const [registry] = await db.batch([
    db
      .prepare(
        `UPDATE job_registry
            SET lease_owner = NULL, lease_until = NULL, updated_at = ?1,
                last_success_at = CASE WHEN ?2 = 1 THEN ?1 ELSE last_success_at END,
                last_error_category = CASE WHEN ?2 = 1 THEN NULL ELSE ?3 END,
                attempt = CASE WHEN ?2 = 1 THEN 0 ELSE attempt END
          WHERE job_key = ?4 AND fencing_token = ?5 AND lease_owner = ?6`,
      )
      .bind(
        now,
        succeeded ? 1 : 0,
        outcome.errorCategory ?? null,
        lease.jobKey,
        lease.fencingToken,
        lease.owner,
      ),
    db
      .prepare(
        "UPDATE job_runs SET status = ?1, finished_at = ?2, items_processed = ?3, error_category = ?4 WHERE id = ?5 AND status = 'running'",
      )
      .bind(
        outcome.status,
        now,
        outcome.itemsProcessed,
        outcome.errorCategory ?? null,
        lease.runId,
      ),
  ]);
  return registry?.meta.changes === 1;
}
