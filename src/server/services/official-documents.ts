import { Company, Membership, OfficialDocumentSnapshot, User } from "@/server/models";
import { oid } from "@/server/actor";
import { badRequest, notFound } from "@/server/errors";
import { documentAvailability } from "./clearance";
import type { OutboxDoc } from "@/server/models";

export type OfficialDocumentKind = "possession" | "bonafide";

/** First successful render wins; both the mail worker and portal read the same bytes.
 * A later issuance has a different key. Eligibility is checked on every access. */
export async function getOfficialDocument(eventId: string, companyId: string, kind: OfficialDocumentKind, expectedIssuedAt?: Date) {
  const ev = oid(eventId);
  const cid = oid(companyId);
  if (!await Company.exists({ _id: cid, eventId: ev })) throw notFound("Company not found.");
  const check = async () => {
    const { documents } = await documentAvailability(eventId, companyId);
    const doc = documents.find(d => d.kind === kind);
    if (!doc?.available || !doc.issuedAt || (expectedIssuedAt && doc.issuedAt.getTime() !== expectedIssuedAt.getTime())) {
      throw badRequest(kind === "possession" ? "Stall possession has not been authorized for this issuance." : "The certificate has not been issued or has been replaced.");
    }
    return doc;
  };
  const doc = await check();
  const issuedAt = doc.issuedAt!;
  const key = `${ev}:${cid}:${kind}:${issuedAt.toISOString()}`;
  let saved = await OfficialDocumentSnapshot.findById(key).lean();
  if (!saved) {
    const { renderPossessionPdf, renderBonafidePdf } = await import("@/server/pdf/documents");
    const pdf = kind === "possession" ? await renderPossessionPdf(ev, cid, doc.number) : await renderBonafidePdf(ev, cid, doc.number, issuedAt);
    const filename = `${doc.number ?? kind}-${kind === "possession" ? "stall-possession-authorization" : "bonafide-exhibitor-certificate"}.pdf`;
    if (pdf.length > 8 * 1024 * 1024) throw new Error("Official document exceeds the attachment size limit.");
    const current = await check();
    if (current.issuedAt?.getTime() !== issuedAt.getTime()) throw badRequest("Document issuance changed. Please retry.");
    try {
      await OfficialDocumentSnapshot.updateOne({ _id: key }, { $setOnInsert: { eventId: ev, companyId: cid, kind, issuedAt, filename, pdfBase64: pdf.toString("base64") } }, { upsert: true });
    } catch (err) {
      if (!(err && typeof err === "object" && "code" in err && err.code === 11000)) throw err;
    }
    saved = await OfficialDocumentSnapshot.findById(key).lean();
  }
  if (!saved) throw new Error("Could not persist official document.");
  const current = await check();
  if (current.issuedAt?.getTime() !== issuedAt.getTime()) throw badRequest("Document issuance changed. Please retry.");
  return { filename: saved.filename, pdf: Buffer.from(saved.pdfBase64, "base64") };
}

/** Revalidate recipient and issuance on every retry, including revoked access. */
export async function documentEmailAttachment(msg: OutboxDoc) {
  if (!msg.documentKind) return undefined;
  if (!msg.eventId || !msg.companyId || !msg.userId || !msg.documentIssuedAt) throw new Error("Incomplete document email reference.");
  const [member, user, company] = await Promise.all([
    Membership.exists({ eventId: msg.eventId, companyId: msg.companyId, userId: msg.userId }),
    User.exists({ _id: msg.userId, email: msg.to, role: "exhibitor", status: { $in: ["active", "invited"] } }),
    Company.exists({ _id: msg.companyId, eventId: msg.eventId, status: "active" }),
  ]);
  if (!member || !user || !company) throw new Error("Document recipient no longer has access.");
  const doc = await getOfficialDocument(String(msg.eventId), String(msg.companyId), msg.documentKind, msg.documentIssuedAt);
  return [{ filename: doc.filename, content: doc.pdf, contentType: "application/pdf" }];
}
