import { z } from "zod";
import { CONSENT_VERSION, parseConsentCookie } from "./consent";
import { EVENT_REGISTRY, validateClientEvent } from "./events";
import { consumeRate } from "../../lib/security/rate-limit";
import type { ServerConfig } from "../../lib/env";

/**
 * First-party optional event intake (doc 17). Requires the flag, explicit
 * analytics consent proof, allowlisted events/fields and passes rate and
 * daily budget limits. Stores no IP, URL, user agent or free text. Event IDs
 * are deduplicated. These rows are optional telemetry, never operational truth.
 */
const bodySchema = z.strictObject({
  consent: z.string().max(64),
  sessionKey: z
    .string()
    .regex(/^[0-9a-f]{32}$/)
    .or(z.literal("")),
  events: z
    .array(
      z.strictObject({
        id: z.uuid(),
        name: z.string().max(40),
        occurredAt: z.number().int(),
        payload: z.record(z.string(), z.string()),
      }),
    )
    .min(1)
    .max(20),
});

export type IntakeResult =
  | { status: 202; accepted: number; rejected: number }
  | { status: 400 | 403 | 404 | 413 | 429; error: string };

const DAILY_BUDGET = 50_000;

export async function ingestEvents(
  db: D1Database,
  config: ServerConfig,
  raw: unknown,
  ip: string,
  now = Date.now(),
): Promise<IntakeResult> {
  if (!config.flags.first_party_analytics) return { status: 404, error: "not_enabled" };
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) return { status: 400, error: "invalid_request" };
  const body = parsed.data;
  const consent = parseConsentCookie(body.consent);
  if (consent.version !== CONSENT_VERSION || !consent.analytics)
    return { status: 403, error: "consent_required" };
  if (
    !(await consumeRate(
      db,
      config.authSecret,
      { scope: "analytics:ip", limit: 120, windowMs: 60_000 },
      ip,
      now,
    ))
  )
    return { status: 429, error: "rate_limited" };
  // Global daily budget (doc 27 cost guard); counts batches, not events.
  if (
    !(await consumeRate(
      db,
      config.authSecret,
      { scope: "analytics:daily", limit: DAILY_BUDGET, windowMs: 86_400_000 },
      "global",
      now,
    ))
  ) {
    return { status: 429, error: "budget_exhausted" };
  }
  let accepted = 0;
  let rejected = 0;
  const statements: D1PreparedStatement[] = [];
  for (const e of body.events) {
    const v = validateClientEvent(e.name, e.payload);
    if (!v.ok) {
      rejected++;
      continue;
    }
    const dest = EVENT_REGISTRY[v.name].destination;
    if (dest !== "ga4+first_party" && dest !== "first_party" && v.name !== "page_view") {
      rejected++;
      continue;
    }
    // Clock skew guard: keep client time only within ±1 day of receipt.
    const occurredAt = Math.abs(e.occurredAt - now) <= 86_400_000 ? e.occurredAt : now;
    const routeGroup = typeof v.payload.page_group === "string" ? v.payload.page_group : "unknown";
    statements.push(
      db
        .prepare(
          `INSERT INTO analytics_events (event_id, event_name, schema_version, occurred_at, received_at, session_key, route_group, dimensions, result_bucket, source_group, is_demo)
           VALUES (?1, ?2, 1, ?3, ?4, ?5, ?6, ?7, ?8, NULL, ?9) ON CONFLICT(event_id) DO NOTHING`,
        )
        .bind(
          e.id,
          v.name,
          occurredAt,
          now,
          body.sessionKey || null,
          routeGroup,
          JSON.stringify(v.payload),
          typeof v.payload.result_count_bucket === "string" ? v.payload.result_count_bucket : null,
          config.appEnv === "production" ? 0 : 1,
        ),
    );
    accepted++;
  }
  if (statements.length) await db.batch(statements);
  return { status: 202, accepted, rejected };
}
