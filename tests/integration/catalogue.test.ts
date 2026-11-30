import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import {
  getArea,
  getCity,
  getLocalService,
  getState,
  listAllCities,
  listAreas,
  servicesInCity,
} from "../../src/domains/catalogue/locations";
import {
  getProduct,
  isFitmentSensitive,
  productFitments,
} from "../../src/domains/catalogue/products";
import { searchCatalogue } from "../../src/domains/catalogue/search";
import { getService, serviceLocations } from "../../src/domains/catalogue/services";
import {
  getBrand,
  getCategory,
  getModel,
  getVariant,
  listCategories,
  variantProducts,
  variantSpecs,
} from "../../src/domains/catalogue/vehicles";
import { seedCatalogue } from "../helpers/catalogue-fixtures";

const DEMO = 1 as const;
const PROD = 0 as const;

beforeAll(seedCatalogue);

describe("locations (docs 02, 61)", () => {
  it("returns published states/cities/areas; drafts and malformed slugs look missing", async () => {
    const ka = await getState(env.DB, "karnataka", DEMO);
    expect(ka?.name).toBe("Karnataka");
    expect(await getState(env.DB, "tamil-nadu", DEMO)).toBeNull();
    expect(await getState(env.DB, "Karnataka", DEMO)).toBeNull();
    expect((await getCity(env.DB, ka!, "bangalore", DEMO)).kind).toBe("found");
    expect((await getCity(env.DB, ka!, "mysore", DEMO)).kind).toBe("missing");
    expect((await listAreas(env.DB, "c-blr", DEMO)).map((a) => a.slug)).toEqual(["whitefield"]);
    expect(await getArea(env.DB, "c-blr", "hebbal", DEMO)).toBeNull();
  });

  it("resolves aliases only to a published canonical target", async () => {
    const ka = (await getState(env.DB, "karnataka", DEMO))!;
    expect(await getCity(env.DB, ka, "bengaluru", DEMO)).toEqual({
      kind: "alias",
      canonicalSlug: "bangalore",
    });
    expect(await getCity(env.DB, ka, "mysuru", DEMO)).toEqual({ kind: "missing" });
  });

  it("production never exposes demo locations", async () => {
    expect(await getState(env.DB, "karnataka", PROD)).toBeNull();
    expect(await getState(env.DB, "realstate", PROD)).not.toBeNull();
    expect((await listAllCities(env.DB, PROD)).length).toBe(0);
  });

  it("lists only services with ACTIVE coverage in the city", async () => {
    expect((await servicesInCity(env.DB, "c-blr", DEMO)).map((s) => s.localSlug)).toEqual([
      "electric-scooter-battery-repair",
    ]);
    expect(await getLocalService(env.DB, "c-blr", "electric-car-battery-repair", DEMO)).toBeNull();
    const svc = await getService(env.DB, "electric-scooter", DEMO);
    expect((await serviceLocations(env.DB, svc!.id, DEMO)).map((l) => l.citySlug)).toEqual([
      "bangalore",
    ]);
    expect(await getService(env.DB, "battery-refurbishment", DEMO)).toBeNull();
  });
});

describe("vehicle catalogue and fitment (doc 06)", () => {
  it("navigates category → brand → model → variant; drafts hidden", async () => {
    const cats = await listCategories(env.DB, DEMO);
    expect(cats.find((c) => c.slug === "electric-scooters")?.modelCount).toBe(1);
    const cat = (await getCategory(env.DB, "electric-scooters", DEMO))!;
    const brand = (await getBrand(env.DB, cat.id, "demo-motors", DEMO))!;
    expect(await getModel(env.DB, cat.id, brand.id, "draft-d9", DEMO)).toBeNull();
    const model = (await getModel(env.DB, cat.id, brand.id, "sample-s1", DEMO))!;
    expect((await getVariant(env.DB, model.id, "standard", DEMO))?.yearFrom).toBe(2023);
    // Brand under a category where it has no models is not found (no page explosion).
    const cars = (await getCategory(env.DB, "electric-cars", DEMO))!;
    expect(await getBrand(env.DB, cars.id, "demo-motors", DEMO)).toBeNull();
  });

  it("shows spec values only when verified and current; unverified values stay unknown", async () => {
    const [std] = await variantSpecs(env.DB, "v-std", DEMO);
    expect(std).toMatchObject({ verified: true, voltageMv: 51200, capacityMah: 30000 });
    const [lr] = await variantSpecs(env.DB, "v-lr", DEMO);
    expect(lr).toMatchObject({
      verified: false,
      voltageMv: null,
      capacityMah: null,
      chemistry: null,
    });
  });

  it("variant products use effective fitment: rejected excluded, expired verified degrades, private notes never projected", async () => {
    const std = await variantProducts(env.DB, "v-std", DEMO);
    expect(std.map((p) => [p.sku, p.fitment])).toEqual([
      ["DEMO-PACK-48", "verified"],
      ["DEMO-CHG-1", "pending"],
    ]);
    const lr = await variantProducts(env.DB, "v-lr", DEMO);
    expect(lr.map((p) => [p.sku, p.fitment])).toEqual([["DEMO-CHG-1", "pending"]]);
    expect(JSON.stringify([...std, ...lr])).not.toContain("PRIVATE");
  });

  it("product page lists only verified fitments and is hidden when draft", async () => {
    const pack = (await getProduct(env.DB, "demo-48v-scooter-pack", DEMO))!;
    expect(isFitmentSensitive(pack)).toBe(true);
    const fits = await productFitments(env.DB, pack.id, DEMO);
    expect(fits).toEqual([
      {
        vehicle: "Demo Motors Sample S1",
        variant: "Standard",
        path: "/vehicles/electric-scooters/demo-motors/sample-s1/standard",
        fitment: "verified",
        restrictions: "Professional installation only.",
      },
    ]);
    expect(await getProduct(env.DB, "demo-draft-product", DEMO)).toBeNull();
    expect(await getProduct(env.DB, "demo-48v-scooter-pack", PROD)).toBeNull();
  });

  it("withdrawing a verified decision immediately removes it", async () => {
    await env.DB.prepare(
      "UPDATE product_compatibility SET decision = 'withdrawn' WHERE id = 'f1'",
    ).run();
    expect(
      (await variantProducts(env.DB, "v-std", DEMO)).find((p) => p.sku === "DEMO-PACK-48")?.fitment,
    ).toBe("pending");
    await env.DB.prepare(
      "UPDATE product_compatibility SET decision = 'current' WHERE id = 'f1'",
    ).run();
  });

  it("database refuses verified fitment without evidence and high-voltage checkout", async () => {
    await expect(
      env.DB.prepare(
        "INSERT INTO product_compatibility (id,product_id,variant_id,pack_role,fitment_status,decision,is_demo) VALUES ('fx','p-chg','v-std','auxiliary','verified','current',1)",
      ).run(),
    ).rejects.toThrow(/CHECK/);
    await expect(
      env.DB.prepare(
        "INSERT INTO products (id,slug,name,sku,primary_category_id,condition,risk_class,sale_mode,publish_status,is_demo,updated_at) VALUES ('px','px','x','PX','pc-battery-cells','new','high_voltage','checkout','draft',1,0)",
      ).run(),
    ).rejects.toThrow(/CHECK/);
  });
});

describe("search (doc 07)", () => {
  it("exact SKU/OEM first, aliases and prefix matches, published only", async () => {
    const sku = await searchCatalogue(env.DB, "demo-pack-48", DEMO);
    expect(sku[0]).toMatchObject({
      kind: "product",
      exact: true,
      path: "/products/demo-48v-scooter-pack",
    });
    expect((await searchCatalogue(env.DB, "DM-S1-PK-0001", DEMO))[0]?.exact).toBe(true);
    expect(
      (await searchCatalogue(env.DB, "s1", DEMO)).some(
        (h) => h.path === "/vehicles/electric-scooters/demo-motors/sample-s1",
      ),
    ).toBe(true);
    expect((await searchCatalogue(env.DB, "sampl", DEMO)).some((h) => h.kind === "model")).toBe(
      true,
    );
    expect((await searchCatalogue(env.DB, "draft", DEMO)).length).toBe(0);
    expect(await searchCatalogue(env.DB, "demo", PROD)).toEqual([]);
  });

  it("FTS operators and SQL fragments in input are inert", async () => {
    for (const q of [
      'sample" OR "x',
      "s1 NEAR(demo)",
      "*",
      "'; DROP TABLE products; --",
      "a".repeat(500),
      "title:demo",
      "-sample",
    ]) {
      await expect(searchCatalogue(env.DB, q, DEMO)).resolves.toBeInstanceOf(Array);
    }
    expect(await env.DB.prepare("SELECT count(*) n FROM products").first()).toMatchObject({ n: 3 });
  });
});
