import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { listPolicyHistory } from "../../../../../../domains/auth-policy/repository";
import { json } from "../../../../../../lib/http/json";
import { requireSecurityAdmin } from "../../../../../../lib/http/guards";

export const prerender = false;

export const GET: APIRoute = async ({ url, locals }) => {
  const guard = requireSecurityAdmin(locals.actor, locals.requestId, { recentMfa: false });
  if (guard instanceof Response) return guard;
  const cursor = Number(url.searchParams.get("before"));
  return json(
    await listPolicyHistory(env.DB, {
      ...(Number.isInteger(cursor) && cursor > 0 ? { beforeVersion: cursor } : {}),
      limit: 20,
    }),
  );
};
