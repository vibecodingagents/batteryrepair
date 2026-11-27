import { isPrivatePath } from "./paths";

/**
 * Header-level security policy. Script/style hashes are emitted by Astro's
 * `security.csp` <meta> element; directives that only work as headers
 * (frame-ancestors) and global restrictions are set here.
 */
export const BASE_CSP_DIRECTIVES = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "font-src 'self'",
] as const;

/**
 * Merge base directives into an existing CSP (e.g. Astro's hashed
 * script-src/style-src). Existing directives win; missing ones are appended.
 */
export function mergeCsp(existing: string | null): string {
  const parts = (existing ?? "")
    .split(";")
    .map((d) => d.trim())
    .filter(Boolean);
  const names = new Set(parts.map((d) => d.split(/\s+/)[0]!.toLowerCase()));
  for (const directive of BASE_CSP_DIRECTIVES) {
    const name = directive.split(" ")[0]!;
    if (!names.has(name)) parts.push(directive);
  }
  return parts.join("; ");
}

export function securityHeaders(opts: { https: boolean }): Record<string, string> {
  const headers: Record<string, string> = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy":
      "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
  };
  if (opts.https) headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains";
  return headers;
}

export type CacheClass = "private-no-store" | "public-revalidate";

export function cacheClassFor(pathname: string, response: Response): CacheClass {
  if (isPrivatePath(pathname)) return "private-no-store";
  // Anything setting a cookie is personalized and never shared-cacheable.
  if (response.headers.has("set-cookie")) return "private-no-store";
  return "public-revalidate";
}

export function cacheControlValue(cls: CacheClass): string {
  return cls === "private-no-store" ? "private, no-store" : "public, max-age=0, must-revalidate";
}
