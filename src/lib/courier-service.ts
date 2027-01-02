import type { ServiceCategory } from "./constants";

export const DEFAULT_COURIER_SERVICE = {
  category: "courier" as const,
  name: "AD-VENTURES ADVERTISING",
  contactName: "Suresh Ji",
  phone: "+91 90901 87781",
  address: "M5R/27, Acharya Vihar, Smart City Bhubaneswar – 751013, Odisha, India",
  email: "",
  website: "",
  notes: "Please contact the courier representative before dispatch and mention your company name, hall and stall number on the package.",
  verified: true,
  published: true,
  source: "Organizer-provided courier details",
};

/** Seed older 2027 configurations in the read model until services are explicitly saved.
 * A deleted or unpublished courier entry must never be restored automatically. */
export function withDefaultCourier<T extends { category: ServiceCategory }>(services: T[], configured?: boolean): (T | typeof DEFAULT_COURIER_SERVICE)[] {
  return configured || services.some(s => s.category === "courier") ? services : [...services, { ...DEFAULT_COURIER_SERVICE }];
}
