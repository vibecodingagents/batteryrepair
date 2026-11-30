import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { acceptPrivilegedInvite } from "../../../../../../domains/identity/setup";
import { json, problem } from "../../../../../../lib/http/json";
import { sameOrigin } from "../../../../../../lib/http/guards";

import {
  assertCapability,
  CapabilityUnavailableError,
} from "../../../../../../domains/capabilities/registry";
import { loadCapabilityContext } from "../../../../../../domains/capabilities/context";

export const prerender = false;

export const POST: APIRoute = async ({ request, params, locals }) => {
  if (!sameOrigin(request, locals.config.appBaseUrl))
    return problem(403, "bad_origin", locals.requestId);
  try {
    assertCapability(await loadCapabilityContext(env.DB, locals.config), "auth.privileged_invites");
  } catch (err) {
    if (err instanceof CapabilityUnavailableError)
      return problem(503, "capability_unavailable", locals.requestId);
    throw err;
  }
  const id = params.id ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return problem(404, "not_found", locals.requestId);
  const result = await acceptPrivilegedInvite(env.DB, locals.actor, id, {
    requestId: locals.requestId,
  });
  if (result.ok) return json({ ok: true });
  const status =
    result.reason === "not_signed_in" ? 401 : result.reason === "no_matching_grant" ? 404 : 403;
  return problem(status, result.reason, locals.requestId);
};
