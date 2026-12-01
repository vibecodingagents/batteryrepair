/**
 * Pure workshop rules (docs 08, 57). No I/O; unit-tested.
 */
import type { BOOKING_STATUSES, JOB_STATUSES } from "../../db/schema";

export type BookingStatus = (typeof BOOKING_STATUSES)[number];
export type JobStatus = (typeof JOB_STATUSES)[number];

/** Pre-check-in booking lifecycle. `checked_in` is reached only through physical intake. */
export const BOOKING_TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  triage: ["scheduled", "needs_info", "declined", "cancelled"],
  needs_info: ["triage", "cancelled"],
  scheduled: ["scheduled", "cancelled", "no_show"],
  checked_in: [],
  cancelled: [],
  declined: [],
  no_show: [],
};
export const BOOKING_CLOSE_STATES: ReadonlySet<BookingStatus> = new Set([
  "cancelled",
  "declined",
  "no_show",
]);

/**
 * Doc 08 job state machine. `safety_hold` is entered/left only through the
 * hold actions; `awaiting_approval → approved/rejected` only through a recorded
 * customer decision; `ready → completed` only through handover.
 */
export const JOB_TRANSITIONS: Record<JobStatus, JobStatus[]> = {
  checked_in: ["diagnosing"],
  diagnosing: ["quote_pending", "declined"],
  quote_pending: ["awaiting_approval"],
  awaiting_approval: ["expired", "quote_pending"],
  approved: ["repair_in_progress", "parts_pending"],
  parts_pending: ["repair_in_progress"],
  repair_in_progress: ["quality_check", "parts_pending"],
  quality_check: ["ready", "repair_in_progress"],
  ready: [],
  safety_hold: [],
  completed: [],
  cancelled: [],
  declined: [],
  rejected: [],
  expired: [],
};
export const JOB_TERMINAL: ReadonlySet<JobStatus> = new Set([
  "completed",
  "cancelled",
  "declined",
  "rejected",
  "expired",
]);
/** Any non-terminal job state can be put on a safety hold. */
export function canPlaceSafetyHold(status: JobStatus): boolean {
  return !JOB_TERMINAL.has(status) && status !== "safety_hold";
}

const REF_ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
export function newReference(prefix: "RB" | "AT"): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return `${prefix}-${[...bytes].map((b) => REF_ALPHABET[b % REF_ALPHABET.length]).join("")}`;
}
export const BOOKING_REF_RE = /^RB-[23456789ABCDEFGHJKMNPQRSTVWXYZ]{8}$/;
export const ASSET_TAG_RE = /^AT-[23456789ABCDEFGHJKMNPQRSTVWXYZ]{8}$/;

/**
 * Normalize a manufacturer serial for duplicate review only (never for merging).
 * Returns null for empty/placeholder input so unknown stays unknown.
 */
export function normalizeSerial(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const s = raw
    .normalize("NFKC")
    .toUpperCase()
    .replace(/[\s\-_./]/g, "");
  if (s.length < 4 || s.length > 64 || !/^[A-Z0-9]+$/.test(s)) return null;
  if (/^(N\/?A|NA|NONE|UNKNOWN|NIL|0+|X+)$/.test(s)) return null;
  return s;
}

export const CONDITION_CODES = [
  "intact",
  "cosmetic_damage",
  "physical_damage",
  "swollen",
  "leaking",
  "burnt",
  "water_exposed",
] as const;
export type ConditionCode = (typeof CONDITION_CODES)[number];
/** Conditions that require trained safety review before any work. */
export const HAZARD_CONDITIONS: ReadonlySet<ConditionCode> = new Set([
  "physical_damage",
  "swollen",
  "leaking",
  "burnt",
  "water_exposed",
]);

export const ACCESSORY_CODES = [
  "charger",
  "charging_cable",
  "keys",
  "mounting_bracket",
  "cover_casing",
  "bms_display",
  "documents",
] as const;
export type AccessoryCode = (typeof ACCESSORY_CODES)[number];

export const HOLD_TYPES = ["safety", "identity", "ownership", "quality"] as const;
export type HoldType = (typeof HOLD_TYPES)[number];
export const HOLD_REASONS: Record<HoldType, readonly string[]> = {
  safety: [
    "reported_hazard",
    "hazard_condition_at_intake",
    "technician_concern",
    "awaiting_safety_review",
  ],
  identity: ["possible_duplicate_serial", "unreadable_label", "identity_disputed"],
  ownership: ["ownership_unconfirmed", "ownership_disputed"],
  quality: ["qa_failed", "awaiting_qa"],
};

/** "1234" / "1234.5" / "1234.50" rupees → integer paise, without floating point. */
export function rupeesToPaise(raw: string): number | null {
  const m = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(raw.trim());
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
}

/** Integer paise → "₹1,234.50" (display only). */
export function formatPaise(paise: number): string {
  const rupees = Math.trunc(paise / 100);
  const rest = String(Math.abs(paise % 100)).padStart(2, "0");
  return `₹${rupees.toLocaleString("en-IN")}.${rest}`;
}
