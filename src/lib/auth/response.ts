/**
 * Better Auth returns the session token in some JSON bodies (sign-in, sign-up,
 * 2FA verify). The session lives only in the HttpOnly cookie for this app, so
 * the token is removed from bodies to keep it out of reach of page scripts.
 */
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
  if (!body || typeof body !== "object" || Array.isArray(body) || !("token" in body))
    return response;
  const { token: _omit, ...rest } = body as Record<string, unknown>;
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.set("Cache-Control", "private, no-store");
  return new Response(JSON.stringify(rest), {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
