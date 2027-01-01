import { Schema, type Types } from "mongoose";
import { requestModel as model } from "./request-model";
import { PASS_STATUSES, PASS_TYPES, type PassStatus, type PassType, type Role } from "@/lib/constants";
import type { PassDraft } from "@/lib/schemas";
import type { ReconciliationWarning } from "@/lib/calc";

// ---------------------------------------------------------------------------
// Pass
// ---------------------------------------------------------------------------
export interface PassDoc {
  _id: Types.ObjectId;
  eventId: Types.ObjectId;
  companyId: Types.ObjectId;
  type: PassType;
  /** `<companyId>:<type>` for the original vehicle pass; additional slots append :vehicle:<number>. Null for temporary removal. */
  singletonKey: string | null;
  passNumber: string;
  seq: number;
  status: PassStatus;
  /** Number of submitted versions. */
  version: number;
  draft: PassDraft;
  draftSavedAt: Date | null;
  submitted: PassDraft | null;
  submittedAt: Date | null;
  approvedVersion: number | null;
  approvedAt: Date | null;
  approvedBy: Types.ObjectId | null;
  approvedByName: string;
  /** Random nonce for the current approval; the QR token is an HMAC over (pass, version, nonce). Cleared on revision/revocation. */
  verifyNonce: string | null;
  reviewReason: string;
  revokedAt: Date | null;
  revokedReason: string;
  warnings: ReconciliationWarning[];
  docVersion: number;
  createdAt: Date;
  updatedAt: Date;
}
const passSchema = new Schema<PassDoc>(
  {
    eventId: { type: Schema.Types.ObjectId, required: true },
    companyId: { type: Schema.Types.ObjectId, required: true },
    type: { type: String, enum: PASS_TYPES, required: true },
    singletonKey: { type: String, default: null },
    passNumber: { type: String, required: true },
    seq: { type: Number, required: true },
    status: { type: String, enum: PASS_STATUSES, default: "draft" },
    version: { type: Number, default: 0 },
    draft: { type: Schema.Types.Mixed, default: () => ({ items: [] }) },
    draftSavedAt: { type: Date, default: null },
    submitted: { type: Schema.Types.Mixed, default: null },
    submittedAt: { type: Date, default: null },
    approvedVersion: { type: Number, default: null },
    approvedAt: { type: Date, default: null },
    approvedBy: { type: Schema.Types.ObjectId, default: null },
    approvedByName: { type: String, default: "" },
    verifyNonce: { type: String, default: null },
    reviewReason: { type: String, default: "" },
    revokedAt: { type: Date, default: null },
    revokedReason: { type: String, default: "" },
    warnings: { type: Schema.Types.Mixed, default: () => [] },
    docVersion: { type: Number, default: 0 },
  },
  { timestamps: true, minimize: false },
);
passSchema.index({ eventId: 1, passNumber: 1 }, { unique: true });
passSchema.index({ eventId: 1, singletonKey: 1 }, { unique: true, partialFilterExpression: { singletonKey: { $type: "string" } } });
passSchema.index({ eventId: 1, companyId: 1, type: 1 });
passSchema.index({ eventId: 1, status: 1 });
export const Pass = model("Pass", passSchema);

// ---------------------------------------------------------------------------
// Clearance â€” manual confirmations recorded by admins (no ledger, no payment module).
// ---------------------------------------------------------------------------
export interface Confirmation {
  value: boolean;
  by: Types.ObjectId | null;
  byName: string;
  at: Date | null;
  note: string;
}
export interface ClearanceDoc {
  _id: Types.ObjectId;
  eventId: Types.ObjectId;
  companyId: Types.ObjectId;
  fullPayment: Confirmation;
  possessionWithdrawnAt?: Date | null;
  paymentReview?: { status: "requested" | "verified" | "not_received"; at: Date; by: Types.ObjectId; byName: string; note: string } | null;
  organizerDues: Confirmation;
  contractorDues: Confirmation & { notApplicable: boolean };
  exitReleased: Confirmation;
  bonafideReleased: Confirmation;
  /** Assigned once, on first issue; stable afterwards. */
  documentNumbers: { possession: string | null; bonafide: string | null };
  version: number;
  createdAt: Date;
  updatedAt: Date;
}
const confirmationDef = {
  value: { type: Boolean, default: false },
  by: { type: Schema.Types.ObjectId, default: null },
  byName: { type: String, default: "" },
  at: { type: Date, default: null },
  note: { type: String, default: "" },
};
const clearanceSchema = new Schema<ClearanceDoc>(
  {
    eventId: { type: Schema.Types.ObjectId, required: true },
    companyId: { type: Schema.Types.ObjectId, required: true },
    fullPayment: { type: new Schema(confirmationDef, { _id: false }), default: () => ({}) },
    possessionWithdrawnAt: { type: Date, default: null },
    paymentReview: { type: new Schema({ status: { type: String, enum: ["requested", "verified", "not_received"] }, at: Date, by: Schema.Types.ObjectId, byName: String, note: String }, { _id: false }), default: null },
    organizerDues: { type: new Schema(confirmationDef, { _id: false }), default: () => ({}) },
    contractorDues: { type: new Schema({ ...confirmationDef, notApplicable: { type: Boolean, default: false } }, { _id: false }), default: () => ({}) },
    exitReleased: { type: new Schema(confirmationDef, { _id: false }), default: () => ({}) },
    bonafideReleased: { type: new Schema(confirmationDef, { _id: false }), default: () => ({}) },
    documentNumbers: {
      possession: { type: String, default: null },
      bonafide: { type: String, default: null },
    },
    version: { type: Number, default: 0 },
  },
  { timestamps: true },
);
clearanceSchema.index({ eventId: 1, companyId: 1 }, { unique: true });
export const Clearance = model("Clearance", clearanceSchema);

/** Private, immutable copy of a PDF for one issuance. Never exposed as a public asset. */
export interface OfficialDocumentSnapshotDoc {
  _id: string;
  eventId: Types.ObjectId;
  companyId: Types.ObjectId;
  kind: "possession" | "bonafide";
  issuedAt: Date;
  filename: string;
  pdfBase64: string;
}
const officialDocumentSnapshotSchema = new Schema<OfficialDocumentSnapshotDoc>({
  _id: { type: String, required: true },
  eventId: { type: Schema.Types.ObjectId, required: true },
  companyId: { type: Schema.Types.ObjectId, required: true },
  kind: { type: String, enum: ["possession", "bonafide"], required: true },
  issuedAt: { type: Date, required: true },
  filename: { type: String, required: true },
  pdfBase64: { type: String, required: true },
});
export const OfficialDocumentSnapshot = model("OfficialDocumentSnapshot", officialDocumentSnapshotSchema);


// ---------------------------------------------------------------------------
// In-app notifications
// ---------------------------------------------------------------------------
export interface NotificationDoc {
  _id: Types.ObjectId;
  eventId: Types.ObjectId;
  userId: Types.ObjectId;
  companyId: Types.ObjectId | null;
  title: string;
  body: string;
  link: string;
  readAt: Date | null;
  idempotencyKey: string | null;
  createdAt: Date;
}
const notificationSchema = new Schema<NotificationDoc>(
  {
    eventId: { type: Schema.Types.ObjectId, required: true },
    userId: { type: Schema.Types.ObjectId, required: true },
    companyId: { type: Schema.Types.ObjectId, default: null },
    title: { type: String, required: true },
    body: { type: String, default: "" },
    link: { type: String, default: "" },
    readAt: { type: Date, default: null },
    idempotencyKey: { type: String, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
notificationSchema.index({ userId: 1, readAt: 1, createdAt: -1 });
notificationSchema.index({ idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } });
export const Notification = model("Notification", notificationSchema);

// ---------------------------------------------------------------------------
// Durable outbox for external delivery (email / WhatsApp)
// ---------------------------------------------------------------------------
export type OutboxStatus = "pending" | "processing" | "sent" | "simulated" | "failed" | "skipped";
export interface OutboxDoc {
  _id: Types.ObjectId;
  eventId: Types.ObjectId | null;
  channel: "email" | "whatsapp";
  to: string;
  subject: string;
  text: string;
  html: string;
  category: "transactional" | "marketing";
  template: string;
  idempotencyKey: string;
  status: OutboxStatus;
  attempts: number;
  nextAttemptAt: Date;
  lockedUntil: Date | null;
  lastError: string;
  provider: string;
  providerMessageId: string;
  deliveredAt: Date | null;
  companyId: Types.ObjectId | null;
  userId: Types.ObjectId | null;
  announcementId: Types.ObjectId | null;
  documentKind?: "possession" | "bonafide" | null;
  documentIssuedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
const outboxSchema = new Schema<OutboxDoc>(
  {
    eventId: { type: Schema.Types.ObjectId, default: null },
    channel: { type: String, enum: ["email", "whatsapp"], required: true },
    to: { type: String, required: true },
    subject: { type: String, default: "" },
    text: { type: String, default: "" },
    html: { type: String, default: "" },
    category: { type: String, enum: ["transactional", "marketing"], default: "transactional" },
    template: { type: String, default: "" },
    idempotencyKey: { type: String, required: true, unique: true },
    status: { type: String, enum: ["pending", "processing", "sent", "simulated", "failed", "skipped"], default: "pending" },
    attempts: { type: Number, default: 0 },
    nextAttemptAt: { type: Date, default: () => new Date() },
    lockedUntil: { type: Date, default: null },
    lastError: { type: String, default: "" },
    provider: { type: String, default: "" },
    providerMessageId: { type: String, default: "" },
    deliveredAt: { type: Date, default: null },
    companyId: { type: Schema.Types.ObjectId, default: null },
    userId: { type: Schema.Types.ObjectId, default: null },
    announcementId: { type: Schema.Types.ObjectId, default: null },
    documentKind: { type: String, enum: ["possession", "bonafide"], default: null },
    documentIssuedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
outboxSchema.index({ status: 1, nextAttemptAt: 1 });
outboxSchema.index({ eventId: 1, createdAt: -1 });
outboxSchema.index({ announcementId: 1 });
export const Outbox = model("Outbox", outboxSchema);

// ---------------------------------------------------------------------------
// Announcements & reminders
// ---------------------------------------------------------------------------
export interface AnnouncementDoc {
  _id: Types.ObjectId;
  eventId: Types.ObjectId;
  kind: "announcement" | "reminder";
  title: string;
  body: string;
  category: "transactional" | "marketing";
  audience: "all" | "selected";
  companyIds: Types.ObjectId[];
  channels: ("in_app" | "email" | "whatsapp")[];
  module: string | null;
  recipients: number;
  skippedOptOut: number;
  createdBy: Types.ObjectId;
  createdByName: string;
  requestKey: string | null;
  createdAt: Date;
}
const announcementSchema = new Schema<AnnouncementDoc>(
  {
    eventId: { type: Schema.Types.ObjectId, required: true },
    requestKey: { type: String, default: null },
    kind: { type: String, enum: ["announcement", "reminder"], default: "announcement" },
    title: { type: String, required: true },
    body: { type: String, required: true },
    category: { type: String, enum: ["transactional", "marketing"], default: "transactional" },
    audience: { type: String, enum: ["all", "selected"], default: "all" },
    companyIds: { type: [Schema.Types.ObjectId], default: [] },
    channels: { type: [String], default: ["in_app"] },
    module: { type: String, default: null },
    recipients: { type: Number, default: 0 },
    skippedOptOut: { type: Number, default: 0 },
    createdBy: { type: Schema.Types.ObjectId, required: true },
    createdByName: { type: String, default: "" },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
announcementSchema.index({ eventId: 1, createdAt: -1 });
announcementSchema.index({ eventId: 1, requestKey: 1 }, { unique: true, partialFilterExpression: { requestKey: { $type: "string" } } });
export const Announcement = model("Announcement", announcementSchema);

// ---------------------------------------------------------------------------
// Audit trail
// ---------------------------------------------------------------------------
export interface AuditEventDoc {
  _id: Types.ObjectId;
  eventId: Types.ObjectId | null;
  actorId: Types.ObjectId | null;
  actorRole: Role | "system";
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  companyId: Types.ObjectId | null;
  details: Record<string, unknown>;
  ip: string;
  createdAt: Date;
}
const auditSchema = new Schema<AuditEventDoc>(
  {
    eventId: { type: Schema.Types.ObjectId, default: null },
    actorId: { type: Schema.Types.ObjectId, default: null },
    actorRole: { type: String, required: true },
    actorEmail: { type: String, default: "" },
    action: { type: String, required: true },
    targetType: { type: String, default: "" },
    targetId: { type: String, default: "" },
    companyId: { type: Schema.Types.ObjectId, default: null },
    details: { type: Schema.Types.Mixed, default: {} },
    ip: { type: String, default: "" },
  },
  { timestamps: { createdAt: true, updatedAt: false }, minimize: false },
);
auditSchema.index({ eventId: 1, createdAt: -1 });
auditSchema.index({ companyId: 1, createdAt: -1 });
auditSchema.index({ action: 1, createdAt: -1 });
export const AuditEvent = model("AuditEvent", auditSchema);

// Durable receipt for a bulk email request. The _id is derived from event, actor and
// client request ID; MongoDB's built-in unique _id index prevents duplicate execution.
export interface BulkEmailBatchDoc {
  _id: string;
  fingerprint: string;
  status: "processing" | "complete" | "uncertain";
  result?: { invited: number; reminded: number; skipped: string[]; failed: string[] };
  createdAt: Date;
  updatedAt: Date;
}
const bulkEmailBatchSchema = new Schema<BulkEmailBatchDoc>({
  _id: { type: String, required: true },
  fingerprint: { type: String, required: true },
  status: { type: String, enum: ["processing", "complete", "uncertain"], required: true },
  result: { type: Schema.Types.Mixed },
}, { timestamps: true, versionKey: false });
export const BulkEmailBatch = model("BulkEmailBatch", bulkEmailBatchSchema);
