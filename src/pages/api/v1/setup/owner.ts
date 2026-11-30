import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { completeOwnerSetup } from "../../../../domains/identity/setup";
import { json, problem } from "../../../../lib/http/json";
import { sameOrigin } from "../../../../lib/http/guards";

import {
  assertCapability,
  CapabilityUnavailableError,
} from "../../../../domains/capabilities/registry";
import { loadCapabilityContext } from "../../../../domains/capabilities/context";

export const prerender = false;

export const POST: APIRoute = async ({ request, locals }) => {
  if (!sameOrigin(request, locals.config.appBaseUrl))
    return problem(403, "bad_origin", locals.requestId);
  try {
    assertCapability(await loadCapabilityContext(env.DB, locals.config), "auth.owner_setup");
  } catch (err) {
    if (err instanceof CapabilityUnavailableError)
      return problem(503, "capability_unavailable", locals.requestId);
    throw err;
  }
  const result = await completeOwnerSetup(env.DB, locals.actor, {
    environmentOrigin: locals.config.appBaseUrl,
    requestId: locals.requestId,
  });
  if (result.ok) return json({ ok: true });
  const status =
    result.reason === "not_signed_in"
      ? 401
      : result.reason === "already_initialized" || result.reason === "no_matching_grant"
        ? 409
        : 403;
  return problem(status, result.reason, locals.requestId);
};
