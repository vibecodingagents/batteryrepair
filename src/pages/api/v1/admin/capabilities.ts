import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { loadCapabilityContext } from "../../../../domains/capabilities/context";
import { computeCapabilities, unknownPauseKeys } from "../../../../domains/capabilities/registry";
import { decidePortalAccess } from "../../../../domains/identity/policy";
import { json, problem } from "../../../../lib/http/json";

export const prerender = false;

/** Read-only computed capability view for MFA-assured admins (doc 61). */
export const GET: APIRoute = async ({ locals }) => {
  const decision = decidePortalAccess(locals.actor, "admin");
  if (!decision.allow)
    return problem(
      decision.reason === "unauthenticated" ? 401 : 403,
      "forbidden",
      locals.requestId,
    );
  const ctx = await loadCapabilityContext(env.DB, locals.config);
  return json({
    environment: locals.config.appEnv,
    capabilities: [...computeCapabilities(ctx).values()],
    warnings: unknownPauseKeys(ctx).map((k) => `Unknown capability in CAPABILITY_PAUSES: ${k}`),
  });
};
