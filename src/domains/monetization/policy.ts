import { z } from "zod";

/**
 * Doc 52 monetization policy. DESIRED intent is stored; EFFECTIVE serving is
 * computed here with the most restrictive rule winning. In this release no
 * channel is implemented, so live serving is impossible by construction;
 * non-production eligible templates may show inert preview boxes only.
 */
export const MONETIZATION_KEYS = [
  "monetization_paused",
  "adsense_enabled",
  "blog_ads",
  "vehicle_info_ads",
  "battery_guide_ads",
  "top_banner",
  "sidebar_banner",
  "in_article_ads",
  "mobile_anchor_ads",
  "vignette_ads",
  "auto_ads",
  "direct_sponsors_enabled",
  "affiliate_enabled",
  "adsense_reporting_enabled",
] as const;
export type MonetizationKey = (typeof MONETIZATION_KEYS)[number];

export const monetizationFlagsSchema = z.strictObject(
  Object.fromEntries(MONETIZATION_KEYS.map((k) => [k, z.boolean()])) as Record<
    MonetizationKey,
    z.ZodBoolean
  >,
);
export type MonetizationFlags = z.infer<typeof monetizationFlagsSchema>;

export const MONETIZATION_DEFAULTS: MonetizationFlags = {
  monetization_paused: false,
  adsense_enabled: false,
  blog_ads: true,
  vehicle_info_ads: true,
  battery_guide_ads: true,
  top_banner: true,
  sidebar_banner: true,
  in_article_ads: true,
  mobile_anchor_ads: false,
  vignette_ads: false,
  auto_ads: false,
  direct_sponsors_enabled: false,
  affiliate_enabled: false,
  adsense_reporting_enabled: false,
};

/** Preferences an editor/security admin may change through PATCH. */
export const PREFERENCE_KEYS: ReadonlySet<MonetizationKey> = new Set([
  "blog_ads",
  "vehicle_info_ads",
  "battery_guide_ads",
  "top_banner",
  "sidebar_banner",
  "in_article_ads",
]);
/** Deferred formats: cannot be turned on in this release (separate review). */
export const DEFERRED_KEYS: ReadonlySet<MonetizationKey> = new Set([
  "mobile_anchor_ads",
  "vignette_ads",
  "auto_ads",
]);

export const CHANNELS = ["adsense", "sponsors", "affiliates", "adsense_reporting"] as const;
export type Channel = (typeof CHANNELS)[number];
export const CHANNEL_FLAG: Record<Channel, MonetizationKey> = {
  adsense: "adsense_enabled",
  sponsors: "direct_sponsors_enabled",
  affiliates: "affiliate_enabled",
  adsense_reporting: "adsense_reporting_enabled",
};
/** No serving/reporting adapter exists yet (MONETIZATION-* gates are Planned). */
export const CHANNEL_IMPLEMENTED: Record<Channel, boolean> = {
  adsense: false,
  sponsors: false,
  affiliates: false,
  adsense_reporting: false,
};

// ---- Page kinds (doc 53) ---------------------------------------------------
export const ELIGIBLE_PAGE_KINDS = [
  "blog_article",
  "battery_guide",
  "editorial_news",
  "vehicle_info_article",
] as const;
export const DENIED_PAGE_KINDS = [
  "home",
  "service",
  "booking",
  "location",
  "catalogue",
  "product",
  "finder",
  "search",
  "commerce",
  "tracking",
  "auth",
  "private_portal",
  "developer",
  "legal_contact",
  "error",
  "api",
  "machine",
] as const;
export type EligiblePageKind = (typeof ELIGIBLE_PAGE_KINDS)[number];
export type PageKind = EligiblePageKind | (typeof DENIED_PAGE_KINDS)[number];

const KIND_PREFERENCE: Record<EligiblePageKind, MonetizationKey> = {
  blog_article: "blog_ads",
  battery_guide: "battery_guide_ads",
  editorial_news: "blog_ads",
  vehicle_info_article: "vehicle_info_ads",
};

export function isEligiblePageKind(kind: string): kind is EligiblePageKind {
  return (ELIGIBLE_PAGE_KINDS as readonly string[]).includes(kind);
}

// ---- Placements (doc 53) ---------------------------------------------------
export interface Placement {
  key: "article_intro_banner" | "article_inline_1" | "article_sidebar_1";
  pageKind: EligiblePageKind;
  enabled: boolean;
  desktop: boolean;
  mobile: boolean;
  providerSlotId: string | null;
}
const PLACEMENT_PREFERENCE: Record<Placement["key"], MonetizationKey> = {
  article_intro_banner: "top_banner",
  article_inline_1: "in_article_ads",
  article_sidebar_1: "sidebar_banner",
};
/** Conservative internal cap (doc 53): at most two ad slots per article view. */
export const MAX_SLOTS_PER_VIEW = 2;
const SLOT_PRIORITY: Placement["key"][] = [
  "article_inline_1",
  "article_sidebar_1",
  "article_intro_banner",
];

export interface ChannelReadiness {
  state: "unconfigured" | "pending" | "ready" | "blocked" | "revoked";
  configRevision: number;
  expiresAt: number | null;
}

export interface PolicyInput {
  appEnv: string;
  desired: MonetizationFlags;
  settingsRevision: number;
  readiness: Partial<Record<Channel, ChannelReadiness>>;
  pageKind: PageKind | null;
  content: {
    approvedForAds: boolean;
    reviewedRevision: number;
    currentRevision: number;
    published: boolean;
    preview: boolean;
  } | null;
  placements: Placement[];
  device: "desktop" | "mobile";
  consent: { advertising: boolean };
  now?: number;
}

export interface PolicyDecision {
  /** Live provider serving permitted for these slots (always empty in this release). */
  liveSlots: Placement["key"][];
  /** Non-production inert boxes: "Ad preview — no live request". */
  previewSlots: Placement["key"][];
  reasons: string[];
}

export function channelEffective(
  channel: Channel,
  input: Pick<PolicyInput, "appEnv" | "desired" | "settingsRevision" | "readiness" | "now">,
): { effective: boolean; reason: string | null } {
  const now = input.now ?? Date.now();
  if (input.desired.monetization_paused)
    return { effective: false, reason: "Paused (global emergency pause)" };
  if (!input.desired[CHANNEL_FLAG[channel]]) return { effective: false, reason: "Off" };
  if (!CHANNEL_IMPLEMENTED[channel])
    return { effective: false, reason: "Planned: not implemented in this release" };
  if (input.appEnv !== "production")
    return { effective: false, reason: "Live serving only in approved production" };
  const r = input.readiness[channel];
  if (!r || r.state !== "ready")
    return { effective: false, reason: "Provider readiness not approved" };
  if (r.configRevision !== input.settingsRevision)
    return { effective: false, reason: "Readiness is for an older configuration" };
  if (r.expiresAt !== null && r.expiresAt <= now)
    return { effective: false, reason: "Readiness approval expired" };
  return { effective: true, reason: null };
}

export function evaluateMonetizationPolicy(input: PolicyInput): PolicyDecision {
  const deny = (reason: string): PolicyDecision => ({
    liveSlots: [],
    previewSlots: [],
    reasons: [reason],
  });
  if (!input.pageKind || !isEligiblePageKind(input.pageKind)) return deny("excluded_page_kind");
  if (input.desired.monetization_paused) return deny("paused");
  if (!input.desired[KIND_PREFERENCE[input.pageKind]]) return deny("page_kind_preference_off");
  const c = input.content;
  if (!c || !c.published || c.preview) return deny("content_not_published");
  if (!c.approvedForAds || c.reviewedRevision !== c.currentRevision)
    return deny("content_not_approved_for_revision");

  const candidates = SLOT_PRIORITY.map((k) => input.placements.find((p) => p.key === k))
    .filter((p): p is Placement => !!p)
    .filter(
      (p) =>
        p.enabled && p.pageKind === input.pageKind && input.desired[PLACEMENT_PREFERENCE[p.key]],
    )
    .filter((p) => (input.device === "desktop" ? p.desktop : p.mobile))
    .slice(0, MAX_SLOTS_PER_VIEW)
    .map((p) => p.key);
  if (candidates.length === 0) return deny("no_enabled_placement");

  if (input.appEnv !== "production") {
    // Inert placeholders only; never a provider request outside production.
    return { liveSlots: [], previewSlots: candidates, reasons: ["preview_only"] };
  }
  const adsense = channelEffective("adsense", input);
  if (!adsense.effective) return deny(`channel_unavailable: ${adsense.reason}`);
  if (!input.consent.advertising) return deny("advertising_consent_missing");
  return { liveSlots: candidates, previewSlots: [], reasons: [] };
}
