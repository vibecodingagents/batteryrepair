import {
  hasRecentMfa,
  SECURITY_ADMIN_ROLES,
  hasRole,
  type Actor,
} from "../../domains/identity/actor";
import { decidePortalAccess } from "../../domains/identity/policy";
import { problem } from "./json";

/**
 * API guard for security-admin endpoints: current membership, verified email,
 * TOTP-assured session (via portal policy) and, for writes, recent MFA.
 */
export function requireSecurityAdmin(
  actor: Actor | null,
  requestId: string,
  opts: { recentMfa: boolean },
): Response | Actor {
  if (!actor) return problem(401, "unauthenticated", requestId);
  const portal = decidePortalAccess(actor, "admin");
  if (!portal.allow)
    return problem(
      403,
      portal.reason === "mfa_required" || portal.reason === "mfa_enrollment_required"
        ? "mfa_required"
        : "forbidden",
      requestId,
    );
  if (!hasRole(actor, SECURITY_ADMIN_ROLES)) return problem(403, "forbidden", requestId);
  if (opts.recentMfa && !hasRecentMfa(actor)) return problem(403, "recent_mfa_required", requestId);
  return actor;
}

/** Explicit same-origin check for JSON writes (in addition to Astro checkOrigin). */
export function sameOrigin(request: Request, appBaseUrl: string): boolean {
  const origin = request.headers.get("origin");
  return origin === appBaseUrl;
}

export type MonetizationAction = "read" | "configure" | "activate" | "pause" | "resume";

/**
 * Doc 52 permissions mapped to existing roles (doc 09): any MFA-assured admin
 * may read and use the emergency pause; only the security admin (super_admin)
 * with recent MFA may change preferences, activate or resume. Staff, vendors,
 * customers, API clients and MCP have no monetization access.
 */
export function requireMonetization(
  actor: Actor | null,
  requestId: string,
  action: MonetizationAction,
): Response | Actor {
  if (!actor) return problem(401, "unauthenticated", requestId);
  const portal = decidePortalAccess(actor, "admin");
  if (!portal.allow) return problem(403, "forbidden", requestId);
  if (action === "read" || action === "pause") return actor;
  if (!hasRole(actor, SECURITY_ADMIN_ROLES)) return problem(403, "forbidden", requestId);
  if (!hasRecentMfa(actor)) return problem(403, "recent_mfa_required", requestId);
  return actor;
}
