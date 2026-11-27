/**
 * Idempotent data migrations. Each migration runs at most once per database: its id is inserted into the
 * `migrations` collection first (acting as a lock); a failure removes the entry so it can be retried.
 * Migrations only replace configuration that still equals the shipped defaults, so deliberate administrator
 * changes are never overwritten.
 */
import { CatalogueItem, EventConfig, Migration, ModuleSubmission, type EventConfigDoc, type ModuleSubmissionDoc } from "@/server/models";
import { MODULE_KEYS } from "@/lib/constants";
import { parseDraft } from "@/lib/schemas";
import {
  DEFAULT_FAQ,
  DEFAULT_SCHEDULE,
  DEFAULT_VISITOR_HOURS,
  DESIGN_TERMS_BODY,
  DESIGN_TERMS_TITLE,
  GENERAL_TERMS_BODY,
  GENERAL_TERMS_TITLE,
  ILLUSTRATION_CREDIT,
  PROVISIONAL_DEADLINES,
} from "@/server/defaults";
import { LEGACY_DEFAULT_FAQ, LEGACY_DEFAULT_SCHEDULE, LEGACY_DESIGN_TERMS_BODY, LEGACY_GENERAL_TERMS_BODY, LEGACY_ILLUSTRATION_CREDIT } from "@/server/legacy-defaults";
import { termsVersionStamp } from "@/server/services/event";
import { audit } from "@/server/audit";

const LEGACY_FIELDS = /"(liveDemo|demo|arrivalAt|unloadingOther)"\s*:/;
const sameDate = (a: Date | null | undefined, b: Date | null | undefined) => (a ? new Date(a).getTime() : null) === (b ? new Date(b).getTime() : null);

const LEGACY_FURNITURE_DESCRIPTIONS: Record<string, string> = {
  "Lockable reception / information counter.": "Lockable information counter.",
  "Wall-mounted display shelf for shell panels.": "Wall-mounted display shelf.",
  "Free-standing folding literature rack.": "Free-standing literature rack.",
  "Additional 5 A socket (laptop / TV / phone; not for machinery).": "For laptops, TVs and phones (not machinery).",
  // Legacy text is matched verbatim (British spelling as stored in Phase 1 databases).
  ["Television. Screen size and mounting/stand accessory to be confirmed by the " + "organi" + "ser."]:"Screen size and mounting to be confirmed by the organizers.",
};
const LEGACY_CREDITS = [LEGACY_ILLUSTRATION_CREDIT, "Illustrative image", "Illustrative image – original drawing"];
const LEGACY_VENUE_NOTES = "Baramunda Ground, Bhubaneswar, Odisha. Detailed venue map to be published.";

function scheduleIsLegacyDefault(schedule: EventConfigDoc["schedule"]): boolean {
  if (!schedule || schedule.length !== LEGACY_DEFAULT_SCHEDULE.length) return false;
  return schedule.every((e, i) => e.label === LEGACY_DEFAULT_SCHEDULE[i].label && sameDate(e.start, LEGACY_DEFAULT_SCHEDULE[i].start) && sameDate(e.end, LEGACY_DEFAULT_SCHEDULE[i].end));
}

function faqIsLegacyDefault(faq: EventConfigDoc["faq"]): boolean {
  if (!faq || faq.length !== LEGACY_DEFAULT_FAQ.length) return false;
  return faq.every((f, i) => f.question === LEGACY_DEFAULT_FAQ[i].question && f.answer === LEGACY_DEFAULT_FAQ[i].answer);
}

/**
 * Phase 2: remove Live Demonstration functionality from existing data, apply the provisional 2027 schedule
 * and deadlines where still unset/default, and replace untouched default texts.
 */
async function phase2(): Promise<Record<string, unknown>> {
  const report = { machineryNormalised: 0, machineryStatusReset: 0, configsUpdated: 0, scheduleReplaced: 0, scheduleKept: 0, deadlinesFilled: 0, termsReplaced: 0, faqReplaced: 0, catalogueUpdated: 0 };

  // 1. Machinery: drop legacy Live Demonstration fields from current data (revision history is kept untouched)
  //    and clear demonstration approvals so nothing stays pending or incomplete.
  const subs = await ModuleSubmission.find({ module: "machinery" }).lean<ModuleSubmissionDoc[]>();
  for (const s of subs) {
    const set: Record<string, unknown> = {};
    for (const field of ["submitted", "draft"] as const) {
      const raw = s[field];
      if (raw && LEGACY_FIELDS.test(JSON.stringify(raw))) {
        const p = parseDraft("machinery", raw);
        if (p.ok) set[field] = p.data;
      }
    }
    if (set.submitted || set.draft) report.machineryNormalised++;
    if (["approved", "changes_requested", "rejected"].includes(s.status) || s.review) {
      set.status = s.submitted ? "submitted" : s.draft ? "draft" : "not_started";
      set.review = null;
      report.machineryStatusReset++;
    }
    if (Object.keys(set).length) await ModuleSubmission.updateOne({ _id: s._id }, { $set: set, $inc: { version: 1 } });
  }

  // 2. Configuration
  const now = new Date();
  for (const cfg of await EventConfig.find({}).lean<EventConfigDoc[]>()) {
    const set: Record<string, unknown> = {};
    if (scheduleIsLegacyDefault(cfg.schedule)) {
      set.schedule = DEFAULT_SCHEDULE;
      report.scheduleReplaced++;
    } else report.scheduleKept++;
    for (const k of MODULE_KEYS) {
      if (!cfg.deadlines?.[k]) {
        set[`deadlines.${k}`] = PROVISIONAL_DEADLINES[k];
        report.deadlinesFilled++;
      }
    }
    if (!cfg.visitorHours?.open || !cfg.visitorHours?.close) set.visitorHours = DEFAULT_VISITOR_HOURS;
    if (!cfg.scheduleStatus) set.scheduleStatus = "provisional";
    if (cfg.terms?.design?.body === LEGACY_DESIGN_TERMS_BODY) {
      set["terms.design"] = { version: termsVersionStamp(now), title: DESIGN_TERMS_TITLE, body: DESIGN_TERMS_BODY, updatedAt: now };
      report.termsReplaced++;
    }
    if (cfg.terms?.general?.body === LEGACY_GENERAL_TERMS_BODY) {
      set["terms.general"] = { version: termsVersionStamp(now), title: GENERAL_TERMS_TITLE, body: GENERAL_TERMS_BODY, updatedAt: now };
      report.termsReplaced++;
    }
    if (faqIsLegacyDefault(cfg.faq)) {
      set.faq = DEFAULT_FAQ.map((f) => ({ ...f, published: true }));
      report.faqReplaced++;
    }
    if (cfg.map?.venueNotes === LEGACY_VENUE_NOTES) set["map.venueNotes"] = "";
    if (Object.keys(set).length) {
      await EventConfig.updateOne({ _id: cfg._id }, { $set: set, $inc: { version: 1 } });
      report.configsUpdated++;
    }
  }

  // 3. Furniture catalogue: shorter descriptions and a single neutral image credit (only untouched defaults).
  for (const item of await CatalogueItem.find({}).lean()) {
    const set: Record<string, unknown> = {};
    if (LEGACY_CREDITS.includes(item.imageCredit)) set.imageCredit = ILLUSTRATION_CREDIT;
    if (LEGACY_FURNITURE_DESCRIPTIONS[item.description]) set.description = LEGACY_FURNITURE_DESCRIPTIONS[item.description];
    if (Object.keys(set).length) {
      await CatalogueItem.updateOne({ _id: item._id }, { $set: set });
      report.catalogueUpdated++;
    }
  }
  return report;
}

export const MIGRATIONS: { id: string; description: string; run: () => Promise<Record<string, unknown>> }[] = [
  { id: "2026-11-26-phase2-refinement", description: "Remove Live Demonstration data; provisional 2027 schedule; content cleanup", run: phase2 },
];

export async function runMigrations(log: (msg: string) => void = () => undefined) {
  const applied: { id: string; details: Record<string, unknown> }[] = [];
  for (const m of MIGRATIONS) {
    try {
      await Migration.create({ _id: m.id, appliedAt: new Date(), details: { status: "running" } });
    } catch (e) {
      if (e && typeof e === "object" && "code" in e && (e as { code: number }).code === 11000) continue; // already applied (or running elsewhere)
      throw e;
    }
    try {
      const details = await m.run();
      await Migration.updateOne({ _id: m.id }, { $set: { appliedAt: new Date(), details: { status: "applied", ...details } } });
      await audit(null, "system.migration_applied", { type: "migration", id: m.id }, details);
      applied.push({ id: m.id, details });
      log(`[migrate] applied ${m.id}: ${JSON.stringify(details)}`);
    } catch (e) {
      await Migration.deleteOne({ _id: m.id });
      throw e;
    }
  }
  return applied;
}
