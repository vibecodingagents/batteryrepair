import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { getAuthorizedFile, streamPrivateFile } from "../../../../domains/files/repository";
import { problem } from "../../../../lib/http/json";

export const prerender = false;

/** Reauthorized private R2 stream (doc 23). Missing and forbidden look identical. */
export const GET: APIRoute = async ({ params, locals }) => {
  if (!locals.actor) return problem(401, "unauthenticated", locals.requestId);
  const file = await getAuthorizedFile(env.DB, locals.actor, params.id ?? "");
  if (!file) return problem(404, "not_found", locals.requestId);
  const res = await streamPrivateFile(env.PRIVATE_FILES, file);
  return res ?? problem(404, "not_found", locals.requestId);
};
