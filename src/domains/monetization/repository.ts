import { GuardedBatch, GuardFailedError } from "../../lib/db/guarded-batch";
import {
  CHANNEL_FLAG,
  CHANNEL_IMPLEMENTED,
  CHANNELS,
  channelEffective,
  DEFERRED_KEYS,
  MONETIZATION_KEYS,
  monetizationFlagsSchema,
  PREFERENCE_KEYS,
  type Channel,
  type ChannelReadiness,
  type MonetizationFlags,
  type MonetizationKey,
  type Placement,
} from "./policy";

export class MonetizationUnavailableError extends Error {
  constructor() {
    super("Monetization settings missing or invalid");
    this.name = "MonetizationUnavailableError";
  }
}

export class MonetizationChangeRejected extends Error {
  constructor(
    readonly code:
      | "invalid_change"
      | "protected_key"
      | "deferred_format"
      | "no_change"
      | "stale_revision"
      | "channel_not_implemented"
      | "not_ready",
    readonly keys: string[] = [],
  ) {
    super(code);
    this.name = "MonetizationChangeRejected";
  }
}

export interface StoredMonetization {
  revision: number;
  desired: MonetizationFlags;
}

/** Fails closed: missing or invalid settings deny every channel. */
export async function loadMonetization(db: D1Database): Promise<StoredMonetization> {
  const row = await db
    .prepare(
      "SELECT revision, desired_flags_json FROM monetization_settings WHERE id = 'singleton'",
    )
    .first<{ revision: number; desired_flags_json: string }>();
  if (!row) throw new MonetizationUnavailableError();
  let parsed: unknown;
  try {
    parsed = JSON.parse(row.desired_flags_json);
  } catch {
    throw new MonetizationUnavailableError();
  }
  const r = monetizationFlagsSchema.safeParse(parsed);
  if (!r.success) throw new MonetizationUnavailableError();
  return { revision: row.revision, desired: r.data };
}

export async function loadChannelReadiness(
  db: D1Database,
): Promise<Partial<Record<Channel, ChannelReadiness>>> {
  const { results } = await db
    .prepare(
      "SELECT channel, state, config_revision, expires_at FROM monetization_provider_readiness",
    )
    .all<{
      channel: Channel;
      state: ChannelReadiness["state"];
      config_revision: number;
      expires_at: number | null;
    }>();
  return Object.fromEntries(
    results.map((r) => [
      r.channel,
      { state: r.state, configRevision: r.config_revision, expiresAt: r.expires_at },
    ]),
  );
}

export async function loadPlacements(db: D1Database): Promise<Placement[]> {
  const { results } = await db
    .prepare(
      "SELECT key, page_kind, enabled, desktop, mobile, provider_slot_id FROM monetization_placements ORDER BY key",
    )
    .all<{
      key: Placement["key"];
      page_kind: Placement["pageKind"];
      enabled: number;
      desktop: number;
      mobile: number;
      provider_slot_id: string | null;
    }>();
  return results.map((r) => ({
    key: r.key,
    pageKind: r.page_kind,
    enabled: r.enabled === 1,
    desktop: r.desktop === 1,
    mobile: r.mobile === 1,
    providerSlotId: r.provider_slot_id,
  }));
}

/** Admin view: desired vs effective per channel; no secrets (none are stored here). */
export async function monetizationView(db: D1Database, appEnv: string) {
  const [stored, readiness, placements] = await Promise.all([
    loadMonetization(db),
    loadChannelReadiness(db),
    loadPlacements(db),
  ]);
  const channels = CHANNELS.map((channel) => {
    const eff = channelEffective(channel, {
      appEnv,
      desired: stored.desired,
      settingsRevision: stored.revision,
      readiness,
    });
    return {
      channel,
      desired: stored.desired[CHANNEL_FLAG[channel]],
      effective: eff.effective,
      reason: eff.reason,
      implemented: CHANNEL_IMPLEMENTED[channel],
      readiness: readiness[channel]?.state ?? "unconfigured",
    };
  });
  const anyEffective = channels.some((c) => c.effective);
  const status = stored.desired.monetization_paused ? "Paused" : anyEffective ? "Active" : "Off";
  return { revision: stored.revision, status, desired: stored.desired, channels, placements };
}

function changed(before: MonetizationFlags, after: MonetizationFlags) {
  return MONETIZATION_KEYS.filter((k) => before[k] !== after[k]).map((k) => ({
    key: k,
    from: before[k],
    to: after[k],
  }));
}

async function commit(
  db: D1Database,
  input: {
    stored: StoredMonetization;
    next: MonetizationFlags;
    action: "save" | "pause" | "resume";
    actorId: string;
    reason: string;
    requestId: string;
    idempotencyKey?: string;
    now?: number;
  },
) {
  const now = input.now ?? Date.now();
  const batch = new GuardedBatch(db)
    .guarded(
      db
        .prepare(
          "UPDATE monetization_settings SET desired_flags_json = ?1, revision = revision + 1, updated_by = ?2, updated_at = ?3 WHERE id = 'singleton' AND revision = ?4",
        )
        .bind(JSON.stringify(input.next), input.actorId, now, input.stored.revision),
    )
    .add(
      db
        .prepare(
          "INSERT INTO monetization_policy_history (id, prior_revision, new_revision, action, changed_json, actor_id, reason, request_id, occurred_at) VALUES (?,?,?,?,?,?,?,?,?)",
        )
        .bind(
          crypto.randomUUID(),
          input.stored.revision,
          input.stored.revision + 1,
          input.action,
          JSON.stringify(changed(input.stored.desired, input.next)),
          input.actorId,
          input.reason,
          input.requestId,
          now,
        ),
    );
  if (input.idempotencyKey) {
    batch.add(
      db
        .prepare(
          "INSERT INTO idempotency_keys (key, scope, result_ref, created_at, expires_at) VALUES (?, 'monetization.save', ?, ?, ?)",
        )
        .bind(input.idempotencyKey, String(input.stored.revision + 1), now, now + 24 * 3600_000),
    );
  }
  try {
    await batch.run();
  } catch (err) {
    if (err instanceof GuardFailedError) throw new MonetizationChangeRejected("stale_revision");
    throw err;
  }
  return input.stored.revision + 1;
}

export async function savePreferences(
  db: D1Database,
  input: {
    expectedRevision: number;
    changes: Record<string, unknown>;
    actorId: string;
    reason: string;
    requestId: string;
    idempotencyKey: string;
  },
) {
  const stored = await loadMonetization(db);
  if (stored.revision !== input.expectedRevision)
    throw new MonetizationChangeRejected("stale_revision");
  const next = { ...stored.desired };
  for (const [key, value] of Object.entries(input.changes)) {
    if (!(MONETIZATION_KEYS as readonly string[]).includes(key) || typeof value !== "boolean")
      throw new MonetizationChangeRejected("invalid_change");
    const k = key as MonetizationKey;
    if (DEFERRED_KEYS.has(k) && value) throw new MonetizationChangeRejected("deferred_format", [k]);
    // Channel switches and pause go through activate/pause/resume, never PATCH.
    if (!PREFERENCE_KEYS.has(k) && !DEFERRED_KEYS.has(k))
      throw new MonetizationChangeRejected("protected_key", [k]);
    next[k] = value;
  }
  if (changed(stored.desired, next).length === 0) throw new MonetizationChangeRejected("no_change");
  return commit(db, { stored, next, action: "save", ...input });
}

/** Fast, idempotent emergency stop (all channels or one). */
export async function pauseMonetization(
  db: D1Database,
  input: { scope: "all" | Channel; actorId: string; reason: string; requestId: string },
) {
  const stored = await loadMonetization(db);
  const next = { ...stored.desired };
  if (input.scope === "all") next.monetization_paused = true;
  else next[CHANNEL_FLAG[input.scope]] = false;
  if (changed(stored.desired, next).length === 0)
    return { revision: stored.revision, changed: false };
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const current = attempt === 0 ? stored : await loadMonetization(db);
      const target = {
        ...current.desired,
        ...(input.scope === "all"
          ? { monetization_paused: true }
          : { [CHANNEL_FLAG[input.scope]]: false }),
      };
      if (changed(current.desired, target).length === 0)
        return { revision: current.revision, changed: false };
      return {
        revision: await commit(db, { stored: current, next: target, action: "pause", ...input }),
        changed: true,
      };
    } catch (err) {
      // A pause must not lose to a concurrent edit: retry against the new revision.
      if (!(err instanceof MonetizationChangeRejected && err.code === "stale_revision")) throw err;
    }
  }
  throw new MonetizationChangeRejected("stale_revision");
}

/** Resume is a new decision (recent MFA enforced by the caller). */
export async function resumeMonetization(
  db: D1Database,
  input: { expectedRevision: number; actorId: string; reason: string; requestId: string },
) {
  const stored = await loadMonetization(db);
  if (stored.revision !== input.expectedRevision)
    throw new MonetizationChangeRejected("stale_revision");
  if (!stored.desired.monetization_paused) throw new MonetizationChangeRejected("no_change");
  return commit(db, {
    stored,
    next: { ...stored.desired, monetization_paused: false },
    action: "resume",
    ...input,
  });
}

/**
 * Activation requires an implemented channel AND current provider readiness
 * for this exact configuration revision. No channel is implemented yet, so
 * this always refuses — honestly, rather than storing a decorative "on".
 */
export async function activateChannel(
  db: D1Database,
  input: { channel: Channel; expectedRevision: number },
) {
  const stored = await loadMonetization(db);
  if (stored.revision !== input.expectedRevision)
    throw new MonetizationChangeRejected("stale_revision");
  if (!CHANNEL_IMPLEMENTED[input.channel])
    throw new MonetizationChangeRejected("channel_not_implemented", [input.channel]);
  throw new MonetizationChangeRejected("not_ready", [input.channel]);
}

export async function listMonetizationHistory(
  db: D1Database,
  opts: { beforeRevision?: number; limit: number },
) {
  const limit = Math.min(Math.max(opts.limit, 1), 50);
  const { results } = await db
    .prepare(
      `SELECT new_revision AS revision, action, changed_json AS changedJson, reason, occurred_at AS occurredAt, request_id AS requestId
         FROM monetization_policy_history WHERE (?1 IS NULL OR new_revision < ?1) ORDER BY new_revision DESC LIMIT ?2`,
    )
    .bind(opts.beforeRevision ?? null, limit + 1)
    .all<{
      revision: number;
      action: string;
      changedJson: string;
      reason: string;
      occurredAt: number;
      requestId: string | null;
    }>();
  const items = results
    .slice(0, limit)
    .map(({ changedJson, ...r }) => ({ ...r, changes: JSON.parse(changedJson) as unknown[] }));
  return { items, nextCursor: results.length > limit ? items[items.length - 1]!.revision : null };
}
