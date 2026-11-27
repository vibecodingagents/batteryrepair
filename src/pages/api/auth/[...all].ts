import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { getAuth } from "../../../lib/auth";
import { stripSessionToken } from "../../../lib/auth/response";

export const prerender = false;

export const ALL: APIRoute = async ({ request, locals }) => {
  const auth = getAuth({ db: env.DB, config: locals.config });
  return stripSessionToken(await auth.handler(request));
};
