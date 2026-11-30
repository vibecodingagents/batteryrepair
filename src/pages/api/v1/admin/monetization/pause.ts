import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { CHANNELS } from "../../../../../domains/monetization/policy";
import {
  MonetizationUnavailableError,
  monetizationView,
  pauseMonetization,
} from "../../../../../domains/monetization/repository";
import { json, problem } from "../../../../../lib/http/json";
import { requireMonetization, sameOrigin } from "../../../../../lib/http/guards";

export const prerender = false;

const bodySchema = z.strictObject({
  scope: z.enum(["all", ...CHANNELS]),
  reason: z.string().trim().min(3).max(500),
});

/** Emergency pause: fast, idempotent, audited; never depends on provider uptime. */
export const POST: APIRoute = async ({ request, locals }) => {
  if (!sameOrigin(request, locals.config.appBaseUrl))
    return problem(403, "bad_origin", locals.requestId);
  const guard = requireMonetization(locals.actor, locals.requestId, "pause");
  if (guard instanceof Response) return guard;
  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await request.json());
  } catch {
    return problem(400, "invalid_request", locals.requestId);
  }
  try {
    const result = await pauseMonetization(env.DB, {
      ...body,
      actorId: guard.userId,
      requestId: locals.requestId,
    });
    return json({
      ...(await monetizationView(env.DB, locals.config.appEnv)),
      changed: result.changed,
    });
  } catch (err) {
    if (err instanceof MonetizationUnavailableError)
      return problem(503, "settings_unavailable", locals.requestId);
    throw err;
  }
};
