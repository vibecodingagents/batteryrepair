import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { publicCapabilities } from "../../../../domains/auth-policy/policy";
import { loadEffectivePolicy } from "../../../../domains/auth-policy/repository";
import { json } from "../../../../lib/http/json";

export const prerender = false;

/** Safe effective booleans only; no readiness details or secrets (doc 50 §4). */
export const GET: APIRoute = async ({ locals }) => {
  try {
    const policy = await loadEffectivePolicy(env.DB, locals.config);
    return json({
      ...publicCapabilities(policy),
      turnstileSiteKey: locals.config.providers.turnstile?.siteKey ?? null,
    });
  } catch {
    return json(
      {
        emailPassword: false,
        google: false,
        passwordReset: false,
        guestBooking: false,
        guestCheckout: false,
        turnstileSiteKey: null,
      },
      { status: 503 },
    );
  }
};
