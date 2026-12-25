import { NextResponse } from "next/server";
import { assertRequestOrigin } from "@/server/security/request-origin";
import { loginAction, forgotPasswordAction, resetPasswordAction, acceptInviteAction, changePasswordAction, logoutAction } from "@/app/actions/auth";
import { AppError } from "@/server/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const reply = (data: object | null, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } });

export async function POST(request: Request) {
  try {
    assertRequestOrigin(request, process.env.APP_URL);
    if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return reply({ ok: false, error: "Invalid request." }, 400);
    const raw = await request.text();
    if (raw.length > 8192) return reply({ ok: false, error: "Invalid request." }, 400);
    let body;
    try { body = JSON.parse(raw); } catch { return reply({ ok: false, error: "Invalid request." }, 400); }
    if (!body || typeof body !== "object" || Array.isArray(body)) return reply({ ok: false, error: "Invalid request." }, 400);
    const form = new FormData();
    for (const key of ["email", "password", "confirm", "current", "callbackUrl"]) {
      if (typeof body[key] === "string") form.set(key, body[key]);
    }
    if (body.operation === "login") return reply(await loginAction(null, form));
    if (body.operation === "forgot") return reply(await forgotPasswordAction(null, form));
    if (body.operation === "change") return reply(await changePasswordAction(null, form));
    if (body.operation === "logout") return reply(await logoutAction());
    if ((body.operation === "reset" || body.operation === "invite") && typeof body.token === "string") {
      return reply(await (body.operation === "reset" ? resetPasswordAction : acceptInviteAction)(body.token, null, form));
    }
    return reply({ ok: false, error: "Invalid request." }, 400);
  } catch (error) {
    if (error instanceof AppError) return reply({ ok: false, error: error.message }, error.status);
    console.error("[account-access] request failed", { errorType: error instanceof Error ? error.name : "UnknownError" });
    return reply({ ok: false, error: "Request could not be completed. Check your connection and try again. If changing a password, try signing in with the new password first." }, 503);
  }
}
