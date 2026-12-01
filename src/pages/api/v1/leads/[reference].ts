import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { GUEST_COOKIE } from "../../../../domains/identity/guest";
import { loadConfirmation } from "../../../../domains/leads/confirmation";
import { json } from "../../../../lib/http/json";

export const prerender = false;

/** Owner-only enquiry confirmation; unauthorized and unknown look identical. */
export const GET: APIRoute = async ({ params, locals, cookies }) => {
  const result = await loadConfirmation(env.DB, params.reference ?? "", {
    actor: locals.actor,
    guestToken: cookies.get(GUEST_COOKIE)?.value,
  });
  if (!result) return json({ error: "not_found" }, { status: 404 });
  return json(result);
};
