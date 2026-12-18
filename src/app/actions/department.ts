"use server";

import { revalidatePath } from "next/cache";
import { run } from "@/server/action";
import { requestPaymentReview, verifyPayment, verifyDesign } from "@/server/services/department";
import type { FormState } from "@/components/form-bits";

async function record(fn: Parameters<typeof run>[0], message: string): Promise<FormState> {
  const result = await run(fn, { allowDepartment: true });
  if (!result.ok) return { ok: false, error: result.error };
  revalidatePath("/", "layout");
  return { ok: true, message };
}
export async function requestPaymentAction(_p: FormState, _fd: FormData) {
  return record(a => requestPaymentReview(a), "Payment verification requested.");
}
export async function verifyPaymentAction(companyId: string, _p: FormState, fd: FormData) {
  const decision = fd.get("decision");
  if (decision !== "verified" && decision !== "not_received") return { ok: false, error: "Choose a decision." };
  return record(a => verifyPayment(a, companyId, decision, String(fd.get("note") ?? "")), "Decision recorded.");
}
export async function verifyDesignAction(companyId: string, revision: number, version: number, _p: FormState, fd: FormData) {
  const decision = fd.get("decision");
  if (decision !== "approved" && decision !== "changes_requested") return { ok: false, error: "Choose a decision." };
  return record(a => verifyDesign(a, companyId, revision, version, decision, String(fd.get("note") ?? "")), "Decision recorded.");
}
