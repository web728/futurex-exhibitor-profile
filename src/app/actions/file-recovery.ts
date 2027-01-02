"use server";

import { revalidatePath } from "next/cache";
import { run } from "@/server/action";
import { sendRecoveryRequests } from "@/server/services/file-recovery";
import type { FormState } from "@/components/form-bits";
import type { RecoveryFilter } from "@/lib/file-recovery";

export async function sendRecoveryRequestAction(_previous: FormState, fd: FormData): Promise<FormState> {
  const result = await run(actor => sendRecoveryRequests(actor, fd.getAll("companyId").map(String), String(fd.get("filter")) as RecoveryFilter, String(fd.get("requestId") ?? "")));
  if (!result.ok) return { ok: false, error: result.error };
  const r = result.data;
  revalidatePath("/admin/file-recovery");
  revalidatePath("/admin/communications");
  revalidatePath("/portal/file-recovery");
  const details = `${r.queued} email(s) queued for ${r.companiesQueued} exhibitor(s). ${r.skipped} no longer match; ${r.pending} already waiting for delivery; ${r.duplicates} repeated request(s); ${r.noAccount} without an active account; ${r.failed} request(s) failed; ${r.storageErrors} file(s) could not be verified. Check Delivery Log for provider results.`;
  return { ok: r.failed === 0, ...(r.failed ? { error: details } : { message: details }) };
}
