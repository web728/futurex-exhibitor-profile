import type { AssetKind } from "./constants";

export type RecoveryModule = "catalogue" | "design";
export type RecoveryFilter = "missing" | "pending" | "all";
export type RecoveryState = "missing" | "incomplete" | "invalid_reference" | "not_submitted" | "storage_error";
export interface RecoveryCandidate {
  module: RecoveryModule;
  kind: AssetKind;
  label: string;
  assetId: string | null;
  pending: boolean;
}
export interface RecoveryIssue extends RecoveryCandidate {
  state: RecoveryState;
  filename: string;
  canRestore: boolean;
  mime: string;
}
export interface RecoveryRow {
  companyId: string;
  companyName: string;
  accountEmail: string;
  stall: string;
  issues: RecoveryIssue[];
}

export function recoveryCandidates(module: RecoveryModule, submitted: Record<string, unknown> | null, applicable: boolean): RecoveryCandidate[] {
  if (!applicable) return [];
  const required = module === "catalogue" ? { kind: "logo" as const, label: "Company logo", field: "logoAssetId" } : { kind: "design_pdf" as const, label: "Stall design PDF", field: "designPdfAssetId" };
  if (!submitted) return [{ module, kind: required.kind, label: required.label, assetId: null, pending: true }];
  const result: RecoveryCandidate[] = [];
  const add = (value: unknown, kind: AssetKind, label: string, requiredField = false) => {
    if (typeof value === "string" && value.trim()) result.push({ module, kind, label, assetId: value, pending: false });
    else if (requiredField) result.push({ module, kind, label, assetId: null, pending: true });
  };
  add(submitted[required.field], required.kind, required.label, true);
  if (module === "catalogue") {
    add(submitted.brochureAssetId, "brochure", "Brochure");
    add(submitted.videoAssetId, "video", "Product video");
    if (Array.isArray(submitted.productPhotoAssetIds)) submitted.productPhotoAssetIds.forEach((id, i) => add(id, "product_photo", `Product photo ${i + 1}`));
  }
  return result;
}

export function matchesRecoveryFilter(issue: RecoveryIssue, filter: RecoveryFilter): boolean {
  if (issue.state === "storage_error") return false;
  return filter === "all" || (filter === "pending" ? issue.state === "not_submitted" : issue.state !== "not_submitted");
}
export const recoveryStateLabel: Record<RecoveryState, string> = {
  missing: "File missing", incomplete: "File incomplete", invalid_reference: "File record unavailable",
  not_submitted: "Not submitted", storage_error: "Unable to verify",
};
