import { z } from "zod";
import { parseFeatureFlags, type FeatureFlagSet } from "./flags";

export const APP_ENVS = ["local", "test", "staging", "production"] as const;
export type AppEnv = (typeof APP_ENVS)[number];

const PLACEHOLDER_SECRETS = new Set([
  "replace-with-local-random-secret-at-least-32-chars",
  "local-test-secret-not-for-production-use-0000",
]);

const rawSchema = z.object({
  APP_ENV: z.enum(APP_ENVS),
  APP_BASE_URL: z.url(),
  BETTER_AUTH_URL: z.url(),
  BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
  FEATURE_FLAGS: z.string().optional().default(""),
  PUBLIC_GTM_ID: z
    .string()
    .regex(/^GTM-[A-Z0-9]{4,12}$/)
    .optional()
    .or(z.literal("").transform(() => undefined)),
});

export interface ServerConfig {
  appEnv: AppEnv;
  appBaseUrl: string;
  authBaseUrl: string;
  authSecret: string;
  flags: FeatureFlagSet;
  publicGtmId: string | undefined;
  /** Only production may be indexed; every other environment is noindex. */
  indexable: boolean;
}

export class ConfigError extends Error {
  readonly issues: string[];
  constructor(issues: string[]) {
    // Message lists only variable names / rule descriptions, never values.
    super(`Invalid server configuration: ${issues.join("; ")}`);
    this.name = "ConfigError";
    this.issues = issues;
  }
}

/**
 * Validate runtime bindings/vars. Fails closed: callers must render a safe 503
 * rather than continue with partial configuration.
 */
export function parseServerConfig(env: Record<string, unknown>): ServerConfig {
  const parsed = rawSchema.safeParse(env);
  if (!parsed.success) {
    throw new ConfigError(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`));
  }
  const raw = parsed.data;
  const issues: string[] = [];
  if (raw.APP_ENV === "production" || raw.APP_ENV === "staging") {
    if (PLACEHOLDER_SECRETS.has(raw.BETTER_AUTH_SECRET)) {
      issues.push("BETTER_AUTH_SECRET: placeholder secret is not allowed outside local/test");
    }
    if (!raw.BETTER_AUTH_URL.startsWith("https://")) {
      issues.push("BETTER_AUTH_URL: must use https outside local/test");
    }
  }
  if (new URL(raw.BETTER_AUTH_URL).origin !== new URL(raw.APP_BASE_URL).origin) {
    issues.push("BETTER_AUTH_URL: must share the APP_BASE_URL origin (same-origin auth)");
  }
  let flags: FeatureFlagSet;
  try {
    flags = parseFeatureFlags(raw.FEATURE_FLAGS, raw.APP_ENV);
  } catch (err) {
    issues.push(`FEATURE_FLAGS: ${(err as Error).message}`);
    flags = parseFeatureFlags("", raw.APP_ENV);
  }
  if (issues.length > 0) throw new ConfigError(issues);
  return {
    appEnv: raw.APP_ENV,
    appBaseUrl: new URL(raw.APP_BASE_URL).origin,
    authBaseUrl: new URL(raw.BETTER_AUTH_URL).origin,
    authSecret: raw.BETTER_AUTH_SECRET,
    flags,
    publicGtmId: raw.PUBLIC_GTM_ID,
    indexable: raw.APP_ENV === "production",
  };
}
