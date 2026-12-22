
"use client";

import {
  useActionState,
  useEffect,
  useRef,
  type ReactNode,
} from "react";

import {
  FormMessage,
  type FormState,
} from "@/components/form-bits";

import { cn } from "@/lib/utils";
import { publishPortalChange } from "@/components/shell/portal-sync";

interface ActionFormProps {
  action: (
    prev: FormState,
    fd: FormData,
  ) => Promise<FormState>;

  children: ReactNode;
  className?: string;
  confirm?: string;
  resetOnSuccess?: boolean;
}

export function ActionForm({
  action,
  children,
  className,
  confirm,
  resetOnSuccess = false,
}: ActionFormProps) {
  const [state, formAction, pending] =
    useActionState(action, null);

  const formRef = useRef<HTMLFormElement>(null);

  // Reset fields only after a successful response.
  useEffect(() => {
    if (state?.ok) {
      if (formRef.current) delete formRef.current.dataset.syncDirty;
      if (resetOnSuccess) formRef.current?.reset();
      if (!state.redirectTo) publishPortalChange();
    }
  }, [state, resetOnSuccess]);

  return (
    <form
      ref={formRef}
      action={formAction}
      aria-busy={pending}
      onChange={(event) => { event.currentTarget.dataset.syncDirty = "true"; }}
      className={cn(
        "min-w-0 space-y-3.5",
        className,
      )}
      onSubmit={(event) => {
        // Prevent another submission while processing.
        if (pending) {
          event.preventDefault();
          return;
        }

        // Confirm sensitive or destructive actions.
        if (confirm && !window.confirm(confirm)) {
          event.preventDefault();
        }
      }}
    >
      {children}

      {/* Inline server response */}
      {state ? (
        <div className="min-w-0 animate-soft-fade">
          <FormMessage state={state} />
        </div>
      ) : null}
    </form>
  );
}
