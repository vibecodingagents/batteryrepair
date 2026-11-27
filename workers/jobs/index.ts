/**
 * Separate scheduled Worker (doc 26). No fetch handler: there is no public
 * job-trigger endpoint. Each task is bounded, leased and checkpointed.
 * Phase 0 runs only the `system.heartbeat` smoke task; all integration tasks
 * are absent until their phases and approvals.
 */
import { acquireLease, finishLease } from "../../src/domains/jobs/lease";
import { createLogger } from "../../src/lib/logging";

export interface JobsEnv {
  DB: D1Database;
  APP_ENV: string;
}

type Task = (env: JobsEnv) => Promise<number>;

const TASKS: Record<string, Task> = {
  /** Smoke task: proves cron → D1 lease → bounded work → fenced finish. */
  "system.heartbeat": async () => 0,
};

const CRON_TO_JOBS: Record<string, string[]> = {
  "*/5 * * * *": ["system.heartbeat"],
};

export async function runScheduled(
  cron: string,
  env: JobsEnv,
  owner: string = crypto.randomUUID(),
) {
  const log = createLogger({ component: "jobs" });
  const results: { jobKey: string; status: "skipped" | "succeeded" | "failed" | "superseded" }[] =
    [];
  for (const jobKey of CRON_TO_JOBS[cron] ?? []) {
    const task = TASKS[jobKey];
    if (!task) continue;
    const lease = await acquireLease(env.DB, jobKey, { owner, leaseMs: 60_000 });
    if (!lease) {
      results.push({ jobKey, status: "skipped" });
      continue;
    }
    try {
      const processed = await task(env);
      const ok = await finishLease(env.DB, lease, {
        status: "succeeded",
        itemsProcessed: processed,
      });
      results.push({ jobKey, status: ok ? "succeeded" : "superseded" });
    } catch (err) {
      log.error("job_failed", { jobKey, errorType: err instanceof Error ? err.name : "unknown" });
      await finishLease(env.DB, lease, {
        status: "failed",
        itemsProcessed: 0,
        errorCategory: "task_error",
      });
      results.push({ jobKey, status: "failed" });
    }
  }
  return results;
}

export default {
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(runScheduled(controller.cron, env));
  },
} satisfies ExportedHandler<JobsEnv>;
