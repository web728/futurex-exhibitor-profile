import { Types } from "mongoose";
import {
  CatalogueItem,
  Event,
  EventConfig,
  type EventConfigDoc,
  type EventDoc,
} from "@/server/models";
import {
  DEFAULT_EVENT,
  DEFAULT_FAQ,
  DEFAULT_FURNITURE,
  DEFAULT_SCHEDULE,
  DEFAULT_SHELL_BANDS,
  DESIGN_TERMS_BODY,
  DESIGN_TERMS_TITLE,
  GENERAL_TERMS_BODY,
  GENERAL_TERMS_TITLE,
  DEFAULT_VISITOR_HOURS,
  ILLUSTRATION_CREDIT,
  PROVISIONAL_DEADLINES,
} from "@/server/defaults";
import {
  HISTORICAL_CONTACT_DRAFTS,
  HISTORICAL_SERVICE_DRAFTS,
  HISTORICAL_SOURCE,
} from "@/server/historical-drafts";
import { rupeesToPaise } from "@/lib/money";
import { notFound } from "@/server/errors";
import { DEFAULT_COURIER_SERVICE, withDefaultCourier } from "@/lib/courier-service";

export async function getCurrentEvent(): Promise<EventDoc> {
  const ev = await Event.findOne({ isCurrent: true }).lean<EventDoc>();
  if (!ev)
    throw notFound(
      "No current event configured. Run `npm run bootstrap` first.",
    );
  return ev;
}

export async function getConfig(
  eventId: string | Types.ObjectId,
): Promise<EventConfigDoc> {
  const cfg = await EventConfig.findOne({
    eventId: new Types.ObjectId(String(eventId)),
  }).lean<EventConfigDoc>();
  if (!cfg)
    throw notFound("Event configuration missing. Run `npm run bootstrap`.");
  return { ...cfg, services: withDefaultCourier(cfg.services ?? [], cfg.courierServicesConfigured) };
}

export function termsVersionStamp(now = new Date()): string {
  return `2027-${now.toISOString().slice(0, 10)}-${now.getTime().toString(36).slice(-4)}`;
}

/**
 * Idempotently create the 2027 event, its configuration and the furniture catalogue.
 * Historical contacts are added as unpublished drafts only when the config is first created.
 */
export async function ensureEventSetup(
  opts: { withHistoricalDrafts?: boolean } = {},
): Promise<{ event: EventDoc; created: boolean }> {
  let created = false;
  let event = await Event.findOne({
    slug: DEFAULT_EVENT.slug,
  }).lean<EventDoc>();
  if (!event) {
    const anyCurrent = await Event.exists({ isCurrent: true });
    const doc = await Event.create({
      ...DEFAULT_EVENT,
      isCurrent: !anyCurrent,
    });
    event = doc.toObject() as EventDoc;
    created = true;
  }
  const existingCfg = await EventConfig.exists({ eventId: event._id });
  if (!existingCfg) {
    const now = new Date();
    const withDrafts = opts.withHistoricalDrafts ?? true;
    await EventConfig.create({
      eventId: event._id,
      version: 1,
      gstBps: 1800,
      power: {
        singlePhasePaisePerKw: rupeesToPaise(3000),
        threePhasePaisePerKw: rupeesToPaise(4000),
      },
      shellBands: DEFAULT_SHELL_BANDS,
      depositPaise: rupeesToPaise(25000),
      indoorMaxHeightFeet: 10,
      outdoorMaxHeightFeet: null,
      deadlines: { ...PROVISIONAL_DEADLINES },
      schedule: DEFAULT_SCHEDULE,
      scheduleStatus: "provisional",
      visitorHours: { ...DEFAULT_VISITOR_HOURS },
      contacts: withDrafts
        ? HISTORICAL_CONTACT_DRAFTS.map((c) => ({
            ...c,
            published: false,
            verified: false,
          }))
        : [],
      courierServicesConfigured: true,
      services: [DEFAULT_COURIER_SERVICE, ...(withDrafts ? HISTORICAL_SERVICE_DRAFTS.map((s) => ({ ...s, published: false, verified: false, source: HISTORICAL_SOURCE })) : [])],
      faq: DEFAULT_FAQ.map((f) => ({ ...f, published: true })),
      terms: {
        design: {
          version: termsVersionStamp(now),
          title: DESIGN_TERMS_TITLE,
          body: DESIGN_TERMS_BODY,
          updatedAt: now,
        },
        general: {
          version: termsVersionStamp(now),
          title: GENERAL_TERMS_TITLE,
          body: GENERAL_TERMS_BODY,
          updatedAt: now,
        },
      },
      map: { url: null, venueNotes: "" },
      branding: {
        primary: "#202222",
        secondary: "#FAA819",
        darkGrey: "#3A3A3A",
        grey: "#6F7070",
        tagline:
          "India's Premier Platform for Mining, Infrastructure, Heavy Equipment & Industrial Innovations",
      },
      maxLimitedAdmins: 10,
      supportEmail: null,
    });
    created = true;
  }
  const itemCount = await CatalogueItem.countDocuments({ eventId: event._id });
  if (itemCount === 0) {
    await CatalogueItem.insertMany(
      DEFAULT_FURNITURE.map((f, i) => ({
        eventId: event!._id,
        name: f.name,
        description: f.description,
        unitPricePaise: rupeesToPaise(f.priceINR),
        enabled: true,
        order: i + 1,
        defaultImage: f.image,
        imageCredit: ILLUSTRATION_CREDIT,
      })),
    );
    created = true;
  }
  return { event, created };
}
