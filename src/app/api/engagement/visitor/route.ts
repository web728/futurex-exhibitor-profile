import { NextResponse } from "next/server";
import { connectDb } from "@/server/db";
import { assertSameOrigin } from "@/server/route";
import { AppError, badRequest } from "@/server/errors";
import { consumeRateLimit } from "@/server/security/rate-limit";
import { registerVisitor, visitorDashboard, requestMeeting, publicDirectory, semanticMatches, visitorStatus, saveVisitorInterests, visitorMessages, sendVisitorMessage } from "@/server/services/engagement";
import { assertEngagementEnabled, nativeRegistrationEnabled } from "@/server/engagement-enabled";
import { requestVisitorOtp, verifyVisitorOtp } from "@/server/services/visitor-login";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
export async function POST(req: Request) {
  try {
    assertEngagementEnabled();
    assertSameOrigin(req);
    const raw = await req.text();
    if (raw.length > 12000) throw badRequest("Request is too large.");
    let data;
    try { data = JSON.parse(raw); } catch { throw badRequest("Invalid request."); }
    if (!data || typeof data !== "object") throw badRequest("Invalid request.");
    await connectDb();
    const ip = (req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for")?.split(",")[0] || "unknown").slice(0, 80);
    await consumeRateLimit("visitor-engagement", ip, 100, 60);
    if (data.action === "send-otp") return NextResponse.json(await requestVisitorOtp(data.email, ip), { headers });
    if (data.action === "verify-otp") return NextResponse.json(await verifyVisitorOtp(data.email, data.code, ip), { headers });
    if (data.action === "register") {
      if (!nativeRegistrationEnabled()) throw badRequest("Use your existing exhibition registration. Contact the help desk for account access.");
      await consumeRateLimit("visitor-register", ip, 20, 300);
      return NextResponse.json(await registerVisitor(data), { headers });
    }
    if (data.action === "directory") return NextResponse.json({ directory: await publicDirectory(typeof data.interest === "string" ? data.interest.slice(0, 500) : ""), registrationEnabled: nativeRegistrationEnabled() }, { headers });
    if (data.action === "dashboard") return NextResponse.json(await visitorDashboard(data.access), { headers });
    if (data.action === "messages") return NextResponse.json(await visitorMessages(data.access), { headers });
    if (data.action === "send-message") return NextResponse.json(await sendVisitorMessage(data.access, data), { headers });
    if (data.action === "interests") return NextResponse.json(await saveVisitorInterests(data.access, data.interests), { headers });
    if (data.action === "status") return NextResponse.json(await visitorStatus(data.access), { headers });
    if (data.action === "semantic") {
      await consumeRateLimit("visitor-semantic", typeof data.access === "string" ? data.access.slice(0, 64) : ip, 5, 3600);
      await consumeRateLimit("visitor-semantic-ip", ip, 15, 3600);
      return NextResponse.json(await semanticMatches(data.access, data.consent), { headers });
    }
    if (data.action === "meeting") { await requestMeeting(data.access, data); return NextResponse.json({ saved: true }, { headers }); }
    throw badRequest("Unknown action.");
  } catch (err) {
    if (err instanceof AppError) return NextResponse.json({ error: err.message }, { status: err.status, headers });
    console.error("[engagement-visitor]", err instanceof Error ? err.name : "Unknown error");
    return NextResponse.json({ error: "Could not complete the request. Retry or contact the organizer." }, { status: 500, headers });
  }
}
