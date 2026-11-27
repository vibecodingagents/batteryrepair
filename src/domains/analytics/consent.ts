/**
 * Optional analytics/advertising consent model (docs 14, 18). Defaults are all
 * denied. Consent is purpose-scoped and versioned, independent of referral or
 * service consent, and never required for repair intake.
 */
export const CONSENT_VERSION = "2026-11-draft-1";
export const CONSENT_COOKIE = "br_consent";

export interface ConsentState {
  version: string;
  analytics: boolean;
  advertising: boolean;
}

export const DEFAULT_CONSENT: ConsentState = {
  version: CONSENT_VERSION,
  analytics: false,
  advertising: false,
};

/** Google consent-mode defaults: everything denied until explicit opt-in. */
export function googleConsentDefaults() {
  return {
    analytics_storage: "denied",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
  } as const;
}

export function parseConsentCookie(value: string | undefined): ConsentState {
  if (!value || value.length > 64) return DEFAULT_CONSENT;
  const m = /^v=([a-z0-9-]{1,32})\|a=([01])\|ad=([01])$/.exec(value);
  if (!m || m[1] !== CONSENT_VERSION) return DEFAULT_CONSENT; // stale version → re-ask
  return { version: CONSENT_VERSION, analytics: m[2] === "1", advertising: m[3] === "1" };
}

export function serializeConsent(state: Omit<ConsentState, "version">): string {
  return `v=${CONSENT_VERSION}|a=${state.analytics ? 1 : 0}|ad=${state.advertising ? 1 : 0}`;
}

/**
 * Third-party tags may load only when: the route is public & tracked, the
 * feature flag is on, a container ID is configured, and analytics consent is
 * granted. Any missing condition → no tag (fail closed).
 */
export function mayLoadThirdPartyAnalytics(input: {
  routeTracked: boolean;
  privateRoute: boolean;
  flagEnabled: boolean;
  containerId: string | undefined;
  consent: ConsentState;
}): boolean {
  return (
    input.routeTracked &&
    !input.privateRoute &&
    input.flagEnabled &&
    !!input.containerId &&
    input.consent.analytics
  );
}
