import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { z } from "zod";
import {
  MonetizationChangeRejected,
  monetizationView,
  resumeMonetization,
} from "../../../../../domains/monetization/repository";
import { json, problem } from "../../../../../lib/http/json";
import { requireMonetization, sameOrigin } from "../../../../../lib/http/guards";

export const prerender = false;

const bodySchema = z.strictObject({
  expectedRevision: z.number().int().min(1),
  reason: z.string().trim().min(5).max(500),
});

export const POST: APIRoute = async ({ request, locals }) => {
  if (!sameOrigin(request, locals.config.appBaseUrl))
    return problem(403, "bad_origin", locals.requestId);
  const guard = requireMonetization(locals.actor, locals.requestId, "resume");
  if (guard instanceof Response) return guard;
  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await request.json());
  } catch {
    return problem(400, "invalid_request", locals.requestId);
  }
  try {
    await resumeMonetization(env.DB, {
      ...body,
      actorId: guard.userId,
      requestId: locals.requestId,
    });
    return json(await monetizationView(env.DB, locals.config.appEnv));
  } catch (err) {
    if (err instanceof MonetizationChangeRejected)
      return json(
        { error: { code: err.code, requestId: locals.requestId } },
        { status: err.code === "stale_revision" ? 409 : 422 },
      );
    throw err;
  }
};
