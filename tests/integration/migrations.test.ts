import { beforeAll, describe, expect, it } from "vitest";
import { Approval, CatalogueItem, EventConfig, Migration, ModuleSubmission, Revision } from "@/server/models";
import { runMigrations, MIGRATIONS } from "@/server/migrations";
import { getModuleView } from "@/server/services/modules";
import { approvalQueue, buildCompanyRows } from "@/server/services/dashboard";
import { generateReport } from "@/server/reports/render";
import { DEFAULT_SCHEDULE, PROVISIONAL_DEADLINES } from "@/server/defaults";
import { LEGACY_DEFAULT_SCHEDULE, LEGACY_GENERAL_TERMS_BODY, LEGACY_ILLUSTRATION_CREDIT } from "@/server/legacy-defaults";
import { makeAdmin, makeExhibitor, setupEvent } from "../support/factory";
import { oid, type Actor } from "@/server/actor";

let admin: Actor;
let legacyExhibitor: Actor;

const LEGACY_ITEM = {
  name: "Demo drill",
  quantity: "1",
  length: "4",
  width: "2",
  height: "2.5",
  dimensionUnit: "m",
  weight: "3",
  weightUnit: "t",
  placement: "indoor",
  arrivalAt: "2027-01-03T09:30",
  unloading: "other",
  unloadingOther: "Hydra",
  remarks: "",
  liveDemo: true,
  demo: { movingParts: "Mast", flameOrHeat: "", load: "", noise: "", operator: "", schedule: "", safetyMeasures: "" },
};

beforeAll(async () => {
  const ev = await setupEvent();
  admin = await makeAdmin("super_admin");
  legacyExhibitor = await makeExhibitor(admin);
  // Simulate a Phase 1 database: legacy defaults, unset deadlines, and a machinery submission whose live demo
  // was sent back by an admin (changes requested) – exactly what used to keep it pending.
  await EventConfig.updateOne(
    { eventId: ev._id },
    {
      $set: {
        schedule: LEGACY_DEFAULT_SCHEDULE,
        "deadlines.catalogue": null,
        "deadlines.fascia": null,
        "terms.general.body": LEGACY_GENERAL_TERMS_BODY,
      },
      $unset: { visitorHours: 1, scheduleStatus: 1 },
    },
  );
  const sub = await ModuleSubmission.create({
    eventId: ev._id,
    companyId: oid(legacyExhibitor.companyId!),
    module: "machinery",
    status: "changes_requested",
    draft: { items: [LEGACY_ITEM] },
    submitted: { items: [LEGACY_ITEM] },
    revision: 1,
    submittedAt: new Date(),
    review: { revision: 1, decision: "changes_requested", reason: "Demo safety details missing", by: oid(admin.userId), byName: "Admin", at: new Date() },
    version: 3,
  });
  await Revision.create({ eventId: ev._id, companyId: sub.companyId, subjectType: "module", subjectId: sub._id, module: "machinery", revision: 1, action: "submitted", data: { items: [LEGACY_ITEM] }, actorId: oid(legacyExhibitor.userId), actorRole: "exhibitor", actorName: "x" });
  await Approval.create({ eventId: ev._id, companyId: sub.companyId, subjectType: "module", subjectId: sub._id, module: "machinery", revision: 1, decision: "changes_requested", reason: "Demo safety details missing", actorId: oid(admin.userId), actorName: "Admin" });
  await CatalogueItem.updateMany({}, { $set: { imageCredit: LEGACY_ILLUSTRATION_CREDIT } });
  await Migration.deleteMany({});
});

describe("Phase 2 migration", () => {
  it("normalises legacy Live Demonstration records without deleting history", async () => {
    const applied = await runMigrations();
    expect(applied.map((a) => a.id)).toEqual(MIGRATIONS.map((m) => m.id));
    const sub = await ModuleSubmission.findOne({ companyId: legacyExhibitor.companyId, module: "machinery" }).lean();
    expect(sub!.status).toBe("submitted");
    expect(sub!.review).toBeNull();
    const json = JSON.stringify([sub!.submitted, sub!.draft]);
    expect(json).not.toMatch(/liveDemo|"demo"|arrivalAt|unloadingOther/);
    expect((sub!.submitted as { items: { arrivalDate: string; handlingDetails: string }[] }).items[0]).toMatchObject({ arrivalDate: "2027-01-03", handlingDetails: "Hydra" });
    // history retained
    const rev = await Revision.findOne({ subjectId: sub!._id }).lean();
    expect(JSON.stringify(rev!.data)).toMatch(/liveDemo/);
    expect(await Approval.countDocuments({ subjectId: sub!._id })).toBe(1);
  });

  it("legacy record no longer blocks progress, approvals or reports", async () => {
    const v = await getModuleView(legacyExhibitor, "machinery");
    expect(v.status).toBe("submitted");
    expect(v.requiresApproval).toBe(false);
    const row = (await buildCompanyRows(oid(admin.eventId), { _id: oid(legacyExhibitor.companyId!) }))[0];
    const cell = row.modules.find((m) => m.module === "machinery")!;
    expect(cell.awaitingApproval).toBe(false);
    expect((await approvalQueue(admin)).modules).toHaveLength(0);
    const report = await generateReport(admin, "machinery", { kind: "individual", companyId: legacyExhibitor.companyId! }, "xlsx");
    expect(report.body.length).toBeGreaterThan(0);
  });

  it("applies the provisional schedule and fills only unset deadlines", async () => {
    const cfg = await EventConfig.findOne({ eventId: oid(admin.eventId) }).lean();
    expect(cfg!.schedule.map((s) => s.label)).toEqual(DEFAULT_SCHEDULE.map((s) => s.label));
    expect(cfg!.deadlines.catalogue?.toISOString()).toBe(PROVISIONAL_DEADLINES.catalogue.toISOString());
    expect(cfg!.visitorHours).toMatchObject({ open: "11:00", close: "20:00" });
    expect(cfg!.scheduleStatus).toBe("provisional");
    expect(cfg!.terms.general.body).not.toMatch(/Demonstrations/);
    const items = await CatalogueItem.find({}).lean();
    expect(items.every((i) => i.imageCredit === "Representative illustration")).toBe(true);
  });

  it("is idempotent and never overwrites later administrator changes", async () => {
    const custom = [{ label: "Custom Gate Opening", category: "other", start: new Date("2027-01-02T04:30:00Z"), end: null, allDay: false, notes: "" }];
    await EventConfig.updateOne({ eventId: oid(admin.eventId) }, { $set: { schedule: custom, "deadlines.fascia": null } });
    expect(await runMigrations()).toEqual([]);
    const cfg = await EventConfig.findOne({ eventId: oid(admin.eventId) }).lean();
    expect(cfg!.schedule.map((s) => s.label)).toEqual(["Custom Gate Opening"]);
    expect(cfg!.deadlines.fascia).toBeNull();
  });

  it("re-running the Phase 2 migration on a customised config keeps the custom schedule", async () => {
    await Migration.deleteMany({});
    await runMigrations();
    const cfg = await EventConfig.findOne({ eventId: oid(admin.eventId) }).lean();
    expect(cfg!.schedule.map((s) => s.label)).toEqual(["Custom Gate Opening"]);
  });
});
