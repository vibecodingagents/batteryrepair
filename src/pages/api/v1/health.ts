import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { json } from "../../../lib/http/json";

export const prerender = false;

/** Liveness + D1 reachability. Exposes no versions, IDs or configuration. */
export const GET: APIRoute = async ({ locals }) => {
  let db: "ok" | "error" = "ok";
  try {
    await env.DB.prepare("SELECT 1").first();
  } catch {
    db = "error";
  }
  return json(
    { status: db === "ok" ? "ok" : "degraded", db, requestId: locals.requestId },
    { status: db === "ok" ? 200 : 503 },
  );
};
