/**
 * Contacts transcribed from the 2025 exhibitor manual. They are loaded as UNPUBLISHED, UNVERIFIED
 * drafts so an admin can verify and publish them for 2027. Exhibitors never see unpublished entries.
 * No bank details are included.
 */
import type { ServiceCategory } from "@/lib/constants";

const SOURCE = "2025 exhibitor manual – verify before publishing";

export const HISTORICAL_SERVICE_DRAFTS: {
  category: ServiceCategory;
  name: string;
  contactName: string;
  phone: string;
  email: string;
  address: string;
  website: string;
  notes: string;
}[] = [
  {
    category: "fabrication",
    name: "Futurex Studio",
    contactName: "Danish Ahmed (Business Development Manager)",
    phone: "+91 9711990787 / +91 9711831386",
    email: "sales2@futurextrade.com",
    address: "E-52 First Floor, Kalkaji, New Delhi 110019",
    website: "",
    notes: "",
  },
  {
    category: "digital_promotions",
    name: "Futurex Digital Marketing Agency (FDMA)",
    contactName: "Shaswat Suman (Founder)",
    phone: "+91 7903839574",
    email: "shaswat@futurexpr.com",
    address: "E-52 Kalkaji, New Delhi 110019",
    website: "",
    notes: "",
  },
  {
    category: "logistics",
    name: "P S Bedi & Co. Pvt Ltd (official freight forwarder 2025)",
    contactName: "Pankaj Sharma / Rajan Rawat",
    phone: "+91 9702949733 / +91 9971889881 / +91 22 4032 1000",
    email: "ndara@psbedi.com",
    address: "F-40, 2nd Floor, Nand Dham Industrial Premises, Marol Maroshi Road, Andheri (East), Mumbai 400059",
    website: "",
    notes: "Also listed as official material handling agent (crane, forklift, trolley).",
  },
  {
    category: "crane",
    name: "P S Bedi Group (material handling 2025)",
    contactName: "Pankaj Sharma / Rajan Rawat",
    phone: "+91 9702949733 / +91 9971889881",
    email: "ndara@psbedi.com",
    address: "",
    website: "",
    notes: "Loading/unloading, crane, forklift, trolley hire, storage of empties.",
  },
  {
    category: "hotels_travel",
    name: "GSA Travels (official travel partner 2025)",
    contactName: "Pradeep",
    phone: "+91 9953910048",
    email: "gsatravels3@gmail.com",
    address: "",
    website: "",
    notes: "",
  },
  { category: "hotels_travel", name: "Hotel Comfort Inn", contactName: "", phone: "+91 9818366186", email: "", address: "Cuttack Road, Buddha Nagar, Laxmisagar, Bhubaneswar, Odisha", website: "", notes: "3-star" },
  { category: "hotels_travel", name: "Hotel Sandy's Tower", contactName: "Guneet Sahani", phone: "+91 7855044078", email: "", address: "Near XIMB, Bhubaneswar", website: "", notes: "3-star" },
  { category: "hotels_travel", name: "VITS Hotel", contactName: "", phone: "+91 9818366186", email: "", address: "A 19 Cuttack Puri Road, Near Jatri Niwas, Laxmi Sagar, Bhubaneswar 751006", website: "", notes: "4-star" },
  { category: "hotels_travel", name: "Swosti Premium", contactName: "", phone: "+91 9818366186", email: "", address: "P1, Jaydev Vihar, Nandankanan Rd, Bhubaneswar 751013", website: "", notes: "4-star" },
  { category: "hotels_travel", name: "Hotel Lemon Tree Premier", contactName: "Rajesh", phone: "+91 9583200425", email: "", address: "Near XIMB, Bhubaneswar", website: "", notes: "4-star" },
];

export const HISTORICAL_CONTACT_DRAFTS = [
  { name: "Soumo Roy", role: "Organizer – Futurex", phone: "+91 8010579828", email: "soumo@futurextrade.com" },
  { name: "Khushboo", role: "Organizer – Futurex (forms)", phone: "+91 9821421134", email: "khushboo@futurextrade.com" },
  { name: "Namit Gupta", role: "Organizer – Futurex", phone: "+91 9810855697", email: "namit@futurextrade.com" },
].map((c) => ({ ...c, source: SOURCE }));

export const HISTORICAL_SOURCE = SOURCE;
