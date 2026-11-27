// @ts-check
import { defineConfig } from "astro/config";
import cloudflare from "@astrojs/cloudflare";
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";

// Canonical site. Staging/preview origins are configured via BETTER_AUTH_URL /
// APP_BASE_URL at runtime; this value is only used for canonical URL helpers.
export default defineConfig({
  site: "https://batteryrepair.in",
  output: "server",
  trailingSlash: "never",
  build: { format: "file" },
  // Better Auth (D1) owns identity sessions. Astro's KV-backed session driver is
  // disabled so no KV namespace is provisioned and KV never holds security state.
  session: false,
  // Origin check for unsafe methods + hashed inline script/style CSP (<meta>).
  // Frame-ancestors and other header-only directives are set in middleware.
  // Origin check for unsafe methods + hashed script/style CSP. Header-only and
  // global directives (frame-ancestors, object-src, ...) are merged in middleware.
  security: { checkOrigin: true, csp: true },
  // Shiki emits inline styles incompatible with CSP; no code blocks are needed yet.
  markdown: { syntaxHighlight: false },
  adapter: cloudflare({
    // No paid image transformations by default (docs 22, 27).
    imageService: "passthrough",
    // Ordinary local runs never touch remote resources (doc 22).
    remoteBindings: false,
  }),
  integrations: [react()],
  vite: {
    plugins: [tailwindcss()],
  },
});
