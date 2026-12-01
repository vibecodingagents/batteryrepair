/**
 * Owner-approved workshop policies (versioned). Changing wording means a new
 * version; quotes and handovers record the version they were made under.
 *
 * Payment policy v1 — approved by the owner on 2026-12-01 ("keep it simple").
 * No prices or fees are set here; amounts always come from the approved quote.
 */
export const PAYMENT_POLICY_VERSION = "2026-12-01-v1";
export const PAYMENT_POLICY_LINES = [
  "No advance payment is needed to book or to have your battery assessed.",
  "You pay only the amount in the quote version you approved.",
  "Payment is due in full when you collect your battery, at the workshop counter, by cash or UPI.",
  "If you decline the quote, there is no repair charge and we return your battery.",
] as const;

/**
 * QA checklist v1 (2026-12-01). Records WHAT was verified, never HOW: the
 * actual test methods stay in the workshop's internal procedures maintained by
 * qualified staff (doc 08). Every item is required for a pass.
 */
export const QA_CHECKLIST_VERSION = "2026-12-01-v1";
export const QA_CHECKLIST_ITEMS = [
  {
    code: "work_matches_approved_quote",
    label: "Work done matches the approved quote version — no unapproved extra work",
  },
  {
    code: "correct_battery_identified",
    label: "Battery tag matches the intake record (right battery for this customer)",
  },
  {
    code: "post_repair_checks_recorded",
    label: "Post-repair checks done to the workshop's approved procedure and results recorded",
  },
  {
    code: "no_new_damage_or_hazard",
    label: "No new damage, swelling, leakage or overheating compared with intake condition",
  },
  { code: "no_active_holds", label: "No active safety, identity, ownership or quality hold" },
  {
    code: "removed_parts_recorded",
    label: "Removed parts and old components recorded and reconciled",
  },
  {
    code: "accessories_ready",
    label: "Accessories ready to return match the intake list (differences noted)",
  },
  {
    code: "customer_summary_accurate",
    label: "Customer summary of the work is accurate and published",
  },
] as const;
export type QaCode = (typeof QA_CHECKLIST_ITEMS)[number]["code"];
export const QA_CHECKLIST = QA_CHECKLIST_ITEMS.map((i) => i.code) as unknown as readonly [
  QaCode,
  ...QaCode[],
];
