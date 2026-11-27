/**
 * Cost/quota guards (docs 18, 27). Provider calls and exports must fit an
 * operator-approved budget. Exceeding a budget blocks the optional call; it
 * never disables security, payments, consent or audit records.
 */
export interface Budget {
  key: string;
  limit: number;
  window: "hour" | "day" | "month";
}

export const DEFAULT_BUDGETS: Budget[] = [
  { key: "ga4.reports", limit: 0, window: "day" }, // 0 until approved
  { key: "gsc.reports", limit: 0, window: "day" },
  { key: "analytics.exports", limit: 20, window: "day" },
  { key: "analytics.event_intake", limit: 50_000, window: "day" },
];

export function budgetAllows(budget: Budget | undefined, used: number, requested = 1): boolean {
  if (!budget) return false; // unknown budget → deny
  return used + requested <= budget.limit;
}

/** Alert thresholds of included usage (doc 27): notify operator, never auto-upgrade. */
export function usageAlertLevel(used: number, included: number): 0 | 50 | 75 | 90 | 100 {
  if (included <= 0) return 100;
  const pct = (used / included) * 100;
  if (pct >= 100) return 100;
  if (pct >= 90) return 90;
  if (pct >= 75) return 75;
  if (pct >= 50) return 50;
  return 0;
}
