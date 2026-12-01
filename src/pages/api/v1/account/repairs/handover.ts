import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { WorkshopError } from "../../../../../domains/workshop/access";
import { BOOKING_REF_RE } from "../../../../../domains/workshop/rules";
import { confirmHandoverSelfService } from "../../../../../domains/workshop/work";
import { sameOrigin } from "../../../../../lib/http/guards";

export const prerender = false;

const schema = z.object({
  reference: z.string().regex(BOOKING_REF_RE),
  handoverId: z.uuid(),
  snapshotHash: z.string().regex(/^[0-9a-f]{64}$/),
  confirm: z.literal("1"),
});

/** The verified owning customer confirms collection at the counter (POST/Redirect/GET). */
export const POST: APIRoute = async ({ request, locals, redirect }) => {
  const form = await request.formData();
  const ref = String(form.get("reference") ?? "");
  const back = BOOKING_REF_RE.test(ref) ? `/my-account/repairs/${ref}` : "/my-account/repairs";
  const go = (q: Record<string, string>) => redirect(`${back}?${new URLSearchParams(q)}`, 303);
  if (!locals.actor) return redirect(`/login?returnTo=${encodeURIComponent(back)}`, 303);
  if (!sameOrigin(request, locals.config.appBaseUrl)) return go({ error: "forbidden" });
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return go({ error: "invalid" });
  try {
    await confirmHandoverSelfService(
      env.DB,
      locals.actor,
      {
        bookingReference: parsed.data.reference,
        handoverId: parsed.data.handoverId,
        snapshotHash: parsed.data.snapshotHash,
      },
      locals.requestId,
    );
    return go({ ok: "collected" });
  } catch (err) {
    if (err instanceof WorkshopError) return go({ error: err.code });
    throw err;
  }
};
