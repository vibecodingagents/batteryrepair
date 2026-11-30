/**
 * Better Auth returns session tokens in several JSON bodies (sign-in/up, 2FA
 * verify, get-session, list-sessions). The session lives only in the HttpOnly
 * cookie for this app, so every `token` field is removed from auth JSON
 * responses — top level, nested `session`, and array items — to keep tokens
 * out of reach of page scripts (doc 28).
 */
function scrub(value: unknown, depth = 0): unknown {
  if (depth > 3) return value;
  if (Array.isArray(value)) return value.map((v) => scrub(v, depth + 1));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === "token") continue;
      out[k] = k === "session" || k === "user" || Array.isArray(v) ? scrub(v, depth + 1) : v;
    }
    return out;
  }
  return value;
}

export async function stripSessionToken(response: Response): Promise<Response> {
  const type = response.headers.get("content-type") ?? "";
  if (!type.includes("application/json")) return response;
  const text = await response.clone().text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return response;
  }
  if (!text.includes('"token"')) return response;
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.set("Cache-Control", "private, no-store");
  return new Response(JSON.stringify(scrub(body)), {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
