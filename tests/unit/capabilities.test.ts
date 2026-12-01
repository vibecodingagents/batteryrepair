import { describe, expect, it } from "vitest";
import {
  computeEffective,
  DESIRED_DEFAULTS,
  POLICY_KEYS,
} from "../../src/domains/auth-policy/policy";
import {
  assertCapability,
  CAPABILITIES,
  CapabilityUnavailableError,
  computeCapabilities,
  unknownPauseKeys,
  type CapabilityDef,
} from "../../src/domains/capabilities/registry";
import { parseServerConfig } from "../../src/lib/env";
import { FEATURE_FLAGS } from "../../src/lib/flags";

const base = {
  APP_ENV: "test",
  APP_BASE_URL: "http://localhost:4321",
  BETTER_AUTH_URL: "http://localhost:4321",
  BETTER_AUTH_SECRET: "a".repeat(40),
};
const config = (extra: Record<string, string> = {}) => parseServerConfig({ ...base, ...extra });
const policy = (cfg = config()) =>
  computeEffective(
    1,
    DESIRED_DEFAULTS,
    { email_sender: "ready_synthetic", google: "not_configured", turnstile: "ready_synthetic" },
    cfg,
  );

describe("capability registry metadata", () => {
  it("has unique keys, known dependencies, no cycles and valid mappings", () => {
    const keys = CAPABILITIES.map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const c of CAPABILITIES) {
      for (const d of c.dependencies) expect(keys, `${c.key} -> ${d}`).toContain(d);
      if (c.mapsTo && "flag" in c.mapsTo)
        expect(Object.keys(FEATURE_FLAGS)).toContain(c.mapsTo.flag);
      if (c.mapsTo && "authPolicy" in c.mapsTo) expect(POLICY_KEYS).toContain(c.mapsTo.authPolicy);
      expect(c.pauseBehavior.length).toBeGreaterThan(3);
      expect(c.key).toMatch(/^[a-z]+(\.[a-z_]+)+$/);
    }
    // Throws on cycles/unknown deps if any exist.
    expect(() => computeCapabilities({ config: config(), authPolicy: policy() })).not.toThrow();
  });

  it("each env flag / auth-policy key maps to at most one capability (single mapping)", () => {
    const targets = CAPABILITIES.filter((c) => c.mapsTo).map((c) => JSON.stringify(c.mapsTo));
    expect(new Set(targets).size).toBe(targets.length);
  });

  it("planned capabilities never report Enabled and carry no fake evidence", () => {
    const views = computeCapabilities({ config: config(), authPolicy: policy() });
    for (const c of CAPABILITIES.filter((c) => c.lifecycle === "planned")) {
      expect(views.get(c.key)?.state).toBe("Planned");
      expect(c.evidence).toEqual([]);
    }
  });
});

describe("computed states reflect authoritative settings", () => {
  it("derives auth capability state from the doc 50 effective policy", () => {
    const v = computeCapabilities({ config: config(), authPolicy: policy() });
    expect(v.get("auth.email_password")?.state).toBe("Enabled");
    expect(v.get("auth.google")?.state).toBe("Needs configuration");
    expect(v.get("auth.sms_otp")?.state).toBe("Planned");
    // Guest enquiries are released with repair intake (INQUIRY-CRM).
    expect(v.get("repair.intake")?.state).toBe("Enabled");
    expect(v.get("auth.guest_sessions")?.state).toBe("Enabled");
    // Outside local/test, intake needs real Turnstile keys and guests follow it.
    const prod = config({
      APP_ENV: "production",
      APP_BASE_URL: "https://example.test",
      BETTER_AUTH_URL: "https://example.test",
    });
    const pv = computeCapabilities({ config: prod, authPolicy: policy(prod) });
    expect(pv.get("repair.intake")?.state).toBe("Needs configuration");
    expect(pv.get("auth.guest_sessions")?.state).toBe("Blocked");
  });

  it("missing auth policy fails closed (needs configuration), never Enabled", () => {
    const v = computeCapabilities({ config: config(), authPolicy: null });
    expect(v.get("auth.email_verification")?.state).toBe("Needs configuration");
    // Its dependant is blocked by the failed dependency — still never Enabled.
    expect(v.get("auth.email_password")?.state).toBe("Blocked");
  });

  it("desired-off method is Ready (implemented, switched off), not Enabled", () => {
    const off = computeEffective(
      1,
      { ...DESIRED_DEFAULTS, auth_google: false },
      { email_sender: "ready_synthetic", google: "ready", turnstile: "ready_synthetic" },
      config(),
    );
    expect(
      computeCapabilities({ config: config(), authPolicy: off }).get("auth.google")?.state,
    ).toBe("Ready");
  });

  it("operator pause wins over enabled, and dependants become Blocked", () => {
    const cfg = config({ CAPABILITY_PAUSES: "auth.email_verification" });
    const v = computeCapabilities({ config: cfg, authPolicy: policy(cfg) });
    expect(v.get("auth.email_verification")?.state).toBe("Paused");
    expect(v.get("auth.email_password")?.state).toBe("Blocked");
    expect(v.get("auth.privileged_invites")?.state).toBe("Blocked");
    expect(v.get("auth.privileged_mfa")?.state).toBe("Enabled");
  });

  it("assertCapability throws unless Enabled; unknown keys are not Enabled", () => {
    const cfg = config({ CAPABILITY_PAUSES: "auth.privileged_invites,not.a_capability" });
    const ctx = { config: cfg, authPolicy: policy(cfg) };
    expect(() => assertCapability(ctx, "auth.privileged_invites")).toThrow(
      CapabilityUnavailableError,
    );
    expect(() => assertCapability(ctx, "repair.workshop")).toThrow(/Planned/);
    expect(() => assertCapability(ctx, "made.up")).toThrow(CapabilityUnavailableError);
    expect(() => assertCapability(ctx, "auth.owner_setup")).not.toThrow();
    expect(unknownPauseKeys(ctx)).toEqual(["not.a_capability"]);
  });

  it("shows all doc 61 states with representative fake capabilities", () => {
    const fake: CapabilityDef[] = [
      {
        key: "fake.base",
        label: "Base",
        domain: "x",
        specRefs: [],
        gate: "G",
        releaseProfiles: [],
        dependencies: [],
        ownerRole: "admin",
        lifecycle: "in_development",
        implementationVersion: "1",
        pauseBehavior: "n/a",
        evidence: [],
        nextAction: "",
        evaluate: () => ({ status: "enabled" }),
      },
      {
        key: "fake.planned",
        label: "P",
        domain: "x",
        specRefs: [],
        gate: "G",
        releaseProfiles: [],
        dependencies: [],
        ownerRole: "admin",
        lifecycle: "planned",
        implementationVersion: null,
        pauseBehavior: "n/a",
        evidence: [],
        nextAction: "",
      },
      {
        key: "fake.ready",
        label: "R",
        domain: "x",
        specRefs: [],
        gate: "G",
        releaseProfiles: [],
        dependencies: ["fake.base"],
        ownerRole: "admin",
        lifecycle: "in_development",
        implementationVersion: "1",
        pauseBehavior: "n/a",
        evidence: [],
        nextAction: "",
        evaluate: () => ({ status: "ready", reason: "off" }),
      },
      {
        key: "fake.config",
        label: "C",
        domain: "x",
        specRefs: [],
        gate: "G",
        releaseProfiles: [],
        dependencies: [],
        ownerRole: "admin",
        lifecycle: "in_development",
        implementationVersion: "1",
        pauseBehavior: "n/a",
        evidence: [],
        nextAction: "",
        evaluate: () => ({ status: "needs_configuration", reason: "no key" }),
      },
      {
        key: "fake.blocked",
        label: "B",
        domain: "x",
        specRefs: [],
        gate: "G",
        releaseProfiles: [],
        dependencies: ["fake.config"],
        ownerRole: "admin",
        lifecycle: "in_development",
        implementationVersion: "1",
        pauseBehavior: "n/a",
        evidence: [],
        nextAction: "",
        evaluate: () => ({ status: "enabled" }),
      },
      {
        key: "fake.paused",
        label: "Pa",
        domain: "x",
        specRefs: [],
        gate: "G",
        releaseProfiles: [],
        dependencies: [],
        ownerRole: "admin",
        lifecycle: "in_development",
        implementationVersion: "1",
        pauseBehavior: "n/a",
        evidence: [],
        nextAction: "",
        evaluate: () => ({ status: "enabled" }),
      },
      {
        key: "fake.old",
        label: "D",
        domain: "x",
        specRefs: [],
        gate: "G",
        releaseProfiles: [],
        dependencies: [],
        ownerRole: "admin",
        lifecycle: "deprecated",
        implementationVersion: "1",
        pauseBehavior: "n/a",
        evidence: [],
        nextAction: "",
      },
    ];
    const cfg = config({ CAPABILITY_PAUSES: "fake.paused" });
    const v = computeCapabilities({ config: cfg, authPolicy: null }, fake);
    expect(Object.fromEntries([...v].map(([k, x]) => [k, x.state]))).toEqual({
      "fake.base": "Enabled",
      "fake.planned": "Planned",
      "fake.ready": "Ready",
      "fake.config": "Needs configuration",
      "fake.blocked": "Blocked",
      "fake.paused": "Paused",
      "fake.old": "Deprecated",
    });
    const cyclic: CapabilityDef[] = [
      { ...fake[0]!, key: "fake.a", dependencies: ["fake.b"] },
      { ...fake[0]!, key: "fake.b", dependencies: ["fake.a"] },
    ];
    expect(() => computeCapabilities({ config: cfg, authPolicy: null }, cyclic)).toThrow(/cycle/);
  });
});
