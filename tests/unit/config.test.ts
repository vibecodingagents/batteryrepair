import { describe, expect, it } from "vitest";
import { ConfigError, parseServerConfig } from "../../src/lib/env";
import { FEATURE_FLAGS, parseFeatureFlags } from "../../src/lib/flags";

const base = {
  APP_ENV: "local",
  APP_BASE_URL: "http://localhost:4321",
  BETTER_AUTH_URL: "http://localhost:4321",
  BETTER_AUTH_SECRET: "a".repeat(40),
  FEATURE_FLAGS: "",
};

describe("server config validation", () => {
  it("parses a valid local config with every flag off and noindex", () => {
    const c = parseServerConfig(base);
    expect(c.indexable).toBe(false);
    expect(Object.values(c.flags).every((v) => v === false)).toBe(true);
  });

  it("fails closed on missing/short secret without echoing values", () => {
    try {
      parseServerConfig({ ...base, BETTER_AUTH_SECRET: "short-secret-value" });
      throw new Error("expected failure");
    } catch (e) {
      expect(e).toBeInstanceOf(ConfigError);
      expect((e as Error).message).not.toContain("short-secret-value");
    }
  });

  it("rejects placeholder secret and http auth URL in production", () => {
    expect(() =>
      parseServerConfig({
        ...base,
        APP_ENV: "production",
        BETTER_AUTH_SECRET: "replace-with-local-random-secret-at-least-32-chars",
        APP_BASE_URL: "https://batteryrepair.in",
        BETTER_AUTH_URL: "https://batteryrepair.in",
      }),
    ).toThrow(/placeholder/);
    expect(() =>
      parseServerConfig({
        ...base,
        APP_ENV: "production",
        APP_BASE_URL: "http://batteryrepair.in",
        BETTER_AUTH_URL: "http://batteryrepair.in",
      }),
    ).toThrow(/https/);
  });

  it("requires same-origin auth URL", () => {
    expect(() =>
      parseServerConfig({ ...base, BETTER_AUTH_URL: "http://auth.example.test" }),
    ).toThrow(/same/);
  });

  it("only production is indexable", () => {
    const prod = parseServerConfig({
      ...base,
      APP_ENV: "production",
      APP_BASE_URL: "https://batteryrepair.in",
      BETTER_AUTH_URL: "https://batteryrepair.in",
    });
    expect(prod.indexable).toBe(true);
    expect(
      parseServerConfig({
        ...base,
        APP_ENV: "staging",
        APP_BASE_URL: "https://staging.example.test",
        BETTER_AUTH_URL: "https://staging.example.test",
      }).indexable,
    ).toBe(false);
  });
});

describe("feature flags", () => {
  it("default every flag off", () => {
    const flags = parseFeatureFlags("", "production");
    expect(Object.keys(flags).sort()).toEqual(Object.keys(FEATURE_FLAGS).sort());
    expect(Object.values(flags).some(Boolean)).toBe(false);
  });

  it("rejects unknown flags", () => {
    expect(() => parseFeatureFlags("booking,make_money", "staging")).toThrow(/unknown flag/);
  });

  it("never enables external-effect flags in local or test", () => {
    for (const env of ["local", "test"]) {
      expect(() => parseFeatureFlags("live_payments", env)).toThrow(/external effects/);
      expect(() => parseFeatureFlags("external_referrals", env)).toThrow(/external effects/);
    }
    expect(parseFeatureFlags("booking", "local").booking).toBe(true);
  });

  it("marks live side-effect flags as external effects", () => {
    for (const k of [
      "live_payments",
      "external_referrals",
      "live_sms",
      "live_email",
      "live_notifications",
      "third_party_analytics",
      "paid_upgrades",
      "outbound_webhooks",
    ] as const) {
      expect(FEATURE_FLAGS[k].externalEffect).toBe(true);
    }
  });
});
