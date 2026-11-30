import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { findIdempotentScoped } from "../../../../../lib/db/idempotency";
import {
  MonetizationChangeRejected,
  MonetizationUnavailableError,
  monetizationView,
  savePreferences,
} from "../../../../../domains/monetization/repository";
import { json, problem } from "../../../../../lib/http/json";
import { requireMonetization, sameOrigin } from "../../../../../lib/http/guards";

export const prerender = false;

export const GET: APIRoute = async ({ locals }) => {
  const guard = requireMonetization(locals.actor, locals.requestId, "read");
  if (guard instanceof Response) return guard;
  try {
    return json(await monetizationView(env.DB, locals.config.appEnv));
  } catch (err) {
    if (err instanceof MonetizationUnavailableError)
      return problem(503, "settings_unavailable", locals.requestId);
    throw err;
  }
};

const patchSchema = z.strictObject({
  expectedRevision: z.number().int().min(1),
  changes: z.record(z.string(), z.boolean()),
  reason: z.string().trim().min(5).max(500),
});

export const PATCH: APIRoute = async ({ request, locals }) => {
  if (!sameOrigin(request, locals.config.appBaseUrl))
    return problem(403, "bad_origin", locals.requestId);
  const guard = requireMonetization(locals.actor, locals.requestId, "configure");
  if (guard instanceof Response) return guard;
  const idempotencyKey = request.headers.get("idempotency-key") ?? "";
  if (!/^[A-Za-z0-9-]{16,64}$/.test(idempotencyKey))
    return problem(400, "idempotency_key_required", locals.requestId);
  if (await findIdempotentScoped(env.DB, idempotencyKey, "monetization.save")) {
    return json({ ...(await monetizationView(env.DB, locals.config.appEnv)), replayed: true });
  }
  let body: z.infer<typeof patchSchema>;
  try {
    body = patchSchema.parse(await request.json());
  } catch {
    return problem(400, "invalid_request", locals.requestId);
  }
  try {
    await savePreferences(env.DB, {
      ...body,
      actorId: guard.userId,
      requestId: locals.requestId,
      idempotencyKey,
    });
    return json(await monetizationView(env.DB, locals.config.appEnv));
  } catch (err) {
    if (err instanceof MonetizationChangeRejected) {
      return json(
        { error: { code: err.code, keys: err.keys, requestId: locals.requestId } },
        { status: err.code === "stale_revision" ? 409 : 422 },
      );
    }
    if (err instanceof MonetizationUnavailableError)
      return problem(503, "settings_unavailable", locals.requestId);
    throw err;
  }
};
