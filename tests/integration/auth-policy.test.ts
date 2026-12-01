import { env } from "cloudflare:test";
import type { APIContext } from "astro";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  configFingerprint,
  DESIRED_DEFAULTS,
  providerReadiness,
  publicCapabilities,
} from "../../src/domains/auth-policy/policy";
import {
  loadEffectivePolicy,
  loadStoredPolicy,
  PolicyChangeRejected,
  savePolicy,
  validatePolicyChange,
} from "../../src/domains/auth-policy/repository";
import { handleAuthRequest } from "../../src/lib/auth/gate";
import { parseServerConfig } from "../../src/lib/env";
import { consumeRate } from "../../src/lib/security/rate-limit";
import { verifyTurnstile } from "../../src/lib/security/turnstile";
import {
  GET as getSettings,
  PATCH as patchSettings,
} from "../../src/pages/api/v1/admin/settings/authentication/index";
import { actor, insertUser } from "../helpers/fixtures";
import { AuthClient, ORIGIN, testConfig } from "../helpers/auth-client";

const SEED_JSON = JSON.stringify(DESIRED_DEFAULTS);

async function resetPolicy() {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM idempotency_keys"),
    env.DB.prepare(
      "INSERT INTO auth_policy (id, schema_version, version, flags_json, updated_by, updated_at) VALUES ('singleton',1,1,?,'test',0) ON CONFLICT(id) DO UPDATE SET flags_json = excluded.flags_json, version = (SELECT coalesce(max(version), 0) + 1 FROM auth_policy_audit)",
    ).bind(SEED_JSON),
  ]);
  return (await loadStoredPolicy(env.DB)).version;
}

function call(path: string, init: RequestInit & { ip?: string } = {}) {
  const headers = new Headers(init.headers);
  headers.set("origin", ORIGIN);
  headers.set("cf-connecting-ip", init.ip ?? `198.51.100.${Math.floor(Math.random() * 250) + 1}`);
  return handleAuthRequest(new Request(`${ORIGIN}/api/auth${path}`, { ...init, headers }), {
    db: env.DB,
    config: testConfig(),
  });
}

function apiContext(request: Request, a: ReturnType<typeof actor> | null): APIContext {
  return {
    request,
    locals: { actor: a, config: testConfig(), requestId: "test-req", session: null },
  } as unknown as APIContext;
}

function patchRequest(body: unknown, opts: { origin?: string; key?: string | null } = {}) {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    origin: opts.origin ?? ORIGIN,
  };
  if (opts.key !== null) headers["idempotency-key"] = opts.key ?? crypto.randomUUID();
  return new Request(`${ORIGIN}/api/v1/admin/settings/authentication`, {
    method: "PATCH",
    headers,
    body: JSON.stringify(body),
  });
}

describe("seeded policy and effective state (doc 50 §2, §8)", () => {
  beforeEach(resetPolicy);

  it("seeds the doc 50 desired defaults; OTP off and planned; Google needs configuration", async () => {
    const p = await loadEffectivePolicy(env.DB, testConfig());
    expect(p.methods.auth_email_password).toMatchObject({
      desired: true,
      effective: true,
      readiness: "ready_synthetic",
    });
    expect(p.methods.auth_google).toMatchObject({
      desired: true,
      effective: false,
      readiness: "not_configured",
    });
    for (const k of ["auth_email_otp", "auth_sms", "auth_whatsapp_otp"] as const) {
      expect(p.methods[k]).toMatchObject({
        desired: false,
        effective: false,
        implemented: false,
        readiness: "planned",
      });
    }
    // Guest booking is released by INQUIRY-CRM and depends on abuse protection.
    expect(p.methods.auth_guest_booking).toMatchObject({
      desired: true,
      effective: true,
      implemented: true,
      readiness: "ready_synthetic",
    });
    expect(p.methods.auth_guest_checkout).toMatchObject({
      effective: false,
      readiness: "blocked_dependency",
    });
    expect(p.methods.privileged_mfa).toMatchObject({ locked: true, effective: true });
  });

  it("public capabilities expose only safe booleans", async () => {
    const caps = publicCapabilities(await loadEffectivePolicy(env.DB, testConfig()));
    expect(caps).toEqual({
      emailPassword: true,
      google: false,
      passwordReset: true,
      guestBooking: true,
      guestCheckout: false,
    });
  });

  it("environment emergency stop forces a method off", async () => {
    const config = parseServerConfig({
      ...(env as unknown as Record<string, unknown>),
      AUTH_DISABLED_METHODS: "auth_email_password",
    });
    const p = await loadEffectivePolicy(env.DB, config);
    expect(p.methods.auth_email_password.effective).toBe(false);
    expect(p.methods.auth_email_password.reason).toMatch(/emergency stop/);
  });

  it("migration seed never overwrites an operator's saved policy", async () => {
    await env.DB.prepare("UPDATE auth_policy SET flags_json = ? WHERE id = 'singleton'")
      .bind(JSON.stringify({ ...DESIRED_DEFAULTS, auth_google: false }))
      .run();
    // Re-running the seed statement (as a re-applied migration would) is a no-op.
    await env.DB.prepare(
      "INSERT INTO auth_policy (id, schema_version, version, flags_json, updated_by, updated_at) VALUES ('singleton',1,1,?,'migration:0003',0) ON CONFLICT(id) DO NOTHING",
    )
      .bind(SEED_JSON)
      .run();
    expect((await loadStoredPolicy(env.DB)).desired.auth_google).toBe(false);
  });
});

describe("provider readiness outside local/test", () => {
  const staging = (extra: Record<string, string> = {}) =>
    parseServerConfig({
      APP_ENV: "staging",
      APP_BASE_URL: "https://staging.example.test",
      BETTER_AUTH_URL: "https://staging.example.test",
      BETTER_AUTH_SECRET: "s".repeat(40),
      ...extra,
    });

  it("unconfigured providers are not ready; configured ones need explicit matching approval", async () => {
    expect(await providerReadiness("google", staging(), undefined)).toBe("not_configured");
    const cfg = staging({
      GOOGLE_CLIENT_ID: "client-id-1234567",
      GOOGLE_CLIENT_SECRET: "client-secret-1234567",
    });
    expect(await providerReadiness("google", cfg, undefined)).toBe("needs_review");
    const fp = await configFingerprint("google", cfg);
    expect(
      await providerReadiness("google", cfg, {
        status: "ready",
        configFingerprint: fp,
        approvalExpiry: null,
        approvedAt: 1,
      }),
    ).toBe("ready");
    expect(
      await providerReadiness("google", cfg, {
        status: "ready",
        configFingerprint: "stale",
        approvalExpiry: null,
        approvedAt: 1,
      }),
    ).toBe("needs_review");
    expect(
      await providerReadiness("google", cfg, {
        status: "ready",
        configFingerprint: fp,
        approvalExpiry: Date.now() - 1,
        approvedAt: 1,
      }),
    ).toBe("needs_review");
  });

  it("never claims the live email sender ready while its adapter is Planned", async () => {
    expect(
      await providerReadiness("email_sender", staging({ RESEND_API_KEY: "re_test_key_123456" }), {
        status: "ready",
        configFingerprint: "x",
        approvalExpiry: null,
        approvedAt: 1,
      }),
    ).toBe("planned");
  });

  it("Turnstile fails closed without keys in staging and validates hostname/action/freshness with keys", async () => {
    expect(await verifyTurnstile(staging(), "anything", { action: "sign_up" })).toEqual({
      ok: false,
      reason: "unavailable",
    });
    const cfg = staging({
      TURNSTILE_SECRET_KEY: "secret-key-123456",
      PUBLIC_TURNSTILE_SITE_KEY: "site-key-123456",
    });
    const reply = (body: unknown) =>
      (async () => new Response(JSON.stringify(body))) as unknown as typeof fetch;
    const fresh = new Date().toISOString();
    expect(
      await verifyTurnstile(cfg, "tok", {
        action: "sign_up",
        fetcher: reply({
          success: true,
          hostname: "staging.example.test",
          action: "sign_up",
          challenge_ts: fresh,
        }),
      }),
    ).toEqual({ ok: true });
    expect(
      (
        await verifyTurnstile(cfg, "tok", {
          action: "sign_up",
          fetcher: reply({
            success: true,
            hostname: "evil.example",
            action: "sign_up",
            challenge_ts: fresh,
          }),
        })
      ).ok,
    ).toBe(false);
    expect(
      (
        await verifyTurnstile(cfg, "tok", {
          action: "sign_up",
          fetcher: reply({
            success: true,
            hostname: "staging.example.test",
            action: "password_reset",
            challenge_ts: fresh,
          }),
        })
      ).ok,
    ).toBe(false);
    expect(
      (await verifyTurnstile(cfg, "tok", { action: "sign_up", fetcher: reply({ success: false }) }))
        .ok,
    ).toBe(false);
    const boom = (async () => {
      throw new Error("network");
    }) as unknown as typeof fetch;
    expect(await verifyTurnstile(cfg, "tok", { action: "sign_up", fetcher: boom })).toEqual({
      ok: false,
      reason: "unavailable",
    });
  });
});

describe("auth route gate (direct library route bypass)", () => {
  beforeEach(resetPolicy);

  it("denies unreviewed and MFA-weakening library routes", async () => {
    for (const path of [
      "/two-factor/disable",
      "/two-factor/send-otp",
      "/delete-user",
      "/change-email",
      "/unlink-account",
      "/get-access-token",
      "/totally-unknown",
      "/callback/github",
    ]) {
      const res = await call(path, {
        method: "POST",
        body: "{}",
        headers: { "content-type": "application/json" },
      });
      expect(res.status, path).toBe(404);
    }
  });

  it("denies Google routes while Google is not effective", async () => {
    expect(
      (
        await call("/sign-in/social", {
          method: "POST",
          body: JSON.stringify({ provider: "google" }),
          headers: { "content-type": "application/json" },
        })
      ).status,
    ).toBe(403);
    expect((await call("/callback/google?code=x&state=y")).status).toBe(403);
  });

  it("requires Turnstile on sign-up and password reset requests", async () => {
    const c = new AuthClient();
    c.turnstileToken = null;
    expect(
      (
        await c.post("/sign-up/email", {
          email: "t1@example.test",
          password: "a-long-password-123",
          name: "T",
        })
      ).status,
    ).toBe(400);
    c.turnstileToken = "forged";
    expect(
      (
        await c.post("/request-password-reset", {
          email: "t1@example.test",
          redirectTo: "/reset-password",
        })
      ).status,
    ).toBe(400);
  });

  it("rate limits sign-ups per IP", async () => {
    const c = new AuthClient();
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      statuses.push(
        (
          await c.post("/sign-up/email", {
            email: `rl${i}-${c.ip}@example.test`,
            password: "a-long-password-123",
            name: "R",
          })
        ).status,
      );
    }
    expect(statuses.slice(0, 5).every((s) => s === 200)).toBe(true);
    expect(statuses[5]).toBe(429);
  });

  it("atomic counter: concurrent hits never exceed the limit", async () => {
    const rule = { scope: "test:race", limit: 5, windowMs: 60_000 };
    const results = await Promise.all(
      Array.from({ length: 20 }, () => consumeRate(env.DB, "secret-for-test", rule, "same-ip")),
    );
    expect(results.filter(Boolean)).toHaveLength(5);
    const stored = await env.DB.prepare("SELECT scope_key_hash FROM auth_rate_buckets").all<{
      scope_key_hash: string;
    }>();
    expect(stored.results.every((r) => !r.scope_key_hash.includes("same-ip"))).toBe(true);
  });

  it("customer sign-up is blocked when the method is off; customer sign-in looks like bad credentials; privileged sign-in still works", async () => {
    const cust = new AuthClient();
    await cust.post("/sign-up/email", {
      email: "off-cust@example.test",
      password: "a-long-password-123",
      name: "C",
    });
    await env.DB.prepare(
      "UPDATE user SET email_verified = 1 WHERE email = 'off-cust@example.test'",
    ).run();
    const adminId = await insertUser("off-admin");
    const adminEmail = (await env.DB.prepare("SELECT email FROM user WHERE id = ?")
      .bind(adminId)
      .first<{ email: string }>())!.email;
    // Give the admin a real credential via sign-up flow equivalent: reuse the customer path, then grant role.
    const adminClient = new AuthClient();
    await env.DB.prepare("DELETE FROM user WHERE id = ?").bind(adminId).run();
    await adminClient.post("/sign-up/email", {
      email: adminEmail,
      password: "a-long-password-123",
      name: "A",
    });
    const newAdmin = (await env.DB.prepare("SELECT id FROM user WHERE email = ?")
      .bind(adminEmail)
      .first<{ id: string }>())!;
    await env.DB.batch([
      env.DB.prepare("UPDATE user SET email_verified = 1 WHERE id = ?").bind(newAdmin.id),
      env.DB.prepare(
        "INSERT INTO role_memberships (id,user_id,role,branch_scope,active,created_at,updated_at) VALUES (?,?,'admin','',1,0,0)",
      ).bind(crypto.randomUUID(), newAdmin.id),
    ]);

    await env.DB.prepare("UPDATE auth_policy SET flags_json = ? WHERE id = 'singleton'")
      .bind(JSON.stringify({ ...DESIRED_DEFAULTS, auth_email_password: false }))
      .run();

    const blocked = await new AuthClient().post("/sign-up/email", {
      email: "new@example.test",
      password: "a-long-password-123",
      name: "N",
    });
    expect(blocked.status).toBe(403);
    const custSignIn = await new AuthClient().post("/sign-in/email", {
      email: "off-cust@example.test",
      password: "a-long-password-123",
    });
    const wrong = await new AuthClient().post("/sign-in/email", {
      email: "nobody@example.test",
      password: "wrong-password-xyz",
    });
    expect(custSignIn.status).toBe(401);
    expect(custSignIn.data).toEqual(wrong.data);
    const adminSignIn = await new AuthClient().post("/sign-in/email", {
      email: adminEmail,
      password: "a-long-password-123",
    });
    expect(adminSignIn.status).toBe(200);
  });

  it("fails closed for new sign-ins when policy is invalid, but session routes still answer", async () => {
    await env.DB.prepare(
      "UPDATE auth_policy SET flags_json = '{\"auth_email_password\":true,\"evil\":true}' WHERE id = 'singleton'",
    ).run();
    const c = new AuthClient();
    expect(
      (
        await c.post("/sign-up/email", {
          email: "x@example.test",
          password: "a-long-password-123",
          name: "X",
        })
      ).status,
    ).toBe(503);
    expect(
      (await c.post("/sign-in/email", { email: "x@example.test", password: "a-long-password-123" }))
        .status,
    ).toBe(503);
    expect((await c.get("/get-session")).status).toBe(200);
  });
});

describe("policy changes (doc 50 §4)", () => {
  let version: number;
  beforeEach(async () => {
    version = await resetPolicy();
  });

  it("rejects unknown keys, locked controls, unimplemented OTP and removing the last method", async () => {
    const reject = async (changes: Record<string, unknown>) => {
      try {
        await validatePolicyChange(env.DB, DESIRED_DEFAULTS, changes);
        return "accepted";
      } catch (e) {
        return (e as PolicyChangeRejected).code;
      }
    };
    expect(await reject({ evil: true })).toBe("invalid_change");
    expect(await reject({ privileged_mfa: false })).toBe("locked_key");
    expect(await reject({ auth_verify_email: false })).toBe("locked_key");
    expect(await reject({ auth_sms: true })).toBe("not_implemented");
    expect(await reject({ auth_google: true })).toBe("no_change");
    expect(await reject({ auth_email_password: false, auth_google: false })).toBe(
      "last_customer_method",
    );
  });

  it("refuses to strand existing password-only customers", async () => {
    await new AuthClient().post("/sign-up/email", {
      email: "strand@example.test",
      password: "a-long-password-123",
      name: "S",
    });
    await expect(
      validatePolicyChange(env.DB, DESIRED_DEFAULTS, { auth_email_password: false }),
    ).rejects.toMatchObject({ code: "would_strand_accounts" });
  });

  it("saves atomically with audit; stale or concurrent saves cannot both win", async () => {
    const next = { ...DESIRED_DEFAULTS, auth_guest_checkout: false };
    const base = {
      before: DESIRED_DEFAULTS,
      next,
      actorId: "u-admin",
      reason: "test change",
      requestId: "r",
    };
    const results = await Promise.allSettled([
      savePolicy(env.DB, {
        ...base,
        expectedVersion: version,
        idempotencyKey: crypto.randomUUID(),
      }),
      savePolicy(env.DB, {
        ...base,
        expectedVersion: version,
        idempotencyKey: crypto.randomUUID(),
      }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const audits = await env.DB.prepare(
      "SELECT count(*) n FROM auth_policy_audit WHERE version = ?",
    )
      .bind(version + 1)
      .first<{ n: number }>();
    expect(audits?.n).toBe(1);
    await expect(env.DB.prepare("UPDATE auth_policy_audit SET reason = 'x'").run()).rejects.toThrow(
      /append-only/,
    );
  });

  it("rolls back the policy update when the audit/idempotency write fails", async () => {
    const key = crypto.randomUUID();
    await env.DB.prepare(
      "INSERT INTO idempotency_keys (key, scope, result_ref, created_at, expires_at) VALUES (?, 'other', '1', 0, 0)",
    )
      .bind(key)
      .run();
    await expect(
      savePolicy(env.DB, {
        expectedVersion: version,
        before: DESIRED_DEFAULTS,
        next: { ...DESIRED_DEFAULTS, auth_guest_checkout: false },
        actorId: "a",
        reason: "dup key",
        requestId: "r",
        idempotencyKey: key,
      }),
    ).rejects.toThrow();
    expect((await loadStoredPolicy(env.DB)).version).toBe(version);
  });
});

describe("settings API authorization (doc 50 §4, §8)", () => {
  let version: number;
  let adminId: string;
  beforeEach(async () => {
    version = await resetPolicy();
    adminId = await insertUser("sec-admin");
  });
  afterEach(() => undefined);

  const secAdmin = () =>
    actor(adminId, {
      roles: ["super_admin"],
      twoFactorEnabled: true,
      mfaAssured: true,
      mfaVerifiedAt: Date.now(),
    });

  it("denies anonymous, customers, non-security admins and unassured sessions", async () => {
    expect((await getSettings(apiContext(new Request(ORIGIN), null))).status).toBe(401);
    expect((await getSettings(apiContext(new Request(ORIGIN), actor(adminId)))).status).toBe(403);
    expect(
      (
        await getSettings(
          apiContext(
            new Request(ORIGIN),
            actor(adminId, { roles: ["admin"], twoFactorEnabled: true, mfaAssured: true }),
          ),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await getSettings(
          apiContext(
            new Request(ORIGIN),
            actor(adminId, { roles: ["super_admin"], twoFactorEnabled: true, mfaAssured: false }),
          ),
        )
      ).status,
    ).toBe(403);
    const ok = await getSettings(apiContext(new Request(ORIGIN), secAdmin()));
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as { methods: { key: string; readiness: string }[] };
    expect(JSON.stringify(body)).not.toMatch(/secret|password_hash|token/i);
  });

  it("writes require recent MFA, same origin, idempotency key and a reason", async () => {
    const good = {
      expectedVersion: version,
      changes: { auth_guest_checkout: false },
      reason: "Checkout not ready yet",
    };
    const stale = actor(adminId, {
      roles: ["super_admin"],
      twoFactorEnabled: true,
      mfaAssured: true,
      mfaVerifiedAt: Date.now() - 11 * 60_000,
    });
    expect((await patchSettings(apiContext(patchRequest(good), stale))).status).toBe(403);
    expect(
      (
        await patchSettings(
          apiContext(patchRequest(good, { origin: "https://evil.example" }), secAdmin()),
        )
      ).status,
    ).toBe(403);
    expect(
      (await patchSettings(apiContext(patchRequest(good, { key: null }), secAdmin()))).status,
    ).toBe(400);
    expect(
      (await patchSettings(apiContext(patchRequest({ ...good, reason: "" }), secAdmin()))).status,
    ).toBe(400);
  });

  it("saves, returns persisted state, replays idempotently and rejects stale/locked edits", async () => {
    const key = crypto.randomUUID();
    const body = {
      expectedVersion: version,
      changes: { auth_guest_checkout: false },
      reason: "Checkout not ready yet",
    };
    const res = await patchSettings(apiContext(patchRequest(body, { key }), secAdmin()));
    expect(res.status).toBe(200);
    const saved = (await res.json()) as {
      version: number;
      methods: { key: string; desired: boolean }[];
    };
    expect(saved.version).toBe(version + 1);
    expect(saved.methods.find((m) => m.key === "auth_guest_checkout")?.desired).toBe(false);

    const replay = await patchSettings(apiContext(patchRequest(body, { key }), secAdmin()));
    expect(((await replay.json()) as { replayed?: boolean }).replayed).toBe(true);
    expect((await loadStoredPolicy(env.DB)).version).toBe(version + 1);

    expect((await patchSettings(apiContext(patchRequest(body), secAdmin()))).status).toBe(409);
    const locked = await patchSettings(
      apiContext(
        patchRequest({
          expectedVersion: version + 1,
          changes: { privileged_mfa: false },
          reason: "try to weaken",
        }),
        secAdmin(),
      ),
    );
    expect(locked.status).toBe(422);
  });
});
