
"use client";

import { useActionState } from "react";
import { Mail, ArrowRight } from "lucide-react";

import { submitAccountAccess } from "@/lib/account-access-client";
import { Field, Input } from "@/components/ui";

import {
  FormMessage,
  SubmitButton,
  fieldError,
  type FormState,
} from "@/components/form-bits";

export function ForgotForm() {
  const [state, action] = useActionState<FormState, FormData>(
    (_prev, form) => submitAccountAccess("forgot", form),
    null,
  );

  const emailError = fieldError(state, "email");

  return (
    <form
      action={action}
      className="min-w-0 space-y-3.5"
    >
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
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="Enter your registered email"
            aria-invalid={!!emailError}
            aria-describedby={
              emailError ? "email-error" : undefined
            }
            className="h-11 min-w-0 pl-10 text-base sm:h-10 sm:text-sm"
            required
          />
        </div>
      </Field>

      {/* Submit action */}
      <SubmitButton
        size="md"
        pendingText="Sending…"
        className="h-auto min-h-11 w-full gap-2 whitespace-normal px-3 py-2.5 text-sm font-semibold leading-snug"
      >
        <span className="min-w-0">
          Send Reset Link
        </span>

        <ArrowRight
          className="size-4 shrink-0"
          aria-hidden="true"
        />
      </SubmitButton>
    </form>
  );
}
