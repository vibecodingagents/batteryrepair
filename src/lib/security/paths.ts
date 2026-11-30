/**
 * Route classification used by middleware for session loading, caching,
 * analytics exclusion and robots rules. Private roots never load third-party
 * tags and are always `private, no-store` (docs 16, 18, 25).
 */
export const PRIVATE_ROOTS = [
  "/admin",
  "/staff",
  "/vendor",
  "/my-account",
  "/checkout",
  "/cart",
  "/track-repair",
  "/login",
  "/register",
  "/verify",
  "/forgot-password",
  "/reset-password",
  "/mfa",
  "/setup",
  "/api",
] as const;

/** Slugs that can never be assigned to a state (doc 02 + V4 route extension). */
export const RESERVED_ROOT_SLUGS = new Set([
  "battery-repair",
  "locations",
  "vehicles",
  "batteries",
  "spare-parts",
  "products",
  "find-my-battery",
  "search",
  "book-repair",
  "request-quote",
  "track-repair",
  "fleet-services",
  "battery-exchange",
  "cart",
  "checkout",
  "my-account",
  "admin",
  "staff",
  "vendor",
  "vendors",
  "login",
  "register",
  "verify",
  "forgot-password",
  "reset-password",
  "mfa",
  "setup",
  "developers",
  "blog",
  "about-us",
  "contact-us",
  "warranty",
  "shipping-policy",
  "return-policy",
  "privacy-policy",
  "terms-and-conditions",
  "api",
  "sitemap.xml",
  "robots.txt",
  "_astro",
  "_server-islands",
  "media",
  "assets",
  "health",
]);

function underRoot(pathname: string, root: string): boolean {
  return pathname === root || pathname.startsWith(`${root}/`);
}

export function isPrivatePath(pathname: string): boolean {
  const p = pathname.toLowerCase();
  return PRIVATE_ROOTS.some((root) => underRoot(p, root));
}

export type PortalKind = "admin" | "staff" | "vendor" | "customer" | null;

export function portalForPath(pathname: string): PortalKind {
  const p = pathname.toLowerCase();
  if (underRoot(p, "/admin")) return "admin";
  if (underRoot(p, "/staff")) return "staff";
  if (underRoot(p, "/vendor")) return "vendor";
  if (underRoot(p, "/my-account")) return "customer";
  return null;
}

/** Only same-origin relative paths are accepted as post-login return targets. */
export function safeReturnPath(value: string | null | undefined, fallback = "/"): string {
  if (!value || value.length > 512) return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return fallback;
  try {
    const url = new URL(value, "http://internal.invalid");
    if (url.origin !== "http://internal.invalid") return fallback;
    return url.pathname + url.search;
  } catch {
    return fallback;
  }
}
