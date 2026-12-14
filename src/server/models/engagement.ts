import { Schema, type Types } from "mongoose";
import { requestModel } from "./request-model";

interface VisitorRecord {
  eventId: Types.ObjectId; name: string; email: string; phone: string; company: string; designation: string;
  interests: string; shareContact: boolean; consentAt: Date; rosterVerifiedAt?: Date; websiteRegistrationId?: string; accessHash: string; badgeCode: string;
  loginOtpHash?: string; loginOtpExpiresAt?: Date; loginOtpSentAt?: Date; accessExpiresAt?: Date;
  status: "pending" | "approved" | "revoked"; source: "web" | "whatsapp" | "warpbay"; createdAt: Date;
}
const visitorSchema = new Schema<VisitorRecord>({
  eventId: { type: Schema.Types.ObjectId, required: true }, name: { type: String, required: true }, email: { type: String, required: true },
  phone: String, company: String, designation: String, interests: String, shareContact: Boolean, consentAt: Date, rosterVerifiedAt: Date, websiteRegistrationId: String,
  loginOtpHash: { type: String, select: false }, loginOtpExpiresAt: Date, loginOtpSentAt: Date, accessExpiresAt: Date,
  accessHash: { type: String, required: true }, badgeCode: { type: String, required: true },
  status: { type: String, enum: ["pending", "approved", "revoked"], default: "pending" }, source: { type: String, enum: ["web", "whatsapp", "warpbay"], default: "web" },
}, { timestamps: true });
visitorSchema.index({ eventId: 1, email: 1 }, { unique: true });
visitorSchema.index({ eventId: 1, accessHash: 1 }, { unique: true });
visitorSchema.index({ eventId: 1, badgeCode: 1 }, { unique: true });
visitorSchema.index({ eventId: 1, websiteRegistrationId: 1 }, { unique: true, partialFilterExpression: { websiteRegistrationId: { $type: "string" } } });
export const Visitor = requestModel("EngagementVisitor", visitorSchema);

interface InteractionRecord {
  eventId: Types.ObjectId; companyId: Types.ObjectId | null; visitorId: Types.ObjectId; scannerId: Types.ObjectId;
  requestId: string; kind: "booth" | "entrance"; observedAt: Date; createdAt: Date; rating: number; notes: string;
  hall: string; stall: string; offline: boolean; dedupeBucket: number; verifiedAtCapture?: boolean;
}
const interactionSchema = new Schema<InteractionRecord>({
  eventId: { type: Schema.Types.ObjectId, required: true }, companyId: { type: Schema.Types.ObjectId, default: null },
  visitorId: { type: Schema.Types.ObjectId, required: true }, scannerId: { type: Schema.Types.ObjectId, required: true },
  requestId: { type: String, required: true }, kind: { type: String, enum: ["booth", "entrance"], required: true },
  observedAt: { type: Date, required: true }, rating: { type: Number, min: 0, max: 5, default: 0 }, notes: { type: String, default: "" },
  hall: String, stall: String, offline: Boolean, verifiedAtCapture: Boolean, dedupeBucket: { type: Number, required: true },
}, { timestamps: true });
interactionSchema.index({ eventId: 1, scannerId: 1, requestId: 1 }, { unique: true });
interactionSchema.index({ eventId: 1, companyId: 1, visitorId: 1, observedAt: -1 });
interactionSchema.index({ eventId: 1, companyId: 1, visitorId: 1, kind: 1, dedupeBucket: 1 }, { unique: true });
export const Interaction = requestModel("EngagementInteraction", interactionSchema);

interface MeetingRecord {
  eventId: Types.ObjectId; companyId: Types.ObjectId; visitorId: Types.ObjectId; day: string; time: string;
  message: string; status: "requested" | "accepted" | "declined"; createdAt: Date;
}
const meetingSchema = new Schema<MeetingRecord>({
  eventId: { type: Schema.Types.ObjectId, required: true }, companyId: { type: Schema.Types.ObjectId, required: true },
  visitorId: { type: Schema.Types.ObjectId, required: true }, day: String, time: String, message: String,
  status: { type: String, enum: ["requested", "accepted", "declined"], default: "requested" },
}, { timestamps: true });
meetingSchema.index({ eventId: 1, visitorId: 1, companyId: 1, day: 1, time: 1 }, { unique: true });
meetingSchema.index({ eventId: 1, companyId: 1, day: 1, time: 1 }, { unique: true, partialFilterExpression: { status: "accepted" } });
export const VisitMeeting = requestModel("EngagementMeeting", meetingSchema);

interface MatchVectorRecord {
  eventId: Types.ObjectId; companyId: Types.ObjectId; contentHash: string; vector: number[];
}
const matchVectorSchema = new Schema<MatchVectorRecord>({
  eventId: { type: Schema.Types.ObjectId, required: true }, companyId: { type: Schema.Types.ObjectId, required: true },
  contentHash: { type: String, required: true }, vector: { type: [Number], required: true },
}, { timestamps: true });
matchVectorSchema.index({ eventId: 1, companyId: 1 }, { unique: true });
export const MatchVector = requestModel("EngagementMatchVector", matchVectorSchema);

interface WhatsAppReceiptRecord {
  _id: string; state: "processing" | "done" | "failed"; leaseUntil: Date; expiresAt: Date; attempts: number;
}
const whatsappReceiptSchema = new Schema<WhatsAppReceiptRecord>({
  _id: String, state: { type: String, enum: ["processing", "done", "failed"], required: true }, leaseUntil: Date,
  expiresAt: Date, attempts: { type: Number, default: 0 },
}, { timestamps: true });
whatsappReceiptSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const WhatsAppReceipt = requestModel("EngagementWhatsAppReceipt", whatsappReceiptSchema);

interface LeadFollowupRecord {
  eventId: Types.ObjectId; companyId: Types.ObjectId; visitorId: Types.ObjectId;
  stage: "new" | "contacted" | "quotation" | "negotiation" | "converted" | "closed";
  nextAction: string; followUpOn: string; version: number;
}
const leadFollowupSchema = new Schema<LeadFollowupRecord>({
  eventId: { type: Schema.Types.ObjectId, required: true }, companyId: { type: Schema.Types.ObjectId, required: true }, visitorId: { type: Schema.Types.ObjectId, required: true },
  stage: { type: String, enum: ["new", "contacted", "quotation", "negotiation", "converted", "closed"], default: "new" },
  nextAction: { type: String, default: "" }, followUpOn: { type: String, default: "" }, version: { type: Number, default: 1 },
}, { timestamps: true });
leadFollowupSchema.index({ eventId: 1, companyId: 1, visitorId: 1 }, { unique: true });
export const LeadFollowup = requestModel("EngagementLeadFollowup", leadFollowupSchema);

interface EngagementMessageRecord {
  eventId: Types.ObjectId; companyId: Types.ObjectId; visitorId: Types.ObjectId;
  sender: "visitor" | "exhibitor"; requestId: string; body: string; createdAt: Date;
}
const messageSchema = new Schema<EngagementMessageRecord>({
  eventId: { type: Schema.Types.ObjectId, required: true }, companyId: { type: Schema.Types.ObjectId, required: true }, visitorId: { type: Schema.Types.ObjectId, required: true },
  sender: { type: String, enum: ["visitor", "exhibitor"], required: true }, requestId: { type: String, required: true }, body: { type: String, required: true, maxlength: 1000 },
}, { timestamps: true });
messageSchema.index({ eventId: 1, companyId: 1, visitorId: 1, sender: 1, requestId: 1 }, { unique: true });
messageSchema.index({ eventId: 1, companyId: 1, createdAt: -1 });
messageSchema.index({ eventId: 1, visitorId: 1, createdAt: -1 });
export const EngagementMessage = requestModel("EngagementMessage", messageSchema);
