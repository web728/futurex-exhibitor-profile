"use client";

import { useActionState, useRef, type ReactNode } from "react";
import { resendExhibitorEmailsAction } from "@/app/actions/admin";
import { FormMessage } from "@/components/form-bits";
import { Button } from "@/components/ui";

export function ExhibitorEmailSelection({ children }: { children: ReactNode }) {
  const [state, action, pending] = useActionState(resendExhibitorEmailsAction, null);
  const form = useRef<HTMLFormElement>(null);

  function selectPage(checked: boolean) {
    form.current?.querySelectorAll<HTMLInputElement>('input[name="ids"][type="checkbox"]').forEach((input) => {
      input.checked = checked;
    });
  }

  return (
    <form
      ref={form}
      action={action}
      className="min-w-0"
      aria-busy={pending}
      onSubmit={(event) => {
        if (pending) {
          event.preventDefault();
          return;
        }
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        if (submitter?.getAttribute("formaction") === "/admin/reports") return;
        const count = new FormData(event.currentTarget).getAll("ids").length;
        if (!count) {
          event.preventDefault();
          window.alert("Select at least one exhibitor.");
          return;
        }
        if (!window.confirm(`Queue emails for ${count} selected exhibitor(s)? Invited accounts receive a fresh link; active accounts receive a login reminder.`)) event.preventDefault();
      }}
    >
      <div className="space-y-3 border-b border-line px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => selectPage(true)}>Select This Page</Button>
          <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => selectPage(false)}>Clear Selection</Button>
          <Button type="submit" size="sm" variant="dark" disabled={pending}>
            {pending ? "Queuing Emails…" : "Resend Selected Emails"}
          </Button>
        </div>
        <p className="text-xs text-steel">Only checked exhibitors on this page receive emails. Invited accounts get a new invitation; active accounts get a login reminder. Cancelled or deactivated accounts are skipped.</p>
        <FormMessage state={state} />
      </div>
      {children}
    </form>
  );
}
