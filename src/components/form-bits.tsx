
"use client";

import { useEffect } from "react";
import { useFormStatus } from "react-dom";

import {
  LoaderCircle,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";

import {
  Alert,
  Button,
  type ButtonProps,
} from "@/components/ui";

import type { FieldError } from "@/lib/schemas";

import { cn } from "@/lib/utils";

// ==============================================
// FORM STATE
// ==============================================

export type FormState = {
  ok: boolean;
  error?: string;
  redirectTo?: string;
  message?: string;
  fieldErrors?: FieldError[];
} | null;

// ==============================================
// SUBMIT BUTTON
// ==============================================

export function SubmitButton({
  children,
  pendingText,
  disabled,
  className,
  ...props
}: ButtonProps & {
  pendingText?: string;
}) {
  const { pending } = useFormStatus();

  return (
    <Button
      {...props}
      type="submit"
      disabled={pending || disabled}
      aria-busy={pending}
      className={cn(
        "min-w-0 max-w-full",
        "h-auto whitespace-normal leading-snug",
        "transition-soft",
        className,
      )}
    >
      {pending ? (
        <>
          <LoaderCircle
            className="size-4 shrink-0 motion-safe:animate-spin"
            aria-hidden="true"
          />

          <span className="min-w-0">
            {pendingText ?? "Working…"}
          </span>
        </>
      ) : (
        children
      )}
    </Button>
  );
}

// ==============================================
// FORM RESPONSE MESSAGE
// ==============================================

export function FormMessage({
  state,
}: {
  state: FormState;
}) {
  const destination = state?.ok ? state.redirectTo : undefined;
  useEffect(() => {
    if (destination && destination.startsWith("/") && !destination.startsWith("//") && !destination.includes("\\")) {
      window.location.replace(destination);
    }
  }, [destination]);
  if (!state) return null;
  if (destination) return <p role="status" className="text-sm text-steel">Done. Opening the next page…</p>;

  // Successful response
  if (state.ok) {
    if (!state.message) return null;

    return (
      <Alert
        tone="ok"
        className="min-w-0 px-3 py-2.5"
      >
        <div className="flex min-w-0 items-start gap-2.5">
          <CheckCircle2
            className="mt-0.5 size-4 shrink-0 text-ok"
            aria-hidden="true"
          />

          <p className="min-w-0 break-words text-xs font-medium leading-relaxed sm:text-sm">
            {state.message}
          </p>
        </div>
      </Alert>
    );
  }

  // Remove duplicate validation messages.
  const errors = [
    ...new Set(
      (state.fieldErrors ?? [])
        .map((error) => error.message)
        .filter(Boolean),
    ),
  ].slice(0, 12);

  const errorMessage =
    state.error ||
    "Please review the form and try again.";

  return (
    <Alert
      tone="bad"
      className="min-w-0 px-3 py-2.5"
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <AlertCircle
          className="mt-0.5 size-4 shrink-0 text-bad"
          aria-hidden="true"
        />

        <div className="min-w-0 flex-1">
          <p className="break-words text-xs font-semibold leading-relaxed sm:text-sm">
            {errorMessage}
          </p>

          {errors.length ? (
            <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-relaxed">
              {errors.map((error) => (
                <li
                  key={error}
                  className="break-words"
                >
                  {error}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </Alert>
  );
}

// ==============================================
// FIELD-SPECIFIC VALIDATION ERROR
// ==============================================

export function fieldError(
  state:
    | FormState
    | { fieldErrors?: FieldError[] }
    | null
    | undefined,
  path: string,
): string | undefined {
  return state?.fieldErrors?.find(
    (error) =>
      error.path === path ||
      error.path.startsWith(`${path}.`),
  )?.message;
}

// ==============================================
// CONFIRM BEFORE SUBMIT
// ==============================================

export function ConfirmSubmit({
  message,
  children,
  disabled,
  className,
  onClick,
  ...props
}: ButtonProps & {
  message: string;
}) {
  const { pending } = useFormStatus();

  return (
    <Button
      {...props}
      type="submit"
      disabled={pending || disabled}
      aria-busy={pending}
      className={cn(
        "min-w-0 max-w-full",
        "h-auto whitespace-normal leading-snug",
        "transition-soft",
        className,
      )}
      onClick={(event) => {
        if (pending || disabled) {
          event.preventDefault();
          return;
        }

        if (!window.confirm(message)) {
          event.preventDefault();
          return;
        }

        onClick?.(event);
      }}
    >
      {pending ? (
        <>
          <LoaderCircle
            className="size-4 shrink-0 motion-safe:animate-spin"
            aria-hidden="true"
          />

          <span className="min-w-0">
            Working…
          </span>
        </>
      ) : (
        children
      )}
    </Button>
  );
}
