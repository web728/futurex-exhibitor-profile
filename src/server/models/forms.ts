import { Schema, type Types } from "mongoose";
import { requestModel as model } from "./request-model";
import { ASSET_KINDS, MODULE_KEYS, PASS_TYPES, SUBMISSION_STATUSES, type AssetKind, type ModuleKey, type PassType, type Role, type SubmissionStatus } from "@/lib/constants";

export interface SubmissionFlag {
  code: "affected_by_stall_change" | "applicability_changed" | "technical_review" | "over_badge_cap";
  message: string;
  at: Date;
  acknowledged: boolean;
}

export interface ReviewDoc {
  revision: number;
  decision: "approved" | "changes_requested" | "rejected";
  reason: string;
  by: Types.ObjectId;
  byName: string;
  at: Date;
}

export interface ModuleSubmissionDoc {
  _id: Types.ObjectId;
  eventId: Types.ObjectId;
  companyId: Types.ObjectId;
  module: ModuleKey;
  status: SubmissionStatus;
  draft: Record<string, unknown> | null;
  draftSavedAt: Date | null;
  submitted: Record<string, unknown> | null;
  totals: Record<string, unknown> | null;
  revision: number;
  furnitureExhibitorSubmissions?: number;
  submittedAt: Date | null;
  firstSubmittedAt: Date | null;
  review: ReviewDoc | null;
  technicalReview?: ReviewDoc | null;
  flags: SubmissionFlag[];
  lastActorRole: Role | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

const flagSchema = new Schema<SubmissionFlag>(
  { code: String, message: String, at: Date, acknowledged: { type: Boolean, default: false } },
  { _id: false },
);
const reviewSchema = new Schema<ReviewDoc>(
  { revision: Number, decision: String, reason: String, by: Schema.Types.ObjectId, byName: String, at: Date },
  { _id: false },
);

const moduleSubmissionSchema = new Schema<ModuleSubmissionDoc>(
  {
    eventId: { type: Schema.Types.ObjectId, ref: "Event", required: true },
    companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
    module: { type: String, enum: MODULE_KEYS, required: true },
    status: { type: String, enum: SUBMISSION_STATUSES, default: "not_started" },
    draft: { type: Schema.Types.Mixed, default: null },
    draftSavedAt: { type: Date, default: null },
    submitted: { type: Schema.Types.Mixed, default: null },
    totals: { type: Schema.Types.Mixed, default: null },
    revision: { type: Number, default: 0 },
    furnitureExhibitorSubmissions: { type: Number, min: 0 },
    submittedAt: { type: Date, default: null },
    firstSubmittedAt: { type: Date, default: null },
    review: { type: reviewSchema, default: null },
    technicalReview: { type: reviewSchema, default: null },
    flags: { type: [flagSchema], default: [] },
    lastActorRole: { type: String, default: null },
    version: { type: Number, default: 0 },
  },
  { timestamps: true, minimize: false },
);
moduleSubmissionSchema.index({ eventId: 1, companyId: 1, module: 1 }, { unique: true });
moduleSubmissionSchema.index({ eventId: 1, module: 1, status: 1 });
export const ModuleSubmission = model("ModuleSubmission", moduleSubmissionSchema);

// ---------------------------------------------------------------------------
// Revision: immutable snapshot of every submitted / admin-edited version (modules and passes).
// ---------------------------------------------------------------------------
export interface RevisionDoc {
  _id: Types.ObjectId;
  eventId: Types.ObjectId;
  companyId: Types.ObjectId;
  subjectType: "module" | "pass";
  subjectId: Types.ObjectId;
  module: ModuleKey | null;
  passType: PassType | null;
  revision: number;
  action: "submitted" | "not_required" | "admin_edit";
  data: Record<string, unknown> | null;
  totals: Record<string, unknown> | null;
  reason: string;
  actorId: Types.ObjectId;
  actorRole: Role;
  actorName: string;
  createdAt: Date;
}
const revisionSchema = new Schema<RevisionDoc>(
  {
    eventId: { type: Schema.Types.ObjectId, required: true },
    companyId: { type: Schema.Types.ObjectId, required: true },
    subjectType: { type: String, enum: ["module", "pass"], required: true },
    subjectId: { type: Schema.Types.ObjectId, required: true },
    module: { type: String, default: null },
    passType: { type: String, default: null },
    revision: { type: Number, required: true },
    action: { type: String, enum: ["submitted", "not_required", "admin_edit"], required: true },
    data: { type: Schema.Types.Mixed, default: null },
    totals: { type: Schema.Types.Mixed, default: null },
    reason: { type: String, default: "" },
    actorId: { type: Schema.Types.ObjectId, required: true },
    actorRole: { type: String, required: true },
    actorName: { type: String, default: "" },
  },
  { timestamps: { createdAt: true, updatedAt: false }, minimize: false },
);
revisionSchema.index({ subjectType: 1, subjectId: 1, revision: 1 }, { unique: true });
revisionSchema.index({ eventId: 1, companyId: 1, createdAt: -1 });
export const Revision = model("Revision", revisionSchema);

// ---------------------------------------------------------------------------
// Asset (private files)
// ---------------------------------------------------------------------------
export interface AssetDoc {
  _id: Types.ObjectId;
  eventId: Types.ObjectId;
  companyId: Types.ObjectId | null;
  kind: AssetKind;
  storageKey: string;
  originalName: string;
  mime: string;
  size: number;
  sha256: string;
  scanStatus: "not_scanned" | "clean" | "infected";
  uploadedBy: Types.ObjectId;
  deletedAt: Date | null;
  createdAt: Date;
}
const assetSchema = new Schema<AssetDoc>(
  {
    eventId: { type: Schema.Types.ObjectId, required: true },
    companyId: { type: Schema.Types.ObjectId, default: null },
    kind: { type: String, enum: ASSET_KINDS, required: true },
    storageKey: { type: String, required: true, unique: true },
    originalName: { type: String, required: true },
    mime: { type: String, required: true },
    size: { type: Number, required: true },
    sha256: { type: String, required: true },
    scanStatus: { type: String, enum: ["not_scanned", "clean", "infected"], default: "not_scanned" },
    uploadedBy: { type: Schema.Types.ObjectId, required: true },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
assetSchema.index({ eventId: 1, companyId: 1, kind: 1 });
export const Asset = model("Asset", assetSchema);

// ---------------------------------------------------------------------------
// Furniture catalogue
// ---------------------------------------------------------------------------
export interface CatalogueItemDoc {
  _id: Types.ObjectId;
  eventId: Types.ObjectId;
  name: string;
  description: string;
  unitPricePaise: number;
  unitPriceCents?: number | null;
  enabled: boolean;
  order: number;
  imageAssetId: Types.ObjectId | null;
  defaultImage: string;
  imageCredit: string;
  createdAt: Date;
  updatedAt: Date;
}
const catalogueItemSchema = new Schema<CatalogueItemDoc>(
  {
    eventId: { type: Schema.Types.ObjectId, required: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: "" },
    unitPricePaise: { type: Number, required: true, min: 0 },
    unitPriceCents: { type: Number, min: 0, default: null },
    enabled: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
    imageAssetId: { type: Schema.Types.ObjectId, default: null },
    defaultImage: { type: String, default: "" },
    imageCredit: { type: String, default: "" },
  },
  { timestamps: true },
);
catalogueItemSchema.index({ eventId: 1, order: 1 });
catalogueItemSchema.index({ eventId: 1, name: 1 }, { unique: true });
export const CatalogueItem = model("CatalogueItem", catalogueItemSchema);

// ---------------------------------------------------------------------------
// FormUnlock — per-company, per-module deadline override.
// ---------------------------------------------------------------------------
export interface FormUnlockDoc {
  _id: Types.ObjectId;
  eventId: Types.ObjectId;
  companyId: Types.ObjectId;
  module: ModuleKey;
  reason: string;
  expiresAt: Date;
  createdBy: Types.ObjectId;
  createdByName: string;
  revokedAt: Date | null;
  revokedBy: Types.ObjectId | null;
  createdAt: Date;
}
const formUnlockSchema = new Schema<FormUnlockDoc>(
  {
    eventId: { type: Schema.Types.ObjectId, required: true },
    companyId: { type: Schema.Types.ObjectId, required: true },
    module: { type: String, enum: MODULE_KEYS, required: true },
    reason: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    createdBy: { type: Schema.Types.ObjectId, required: true },
    createdByName: { type: String, default: "" },
    revokedAt: { type: Date, default: null },
    revokedBy: { type: Schema.Types.ObjectId, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
formUnlockSchema.index({ eventId: 1, companyId: 1, module: 1, expiresAt: -1 });
export const FormUnlock = model("FormUnlock", formUnlockSchema);

// ---------------------------------------------------------------------------
// Approval history (decisions bound to a revision/version).
// ---------------------------------------------------------------------------
export interface ApprovalDoc {
  _id: Types.ObjectId;
  eventId: Types.ObjectId;
  companyId: Types.ObjectId;
  subjectType: "module" | "pass";
  subjectId: Types.ObjectId;
  module: ModuleKey | null;
  passType: PassType | null;
  revision: number;
  decision: "approved" | "changes_requested" | "rejected" | "revoked";
  reason: string;
  actorId: Types.ObjectId;
  actorName: string;
  createdAt: Date;
}
const approvalSchema = new Schema<ApprovalDoc>(
  {
    eventId: { type: Schema.Types.ObjectId, required: true },
    companyId: { type: Schema.Types.ObjectId, required: true },
    subjectType: { type: String, enum: ["module", "pass"], required: true },
    subjectId: { type: Schema.Types.ObjectId, required: true },
    module: { type: String, default: null },
    passType: { type: String, enum: [...PASS_TYPES, null], default: null },
    revision: { type: Number, required: true },
    decision: { type: String, enum: ["approved", "changes_requested", "rejected", "revoked"], required: true },
    reason: { type: String, default: "" },
    actorId: { type: Schema.Types.ObjectId, required: true },
    actorName: { type: String, default: "" },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
approvalSchema.index({ subjectType: 1, subjectId: 1, createdAt: -1 });
approvalSchema.index({ eventId: 1, createdAt: -1 });
export const Approval = model("Approval", approvalSchema);
