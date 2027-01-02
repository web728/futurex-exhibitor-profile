export const SCHEMES = ["indoor_shell", "indoor_bare", "outdoor_bare"] as const;
export type Scheme = (typeof SCHEMES)[number];

export const SCHEME_LABELS: Record<Scheme, string> = {
  indoor_shell: "Indoor Shell",
  indoor_bare: "Indoor Bare",
  outdoor_bare: "Outdoor Bare",
};

export function isBare(scheme: Scheme | null | undefined): boolean {
  return scheme === "indoor_bare" || scheme === "outdoor_bare";
}

export const MODULE_KEYS = ["catalogue", "fascia", "furniture", "power", "design", "machinery", "badges", "possession"] as const;
export type ModuleKey = (typeof MODULE_KEYS)[number];

export const MODULE_LABELS: Record<ModuleKey, string> = {
  catalogue: "Directory and Marketing",
  fascia: "Fascia Name",
  furniture: "Furniture and Fittings",
  power: "Power Requirements",
  design: "Stall Design and Fabricator Registration",
  machinery: "Machinery & Equipment",
  badges: "Exhibitor Badges",
  possession: "Stall Possession Authorization",
};

/** Shorter labels for narrow places (navigation, table columns). */
export const MODULE_SHORT_LABELS: Record<ModuleKey, string> = {
  catalogue: "Directory and Marketing",
  fascia: "Fascia Name",
  furniture: "Furniture and Fittings",
  power: "Power Requirements",
  design: "Stall Design",
  machinery: "Machinery & Equipment",
  badges: "Exhibitor Badges",
  possession: "Stall Possession",
};

export const MODULE_PATHS: Record<ModuleKey, string> = {
  catalogue: "catalogue",
  fascia: "fascia",
  furniture: "furniture",
  power: "power",
  design: "design",
  machinery: "machinery",
  badges: "badges",
  possession: "possession",
};

/** Stored states. `locked`, `overdue`, `not_applicable` are derived and never stored. */
export const SUBMISSION_STATUSES = [
  "not_started",
  "draft",
  "submitted",
  "not_required",
  "changes_requested",
  "approved",
  "rejected",
] as const;
export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number];

export const STATUS_LABELS: Record<SubmissionStatus | "locked" | "overdue" | "not_applicable" | "pending_review", string> = {
  not_started: "Not Started",
  draft: "Draft",
  submitted: "Submitted",
  not_required: "Not Required",
  changes_requested: "Changes Requested",
  approved: "Approved",
  rejected: "Rejected",
  locked: "Locked",
  overdue: "Overdue",
  not_applicable: "Not Applicable",
  pending_review: "Awaiting Approval",
};

export const ROLES = ["super_admin", "admin", "exhibitor", "technical", "accounts"] as const;
export type Role = (typeof ROLES)[number];

export function isAdminRole(role: Role | string | undefined | null): boolean {
  return role === "super_admin" || role === "admin";
}

export const PASS_TYPES = ["material_entry", "temporary_removal", "exit"] as const;
export type PassType = (typeof PASS_TYPES)[number];

export const PASS_TYPE_LABELS: Record<PassType, string> = {
  material_entry: "Material Entry Pass",
  temporary_removal: "Temporary Material Removal Pass",
  exit: "Exit Gate Pass",
};

export const PASS_TYPE_PATHS: Record<PassType, string> = {
  material_entry: "entry",
  temporary_removal: "removal",
  exit: "exit",
};

export const PASS_TYPE_CODES: Record<PassType, string> = {
  material_entry: "ME",
  temporary_removal: "TR",
  exit: "EX",
};

export const PASS_STATUSES = ["draft", "submitted", "approved", "changes_requested", "rejected", "revoked"] as const;
export type PassStatus = (typeof PASS_STATUSES)[number];

export const ASSET_KINDS = ["logo", "brochure", "video", "product_photo", "design_pdf", "catalogue_image"] as const;
export type AssetKind = (typeof ASSET_KINDS)[number];

const MB = 1024 * 1024;

export const ASSET_RULES: Record<AssetKind, { label: string; mimes: string[]; maxBytes: number; strictlyUnder?: boolean }> = {
  logo: { label: "PNG or JPG, max 5 MB", mimes: ["image/png", "image/jpeg"], maxBytes: 5 * MB },
  product_photo: { label: "PNG or JPG, max 5 MB", mimes: ["image/png", "image/jpeg"], maxBytes: 5 * MB },
  brochure: { label: "PDF, max 20 MB", mimes: ["application/pdf"], maxBytes: 20 * MB },
  video: { label: "MP4, max 100 MB", mimes: ["video/mp4"], maxBytes: 100 * MB },
  design_pdf: { label: "PDF, under 5 MB", mimes: ["application/pdf"], maxBytes: 5 * MB, strictlyUnder: true },
  catalogue_image: { label: "PNG or JPG, max 5 MB", mimes: ["image/png", "image/jpeg"], maxBytes: 5 * MB },
};

export const MAX_PRODUCT_PHOTOS = 10;
export const MAX_WORDS = 50;

export const REPRESENTATION_TYPES = ["principal", "agent", "indian_office"] as const;
export type RepresentationType = (typeof REPRESENTATION_TYPES)[number];
export const REPRESENTATION_LABELS: Record<RepresentationType, string> = {
  principal: "Principal / Manufacturer",
  agent: "Agent / Distributor",
  indian_office: "Indian Office of an Overseas Company",
};

export const SERVICE_CATEGORIES = [
  "fabrication",
  "logistics",
  "courier",
  "crane",
  "hotels_travel",
  "hostess",
  "flex_branding",
  "photography",
  "digital_promotions",
] as const;
export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];
export const SERVICE_CATEGORY_LABELS: Record<ServiceCategory, string> = {
  fabrication: "Stall Design and Fabrication",
  logistics: "Freight and Logistics",
  courier: "Courier / Porter Address",
  crane: "Crane, Forklift and Material Handling",
  hotels_travel: "Hotels and Travel",
  hostess: "Hostesses and Temporary Staff",
  flex_branding: "Flex Printing and Branding",
  photography: "Photography and Videography",
  digital_promotions: "Digital Promotions",
};

export const SCHEDULE_CATEGORIES = ["deadline", "possession", "machinery", "fabrication", "material", "exhibition", "dismantling", "other"] as const;
export type ScheduleCategory = (typeof SCHEDULE_CATEGORIES)[number];
export const SCHEDULE_CATEGORY_LABELS: Record<ScheduleCategory, string> = {
  deadline: "Submission Deadlines",
  possession: "Stall Possession",
  machinery: "Machinery Movement",
  fabrication: "Fabrication",
  material: "Material Entry and Exit",
  exhibition: "Exhibition",
  dismantling: "Dismantling and Handover",
  other: "Other",
};

export const DEADLINE_KEYS = MODULE_KEYS;
export type DeadlineKey = ModuleKey;

export const UNLOADING_METHODS = ["crane", "forklift", "other", "none"] as const;
export const DIMENSION_UNITS = ["m", "mm", "ft"] as const;
export const WEIGHT_UNITS = ["kg", "t"] as const;
