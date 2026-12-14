import { createHmac, randomInt } from "node:crypto";
import { z } from "zod";
import { Visitor } from "@/server/models";
import { badRequest, forbidden, AppError } from "@/server/errors";
import { randomToken, sha256Hex } from "@/server/security/crypto";
import { consumeRateLimit } from "@/server/security/rate-limit";
import { emailAdapterFromEnv } from "@/server/messaging/adapters";
import { getCurrentEvent } from "./event";

const emailSchema = z.string().trim().email().max(254).transform(value => value.toLowerCase());
function emailValue(input: unknown) {
  const email = emailSchema.safeParse(input);
  if (!email.success) throw badRequest("Enter your registered email address.");
  return email.data;
}
function otpHash(eventId: string, email: string, code: string) {
  const secret = process.env.FUTUREX_VISITOR_SYNC_SECRET || process.env.AUTH_SECRET || "";
  if (secret.length < 32) throw new AppError("Email sign-in is not configured. Contact the event help desk.", "bad_request", 503);
  return createHmac("sha256", secret).update(`visitor-login:${eventId}:${email}:${code}`).digest("hex");
}
export async function requestVisitorOtp(input: unknown, ip: string) {
  const email = emailValue(input);
  const ev = await getCurrentEvent(), eventId = String(ev._id);
  await consumeRateLimit("visitor-otp-send-ip", ip, 20, 600);
  await consumeRateLimit("visitor-otp-send-email", `${eventId}:${email}`, 3, 600);
  const code = String(randomInt(0, 1000000)).padStart(6, "0");
  const hash = otpHash(eventId, email, code);
  const now = new Date();
  // Never rotate a working access token on an unauthenticated request.
  // This intentionally only sends to already-linked/approved local profiles.
  const visitor = await Visitor.findOneAndUpdate({
    eventId: ev._id, email, status: "approved",
    $or: [{ loginOtpSentAt: { $exists: false } }, { loginOtpSentAt: { $lt: new Date(now.getTime() - 60000) } }],
  }, { $set: { loginOtpHash: hash, loginOtpExpiresAt: new Date(now.getTime() + 600000), loginOtpSentAt: now } }, { returnDocument: "after" }).lean();
  if (visitor) {
    try {
      const delivery = await emailAdapterFromEnv().send({
        to: email, subject: "Your Futurex visitor sign-in code",
        text: `Your verification code is ${code}. It expires in 10 minutes. If you did not request it, ignore this email.`,
        html: `<p>Your verification code is <strong>${code}</strong>.</p><p>It expires in 10 minutes. If you did not request it, ignore this email.</p>`,
        idempotencyKey: `visitor-otp:${visitor._id}:${sha256Hex(hash)}`,
      });
      if (delivery.status === "skipped" || (process.env.NODE_ENV === "production" && delivery.status !== "sent")) throw new Error("Mail unavailable");
    } catch {
      await Visitor.updateOne({ _id: visitor._id, loginOtpHash: hash }, { $unset: { loginOtpHash: "", loginOtpExpiresAt: "" } });
      console.warn("[visitor-login] Verification email could not be delivered.");
    }
  }
  // Same public response for unknown, unlinked, revoked or eligible profiles.
  return { requested: true };
}
export async function verifyVisitorOtp(input: unknown, code: unknown, ip: string) {
  const email = emailValue(input);
  if (typeof code !== "string" || !/^\d{6}$/.test(code)) throw badRequest("Enter the six-digit code from your email.");
  const ev = await getCurrentEvent(), eventId = String(ev._id);
  await consumeRateLimit("visitor-otp-verify-ip", ip, 30, 600);
  await consumeRateLimit("visitor-otp-verify-email", `${eventId}:${email}`, 5, 600);
  const access = randomToken();
  const result = await Visitor.updateOne({
    eventId: ev._id, email, status: "approved", loginOtpHash: otpHash(eventId, email, code), loginOtpExpiresAt: { $gt: new Date() },
  }, { $set: { accessHash: sha256Hex(access), accessExpiresAt: new Date(Date.now() + 86400000) }, $unset: { loginOtpHash: "", loginOtpExpiresAt: "" } });
  if (!result.modifiedCount) throw forbidden("Code is incorrect or expired. Request a new code or visit the help desk.");
  return { access };
}
