/**
 * Feature flag registry. Every flag defaults OFF (doc 04). Enabling a flag
 * never bypasses safety or authorization checks; it only allows a code path
 * to run once its own release gate has passed.
 */
export interface FlagDefinition {
  description: string;
  /** Release gate (doc 13 / doc 49) that must pass before enabling. */
  gate: string;
  /** Flags that cause real external effects can never be enabled in local/test. */
  externalEffect: boolean;
}

export const FEATURE_FLAGS = {
  booking: { description: "Public repair booking intake", gate: "Phase 2", externalEffect: false },
  checkout: { description: "Cart checkout", gate: "Phase 5", externalEffect: false },
  live_payments: {
    description: "Live Razorpay payments",
    gate: "Phase 5 + operator approval",
    externalEffect: true,
  },
  external_referrals: {
    description: "Vendor lead referrals",
    gate: "Phase 3 + operator approval",
    externalEffect: true,
  },
  auto_routing: { description: "Automatic vendor routing", gate: "Phase 7", externalEffect: false },
  live_notifications: {
    description: "Live notification delivery",
    gate: "6A + operator approval",
    externalEffect: true,
  },
  live_email: {
    description: "Live Resend email delivery",
    gate: "6A + operator approval",
    externalEffect: true,
  },
  live_sms: {
    description: "Live MSG91 SMS delivery",
    gate: "6A + operator approval",
    externalEffect: true,
  },
  auth_sms: { description: "Customer SMS OTP login", gate: "0A", externalEffect: false },
  auth_email_otp: { description: "Customer email OTP login", gate: "0A", externalEffect: false },
  auth_google: {
    description: "Optional Google sign-in",
    gate: "0A + credentials",
    externalEffect: true,
  },
  customer_signup: {
    description: "Customer email/password self-signup UI",
    gate: "0A",
    externalEffect: false,
  },
  third_party_analytics: {
    description: "Consent-gated GA4/GTM on public pages",
    gate: "Phase 1 + approval",
    externalEffect: true,
  },
  clarity: {
    description: "Optional Microsoft Clarity (public only)",
    gate: "Phase 6 + approval",
    externalEffect: true,
  },
  google_ads: {
    description: "Optional Google Ads reporting",
    gate: "Phase 6 + approval",
    externalEffect: true,
  },
  ga4_sync: {
    description: "GA4 Data API report sync",
    gate: "Phase 6 + credentials",
    externalEffect: true,
  },
  gsc_sync: {
    description: "Search Console report sync",
    gate: "Phase 6 + credentials",
    externalEffect: true,
  },
  campaigns: { description: "Consent-based CRM campaigns", gate: "7C", externalEffect: true },
  partner_api: { description: "Partner REST API", gate: "7A", externalEffect: false },
  outbound_webhooks: { description: "Signed outbound webhooks", gate: "7A", externalEffect: true },
  mcp_read: { description: "Read-only MCP server", gate: "7D", externalEffect: false },
  mcp_write: { description: "Human-approved MCP writes", gate: "7E", externalEffect: false },
  paid_upgrades: {
    description: "Any paid service activation",
    gate: "Operator approval",
    externalEffect: true,
  },
} as const satisfies Record<string, FlagDefinition>;

export type FeatureFlag = keyof typeof FEATURE_FLAGS;
export type FeatureFlagSet = Readonly<Record<FeatureFlag, boolean>>;

export function isFeatureFlag(value: string): value is FeatureFlag {
  return Object.hasOwn(FEATURE_FLAGS, value);
}

export function parseFeatureFlags(input: string, appEnv: string): FeatureFlagSet {
  const enabled = new Set<FeatureFlag>();
  for (const token of input
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)) {
    if (!isFeatureFlag(token)) throw new Error(`unknown flag "${token.slice(0, 40)}"`);
    if (FEATURE_FLAGS[token].externalEffect && (appEnv === "local" || appEnv === "test")) {
      throw new Error(`flag "${token}" causes external effects and cannot be enabled in ${appEnv}`);
    }
    enabled.add(token);
  }
  const result = {} as Record<FeatureFlag, boolean>;
  for (const key of Object.keys(FEATURE_FLAGS) as FeatureFlag[]) result[key] = enabled.has(key);
  return Object.freeze(result);
}
