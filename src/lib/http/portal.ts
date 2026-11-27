import type { AstroGlobal } from "astro";
import { decidePortalAccess } from "../../domains/identity/policy";
import type { PortalKind } from "../security/paths";

/**
 * Server-side portal enforcement for .astro pages. Returns a Response to send
 * (redirect/forbidden) or null when access is allowed. Every protected page
 * calls this; middleware never grants access on its own.
 */
export function enforcePortal(
  Astro: AstroGlobal,
  portal: Exclude<PortalKind, null>,
): Response | null {
  const decision = decidePortalAccess(Astro.locals.actor, portal);
  if (decision.allow) return null;
  const returnTo = encodeURIComponent(Astro.url.pathname);
  switch (decision.reason) {
    case "unauthenticated":
      return Astro.redirect(`/login?returnTo=${returnTo}`, 303);
    case "mfa_enrollment_required":
    case "mfa_required":
      return Astro.redirect(`/mfa?returnTo=${returnTo}`, 303);
    default:
      return new Response("Forbidden", {
        status: 403,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
  }
}
