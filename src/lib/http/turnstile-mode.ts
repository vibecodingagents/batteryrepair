import type { ServerConfig } from "../env";
import { FAKE_TURNSTILE_TOKEN } from "../security/turnstile";

/**
 * What the browser needs for abuse protection on auth forms. Local/test use
 * the synthetic token (rejected everywhere else). The real Turnstile widget
 * (script + CSP allowance for challenges.cloudflare.com) is Planned until
 * keys exist; until then protected forms are honestly unavailable outside
 * local/test.
 */
export function turnstileModeFor(
  config: ServerConfig,
): { mode: "synthetic"; token: string } | { mode: "unavailable" } {
  if (!config.providers.turnstile && (config.appEnv === "local" || config.appEnv === "test")) {
    return { mode: "synthetic", token: FAKE_TURNSTILE_TOKEN };
  }
  return { mode: "unavailable" };
}
