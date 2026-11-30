import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { z } from "zod";
import {
  CatalogueAdminError,
  ENTITY_TABLE,
  GATE_MESSAGES,
  reviewFitment,
  setCoverageActive,
  transitionStatus,
} from "../../../../../domains/catalogue/admin";
import { sameOrigin } from "../../../../../lib/http/guards";
import { safeReturnPath } from "../../../../../lib/security/paths";

export const prerender = false;

const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("status"),
    entity: z.enum(Object.keys(ENTITY_TABLE) as [keyof typeof ENTITY_TABLE]),
    id: z.string().min(1).max(100),
    to: z.enum(["draft", "review", "published", "archived"]),
  }),
  z.object({
    action: z.literal("fitment"),
    id: z.string().min(1).max(100),
    decision: z.enum(["verify", "reject", "withdraw"]),
    sourceId: z.string().max(100).optional(),
    reviewDueDays: z.coerce.number().int().optional(),
    restrictions: z.string().max(300).optional(),
  }),
  z.object({
    action: z.literal("coverage"),
    id: z.string().min(1).max(100),
    active: z.enum(["0", "1"]),
  }),
]);

/** Form POST → mutation → 303 back to the admin page (POST/Redirect/GET). */
export const POST: APIRoute = async ({ request, locals, redirect }) => {
  const form = await request.formData();
  const back = safeReturnPath(String(form.get("returnTo") ?? ""), "/admin/catalogue");
  const target = back.startsWith("/admin/") ? back.split("?")[0]! : "/admin/catalogue";
  const go = (q: Record<string, string>) => redirect(`${target}?${new URLSearchParams(q)}`, 303);
  if (!sameOrigin(request, locals.config.appBaseUrl)) return go({ error: "forbidden" });
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return go({ error: "invalid" });
  const input = parsed.data;
  try {
    if (input.action === "status")
      await transitionStatus(env.DB, locals.actor, input, locals.requestId);
    else if (input.action === "fitment")
      await reviewFitment(
        env.DB,
        locals.actor,
        {
          id: input.id,
          decision: input.decision,
          ...(input.sourceId ? { sourceId: input.sourceId } : {}),
          ...(input.reviewDueDays ? { reviewDueDays: input.reviewDueDays } : {}),
          ...(input.restrictions ? { restrictions: input.restrictions } : {}),
        },
        locals.requestId,
      );
    else
      await setCoverageActive(
        env.DB,
        locals.actor,
        { id: input.id, active: input.active === "1" },
        locals.requestId,
      );
    return go({ ok: "1" });
  } catch (err) {
    if (err instanceof CatalogueAdminError) {
      const detailIndex = (GATE_MESSAGES as readonly string[]).indexOf(err.detail);
      return go({ error: err.code, ...(detailIndex >= 0 ? { detail: String(detailIndex) } : {}) });
    }
    throw err;
  }
};
