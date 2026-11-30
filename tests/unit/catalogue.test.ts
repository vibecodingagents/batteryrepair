import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  effectiveFitment,
  fmtAh,
  fmtVolts,
  formatInr,
  productCta,
  type CtaInput,
} from "../../src/domains/catalogue/fitment";
import {
  ftsExpression,
  ftsTokens,
  normalizeQuery,
  REBUILD_SEARCH_SQL,
} from "../../src/domains/catalogue/search";

const now = Date.now();
const verified = {
  fitment_status: "verified" as const,
  decision: "current" as const,
  source_id: "s",
  verified_by: "u",
  verified_at: now - 1,
  review_due_at: now + 1000,
};

describe("effective fitment (doc 06)", () => {
  it("requires current decision, source, reviewer and unexpired review", () => {
    expect(effectiveFitment(verified, now)).toBe("verified");
    expect(effectiveFitment({ ...verified, review_due_at: now - 1 }, now)).toBe("pending");
    expect(effectiveFitment({ ...verified, source_id: null }, now)).toBe("pending");
    expect(effectiveFitment({ ...verified, decision: "withdrawn" }, now)).toBe("pending");
    expect(
      effectiveFitment({ ...verified, fitment_status: "rejected", decision: "superseded" }, now),
    ).toBe("rejected");
    expect(effectiveFitment(null)).toBe("unknown");
  });
});

describe("CTA matrix (doc 07)", () => {
  const base: CtaInput = {
    saleMode: "checkout",
    riskClass: "low",
    pricePaise: 100000,
    fitment: "verified",
    fitmentSensitive: true,
    checkoutEnabled: true,
    inStock: true,
  };
  it("add to cart only when every condition holds", () => {
    expect(productCta(base).kind).toBe("add_to_cart");
    expect(productCta({ ...base, checkoutEnabled: false }).kind).toBe("request_quote");
    expect(productCta({ ...base, inStock: false }).kind).toBe("unavailable");
    expect(productCta({ ...base, pricePaise: null }).kind).toBe("request_quote");
    expect(productCta({ ...base, fitment: "pending" }).kind).toBe("check_compatibility");
    expect(productCta({ ...base, fitment: "unknown", fitmentSensitive: false }).kind).toBe(
      "add_to_cart",
    );
  });
  it("high-voltage and installation-only never reach checkout; rejected is unavailable", () => {
    expect(productCta({ ...base, riskClass: "high_voltage" }).kind).toBe("book_installation");
    expect(productCta({ ...base, saleMode: "installation_only" }).kind).toBe("book_installation");
    expect(productCta({ ...base, fitment: "rejected" }).kind).toBe("unavailable");
    expect(productCta({ ...base, saleMode: "quote" }).kind).toBe("request_quote");
  });
});

describe("formatting keeps unknown visible", () => {
  it("formats INR and scaled units; null shows Unknown", () => {
    expect(formatInr(249900)).toMatch(/2,499/);
    expect(fmtVolts(51200)).toBe("51.2 V");
    expect(fmtAh(null)).toBe("Unknown");
  });
});

describe("search input handling", () => {
  it("normalizes, bounds and reduces tokens to safe quoted prefixes", () => {
    expect(normalizeQuery("  Sample   S1 ")).toBe("sample s1");
    expect(normalizeQuery("x".repeat(200)).length).toBe(80);
    expect(ftsTokens(normalizeQuery('sample" OR NEAR(x) *'))).toEqual([
      "sample",
      "or",
      "near",
      "x",
    ]);
    expect(ftsExpression(["sample", "or"])).toBe('"sample"* AND "or"*');
    expect(ftsExpression([])).toBeNull();
  });
  it("app rebuild SQL matches the seed rebuild SQL", () => {
    const norm = (s: string) => s.replace(/\s+/g, " ").replace(/;/g, "").trim();
    const seed = readFileSync("seeds/catalogue-search.sql", "utf8")
      .split(/;\s*\n/)
      .map(norm)
      .filter(Boolean);
    expect(seed).toEqual(REBUILD_SEARCH_SQL.map(norm));
  });
});
