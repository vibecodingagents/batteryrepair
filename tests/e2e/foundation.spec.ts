import { expect, test, type Page } from "@playwright/test";
import { createHmac } from "node:crypto";

const DEMO_PASSWORD = "Local-Demo-Only-2026!";
const THIRD_PARTY = /googletagmanager|google-analytics|clarity\.ms|doubleclick/;

function base32Decode(s: string): Buffer {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0,
    value = 0;
  const out: number[] = [];
  for (const ch of s.replace(/=+$/, "").toUpperCase()) {
    value = (value << 5) | A.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}
function totp(secretB32: string, at = Date.now()) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const mac = createHmac("sha1", base32Decode(secretB32)).update(msg).digest();
  const o = mac[mac.length - 1]! & 15;
  return String((mac.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

function trackThirdParty(page: Page) {
  const hits: string[] = [];
  page.on("request", (r) => {
    if (THIRD_PARTY.test(r.url())) hits.push(r.url());
  });
  return hits;
}

test("home renders accessibly with safety notice, headers and no third-party tags", async ({
  page,
}) => {
  const hits = trackThirdParty(page);
  const res = await page.goto("/");
  expect(res?.status()).toBe(200);
  const h = res!.headers();
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/);
  expect(h["x-robots-tag"]).toContain("noindex");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("EV Battery Repair");
  await expect(page.getByRole("alert")).toContainText("Do not attempt to open or repair");
  await expect(page.getByRole("note")).toContainText("synthetic demo data");
  // No horizontal scrolling at 360px.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
  expect(hits).toEqual([]);
});

test("unknown paths return a real 404 page", async ({ page }) => {
  const res = await page.goto("/karnataka/not-a-city");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page not found");
});

test("robots.txt disallows everything outside production", async ({ request }) => {
  const res = await request.get("/robots.txt");
  expect(await res.text()).toContain("Disallow: /");
});

test("private routes redirect anonymous users and are never cacheable", async ({ request }) => {
  for (const path of ["/admin", "/my-account"]) {
    const res = await request.get(path, { maxRedirects: 0 });
    expect(res.status()).toBe(303);
    expect(res.headers()["location"]).toContain(`/login?returnTo=`);
    expect(res.headers()["cache-control"]).toBe("private, no-store");
  }
  const file = await request.get("/api/v1/files/00000000-0000-4000-8000-000000000000");
  expect(file.status()).toBe(401);
});

test("customer signs in, reaches own account, is forbidden from admin", async ({ page }) => {
  await page.goto("/login?returnTo=/my-account");
  await page.getByLabel("Email").fill("customer.a@demo.batteryrepair.test");
  await page.getByLabel("Password").fill(DEMO_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/my-account$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("My account");
  const res = await page.goto("/admin");
  expect(res?.status()).toBe(403);
});

test("wrong password shows a generic error", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("nobody@demo.batteryrepair.test");
  await page.getByLabel("Password").fill("wrong-password-123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Sign-in failed. Check your details and try again.")).toBeVisible();
});

test("admin must enroll TOTP, then needs TOTP on every new sign-in; private pages load no tags", async ({
  page,
  browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "stateful enrollment runs once");
  const hits = trackThirdParty(page);
  await page.goto("/login?returnTo=/admin");
  await page.getByLabel("Email").fill("admin@demo.batteryrepair.test");
  await page.getByLabel("Password").fill(DEMO_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/mfa\?returnTo=%2Fadmin/);
  await page.getByLabel("Password").fill(DEMO_PASSWORD);
  await page.getByRole("button", { name: "Continue" }).click();
  const secret = (await page.getByLabel("Authenticator setup key").textContent())!.trim();
  await page.getByLabel("6-digit code").fill(totp(secret));
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Admin dashboard");
  expect(hits).toEqual([]);

  // New browser context: password alone is not enough.
  const ctx = await browser.newContext();
  const p2 = await ctx.newPage();
  await p2.goto("/login?returnTo=/admin");
  await p2.getByLabel("Email").fill("admin@demo.batteryrepair.test");
  await p2.getByLabel("Password").fill(DEMO_PASSWORD);
  await p2.getByRole("button", { name: "Sign in" }).click();
  await expect(p2).toHaveURL(/\/mfa/);
  const blocked = await p2.request.get("/admin", { maxRedirects: 0 });
  expect(blocked.status()).toBe(303);
  await p2.getByLabel(/6-digit code/).fill(totp(secret));
  await p2.getByRole("button", { name: "Verify" }).click();
  await expect(p2).toHaveURL(/\/admin$/);
  await p2.getByRole("button", { name: "Sign out" }).click();
  await expect(p2).toHaveURL(/\/login$/);
  const after = await p2.request.get("/admin", { maxRedirects: 0 });
  expect(after.status()).toBe(303);
  await ctx.close();
});
