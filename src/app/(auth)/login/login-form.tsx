
"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

import {
  Mail,
  LockKeyhole,
  Eye,
  EyeOff,
  ArrowRight,
} from "lucide-react";

import { submitAccountAccess } from "@/lib/account-access-client";
import { Field, Input } from "@/components/ui";

import {
  FormMessage,
  SubmitButton,
  fieldError,
  type FormState,
} from "@/components/form-bits";

export function LoginForm({ callbackUrl }: { callbackUrl?: string } = {}) {
  const [state, action] = useActionState<FormState, FormData>(
    (_prev, form) => submitAccountAccess("login", form),
    null,
  );

  const [showPassword, setShowPassword] =
    useState(false);

  const emailError = fieldError(state, "email");
  const passwordError = fieldError(state, "password");

  return (
    <form
      action={action}
      className="min-w-0 space-y-3.5"
      noValidate
    >
      {callbackUrl ? <input type="hidden" name="callbackUrl" value={callbackUrl} /> : null}

      {/* Server response */}
      <FormMessage state={state} />

      {/* Email address */}
      <Field
        label="Email Address"
        htmlFor="email"
        required
        error={emailError}
        className="space-y-1.5"
      >
        <div className="relative min-w-0">
          <Mail
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-steel"
            aria-hidden="true"
          />

          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="Enter your email address"
            aria-invalid={!!emailError}
            aria-describedby={
              emailError ? "email-error" : undefined
            }
            className="h-11 min-w-0 pl-10 text-base sm:h-10 sm:text-sm"
            required
          />
        </div>
      </Field>

      {/* Password */}
      <Field
        label="Password"
        htmlFor="password"
        required
        error={passwordError}
        className="space-y-1.5"
      >
        <div className="relative min-w-0">
          <LockKeyhole
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-steel"
            aria-hidden="true"
          />

          <Input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="Enter your password"
            aria-invalid={!!passwordError}
            aria-describedby={
              passwordError
                ? "password-error"
                : undefined
            }
            className="h-11 min-w-0 pl-10 pr-11 text-base sm:h-10 sm:text-sm"
            required
          />

          {/* Show / hide password */}
          <button
            type="button"
            aria-label={
              showPassword
                ? "Hide password"
                : "Show password"
            }
            aria-controls="password"
            onClick={() =>
              setShowPassword((previous) => !previous)
            }
            className="absolute right-0.5 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-[3px] text-steel transition-colors duration-150 hover:bg-mist hover:text-ink focus-visible:outline-offset-0 sm:size-9"
          >
            {showPassword ? (
              <EyeOff
                className="size-4"
                aria-hidden="true"
              />
            ) : (
              <Eye
                className="size-4"
                aria-hidden="true"
              />
            )}
          </button>
        </div>
      </Field>

      {/* Forgot password */}
      <div className="flex justify-end">
        <Link
          href="/forgot-password"
          className="rounded-[2px] text-xs font-semibold leading-relaxed text-ink-2 underline decoration-ink/25 underline-offset-4 transition-colors duration-150 hover:text-ink hover:decoration-hazard"
        >
          Forgot Password?
        </Link>
      </div>

      {/* Sign in */}
      <SubmitButton
        size="md"
        pendingText="Signing in…"
        className="h-auto min-h-11 w-full gap-2 whitespace-normal px-4 py-2.5 text-sm font-semibold leading-snug"
      >
        <span>Sign In</span>

        <ArrowRight
          className="size-4 shrink-0"
          aria-hidden="true"
        />
      </SubmitButton>

      {/* Registration information */}
      <p className="pt-1 text-center text-[11px] leading-relaxed text-steel">
        Access is available to registered exhibitors
        and authorized organizer staff.
      </p>
    </form>
  );
}
