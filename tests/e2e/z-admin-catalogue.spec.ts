import { expect, test } from "@playwright/test";
import { createHmac } from "node:crypto";

// Runs last (file order) and restores what it changes.
const DEMO_PASSWORD = "Local-Demo-Only-2026!";
function totp(secretB32: string) {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0,
    value = 0;
  const out: number[] = [];
  for (const ch of secretB32.replace(/=+$/, "").toUpperCase()) {
    value = (value << 5) | A.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const mac = createHmac("sha1", Buffer.from(out)).update(msg).digest();
  const o = mac[mac.length - 1]! & 15;
  return String((mac.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

test("catalogue admin: publish a second city by data, review fitment, preview an import", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "stateful admin flow runs once");
  await page.goto("/login?returnTo=/admin/locations");
  await page.getByLabel("Email").fill("catalogue@demo.batteryrepair.test");
  await page.getByLabel("Password").fill(DEMO_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/mfa\?returnTo=/);
  await page.getByLabel("Password").fill(DEMO_PASSWORD);
  await page.getByRole("button", { name: "Continue" }).click();
  const secret = (await page.getByLabel("Authenticator setup key").textContent())!.trim();
  await page.getByLabel("6-digit code").fill(totp(secret));
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page).toHaveURL(/\/admin\/locations$/);
  // Catalogue admins have no lead-inbox grant (least privilege).
  expect((await page.request.get("/admin/leads")).status()).toBe(403);

  // Doc 61: a second city goes live through records only (no source changes).
  expect((await page.request.get("/karnataka/mysore")).status()).toBe(404);
  const mysore = page.locator('tr[data-row="city:Mysore, Karnataka"]');
  await mysore.getByRole("button", { name: "Send to review" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await mysore.getByRole("button", { name: "Publish" }).click();
  await expect(mysore.locator("[data-status]")).toHaveText("published");
  const pub = await page.request.get("/karnataka/mysore");
  expect(pub.status()).toBe(200);
  expect(await pub.text()).toContain("No active services yet");
  // Publishing a city whose state is draft is refused by the server gate.
  const chennai = page.locator('tr[data-row="city:Chennai, Tamil Nadu"]');
  await chennai.getByRole("button", { name: "Send to review" }).click();
  await chennai.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByRole("alert")).toContainText("Publish the state first.");

  // Fitment review: verify the pending charger, then withdraw it again.
  await page.goto("/admin/catalogue/fitment");
  const row = page.locator(
    '[data-fitment-row="DEMO-CHG-1:Demo Motors (synthetic) Sample S1 Standard"]',
  );
  await row.getByRole("button", { name: "Verify" }).click();
  await expect(page.getByRole("alert")).toContainText("evidence source");
  await row.getByLabel("Evidence source").selectOption({ index: 1 });
  await row.getByRole("button", { name: "Verify" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  const variant = await (
    await page.request.get("/vehicles/electric-scooters/demo-motors/sample-s1/standard")
  ).text();
  expect(variant.match(/data-fitment="verified"/g)?.length).toBe(2);

  // Import preview (dry run) shows row errors and never publishes.
  await page.goto("/admin/catalogue/import");
  await page
    .getByLabel("CSV content")
    .fill(
      "category_slug,brand_name,brand_slug,model_name,model_slug,market,lifecycle_status,variant_name,variant_slug,year_from,year_to,oem_variant_code,source_url,source_date\nelectric-scooters,=CMD(),x,M,m,IN,current,V,v,,,,https://example.test,2026-01-01\n",
    );
  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.getByTestId("import-counts")).toContainText("Errors: 1");
  await expect(page.getByRole("button", { name: /Commit/ })).toHaveCount(0);

  // Field editing: open a draft model's edit form and save without changes.
  await page.goto("/admin/catalogue");
  await page
    .locator('tr[data-row="model:Example EV Co (synthetic) Draft D9"]')
    .getByRole("link", { name: "Edit" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Edit vehicle model");
  await page
    .getByLabel("Summary (public)")
    .fill("Synthetic draft scooter model used for end-to-end tests.");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status")).toContainText("Saved (summary)");

  // Analytics overview: honest statuses, never fake zeros.
  await page.goto("/admin/analytics");
  await expect(page).toHaveURL(/\/admin\/analytics\/overview$/);
  await expect(
    page.locator('[data-integration="GA4 reporting (Data API)"] [data-status]'),
  ).toHaveText("Not configured");
  await expect(page.locator('[data-panel="leads"]')).toContainText("Not available yet");

  // Restore state.
  await page.goto("/admin/catalogue/fitment");
  await page
    .locator('[data-fitment-row="DEMO-CHG-1:Demo Motors (synthetic) Sample S1 Standard"]')
    .getByRole("button", { name: "Withdraw" })
    .click();
  await page.goto("/admin/locations");
  await page
    .locator('tr[data-row="city:Mysore, Karnataka"]')
    .getByRole("button", { name: "Archive" })
    .click();
  expect((await page.request.get("/karnataka/mysore")).status()).toBe(404);
});
