import type { EffectivePolicy, PolicyKey } from "../auth-policy/policy";
import type { ServerConfig } from "../../lib/env";
import type { FeatureFlag } from "../../lib/flags";

/**
 * Doc 61 capability registry: METADATA plus a COMPUTED availability view over
 * the authoritative domain settings (doc 50 auth policy, env feature flags,
 * provider configuration). It is never an editable source of policy; changes
 * happen on the owning settings page or environment configuration.
 */
export type Lifecycle = "planned" | "in_development" | "tested" | "deprecated";
export type CapabilityState =
  | "Planned"
  | "In development"
  | "Needs configuration"
  | "Ready"
  | "Enabled"
  | "Paused"
  | "Blocked"
  | "Deprecated";

export interface EvalContext {
  config: ServerConfig;
  /** null when the auth policy could not be loaded (fail closed). */
  authPolicy: EffectivePolicy | null;
}

export type Readiness =
  | { status: "enabled" }
  | { status: "ready"; reason: string }
  | { status: "needs_configuration"; reason: string };

export interface CapabilityDef {
  key: string;
  label: string;
  domain: string;
  specRefs: string[];
  gate: string;
  releaseProfiles: string[];
  dependencies: string[];
  /** Roles that may view/operate the capability's admin surface. */
  ownerRole: string;
  lifecycle: Lifecycle;
  implementationVersion: string | null;
  /** Single mapping to an existing env flag or auth-policy key, if any. */
  mapsTo?: { flag: FeatureFlag } | { authPolicy: PolicyKey };
  /** What happens to in-flight work when paused (doc 61). */
  pauseBehavior: string;
  evidence: string[];
  nextAction: string;
  evaluate?: (ctx: EvalContext) => Readiness;
}

const fromAuthPolicy =
  (key: PolicyKey) =>
  ({ authPolicy }: EvalContext): Readiness => {
    const m = authPolicy?.methods[key];
    if (!m) return { status: "needs_configuration", reason: "Authentication policy unavailable" };
    if (m.effective) return { status: "enabled" };
    if (!m.desired) return { status: "ready", reason: "Switched off in Authentication Settings" };
    return { status: "needs_configuration", reason: m.reason ?? "Provider not ready" };
  };

const AUTH = { domain: "identity", ownerRole: "super_admin" } as const;
const PLANNED = {
  lifecycle: "planned" as const,
  implementationVersion: null,
  evidence: [] as string[],
};

export const CAPABILITIES: CapabilityDef[] = [
  {
    key: "core.foundation",
    label: "Core platform foundation",
    domain: "platform",
    ownerRole: "super_admin",
    specRefs: ["13", "22", "24", "25", "26", "28"],
    gate: "CORE-FOUNDATION",
    releaseProfiles: ["PUBLIC-INQUIRY", "BANGALORE-REPAIR", "VENDOR-REFERRALS", "STORE-CHECKOUT"],
    dependencies: [],
    lifecycle: "in_development",
    implementationVersion: "phase-0",
    pauseBehavior: "Not pausable; disabling the platform is a deployment rollback decision.",
    evidence: [
      "tests/integration/schema.test.ts",
      "tests/integration/atomic-batch.test.ts",
      "tests/e2e/foundation.spec.ts",
    ],
    nextAction: "Re-run the foundation spike on approved staging D1/R2/cron.",
    evaluate: () => ({ status: "enabled" }),
  },
  {
    key: "auth.privileged_mfa",
    label: "Privileged email/password + authenticator MFA",
    ...AUTH,
    specRefs: ["29", "50"],
    gate: "AUTH-FOUNDATION",
    releaseProfiles: ["PUBLIC-INQUIRY", "BANGALORE-REPAIR", "VENDOR-REFERRALS", "STORE-CHECKOUT"],
    dependencies: ["core.foundation"],
    lifecycle: "in_development",
    implementationVersion: "auth-foundation-1",
    mapsTo: { authPolicy: "privileged_mfa" },
    pauseBehavior: "Not pausable (locked security control).",
    evidence: ["tests/integration/auth-mfa.test.ts"],
    nextAction: "Rehearse reviewed privileged recovery (doc 29) on staging.",
    evaluate: () => ({ status: "enabled" }),
  },
  {
    key: "auth.owner_setup",
    label: "First-owner setup",
    ...AUTH,
    specRefs: ["29"],
    gate: "AUTH-FOUNDATION",
    releaseProfiles: ["PUBLIC-INQUIRY", "BANGALORE-REPAIR", "VENDOR-REFERRALS", "STORE-CHECKOUT"],
    dependencies: ["auth.privileged_mfa", "auth.email_verification"],
    lifecycle: "in_development",
    implementationVersion: "auth-foundation-1",
    pauseBehavior:
      "Pausing blocks activation of a pending grant; an initialized environment is unaffected.",
    evidence: ["tests/integration/owner-setup.test.ts"],
    nextAction: "Define the approved remote operator procedure for staging/production.",
    evaluate: () => ({ status: "enabled" }),
  },
  {
    key: "auth.privileged_invites",
    label: "Staff/admin invitations",
    ...AUTH,
    specRefs: ["29", "09"],
    gate: "AUTH-FOUNDATION",
    releaseProfiles: ["PUBLIC-INQUIRY", "BANGALORE-REPAIR", "VENDOR-REFERRALS", "STORE-CHECKOUT"],
    dependencies: ["auth.privileged_mfa", "auth.email_verification"],
    lifecycle: "in_development",
    implementationVersion: "auth-foundation-1",
    pauseBehavior:
      "Pausing blocks creating and accepting invitations; existing memberships and revocation keep working.",
    evidence: ["tests/integration/owner-setup.test.ts", "tests/integration/capabilities.test.ts"],
    nextAction: "Staging test once the Resend adapter exists.",
    evaluate: () => ({ status: "enabled" }),
  },
  {
    key: "auth.email_password",
    label: "Customer email and password",
    ...AUTH,
    specRefs: ["29", "50"],
    gate: "AUTH-FOUNDATION",
    releaseProfiles: ["PUBLIC-INQUIRY", "BANGALORE-REPAIR", "STORE-CHECKOUT"],
    dependencies: ["auth.email_verification"],
    lifecycle: "in_development",
    implementationVersion: "auth-foundation-1",
    mapsTo: { authPolicy: "auth_email_password" },
    pauseBehavior:
      "Blocks new sign-ups and customer password sign-ins; existing sessions stay valid until expiry or revocation.",
    evidence: ["tests/integration/auth-policy.test.ts"],
    nextAction: "Implement the Resend adapter and Turnstile widget, then staging test.",
    evaluate: fromAuthPolicy("auth_email_password"),
  },
  {
    key: "auth.email_verification",
    label: "Email verification and password reset links",
    ...AUTH,
    specRefs: ["31", "50"],
    gate: "AUTH-FOUNDATION",
    releaseProfiles: ["PUBLIC-INQUIRY", "BANGALORE-REPAIR", "STORE-CHECKOUT"],
    dependencies: ["core.foundation"],
    lifecycle: "in_development",
    implementationVersion: "auth-foundation-1",
    mapsTo: { authPolicy: "auth_verify_email" },
    pauseBehavior:
      "Locked on; if the sender is not ready, dependent sign-up methods become unavailable instead.",
    evidence: ["tests/integration/auth-mfa.test.ts"],
    nextAction: "Implement and sandbox-test the Resend adapter (doc 31).",
    evaluate: fromAuthPolicy("auth_verify_email"),
  },
  {
    key: "auth.google",
    label: "Google Sign-In",
    ...AUTH,
    specRefs: ["29", "50"],
    gate: "AUTH-FOUNDATION",
    releaseProfiles: ["PUBLIC-INQUIRY", "BANGALORE-REPAIR", "STORE-CHECKOUT"],
    dependencies: ["auth.email_password"],
    lifecycle: "in_development",
    implementationVersion: "auth-foundation-1",
    mapsTo: { authPolicy: "auth_google" },
    pauseBehavior: "Blocks new Google sign-ins and linking; existing sessions stay valid.",
    evidence: ["tests/integration/auth-policy.test.ts"],
    nextAction: "Configure OAuth credentials and approve readiness on staging.",
    evaluate: fromAuthPolicy("auth_google"),
  },
  {
    key: "auth.guest_sessions",
    label: "Guest sessions and scoped grants",
    ...AUTH,
    specRefs: ["50"],
    gate: "AUTH-FOUNDATION",
    releaseProfiles: ["BANGALORE-REPAIR", "STORE-CHECKOUT"],
    dependencies: ["repair.intake"],
    lifecycle: "in_development",
    implementationVersion: "auth-foundation-1",
    mapsTo: { authPolicy: "auth_guest_booking" },
    pauseBehavior: "Blocks new guest grants; existing grants expire normally.",
    evidence: ["tests/integration/guest-sessions.test.ts"],
    nextAction: "Guest enquiries use scoped grants; guest checkout waits for STORE-CHECKOUT.",
    evaluate: fromAuthPolicy("auth_guest_booking"),
  },
  {
    key: "auth.email_otp",
    label: "Email OTP",
    ...AUTH,
    ...PLANNED,
    specRefs: ["31", "50"],
    gate: "AUTH-EMAIL-OTP",
    releaseProfiles: [],
    dependencies: ["auth.email_verification"],
    mapsTo: { authPolicy: "auth_email_otp" },
    pauseBehavior: "Off: pending challenges cannot create sessions.",
    nextAction: "Future procedure in doc 50 §7.",
  },
  {
    key: "auth.sms_otp",
    label: "Mobile SMS OTP (MSG91)",
    ...AUTH,
    ...PLANNED,
    specRefs: ["30", "50"],
    gate: "AUTH-SMS-OTP",
    releaseProfiles: [],
    dependencies: ["core.foundation"],
    mapsTo: { authPolicy: "auth_sms" },
    pauseBehavior: "Off: no sends; pending challenges cannot create sessions.",
    nextAction: "Needs MSG91 DLT/template readiness and budget.",
  },
  {
    key: "auth.whatsapp_otp",
    label: "WhatsApp OTP",
    ...AUTH,
    ...PLANNED,
    specRefs: ["50"],
    gate: "AUTH-WHATSAPP-OTP",
    releaseProfiles: [],
    dependencies: ["core.foundation"],
    mapsTo: { authPolicy: "auth_whatsapp_otp" },
    pauseBehavior: "Off.",
    nextAction: "Separate provider and consent design.",
  },
  {
    key: "monetization.settings",
    label: "Monetization settings and policy (all channels off)",
    domain: "monetization",
    ownerRole: "super_admin",
    specRefs: ["51", "52", "53"],
    gate: "MONETIZATION-BASELINE",
    releaseProfiles: ["PUBLIC-INQUIRY", "BANGALORE-REPAIR", "VENDOR-REFERRALS", "STORE-CHECKOUT"],
    dependencies: ["core.foundation"],
    lifecycle: "in_development",
    implementationVersion: "monetization-baseline-1",
    pauseBehavior: "Global pause stops all public monetization; reporting history stays readable.",
    evidence: ["tests/unit/monetization.test.ts", "tests/integration/monetization.test.ts"],
    nextAction: "Keep all channels off; each channel needs its own MONETIZATION-* gate.",
    evaluate: () => ({
      status: "ready",
      reason: "Settings available; every serving channel is off",
    }),
  },
  {
    key: "public.catalogue",
    label: "Public website, locations and catalogue",
    domain: "catalogue",
    ownerRole: "admin",
    specRefs: ["02", "03", "06", "07", "12"],
    gate: "PUBLIC-CATALOGUE",
    releaseProfiles: ["PUBLIC-INQUIRY", "BANGALORE-REPAIR", "STORE-CHECKOUT"],
    dependencies: ["core.foundation"],
    lifecycle: "in_development",
    implementationVersion: "public-catalogue-1",
    pauseBehavior:
      "Unpublish affected records; their public routes return 404 and leave the sitemap and search.",
    evidence: [
      "tests/integration/catalogue.test.ts",
      "tests/integration/catalogue-admin.test.ts",
      "tests/integration/finder.test.ts",
      "tests/e2e/catalogue.spec.ts",
    ],
    nextAction:
      "Publish only verified real coverage, catalogue data and business details (doc 60).",
    evaluate: () => ({ status: "enabled" }),
  },
  {
    key: "repair.intake",
    label: "Repair and quote enquiries",
    domain: "lead",
    ownerRole: "admin",
    specRefs: ["08", "10", "33"],
    gate: "INQUIRY-CRM",
    releaseProfiles: ["PUBLIC-INQUIRY", "BANGALORE-REPAIR"],
    dependencies: ["public.catalogue"],
    lifecycle: "in_development",
    implementationVersion: "inquiry-crm-1",
    pauseBehavior: "Stop new enquiries; existing leads continue in the staff inbox.",
    evidence: ["tests/integration/leads-intake.test.ts", "tests/e2e/enquiry.spec.ts"],
    nextAction:
      "Configure Turnstile keys and approve the service notice text before public launch (doc 60).",
    evaluate: ({ config }) =>
      config.providers.turnstile || config.appEnv === "local" || config.appEnv === "test"
        ? { status: "enabled" }
        : { status: "needs_configuration", reason: "Turnstile widget keys not configured" },
  },
  {
    key: "crm.inbox",
    label: "Staff enquiry inbox and follow-up",
    domain: "crm",
    ownerRole: "admin",
    specRefs: ["09", "10", "17", "33", "34", "35"],
    gate: "INQUIRY-CRM",
    releaseProfiles: ["PUBLIC-INQUIRY", "BANGALORE-REPAIR"],
    dependencies: ["core.foundation"],
    lifecycle: "in_development",
    implementationVersion: "inquiry-crm-1",
    pauseBehavior: "Not pausable while leads are open.",
    evidence: ["tests/integration/leads-crm.test.ts", "tests/e2e/enquiry.spec.ts"],
    nextAction:
      "Grant leads.intake to named intake staff; verify business hours for the SLA clock.",
    evaluate: () => ({ status: "enabled" }),
  },
  {
    key: "repair.workshop",
    label: "Workshop jobs, diagnostics and quotes",
    domain: "repair",
    ownerRole: "admin",
    specRefs: ["08", "09", "57"],
    gate: "WORKSHOP",
    releaseProfiles: ["BANGALORE-REPAIR"],
    dependencies: ["crm.inbox"],
    lifecycle: "in_development",
    implementationVersion: "workshop-1",
    pauseBehavior:
      "Stop new bookings and intake; in-custody assets keep their hold and handover path.",
    evidence: ["tests/integration/workshop-intake.test.ts", "tests/e2e/workshop.spec.ts"],
    nextAction:
      "Slice 1 (booking, intake, custody, holds) built. Next: diagnosis, versioned quotes and approval; then work, QA and handover. Physical intake needs a verified branch and approved operating requirements (doc 60).",
    evaluate: ({ config }) =>
      config.appEnv === "local" || config.appEnv === "test"
        ? { status: "enabled" }
        : {
            status: "needs_configuration",
            reason: "Verify a branch, its service capability and operating requirements (doc 60)",
          },
  },
  {
    key: "support.cases",
    label: "After-sales cases",
    domain: "support",
    ownerRole: "admin",
    ...PLANNED,
    specRefs: ["58"],
    gate: "WORKSHOP",
    releaseProfiles: ["BANGALORE-REPAIR", "STORE-CHECKOUT"],
    dependencies: ["repair.workshop"],
    pauseBehavior: "New cases by staff only; open cases continue.",
    nextAction: "Phase 4.",
  },
  {
    key: "inventory.receiving",
    label: "Supplier receiving and costs",
    domain: "inventory",
    ownerRole: "admin",
    ...PLANNED,
    specRefs: ["59"],
    gate: "PARTS-RECEIVING",
    releaseProfiles: ["BANGALORE-REPAIR", "STORE-CHECKOUT"],
    dependencies: ["core.foundation"],
    pauseBehavior: "Stop new receipts; posted stock unaffected.",
    nextAction: "Phase 4.",
  },
  {
    key: "referrals.vendor",
    label: "Private vendor referrals",
    domain: "vendor",
    ownerRole: "admin",
    ...PLANNED,
    specRefs: ["10", "20"],
    gate: "VENDOR-REFERRALS",
    releaseProfiles: ["VENDOR-REFERRALS"],
    dependencies: ["crm.inbox"],
    mapsTo: { flag: "external_referrals" },
    pauseBehavior:
      "Deny new contact disclosure; previously disclosed data follows the existing handling.",
    nextAction: "Phase 3 + agreements.",
  },
  {
    key: "commerce.checkout",
    label: "Store checkout",
    domain: "commerce",
    ownerRole: "admin",
    ...PLANNED,
    specRefs: ["07"],
    gate: "STORE-CHECKOUT",
    releaseProfiles: ["STORE-CHECKOUT"],
    dependencies: ["public.catalogue", "inventory.receiving", "payments.razorpay"],
    mapsTo: { flag: "checkout" },
    pauseBehavior: "Stop new checkouts; captured-payment reconciliation and refunds continue.",
    nextAction: "Phase 5.",
  },
  {
    key: "payments.razorpay",
    label: "Razorpay payments",
    domain: "commerce",
    ownerRole: "admin",
    ...PLANNED,
    specRefs: ["07", "11"],
    gate: "STORE-CHECKOUT",
    releaseProfiles: ["STORE-CHECKOUT"],
    dependencies: ["core.foundation"],
    mapsTo: { flag: "live_payments" },
    pauseBehavior: "Stop new collections; webhooks and reconciliation continue.",
    nextAction: "Sandbox first, then approval.",
  },
  {
    key: "reports.dashboard",
    label: "Operational dashboard",
    domain: "analytics",
    ownerRole: "admin",
    ...PLANNED,
    specRefs: ["16", "17"],
    gate: "INQUIRY-CRM",
    releaseProfiles: ["PUBLIC-INQUIRY", "BANGALORE-REPAIR"],
    dependencies: ["crm.inbox"],
    pauseBehavior: "Read-only; pausing hides the view.",
    nextAction: "Phase 2.",
  },
  {
    key: "reports.advanced",
    label: "Advanced BI and GA4/GSC sync",
    domain: "analytics",
    ownerRole: "admin",
    ...PLANNED,
    specRefs: ["16", "17", "18", "19", "21"],
    gate: "REPORTS-ADVANCED",
    releaseProfiles: [],
    dependencies: ["reports.dashboard"],
    mapsTo: { flag: "ga4_sync" },
    pauseBehavior: "Stop provider sync; cached data marked stale.",
    nextAction: "After core release.",
  },
  {
    key: "integrations.partner_api",
    label: "Partner REST API and webhooks",
    domain: "integrations",
    ownerRole: "super_admin",
    ...PLANNED,
    specRefs: ["41", "42", "44", "48"],
    gate: "GROWTH-API",
    releaseProfiles: [],
    dependencies: ["crm.inbox"],
    mapsTo: { flag: "partner_api" },
    pauseBehavior: "Reject new calls; revoke grants if needed.",
    nextAction: "Optional after core.",
  },
  {
    key: "integrations.crm.zoho",
    label: "Zoho CRM connector",
    domain: "integrations",
    ownerRole: "super_admin",
    ...PLANNED,
    specRefs: ["40", "47"],
    gate: "GROWTH-CRM",
    releaseProfiles: [],
    dependencies: ["integrations.partner_api"],
    pauseBehavior: "Stop sync; keep cursors.",
    nextAction: "One P1 connector at a time.",
  },
  {
    key: "integrations.mcp.read",
    label: "Read-only MCP",
    domain: "integrations",
    ownerRole: "super_admin",
    ...PLANNED,
    specRefs: ["43", "44"],
    gate: "MCP-READ",
    releaseProfiles: [],
    dependencies: ["integrations.partner_api"],
    mapsTo: { flag: "mcp_read" },
    pauseBehavior: "Reject tool calls.",
    nextAction: "Optional after core.",
  },
  {
    key: "monetization.adsense",
    label: "AdSense editorial units",
    domain: "monetization",
    ownerRole: "super_admin",
    ...PLANNED,
    specRefs: ["51", "52", "53"],
    gate: "MONETIZATION-ADSENSE",
    releaseProfiles: [],
    dependencies: ["monetization.settings", "public.catalogue"],
    pauseBehavior: "Stop serving immediately.",
    nextAction: "Needs publisher approval.",
  },
];

export interface CapabilityView {
  key: string;
  label: string;
  domain: string;
  state: CapabilityState;
  reason: string | null;
  lifecycle: Lifecycle;
  gate: string;
  dependencies: { key: string; state: CapabilityState }[];
  specRefs: string[];
  ownerRole: string;
  pauseBehavior: string;
  evidence: string[];
  nextAction: string;
  mapsTo: string | null;
}

const AVAILABLE: ReadonlySet<CapabilityState> = new Set(["Enabled"]);

/** Compute every capability's state; dependencies are resolved recursively. */
export function computeCapabilities(
  ctx: EvalContext,
  defs: CapabilityDef[] = CAPABILITIES,
): Map<string, CapabilityView> {
  const byKey = new Map(defs.map((d) => [d.key, d]));
  const out = new Map<string, CapabilityView>();
  const visiting = new Set<string>();
  const paused = ctx.config.capabilityPauses;

  const visit = (key: string): CapabilityView => {
    const cached = out.get(key);
    if (cached) return cached;
    const def = byKey.get(key);
    if (!def) throw new Error(`Unknown capability dependency: ${key}`);
    if (visiting.has(key)) throw new Error(`Capability dependency cycle at ${key}`);
    visiting.add(key);
    const deps = def.dependencies.map((d) => ({ key: d, state: visit(d).state }));
    visiting.delete(key);

    let state: CapabilityState;
    let reason: string | null = null;
    if (def.lifecycle === "deprecated") {
      state = "Deprecated";
    } else if (def.lifecycle === "planned" || !def.evaluate) {
      state = "Planned";
      reason = "Specified; implementation not complete";
    } else if (paused.has(def.key)) {
      state = "Paused";
      reason = "Paused by environment operator stop";
    } else if (deps.some((d) => !AVAILABLE.has(d.state))) {
      state = "Blocked";
      reason = `Waiting for: ${deps
        .filter((d) => !AVAILABLE.has(d.state))
        .map((d) => d.key)
        .join(", ")}`;
    } else {
      const r = def.evaluate(ctx);
      if (r.status === "enabled") state = "Enabled";
      else if (r.status === "ready") {
        state = "Ready";
        reason = r.reason;
      } else {
        state = "Needs configuration";
        reason = r.reason;
      }
    }
    const view: CapabilityView = {
      key: def.key,
      label: def.label,
      domain: def.domain,
      state,
      reason,
      lifecycle: def.lifecycle,
      gate: def.gate,
      dependencies: deps,
      specRefs: def.specRefs,
      ownerRole: def.ownerRole,
      pauseBehavior: def.pauseBehavior,
      evidence: def.evidence,
      nextAction: def.nextAction,
      mapsTo: def.mapsTo
        ? "flag" in def.mapsTo
          ? `env flag ${def.mapsTo.flag}`
          : `auth policy ${def.mapsTo.authPolicy}`
        : null,
    };
    out.set(key, view);
    return view;
  };
  for (const def of defs) visit(def.key);
  return out;
}

/** Pause keys that match no capability (shown as a configuration warning). */
export function unknownPauseKeys(ctx: EvalContext): string[] {
  const keys = new Set(CAPABILITIES.map((c) => c.key));
  return [...ctx.config.capabilityPauses].filter((k) => !keys.has(k));
}

export class CapabilityUnavailableError extends Error {
  constructor(
    readonly key: string,
    readonly state: CapabilityState,
  ) {
    super(`Capability ${key} is ${state}`);
    this.name = "CapabilityUnavailableError";
  }
}

/** Authoritative check at the mutation point: throws unless Enabled. */
export function assertCapability(ctx: EvalContext, key: string): void {
  const view = computeCapabilities(ctx).get(key);
  if (!view) throw new CapabilityUnavailableError(key, "Planned");
  if (view.state !== "Enabled") throw new CapabilityUnavailableError(key, view.state);
}
