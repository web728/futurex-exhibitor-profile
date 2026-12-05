import { expect, test } from "@playwright/test";
import { login, USERS } from "./helpers";

test("exhibitor can create a full-size invitation without changing stall details", async ({ page }) => {
  await login(page, USERS.shell);
  await page.goto("/portal/downloads");
  await expect(page.getByRole("heading", { name: "Personalized Exhibitor Invitation" })).toBeVisible();
  const hall = page.getByLabel("Hall Number");
  const stall = page.getByLabel("Stall Number");
  const originalHall = await hall.inputValue();
  const originalStall = await stall.inputValue();
  await hall.fill("A/B");
  await stall.fill("B06+07/8");
  await page.getByLabel("Company Logo").setInputFiles("public/brand/event-logo.png");
  const button = page.getByRole("button", { name: "Download Invitation" });
  await expect(button).toBeEnabled({ timeout: 30_000 });
  const downloadPromise = page.waitForEvent("download");
  await button.click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^OMI2027_.+_Invitation\.png$/);
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  const png = Buffer.concat(chunks);
  expect(png.readUInt32BE(16)).toBe(1080);
  expect(png.readUInt32BE(20)).toBe(1350);
  await page.reload();
  await expect(hall).toHaveValue(originalHall);
  await expect(stall).toHaveValue(originalStall);
});

test("invitation logo endpoint requires authentication", async ({ request }) => {
  const response = await request.get("/api/invitation-logo/000000000000000000000001", { maxRedirects: 0 });
  expect([401, 403, 307, 308]).toContain(response.status());
});


test("shell specifications are visible and downloadable only for shell bookings", async ({ page }) => {
  await login(page, USERS.shell);
  await page.goto("/portal/downloads");
  await expect(page.getByText("2 resources", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Shell Scheme Stall Specifications & Branding Guide" })).toBeVisible();
  const response = await page.request.get("/api/downloads/shell-specifications");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("application/pdf");
  expect((await response.body()).subarray(0, 5).toString()).toBe("%PDF-");
});

test("bare space cannot see or directly download shell specifications", async ({ page }) => {
  await login(page, USERS.bare);
  await page.goto("/portal/downloads");
  await expect(page.getByText("1 resource", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Personalized Exhibitor Invitation" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Shell Scheme Stall Specifications & Branding Guide" })).toHaveCount(0);
  for (const suffix of ["", "?preview=1"]) {
    expect((await page.request.get(`/api/downloads/shell-specifications${suffix}`)).status()).toBe(403);
  }
});
