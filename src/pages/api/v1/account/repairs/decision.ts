import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { WorkshopError } from "../../../../../domains/workshop/access";
import { decideQuoteSelfService } from "../../../../../domains/workshop/quotes";
import { BOOKING_REF_RE } from "../../../../../domains/workshop/rules";
import { sameOrigin } from "../../../../../lib/http/guards";

export const prerender = false;

const schema = z.object({
  reference: z.string().regex(BOOKING_REF_RE),
  quoteVersion: z.coerce.number().int().min(1),
  snapshotHash: z.string().regex(/^[0-9a-f]{64}$/),
  decision: z.enum(["approved", "rejected"]),
  confirm: z.literal("1"),
});

/** Verified owning customer's quote decision (POST/Redirect/GET). */
export const POST: APIRoute = async ({ request, locals, redirect }) => {
  const form = await request.formData();
  const ref = String(form.get("reference") ?? "");
  const back = BOOKING_REF_RE.test(ref) ? `/my-account/repairs/${ref}` : "/my-account/repairs";
  const go = (q: Record<string, string>) => redirect(`${back}?${new URLSearchParams(q)}`, 303);
  if (!locals.actor) return redirect(`/login?returnTo=${encodeURIComponent(back)}`, 303);
  if (!sameOrigin(request, locals.config.appBaseUrl)) return go({ error: "forbidden" });
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return go({ error: "invalid" });
  const i = parsed.data;
  try {
    await decideQuoteSelfService(
      env.DB,
      locals.actor,
      {
        bookingReference: i.reference,
        quoteVersion: i.quoteVersion,
        snapshotHash: i.snapshotHash,
        decision: i.decision,
      },
      locals.requestId,
    );
    return go({ ok: i.decision });
  } catch (err) {
    if (err instanceof WorkshopError) return go({ error: err.code });
    throw err;
  }
};
