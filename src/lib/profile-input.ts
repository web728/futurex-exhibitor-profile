import type { ProfileInput } from "./schemas";

interface CompanyLike {
  legalName: string;
  displayName: string;
  address?: { line1?: string; line2?: string; city?: string; state?: string; postalCode?: string } | null;
  country: string;
  website: string;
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
    contact: { name: c.contact?.name ?? "", designation: c.contact?.designation ?? "", phone: c.contact?.phone ?? "", email: c.contact?.email ?? "" },
    gstin: c.gstin,
    iec: c.iec,
    billingSameAsAddress: c.billingSameAsAddress,
    billingAddress: addr(c.billingAddress),
  };
}
