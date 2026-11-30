import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { handleAuthRequest } from "../../../lib/auth/gate";

export const prerender = false;

/** Every Better Auth route passes through the doc 50 policy gate. */
export const ALL: APIRoute = async ({ request, locals }) =>
  handleAuthRequest(request, { db: env.DB, config: locals.config, requestId: locals.requestId });
