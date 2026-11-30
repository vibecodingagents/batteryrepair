import type { APIRoute } from "astro";
import { json } from "../../../../lib/http/json";
import { isEligiblePageKind } from "../../../../domains/monetization/policy";

export const prerender = false;

/**
 * Public, same-origin, read-only policy lookup for eligible article templates
 * (doc 52). No published editorial content registry exists yet, so every
 * request is denied. The response never includes settings, readiness, staff,
 * finance or consent data, and never reflects the input.
 */
export const GET: APIRoute = async ({ url }) => {
  const key = url.searchParams.get("contentKey") ?? "";
  const valid =
    /^[a-z_]{3,30}:[a-z0-9-]{1,120}$/.test(key) && isEligiblePageKind(key.split(":")[0]!);
  return json({
    allowed: false,
    slots: [],
    reason: valid ? "content_not_published" : "invalid_or_ineligible",
  });
};
