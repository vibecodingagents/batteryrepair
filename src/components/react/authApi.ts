/** Minimal same-origin client for Better Auth and app APIs (no tokens in JS storage). */
export interface ApiResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
}

async function send<T>(url: string, init: RequestInit): Promise<ApiResult<T>> {
  const res = await fetch(url, { credentials: "same-origin", ...init });
  let data: T | null = null;
  try {
    data = (await res.json()) as T;
  } catch {
    data = null;
  }
  return { ok: res.ok, status: res.status, data };
}

export function authPost<T = unknown>(
  path: string,
  body: unknown,
  opts: { turnstileToken?: string | null } = {},
) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (opts.turnstileToken) headers["x-turnstile-token"] = opts.turnstileToken;
  return send<T>(`/api/auth${path}`, { method: "POST", headers, body: JSON.stringify(body ?? {}) });
}

export function authGet<T = unknown>(path: string) {
  return send<T>(`/api/auth${path}`, { method: "GET" });
}

export function apiGet<T = unknown>(path: string) {
  return send<T>(path, { method: "GET" });
}

export function apiWrite<T = unknown>(
  path: string,
  method: "POST" | "PATCH",
  body: unknown,
  headers: Record<string, string> = {},
) {
  return send<T>(path, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body ?? {}),
  });
}

/** Turnstile mode supplied by the server page. */
export type TurnstileMode = { mode: "synthetic"; token: string } | { mode: "unavailable" };
