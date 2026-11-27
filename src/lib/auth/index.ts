import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createAuthMiddleware } from "better-auth/api";
import { twoFactor } from "better-auth/plugins";
import { getDb, schema } from "../db";
import type { ServerConfig } from "../env";
import { localCaptureAdapter, type AuthDeliveryAdapter } from "./delivery";
import { ensureCustomerProfile } from "../../domains/identity/repository";

export interface AuthDeps {
  db: D1Database;
  config: ServerConfig;
  delivery?: AuthDeliveryAdapter;
}

function buildAuth({ db, config, delivery = localCaptureAdapter }: AuthDeps) {
  const orm = getDb(db);
  const secure = config.authBaseUrl.startsWith("https://");
  return betterAuth({
    appName: "BatteryRepair.in",
    baseURL: config.authBaseUrl,
    basePath: "/api/auth",
    secret: config.authSecret,
    trustedOrigins: [config.appBaseUrl],
    database: drizzleAdapter(orm, {
      provider: "sqlite",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
        twoFactor: schema.twoFactor,
        rateLimit: schema.rateLimit,
      },
    }),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      // Self-signup grants no role. UI exposure is gated by `customer_signup`.
      disableSignUp: !config.flags.customer_signup && config.appEnv !== "test",
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        await delivery.send({ kind: "reset_password", to: user.email, url });
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: false,
      sendVerificationEmail: async ({ user, url }) => {
        await delivery.send({ kind: "verify_email", to: user.email, url });
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
      // Always look sessions up in D1 so suspension/revocation is immediate.
      cookieCache: { enabled: false },
    },
    rateLimit: {
      enabled: config.appEnv !== "test",
      storage: "database",
      window: 60,
      max: 30,
    },
    advanced: {
      useSecureCookies: secure,
      cookiePrefix: "br",
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax", secure },
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
    },
    telemetry: { enabled: false },
    databaseHooks: {
      user: {
        create: {
          // Every new identity gets a customer-scope profile and NO role
          // memberships; privileged roles are granted only via audited invites.
          after: async (created) => {
            await ensureCustomerProfile(db, created.id);
          },
        },
      },
    },
    plugins: [
      twoFactor({
        issuer: "BatteryRepair.in",
        // Privileged roles: no trusted-device bypass is honoured by our
        // assurance check (only TOTP-verified sessions are assured).
        trustDeviceMaxAge: 1,
      }),
    ],
    hooks: {
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/two-factor/verify-totp") return;
        const returned = ctx.context.returned;
        if (returned instanceof Error) return;
        if (returned instanceof Response && !returned.ok) return;
        const fresh = ctx.context.newSession;
        if (!fresh) return;
        await db
          .prepare(
            "INSERT INTO session_assurance (session_id, user_id, method, verified_at) VALUES (?, ?, 'totp', ?) ON CONFLICT(session_id) DO NOTHING",
          )
          .bind(fresh.session.id, fresh.user.id, Date.now())
          .run();
      }),
    },
  });
}

export type Auth = ReturnType<typeof buildAuth>;
export type AuthSession = NonNullable<Awaited<ReturnType<Auth["api"]["getSession"]>>>;

const cache = new WeakMap<D1Database, { key: string; auth: Auth }>();

/** One auth instance per D1 binding + config; safe to call per request. */
export function getAuth(deps: AuthDeps): Auth {
  const key = `${deps.config.authBaseUrl}|${deps.config.appEnv}|${deps.delivery?.name ?? "local"}`;
  const hit = cache.get(deps.db);
  if (hit && hit.key === key) return hit.auth;
  const auth = buildAuth(deps);
  cache.set(deps.db, { key, auth });
  return auth;
}
