import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { listMonetizationHistory } from "../../../../../domains/monetization/repository";
import { json } from "../../../../../lib/http/json";
import { requireMonetization } from "../../../../../lib/http/guards";

export const prerender = false;

export const GET: APIRoute = async ({ url, locals }) => {
  const guard = requireMonetization(locals.actor, locals.requestId, "read");
  if (guard instanceof Response) return guard;
  const cursor = Number(url.searchParams.get("before"));
  return json(
    await listMonetizationHistory(env.DB, {
      ...(Number.isInteger(cursor) && cursor > 0 ? { beforeRevision: cursor } : {}),
      limit: 20,
    }),
  );
};
