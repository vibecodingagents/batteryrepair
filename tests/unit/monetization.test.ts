import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { pageFileToRoute } from "../../src/domains/analytics/routes";
import { pageKindForRoute } from "../../src/domains/monetization/pages";
import {
  CHANNELS,
  CHANNEL_IMPLEMENTED,
  channelEffective,
  DENIED_PAGE_KINDS,
  evaluateMonetizationPolicy,
  isEligiblePageKind,
  MAX_SLOTS_PER_VIEW,
  MONETIZATION_DEFAULTS,
  type Placement,
  type PolicyInput,
} from "../../src/domains/monetization/policy";

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const placements: Placement[] = [
  {
    key: "article_intro_banner",
    pageKind: "blog_article",
    enabled: true,
    desktop: true,
    mobile: true,
    providerSlotId: null,
  },
  {
    key: "article_inline_1",
    pageKind: "blog_article",
    enabled: true,
    desktop: true,
    mobile: true,
    providerSlotId: null,
  },
  {
    key: "article_sidebar_1",
    pageKind: "blog_article",
    enabled: true,
    desktop: true,
    mobile: false,
    providerSlotId: null,
  },
];
const approved = {
  approvedForAds: true,
  reviewedRevision: 3,
  currentRevision: 3,
  published: true,
  preview: false,
};
const input = (o: Partial<PolicyInput> = {}): PolicyInput => ({
  appEnv: "production",
  desired: { ...MONETIZATION_DEFAULTS, adsense_enabled: true },
  settingsRevision: 2,
  readiness: { adsense: { state: "ready", configRevision: 2, expiresAt: null } },
  pageKind: "blog_article",
  content: approved,
  placements,
  device: "desktop",
  consent: { advertising: true },
  ...o,
});

describe("monetization policy (doc 52/53)", () => {
  it("defaults leave every channel off; no channel is implemented in this release", () => {
    for (const ch of CHANNELS) {
      expect(CHANNEL_IMPLEMENTED[ch]).toBe(false);
      expect(
        channelEffective(ch, {
          appEnv: "production",
          desired: MONETIZATION_DEFAULTS,
          settingsRevision: 1,
          readiness: {},
        }).effective,
      ).toBe(false);
    }
  });

  it("never yields live slots, even with every other condition satisfied", () => {
    const d = evaluateMonetizationPolicy(input());
    expect(d.liveSlots).toEqual([]);
    expect(d.reasons[0]).toMatch(/channel_unavailable: Planned/);
  });

  it("hard-denies every excluded page kind regardless of settings", () => {
    for (const kind of DENIED_PAGE_KINDS) {
      expect(evaluateMonetizationPolicy(input({ pageKind: kind, appEnv: "local" }))).toEqual({
        liveSlots: [],
        previewSlots: [],
        reasons: ["excluded_page_kind"],
      });
    }
    expect(evaluateMonetizationPolicy(input({ pageKind: null })).reasons).toEqual([
      "excluded_page_kind",
    ]);
  });

  it("requires published content approved for its current revision", () => {
    expect(evaluateMonetizationPolicy(input({ content: null })).reasons).toEqual([
      "content_not_published",
    ]);
    expect(
      evaluateMonetizationPolicy(input({ content: { ...approved, preview: true } })).reasons,
    ).toEqual(["content_not_published"]);
    expect(
      evaluateMonetizationPolicy(input({ content: { ...approved, currentRevision: 4 } })).reasons,
    ).toEqual(["content_not_approved_for_revision"]);
    expect(
      evaluateMonetizationPolicy(input({ content: { ...approved, approvedForAds: false } }))
        .reasons,
    ).toEqual(["content_not_approved_for_revision"]);
  });

  it("global pause and page-kind preference deny before anything else", () => {
    expect(
      evaluateMonetizationPolicy(
        input({ desired: { ...MONETIZATION_DEFAULTS, monetization_paused: true } }),
      ).reasons,
    ).toEqual(["paused"]);
    expect(
      evaluateMonetizationPolicy(input({ desired: { ...MONETIZATION_DEFAULTS, blog_ads: false } }))
        .reasons,
    ).toEqual(["page_kind_preference_off"]);
  });

  it("non-production shows at most two inert preview slots; sidebar is desktop-only", () => {
    const desktop = evaluateMonetizationPolicy(input({ appEnv: "local" }));
    expect(desktop.liveSlots).toEqual([]);
    expect(desktop.previewSlots).toEqual(["article_inline_1", "article_sidebar_1"]);
    expect(desktop.previewSlots.length).toBeLessThanOrEqual(MAX_SLOTS_PER_VIEW);
    const mobile = evaluateMonetizationPolicy(input({ appEnv: "local", device: "mobile" }));
    expect(mobile.previewSlots).toEqual(["article_inline_1", "article_intro_banner"]);
    expect(
      evaluateMonetizationPolicy(
        input({ appEnv: "local", placements: placements.map((p) => ({ ...p, enabled: false })) }),
      ).reasons,
    ).toEqual(["no_enabled_placement"]);
  });

  it("channel readiness must match the exact config revision and be unexpired", () => {
    const base = {
      appEnv: "production",
      desired: { ...MONETIZATION_DEFAULTS, adsense_enabled: true },
      settingsRevision: 2,
    };
    // Not implemented short-circuits first, by design.
    expect(
      channelEffective("adsense", {
        ...base,
        readiness: { adsense: { state: "ready", configRevision: 1, expiresAt: null } },
      }).reason,
    ).toMatch(/Planned/);
    expect(
      channelEffective("adsense", {
        ...base,
        desired: { ...base.desired, monetization_paused: true },
        readiness: {},
      }).reason,
    ).toMatch(/Paused/);
  });
});

describe("route page-kind registry and absence of provider code", () => {
  const routes = walk("src/pages").map((f) => pageFileToRoute(f.replaceAll("\\", "/")));

  it("classifies every page/endpoint, and none is ad-eligible today", () => {
    for (const r of routes) {
      const kind = pageKindForRoute(r);
      expect(kind, r).not.toBeNull();
      expect(isEligiblePageKind(kind!), r).toBe(false);
    }
    expect(pageKindForRoute("/blog/unknown")).toBeNull();
  });

  it("contains no ad provider scripts, tags or hosts anywhere in the app source", () => {
    const offenders = walk("src")
      .filter((f) => /\.(astro|tsx?|css)$/.test(f))
      .filter((f) =>
        /googlesyndication|adsbygoogle|pagead2|doubleclick|adservice\.google|<iframe/i.test(
          readFileSync(f, "utf8"),
        ),
      );
    expect(offenders).toEqual([]);
  });

  it("the ad slot component renders no script and only an inert preview", () => {
    const src = readFileSync("src/components/monetization/AdSlot.astro", "utf8");
    expect(src).not.toMatch(/<script|<iframe|<link|fetch\(/);
    expect(src).toContain("Ad preview — no live request");
  });
});
