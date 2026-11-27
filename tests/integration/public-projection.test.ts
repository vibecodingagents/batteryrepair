import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { getPublishedState, listPublishedStates } from "../../src/domains/location/repository";

describe("public location projection is default-deny", () => {
  beforeAll(async () => {
    const now = Date.now();
    const ins = (slug: string, status: string, demo: number) =>
      env.DB.prepare(
        "INSERT INTO states (id,name,slug,type,publish_status,is_demo,created_at,updated_at) VALUES (?,?,?,'state',?,?,?,?)",
      ).bind(crypto.randomUUID(), slug, slug, status, demo, now, now);
    await env.DB.batch([
      ins("published-real", "published", 0),
      ins("draft-real", "draft", 0),
      ins("review-real", "review", 0),
      ins("archived-real", "archived", 0),
      ins("published-demo", "published", 1),
    ]);
  });

  it("returns only published records; draft/review/archived look missing", async () => {
    expect(await getPublishedState(env.DB, "published-real", { includeDemo: false })).toEqual({
      name: "published-real",
      slug: "published-real",
      type: "state",
    });
    for (const s of ["draft-real", "review-real", "archived-real", "missing"]) {
      expect(await getPublishedState(env.DB, s, { includeDemo: false })).toBeNull();
    }
  });

  it("hides demo fixtures unless demo mode is explicitly allowed", async () => {
    expect(await getPublishedState(env.DB, "published-demo", { includeDemo: false })).toBeNull();
    expect(await getPublishedState(env.DB, "published-demo", { includeDemo: true })).not.toBeNull();
    expect((await listPublishedStates(env.DB, { includeDemo: false })).map((s) => s.slug)).toEqual([
      "published-real",
    ]);
  });

  it("rejects malformed slugs without querying", async () => {
    expect(await getPublishedState(env.DB, "Karnataka", { includeDemo: true })).toBeNull();
    expect(await getPublishedState(env.DB, "x' OR 1=1 --", { includeDemo: true })).toBeNull();
  });
});
