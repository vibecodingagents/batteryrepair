import { describe, expect, it } from "vitest";
import {
  addBusinessMinutes,
  LEAD_TRANSITIONS,
  leadScore,
  maskEmail,
  maskPhone,
  newLeadReference,
  normalizeIndianMobile,
  REFERENCE_RE,
} from "../../src/domains/leads/rules";

const ist = (iso: string) => Date.parse(`${iso}+05:30`);

describe("lead rules (docs 08, 10)", () => {
  it("normalizes Indian mobiles to E.164 and rejects everything else", () => {
    for (const ok of [
      "9876543210",
      "+91 98765 43210",
      "09876543210",
      "91-98765-43210",
      "(987) 654-3210",
    ])
      expect(normalizeIndianMobile(ok)).toBe("+919876543210");
    for (const bad of ["5876543210", "987654321", "98765432101", "+1 9876543210", "abc", ""])
      expect(normalizeIndianMobile(bad)).toBeNull();
  });

  it("masks contact data", () => {
    expect(maskPhone("+919876543210")).toBe("+91 ••••• 210");
    expect(maskEmail("person@example.test")).toBe("p•••@example.test");
    expect(maskEmail(null)).toBeNull();
  });

  it("creates unambiguous, non-sequential references", () => {
    const refs = new Set(Array.from({ length: 200 }, newLeadReference));
    expect(refs.size).toBe(200);
    for (const r of refs) expect(r).toMatch(REFERENCE_RE);
  });

  it("adds business minutes in IST (Mon–Sat 09:30–18:30)", () => {
    // Tuesday 10:00 + 120 → 12:00 same day.
    expect(addBusinessMinutes(ist("2026-12-01T10:00:00"), 120)).toBe(ist("2026-12-01T12:00:00"));
    // Tuesday 17:30 + 120 → 1h today, 1h Wednesday → 10:30.
    expect(addBusinessMinutes(ist("2026-12-01T17:30:00"), 120)).toBe(ist("2026-12-02T10:30:00"));
    // Before opening → starts at 09:30.
    expect(addBusinessMinutes(ist("2026-12-01T07:00:00"), 30)).toBe(ist("2026-12-01T10:00:00"));
    // Saturday evening → Monday (Sunday closed).
    expect(addBusinessMinutes(ist("2026-12-05T19:00:00"), 30)).toBe(ist("2026-12-07T10:00:00"));
    // Sunday → Monday.
    expect(addBusinessMinutes(ist("2026-12-06T12:00:00"), 60)).toBe(ist("2026-12-07T10:30:00"));
  });

  it("scores within 0–100 and rewards complete, actionable leads", () => {
    const full = leadScore({
      contactVerified: true,
      serviceKnown: true,
      locationValid: true,
      vehicle: "variant",
      window: "asap",
    });
    const empty = leadScore({
      contactVerified: false,
      serviceKnown: false,
      locationValid: false,
      vehicle: "none",
      window: "flexible",
    });
    expect(full).toBe(100);
    expect(empty).toBe(8);
    expect(
      leadScore({
        contactVerified: false,
        serviceKnown: true,
        locationValid: true,
        vehicle: "text",
        window: "this_week",
      }),
    ).toBe(68);
  });

  it("allows only reviewed transitions; referral states stay closed until VENDOR-REFERRALS", () => {
    expect(LEAD_TRANSITIONS.new).toContain("qualified");
    expect(LEAD_TRANSITIONS.new).not.toContain("won");
    expect(LEAD_TRANSITIONS.qualified).not.toContain("referral_pending");
    expect(LEAD_TRANSITIONS.referral_pending).toEqual([]);
    expect(LEAD_TRANSITIONS.spam).toEqual([]);
    for (const targets of Object.values(LEAD_TRANSITIONS))
      for (const t of targets) expect(Object.keys(LEAD_TRANSITIONS)).toContain(t);
  });
});
