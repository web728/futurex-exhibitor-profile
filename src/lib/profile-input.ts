import type { ProfileInput } from "./schemas";
import type { SocialLinks } from "./social-links";

interface CompanyLike {
  legalName: string;
  displayName: string;
  address?: { line1?: string; line2?: string; city?: string; state?: string; postalCode?: string } | null;
  country: string;
  website: string;
  socialLinks?: SocialLinks | null;
  contact?: { name?: string; designation?: string; phone?: string; email?: string } | null;
  gstin: string;
  iec: string;
  billingSameAsAddress: boolean;
  billingAddress?: { line1?: string; line2?: string; city?: string; state?: string; postalCode?: string } | null;
}

const addr = (a?: CompanyLike["address"]) => ({ line1: a?.line1 ?? "", line2: a?.line2 ?? "", city: a?.city ?? "", state: a?.state ?? "", postalCode: a?.postalCode ?? "" });

export function toProfileInput(c: CompanyLike): ProfileInput {
  return {
    legalName: c.legalName.startsWith("Pending profile") ? "" : c.legalName,
    displayName: c.displayName,
    address: addr(c.address),
    country: c.country || "India",
    website: c.website,
    socialLinks: {
      facebook: c.socialLinks?.facebook ?? "",
      linkedin: c.socialLinks?.linkedin ?? "",
      instagram: c.socialLinks?.instagram ?? "",
      twitter: c.socialLinks?.twitter ?? "",
    },
    contact: { name: c.contact?.name ?? "", designation: c.contact?.designation ?? "", phone: c.contact?.phone ?? "", email: c.contact?.email ?? "" },
    gstin: c.gstin,
    iec: c.iec,
    billingSameAsAddress: c.billingSameAsAddress,
    billingAddress: addr(c.billingAddress),
  };
}
