import { ADMIN_ROLES, STAFF_ROLES, VENDOR_ROLES, hasRole, type Actor } from "./actor";
import type { PortalKind } from "../../lib/security/paths";

export type AccessDecision =
  | { allow: true }
  | {
      allow: false;
      reason:
        | "unauthenticated"
        | "suspended"
        | "email_unverified"
        | "mfa_enrollment_required"
        | "mfa_required"
        | "forbidden";
    };

/**
 * Default-deny portal policy (docs 24, 28, 29). Privileged portals require an
 * active profile, verified email, an active membership for the portal, TOTP
 * enrolled AND this session verified with TOTP. Customer portal requires an
 * active profile only (contact verification enforced per operation later).
 */
export function decidePortalAccess(
  actor: Actor | null,
  portal: Exclude<PortalKind, null>,
): AccessDecision {
  if (!actor) return { allow: false, reason: "unauthenticated" };
  if (actor.profileStatus !== "active") return { allow: false, reason: "suspended" };
  if (portal === "customer") return { allow: true };

  const roles = portal === "admin" ? ADMIN_ROLES : portal === "staff" ? STAFF_ROLES : VENDOR_ROLES;
  if (!hasRole(actor, roles)) return { allow: false, reason: "forbidden" };
  if (!actor.emailVerified) return { allow: false, reason: "email_unverified" };
  if (!actor.twoFactorEnabled) return { allow: false, reason: "mfa_enrollment_required" };
  if (!actor.mfaAssured) return { allow: false, reason: "mfa_required" };
  return { allow: true };
}
