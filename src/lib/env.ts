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
  // Optional provider configuration (secrets via `wrangler secret`, never vars).
  GOOGLE_CLIENT_ID: z
    .string()
    .min(10)
    .optional()
    .or(z.literal("").transform(() => undefined)),
  GOOGLE_CLIENT_SECRET: z
    .string()
    .min(10)
    .optional()
    .or(z.literal("").transform(() => undefined)),
  RESEND_API_KEY: z
    .string()
    .min(10)
    .optional()
    .or(z.literal("").transform(() => undefined)),
  TURNSTILE_SECRET_KEY: z
    .string()
    .min(10)
    .optional()
    .or(z.literal("").transform(() => undefined)),
  PUBLIC_TURNSTILE_SITE_KEY: z
    .string()
    .min(10)
    .optional()
    .or(z.literal("").transform(() => undefined)),
  /** Environment emergency stop: comma list of auth methods forced off. */
  AUTH_DISABLED_METHODS: z.string().optional().default(""),
  /** Environment operator stop: comma list of doc 61 capability keys to pause. */
  CAPABILITY_PAUSES: z.string().optional().default(""),
});

export interface ProviderConfig {
  google: { clientId: string; clientSecret: string } | null;
  resendConfigured: boolean;
  turnstile: { secretKey: string; siteKey: string } | null;
}

export interface ServerConfig {
  appEnv: AppEnv;
  appBaseUrl: string;
  authBaseUrl: string;
  authSecret: string;
  flags: FeatureFlagSet;
  publicGtmId: string | undefined;
  providers: ProviderConfig;
  /** Auth methods forced off by the environment emergency stop. */
  authDisabledMethods: ReadonlySet<string>;
  capabilityPauses: ReadonlySet<string>;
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
  if (!!raw.GOOGLE_CLIENT_ID !== !!raw.GOOGLE_CLIENT_SECRET) {
    issues.push("GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET: both or neither must be set");
  }
  if (!!raw.TURNSTILE_SECRET_KEY !== !!raw.PUBLIC_TURNSTILE_SITE_KEY) {
    issues.push("TURNSTILE_SECRET_KEY/PUBLIC_TURNSTILE_SITE_KEY: both or neither must be set");
  }
  if (issues.length > 0) throw new ConfigError(issues);
  return {
    appEnv: raw.APP_ENV,
    appBaseUrl: new URL(raw.APP_BASE_URL).origin,
    authBaseUrl: new URL(raw.BETTER_AUTH_URL).origin,
    authSecret: raw.BETTER_AUTH_SECRET,
    flags,
    publicGtmId: raw.PUBLIC_GTM_ID,
    providers: {
      google:
        raw.GOOGLE_CLIENT_ID && raw.GOOGLE_CLIENT_SECRET
          ? { clientId: raw.GOOGLE_CLIENT_ID, clientSecret: raw.GOOGLE_CLIENT_SECRET }
          : null,
      resendConfigured: !!raw.RESEND_API_KEY,
      turnstile:
        raw.TURNSTILE_SECRET_KEY && raw.PUBLIC_TURNSTILE_SITE_KEY
          ? { secretKey: raw.TURNSTILE_SECRET_KEY, siteKey: raw.PUBLIC_TURNSTILE_SITE_KEY }
          : null,
    },
    authDisabledMethods: new Set(
      raw.AUTH_DISABLED_METHODS.split(",")
        .map((m) => m.trim())
        .filter(Boolean),
    ),
    capabilityPauses: new Set(
      raw.CAPABILITY_PAUSES.split(",")
        .map((m) => m.trim())
        .filter(Boolean),
    ),
    indexable: raw.APP_ENV === "production",
  };
}
