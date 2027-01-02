import { Schema, type Types } from "mongoose";
import { requestModel as model } from "./request-model";
import { MODULE_KEYS, ROLES, SCHEDULE_CATEGORIES, SCHEMES, SERVICE_CATEGORIES, type ModuleKey, type Role, type ScheduleCategory, type Scheme, type ServiceCategory } from "@/lib/constants";
import type { ShellBand, ShellAllocation } from "@/lib/calc";

// ---------------------------------------------------------------------------
// Event
// ---------------------------------------------------------------------------
export interface EventDoc {
  _id: Types.ObjectId;
  slug: string;
  name: string;
  shortName: string;
  edition: number;
  startDate: Date;
  endDate: Date;
  venue: string;
  timezone: string;
  currency: string;
  isCurrent: boolean;
  passPrefix: string;
  createdAt: Date;
  updatedAt: Date;
}

const eventSchema = new Schema<EventDoc>(
  {
    slug: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    shortName: { type: String, required: true },
    edition: { type: Number, required: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    venue: { type: String, required: true },
    timezone: { type: String, default: "Asia/Kolkata" },
    currency: { type: String, default: "INR" },
    isCurrent: { type: Boolean, default: false, index: true },
    passPrefix: { type: String, required: true },
  },
  { timestamps: true },
);
export const Event = model("Event", eventSchema);

// ---------------------------------------------------------------------------
// EventConfig — all admin-editable settings for one event.
// ---------------------------------------------------------------------------
export interface ScheduleEntry {
  label: string;
  category: ScheduleCategory;
  start: Date | null;
  end: Date | null;
  allDay: boolean;
  notes: string;
}
export interface ContactEntry {
  _id?: Types.ObjectId;
  name: string;
  role: string;
  phone: string;
  email: string;
  published: boolean;
  verified: boolean;
  source: string;
}
export interface ServiceEntry {
  _id?: Types.ObjectId;
  category: ServiceCategory;
  name: string;
  contactName: string;
  phone: string;
  email: string;
  address: string;
  website: string;
  notes: string;
  published: boolean;
  verified: boolean;
  source: string;
}
export interface FaqEntry {
  _id?: Types.ObjectId;
  question: string;
  answer: string;
  published: boolean;
}
export interface TermsDoc {
  version: string;
  title: string;
  body: string;
  updatedAt: Date;
}

export interface EventConfigDoc {
  _id: Types.ObjectId;
  eventId: Types.ObjectId;
  version: number;
  gstBps: number;
  power: { singlePhasePaisePerKw: number; threePhasePaisePerKw: number; singlePhaseCentsPerKw?: number | null; threePhaseCentsPerKw?: number | null };
  shellBands: ShellBand[];
  depositPaise: number;
  depositCents?: number | null;
  indoorMaxHeightFeet: number;
  outdoorMaxHeightFeet: number | null;
  deadlines: Record<ModuleKey, Date | null>;
  schedule: ScheduleEntry[];
  /** "provisional" until the organizers confirm the 2027 operational schedule. */
  scheduleStatus: "provisional" | "confirmed";
  /** Daily visitor hours, "HH:mm" in IST. */
  visitorHours: { open: string; close: string };
  contacts: ContactEntry[];
  services: ServiceEntry[];
  courierServicesConfigured?: boolean;
  faq: FaqEntry[];
  terms: { design: TermsDoc; general: TermsDoc };
  map: { url: string | null; venueNotes: string };
  branding: { primary: string; secondary: string; darkGrey: string; grey: string; tagline: string };
  maxLimitedAdmins: number;
  supportEmail: string | null;
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const termsSchema = new Schema<TermsDoc>({ version: String, title: String, body: String, updatedAt: Date }, { _id: false });
const deadlinesDef: Record<string, unknown> = {};
for (const k of MODULE_KEYS) deadlinesDef[k] = { type: Date, default: null };

const eventConfigSchema = new Schema<EventConfigDoc>(
  {
    eventId: { type: Schema.Types.ObjectId, ref: "Event", required: true, unique: true },
    version: { type: Number, default: 1 },
    gstBps: { type: Number, required: true, min: 0, max: 5000 },
    power: {
      singlePhasePaisePerKw: { type: Number, required: true, min: 0 },
      threePhasePaisePerKw: { type: Number, required: true, min: 0 },
      singlePhaseCentsPerKw: { type: Number, min: 0, default: null },
      threePhaseCentsPerKw: { type: Number, min: 0, default: null },
    },
    shellBands: [
      new Schema<ShellBand>(
        {
          minArea: Number,
          maxArea: Number,
          table: Number,
          chair: Number,
          spotlight: Number,
          dustbin: Number,
          socket: Number,
          provisional: Boolean,
        },
        { _id: false },
      ),
    ],
    depositPaise: { type: Number, required: true },
    depositCents: { type: Number, min: 0, default: null },
    indoorMaxHeightFeet: { type: Number, required: true },
    outdoorMaxHeightFeet: { type: Number, default: null },
    deadlines: new Schema(deadlinesDef, { _id: false }),
    schedule: [
      new Schema<ScheduleEntry>(
        {
          label: String,
          category: { type: String, enum: SCHEDULE_CATEGORIES, default: "other" },
          start: Date,
          end: Date,
          allDay: { type: Boolean, default: false },
          notes: { type: String, default: "" },
        },
        { _id: false },
      ),
    ],
    scheduleStatus: { type: String, enum: ["provisional", "confirmed"], default: "provisional" },
    visitorHours: {
      open: { type: String, default: "11:00" },
      close: { type: String, default: "20:00" },
    },
    contacts: [
      new Schema<ContactEntry>({
        name: String,
        role: { type: String, default: "" },
        phone: { type: String, default: "" },
        email: { type: String, default: "" },
        published: { type: Boolean, default: false },
        verified: { type: Boolean, default: false },
        source: { type: String, default: "" },
      }),
    ],
    courierServicesConfigured: { type: Boolean },
    services: [
      new Schema<ServiceEntry>({
        category: { type: String, enum: SERVICE_CATEGORIES },
        name: String,
        contactName: { type: String, default: "" },
        phone: { type: String, default: "" },
        email: { type: String, default: "" },
        address: { type: String, default: "" },
        website: { type: String, default: "" },
        notes: { type: String, default: "" },
        published: { type: Boolean, default: false },
        verified: { type: Boolean, default: false },
        source: { type: String, default: "" },
      }),
    ],
    faq: [new Schema<FaqEntry>({ question: String, answer: String, published: { type: Boolean, default: true } })],
    terms: { design: termsSchema, general: termsSchema },
    map: { url: { type: String, default: null }, venueNotes: { type: String, default: "" } },
    branding: {
      primary: String,
      secondary: String,
      darkGrey: String,
      grey: String,
      tagline: String,
    },
    maxLimitedAdmins: { type: Number, default: 10 },
    supportEmail: { type: String, default: null },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);
export const EventConfig = model("EventConfig", eventConfigSchema);

// ---------------------------------------------------------------------------
// User / Membership
// ---------------------------------------------------------------------------
export type UserStatus = "invited" | "active" | "deactivated";
export interface UserDoc {
  _id: Types.ObjectId;
  email: string;
  name: string;
  role: Role;
  status: UserStatus;
  passwordHash: string | null;
  mustChangePassword: boolean;
  sessionVersion: number;
  failedLogins: number;
  lockedUntil: Date | null;
  lastLoginAt: Date | null;
  resetMailLeaseUntil?: Date | null;
  passwordChangedAt: Date | null;
  createdBy: Types.ObjectId | null;
  deactivatedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<UserDoc>(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    role: { type: String, enum: ROLES, required: true },
    status: { type: String, enum: ["invited", "active", "deactivated"], default: "invited" },
    passwordHash: { type: String, default: null },
    mustChangePassword: { type: Boolean, default: false },
    sessionVersion: { type: Number, default: 1 },
    failedLogins: { type: Number, default: 0 },
    lockedUntil: { type: Date, default: null },
    lastLoginAt: { type: Date, default: null },
    resetMailLeaseUntil: { type: Date, default: null },
    passwordChangedAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    deactivatedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
userSchema.index({ role: 1, status: 1 });
export const User = model("User", userSchema);

export interface MembershipDoc {
  _id: Types.ObjectId;
  eventId: Types.ObjectId;
  userId: Types.ObjectId;
  companyId: Types.ObjectId;
  createdAt: Date;
}
const membershipSchema = new Schema<MembershipDoc>(
  {
    eventId: { type: Schema.Types.ObjectId, ref: "Event", required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
membershipSchema.index({ eventId: 1, companyId: 1 }, { unique: true });
membershipSchema.index({ eventId: 1, userId: 1 }, { unique: true });
export const Membership = model("Membership", membershipSchema);

// ---------------------------------------------------------------------------
// Company profile
// ---------------------------------------------------------------------------
export interface AddressDoc {
  line1: string;
  line2: string;
  city: string;
  state: string;
  postalCode: string;
}
export interface CompanyDoc {
  _id: Types.ObjectId;
  eventId: Types.ObjectId;
  accountEmail: string;
  legalName: string;
  displayName: string;
  address: AddressDoc;
  country: string;
  website: string;
  socialLinks?: import("@/lib/social-links").SocialLinks;
  contact: { name: string; designation: string; phone: string; email: string };
  gstin: string;
  iec: string;
  billingSameAsAddress: boolean;
  billingAddress: AddressDoc | null;
  status: "active" | "cancelled";
  profileCompletedAt: Date | null;
  marketing: {
    publishConsent: boolean;
    consentAt: Date | null;
    withdrawnAt: Date | null;
    commsOptOut: boolean;
    commsOptOutAt: Date | null;
  };
  version: number;
  createdAt: Date;
  updatedAt: Date;
}
const addressSchema = new Schema<AddressDoc>(
  {
    line1: { type: String, default: "" },
    line2: { type: String, default: "" },
    city: { type: String, default: "" },
    state: { type: String, default: "" },
    postalCode: { type: String, default: "" },
  },
  { _id: false },
);
const companySchema = new Schema<CompanyDoc>(
  {
    eventId: { type: Schema.Types.ObjectId, ref: "Event", required: true },
    accountEmail: { type: String, required: true, lowercase: true, trim: true },
    legalName: { type: String, required: true, trim: true },
    displayName: { type: String, default: "", trim: true },
    address: { type: addressSchema, default: () => ({}) },
    country: { type: String, default: "India" },
    website: { type: String, default: "" },
    socialLinks: {
      facebook: { type: String, default: "" },
      linkedin: { type: String, default: "" },
      instagram: { type: String, default: "" },
      twitter: { type: String, default: "" },
    },
    contact: {
      name: { type: String, default: "" },
      designation: { type: String, default: "" },
      phone: { type: String, default: "" },
      email: { type: String, default: "" },
    },
    gstin: { type: String, default: "" },
    iec: { type: String, default: "" },
    billingSameAsAddress: { type: Boolean, default: true },
    billingAddress: { type: addressSchema, default: null },
    status: { type: String, enum: ["active", "cancelled"], default: "active" },
    profileCompletedAt: { type: Date, default: null },
    marketing: {
      publishConsent: { type: Boolean, default: false },
      consentAt: { type: Date, default: null },
      withdrawnAt: { type: Date, default: null },
      commsOptOut: { type: Boolean, default: false },
      commsOptOutAt: { type: Date, default: null },
    },
    version: { type: Number, default: 1 },
  },
  { timestamps: true },
);
companySchema.index({ eventId: 1, accountEmail: 1 }, { unique: true });
companySchema.index({ eventId: 1, status: 1, legalName: 1 });
export const Company = model("Company", companySchema);

// ---------------------------------------------------------------------------
// Stall
// ---------------------------------------------------------------------------
export interface StallDoc {
  _id: Types.ObjectId;
  eventId: Types.ObjectId;
  companyId: Types.ObjectId;
  stallNumber: string;
  hall: string;
  zone: string;
  areaSqm: number;
  scheme: Scheme;
  stallKey: string;
  confirmed: boolean;
  badgeOverride: number | null;
  shellAllocation: ShellAllocation | null;
  version: number;
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}
const stallSchema = new Schema<StallDoc>(
  {
    eventId: { type: Schema.Types.ObjectId, ref: "Event", required: true },
    companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
    stallNumber: { type: String, required: true, uppercase: true, trim: true },
    hall: { type: String, required: true, uppercase: true, trim: true },
    zone: { type: String, default: "" },
    areaSqm: { type: Number, required: true, min: 0 },
    scheme: { type: String, enum: SCHEMES, required: true },
    stallKey: { type: String, required: true },
    confirmed: { type: Boolean, default: false },
    badgeOverride: { type: Number, default: null },
    shellAllocation: {
      type: new Schema<ShellAllocation>({ table: Number, chair: Number, spotlight: Number, dustbin: Number, socket: Number }, { _id: false }),
      default: null,
    },
    version: { type: Number, default: 1 },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);
stallSchema.index({ eventId: 1, companyId: 1 }, { unique: true });
stallSchema.index({ eventId: 1, stallKey: 1 }); // duplicates are flagged, not blocked
export const Stall = model("Stall", stallSchema);

// ---------------------------------------------------------------------------
// Tokens, rate limits, counters
// ---------------------------------------------------------------------------
export interface AuthTokenDoc {
  _id: Types.ObjectId;
  type: "invite" | "reset";
  userId: Types.ObjectId;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  revokedAt: Date | null;
  createdBy: Types.ObjectId | null;
  purgeAt: Date;
  createdAt: Date;
}
const authTokenSchema = new Schema<AuthTokenDoc>(
  {
    type: { type: String, enum: ["invite", "reset"], required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    purgeAt: { type: Date, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
authTokenSchema.index({ userId: 1, type: 1 });
authTokenSchema.index({ purgeAt: 1 }, { expireAfterSeconds: 0 });
export const AuthToken = model("AuthToken", authTokenSchema);

export interface RateLimitDoc {
  _id: string;
  count: number;
  expiresAt: Date;
}
const rateLimitSchema = new Schema<RateLimitDoc>({ _id: String, count: Number, expiresAt: Date }, { versionKey: false });
rateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const RateLimit = model("RateLimit", rateLimitSchema);

/** Ledger of applied data migrations; the _id doubles as a lock so a migration runs at most once. */
export interface MigrationDoc {
  _id: string;
  appliedAt: Date;
  details: Record<string, unknown>;
}
const migrationSchema = new Schema<MigrationDoc>({ _id: String, appliedAt: Date, details: { type: Schema.Types.Mixed, default: {} } }, { versionKey: false, minimize: false });
export const Migration = model("Migration", migrationSchema);

export interface CounterDoc {
  _id: string;
  seq: number;
}
const counterSchema = new Schema<CounterDoc>({ _id: String, seq: { type: Number, default: 0 } }, { versionKey: false });
export const Counter = model("Counter", counterSchema);
