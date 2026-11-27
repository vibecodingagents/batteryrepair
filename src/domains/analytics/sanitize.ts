/**
 * Sanitizers for anything that might reach an analytics provider (doc 18).
 * Strip query strings/fragments, map dynamic segments to templates and reduce
 * referrers to allowlisted origins. Raw user input never passes through.
 */
const ALLOWED_CAMPAIGN_KEYS = ["utm_source", "utm_medium", "utm_campaign"] as const;
const CAMPAIGN_VALUE = /^[a-z0-9_-]{1,40}$/;

export function sanitizePagePath(template: string): string {
  // Only route templates (e.g. "/[state]/[city]") are sent, never concrete URLs.
  return template.split(/[?#]/)[0]!.slice(0, 120);
}

export function sanitizeCampaign(
  search: string,
): Partial<Record<(typeof ALLOWED_CAMPAIGN_KEYS)[number], string>> {
  const params = new URLSearchParams(search);
  const out: Partial<Record<(typeof ALLOWED_CAMPAIGN_KEYS)[number], string>> = {};
  for (const key of ALLOWED_CAMPAIGN_KEYS) {
    const v = params.get(key)?.toLowerCase();
    if (v && CAMPAIGN_VALUE.test(v)) out[key] = v;
  }
  return out;
}

const REFERRER_ALLOWLIST = new Set([
  "www.google.com",
  "www.bing.com",
  "duckduckgo.com",
  "batteryrepair.in",
  "www.batteryrepair.in",
]);

export function sanitizeReferrer(referrer: string): string | undefined {
  try {
    const url = new URL(referrer);
    return REFERRER_ALLOWLIST.has(url.hostname) ? url.hostname : "other";
  } catch {
    return undefined;
  }
}

export function resultCountBucket(count: number): "0" | "1-5" | "6-20" | "21+" {
  if (count <= 0) return "0";
  if (count <= 5) return "1-5";
  if (count <= 20) return "6-20";
  return "21+";
}

/** Small-cell suppression for narrow demand breakdowns (doc 16, threshold < 5). */
export function suppressSmallCells<T extends { count: number | null }>(
  rows: T[],
  threshold = 5,
): T[] {
  return rows.map((r) =>
    r.count !== null && r.count > 0 && r.count < threshold ? { ...r, count: null } : r,
  );
}
