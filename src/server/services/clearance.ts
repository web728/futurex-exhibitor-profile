import { Types } from "mongoose";
import {
  Clearance,
  Company,
  Counter,
  Event,
  ModuleSubmission,
  Pass,
  Stall,
  type ClearanceDoc,
  type EventDoc,
} from "@/server/models";
import { assertAdmin, oid, type Actor } from "@/server/actor";
import { audit } from "@/server/audit";
import { badRequest, conflict, notFound } from "@/server/errors";
import { notifyCompany, notifyAdmins } from "./notify";
import { possessionIsApproved } from "@/lib/clearance-state";
import { revokePass } from "./passes";

export type ClearanceField =
  | "fullPayment"
  | "organizerDues"
  | "contractorDues"
  | "exitReleased"
  | "bonafideReleased";

const EVENT_NAME =
  "5th Odisha Mining & Infrastructure International Expo 2027";

const LABELS: Record<ClearanceField, string> = {
  fullPayment: "Full exhibitor participation payment",
  organizerDues: "Organizer dues",
  contractorDues: "Contractor / service dues",
  exitReleased: "Exit Gate Pass",
  bonafideReleased: "Bonafide Exhibitor Certificate",
};

/* ------------------------------------------------------------------ */
/* Email composition helpers                                           */
/* ------------------------------------------------------------------ */

type Detail = [label: string, value: string];
type DetailRow = Detail | false | null | undefined;

const TEAM_ORGANIZING = "Exhibition Organizing Team";
const TEAM_ACCOUNTS = "Accounts & Organizing Team";

/** "19 December 2026" – always in IST, regardless of server timezone. */
function formatDate(date: Date) {
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

/** A titled block of "Label: value" lines. Empty rows are skipped. */
function section(title: string, rows: DetailRow[]): string[] {
  const lines = rows
    .filter((r): r is Detail => Array.isArray(r))
    .map(([label, value]) => `${label}: ${value}`);
  return lines.length ? [title.toUpperCase(), ...lines] : [];
}

/** Assemble a complete email. Each block is separated by a blank line. */
function composeEmail(opts: {
  companyName: string;
  intro: string;
  sections: string[][];
  closing?: string;
  team: string;
}) {
  const blocks: string[][] = [
    [`Dear ${opts.companyName},`],
    [opts.intro],
    ...opts.sections,
    ...(opts.closing ? [[opts.closing]] : []),
    ["Warm regards,", opts.team, EVENT_NAME],
  ];
  return blocks
    .filter((b) => b.length)
    .map((b) => b.join("\n"))
    .join("\n\n");
}

/** Load only exhibitor and stall details that actually exist in the database. */
async function getExhibitorDetails(
  eventId: Types.ObjectId,
  companyId: Types.ObjectId,
) {
  const [company, stall] = await Promise.all([
    Company.findOne({ _id: companyId, eventId })
      .select({ displayName: 1, legalName: 1 })
      .lean(),
    Stall.findOne({ eventId, companyId })
      .select({ stallNumber: 1, hall: 1, areaSqm: 1, scheme: 1 })
      .lean(),
  ]);

  const companyName =
    company?.displayName?.trim() || company?.legalName?.trim() || "Exhibitor";

  const details: Detail[] = [["Exhibitor", companyName]];
  if (stall) {
    details.push(
      ["Stall", String(stall.stallNumber)],
      ["Hall", String(stall.hall)],
      ["Area", `${stall.areaSqm} sq. m.`],
    );
    if (stall.scheme) {
      details.push([
        "Stall Type",
        String(stall.scheme)
          .replace(/_/g, " ")
          .replace(/\b\w/g, (c) => c.toUpperCase()),
      ]);
    }
  }

  return { companyName, details };
}

/**
 * Record a manual confirmation. There is no ledger or payment module – staff confirm offline checks.
 * Guards: exit release needs organizer + contractor dues (or N/A); bonafide needs full payment.
 */
export async function setClearance(
  actor: Actor,
  companyId: string,
  field: ClearanceField,
  value: boolean,
  note = "",
  notApplicable = false,
  notifyExistingWithdrawal = false,
) {
  assertAdmin(actor);
  const eventId = oid(actor.eventId);
  const cid = oid(companyId);

  if (!(await Company.exists({ _id: cid, eventId, status: "active" }))) {
    throw notFound();
  }

  const current =
    (await Clearance.findOne({ eventId, companyId: cid }).lean<ClearanceDoc>()) ??
    ((await Clearance.create({ eventId, companyId: cid })).toObject() as ClearanceDoc);

  // Admins may independently confirm actual receipt when Accounts is unavailable.
  const directPaymentApproval =
    value &&
    field === "fullPayment" &&
    !current.fullPayment?.value &&
    current.paymentReview?.status !== "verified";

  if (value && field === "exitReleased") {
    if (!current.organizerDues?.value) {
      throw badRequest(
        "Confirm organizer dues are cleared before releasing the exit pass.",
      );
    }
    if (
      !(current.contractorDues?.value || current.contractorDues?.notApplicable)
    ) {
      throw badRequest(
        "Confirm contractor dues are cleared (or not applicable) before releasing the exit pass.",
      );
    }
  }

  if (value && field === "bonafideReleased" && !current.fullPayment?.value) {
    throw badRequest(
      "Confirm full payment before releasing the bonafide certificate.",
    );
  }

  if (
    notifyExistingWithdrawal &&
    (field !== "fullPayment" ||
      value ||
      current.fullPayment?.value ||
      !current.fullPayment?.at)
  ) {
    throw badRequest(
      "Only previously withdrawn payments can receive this correction.",
    );
  }

  const withdrawal =
    !value &&
    (!!current[field]?.value ||
      (field === "contractorDues" &&
        !!current.contractorDues?.notApplicable &&
        !notApplicable));

  // Keep the exhibitor-facing reason optional. Use a fallback only for internal actions.
  const reason = note.trim().slice(0, 500);
  const internalReason =
    reason || "Approval withdrawn by the organizer.";

  const withdrawExit =
    !value &&
    (field === "exitReleased" ||
      field === "organizerDues" ||
      (field === "contractorDues" && !notApplicable));

  const now = new Date();

  // Reconfirming an already released certificate preserves its issuance and outbox key.
  const issuedAt =
    value && field === "bonafideReleased" && current.bonafideReleased?.value
      ? current.bonafideReleased.at ?? now
      : now;

  const set: Record<string, unknown> = {
    [`${field}.value`]: value,
    [`${field}.by`]: oid(actor.userId),
    [`${field}.byName`]: actor.name,
    [`${field}.at`]: issuedAt,
    [`${field}.note`]: value || notApplicable ? note.slice(0, 500) : reason,
  };

  if (field === "contractorDues") {
    set["contractorDues.notApplicable"] = notApplicable;
  }

  const dependent: string[] = [];

  function withdrawDependent(key: ClearanceField) {
    if (!current[key]?.value) return;
    Object.assign(set, {
      [`${key}.value`]: false,
      [`${key}.by`]: oid(actor.userId),
      [`${key}.byName`]: actor.name,
      [`${key}.at`]: now,
      [`${key}.note`]: reason,
    });
    dependent.push(LABELS[key]);
  }

  // A previous withdrawal (including a legacy record) must never revive an old possession letter.
  if (field === "fullPayment" && (!value || !current.fullPayment?.value)) {
    if (!value) {
      set.paymentReview = null;
      set.possessionWithdrawnAt = now;
      withdrawDependent("bonafideReleased");
    } else {
      set.possessionWithdrawnAt =
        current.possessionWithdrawnAt ?? current.fullPayment?.at ?? now;
      withdrawDependent("bonafideReleased");
    }
  }

  if (withdrawExit && field !== "exitReleased") {
    withdrawDependent("exitReleased");
  }

  const updated = await Clearance.updateOne(
    { _id: current._id, version: current.version },
    { $set: set, $inc: { version: 1 } },
  );
  if (!updated.matchedCount) throw conflict();

  await audit(
    actor,
    `clearance.${field}.${value ? "set" : "unset"}`,
    { type: "clearance", id: current._id, companyId: cid },
    {
      note,
      notApplicable,
      ...(directPaymentApproval ? { approvalPath: "direct_admin" } : {}),
    },
  );

  // Reset only the approval; the exhibitor's submitted data and revision history stay intact.
  if (field === "fullPayment" && (!value || !current.fullPayment?.value)) {
    const cutoff = value
      ? current.possessionWithdrawnAt ?? current.fullPayment?.at ?? now
      : now;

    const possession = await ModuleSubmission.findOneAndUpdate(
      {
        eventId,
        companyId: cid,
        module: "possession",
        status: "approved",
        $or: [
          { "review.at": { $lte: cutoff } },
          { "review.at": null },
        ],
      },
      { $set: { status: "submitted", review: null }, $inc: { version: 1 } },
      { returnDocument: "before" },
    ).lean();

    if (possession) {
      dependent.push("Stall Possession Authorization");
      await audit(
        actor,
        "possession.approval_withdrawn",
        { type: "module", id: possession._id, companyId: cid },
        { reason: internalReason, revision: possession.revision },
      );
    }
  }

  if (
    withdrawExit ||
    (value && field === "exitReleased" && !current.exitReleased?.value)
  ) {
    const exits = await Pass.find({
      eventId,
      companyId: cid,
      type: "exit",
      status: "approved",
    }).lean();

    for (const exit of exits) {
      await revokePass(actor, String(exit._id), internalReason);
      dependent.push(`Approved Exit Gate Pass ${exit.passNumber}`);
    }
  }

  const exhibitor = await getExhibitorDetails(eventId, cid);
  const dateText = formatDate(now);
  const exhibitorSection = section("Exhibitor details", exhibitor.details);

  // ---------------------------------------------------------------- //
  // Withdrawal
  // ---------------------------------------------------------------- //
  if (!value && (withdrawal || dependent.length || notifyExistingWithdrawal)) {
    const body = composeEmail({
      companyName: exhibitor.companyName,
      intro: `We would like to inform you that your ${LABELS[field]} clearance for ${EVENT_NAME} has been withdrawn.`,
      sections: [
        section("Clearance details", [
          ["Clearance", LABELS[field]],
          ["Status", "Withdrawn"],
          ["Date", dateText],
          !!reason && ["Reason", reason],
          dependent.length > 0 && ["Also withdrawn", dependent.join(", ")],
        ]),
        exhibitorSection,
      ],
      closing:
        "Should you have any questions or believe this was done in error, please contact the exhibition team and we will be glad to assist you.",
      team: TEAM_ORGANIZING,
    });

    const title =
      field === "fullPayment"
        ? "Exhibitor Payment Clearance Withdrawn"
        : `${LABELS[field]} Clearance Withdrawn`;

    await notifyCompany(eventId, cid, {
      title,
      body,
      link: "/portal",
      key: `clearance-withdrawn:${cid}:${current.version}:${field}`,
    });

    await notifyAdmins(eventId, {
      title: `Clearance Withdrawn – ${LABELS[field]}`,
      body: [
        section("Clearance details", [
          ["Clearance", LABELS[field]],
          ["Status", "Withdrawn"],
          ["Date", dateText],
          !!reason && ["Reason", reason],
          dependent.length > 0 && ["Also withdrawn", dependent.join(", ")],
        ]),
        exhibitorSection,
      ]
        .filter((b) => b.length)
        .map((b) => b.join("\n"))
        .join("\n\n"),
      link: `/admin/exhibitors/${cid}`,
      companyId: cid,
      key: `clearance-admin-withdrawn:${cid}:${current.version}:${field}`,
      email: false,
    });
  }

  // ---------------------------------------------------------------- //
  // Full payment confirmed
  // ---------------------------------------------------------------- //
  if (value && field === "fullPayment" && !current.fullPayment?.value) {
    const body = composeEmail({
      companyName: exhibitor.companyName,
      intro: `We are pleased to confirm that your full exhibitor participation payment for ${EVENT_NAME} has been confirmed by the organizer. Thank you for your prompt support.`,
      sections: [
        section("Payment details", [
          ["Payment", "Full exhibitor participation payment"],
          ["Status", "Confirmed"],
          ["Confirmation date", dateText],
          !!note.trim() && ["Note", note.trim()],
        ]),
        exhibitorSection,
      ],
      closing:
        "We look forward to welcoming you at the exhibition.",
      team: TEAM_ACCOUNTS,
    });

    await notifyCompany(eventId, cid, {
      title: "Full Exhibitor Participation Payment Confirmed",
      body,
      link: "/portal",
      key: `payment-final:${cid}:${current.version}`,
    });
  }

  // ---------------------------------------------------------------- //
  // Organizer dues cleared
  // ---------------------------------------------------------------- //
  if (value && field === "organizerDues" && !current.organizerDues?.value) {
    const body = composeEmail({
      companyName: exhibitor.companyName,
      intro: `We are pleased to inform you that your organizer dues for ${EVENT_NAME} have been marked as cleared.`,
      sections: [
        section("Clearance details", [
          ["Clearance", "Organizer dues"],
          ["Status", "Cleared"],
          ["Confirmation date", dateText],
          !!note.trim() && ["Note", note.trim()],
        ]),
        exhibitorSection,
      ],
      closing: "No further action is required from your side for this item.",
      team: TEAM_ACCOUNTS,
    });

    await notifyCompany(eventId, cid, {
      title: "Organizer Dues Clearance Confirmed",
      body,
      link: "/portal",
      key: `organizer-dues:${cid}:${current.version}`,
    });
  }

  // ---------------------------------------------------------------- //
  // Contractor / service dues cleared or not applicable
  // ---------------------------------------------------------------- //
  if (value && field === "contractorDues" && !current.contractorDues?.value) {
    const body = composeEmail({
      companyName: exhibitor.companyName,
      intro: notApplicable
        ? `Please note that contractor / service dues have been marked as not applicable to your participation in ${EVENT_NAME}.`
        : `We are pleased to inform you that your contractor / service dues for ${EVENT_NAME} have been marked as cleared.`,
      sections: [
        section("Clearance details", [
          ["Clearance", "Contractor / service dues"],
          ["Status", notApplicable ? "Not applicable" : "Cleared"],
          ["Confirmation date", dateText],
          !!note.trim() && ["Note", note.trim()],
        ]),
        exhibitorSection,
      ],
      closing: "No further action is required from your side for this item.",
      team: TEAM_ACCOUNTS,
    });

    await notifyCompany(eventId, cid, {
      title: notApplicable
        ? "Contractor Dues Marked as Not Applicable"
        : "Contractor Dues Clearance Confirmed",
      body,
      link: "/portal",
      key: `contractor-dues:${cid}:${current.version}`,
    });
  }

  // ---------------------------------------------------------------- //
  // Exit Gate Pass clearance
  // ---------------------------------------------------------------- //
  if (value && field === "exitReleased") {
    const body = composeEmail({
      companyName: exhibitor.companyName,
      intro: `Your Exit Gate Pass clearance for ${EVENT_NAME} has been confirmed.`,
      sections: [
        section("Clearance details", [
          ["Clearance", "Exit Gate Pass"],
          ["Status", "Confirmed"],
          ["Confirmation date", dateText],
        ]),
        exhibitorSection,
      ],
      closing:
        "If you have already submitted your Exit Gate Pass application, it can now be reviewed by the organizer. Otherwise, please submit it through the Exhibitor Portal.",
      team: TEAM_ORGANIZING,
    });

    await notifyCompany(eventId, cid, {
      title: "Exit Gate Pass Clearance Confirmed",
      body,
      link: "/portal/passes",
      key: `exit-released:${cid}:${now.getTime()}`,
    });
  }

  // ---------------------------------------------------------------- //
  // Bonafide certificate issued
  // ---------------------------------------------------------------- //
  if (value && field === "bonafideReleased") {
    const body = composeEmail({
      companyName: exhibitor.companyName,
      intro: `We are pleased to inform you that your Bonafide Exhibitor Certificate for ${EVENT_NAME} has been issued.`,
      sections: [
        section("Document details", [
          ["Document", "Bonafide Exhibitor Certificate"],
          ["Status", "Issued"],
          ["Issue date", formatDate(issuedAt)],
          !!note.trim() && ["Note", note.trim()],
        ]),
        exhibitorSection,
      ],
      closing:
        "You may download your certificate at any time from the Official Documents section of the Exhibitor Portal.",
      team: TEAM_ORGANIZING,
    });

    await notifyCompany(eventId, cid, {
      title: "Bonafide Exhibitor Certificate Issued",
      body,
      link: "/portal/downloads#official-documents",
      key: `bonafide:${cid}:${issuedAt.getTime()}`,
      documentKind: "bonafide",
      documentIssuedAt: issuedAt,
    });
  }

  return LABELS[field];
}

const DOC_CODES = { possession: "PA", bonafide: "BC" } as const;

/** Assign a stable document number on first issue (atomic counter; never changes afterwards). */
async function ensureDocumentNumber(
  eventId: Types.ObjectId,
  companyId: Types.ObjectId,
  kind: keyof typeof DOC_CODES,
): Promise<string> {
  const existing = await Clearance.findOne(
    { eventId, companyId },
    { documentNumbers: 1 },
  ).lean<ClearanceDoc>();
  if (existing?.documentNumbers?.[kind]) return existing.documentNumbers[kind]!;

  const event = await Event.findById(eventId, { passPrefix: 1 }).lean<EventDoc>();
  const c = await Counter.findOneAndUpdate(
    { _id: `${eventId.toString()}:${DOC_CODES[kind]}` },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: "after" },
  ).lean();

  const number = `${event?.passPrefix ?? "DOC"}-${DOC_CODES[kind]}-${String(c!.seq).padStart(4, "0")}`;
  // Set only if still unset; under a race the first writer wins and the other counter value is simply skipped.
  await Clearance.updateOne(
    { eventId, companyId, [`documentNumbers.${kind}`]: null },
    { $set: { [`documentNumbers.${kind}`]: number } },
  );
  const after = await Clearance.findOne(
    { eventId, companyId },
    { documentNumbers: 1 },
  ).lean<ClearanceDoc>();
  return after?.documentNumbers?.[kind] ?? number;
}

export interface IssuedDocument {
  kind: "possession" | "bonafide";
  available: boolean;
  number: string | null;
  issuedAt: Date | null;
}

export async function documentAvailability(eventId: string, companyId: string) {
  const ev = oid(eventId);
  const cid = oid(companyId);
  const [clearance, possession] = await Promise.all([
    Clearance.findOne({ eventId: ev, companyId: cid }).lean<ClearanceDoc>(),
    ModuleSubmission.findOne(
      { eventId: ev, companyId: cid, module: "possession" },
      { status: 1, review: 1, submitted: 1, revision: 1 },
    ).lean(),
  ]);

  const possessionAuthorized = possessionIsApproved(clearance, possession);
  const bonafideReleased =
    !!clearance?.bonafideReleased?.value && !!clearance?.fullPayment?.value;

  const documents: IssuedDocument[] = [
    {
      kind: "possession",
      available: possessionAuthorized,
      number: possessionAuthorized
        ? await ensureDocumentNumber(ev, cid, "possession")
        : (clearance?.documentNumbers?.possession ?? null),
      issuedAt: possessionAuthorized ? (possession?.review?.at ?? null) : null,
    },
    {
      kind: "bonafide",
      available: bonafideReleased,
      number: bonafideReleased
        ? await ensureDocumentNumber(ev, cid, "bonafide")
        : (clearance?.documentNumbers?.bonafide ?? null),
      issuedAt: bonafideReleased
        ? (clearance?.bonafideReleased?.at ?? null)
        : null,
    },
  ];

  return { possessionAuthorized, bonafideReleased, clearance, possession, documents };
}