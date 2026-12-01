import { expect, test, type Page } from "@playwright/test";
import { createHmac } from "node:crypto";

const DEMO_PASSWORD = "Local-Demo-Only-2026!";
const THIRD_PARTY =
  /googletagmanager|google-analytics|clarity\.ms|doubleclick|googlesyndication|adservice\.google|adsbygoogle|pagead2/;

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

  // INQUIRY-CRM staff inbox: a guest enquiry arrives masked; reveal is audited.
  const created = await page.request.post("/api/v1/leads", {
    headers: {
      Origin: new URL(page.url()).origin,
      "x-turnstile-token": "local-synthetic-turnstile-pass",
    },
    data: {
      kind: "repair",
      idempotencyKey: crypto.randomUUID(),
      categorySlug: "electric-scooters",
      symptom: "reduced_range",
      safety: { heat: false, smoke: false, swelling: false, water: false, fire: false },
      stateSlug: "karnataka",
      citySlug: "bangalore",
      serviceMode: "workshop",
      preferredWindow: "asap",
      name: "Inbox Demo",
      phone: "9000000199",
      email: "",
      noticeAccepted: true,
      noticeVersion: "2026-12-draft-1",
      marketingOptIn: false,
      referralInterest: false,
      website: "",
    },
  });
  expect(created.status()).toBe(201);
  const { reference } = (await created.json()) as { reference: string };
  await page.goto("/admin");
  await expect(page.getByTestId("lead-summary")).toBeVisible();
  await page.getByRole("link", { name: "Lead inbox" }).click();
  const row = page.getByTestId("lead-row").filter({ hasText: reference });
  await expect(row).toContainText("+91 ••••• 199");
  await row.getByRole("link", { name: reference }).click();
  await expect(page.getByTestId("lead-phone")).toHaveText("+91 ••••• 199");
  await page.getByRole("button", { name: "Show full contact details (audited)" }).click();
  await expect(page.getByTestId("lead-phone")).toHaveText("+919000000199");
  await page.getByLabel("Outcome").selectOption("no_answer");
  await page.getByRole("button", { name: "Record attempt" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await expect(page.getByTestId("attempts")).toContainText("phone: no answer");
  await page.getByLabel("New status").selectOption("qualified");
  await page.getByRole("button", { name: "Update status" }).click();
  await expect(page.getByTestId("lead-status")).toHaveText("qualified");
  await page.getByLabel("New status").selectOption("lost");
  await page.getByRole("button", { name: "Update status" }).click();
  await expect(page.getByRole("alert")).toContainText("need a reason code");
  expect(hits).toEqual([]);
  // Authentication Settings (doc 50): security admin with fresh TOTP.
  await page.goto("/admin/settings/authentication");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Authentication Settings");
  await expect(page.getByRole("heading", { name: "Future OTP" })).toBeVisible();
  await expect(page.getByRole("switch", { name: /Mobile SMS OTP|Off/ }).first()).toBeVisible();
  const sms = page.locator("li", { hasText: "Mobile SMS OTP" }).getByRole("switch");
  await expect(sms).toBeDisabled();
  await expect(page.locator("li", { hasText: "Authenticator app MFA" })).toContainText(
    "Required (locked on)",
  );
  const guestCheckout = page.locator("li", { hasText: "Guest checkout" }).getByRole("switch");
  await guestCheckout.uncheck();
  await page.getByLabel("Reason for change").fill("Checkout gate not passed yet");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText(/Saved\. Policy version 2/)).toBeVisible();
  await page.getByRole("button", { name: "View change history" }).click();
  await expect(page.getByText(/auth_guest_checkout: true → false/)).toBeVisible();

  // Doc 61 capability view: read-only, honest states.
  await page.goto("/admin/capabilities");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Capabilities and readiness");
  await expect(page.locator('tr[data-capability="auth.email_password"]')).toContainText("Enabled");
  await expect(page.locator('tr[data-capability="auth.sms_otp"]')).toContainText("Planned");
  await expect(page.locator('tr[data-capability="commerce.checkout"]')).toContainText("Planned");
  await expect(page.locator('tr[data-capability="auth.google"]')).toContainText(
    "Needs configuration",
  );
  await expect(page.getByRole("switch")).toHaveCount(0);

  // Monetization Settings (docs 51–53): everything off; pause is immediate.
  await page.goto("/admin/settings/monetization");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Monetization Settings");
  await expect(page.getByTestId("monetization-status")).toHaveText("Off");
  await expect(page.locator('li[data-channel="adsense"]')).toContainText("Planned");
  await expect(page.getByText("Ad preview — no live request (article_inline_1)")).toBeVisible();
  page.once("dialog", (d) => d.accept("E2E emergency drill"));
  await page.getByRole("button", { name: "Pause all public monetization" }).click();
  await expect(page.getByTestId("monetization-status")).toHaveText("Paused");
  await page.getByRole("button", { name: "View change history" }).click();
  await expect(page.getByText(/pause · .*monetization_paused: false → true/)).toBeVisible();
  expect(hits).toEqual([]);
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

test("auth pages: neutral register/reset, honest method availability, gated library routes", async ({
  page,
  request,
}, testInfo) => {
  const caps = await (await request.get("/api/v1/auth/capabilities")).json();
  expect(caps).toMatchObject({
    emailPassword: true,
    google: false,
    guestBooking: true,
    guestCheckout: false,
  });
  expect((await request.post("/api/auth/two-factor/disable", { data: {} })).status()).toBe(404);
  expect((await request.post("/api/auth/delete-user", { data: {} })).status()).toBe(404);

  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Continue with Google" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Create a customer account" })).toBeVisible();

  const email = `new-${testInfo.project.name}-${Date.now()}@demo.batteryrepair.test`;
  await page.goto("/register");
  await page.getByLabel("Full name").fill("Synthetic Tester");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("synthetic-password-123");
  await page.getByLabel("Confirm password").fill("synthetic-password-123");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText(/If this email can be registered/)).toBeVisible();

  // Existing account gets the same neutral message.
  await page.goto("/register");
  await page.getByLabel("Full name").fill("Someone");
  await page.getByLabel("Email").fill("customer.a@demo.batteryrepair.test");
  await page.getByLabel("Password", { exact: true }).fill("synthetic-password-123");
  await page.getByLabel("Confirm password").fill("synthetic-password-123");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText(/If this email can be registered/)).toBeVisible();

  // Unverified account cannot sign in.
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("synthetic-password-123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText(/verify your email first/i)).toBeVisible();

  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill("nobody@demo.batteryrepair.test");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText(/If an account exists for this email/)).toBeVisible();

  const reset = await page.goto("/reset-password");
  expect(reset?.headers()["cache-control"]).toBe("private, no-store");
  await expect(page.getByText(/invalid or has expired/)).toBeVisible();
});

test("customer security page lists sessions and signs out other devices; setup requires sign-in", async ({
  page,
  request,
}) => {
  const anon = await request.get("/setup", { maxRedirects: 0 });
  expect(anon.status()).toBe(303);
  await page.goto("/login?returnTo=/my-account/security");
  await page.getByLabel("Email").fill("customer.b@demo.batteryrepair.test");
  await page.getByLabel("Password").fill(DEMO_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/my-account\/security$/);
  await expect(page.getByText("This device")).toBeVisible();
  await page.getByRole("button", { name: "Sign out other devices" }).click();
  await expect(page.getByText("Signed out of all other devices.")).toBeVisible();
  const session = await page.request.get("/api/auth/get-session");
  expect(JSON.stringify(await session.json())).not.toMatch(/"token"/);
  await page.goto("/setup");
  await expect(page.getByText("There are no pending invitations")).toBeVisible();
});

test("no ad, analytics or replay network requests on any current route", async ({ page }) => {
  const hits = trackThirdParty(page);
  for (const path of [
    "/",
    "/login",
    "/register",
    "/verify",
    "/forgot-password",
    "/reset-password",
    "/karnataka/bangalore",
    "/blog/anything",
    "/ads.txt",
  ]) {
    await page.goto(path);
  }
  const adsTxt = await page.request.get("/ads.txt");
  expect(adsTxt.status()).toBe(404);
  const policy = await (
    await page.request.get("/api/v1/monetization/policy?contentKey=blog_article:ev-battery-care")
  ).json();
  expect(policy).toMatchObject({ allowed: false, slots: [] });
  expect(hits).toEqual([]);
});
