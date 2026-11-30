import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import {
  CatalogueAdminError,
  reviewFitment,
  setCoverageActive,
  transitionStatus,
} from "../../src/domains/catalogue/admin";
import {
  commitModelImport,
  parseCsv,
  previewModelImport,
} from "../../src/domains/catalogue/import";
import { searchCatalogue } from "../../src/domains/catalogue/search";
import { variantProducts } from "../../src/domains/catalogue/vehicles";
import { actor, insertUser } from "../helpers/fixtures";
import { seedCatalogue } from "../helpers/catalogue-fixtures";

let editor: ReturnType<typeof actor>;
let publisher: ReturnType<typeof actor>;
let reviewer: ReturnType<typeof actor>;
let noPerms: ReturnType<typeof actor>;

async function grant(userId: string, perms: string[]) {
  for (const p of perms) {
    await env.DB.prepare(
      "INSERT INTO user_permissions (id,user_id,permission,active,created_at) VALUES (?,?,?,1,0)",
    )
      .bind(crypto.randomUUID(), userId, p)
      .run();
  }
}
const adminActor = (id: string) =>
  actor(id, { roles: ["admin"], twoFactorEnabled: true, mfaAssured: true });
const code = (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e: CatalogueAdminError) => e.code,
  );

beforeAll(async () => {
  await seedCatalogue();
  const [e, p, r, n] = await Promise.all([
    insertUser("ed"),
    insertUser("pub"),
    insertUser("rev"),
    insertUser("none"),
  ]);
  await grant(e, ["catalogue.edit"]);
  await grant(p, ["catalogue.edit", "catalogue.publish", "coverage.edit"]);
  await grant(r, ["fitment.review"]);
  [editor, publisher, reviewer, noPerms] = [
    adminActor(e),
    adminActor(p),
    adminActor(r),
    adminActor(n),
  ];
});

describe("role separation (doc 06)", () => {
  it("editor cannot publish; reviewer cannot edit; no grant = forbidden; unassured admin denied", async () => {
    expect(
      await code(
        transitionStatus(env.DB, editor, { entity: "model", id: "m-d9", to: "review" }, "r"),
      ),
    ).toBe("ok");
    expect(
      await code(
        transitionStatus(env.DB, editor, { entity: "model", id: "m-d9", to: "published" }, "r"),
      ),
    ).toBe("forbidden");
    expect(
      await code(
        transitionStatus(env.DB, reviewer, { entity: "model", id: "m-d9", to: "draft" }, "r"),
      ),
    ).toBe("forbidden");
    expect(
      await code(
        transitionStatus(env.DB, noPerms, { entity: "product", id: "p-chg", to: "archived" }, "r"),
      ),
    ).toBe("forbidden");
    expect(
      await code(reviewFitment(env.DB, publisher, { id: "f3", decision: "reject" }, "r")),
    ).toBe("forbidden");
    const unassured = actor(publisher.userId, {
      roles: ["admin"],
      twoFactorEnabled: true,
      mfaAssured: false,
    });
    expect(
      await code(
        transitionStatus(env.DB, unassured, { entity: "model", id: "m-d9", to: "draft" }, "r"),
      ),
    ).toBe("forbidden");
  });

  it("enforces the state machine and publish gates, and refreshes search on publish", async () => {
    expect(
      await code(
        transitionStatus(
          env.DB,
          publisher,
          { entity: "product", id: "p-draft", to: "published" },
          "r",
        ),
      ),
    ).toBe("transition_not_allowed");
    // Model D9 is in review now, but has no summary → gate blocks publish.
    expect(
      await code(
        transitionStatus(env.DB, publisher, { entity: "model", id: "m-d9", to: "published" }, "r"),
      ),
    ).toBe("publish_gate");
    await env.DB.prepare(
      "UPDATE vehicle_models SET summary = 'A synthetic scooter used for publish-gate tests.' WHERE id = 'm-d9'",
    ).run();
    expect(
      await code(
        transitionStatus(env.DB, publisher, { entity: "model", id: "m-d9", to: "published" }, "r"),
      ),
    ).toBe("ok");
    expect(
      (await searchCatalogue(env.DB, "draft d9", 1)).some((h) => h.title.includes("Draft D9")),
    ).toBe(true);
    // Mysore city cannot be published while... its state is published, so it can.
    expect(
      await code(
        transitionStatus(env.DB, publisher, { entity: "city", id: "c-mys", to: "review" }, "r"),
      ),
    ).toBe("ok");
    expect(
      await code(
        transitionStatus(env.DB, publisher, { entity: "city", id: "c-mys", to: "published" }, "r"),
      ),
    ).toBe("ok");
    const audits = await env.DB.prepare(
      "SELECT count(*) n FROM audit_events WHERE action = 'catalogue.status_changed'",
    ).first<{ n: number }>();
    expect(audits!.n).toBeGreaterThanOrEqual(4);
  });

  it("concurrent transitions: exactly one wins", async () => {
    const results = await Promise.all(
      [1, 2, 3].map(() =>
        code(
          transitionStatus(
            env.DB,
            publisher,
            { entity: "product", id: "p-chg", to: "archived" },
            "r",
          ),
        ),
      ),
    );
    expect(results.filter((r) => r === "ok")).toHaveLength(1);
    expect(
      results
        .filter((r) => r !== "ok")
        .every((r) => r === "stale" || r === "transition_not_allowed"),
    ).toBe(true);
  });
});

describe("fitment review", () => {
  it("verify requires a source and bounded review date; withdraw takes effect immediately", async () => {
    expect(await code(reviewFitment(env.DB, reviewer, { id: "f3", decision: "verify" }, "r"))).toBe(
      "invalid",
    );
    expect(
      await code(
        reviewFitment(
          env.DB,
          reviewer,
          { id: "f3", decision: "verify", sourceId: "src1", reviewDueDays: 9999 },
          "r",
        ),
      ),
    ).toBe("invalid");
    expect(
      await code(
        reviewFitment(
          env.DB,
          reviewer,
          { id: "f3", decision: "verify", sourceId: "nope", reviewDueDays: 90 },
          "r",
        ),
      ),
    ).toBe("invalid");
    await env.DB.prepare(
      "UPDATE products SET publish_status = 'published' WHERE id = 'p-chg'",
    ).run();
    expect(
      await code(
        reviewFitment(
          env.DB,
          reviewer,
          {
            id: "f3",
            decision: "verify",
            sourceId: "src1",
            reviewDueDays: 90,
            restrictions: "Use with listed charger only.",
          },
          "r",
        ),
      ),
    ).toBe("ok");
    expect(
      (await variantProducts(env.DB, "v-std", 1)).find((p) => p.sku === "DEMO-CHG-1")?.fitment,
    ).toBe("verified");
    const row = await env.DB.prepare(
      "SELECT verified_by FROM product_compatibility WHERE id = 'f3'",
    ).first<{ verified_by: string }>();
    expect(row?.verified_by).toBe(reviewer.userId);
    expect(
      await code(reviewFitment(env.DB, reviewer, { id: "f3", decision: "withdraw" }, "r")),
    ).toBe("ok");
    expect(
      (await variantProducts(env.DB, "v-std", 1)).find((p) => p.sku === "DEMO-CHG-1")?.fitment,
    ).toBe("pending");
    expect(
      await code(reviewFitment(env.DB, reviewer, { id: "f3", decision: "withdraw" }, "r")),
    ).toBe("not_found");
  });

  it("coverage toggles are guarded and audited", async () => {
    expect(
      await code(setCoverageActive(env.DB, publisher, { id: "cov2", active: true }, "r")),
    ).toBe("ok");
    expect(
      await code(setCoverageActive(env.DB, publisher, { id: "cov2", active: true }, "r")),
    ).toBe("stale");
    expect(await code(setCoverageActive(env.DB, editor, { id: "cov2", active: false }, "r"))).toBe(
      "forbidden",
    );
  });
});

describe("CSV import (doc 06)", () => {
  const header =
    "category_slug,brand_name,brand_slug,model_name,model_slug,market,lifecycle_status,variant_name,variant_slug,year_from,year_to,oem_variant_code,source_url,source_date";
  const good = `${header}\nelectric-scooters,Fixture Bikes,fixture-bikes,Alpha,alpha,IN,current,Base,base,2022,2024,,https://example.test/spec.pdf,2026-11-01\nelectric-scooters,Fixture Bikes,fixture-bikes,Alpha,alpha,IN,current,Plus,plus,2023,,,https://example.test/spec.pdf,2026-11-01\n`;

  it("parses quoted CSV correctly", () => {
    expect(parseCsv('a,"b,c","d ""q"""\r\n1,2,3')).toEqual([
      ["a", "b,c", 'd "q"'],
      ["1", "2", "3"],
    ]);
  });

  it("previews with row errors: formulas, bad slugs, years, URLs, duplicates, unknown category", async () => {
    const bad = `${header}\nelectric-scooters,=HYPERLINK("x"),bad-brand,M,m,IN,current,V,v,2020,2019,,http://insecure.test,2026-13-40\nnope,B,Bad Slug,M,m,US,live,V,v,1800,,,https://x.test,2026-01-01\nelectric-scooters,B,b,M,m,IN,current,V,v,,,,https://x.test,2026-01-01\nelectric-scooters,B,b,M,m,IN,current,V,v,,,,https://x.test,2026-01-01\n`;
    const p = await previewModelImport(env.DB, editor, bad);
    expect(p.counts).toEqual({ create: 1, skip: 0, error: 3 });
    const errs = p.rows.flatMap((r) => r.errors).join(" ");
    for (const s of [
      "formula-like",
      "year_from must not be after",
      "https",
      "source_date",
      "unknown category",
      "lowercase-hyphenated",
      "only IN",
      "Duplicate row",
    ])
      expect(errs).toContain(s);
    await expect(commitModelImport(env.DB, editor, bad, "r")).rejects.toMatchObject({
      code: "invalid",
    });
  });

  it("rejects a wrong header and oversized files; requires catalogue.edit", async () => {
    await expect(previewModelImport(env.DB, editor, "a,b\n1,2")).rejects.toMatchObject({
      code: "invalid",
    });
    await expect(
      previewModelImport(env.DB, editor, `${header}\n` + "x".repeat(100_001)),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(previewModelImport(env.DB, reviewer, good)).rejects.toMatchObject({
      code: "forbidden",
    });
  });

  it("commits drafts only, once per checksum; re-import of the same rows is skipped", async () => {
    expect((await previewModelImport(env.DB, editor, good)).counts).toEqual({
      create: 2,
      skip: 0,
      error: 0,
    });
    expect(await commitModelImport(env.DB, editor, good, "r")).toEqual({
      create: 2,
      skip: 0,
      error: 0,
    });
    const rows = await env.DB.prepare(
      "SELECT v.publish_status AS vs, m.publish_status AS ms, b.publish_status AS bs FROM vehicle_variants v JOIN vehicle_models m ON m.id = v.model_id JOIN vehicle_brands b ON b.id = m.brand_id WHERE b.slug = 'fixture-bikes'",
    ).all();
    expect(rows.results).toEqual([
      { vs: "draft", ms: "draft", bs: "draft" },
      { vs: "draft", ms: "draft", bs: "draft" },
    ]);
    await expect(commitModelImport(env.DB, editor, good, "r")).rejects.toMatchObject({
      code: "stale",
    });
    const again = await previewModelImport(
      env.DB,
      editor,
      good.replace("2026-11-01\n", "2026-11-02\n"),
    );
    expect(again.counts.skip).toBe(2);
    expect((await searchCatalogue(env.DB, "alpha", 1)).length).toBe(0);
  });
});
