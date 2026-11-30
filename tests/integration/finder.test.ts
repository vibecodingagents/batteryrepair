import { env } from "cloudflare:test";
import type { APIContext } from "astro";
import { beforeAll, describe, expect, it } from "vitest";
import { finderStep } from "../../src/domains/catalogue/finder";
import { parseServerConfig } from "../../src/lib/env";
import { GET } from "../../src/pages/api/v1/catalogue/finder";
import { seedCatalogue } from "../helpers/catalogue-fixtures";

beforeAll(seedCatalogue);

describe("finder steps (doc 07)", () => {
  it("walks category → brand → model → variant → result with published options only", async () => {
    const s1 = await finderStep(env.DB, {}, 1);
    expect(s1.step).toBe("category");
    expect((s1 as { options: { slug: string }[] }).options.map((o) => o.slug)).toEqual([
      "electric-scooters",
    ]);
    const s2 = await finderStep(env.DB, { category: "electric-scooters" }, 1);
    expect((s2 as { options: { slug: string }[] }).options.map((o) => o.slug)).toEqual([
      "demo-motors",
    ]);
    const s3 = await finderStep(env.DB, { category: "electric-scooters", brand: "demo-motors" }, 1);
    expect((s3 as { options: { slug: string }[] }).options.map((o) => o.slug)).toEqual([
      "sample-s1",
    ]);
    const s4 = await finderStep(
      env.DB,
      { category: "electric-scooters", brand: "demo-motors", model: "sample-s1" },
      1,
    );
    expect(s4.step).toBe("variant");
    expect((s4 as { years: number[] }).years).toContain(2023);
    const s5 = await finderStep(
      env.DB,
      {
        category: "electric-scooters",
        brand: "demo-motors",
        model: "sample-s1",
        variant: "long-range",
      },
      1,
    );
    expect(s5).toMatchObject({
      step: "result",
      variantPath: "/vehicles/electric-scooters/demo-motors/sample-s1/long-range",
    });
    // Rejected pack never recommended; expired verified shows as pending.
    expect((s5 as { products: { name: string; fitment: string }[] }).products).toEqual([
      {
        name: "Demo charger",
        path: "/products/demo-scooter-charger",
        fitment: "pending",
        restrictions: null,
      },
    ]);
  });

  it("drafts and unknown slugs are not found; production hides demo", async () => {
    expect(
      (
        await finderStep(
          env.DB,
          { category: "electric-scooters", brand: "demo-motors", model: "draft-d9" },
          1,
        )
      ).step,
    ).toBe("not_found");
    expect((await finderStep(env.DB, { category: "nope" }, 1)).step).toBe("not_found");
    expect(await finderStep(env.DB, {}, 0)).toEqual({ step: "category", options: [] });
  });

  it("API rejects malformed input and never reflects it", async () => {
    const ctx = (q: string) =>
      ({
        url: new URL(`http://localhost:4321/api/v1/catalogue/finder${q}`),
        locals: { config: parseServerConfig(env as unknown as Record<string, unknown>) },
      }) as unknown as APIContext;
    const bad = await GET(ctx("?category=%3Cscript%3E"));
    expect(bad.status).toBe(400);
    expect(await bad.text()).not.toContain("script");
    expect((await GET(ctx("?category=electric-scooters"))).status).toBe(200);
  });
});
