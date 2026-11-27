import { defineMiddleware } from "astro:middleware";
import { env } from "cloudflare:workers";
import { getAuth } from "./lib/auth";
import { ConfigError, parseServerConfig, type ServerConfig } from "./lib/env";
import { createLogger, newRequestId, safeUpstreamId } from "./lib/logging";
import {
  cacheClassFor,
  cacheControlValue,
  mergeCsp,
  securityHeaders,
} from "./lib/security/headers";
import { isPrivatePath } from "./lib/security/paths";
import { resolveActor } from "./domains/identity/repository";

let cachedConfig: { source: unknown; config: ServerConfig } | null = null;

function loadConfig(): ServerConfig {
  if (cachedConfig && cachedConfig.source === env) return cachedConfig.config;
  const config = parseServerConfig(env as unknown as Record<string, unknown>);
  cachedConfig = { source: env, config };
  return config;
}

/** Session lookup is needed only for private roots (portals, auth pages, APIs). */
function needsSession(pathname: string): boolean {
  return isPrivatePath(pathname) && !pathname.startsWith("/api/auth/");
}

function finalize(
  response: Response,
  pathname: string,
  requestId: string,
  config: ServerConfig | null,
): Response {
  let res = response;
  try {
    res.headers.set("X-Request-Id", requestId);
  } catch {
    res = new Response(response.body, response);
    res.headers.set("X-Request-Id", requestId);
  }
  const https = config?.appBaseUrl.startsWith("https://") ?? false;
  for (const [k, v] of Object.entries(securityHeaders({ https }))) {
    if (!res.headers.has(k)) res.headers.set(k, v);
  }
  res.headers.set("Content-Security-Policy", mergeCsp(res.headers.get("Content-Security-Policy")));
  const cls = cacheClassFor(pathname, res);
  // Private/personalized responses are always no-store, overriding anything else.
  if (cls === "private-no-store" || !res.headers.has("Cache-Control")) {
    res.headers.set("Cache-Control", cacheControlValue(cls));
  }
  if (!config?.indexable || isPrivatePath(pathname))
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
  return res;
}

export const onRequest = defineMiddleware(async (context, next) => {
  const requestId = newRequestId();
  const upstream = safeUpstreamId(context.request.headers.get("cf-ray"));
  const log = createLogger({ requestId, component: "http" });
  const { pathname } = context.url;

  let config: ServerConfig;
  try {
    config = loadConfig();
  } catch (err) {
    log.error("config_invalid", { issues: err instanceof ConfigError ? err.issues.length : 1 });
    const body =
      "<!doctype html><title>Service unavailable</title><h1>Service temporarily unavailable</h1>";
    return finalize(
      new Response(body, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }),
      pathname,
      requestId,
      null,
    );
  }

  context.locals.requestId = requestId;
  context.locals.config = config;
  context.locals.session = null;
  context.locals.actor = null;

  if (needsSession(pathname)) {
    const auth = getAuth({ db: env.DB, config });
    const session = await auth.api.getSession({ headers: context.request.headers });
    if (session) {
      context.locals.session = session;
      context.locals.actor = await resolveActor(env.DB, {
        sessionId: session.session.id,
        userId: session.user.id,
        emailVerified: session.user.emailVerified,
        twoFactorEnabled: session.user.twoFactorEnabled === true,
      });
    }
  }

  const started = Date.now();
  const response = await next();
  log.info("request", {
    method: context.request.method,
    route: context.routePattern,
    status: response.status,
    ms: Date.now() - started,
    ...(upstream ? { upstream } : {}),
  });
  return finalize(response, pathname, requestId, config);
});
