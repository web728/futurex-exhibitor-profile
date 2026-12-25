"use server";

import { AuthError, CredentialsSignin } from "next-auth";
import { headers } from "next/headers";
import { signIn, signOut } from "@/auth";
import { connectDb } from "@/server/db";
import { acceptInvite, changePassword, requestPasswordReset, resetPassword } from "@/server/services/accounts";
import { requireActor } from "@/server/session";
import { toActionError } from "@/server/errors";
import type { FormState } from "@/components/form-bits";
import { safeVerifyReturn, withVerifyReturn } from "@/lib/verify-return";

async function ip() {
  const h = await headers();
  return (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "unknown").trim().slice(0, 64);
}

const LOGIN_MESSAGES: Record<string, string> = {
  invalid: "Email or password is incorrect.",
  account_setup: "Your password is correct, but your event access is not configured. Contact the organizer.",
  locked: "Too many failed attempts. The account is locked for 15 minutes.",
  rate_limited: "Too many attempts. Please wait a few minutes and try again.",
};

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  if (email.length > 254 || password.length > 256) return { ok: false, error: LOGIN_MESSAGES.invalid };
  if (!email || !password) return { ok: false, error: "Enter your email and password." };
  const redirectTo = safeVerifyReturn(formData.get("callbackUrl")) ?? "/";
  try {
    const result = await signIn("credentials", { email, password, redirectTo, redirect: false });
    if (typeof result === "string" && new URL(result, "https://portal.invalid").searchParams.has("error")) {
      return { ok: false, error: "Sign-in failed. Please try again." };
    }
    return { ok: true, redirectTo };
  } catch (e) {
    if (e instanceof CredentialsSignin) return { ok: false, error: LOGIN_MESSAGES[e.code] ?? LOGIN_MESSAGES.invalid };
    if (e instanceof AuthError) return { ok: false, error: "Sign-in failed. Please try again." };
    throw e;
  }
}

export async function logoutAction(): Promise<FormState> {
  await signOut({ redirectTo: "/login", redirect: false });
  return { ok: true, redirectTo: "/login" };
}

export async function forgotPasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    await connectDb();
    await requestPasswordReset(String(formData.get("email") ?? "").slice(0, 254), await ip());
    return { ok: true, message: "If your account is eligible, an email with instructions will be sent. Check your inbox and spam folder. Allow a few minutes before requesting again. If activation has expired, contact the organizer for a new invite." };
  } catch (error) {
    console.error("[auth:reset] request failed", { errorType: error instanceof Error ? error.name : "UnknownError" });
    return { ok: false, error: "Unable to process the request right now. Please try again later." };
  }
}

export async function resetPasswordAction(token: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const password = String(formData.get("password") ?? "");
  if (password !== String(formData.get("confirm") ?? "")) return { ok: false, error: "Passwords do not match.", fieldErrors: [{ path: "confirm", message: "Passwords do not match." }] };
  try {
    await connectDb();
    await resetPassword(token, password);
  } catch (e) {
    return toActionError(e);
  }
  return { ok: true, redirectTo: "/login?reset=1" };
}

export async function acceptInviteAction(token: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const password = String(formData.get("password") ?? "");
  if (password !== String(formData.get("confirm") ?? "")) return { ok: false, error: "Passwords do not match.", fieldErrors: [{ path: "confirm", message: "Passwords do not match." }] };
  let email: string;
  try {
    await connectDb();
    ({ email } = await acceptInvite(token, password));
  } catch (e) {
    return toActionError(e);
  }
  try {
    await signIn("credentials", { email, password, redirectTo: "/", redirect: false });
  } catch (e) {
    if (e instanceof AuthError) return { ok: true, redirectTo: "/login?activated=1" };
    throw e;
  }
  return { ok: true, redirectTo: "/" };
}

export async function changePasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const current = String(formData.get("current") ?? "");
  const password = String(formData.get("password") ?? "");
  if (password !== String(formData.get("confirm") ?? "")) return { ok: false, error: "Passwords do not match.", fieldErrors: [{ path: "confirm", message: "Passwords do not match." }] };
  let email: string;
  try {
    await connectDb();
    const actor = await requireActor({ allowPasswordChange: true });
    email = actor.email;
    await changePassword(actor, current, password);
  } catch (e) {
    return toActionError(e);
  }
  // Password change revokes all sessions (including this one); sign in again with the new password.
  const callbackUrl = safeVerifyReturn(formData.get("callbackUrl"));
  try {
    await signIn("credentials", { email, password, redirectTo: callbackUrl ?? "/?pw=1", redirect: false });
  } catch (e) {
    if (e instanceof AuthError) return { ok: true, redirectTo: withVerifyReturn("/login", callbackUrl) };
    throw e;
  }
  return { ok: true, redirectTo: callbackUrl ?? "/?pw=1" };
}
