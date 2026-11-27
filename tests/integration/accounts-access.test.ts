import { beforeAll, describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { Types } from "mongoose";
import { Company, User, Stall, ModuleSubmission } from "@/server/models";
import { commitImport, deleteCompanyData, parseImportXlsx, parsePastedList, previewImport, setCompanyCancelled } from "@/server/services/accounts";
import { saveDraft, getModuleView } from "@/server/services/modules";
import { getAuthorizedAsset, uploadAsset } from "@/server/services/assets";
import { getPass, ensureEntryPass } from "@/server/services/passes";
import { updateRates, saveCatalogueItem } from "@/server/services/config";
import { getBundleForActor, saveStall } from "@/server/services/profile";
import { makeAdmin, makeExhibitor, pngBuffer, setupEvent } from "../support/factory";
import type { Actor } from "@/server/actor";
import { getConfig } from "@/server/services/event";

let superAdmin: Actor;
let limited: Actor;

beforeAll(async () => {
  await setupEvent();
  superAdmin = await makeAdmin("super_admin");
  limited = await makeAdmin("admin");
});

describe("bulk import", () => {
  it("validates, de-duplicates and previews errors before creating", async () => {
    await makeExhibitor(superAdmin, { stallNumber: "B12", hall: "H1" });
    const existing = await User.findOne({ role: "exhibitor" }).lean();
    const text = [
      "email, company, stall, hall, area, scheme",
      "alpha@example.com, Alpha Mining Pvt Ltd, A1, H1, 9, Indoor Shell",
      "ALPHA@example.com, Alpha Duplicate, A2, H1, 12, shell",
      "not-an-email, Broken Co",
      `${existing!.email}, Already There`,
      "beta@example.com, Beta Ltd, B12, H1, 18, bare",
      "gamma@example.com, Gamma Ltd, G1, H2, 20, spaceship",
      "delta@example.com, Delta Ltd, D1, , 9, outdoor",
      "epsilon@example.com",
    ].join("\n");
    const rows = parsePastedList(text);
    expect(rows).toHaveLength(8);
    const preview = await previewImport(limited, rows);
    const byEmail = (e: string) => preview.rows.find((r) => r.email === e)!;
    expect(preview.rows[0].errors).toEqual([]);
    expect(preview.rows[1].errors.join()).toMatch(/Duplicate of row/);
    expect(byEmail("not-an-email").errors.join()).toMatch(/not valid/);
    expect(byEmail(existing!.email).errors.join()).toMatch(/already exists/);
    expect(byEmail("beta@example.com").warnings.join()).toMatch(/already assigned/);
    expect(byEmail("gamma@example.com").errors.join()).toMatch(/Unknown scheme/);
    expect(byEmail("delta@example.com").errors.join()).toMatch(/partial/);
    expect(byEmail("epsilon@example.com").errors).toEqual([]);
    expect(byEmail("epsilon@example.com").warnings.join()).toMatch(/Company name missing/);

    const result = await commitImport(limited, rows, false);
    expect(result.created.map((c) => c.email).sort()).toEqual(["alpha@example.com", "beta@example.com", "epsilon@example.com"]);
    expect(result.failed.length).toBe(5);
    const alpha = await Company.findOne({ accountEmail: "alpha@example.com" }).lean();
    const stall = await Stall.findOne({ companyId: alpha!._id }).lean();
    expect(stall?.scheme).toBe("indoor_shell");
    expect(stall?.confirmed).toBe(true);
  });

  it("parses XLSX with flexible headers", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("x");
    ws.addRow(["Company Name", "Email", "Stall No", "Hall", "Area (m2)", "Scheme"]);
    ws.addRow(["Xlsx Co", "xlsx@example.com", "X9", "H3", 12, "Outdoor Bare"]);
    const rows = await parseImportXlsx(Buffer.from(await wb.xlsx.writeBuffer()));
    expect(rows[0]).toMatchObject({ email: "xlsx@example.com", companyName: "Xlsx Co", stallNumber: "X9", areaSqm: "12", scheme: "Outdoor Bare" });
    const prev = await previewImport(superAdmin, rows);
    expect(prev.rows[0].scheme).toBe("outdoor_bare");
  });
});

describe("authorization", () => {
  it("limited admins cannot configure, delete, cancel or deactivate", async () => {
    const cfg = await getConfig(superAdmin.eventId);
    await expect(updateRates(limited, cfg.version, { gstPercent: "18", singlePhase: "3000", threePhase: "4000", deposit: "25000", indoorMaxHeightFeet: "10", maxLimitedAdmins: "10" })).rejects.toThrow(/super admin/);
    await expect(saveCatalogueItem(limited, { name: "Sofa", description: "", priceINR: "100", enabled: true })).rejects.toThrow(/super admin/);
    const exh = await makeExhibitor(superAdmin);
    await expect(deleteCompanyData(limited, exh.companyId!, exh.email)).rejects.toThrow(/super admin/);
    await expect(setCompanyCancelled(limited, exh.companyId!, true, "x")).rejects.toThrow(/super admin/);
    // ... but can do operational work
    await expect(getBundleForActor(limited, exh.companyId!)).resolves.toBeTruthy();
  });

  it("exhibitors cannot read or write another company's data (IDOR)", async () => {
    const a = await makeExhibitor(superAdmin, { scheme: "indoor_shell" });
    const b = await makeExhibitor(superAdmin, { scheme: "indoor_shell" });
    await expect(getBundleForActor(a, b.companyId!)).rejects.toThrow();
    await expect(getModuleView(a, "fascia", b.companyId!)).rejects.toThrow();
    await expect(saveStall(a, { companyId: b.companyId!, stallNumber: "Z1", hall: "Z", areaSqm: 9, scheme: "indoor_shell" })).rejects.toThrow();
    // asset of B not visible to A (404, no existence oracle)
    const asset = await uploadAsset(b, { kind: "logo", filename: "logo.png", data: pngBuffer() });
    await expect(getAuthorizedAsset(a, asset._id.toString())).rejects.toMatchObject({ status: 404 });
    await expect(getAuthorizedAsset(b, asset._id.toString())).resolves.toBeTruthy();
    await expect(getAuthorizedAsset(limited, asset._id.toString())).resolves.toBeTruthy();
    // pass of B not visible to A
    const pass = await ensureEntryPass(b);
    await expect(getPass(a, pass._id.toString())).rejects.toMatchObject({ status: 404 });
    // a draft save from A only ever touches A's own company
    await saveDraft(a, "fascia", { name: "ALPHA" }, 0);
    expect(await ModuleSubmission.countDocuments({ companyId: new Types.ObjectId(b.companyId!), module: "fascia" })).toBe(0);
  });

  it("cross-event access is denied", async () => {
    const a = await makeExhibitor(superAdmin);
    const otherEvent: Actor = { ...a, eventId: new Types.ObjectId().toString() };
    await expect(getModuleView(otherEvent, "fascia")).rejects.toThrow();
    const otherAdmin: Actor = { ...superAdmin, eventId: new Types.ObjectId().toString() };
    await expect(getBundleForActor(otherAdmin, a.companyId!)).rejects.toThrow(/not found/i);
  });

  it("cancelled companies are blocked; super admin delete removes data", async () => {
    const a = await makeExhibitor(superAdmin);
    await setCompanyCancelled(superAdmin, a.companyId!, true, "Withdrew participation");
    await expect(saveDraft(a, "power", { single: { buildupKw: "1", showKw: "" } }, 0)).rejects.toThrow(/cancelled/);
    await expect(deleteCompanyData(superAdmin, a.companyId!, "wrong")).rejects.toThrow();
    await deleteCompanyData(superAdmin, a.companyId!, a.email);
    expect(await Company.exists({ _id: a.companyId })).toBeNull();
    expect(await User.exists({ _id: a.userId })).toBeNull();
  });
});
