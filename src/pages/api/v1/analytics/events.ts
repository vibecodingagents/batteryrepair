import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { ingestEvents } from "../../../../domains/analytics/intake";
import { json } from "../../../../lib/http/json";
import { sameOrigin } from "../../../../lib/http/guards";

export const prerender = false;

const MAX_BYTES = 16_384;

/** Optional consented first-party telemetry. The raw body is never logged. */
export const POST: APIRoute = async ({ request, locals }) => {
  if (!sameOrigin(request, locals.config.appBaseUrl))
    return json({ error: "bad_origin" }, { status: 403 });
  const len = Number(request.headers.get("content-length") ?? "0");
  if (len > MAX_BYTES) return json({ error: "too_large" }, { status: 413 });
  const text = await request.text();
  if (text.length > MAX_BYTES) return json({ error: "too_large" }, { status: 413 });
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return json({ error: "invalid_request" }, { status: 400 });
  }
  const result = await ingestEvents(
    env.DB,
    locals.config,
    raw,
    request.headers.get("cf-connecting-ip") ?? "unknown",
  );
  return json(
    result.status === 202
      ? { accepted: result.accepted, rejected: result.rejected }
      : { error: result.error },
    { status: result.status },
  );
};
