import { expect, test } from "@playwright/test";

const THIRD_PARTY =
  /googletagmanager|google-analytics|clarity\.ms|doubleclick|googlesyndication|adservice\.google|adsbygoogle|pagead2/;

test("public catalogue journey: home → vehicles → variant → product with honest states", async ({
  page,
}) => {
  const hits: string[] = [];
  page.on("request", (r) => {
    if (THIRD_PARTY.test(r.url())) hits.push(r.url());
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("EV Battery Repair");
  await page
    .getByRole("link", { name: /Electric scooters/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/vehicles\/electric-scooters$/);
  await page.getByRole("link", { name: /Demo Motors/ }).click();
  await page.getByRole("link", { name: /Sample S1/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Sample S1 battery repair");
  await page.getByRole("link", { name: /Standard/ }).click();
  await expect(page.locator('[data-fitment="verified"]')).toHaveCount(1);
  await expect(page.locator('[data-fitment="pending"]')).toHaveCount(1);
  await page.getByRole("link", { name: /Demo 48V scooter traction pack/ }).click();
  await expect(page.locator("[data-cta]")).toHaveAttribute("data-cta", "book_installation");
  await expect(page.getByTestId("price")).toContainText("quoted after inspection");
  await expect(page.getByRole("alert")).toContainText("high-voltage");
  // Breadcrumb JSON-LD present and no private notes anywhere.
  expect(await page.locator('script[type="application/ld+json"]').count()).toBe(1);
  expect(await page.content()).not.toContain("PRIVATE");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
  expect(hits).toEqual([]);
});

test("rejected fitment is never recommended; unverified specs are labelled unknown", async ({
  page,
}) => {
  await page.goto("/vehicles/electric-scooters/demo-motors/sample-s1/long-range");
  await expect(page.getByText("Demo 48V scooter traction pack")).toHaveCount(0);
  await expect(page.locator("td", { hasText: "Unknown" }).first()).toBeVisible();
  await expect(page.getByRole("caption")).toContainText("not yet verified");
});

test("locations: alias 301, drafts and unknown 404, no city page explosion", async ({
  request,
}) => {
  const alias = await request.get("/karnataka/bengaluru", { maxRedirects: 0 });
  expect(alias.status()).toBe(301);
  expect(alias.headers()["location"]).toMatch(/\/karnataka\/bangalore$/);
  for (const p of [
    "/karnataka/mysore",
    "/tamil-nadu",
    "/karnataka/bangalore/areas/hebbal",
    "/karnataka/bangalore/electric-car-battery-repair",
    "/admin-x/y",
  ]) {
    expect((await request.get(p)).status(), p).toBe(404);
  }
  const city = await request.get("/karnataka/bangalore");
  expect(city.status()).toBe(200);
  expect(await city.text()).toContain("Electric scooter battery repair");
});

test("search: exact SKU, alias, empty state; results noindex", async ({ page }) => {
  await page.goto("/search?q=DEMO-PACK-48");
  await expect(page.getByText("exact part number match")).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await page.goto("/search?q=s1");
  await expect(page.getByRole("link", { name: /Sample S1/ })).toBeVisible();
  await page.goto("/search?q=zzzznotathing");
  await expect(page.getByText("No results")).toBeVisible();
  await page.goto("/search?q=draft");
  await expect(page.getByText("No results")).toBeVisible();
});

test("header search and mobile menu work without JavaScript", async ({ browser }) => {
  const ctx = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 360, height: 780 },
  });
  const page = await ctx.newPage();
  await page.goto("/");
  await page.getByText("Menu").click();
  await expect(page.getByRole("link", { name: "Buy Batteries" }).first()).toBeVisible();
  await page.getByLabel("Search vehicles, batteries and parts").fill("charger");
  await page.getByRole("button", { name: "Search" }).first().click();
  await expect(page).toHaveURL(/\/search\?q=charger/);
  await expect(page.getByRole("link", { name: /Demo scooter charger/ })).toBeVisible();
  await ctx.close();
});

test("sitemap lists published pages only", async ({ request }) => {
  const xml = await (await request.get("/sitemap.xml")).text();
  expect(xml).toContain("/karnataka/bangalore/electric-scooter-battery-repair");
  expect(xml).toContain("/products/demo-48v-scooter-pack");
  expect(xml).not.toContain("draft");
  expect(xml).not.toContain("/admin");
  expect(xml).not.toContain("mysore");
});
