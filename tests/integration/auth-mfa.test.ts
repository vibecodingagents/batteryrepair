import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { drainCapturedAuthMessages } from "../../src/lib/auth/delivery";
import { stripSessionToken } from "../../src/lib/auth/response";
import { resolveActor } from "../../src/domains/identity/repository";
import { decidePortalAccess } from "../../src/domains/identity/policy";
import { AuthClient, ORIGIN, testAuth } from "../helpers/auth-client";
import { totpFromUri } from "../helpers/totp";

const PASSWORD = "correct-horse-battery-staple";

async function signUpAndVerify(email: string) {
  const c = new AuthClient();
  drainCapturedAuthMessages();
  const up = await c.post("/sign-up/email", {
    email,
    password: PASSWORD,
    name: "Synthetic Tester",
  });
  expect(up.status).toBe(200);
  const msg = drainCapturedAuthMessages().find((m) => m.kind === "verify_email" && m.to === email);
  expect(msg).toBeDefined();
  const verifyUrl = new URL(msg!.url);
  const res = await testAuth().handler(
    new Request(`${ORIGIN}${verifyUrl.pathname}${verifyUrl.search}`, {
      headers: { origin: ORIGIN },
    }),
  );
  expect([200, 302]).toContain(res.status);
  const user = await env.DB.prepare("SELECT id, email_verified FROM user WHERE email = ?")
    .bind(email)
    .first<{ id: string; email_verified: number }>();
  expect(user?.email_verified).toBe(1);
  return { client: c, userId: user!.id };
}

async function actorFor(c: AuthClient) {
  const s = await c.session();
  if (!s) return null;
  return resolveActor(env.DB, {
    sessionId: s.session.id,
    userId: s.user.id,
    emailVerified: s.user.emailVerified,
    twoFactorEnabled: s.user.twoFactorEnabled === true,
  });
}

async function grant(userId: string, role: string) {
  const now = Date.now();
  await env.DB.prepare(
    "INSERT INTO role_memberships (id,user_id,role,branch_scope,branch_id,active,granted_by,created_at,updated_at) VALUES (?,?,?,'',NULL,1,'test',?,?)",
  )
    .bind(crypto.randomUUID(), userId, role, now, now)
    .run();
}

describe("Better Auth on workerd + D1", () => {
  it("blocks sign-in until email is verified and creates a role-less profile", async () => {
    const c = new AuthClient();
    await c.post("/sign-up/email", {
      email: "unverified@example.test",
      password: PASSWORD,
      name: "U",
    });
    const signIn = await c.post("/sign-in/email", {
      email: "unverified@example.test",
      password: PASSWORD,
    });
    expect(signIn.status).toBe(403);
    expect(await c.session()).toBeNull();
    const profile = await env.DB.prepare(
      "SELECT p.status FROM profiles p JOIN user u ON u.id = p.id WHERE u.email = ?",
    )
      .bind("unverified@example.test")
      .first();
    expect(profile).toEqual({ status: "active" });
    const roles = await env.DB.prepare(
      "SELECT count(*) n FROM role_memberships rm JOIN user u ON u.id = rm.user_id WHERE u.email = ?",
    )
      .bind("unverified@example.test")
      .first();
    expect(roles?.n).toBe(0);
  });

  it("uses generic errors for wrong password and unknown account (no enumeration)", async () => {
    await signUpAndVerify("known@example.test");
    const c = new AuthClient();
    const wrong = await c.post("/sign-in/email", {
      email: "known@example.test",
      password: "wrong-password-123",
    });
    const unknown = await c.post("/sign-in/email", {
      email: "nobody@example.test",
      password: "wrong-password-123",
    });
    expect(wrong.status).toBe(unknown.status);
    expect(wrong.data).toEqual(unknown.data);
  });

  it("customer password session can reach the customer portal but not admin", async () => {
    const { client } = await signUpAndVerify("cust@example.test");
    const signIn = await client.post("/sign-in/email", {
      email: "cust@example.test",
      password: PASSWORD,
    });
    expect(signIn.status).toBe(200);
    const actor = await actorFor(client);
    expect(decidePortalAccess(actor, "customer")).toEqual({ allow: true });
    expect(decidePortalAccess(actor, "admin")).toEqual({ allow: false, reason: "forbidden" });
  });

  it("privileged access requires TOTP enrollment and a TOTP-verified session", async () => {
    const { client, userId } = await signUpAndVerify("admin@example.test");
    await grant(userId, "admin");
    await client.post("/sign-in/email", { email: "admin@example.test", password: PASSWORD });

    // Password-only session: enrollment required, no portal access.
    expect(decidePortalAccess(await actorFor(client), "admin")).toEqual({
      allow: false,
      reason: "mfa_enrollment_required",
    });

    // Enrollment: enabling 2FA alone grants nothing until a code is verified.
    const enable = await client.post<{ totpURI: string; backupCodes: string[] }>(
      "/two-factor/enable",
      { password: PASSWORD },
    );
    expect(enable.status).toBe(200);
    expect(enable.data.backupCodes.length).toBeGreaterThan(0);
    const bad = await client.post("/two-factor/verify-totp", { code: "000000" });
    expect(bad.status).toBe(401);
    expect(decidePortalAccess(await actorFor(client), "admin").allow).toBe(false);

    const ok = await client.post("/two-factor/verify-totp", {
      code: await totpFromUri(enable.data.totpURI),
    });
    expect(ok.status).toBe(200);
    const enrolled = await actorFor(client);
    expect(enrolled?.twoFactorEnabled).toBe(true);
    expect(enrolled?.mfaAssured).toBe(true);
    expect(decidePortalAccess(enrolled, "admin")).toEqual({ allow: true });

    // Fresh sign-in: password step yields no session, only a 2FA challenge.
    const c2 = new AuthClient();
    const step1 = await c2.post<{ twoFactorRedirect?: boolean }>("/sign-in/email", {
      email: "admin@example.test",
      password: PASSWORD,
    });
    expect(step1.data.twoFactorRedirect).toBe(true);
    expect(await c2.session()).toBeNull();
    const wrong = await c2.post("/two-factor/verify-totp", { code: "123456" });
    expect(wrong.status).toBe(401);
    const step2 = await c2.post("/two-factor/verify-totp", {
      code: await totpFromUri(enable.data.totpURI),
    });
    expect(step2.status).toBe(200);
    expect(decidePortalAccess(await actorFor(c2), "admin")).toEqual({ allow: true });

    // Sign-out revokes the session in D1 immediately.
    await c2.post("/sign-out", {});
    expect(await c2.session()).toBeNull();
  });

  it("a session not created through TOTP is never assured, even for an enrolled admin", async () => {
    const { client, userId } = await signUpAndVerify("admin2@example.test");
    await grant(userId, "admin");
    await client.post("/sign-in/email", { email: "admin2@example.test", password: PASSWORD });
    const enable = await client.post<{ totpURI: string }>("/two-factor/enable", {
      password: PASSWORD,
    });
    await client.post("/two-factor/verify-totp", { code: await totpFromUri(enable.data.totpURI) });
    // Simulate a non-TOTP login path (e.g. future passwordless/social) by
    // creating a session directly through the internal adapter.
    const ctx = await testAuth().$context;
    const rogue = await ctx.internalAdapter.createSession(userId);
    const actor = await resolveActor(env.DB, {
      sessionId: rogue.id,
      userId,
      emailVerified: true,
      twoFactorEnabled: true,
    });
    expect(decidePortalAccess(actor, "admin")).toEqual({ allow: false, reason: "mfa_required" });
  });

  it("suspended profile is denied every portal even with a valid session", async () => {
    const { client, userId } = await signUpAndVerify("susp@example.test");
    await client.post("/sign-in/email", { email: "susp@example.test", password: PASSWORD });
    await env.DB.prepare("UPDATE profiles SET status = 'suspended' WHERE id = ?")
      .bind(userId)
      .run();
    expect(decidePortalAccess(await actorFor(client), "customer")).toEqual({
      allow: false,
      reason: "suspended",
    });
  });

  it("revoked membership takes effect on the next request (no cached roles)", async () => {
    const { client, userId } = await signUpAndVerify("staff@example.test");
    await grant(userId, "staff");
    await client.post("/sign-in/email", { email: "staff@example.test", password: PASSWORD });
    const enable = await client.post<{ totpURI: string }>("/two-factor/enable", {
      password: PASSWORD,
    });
    await client.post("/two-factor/verify-totp", { code: await totpFromUri(enable.data.totpURI) });
    expect(decidePortalAccess(await actorFor(client), "staff")).toEqual({ allow: true });
    await env.DB.prepare("UPDATE role_memberships SET active = 0 WHERE user_id = ?")
      .bind(userId)
      .run();
    expect(decidePortalAccess(await actorFor(client), "staff")).toEqual({
      allow: false,
      reason: "forbidden",
    });
  });

  it("rejects cross-origin auth POSTs", async () => {
    const res = await testAuth().handler(
      new Request(`${ORIGIN}/api/auth/sign-in/email`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://evil.example",
          cookie: "x=y",
        },
        body: JSON.stringify({ email: "known@example.test", password: PASSWORD }),
      }),
    );
    expect(res.status).toBe(403);
  });

  it("strips the session token from JSON bodies while keeping the HttpOnly cookie", async () => {
    await signUpAndVerify("strip@example.test");
    const raw = await testAuth().handler(
      new Request(`${ORIGIN}/api/auth/sign-in/email`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN },
        body: JSON.stringify({ email: "strip@example.test", password: PASSWORD }),
      }),
    );
    const stripped = await stripSessionToken(raw);
    const body = (await stripped.json()) as Record<string, unknown>;
    expect(body).not.toHaveProperty("token");
    const cookies = stripped.headers.getSetCookie();
    expect(cookies.some((c) => /session_token=/.test(c) && /HttpOnly/i.test(c))).toBe(true);
  });
});
