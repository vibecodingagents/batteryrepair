import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { GUEST_COOKIE, guestCookieAttributes } from "../../../../domains/identity/guest";
import { submitEnquiry } from "../../../../domains/leads/intake";
import { json } from "../../../../lib/http/json";
import { sameOrigin } from "../../../../lib/http/guards";
import { verifyTurnstile } from "../../../../lib/security/turnstile";

export const prerender = false;
const MAX_BYTES = 8_192;

/** Guest or customer enquiry intake (doc 11 POST /leads). Body is never logged. */
export const POST: APIRoute = async ({ request, locals, cookies }) => {
  if (!sameOrigin(request, locals.config.appBaseUrl))
    return json({ error: "bad_origin" }, { status: 403 });
  if (locals.config.capabilityPauses.has("repair.intake"))
    return json({ error: "paused" }, { status: 503 });
  const text = await request.text();
  if (text.length > MAX_BYTES) return json({ error: "too_large" }, { status: 413 });
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const turnstile = await verifyTurnstile(locals.config, request.headers.get("x-turnstile-token"), {
    action: "lead_intake",
    remoteIp: ip,
  });
  if (!turnstile.ok)
    return json(
      { error: "verification_required" },
      { status: turnstile.reason === "unavailable" ? 503 : 400 },
    );
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return json({ error: "invalid_request" }, { status: 400 });
  }
  const result = await submitEnquiry(env.DB, locals.config, raw, {
    ip,
    actor: locals.actor,
    guestToken: cookies.get(GUEST_COOKIE)?.value,
  });
  if (!result.ok)
    return json({ error: result.code, fields: result.fields ?? {} }, { status: result.status });
  const headers: Record<string, string> = {};
  if (result.guestToken && result.guestExpiresAt) {
    const maxAge = Math.floor((result.guestExpiresAt - Date.now()) / 1000);
    headers["Set-Cookie"] =
      `${GUEST_COOKIE}=${result.guestToken}; ${guestCookieAttributes(locals.config.appBaseUrl.startsWith("https://"), maxAge)}`;
  }
  return json(
    {
      reference: result.reference,
      kind: result.kind,
      eligible: result.eligible,
      urgent: result.urgent,
      replayed: result.replayed,
    },
    { status: result.replayed ? 200 : 201, headers },
  );
};
