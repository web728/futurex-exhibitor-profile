
"use client";

import {
  useActionState,
  useState,
  type ComponentProps,
} from "react";

import {
  Eye,
  EyeOff,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";

import {
  Field,
  Input,
} from "@/components/ui";

import {
  FormMessage,
  SubmitButton,
  fieldError,
  type FormState,
} from "@/components/form-bits";

import { cn } from "@/lib/utils";
import { submitAccountAccess, type AccountOperation } from "@/lib/account-access-client";

interface PasswordFormProps {
  operation: AccountOperation;
  token?: string;

  withCurrent?: boolean;
  submitLabel: string;
  email?: string;
  callbackUrl?: string;
}

type PasswordInputProps = Omit<
  ComponentProps<typeof Input>,
  "type"
> & {
  visibilityLabel: string;
};

function PasswordInput({
  visibilityLabel,
  className,
  ...props
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative min-w-0">

      {/* Lock icon */}
      <LockKeyhole
        className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-steel"
        aria-hidden="true"
      />

      {/* Password input */}
      <Input
        {...props}
        type={visible ? "text" : "password"}
        autoCapitalize="none"
        spellCheck={false}
        className={cn(
          "h-11 min-w-0 sm:h-10",
          "pl-9 pr-11",
          "text-base sm:text-sm",
          className,
        )}
      />

      {/* Show / hide password */}
      <button
        type="button"
        aria-label={`${
          visible ? "Hide" : "Show"
        } ${visibilityLabel}`}
        aria-controls={props.id}
        className={cn(
          "absolute right-0.5 top-1/2",
          "flex size-10 -translate-y-1/2",
          "items-center justify-center",
          "rounded-[3px] text-steel",
          "transition-colors duration-150",
          "hover:bg-mist hover:text-ink",
          "focus-visible:outline-offset-0",
          "sm:size-9",
        )}
        onClick={() =>
          setVisible((current) => !current)
        }
      >
        {visible ? (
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
  );
}

export function PasswordForm({
  operation,
  token,
  withCurrent,
  submitLabel,
  email,
  callbackUrl,
}: PasswordFormProps) {
  const [state, formAction] =
    useActionState<FormState, FormData>((_prev, form) => submitAccountAccess(operation, form, token), null);

  const currentError =
    fieldError(state, "current");

  const passwordError =
    fieldError(state, "password");

  const confirmError =
    fieldError(state, "confirm");

  return (
    <form
      action={formAction}
      className="min-w-0 space-y-3.5"
      noValidate
    >
      {callbackUrl ? <input type="hidden" name="callbackUrl" value={callbackUrl} /> : null}
      {state ? (
        <FormMessage state={state} />
      ) : null}

      {/* Password manager association */}
      {email ? (
        <input
          type="hidden"
          name="username"
          autoComplete="username"
          value={email}
          readOnly
        />
      ) : null}

      {/* Current password */}
      {withCurrent ? (
        <Field
          label="Current Password"
          htmlFor="current"
          required
          error={currentError}
          className="space-y-1.5"
        >
          <PasswordInput
            id="current"
            name="current"
            visibilityLabel="current password"
            autoComplete="current-password"
            placeholder="Enter current password"
            aria-invalid={!!currentError}
            aria-describedby={
              currentError
                ? "current-error"
                : undefined
            }
            required
          />
        </Field>
      ) : null}

      {/* New password */}
      <Field
        label="New Password"
        htmlFor="password"
        required
        hint="At least 10 characters, including letters and numbers."
        error={passwordError}
        className="space-y-1.5"
      >
        <PasswordInput
          id="password"
          name="password"
          visibilityLabel="new password"
          autoComplete="new-password"
          placeholder="Enter new password"
          minLength={10}
          aria-invalid={!!passwordError}
          aria-describedby={
            passwordError
              ? "password-hint password-error"
              : "password-hint"
          }
          required
        />
      </Field>

      {/* Confirm password */}
      <Field
        label="Confirm New Password"
        htmlFor="confirm"
        required
        error={confirmError}
        className="space-y-1.5"
      >
        <PasswordInput
          id="confirm"
          name="confirm"
          visibilityLabel="password confirmation"
          autoComplete="new-password"
          placeholder="Re-enter new password"
          aria-invalid={!!confirmError}
          aria-describedby={
            confirmError
              ? "confirm-error"
              : undefined
          }
          required
        />
      </Field>

      {/* Submit button */}
      <div className="pt-1">
        <SubmitButton
          size="md"
          pendingText="Saving…"
          className={cn(
            "h-auto min-h-11 w-full",
            "gap-2 whitespace-normal",
            "px-3 py-2.5",
            "text-sm font-semibold leading-snug",
          )}
        >
          <ShieldCheck
            className="size-4 shrink-0"
            aria-hidden="true"
          />

          <span className="min-w-0">
            {submitLabel}
          </span>
        </SubmitButton>
      </div>
    </form>
  );
}
