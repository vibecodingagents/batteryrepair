import { describe, expect, it } from "vitest";
import { redact } from "../../src/lib/logging";
import { cacheClassFor, cacheControlValue, mergeCsp } from "../../src/lib/security/headers";
import {
  isPrivatePath,
  portalForPath,
  RESERVED_ROOT_SLUGS,
  safeReturnPath,
} from "../../src/lib/security/paths";

describe("log redaction", () => {
  it("redacts sensitive keys and masks PII-looking strings", () => {
    const out = redact({
      email: "a@b.co",
      password: "x",
      nested: {
        phone: "+919876543210",
        note: "call +91 98765 43210 or mail z@y.in",
        authorization: "Bearer abc.def",
      },
      status: 200,
    }) as { email: string; password: string; status: number; nested: Record<string, string> };
    expect(out.email).toBe("[redacted]");
    expect(out.password).toBe("[redacted]");
    expect(out.nested.phone).toBe("[redacted]");
    expect(out.nested.authorization).toBe("[redacted]");
    expect(out.nested.note).not.toMatch(/98765|z@y\.in/);
    expect(out.status).toBe(200);
  });

  it("does not serialize error messages or stacks", () => {
    expect(redact({ err: new Error("user a@b.co failed") })).toEqual({ err: { name: "Error" } });
  });
});

describe("path classification", () => {
  it("treats portals, auth and APIs as private", () => {
    for (const p of [
      "/admin",
      "/admin/leads",
      "/staff/jobs",
      "/vendor/leads",
      "/my-account",
      "/login",
      "/mfa",
      "/api/v1/health",
      "/checkout",
      "/ADMIN",
    ]) {
      expect(isPrivatePath(p)).toBe(true);
    }
    for (const p of [
      "/",
      "/battery-repair",
      "/karnataka/bangalore",
      "/administration-guide",
      "/vendors-info",
    ]) {
      expect(isPrivatePath(p)).toBe(false);
    }
  });

  it("maps portals", () => {
    expect(portalForPath("/admin/x")).toBe("admin");
    expect(portalForPath("/vendor")).toBe("vendor");
    expect(portalForPath("/my-account/orders")).toBe("customer");
    expect(portalForPath("/")).toBeNull();
  });

  it("only allows same-origin relative return paths", () => {
    expect(safeReturnPath("/admin?x=1")).toBe("/admin?x=1");
    for (const bad of [
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "javascript:alert(1)",
      "admin",
      null,
      "",
    ]) {
      expect(safeReturnPath(bad, "/")).toBe("/");
    }
  });

  it("reserves portal and auth slugs from the state namespace", () => {
    for (const s of [
      "admin",
      "vendor",
      "login",
      "developers",
      "api",
      "battery-repair",
      "my-account",
    ])
      expect(RESERVED_ROOT_SLUGS.has(s)).toBe(true);
  });
});

describe("security headers and caching", () => {
  it("merges header-only directives into Astro's hashed CSP without duplicating", () => {
    const merged = mergeCsp("script-src 'self' 'sha256-abc'; style-src 'self';");
    expect(merged).toContain("script-src 'self' 'sha256-abc'");
    expect(merged).toContain("frame-ancestors 'none'");
    expect(merged).toContain("object-src 'none'");
    expect(merged.match(/default-src/g)).toHaveLength(1);
    expect(mergeCsp(merged)).toBe(merged);
  });

  it("never allows shared caching for private paths or cookie-setting responses", () => {
    expect(cacheClassFor("/admin", new Response("x"))).toBe("private-no-store");
    expect(cacheClassFor("/", new Response("x", { headers: { "set-cookie": "a=b" } }))).toBe(
      "private-no-store",
    );
    expect(cacheClassFor("/", new Response("x"))).toBe("public-revalidate");
    expect(cacheControlValue("private-no-store")).toBe("private, no-store");
  });
});
