import { loadEffectivePolicy, PolicyUnavailableError } from "../../domains/auth-policy/repository";
import type { EffectivePolicy, PolicyKey } from "../../domains/auth-policy/policy";
import type { ServerConfig } from "../env";
import { createLogger } from "../logging";
import { consumeRate, type RateRule } from "../security/rate-limit";
import { verifyTurnstile } from "../security/turnstile";
import { getAuth, type AuthDeps } from "./index";
import { stripSessionToken } from "./response";

/**
 * Policy gate in front of EVERY Better Auth route (doc 50 §4): rendered
 * buttons are not the control. Each library path is explicitly classified;
 * unknown/unreviewed paths are denied by default.
 */
type Rule =
  | { kind: "allow" }
  | { kind: "deny" }
  | {
      kind: "method";
      method: PolicyKey;
      /** Allow when a pending owner grant / privileged invite matches the body email. */
      allowPendingPrivileged?: boolean;
      turnstile?: string;
      rate?: { ip?: RateRule; email?: RateRule };
    }
  | { kind: "password_sign_in"; rate: { ip: RateRule; email: RateRule } };

const MIN = 60_000;
const HOUR = 60 * MIN;

const RULES: Record<string, Rule> = {
  "/sign-up/email": {
    kind: "method",
    method: "auth_email_password",
    allowPendingPrivileged: true,
    turnstile: "sign_up",
    rate: {
      ip: { scope: "signup:ip", limit: 5, windowMs: 10 * MIN },
      email: { scope: "signup:email", limit: 3, windowMs: HOUR },
    },
  },
  "/sign-in/email": {
    kind: "password_sign_in",
    rate: {
      ip: { scope: "signin:ip", limit: 20, windowMs: 10 * MIN },
      email: { scope: "signin:email", limit: 10, windowMs: 10 * MIN },
    },
  },
  "/request-password-reset": {
    kind: "method",
    method: "auth_password_reset",
    turnstile: "password_reset",
    rate: {
      ip: { scope: "reset:ip", limit: 5, windowMs: HOUR },
      email: { scope: "reset:email", limit: 3, windowMs: HOUR },
    },
  },
  "/reset-password": {
    kind: "method",
    method: "auth_password_reset",
    rate: { ip: { scope: "reset-submit:ip", limit: 10, windowMs: HOUR } },
  },
  "/reset-password/:token": { kind: "method", method: "auth_password_reset" },
  "/verify-email": {
    kind: "method",
    method: "auth_verify_email",
    rate: { ip: { scope: "verify:ip", limit: 30, windowMs: HOUR } },
  },
  "/send-verification-email": {
    kind: "method",
    method: "auth_verify_email",
    turnstile: "resend_verification",
    rate: {
      ip: { scope: "resend-verify:ip", limit: 5, windowMs: HOUR },
      email: { scope: "resend-verify:email", limit: 3, windowMs: HOUR },
    },
  },
  "/sign-in/social": {
    kind: "method",
    method: "auth_google",
    rate: { ip: { scope: "social:ip", limit: 20, windowMs: 10 * MIN } },
  },
  "/callback/google": { kind: "method", method: "auth_google" },
  "/link-social": { kind: "method", method: "auth_google" },
  // Session management and own-account operations.
  "/get-session": { kind: "allow" },
  "/sign-out": { kind: "allow" },
  "/list-sessions": { kind: "allow" },
  // Token-addressed revocation would require exposing other sessions' tokens.
  "/revoke-session": { kind: "deny" },
  "/revoke-sessions": { kind: "allow" },
  "/revoke-other-sessions": { kind: "allow" },
  "/list-accounts": { kind: "allow" },
  "/update-user": { kind: "allow" },
  "/change-password": { kind: "allow" },
  "/verify-password": { kind: "allow" },
  "/ok": { kind: "allow" },
  "/error": { kind: "allow" },
  // Authenticator (TOTP) — privileged MFA.
  "/two-factor/enable": { kind: "allow" },
  "/two-factor/get-totp-uri": { kind: "allow" },
  "/two-factor/verify-totp": { kind: "allow" },
  "/two-factor/generate-backup-codes": { kind: "allow" },
  "/two-factor/verify-backup-code": { kind: "allow" },
  // MFA can never be switched off by a user; OTP-based 2FA is not configured.
  "/two-factor/disable": { kind: "deny" },
  "/two-factor/send-otp": { kind: "deny" },
  "/two-factor/verify-otp": { kind: "deny" },
  // Not reviewed for launch: contact change, deletion (privacy-request flow),
  // unlinking, provider token access.
  "/change-email": { kind: "deny" },
  "/delete-user": { kind: "deny" },
  "/delete-user/callback": { kind: "deny" },
  "/unlink-account": { kind: "deny" },
  "/get-access-token": { kind: "deny" },
  "/refresh-token": { kind: "deny" },
  "/account-info": { kind: "deny" },
  "/update-session": { kind: "deny" },
};

export function classifyAuthPath(pathname: string): { route: string; rule: Rule } {
  const prefix = "/api/auth";
  if (!pathname.startsWith(`${prefix}/`) || pathname.includes("..") || pathname.includes("//")) {
    return { route: "?", rule: { kind: "deny" } };
  }
  const sub = pathname.slice(prefix.length).replace(/\/$/, "");
  if (RULES[sub]) return { route: sub, rule: RULES[sub] };
  if (/^\/reset-password\/[A-Za-z0-9_-]{8,256}$/.test(sub))
    return { route: "/reset-password/:token", rule: RULES["/reset-password/:token"]! };
  return { route: sub, rule: { kind: "deny" } };
}

function deny(status: number, code: string, extra: Record<string, string> = {}): Response {
  return new Response(
    JSON.stringify({ code, message: "This sign-in option is not available right now." }),
    {
      status,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "private, no-store",
        ...extra,
      },
    },
  );
}

/** Same shape as Better Auth's invalid-credentials response (anti-enumeration). */
function invalidCredentials(): Response {
  return new Response(
    JSON.stringify({ code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" }),
    {
      status: 401,
      headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" },
    },
  );
}

export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length >= 3 && email.length <= 254 && /^[^\s@]+@[^\s@]+$/.test(email) ? email : null;
}

async function readEmail(request: Request): Promise<string | null> {
  if (request.method !== "POST") return null;
  try {
    const body = (await request.clone().json()) as { email?: unknown };
    return normalizeEmail(body.email);
  } catch {
    return null;
  }
}

async function hasPendingPrivilegedGrant(
  db: D1Database,
  email: string,
  config: ServerConfig,
): Promise<boolean> {
  const now = Date.now();
  const row = await db
    .prepare(
      `SELECT 1 AS ok FROM owner_setup_grants
        WHERE target_email = ?1 AND status = 'pending' AND expires_at > ?2 AND environment_origin = ?3
          AND NOT EXISTS (SELECT 1 FROM environment_initialization)
       UNION ALL
       SELECT 1 FROM privileged_invites WHERE email = ?1 AND status = 'pending' AND expires_at > ?2
       LIMIT 1`,
    )
    .bind(email, now, config.appBaseUrl)
    .first();
  return row !== null;
}

async function isPrivilegedEmail(db: D1Database, email: string): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT 1 AS ok FROM user u JOIN role_memberships m ON m.user_id = u.id
        WHERE lower(u.email) = ? AND m.active = 1 AND m.role <> 'customer' LIMIT 1`,
    )
    .bind(email)
    .first();
  return row !== null;
}

export interface GateContext extends AuthDeps {
  requestId?: string;
  fetcher?: typeof fetch;
}

/**
 * Single entry point for /api/auth/*. Returns a Response (denial or the Better
 * Auth result with the session token stripped from JSON bodies).
 */
export async function handleAuthRequest(request: Request, ctx: GateContext): Promise<Response> {
  const log = createLogger({ requestId: ctx.requestId, component: "auth-gate" });
  const { route, rule } = classifyAuthPath(new URL(request.url).pathname);

  if (rule.kind === "deny") {
    log.warn("auth_route_denied", { route });
    return deny(404, "NOT_AVAILABLE");
  }

  // Session/account routes need no policy, so they keep working (and fail
  // closed only for new sign-ins) if the policy row is missing or invalid.
  let policy: EffectivePolicy | null = null;
  if (rule.kind !== "allow") {
    try {
      policy = await loadEffectivePolicy(ctx.db, ctx.config);
    } catch (err) {
      if (!(err instanceof PolicyUnavailableError)) throw err;
      log.error("auth_policy_unavailable", { route });
      return deny(503, "AUTH_POLICY_UNAVAILABLE");
    }
  }

  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const secret = ctx.config.authSecret;

  if (rule.kind === "password_sign_in") {
    const email = await readEmail(request);
    if (!(await consumeRate(ctx.db, secret, rule.rate.ip, ip)))
      return deny(429, "RATE_LIMITED", { "Retry-After": "600" });
    if (email && !(await consumeRate(ctx.db, secret, rule.rate.email, email)))
      return deny(429, "RATE_LIMITED", { "Retry-After": "600" });
    // Customer password login can be switched off; privileged password login
    // (followed by mandatory TOTP) is independent of customer toggles.
    if (!policy!.methods.auth_email_password.effective) {
      if (!email || !(await isPrivilegedEmail(ctx.db, email))) return invalidCredentials();
    }
  }

  if (rule.kind === "method") {
    const email = rule.rate?.email || rule.allowPendingPrivileged ? await readEmail(request) : null;
    if (rule.rate?.ip && !(await consumeRate(ctx.db, secret, rule.rate.ip, ip)))
      return deny(429, "RATE_LIMITED", { "Retry-After": "3600" });
    if (rule.rate?.email && email && !(await consumeRate(ctx.db, secret, rule.rate.email, email))) {
      return deny(429, "RATE_LIMITED", { "Retry-After": "3600" });
    }
    let allowed = policy!.methods[rule.method].effective;
    if (!allowed && rule.allowPendingPrivileged && email) {
      // Invited / first-owner accounts still need the email sender to verify.
      const verifyReady = policy!.methods.auth_verify_email.effective;
      allowed = verifyReady && (await hasPendingPrivilegedGrant(ctx.db, email, ctx.config));
    }
    if (!allowed) return deny(403, "METHOD_UNAVAILABLE");
    if (rule.turnstile) {
      const result = await verifyTurnstile(ctx.config, request.headers.get("x-turnstile-token"), {
        action: rule.turnstile,
        remoteIp: ip,
        ...(ctx.fetcher ? { fetcher: ctx.fetcher } : {}),
      });
      if (!result.ok)
        return deny(result.reason === "unavailable" ? 503 : 400, "VERIFICATION_REQUIRED");
    }
  }

  const auth = getAuth(ctx);
  return stripSessionToken(await auth.handler(request));
}
