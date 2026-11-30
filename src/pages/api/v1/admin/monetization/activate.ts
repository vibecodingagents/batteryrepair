import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { CHANNELS } from "../../../../../domains/monetization/policy";
import {
  activateChannel,
  MonetizationChangeRejected,
} from "../../../../../domains/monetization/repository";
import { json, problem } from "../../../../../lib/http/json";
import { requireMonetization, sameOrigin } from "../../../../../lib/http/guards";

export const prerender = false;

const bodySchema = z.strictObject({
  channel: z.enum(CHANNELS),
  expectedRevision: z.number().int().min(1),
  confirm: z.literal(true),
  reason: z.string().trim().min(5).max(500),
});

export const POST: APIRoute = async ({ request, locals }) => {
  if (!sameOrigin(request, locals.config.appBaseUrl))
    return problem(403, "bad_origin", locals.requestId);
  const guard = requireMonetization(locals.actor, locals.requestId, "activate");
  if (guard instanceof Response) return guard;
  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await request.json());
  } catch {
    return problem(400, "invalid_request", locals.requestId);
  }
  try {
    await activateChannel(env.DB, body);
    return problem(500, "unreachable", locals.requestId);
  } catch (err) {
    if (err instanceof MonetizationChangeRejected)
      return json(
        { error: { code: err.code, keys: err.keys, requestId: locals.requestId } },
        { status: err.code === "stale_revision" ? 409 : 422 },
      );
    throw err;
  }
};
