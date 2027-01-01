"use server";

import { revalidatePath } from "next/cache";
import { run, plain } from "@/server/action";
import { MODULE_KEYS, MODULE_PATHS, type ModuleKey } from "@/lib/constants";
import { badRequest } from "@/server/errors";
import { adminEditModule, markNotRequired, saveDraft, submitModule } from "@/server/services/modules";
import { saveStall, setCommsOptOut, setMarketingConsent, updateProfile } from "@/server/services/profile";
import { markNotificationsRead } from "@/server/services/notify";
import { createRemovalPass, ensureEntryPass, ensureExitPass, ensureVehiclePasses, savePassDraft, submitPass } from "@/server/services/passes";
import type { ProfileInput, StallInput } from "@/lib/schemas";

function mod(m: string): ModuleKey {
  if (!(MODULE_KEYS as readonly string[]).includes(m)) throw badRequest("Unknown form.");
  return m as ModuleKey;
}

export async function saveModuleDraftAction(module: string, data: unknown, version: number) {
  return run(async (actor) => plain(await saveDraft(actor, mod(module), data, Number(version))));
}

export async function submitModuleAction(module: string, version: number) {
  const res = await run(async (actor) => submitModule(actor, mod(module), Number(version)), { message: "Submitted. The organizer has been notified." });
  if (res.ok) {
    revalidatePath(`/portal/${MODULE_PATHS[mod(module)]}`);
    revalidatePath("/portal");
  }
  return res;
}

export async function notRequiredAction(module: string, version: number) {
  const res = await run(async (actor) => markNotRequired(actor, mod(module), Number(version)), { message: "Recorded as not required." });
  if (res.ok) revalidatePath(`/portal/${MODULE_PATHS[mod(module)]}`);
  return res;
}

export async function adminEditModuleAction(companyId: string, module: string, data: unknown, version: number, reason: string) {
  const res = await run(async (actor) => adminEditModule(actor, mod(module), companyId, data, Number(version), String(reason ?? "")), { message: "Saved as a new revision. The exhibitor has been notified." });
  if (res.ok) revalidatePath(`/admin/exhibitors/${companyId}`, "layout");
  return res;
}

export async function updateProfileAction(input: ProfileInput & { companyId?: string; expectedVersion: number }) {
  const res = await run(async (actor) => updateProfile(actor, input), { message: "Profile saved." });
  if (res.ok) revalidatePath("/", "layout");
  return res;
}

export async function saveStallAction(input: StallInput & { companyId?: string; expectedVersion?: number }) {
  const res = await run(async (actor) => plain(await saveStall(actor, input)), { message: "Stall details saved." });
  if (res.ok) revalidatePath("/", "layout");
  return res;
}

export async function setConsentAction(granted: boolean) {
  const res = await run(async (actor) => setMarketingConsent(actor, !!granted), { message: granted ? "Marketing consent recorded." : "Marketing consent withdrawn." });
  if (res.ok) revalidatePath("/portal/profile");
  return res;
}

export async function setOptOutAction(optOut: boolean) {
  const res = await run(async (actor) => setCommsOptOut(actor, !!optOut), { message: optOut ? "You will no longer receive marketing messages." : "Marketing messages re-enabled." });
  if (res.ok) revalidatePath("/portal/profile");
  return res;
}

export async function markReadAction() {
  const res = await run(async (actor) => markNotificationsRead(actor.userId));
  revalidatePath("/", "layout");
  return res;
}

export async function createPassAction(type: "material_entry" | "temporary_removal" | "exit") {
  const res = await run(async (actor) => {
    const p = type === "material_entry" ? await ensureEntryPass(actor) : type === "exit" ? await ensureExitPass(actor) : await createRemovalPass(actor);
    return { id: p._id.toString() };
  });
  if (res.ok) revalidatePath("/portal/passes");
  return res;
}

export async function ensureVehiclePassesAction(type: "material_entry" | "exit", total: number) {
  const res = await run(async actor => {
    const passes = await ensureVehiclePasses(actor, type, total);
    return { count: passes.length };
  });
  if (res.ok) revalidatePath("/portal/passes", "layout");
  return res;
}

export async function savePassDraftAction(passId: string, draft: unknown, docVersion: number) {
  return run(async (actor) => savePassDraft(actor, passId, draft, Number(docVersion)));
}

export async function submitPassAction(passId: string, docVersion: number) {
  const res = await run(async (actor) => plain(await submitPass(actor, passId, Number(docVersion))), { message: "Submitted for organizer approval." });
  if (res.ok) revalidatePath("/portal/passes", "layout");
  return res;
}
