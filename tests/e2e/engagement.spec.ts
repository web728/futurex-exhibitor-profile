import { test, expect } from "@playwright/test";
import QRCode from "qrcode";
import { login, USERS } from "./helpers";
const raw = (suffix: string) => ["5OM&IIE27WBTEST" + suffix, "0123456789ABCDEF012345" + suffix, "Synthetic Visitor " + suffix, "Buyer", "Test Company"].join("\t");
test("engagement sidebar, integrated scanner, photo QR and offline queue", async ({ page, context }) => {
  await login(page, USERS.shell);
  await expect(page.getByRole("link", { name: "Scan Visitor", exact: true }).first()).toBeVisible();
  await page.goto("/portal/visitor-leads/scan");
  const frame = page.frameLocator('iframe[title="Booth visitor QR scanner"]');
  await expect(frame.locator("#status")).toContainText("Ready to scan", { timeout: 20000 });
  await frame.locator("#alternatives summary").click();
  await frame.locator("#photo").setInputFiles({ name: "test-qr.png", mimeType: "image/png", buffer: await QRCode.toBuffer(raw("01"), { width: 450 }) });
  await expect(frame.locator("#visitor-preview")).toContainText("Synthetic Visitor 01", { timeout: 15000 });
  await frame.getByRole("radio", { name: "Hot" }).check(); await frame.locator("#notes").fill("Quotation requested"); await frame.locator("#save").click();
  await expect(frame.locator("#status")).toContainText(/saved to your account|saved on this device|Camera/i, { timeout: 20000 });
  await page.goto("/event-tools/scanner.html");
  await expect(page.locator("#status")).toContainText("Ready to scan", { timeout: 20000 });
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  try {
    await page.reload();
    await expect(page.locator("#status")).toContainText("Offline scanner ready", { timeout: 15000 });
    await page.locator("#alternatives summary").click(); await page.locator("#badge").fill(raw("02")); await page.locator("#lookup").click();
    await expect(page.locator("#visitor-preview")).toContainText("Synthetic Visitor 02");
    await page.locator("#save").click(); await expect(page.locator("#count")).toHaveText(/^[1-9]/);
    await page.reload(); await expect(page.locator("#count")).toHaveText(/^[1-9]/);
  } finally { await context.setOffline(false); }
  await page.locator("#sync").click(); await expect(page.locator("#count")).toHaveText("0", { timeout: 30000 });
  await page.goto("/portal/visitor-leads/leads"); await expect(page.getByText("Synthetic Visitor 02", { exact: true })).toBeVisible();
});
