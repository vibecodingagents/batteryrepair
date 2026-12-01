import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import {
  createDraft,
  loadForEdit,
  updateRecord,
  ValidationFailed,
} from "../../src/domains/catalogue/editor";
import { transitionStatus } from "../../src/domains/catalogue/admin";
import { searchCatalogue } from "../../src/domains/catalogue/search";
import { actor, insertUser } from "../helpers/fixtures";
import { seedCatalogue } from "../helpers/catalogue-fixtures";

let editor: ReturnType<typeof actor>;
let publisher: ReturnType<typeof actor>;
const admin = (id: string) =>
  actor(id, { roles: ["admin"], twoFactorEnabled: true, mfaAssured: true });
async function grant(userId: string, perms: string[]) {
  for (const p of perms)
    await env.DB.prepare(
      "INSERT INTO user_permissions (id,user_id,permission,active,created_at) VALUES (?,?,?,1,0)",
    )
      .bind(crypto.randomUUID(), userId, p)
      .run();
}
const outcome = (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e: Error & { code?: string; fields?: Record<string, string> }) =>
      e instanceof ValidationFailed ? `invalid:${Object.keys(e.fields).join(",")}` : e.code,
  );
const ver = async (entity: "model" | "product" | "variant" | "service", id: string) =>
  Number((await loadForEdit(env.DB, entity, id))!.updated_at);

beforeAll(async () => {
  await seedCatalogue();
  const [e, p] = await Promise.all([insertUser("e2"), insertUser("p2")]);
  await grant(e, ["catalogue.edit"]);
  await grant(p, ["catalogue.edit", "catalogue.publish"]);
  [editor, publisher] = [admin(e), admin(p)];
});

describe("record editing", () => {
  it("lets an editor fill a draft model summary, which then passes the publish gate", async () => {
    const r = await updateRecord(
      env.DB,
      editor,
      {
        entity: "model",
        id: "m-d9",
        expectedUpdatedAt: await ver("model", "m-d9"),
        values: {
          name: "Draft D9",
          summary: "A synthetic scooter model used only in tests.",
          lifecycle_status: "unknown",
        },
      },
      "r",
    );
    expect(r.changed).toContain("summary");
    await transitionStatus(env.DB, editor, { entity: "model", id: "m-d9", to: "review" }, "r");
    expect(
      await outcome(
        transitionStatus(env.DB, publisher, { entity: "model", id: "m-d9", to: "published" }, "r"),
      ),
    ).toBe("ok");
  });

  it("editing a PUBLISHED record needs catalogue.publish; search refreshes", async () => {
    const values = {
      name: "Sample S1 Renamed",
      summary: "Synthetic demo model for local testing.",
      lifecycle_status: "current",
    };
    expect(
      await outcome(
        updateRecord(
          env.DB,
          editor,
          { entity: "model", id: "m-s1", expectedUpdatedAt: await ver("model", "m-s1"), values },
          "r",
        ),
      ),
    ).toBe("forbidden");
    expect(
      await outcome(
        updateRecord(
          env.DB,
          publisher,
          { entity: "model", id: "m-s1", expectedUpdatedAt: await ver("model", "m-s1"), values },
          "r",
        ),
      ),
    ).toBe("ok");
    expect(
      (await searchCatalogue(env.DB, "renamed", 1)).some((h) => h.title.includes("Renamed")),
    ).toBe(true);
  });

  it("rejects stale forms (optimistic concurrency)", async () => {
    const v = await ver("variant", "v-lr");
    const values = { name: "Long Range", year_from: "2024", year_to: "", oem_variant_code: "" };
    expect(
      await outcome(
        updateRecord(
          env.DB,
          publisher,
          { entity: "variant", id: "v-lr", expectedUpdatedAt: v, values },
          "r",
        ),
      ),
    ).toBe("ok");
    expect(
      await outcome(
        updateRecord(
          env.DB,
          publisher,
          {
            entity: "variant",
            id: "v-lr",
            expectedUpdatedAt: v,
            values: { ...values, oem_variant_code: "X" },
          },
          "r",
        ),
      ),
    ).toBe("stale");
  });

  it("converts display units to scaled integers; empty = unknown; invalid input rejected", async () => {
    const base = {
      name: "Demo charger",
      summary: "",
      manufacturer: "",
      oem_part_number: "",
      condition: "new",
      risk_class: "low",
      sale_mode: "checkout",
      price_inr: "2499.50",
      voltage_v: "51.2",
      capacity_ah: "",
      energy_kwh: "1.536",
      chemistry: "",
      connector: "",
    };
    expect(
      await outcome(
        updateRecord(
          env.DB,
          publisher,
          {
            entity: "product",
            id: "p-chg",
            expectedUpdatedAt: await ver("product", "p-chg"),
            values: base,
          },
          "r",
        ),
      ),
    ).toBe("ok");
    const rec = await loadForEdit(env.DB, "product", "p-chg");
    expect(rec).toMatchObject({
      price_paise: 249950,
      voltage_mv: 51200,
      capacity_mah: null,
      energy_wh: 1536,
      summary: null,
    });
    for (const [field, bad] of [
      ["price_inr", "-5"],
      ["price_inr", "1e9"],
      ["voltage_v", "abc"],
      ["capacity_ah", "0"],
    ] as const) {
      expect(
        await outcome(
          updateRecord(
            env.DB,
            publisher,
            {
              entity: "product",
              id: "p-chg",
              expectedUpdatedAt: await ver("product", "p-chg"),
              values: { ...base, [field]: bad },
            },
            "r",
          ),
        ),
      ).toBe(`invalid:${field}`);
    }
    expect(
      await outcome(
        updateRecord(
          env.DB,
          publisher,
          {
            entity: "product",
            id: "p-chg",
            expectedUpdatedAt: await ver("product", "p-chg"),
            values: { ...base, risk_class: "high_voltage" },
          },
          "r",
        ),
      ),
    ).toMatch(/^invalid/);
    expect(
      await outcome(
        updateRecord(
          env.DB,
          publisher,
          {
            entity: "product",
            id: "p-chg",
            expectedUpdatedAt: await ver("product", "p-chg"),
            values: { ...base, extra: "x" } as Record<string, string>,
          },
          "r",
        ),
      ),
    ).toMatch(/^invalid/);
  });
});

describe("draft creation", () => {
  it("creates draft products/services and inactive coverage only; duplicates and bad scope refused", async () => {
    const pid = await createDraft(
      env.DB,
      editor,
      "product",
      {
        sku: "NEW-SKU-1",
        slug: "new-sku-1",
        name: "New item",
        primary_category_id: "pc-battery-cells",
        condition: "new",
        risk_class: "low",
        sale_mode: "quote",
      },
      "r",
    );
    expect(
      await env.DB.prepare("SELECT publish_status, is_demo FROM products WHERE id = ?")
        .bind(pid)
        .first(),
    ).toEqual({ publish_status: "draft", is_demo: 0 });
    expect(
      await outcome(
        createDraft(
          env.DB,
          editor,
          "product",
          {
            sku: "NEW-SKU-1",
            slug: "other",
            name: "Dup",
            primary_category_id: "pc-battery-cells",
            condition: "new",
            risk_class: "low",
            sale_mode: "quote",
          },
          "r",
        ),
      ),
    ).toBe("invalid:_form");
    expect(
      await outcome(
        createDraft(
          env.DB,
          editor,
          "product",
          {
            sku: "bad sku",
            slug: "x",
            name: "x",
            primary_category_id: "pc-battery-cells",
            condition: "new",
            risk_class: "high_voltage",
            sale_mode: "checkout",
          },
          "r",
        ),
      ),
    ).toMatch(/^invalid/);
    const sid = await createDraft(
      env.DB,
      editor,
      "service",
      {
        slug: "bms-repair",
        local_slug: "bms-repair",
        name: "BMS repair",
        summary: "Professional assessment of battery management systems.",
        vehicle_category_id: "",
        hazard_class: "high_voltage",
      },
      "r",
    );
    expect(
      await env.DB.prepare("SELECT publish_status FROM services WHERE id = ?").bind(sid).first(),
    ).toEqual({ publish_status: "draft" });
    // Coverage needs coverage.edit; editor lacks it.
    expect(
      await outcome(
        createDraft(
          env.DB,
          editor,
          "coverage",
          { service_id: sid, city_id: "c-blr", area_id: "", mode: "workshop" },
          "r",
        ),
      ),
    ).toBe("forbidden");
    await grant(editor.userId, ["coverage.edit"]);
    expect(
      await outcome(
        createDraft(
          env.DB,
          editor,
          "coverage",
          { service_id: sid, city_id: "c-blr", area_id: "a-other-city", mode: "workshop" },
          "r",
        ),
      ),
    ).toBe("invalid:_form");
    const cid = await createDraft(
      env.DB,
      editor,
      "coverage",
      { service_id: sid, city_id: "c-blr", area_id: "", mode: "workshop" },
      "r",
    );
    expect(
      await env.DB.prepare("SELECT active FROM service_coverage WHERE id = ?").bind(cid).first(),
    ).toEqual({ active: 0 });
  });
});
