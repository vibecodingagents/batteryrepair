import { env } from "cloudflare:test";
import { expect } from "vitest";
import { drainCapturedAuthMessages } from "../../src/lib/auth/delivery";
import { handleAuthRequest } from "../../src/lib/auth/gate";
import { resolveActor } from "../../src/domains/identity/repository";
import { AuthClient, ORIGIN, testConfig } from "./auth-client";
import { totpFromUri } from "./totp";

export const PASSWORD = "correct-horse-battery-staple";

export async function signUpAndVerify(email: string) {
  const client = new AuthClient();
  drainCapturedAuthMessages();
  const up = await client.post("/sign-up/email", {
    email,
    password: PASSWORD,
    name: "Synthetic Tester",
  });
  expect(up.status).toBe(200);
  const msg = drainCapturedAuthMessages().find((m) => m.kind === "verify_email" && m.to === email);
  expect(msg).toBeDefined();
  const u = new URL(msg!.url);
  await handleAuthRequest(
    new Request(`${ORIGIN}${u.pathname}${u.search}`, { headers: { origin: ORIGIN } }),
    { db: env.DB, config: testConfig() },
  );
  const user = await env.DB.prepare("SELECT id FROM user WHERE email = ?")
    .bind(email)
    .first<{ id: string }>();
  return { client, userId: user!.id };
}

/** Sign up, verify, sign in, enroll TOTP and verify it in this session. */
export async function enrolledClient(email: string) {
  const { client, userId } = await signUpAndVerify(email);
  await client.post("/sign-in/email", { email, password: PASSWORD });
  const enable = await client.post<{ totpURI: string }>("/two-factor/enable", {
    password: PASSWORD,
  });
  const ok = await client.post("/two-factor/verify-totp", {
    code: await totpFromUri(enable.data.totpURI),
  });
  expect(ok.status).toBe(200);
  return { client, userId, totpURI: enable.data.totpURI };
}

export async function actorFor(c: AuthClient) {
  const s = await c.session();
  if (!s) return null;
  return resolveActor(env.DB, {
    sessionId: s.session.id,
    userId: s.user.id,
    emailVerified: s.user.emailVerified,
    twoFactorEnabled: s.user.twoFactorEnabled === true,
  });
}
