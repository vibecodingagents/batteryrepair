import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { monetizationView } from "../../../../../../domains/monetization/repository";
import { json, problem } from "../../../../../../lib/http/json";
import { requireMonetization, sameOrigin } from "../../../../../../lib/http/guards";

export const prerender = false;

/**
 * Internal configuration validation only. Never contacts Google or any ad
 * provider and never requests a live ad (doc 52).
 */
export const POST: APIRoute = async ({ request, locals }) => {
  if (!sameOrigin(request, locals.config.appBaseUrl))
    return problem(403, "bad_origin", locals.requestId);
  const guard = requireMonetization(locals.actor, locals.requestId, "read");
  if (guard instanceof Response) return guard;
  const view = await monetizationView(env.DB, locals.config.appEnv);
  const checks = [
    { check: "settings_valid", ok: true },
    { check: "production_environment", ok: locals.config.appEnv === "production" },
    {
      check: "provider_slot_ids_configured",
      ok: view.placements.some((p) => p.providerSlotId !== null),
    },
    {
      check: "adsense_adapter_implemented",
      ok: view.channels.find((c) => c.channel === "adsense")!.implemented,
    },
    { check: "consent_platform_configured", ok: false },
    { check: "ads_txt_verified", ok: false },
  ];
  return json({ checks, liveRequestMade: false });
};
