import { env } from "cloudflare:workers";
import { publicCapabilities } from "../../domains/auth-policy/policy";
import { loadEffectivePolicy } from "../../domains/auth-policy/repository";
import type { ServerConfig } from "../env";

/** Safe capability booleans for rendering auth pages; all false if policy is unavailable. */
export async function pageCapabilities(config: ServerConfig) {
  try {
    return publicCapabilities(await loadEffectivePolicy(env.DB, config));
  } catch {
    return {
      emailPassword: false,
      google: false,
      passwordReset: false,
      guestBooking: false,
      guestCheckout: false,
    };
  }
}
