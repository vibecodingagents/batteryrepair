import { z } from "zod";
import type { ServerConfig } from "../../lib/env";

/**
 * Authentication policy (doc 50). The DB stores DESIRED intent only; the
 * EFFECTIVE state is always computed here:
 *   effective = desired AND implemented AND provider ready AND released AND not stopped.
 * Locked controls cannot be changed. Unknown keys are rejected.
 */
export const POLICY_KEYS = [
  "auth_email_password",
  "auth_google",
  "auth_verify_email",
  "auth_password_reset",
  "auth_guest_booking",
  "auth_guest_checkout",
  "auth_email_otp",
  "auth_sms",
  "auth_whatsapp_otp",
  "privileged_mfa",
  "turnstile_protection",
] as const;
export type PolicyKey = (typeof POLICY_KEYS)[number];

export const POLICY_SCHEMA_VERSION = 1;

export const policyFlagsSchema = z.strictObject(
  Object.fromEntries(POLICY_KEYS.map((k) => [k, z.boolean()])) as Record<PolicyKey, z.ZodBoolean>,
);
export type PolicyFlags = z.infer<typeof policyFlagsSchema>;

export const DESIRED_DEFAULTS: PolicyFlags = {
  auth_email_password: true,
  auth_google: true,
  auth_verify_email: true,
  auth_password_reset: true,
  auth_guest_booking: true,
  auth_guest_checkout: true,
  auth_email_otp: false,
  auth_sms: false,
  auth_whatsapp_otp: false,
  privileged_mfa: true,
  turnstile_protection: true,
};

/** Always-on security controls (doc 50 §2). */
export const LOCKED_KEYS: ReadonlySet<PolicyKey> = new Set([
  "auth_verify_email",
  "auth_password_reset",
  "privileged_mfa",
  "turnstile_protection",
]);

/**
 * Whether the application actually implements each method in this release.
 * OTP methods are Planned (AUTH-*-OTP gates). Guest booking is implemented
 * by INQUIRY-CRM; guest checkout waits for STORE-CHECKOUT.
 */
export const IMPLEMENTED: Readonly<Record<PolicyKey, boolean>> = {
  auth_email_password: true,
  auth_google: true,
  auth_verify_email: true,
  auth_password_reset: true,
  auth_guest_booking: true,
  auth_guest_checkout: false,
  auth_email_otp: false,
  auth_sms: false,
  auth_whatsapp_otp: false,
  privileged_mfa: true,
  turnstile_protection: true,
};

export const POLICY_LABELS: Readonly<
  Record<PolicyKey, { label: string; purpose: string; group: string }>
> = {
  auth_email_password: {
    label: "Email and password",
    purpose: "Customers sign up and sign in with email and password.",
    group: "Customer login",
  },
  auth_google: {
    label: "Google Sign-In",
    purpose: "Customers sign in with a Google account.",
    group: "Customer login",
  },
  auth_verify_email: {
    label: "Email verification link",
    purpose: "New accounts must confirm their email before access.",
    group: "Account security and recovery",
  },
  auth_password_reset: {
    label: "Forgot password",
    purpose: "Password reset by a single-use emailed link.",
    group: "Account security and recovery",
  },
  auth_guest_booking: {
    label: "Guest repair booking",
    purpose: "Book a repair without creating an account.",
    group: "Guest access",
  },
  auth_guest_checkout: {
    label: "Guest checkout",
    purpose: "Buy eligible products without an account.",
    group: "Guest access",
  },
  auth_email_otp: {
    label: "Email OTP",
    purpose: "One-time code by email (planned).",
    group: "Future OTP",
  },
  auth_sms: {
    label: "Mobile SMS OTP",
    purpose: "One-time code by SMS via MSG91 (planned).",
    group: "Future OTP",
  },
  auth_whatsapp_otp: {
    label: "WhatsApp OTP",
    purpose: "One-time code by WhatsApp (future).",
    group: "Future OTP",
  },
  privileged_mfa: {
    label: "Authenticator app MFA",
    purpose: "Required for admin, staff, vendor and developer users.",
    group: "Required security",
  },
  turnstile_protection: {
    label: "Abuse protection",
    purpose: "Turnstile and rate limits on public auth forms.",
    group: "Required security",
  },
};

export type Readiness =
  | "ready"
  | "ready_synthetic"
  | "not_configured"
  | "needs_review"
  | "planned"
  | "blocked_dependency"
  | "error";

export interface ProviderApproval {
  status: "ready" | "needs_review" | "error";
  configFingerprint: string;
  approvalExpiry: number | null;
  approvedAt: number | null;
}

export type ProviderKey = "email_sender" | "google" | "turnstile";
export const IMPLEMENTATION_VERSION = "auth-foundation-1";

export async function configFingerprint(
  provider: ProviderKey,
  config: ServerConfig,
): Promise<string> {
  // Non-secret: implementation version + provider + public identifiers only.
  const parts = [IMPLEMENTATION_VERSION, provider, config.appEnv, config.authBaseUrl];
  if (provider === "google") parts.push(config.providers.google?.clientId ?? "none");
  if (provider === "turnstile") parts.push(config.providers.turnstile?.siteKey ?? "none");
  if (provider === "email_sender")
    parts.push(config.providers.resendConfigured ? "resend" : "none");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(parts.join("|")));
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 32);
}

/**
 * Provider readiness. Local/test use synthetic adapters (never a production
 * bypass). Staging/production require configuration AND an explicit, unexpired
 * approval whose fingerprint matches the current configuration.
 */
export async function providerReadiness(
  provider: ProviderKey,
  config: ServerConfig,
  approval: ProviderApproval | undefined,
  now = Date.now(),
): Promise<Readiness> {
  const synthetic = config.appEnv === "local" || config.appEnv === "test";
  const configured =
    provider === "google"
      ? !!config.providers.google
      : provider === "turnstile"
        ? !!config.providers.turnstile
        : config.providers.resendConfigured;
  if (synthetic) {
    // Fake email sender and fake Turnstile verifier exist only in local/test.
    if (provider === "email_sender") return "ready_synthetic";
    if (provider === "turnstile") return configured ? "needs_review" : "ready_synthetic";
    return configured ? "ready_synthetic" : "not_configured";
  }
  if (!configured) return "not_configured";
  // The live Resend adapter is not implemented yet (Planned) — never claim ready.
  if (provider === "email_sender") return "planned";
  if (!approval) return "needs_review";
  if (approval.status === "error") return "error";
  if (approval.status !== "ready") return "needs_review";
  if (approval.configFingerprint !== (await configFingerprint(provider, config)))
    return "needs_review";
  if (approval.approvalExpiry !== null && approval.approvalExpiry <= now) return "needs_review";
  return "ready";
}

const isReady = (r: Readiness) => r === "ready" || r === "ready_synthetic";

export interface MethodStatus {
  key: PolicyKey;
  desired: boolean;
  effective: boolean;
  locked: boolean;
  implemented: boolean;
  readiness: Readiness;
  /** Short safe reason when not effective (no secrets, no provider error text). */
  reason: string | null;
}

export interface EffectivePolicy {
  version: number;
  methods: Record<PolicyKey, MethodStatus>;
}

export function computeEffective(
  version: number,
  desired: PolicyFlags,
  readiness: Record<ProviderKey, Readiness>,
  config: ServerConfig,
): EffectivePolicy {
  const methods = {} as Record<PolicyKey, MethodStatus>;
  const emailReady = isReady(readiness.email_sender);
  const turnstileReady = isReady(readiness.turnstile);

  for (const key of POLICY_KEYS) {
    const locked = LOCKED_KEYS.has(key);
    const want = locked ? true : desired[key];
    const implemented = IMPLEMENTED[key];
    let ready: Readiness = "ready";
    let reason: string | null = null;

    if (!implemented) {
      ready = key.endsWith("_otp") || key === "auth_sms" ? "planned" : "blocked_dependency";
      reason =
        ready === "planned"
          ? "Planned: not implemented in this release"
          : "Business feature not released";
    } else if (
      key === "auth_email_password" ||
      key === "auth_verify_email" ||
      key === "auth_password_reset"
    ) {
      ready = !emailReady
        ? readiness.email_sender
        : !turnstileReady && key !== "auth_verify_email"
          ? readiness.turnstile
          : readiness.email_sender;
      if (!isReady(ready)) reason = "Email sender or abuse protection not ready";
    } else if (key === "auth_guest_booking") {
      // Guest enquiries rely on abuse protection instead of an account.
      ready = readiness.turnstile;
      if (!isReady(ready)) reason = "Abuse protection not ready";
    } else if (key === "auth_google") {
      ready = readiness.google;
      if (!isReady(ready)) reason = "Requires provider configuration";
    } else if (key === "turnstile_protection") {
      ready = readiness.turnstile;
    }

    let effective = want && implemented && isReady(ready);
    if (effective && config.authDisabledMethods.has(key) && !locked) {
      effective = false;
      reason = "Paused by environment emergency stop";
    }
    // Locked security controls are always enforced, even if their provider is
    // not ready: the dependent methods simply become unavailable instead.
    if (key === "privileged_mfa") effective = true;
    if (key === "turnstile_protection") effective = true;
    if (!want && !reason) reason = "Off";
    methods[key] = {
      key,
      desired: want,
      effective,
      locked,
      implemented,
      readiness: ready,
      reason: effective ? null : reason,
    };
  }
  return { version, methods };
}

/** Public projection: only safe booleans (GET /api/v1/auth/capabilities). */
export function publicCapabilities(p: EffectivePolicy) {
  return {
    emailPassword: p.methods.auth_email_password.effective,
    google: p.methods.auth_google.effective,
    passwordReset: p.methods.auth_password_reset.effective,
    guestBooking: p.methods.auth_guest_booking.effective,
    guestCheckout: p.methods.auth_guest_checkout.effective,
  };
}
