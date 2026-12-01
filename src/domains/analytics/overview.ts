import type { ServerConfig } from "../../lib/env";
import { suppressSmallCells } from "./sanitize";

/**
 * /admin/analytics overview data (doc 16). Every widget states its source,
 * timezone, interval and status. Missing or unconfigured data is never shown
 * as zero; only observed zeros are zero. Small cells (<5) are suppressed.
 */
export type WidgetStatus = "ready" | "no_data" | "unconfigured" | "unavailable" | "stale" | "error";

export interface Interval {
  start: string; // YYYY-MM-DD (IST)
  end: string;
  startMs: number;
  endMs: number;
}

const IST_OFFSET_MS = 5.5 * 3600_000;

/** Last N completed IST days (doc 16 default 30). */
export function lastCompletedIstDays(days = 30, now = Date.now()): Interval {
  const istNow = new Date(now + IST_OFFSET_MS);
  const todayIstMidnightUtc =
    Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate()) - IST_OFFSET_MS;
  const endMs = todayIstMidnightUtc; // exclusive: start of today IST
  const startMs = endMs - days * 86400_000;
  const fmt = (ms: number) => new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 10);
  return { start: fmt(startMs), end: fmt(endMs - 1), startMs, endMs };
}

export interface IntegrationStatus {
  provider: string;
  status: WidgetStatus;
  detail: string;
}

export function integrationStatuses(config: ServerConfig): IntegrationStatus[] {
  return [
    {
      provider: "Google Tag Manager / GA4 collection",
      status: config.flags.third_party_analytics && config.publicGtmId ? "ready" : "unconfigured",
      detail:
        config.flags.third_party_analytics && config.publicGtmId
          ? "Container configured; loads only on public pages after consent."
          : "Needs an approved GTM container ID and the third_party_analytics flag (off).",
    },
    {
      provider: "GA4 reporting (Data API)",
      status: "unconfigured",
      detail:
        "Needs GA4 property ID, a read-only service credential and the ga4_sync flag (REPORTS-ADVANCED).",
    },
    {
      provider: "Google Search Console",
      status: "unconfigured",
      detail: "Verify the domain in Search Console first; API sync is REPORTS-ADVANCED.",
    },
    {
      provider: "First-party consented events",
      status: config.flags.first_party_analytics ? "ready" : "unconfigured",
      detail: config.flags.first_party_analytics
        ? "Collecting from visitors who accepted analytics."
        : "first_party_analytics flag is off.",
    },
    {
      provider: "Microsoft Clarity / Google Ads",
      status: "unconfigured",
      detail: "Optional; disabled pending separate approval.",
    },
  ];
}

export interface CountRow {
  label: string;
  count: number | null;
}

export async function firstPartySummary(db: D1Database, config: ServerConfig, interval: Interval) {
  if (!config.flags.first_party_analytics)
    return {
      status: "unconfigured" as WidgetStatus,
      events: [] as CountRow[],
      sessions: null as number | null,
      pageGroups: [] as CountRow[],
    };
  const demo = config.appEnv === "production" ? 0 : 1;
  const [events, sessions, groups] = await db.batch([
    db
      .prepare(
        "SELECT event_name AS label, count(*) AS count FROM analytics_events WHERE occurred_at >= ?1 AND occurred_at < ?2 AND (is_demo = 0 OR ?3 = 1) GROUP BY event_name ORDER BY count DESC LIMIT 30",
      )
      .bind(interval.startMs, interval.endMs, demo),
    db
      .prepare(
        "SELECT count(DISTINCT session_key) AS n FROM analytics_events WHERE occurred_at >= ?1 AND occurred_at < ?2 AND session_key IS NOT NULL AND (is_demo = 0 OR ?3 = 1)",
      )
      .bind(interval.startMs, interval.endMs, demo),
    db
      .prepare(
        "SELECT route_group AS label, count(*) AS count FROM analytics_events WHERE event_name = 'page_view' AND occurred_at >= ?1 AND occurred_at < ?2 AND (is_demo = 0 OR ?3 = 1) GROUP BY route_group ORDER BY count DESC LIMIT 30",
      )
      .bind(interval.startMs, interval.endMs, demo),
  ]);
  const ev = (events?.results ?? []) as CountRow[];
  const n = ((sessions?.results ?? [])[0] as { n: number } | undefined)?.n ?? 0;
  return {
    status: (ev.length === 0 ? "no_data" : "ready") as WidgetStatus,
    events: suppressSmallCells(ev),
    sessions: n > 0 && n < 5 ? null : n,
    pageGroups: suppressSmallCells((groups?.results ?? []) as CountRow[]),
  };
}

/** Doc 16 panels and whether their source module exists yet. */
export const PANELS: {
  key: string;
  title: string;
  source: string;
  status: WidgetStatus;
  reason: string;
}[] = [
  {
    key: "overview",
    title: "Overview (leads, sales, repairs)",
    source: "D1",
    status: "unavailable",
    reason:
      "Lead, order and repair modules are not released yet (INQUIRY-CRM, WORKSHOP, STORE-CHECKOUT).",
  },
  {
    key: "website",
    title: "Website traffic",
    source: "GA4",
    status: "unconfigured",
    reason: "GA4 not configured.",
  },
  {
    key: "journeys",
    title: "Journeys and funnels",
    source: "Consented events + D1",
    status: "unavailable",
    reason: "Needs enquiry/booking outcomes (INQUIRY-CRM).",
  },
  {
    key: "search",
    title: "Search and finder demand",
    source: "First-party events",
    status: "ready",
    reason: "Consented first-party events only.",
  },
  {
    key: "locations",
    title: "Service demand by location",
    source: "D1",
    status: "unavailable",
    reason: "Needs enquiries (INQUIRY-CRM).",
  },
  {
    key: "products",
    title: "Products and sales",
    source: "GA4 + D1",
    status: "unavailable",
    reason: "Store checkout not released.",
  },
  {
    key: "inventory",
    title: "Inventory",
    source: "D1",
    status: "unavailable",
    reason: "Receiving/inventory not released (PARTS-RECEIVING).",
  },
  {
    key: "repairs",
    title: "Repairs",
    source: "D1",
    status: "unavailable",
    reason: "Workshop not released (WORKSHOP).",
  },
  {
    key: "leads",
    title: "Leads and SLA",
    source: "D1",
    status: "unavailable",
    reason: "INQUIRY-CRM not released.",
  },
  {
    key: "vendors",
    title: "Vendors",
    source: "D1",
    status: "unavailable",
    reason: "VENDOR-REFERRALS not released.",
  },
  {
    key: "finance",
    title: "Finance",
    source: "D1",
    status: "unavailable",
    reason: "No invoices or payments yet.",
  },
  {
    key: "seo",
    title: "SEO",
    source: "Search Console",
    status: "unconfigured",
    reason: "Search Console not configured.",
  },
  {
    key: "marketing",
    title: "Marketing attribution",
    source: "GA4 + D1",
    status: "unconfigured",
    reason: "GA4 and enquiries needed.",
  },
];
