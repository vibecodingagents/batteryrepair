import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { listPendingForActor } from "../../../../domains/identity/setup";
import { json, problem } from "../../../../lib/http/json";

export const prerender = false;

/** Pending owner grant / invites for the signed-in user's own verified email only. */
export const GET: APIRoute = async ({ locals }) => {
  if (!locals.actor) return problem(401, "unauthenticated", locals.requestId);
  return json(await listPendingForActor(env.DB, locals.actor, locals.config.appBaseUrl));
};
