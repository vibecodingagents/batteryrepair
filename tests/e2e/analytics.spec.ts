import { expect, test } from "@playwright/test";

const THIRD_PARTY = /googletagmanager|google-analytics|clarity\.ms|doubleclick|googlesyndication/;

// Fresh context: no consent decision yet.
test.use({ storageState: { cookies: [], origins: [] } });

test("consent banner: decline sends nothing; accept sends a template-only page_view; withdraw stops", async ({
  page,
}) => {
  const posts: string[] = [];
  const third: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/v1/analytics/events")) posts.push(r.postData() ?? "");
    if (THIRD_PARTY.test(r.url())) third.push(r.url());
  });

  await page.goto(
    "/vehicles/electric-scooters/demo-motors/sample-s1?utm_source=x&phone=9876543210",
  );
  const banner = page.getByRole("region", { name: "Analytics consent" });
  await expect(banner).toBeVisible();
  await page.getByRole("button", { name: "Decline" }).click();
  await expect(banner).toBeHidden();
  await page.reload();
  await expect(banner).toBeHidden();
  expect(posts).toEqual([]);

  await page.getByRole("button", { name: "Analytics settings" }).click();
  await page.getByRole("button", { name: "Accept analytics" }).click();
  await expect.poll(() => posts.length).toBeGreaterThan(0);
  const sent = posts.join("\n");
  expect(sent).toContain('"page_template":"/vehicles/[category]/[brand]/[model]"');
  expect(sent).toContain('"page_group":"vehicle_model"');
  expect(sent).not.toMatch(/sample-s1|9876543210|utm_source|phone/);

  // Search reports only a bucket, never the typed query.
  posts.length = 0;
  await page.goto("/search?q=secret-sentinel-text");
  await expect.poll(() => posts.join("\n")).toContain("search_no_results");
  expect(posts.join("\n")).not.toContain("secret-sentinel-text");

  // Withdraw: subsequent navigation sends nothing.
  await page.getByRole("button", { name: "Withdraw analytics consent" }).click();
  posts.length = 0;
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  expect(posts).toEqual([]);
  // GTM is never configured in test environments, so no third-party request at all.
  expect(third).toEqual([]);
});

test("no analytics config, banner or events on private or auth pages", async ({ page }) => {
  for (const path of ["/login", "/register", "/my-account", "/admin", "/mfa"]) {
    await page.goto(path);
    expect(await page.locator("#br-analytics").count(), path).toBe(0);
    await expect(page.getByRole("region", { name: "Analytics consent" })).toHaveCount(0);
  }
});

test("public HTML does not depend on the consent cookie (cache-safe)", async ({ request }) => {
  const a = await (await request.get("/vehicles", { headers: { cookie: "" } })).text();
  const b = await (
    await request.get("/vehicles", {
      headers: { cookie: "br_consent=v%3D2026-11-draft-1%7Ca%3D1%7Cad%3D0" },
    })
  ).text();
  const strip = (s: string) => s.replace(/x-request-id[^\n]*/gi, "");
  expect(strip(a)).toBe(strip(b));
});
