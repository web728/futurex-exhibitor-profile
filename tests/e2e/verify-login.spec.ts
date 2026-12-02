import { expect, test } from "@playwright/test";
import { PASSWORD, USERS } from "./helpers";

const qrPath = `/admin/verify?n=OMIE27-ME-0001&v=1&t=${"a".repeat(40)}`;

async function signInFromQr(page: import("@playwright/test").Page, email: string) {
  await page.goto(qrPath);
  await expect(page).toHaveURL(/\/login\?callbackUrl=/);
  expect(new URL(page.url()).searchParams.get("callbackUrl")).toBe(qrPath);
  await page.getByLabel("Email Address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign In" }).click();
}

test("organizer login returns to the scanned QR and automatically verifies it", async ({ page }) => {
  await signInFromQr(page, USERS.admin);
  await expect(page).toHaveURL(new RegExp("/admin/verify\\?"));
  const url = new URL(page.url());
  expect(url.pathname + url.search).toBe(qrPath);
  // A deliberately forged QR must still be rejected by the unchanged backend.
  await expect(page.getByRole("heading", { name: "Invalid Pass", exact: true })).toBeVisible();
});

test("exhibitors cannot verify organizer QR credentials", async ({ page }) => {
  await signInFromQr(page, USERS.shell);
  await expect(page).toHaveURL(/\/portal(?:\/|$)/);
  await expect(page.getByRole("heading", { name: "Invalid Pass", exact: true })).toHaveCount(0);
});
