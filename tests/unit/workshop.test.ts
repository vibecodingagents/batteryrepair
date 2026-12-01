import { describe, expect, it } from "vitest";
import {
  ASSET_TAG_RE,
  BOOKING_REF_RE,
  BOOKING_TRANSITIONS,
  canPlaceSafetyHold,
  formatPaise,
  JOB_TERMINAL,
  JOB_TRANSITIONS,
  newReference,
  normalizeSerial,
  rupeesToPaise,
} from "../../src/domains/workshop/rules";

describe("workshop rules (docs 08, 57)", () => {
  it("normalizes serials for duplicate review only; placeholders stay unknown", () => {
    expect(normalizeSerial("dmx-0042 77")).toBe("DMX004277");
    for (const v of ["", "  ", "n/a", "N.A.", "unknown", "0000", "xx", "abc", "ÄÖÜ-1234!"])
      expect(normalizeSerial(v)).toBeNull();
    expect(normalizeSerial(null)).toBeNull();
  });

  it("creates opaque references", () => {
    expect(newReference("RB")).toMatch(BOOKING_REF_RE);
    expect(newReference("AT")).toMatch(ASSET_TAG_RE);
  });

  it("never reaches checked_in or completed through manual transitions", () => {
    for (const targets of Object.values(BOOKING_TRANSITIONS))
      expect(targets).not.toContain("checked_in");
    for (const targets of Object.values(JOB_TRANSITIONS)) {
      expect(targets).not.toContain("completed");
      expect(targets).not.toContain("approved");
      expect(targets).not.toContain("safety_hold");
    }
    for (const t of JOB_TERMINAL) expect(JOB_TRANSITIONS[t]).toEqual([]);
    expect(canPlaceSafetyHold("repair_in_progress")).toBe(true);
    expect(canPlaceSafetyHold("completed")).toBe(false);
    expect(canPlaceSafetyHold("safety_hold")).toBe(false);
  });

  it("converts rupees to paise exactly and formats for display", () => {
    expect(rupeesToPaise("1234")).toBe(123400);
    expect(rupeesToPaise("1234.5")).toBe(123450);
    expect(rupeesToPaise("0.07")).toBe(7);
    for (const bad of ["", "-1", "1.234", "1e3", "12,000", "abc"])
      expect(rupeesToPaise(bad)).toBeNull();
    expect(formatPaise(123450)).toBe("₹1,234.50");
    expect(formatPaise(7)).toBe("₹0.07");
  });
});

describe("workshop policies (owner-approved v1)", () => {
  it("payment policy sets no prices and says pay at collection by cash or UPI", async () => {
    const { PAYMENT_POLICY_LINES, QA_CHECKLIST, QA_CHECKLIST_ITEMS } =
      await import("../../src/domains/workshop/policies");
    const text = PAYMENT_POLICY_LINES.join(" ");
    expect(text).toMatch(/collect/);
    expect(text).toMatch(/cash or UPI/);
    expect(text).not.toMatch(/₹|\d/);
    expect(new Set(QA_CHECKLIST).size).toBe(QA_CHECKLIST_ITEMS.length);
    expect(QA_CHECKLIST).toContain("no_active_holds");
  });
});
