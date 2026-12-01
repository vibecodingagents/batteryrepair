/**
 * Pure intake rules (docs 08, 10, 17, 35). No I/O here; unit-tested.
 */
export const SERVICE_NOTICE_VERSION = "2026-12-draft-1";

/** Normalize an Indian mobile number to E.164 (+91XXXXXXXXXX). Format validity is not ownership. */
export function normalizeIndianMobile(raw: string): string | null {
  const digits = raw.replace(/[\s\-().]/g, "");
  const m = /^(?:\+?91|0)?([6-9]\d{9})$/.exec(digits);
  return m ? `+91${m[1]}` : null;
}

export function maskPhone(e164: string): string {
  return `${e164.slice(0, 3)} ••••• ${e164.slice(-3)}`;
}

export function maskEmail(email: string | null): string | null {
  if (!email) return null;
  const [user, domain] = email.split("@");
  return `${(user ?? "").slice(0, 1)}•••@${domain ?? ""}`;
}

const REF_ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ"; // no 0/O/1/I/L/U

/** Non-sequential, non-sensitive reference. Not a credential. */
export function newLeadReference(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return `BR-${[...bytes].map((b) => REF_ALPHABET[b % REF_ALPHABET.length]).join("")}`;
}

export const REFERENCE_RE = /^BR-[23456789ABCDEFGHJKMNPQRSTVWXYZ]{8}$/;

// ---- Business hours (Asia/Kolkata) -----------------------------------------
const IST = 5.5 * 3600_000;
export interface BusinessHours {
  /** 0 = Sunday … 6 = Saturday */
  days: number[];
  openMinute: number;
  closeMinute: number;
}
/** Proposed default; configurable once business hours are verified (doc 60). */
export const DEFAULT_HOURS: BusinessHours = {
  days: [1, 2, 3, 4, 5, 6],
  openMinute: 9 * 60 + 30,
  closeMinute: 18 * 60 + 30,
};

/** Add working minutes in IST. Returns a UTC epoch ms deadline. */
export function addBusinessMinutes(
  startMs: number,
  minutes: number,
  hours: BusinessHours = DEFAULT_HOURS,
): number {
  let t = startMs;
  let remaining = minutes;
  for (let guard = 0; guard < 400 && remaining > 0; guard++) {
    const ist = new Date(t + IST);
    const dayStart = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - IST;
    const open = dayStart + hours.openMinute * 60_000;
    const close = dayStart + hours.closeMinute * 60_000;
    if (!hours.days.includes(ist.getUTCDay()) || t >= close) {
      t = dayStart + 86400_000 + hours.openMinute * 60_000;
      continue;
    }
    if (t < open) t = open;
    const available = (close - t) / 60_000;
    if (available >= remaining) return t + remaining * 60_000;
    remaining -= available;
    t = dayStart + 86400_000 + hours.openMinute * 60_000;
  }
  return t;
}

/** Proposed first-contact SLA (doc 08): 2 business hours. */
export const FIRST_CONTACT_SLA_MINUTES = 120;

// ---- Lead score (doc 10, configurable; never replaces mandatory checks) ----
export function leadScore(i: {
  contactVerified: boolean;
  serviceKnown: boolean;
  locationValid: boolean;
  vehicle: "variant" | "text" | "none";
  window: "asap" | "this_week" | "flexible";
}): number {
  return (
    (i.contactVerified ? 25 : 0) +
    (i.serviceKnown ? 25 : 0) +
    (i.locationValid ? 20 : 0) +
    (i.vehicle === "variant" ? 15 : i.vehicle === "text" ? 8 : 0) +
    (i.window === "flexible" ? 8 : 15)
  );
}

// ---- Status transitions (doc 10 lifecycle) ---------------------------------
export type LeadStatus =
  | "new"
  | "needs_info"
  | "qualified"
  | "in_house"
  | "referral_pending"
  | "referred"
  | "won"
  | "lost"
  | "closed"
  | "duplicate"
  | "spam";

/** INQUIRY-CRM transitions. Referral states need VENDOR-REFERRALS (not released). */
export const LEAD_TRANSITIONS: Record<LeadStatus, LeadStatus[]> = {
  new: ["needs_info", "qualified", "lost", "duplicate", "spam"],
  needs_info: ["qualified", "lost", "duplicate", "spam"],
  qualified: ["in_house", "needs_info", "lost"],
  in_house: ["won", "lost"],
  referral_pending: [],
  referred: [],
  won: ["closed"],
  lost: ["new"],
  closed: [],
  duplicate: [],
  spam: [],
};
