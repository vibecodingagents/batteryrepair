/**
 * Reporting provider interfaces (docs 16, 18, 19, 21). Every provider starts
 * `unconfigured`; no credentials are assumed. Missing data is never zero.
 */
export type ProviderKey = "ga4" | "gsc" | "google_ads" | "clarity" | "internal";
export type ReportStatus = "ready" | "no_data" | "stale" | "unconfigured" | "error";

export interface ReportEnvelope<T> {
  status: ReportStatus;
  source: ProviderKey;
  metricVersion: string;
  timezone: "Asia/Kolkata" | "America/Los_Angeles";
  interval: { start: string; end: string };
  lastUpdated: number | null;
  completeness: "complete" | "partial" | "unknown";
  warnings: string[];
  /** null when status is not ready/no_data. Never fabricated. */
  data: T | null;
}

export interface ReportingProvider<T = unknown> {
  readonly key: ProviderKey;
  isConfigured(): boolean;
  fetchReport(
    reportKey: string,
    interval: { start: string; end: string },
  ): Promise<ReportEnvelope<T>>;
}

export function unconfiguredEnvelope<T>(
  source: ProviderKey,
  reportKey: string,
  interval: { start: string; end: string },
): ReportEnvelope<T> {
  return {
    status: "unconfigured",
    source,
    metricVersion: `${reportKey}@v1`,
    timezone: source === "gsc" ? "America/Los_Angeles" : "Asia/Kolkata",
    interval,
    lastUpdated: null,
    completeness: "unknown",
    warnings: [`${source} is not configured or not approved`],
    data: null,
  };
}

/** Placeholder adapter until credentials + approval exist (flags ga4_sync/gsc_sync). */
export class UnconfiguredProvider<T = unknown> implements ReportingProvider<T> {
  constructor(readonly key: ProviderKey) {}
  isConfigured() {
    return false;
  }
  async fetchReport(reportKey: string, interval: { start: string; end: string }) {
    return unconfiguredEnvelope<T>(this.key, reportKey, interval);
  }
}
