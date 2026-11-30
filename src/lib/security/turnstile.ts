import type { ServerConfig } from "../env";

/**
 * Turnstile server-side validation (doc 24). Fails closed. Local/test without
 * keys use a synthetic verifier that accepts only FAKE_TURNSTILE_TOKEN; it is
 * impossible to use outside local/test because staging/production without a
 * secret always fail.
 */
export const FAKE_TURNSTILE_TOKEN = "local-synthetic-turnstile-pass";
const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export type TurnstileResult =
  { ok: true } | { ok: false; reason: "missing" | "invalid" | "unavailable" };

export async function verifyTurnstile(
  config: ServerConfig,
  token: string | null,
  opts: { action: string; remoteIp?: string | null; fetcher?: typeof fetch },
): Promise<TurnstileResult> {
  if (!token || token.length > 2048) return { ok: false, reason: "missing" };
  const keys = config.providers.turnstile;
  if (!keys) {
    if (config.appEnv === "local" || config.appEnv === "test") {
      return token === FAKE_TURNSTILE_TOKEN ? { ok: true } : { ok: false, reason: "invalid" };
    }
    return { ok: false, reason: "unavailable" };
  }
  const form = new FormData();
  form.set("secret", keys.secretKey);
  form.set("response", token);
  if (opts.remoteIp) form.set("remoteip", opts.remoteIp);
  form.set("idempotency_key", crypto.randomUUID());
  try {
    const res = await (opts.fetcher ?? fetch)(SITEVERIFY, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return { ok: false, reason: "unavailable" };
    const data = (await res.json()) as {
      success?: boolean;
      hostname?: string;
      action?: string;
      challenge_ts?: string;
    };
    if (data.success !== true) return { ok: false, reason: "invalid" };
    if (data.hostname !== new URL(config.appBaseUrl).hostname)
      return { ok: false, reason: "invalid" };
    if (data.action !== opts.action) return { ok: false, reason: "invalid" };
    const issued = data.challenge_ts ? Date.parse(data.challenge_ts) : NaN;
    if (!Number.isFinite(issued) || Date.now() - issued > 5 * 60_000)
      return { ok: false, reason: "invalid" };
    return { ok: true };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}
