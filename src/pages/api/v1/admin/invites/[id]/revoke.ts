import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { revokePrivilegedInvite } from "../../../../../../domains/identity/setup";
import { json, problem } from "../../../../../../lib/http/json";
import { requireSecurityAdmin, sameOrigin } from "../../../../../../lib/http/guards";

export const prerender = false;

export const POST: APIRoute = async ({ request, params, locals }) => {
  if (!sameOrigin(request, locals.config.appBaseUrl))
    return problem(403, "bad_origin", locals.requestId);
  const guard = requireSecurityAdmin(locals.actor, locals.requestId, { recentMfa: true });
  if (guard instanceof Response) return guard;
  const ok = await revokePrivilegedInvite(env.DB, guard, params.id ?? "", {
    requestId: locals.requestId,
  });
  return ok ? json({ ok: true }) : problem(404, "not_found", locals.requestId);
};
