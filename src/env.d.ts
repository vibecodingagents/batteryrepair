/// <reference types="astro/client" />

declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    PUBLIC_MEDIA: R2Bucket;
    PRIVATE_FILES: R2Bucket;
    APP_ENV: string;
    APP_BASE_URL: string;
    BETTER_AUTH_URL: string;
    BETTER_AUTH_SECRET: string;
    FEATURE_FLAGS?: string;
    PUBLIC_GTM_ID?: string;
  }
}

declare namespace App {
  interface Locals {
    requestId: string;
    config: import("./lib/env").ServerConfig;
    /** Present only after middleware resolved a session for private/auth routes. */
    session: import("./lib/auth").AuthSession | null;
    actor: import("./domains/identity/actor").Actor | null;
  }
}
