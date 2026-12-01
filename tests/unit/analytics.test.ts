import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { budgetAllows, DEFAULT_BUDGETS, usageAlertLevel } from "../../src/domains/analytics/budget";
import {
  DEFAULT_CONSENT,
  mayLoadThirdPartyAnalytics,
  parseConsentCookie,
  serializeConsent,
  googleConsentDefaults,
} from "../../src/domains/analytics/consent";
import { EVENT_REGISTRY, validateClientEvent } from "../../src/domains/analytics/events";
import { UnconfiguredProvider } from "../../src/domains/analytics/providers";
import { pageFileToRoute, ROUTE_REGISTRY } from "../../src/domains/analytics/routes";
import {
  resultCountBucket,
  sanitizeCampaign,
  sanitizePagePath,
  sanitizeReferrer,
  suppressSmallCells,
} from "../../src/domains/analytics/sanitize";
import { isPrivatePath } from "../../src/lib/security/paths";
import synthetic from "../fixtures/analytics-synthetic-report.json";

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

describe("route tracking registry", () => {
  const routes = walk("src/pages").map((f) => pageFileToRoute(f.replaceAll("\\", "/")));

  it("covers every page/endpoint with an explicit tracking decision", () => {
    const missing = routes.filter((r) => !(r in ROUTE_REGISTRY));
    expect(missing).toEqual([]);
  });

  it("never marks a private route as tracked", () => {
    for (const [route, t] of Object.entries(ROUTE_REGISTRY)) {
      if (isPrivatePath(route)) expect(t.kind).toBe("excluded");
    }
  });

  it("has no stale registry entries", () => {
    expect(Object.keys(ROUTE_REGISTRY).filter((r) => !routes.includes(r))).toEqual([]);
  });
});

describe("event registry", () => {
  it("accepts allowlisted payloads and rejects unknown keys (no property bags)", () => {
    expect(
      validateClientEvent("search", {
        search_term: "other",
        search_type: "battery",
        result_count_bucket: "0",
      }).ok,
    ).toBe(true);
    expect(
      validateClientEvent("search", {
        search_term: "other",
        search_type: "battery",
        result_count_bucket: "0",
        email: "a@b.co",
      }),
    ).toEqual({ ok: false, error: "invalid_payload" });
  });

  it("rejects raw user text in search_term", () => {
    expect(
      validateClientEvent("search", {
        search_term: "my phone 9876543210",
        search_type: "all",
        result_count_bucket: "0",
      }).ok,
    ).toBe(false);
  });

  it("refuses browser-submitted server-confirmed or internal events", () => {
    expect(validateClientEvent("generate_lead", { lead_kind: "repair" })).toEqual({
      ok: false,
      error: "server_only_event",
    });
    expect(validateClientEvent("lead_qualified", { lead_kind: "repair" })).toEqual({
      ok: false,
      error: "server_only_event",
    });
    expect(validateClientEvent("made_up", {})).toEqual({ ok: false, error: "unknown_event" });
  });

  it("uses snake_case names", () => {
    for (const name of Object.keys(EVENT_REGISTRY)) expect(name).toMatch(/^[a-z]+(_[a-z]+)*$/);
  });
});

describe("consent", () => {
  it("defaults to denied for every Google consent signal", () => {
    expect(Object.values(googleConsentDefaults()).every((v) => v === "denied")).toBe(true);
    expect(parseConsentCookie(undefined)).toEqual(DEFAULT_CONSENT);
  });

  it("round-trips and re-asks on stale versions or tampering", () => {
    const v = serializeConsent({ analytics: true, advertising: false });
    expect(parseConsentCookie(v).analytics).toBe(true);
    expect(parseConsentCookie(v.replace(/v=[^|]+/, "v=old"))).toEqual(DEFAULT_CONSENT);
    expect(parseConsentCookie("v=x|a=1|ad=1;evil")).toEqual(DEFAULT_CONSENT);
  });

  it("loads third-party tags only when every condition holds", () => {
    const ok = {
      routeTracked: true,
      privateRoute: false,
      flagEnabled: true,
      containerId: "GTM-ABC123",
      consent: { ...DEFAULT_CONSENT, analytics: true },
    };
    expect(mayLoadThirdPartyAnalytics(ok)).toBe(true);
    expect(mayLoadThirdPartyAnalytics({ ...ok, privateRoute: true })).toBe(false);
    expect(mayLoadThirdPartyAnalytics({ ...ok, flagEnabled: false })).toBe(false);
    expect(mayLoadThirdPartyAnalytics({ ...ok, containerId: undefined })).toBe(false);
    expect(mayLoadThirdPartyAnalytics({ ...ok, consent: DEFAULT_CONSENT })).toBe(false);
  });
});

describe("sanitizers and guards", () => {
  it("strips queries/fragments and keeps only valid campaign keys", () => {
    expect(sanitizePagePath("/[state]/[city]?phone=1#x")).toBe("/[state]/[city]");
    expect(sanitizeCampaign("?utm_source=Google&utm_campaign=a@b.co&gclid=123&email=x")).toEqual({
      utm_source: "google",
    });
  });

  it("reduces referrers to allowlisted hostnames", () => {
    expect(sanitizeReferrer("https://www.google.com/search?q=private")).toBe("www.google.com");
    expect(sanitizeReferrer("https://someone.example/path?token=1")).toBe("other");
    expect(sanitizeReferrer("not a url")).toBeUndefined();
  });

  it("buckets counts and suppresses small cells as unknown, not zero", () => {
    expect([0, 3, 10, 50].map(resultCountBucket)).toEqual(["0", "1-5", "6-20", "21+"]);
    expect(suppressSmallCells([{ count: 0 }, { count: 3 }, { count: 7 }, { count: null }])).toEqual(
      [{ count: 0 }, { count: null }, { count: 7 }, { count: null }],
    );
  });

  it("denies provider budgets until approved and alerts at 50/75/90%", () => {
    const ga4 = DEFAULT_BUDGETS.find((b) => b.key === "ga4.reports");
    expect(budgetAllows(ga4, 0)).toBe(false);
    expect(budgetAllows(undefined, 0)).toBe(false);
    expect([10, 50, 80, 95, 120].map((u) => usageAlertLevel(u, 100))).toEqual([0, 50, 75, 90, 100]);
  });

  it("unconfigured providers report unconfigured with null data (never zeros)", async () => {
    const env = await new UnconfiguredProvider("ga4").fetchReport("website.overview", {
      start: "2026-10-28",
      end: "2026-11-26",
    });
    expect(env.status).toBe("unconfigured");
    expect(env.data).toBeNull();
  });

  it("synthetic report fixture is labelled demo and uses null for unknowns", () => {
    expect(synthetic.isDemo).toBe(true);
    expect(synthetic.label).toMatch(/SYNTHETIC/);
    expect(
      synthetic.reports.some(
        (r: { status: string; data: unknown }) => r.status === "unconfigured" && r.data === null,
      ),
    ).toBe(true);
  });
});

describe("tracked routes use registered page groups", () => {
  it("every tracked pageGroup is a valid page_view page_group", () => {
    for (const [route, t] of Object.entries(ROUTE_REGISTRY)) {
      if (t.kind !== "tracked") continue;
      const ok = validateClientEvent("page_view", {
        page_group: t.pageGroup,
        page_template: route.replace(/\[/g, "[").replace(/\]/g, "]"),
      });
      expect(ok.ok, route).toBe(true);
    }
  });
});

describe("browser client allowlist stays in sync with the server registry", () => {
  it("client events = registry events that browsers may send", async () => {
    const { CLIENT_EVENTS } = await import("../../src/components/analytics/client");
    const browserAllowed = Object.entries(EVENT_REGISTRY)
      .filter(
        ([, d]) =>
          d.destination !== "internal_only" && !("serverConfirmed" in d && d.serverConfirmed),
      )
      .map(([k]) => k)
      .sort();
    expect([...CLIENT_EVENTS].sort()).toEqual(browserAllowed);
  });
});

describe("analytics overview helpers", () => {
  it("computes the last 30 completed IST days", async () => {
    const { lastCompletedIstDays } = await import("../../src/domains/analytics/overview");
    // 2026-12-01 03:00 IST = 2026-11-30 21:30 UTC
    const i = lastCompletedIstDays(30, Date.UTC(2026, 10, 30, 21, 30));
    expect(i.end).toBe("2026-11-30");
    expect(i.start).toBe("2026-11-01");
    expect(i.endMs - i.startMs).toBe(30 * 86400000);
  });
});
