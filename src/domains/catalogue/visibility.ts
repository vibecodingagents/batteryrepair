import type { ServerConfig } from "../../lib/env";

/** Demo fixtures are visible outside production only; production never shows them. */
export function includeDemo(config: Pick<ServerConfig, "appEnv">): 0 | 1 {
  return config.appEnv === "production" ? 0 : 1;
}

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export function validSlug(s: string | undefined): s is string {
  return !!s && s.length <= 80 && SLUG_RE.test(s);
}
