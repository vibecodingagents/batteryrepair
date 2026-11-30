/**
 * Doc 06 fitment rules. Only a verified relation with a current decision,
 * evidence source, reviewer and an unexpired review date counts as verified.
 * Expired/withdrawn "verified" degrades to "pending" (re-review required).
 * Equal voltage/capacity is never evidence and is never used here.
 */
export type FitmentStatus = "verified" | "pending" | "unknown" | "rejected";

export interface FitmentRow {
  fitment_status: FitmentStatus;
  decision: "current" | "withdrawn" | "superseded";
  source_id: string | null;
  verified_by: string | null;
  verified_at: number | null;
  review_due_at: number | null;
}

export function effectiveFitment(
  row: FitmentRow | null | undefined,
  now = Date.now(),
): FitmentStatus {
  if (!row) return "unknown";
  if (row.decision !== "current") return row.fitment_status === "rejected" ? "rejected" : "pending";
  if (row.fitment_status === "verified") {
    const ok =
      row.source_id &&
      row.verified_by &&
      row.verified_at &&
      row.review_due_at &&
      row.review_due_at > now;
    return ok ? "verified" : "pending";
  }
  return row.fitment_status;
}

export const FITMENT_LABEL: Record<FitmentStatus, string> = {
  verified: "Fitment verified",
  pending: "Fitment verification required",
  unknown: "Fitment verification required",
  rejected: "Not compatible",
};

export type CtaKind =
  "add_to_cart" | "request_quote" | "check_compatibility" | "book_installation" | "unavailable";

export interface CtaInput {
  saleMode: "checkout" | "quote" | "installation_only";
  riskClass: "low" | "medium" | "high_voltage";
  pricePaise: number | null;
  fitment: FitmentStatus | null;
  fitmentSensitive: boolean;
  checkoutEnabled: boolean;
  /** Real eligible stock; no inventory exists yet, so this is false today. */
  inStock: boolean;
}

/** Doc 07 CTA matrix. Most restrictive outcome wins. */
export function productCta(i: CtaInput): { kind: CtaKind; reason: string } {
  if (i.fitment === "rejected")
    return { kind: "unavailable", reason: "Not compatible with the selected vehicle." };
  if (i.riskClass === "high_voltage" || i.saleMode === "installation_only") {
    return {
      kind: "book_installation",
      reason: "High-voltage battery: professional inspection and installation only.",
    };
  }
  if (i.fitmentSensitive && i.fitment !== "verified") {
    return {
      kind: "check_compatibility",
      reason: "Fitment must be verified for your exact vehicle before purchase.",
    };
  }
  if (i.saleMode === "quote")
    return { kind: "request_quote", reason: "Available on request with a quotation." };
  if (i.pricePaise === null) return { kind: "request_quote", reason: "Price not yet confirmed." };
  if (!i.checkoutEnabled)
    return { kind: "request_quote", reason: "Online checkout is not open yet." };
  if (!i.inStock) return { kind: "unavailable", reason: "Not currently in stock." };
  return { kind: "add_to_cart", reason: "" };
}

export function formatInr(paise: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(paise / 100);
}

/** Scaled integers to display strings; null stays visibly unknown. */
export const fmtVolts = (mv: number | null) =>
  mv === null ? "Unknown" : `${(mv / 1000).toLocaleString("en-IN")} V`;
export const fmtAh = (mah: number | null) =>
  mah === null ? "Unknown" : `${(mah / 1000).toLocaleString("en-IN")} Ah`;
export const fmtKwh = (wh: number | null) =>
  wh === null ? "Unknown" : `${(wh / 1000).toLocaleString("en-IN")} kWh`;
