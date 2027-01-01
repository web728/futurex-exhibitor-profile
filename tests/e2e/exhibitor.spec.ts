import { expect, test } from "@playwright/test";
import { login, USERS } from "./helpers";

test.describe("exhibitor portal", () => {
  test("login lands on dashboard; shell sees fascia, not stall design", async ({ page }) => {
    await login(page, USERS.shell);
    await expect(page).toHaveURL(/\/portal$/);
    await expect(page.getByText("Upcoming Deadlines")).toBeVisible();
    await expect(page.getByText("11:00 AM – 8:00 PM")).toBeVisible();
    const nav = page.getByRole("navigation", { name: "Main" });
    await expect(nav.getByRole("link", { name: "Fascia Name" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Stall Design and Fabricator Registration" })).toHaveCount(0);
  });

  test("bare exhibitor sees no shell-only form and the deposit note", async ({ page }) => {
    await login(page, USERS.bare);
    const nav = page.getByRole("navigation", { name: "Main" });
    await expect(nav.getByRole("link", { name: "Fascia Name" })).toHaveCount(0);
    await nav.getByRole("link", { name: "Stall Design and Fabricator Registration" }).click();
    await expect(page.getByText(/refundable security deposit/i).first()).toBeVisible();
    const direct = await page.goto("/portal/fascia");
    expect(direct?.status()).toBe(200);
    await expect(page.getByText("Not applicable").first()).toBeVisible();
  });

  test("fascia: 30 non-space characters accepted, 31 rejected", async ({ page }) => {
    await login(page, USERS.shellTwo);
    await page.goto("/portal/fascia");
    const input = page.getByLabel("Fascia Name");
    await input.fill("abcdefghij klmnopqrst uvwxyz12345");
    await expect(page.getByText("31 / 30 characters")).toBeVisible();
    await page.getByRole("button", { name: /^Submit/ }).click();
    await expect(page.getByText(/Maximum 30 characters/).first()).toBeVisible();
    await input.fill("abcdefghij klmnopqrst uvwxyz1234");
    await expect(page.getByText("30 / 30 characters")).toBeVisible();
    await page.getByRole("button", { name: /^Submit/ }).click();
    await expect(page.getByText(/Submitted\. The organizer has been notified/)).toBeVisible();
    await page.reload();
    await expect(page.getByText("Submitted").first()).toBeVisible();
  });

  test("furniture live totals: 2 chairs + glass table = 4,838 incl. GST", async ({ page }) => {
    await login(page, USERS.shellTwo);
    await page.goto("/portal/furniture");
    await page.getByLabel("Qty").nth(0).fill("2");
    await page.getByLabel("Qty").nth(1).fill("1");
    await expect(page.getByText("₹4,100.00")).toBeVisible();
    await expect(page.getByText("₹738.00")).toBeVisible();
    await expect(page.getByText("₹4,838.00")).toBeVisible();
    await expect(page.getByText("A pro forma invoice will be issued by the organizers.")).toBeVisible();
    await expect(page.getByText(/illustrative|supplier stock/i)).toHaveCount(0);
  });

  test("power live totals: 1 + 7 kW single phase = 28,320 incl. GST", async ({ page }) => {
    await login(page, USERS.shellTwo);
    await page.goto("/portal/power");
    await page.getByLabel(/Single Phase.*buildup kW/).fill("1");
    await page.getByLabel(/Single Phase.*exhibition period kW/).fill("7");
    await expect(page.getByText("₹28,320.00")).toBeVisible();
    await expect(page.getByText("₹4,320.00")).toBeVisible();
  });

  test("machinery & equipment has no live demonstration fields", async ({ page }) => {
    await login(page, USERS.shell);
    await page.goto("/portal/machinery");
    await expect(page.getByRole("heading", { name: "Machinery & Equipment" })).toBeVisible();
    await expect(page.getByText(/demonstration|live demo/i)).toHaveCount(0);
    await page.getByRole("button", { name: "Add Machinery or Equipment" }).click();
    await expect(page.getByLabel("Expected Arrival Date")).toBeVisible();
    await expect(page.getByRole("button", { name: "Not Required" })).toBeVisible();
  });

  test("exhibition schedule shows provisional 2027 dates", async ({ page }) => {
    await login(page, USERS.shell);
    await page.goto("/portal/schedule");
    await expect(page.getByText("Provisional", { exact: true })).toBeVisible();
    await expect(page.getByText("Exhibition Opening")).toBeVisible();
    await expect(page.getByText("Venue Handover")).toBeVisible();
    await expect(page.getByText(/to be announced/i)).toHaveCount(0);
  });

  test("exit gate pass can be submitted before clearance but PDF is unavailable", async ({ page }) => {
    await login(page, USERS.shell);
    await page.goto("/portal/passes/exit");
    await expect(page.getByText("Dues clearance pending")).toBeVisible();
    await page.getByLabel("Total passes required").fill("2");
    await page.getByRole("button", { name: "Create 2 new passes" }).click();
    await expect(page.getByText("2 passes created", { exact: false })).toBeVisible();
    await page.getByRole("link", { name: /Open Pass/ }).first().click();
    await expect(page).toHaveURL(/\/portal\/passes\/[a-f0-9]{24}$/);
    await page.getByLabel("Item 1 description", { exact: true }).fill("Display pump");
    await page.getByLabel("Item 1 quantity", { exact: true }).fill("1");
    await page.getByLabel("Item 1 unit", { exact: true }).fill("pcs");
    await page.getByRole("button", { name: "Submit for Approval" }).click();
    await expect(page.getByText("Submitted for organizer approval.")).toBeVisible();
    const id = new URL(page.url()).pathname.split("/").pop();
    expect((await page.request.get(`/api/passes/${id}/pdf`)).status()).toBe(400);
    await page.goto("/portal/documents");
    await expect(page.getByRole("link", { name: "Open Authorization Form" })).toBeVisible();
  });

  test("exhibitor cannot open admin pages or other companies' data", async ({ page }) => {
    await login(page, USERS.shell);
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/portal/);
    const res = await page.request.get("/api/reports?key=master&scope=consolidated&format=xlsx");
    expect(res.status()).toBe(403);
    const asset = await page.request.get("/api/assets/0123456789abcdef01234567");
    expect(asset.status()).toBe(404);
    const doc = await page.request.get("/api/documents/bonafide");
    expect(doc.status()).toBe(400);
  });
});
