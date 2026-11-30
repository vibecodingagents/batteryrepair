import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { POLICY_LABELS } from "../../../../../../domains/auth-policy/policy";
import {
  findIdempotentResult,
  loadEffectivePolicy,
  loadStoredPolicy,
  PolicyChangeRejected,
  PolicyUnavailableError,
  savePolicy,
  validatePolicyChange,
} from "../../../../../../domains/auth-policy/repository";
import { json, problem } from "../../../../../../lib/http/json";
import { requireSecurityAdmin, sameOrigin } from "../../../../../../lib/http/guards";

export const prerender = false;

async function view(config: App.Locals["config"]) {
  const policy = await loadEffectivePolicy(env.DB, config);
  return {
    version: policy.version,
    methods: Object.values(policy.methods).map((m) => ({ ...m, ...POLICY_LABELS[m.key] })),
  };
}

export const GET: APIRoute = async ({ locals }) => {
  const guard = requireSecurityAdmin(locals.actor, locals.requestId, { recentMfa: false });
  if (guard instanceof Response) return guard;
  try {
    return json(await view(locals.config));
  } catch (err) {
    if (err instanceof PolicyUnavailableError)
      return problem(503, "policy_unavailable", locals.requestId);
    throw err;
  }
};

const patchSchema = z.strictObject({
  expectedVersion: z.number().int().min(1),
  changes: z.record(z.string(), z.boolean()),
  reason: z.string().trim().min(5).max(500),
});

export const PATCH: APIRoute = async ({ request, locals }) => {
  if (!sameOrigin(request, locals.config.appBaseUrl))
    return problem(403, "bad_origin", locals.requestId);
  const guard = requireSecurityAdmin(locals.actor, locals.requestId, { recentMfa: true });
  if (guard instanceof Response) return guard;
  const idempotencyKey = request.headers.get("idempotency-key") ?? "";
  if (!/^[A-Za-z0-9-]{16,64}$/.test(idempotencyKey))
    return problem(400, "idempotency_key_required", locals.requestId);

  const replay = await findIdempotentResult(env.DB, idempotencyKey);
  if (replay !== null) return json({ ...(await view(locals.config)), replayed: true });

  let body: z.infer<typeof patchSchema>;
  try {
    body = patchSchema.parse(await request.json());
  } catch {
    return problem(400, "invalid_request", locals.requestId);
  }
  try {
    const stored = await loadStoredPolicy(env.DB);
    if (stored.version !== body.expectedVersion)
      return problem(409, "stale_version", locals.requestId);
    const next = await validatePolicyChange(env.DB, stored.desired, body.changes);
    await savePolicy(env.DB, {
      expectedVersion: body.expectedVersion,
      before: stored.desired,
      next,
      actorId: guard.userId,
      reason: body.reason,
      requestId: locals.requestId,
      idempotencyKey,
    });
    // Return actual persisted state, never an optimistic echo.
    return json(await view(locals.config));
  } catch (err) {
    if (err instanceof PolicyChangeRejected) {
      const status = err.code === "stale_version" ? 409 : 422;
      return json(
        { error: { code: err.code, keys: err.keys, requestId: locals.requestId } },
        { status },
      );
    }
    if (err instanceof PolicyUnavailableError)
      return problem(503, "policy_unavailable", locals.requestId);
    throw err;
  }
};
