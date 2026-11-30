import { loadEffectivePolicy } from "../auth-policy/repository";
import type { ServerConfig } from "../../lib/env";
import type { EvalContext } from "./registry";

/** Load the authoritative inputs for capability evaluation (fail closed on policy errors). */
export async function loadCapabilityContext(
  db: D1Database,
  config: ServerConfig,
): Promise<EvalContext> {
  let authPolicy = null;
  try {
    authPolicy = await loadEffectivePolicy(db, config);
  } catch {
    authPolicy = null;
  }
  return { config, authPolicy };
}
