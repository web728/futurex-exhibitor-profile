"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useForm, type FieldValues, type UseFormReturn, type Path } from "react-hook-form";
import { CheckCircle2, Lock } from "lucide-react";
import { Alert, Button, Field, Textarea } from "@/components/ui";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { adminEditModuleAction, notRequiredAction, saveModuleDraftAction, submitModuleAction } from "@/app/actions/portal";
import type { FieldError } from "@/lib/schemas";

export interface FrameView<T> {
  module: string;
  companyId: string;
  status: string;
  data: T;
  version: number;
  locked: boolean;
  allowNotRequired: boolean;
  hasUnsubmittedChanges: boolean;
  draftSavedAt: string | null;
  revision: number;
}

type SaveState = { kind: "idle" } | { kind: "saving" } | { kind: "saved"; at: string } | { kind: "error"; message: string };

export function getPath(obj: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), obj);
}

/** Read a field error message from RHF state. */
export function errorAt<T extends FieldValues>(form: UseFormReturn<T>, path: string): string | undefined {
  const e = getPath(form.formState.errors, path) as { message?: string } | undefined;
  return e?.message;
}

/**
 * Shared shell for every module form: React Hook Form state, debounced autosave of drafts
 * (exhibitor), explicit submit, "Not required", optimistic-concurrency handling, and an
 * admin mode that saves a reasoned revision instead of a draft.
 */
export function ModuleFrame<T extends FieldValues>({
  view,
  mode,
  notRequiredLabel = "Not Required",
  submitLabel = "Submit",
  children,
  footerNote,
}: {
  view: FrameView<T>;
  mode: "exhibitor" | "admin";
  notRequiredLabel?: string;
  submitLabel?: string;
  footerNote?: React.ReactNode;
  children: (form: UseFormReturn<T>, ctx: { disabled: boolean }) => React.ReactNode;
}) {
  const router = useRouter();
  // "onChange": server-side field errors clear while the user edits the field. ("onBlur" cleared them when the
  // user clicked Submit, shifting the layout mid-click so the click was lost.)
  const form = useForm<T>({ defaultValues: view.data as never, mode: "onChange" });
  const versionRef = React.useRef(view.version);
  const [saveState, setSaveState] = React.useState<SaveState>(view.draftSavedAt ? { kind: "saved", at: view.draftSavedAt } : { kind: "idle" });
  const [message, setMessage] = React.useState<{ tone: "ok" | "bad" | "warn"; text: string; details?: FieldError[] } | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [reasonOpen, setReasonOpen] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = React.useRef<Promise<boolean> | null>(null);
  const dirtySinceSave = React.useRef(false);
  const disabled = mode === "exhibitor" && view.locked;

  const applyFieldErrors = React.useCallback(
    (errs: FieldError[] | undefined) => {
      form.clearErrors();
      for (const e of errs ?? []) if (e.path) form.setError(e.path as Path<T>, { type: "server", message: e.message });
    },
    [form],
  );

  const save = React.useCallback(async (): Promise<boolean> => {
    if (mode !== "exhibitor" || disabled) return true;
    if (pending.current) await pending.current;
    if (!dirtySinceSave.current) return true;
    dirtySinceSave.current = false;
    setSaveState({ kind: "saving" });
    const p = (async () => {
      const res = await saveModuleDraftAction(view.module, form.getValues(), versionRef.current);
      if (res.ok) {
        versionRef.current = res.data.version;
        setSaveState({ kind: "saved", at: res.data.savedAt });
        return true;
      }
      dirtySinceSave.current = true;
      setSaveState({ kind: "error", message: res.error });
      if (res.code === "conflict") setMessage({ tone: "warn", text: "This form was changed in another window. Reload the page to continue." });
      if (res.code === "locked") setMessage({ tone: "bad", text: res.error });
      if (res.fieldErrors) applyFieldErrors(res.fieldErrors);
      return false;
    })();
    pending.current = p;
    const ok = await p;
    pending.current = null;
    return ok;
  }, [applyFieldErrors, disabled, form, mode, view.module]);

  React.useEffect(() => {
    if (mode !== "exhibitor" || disabled) return;
    const unsubscribe = form.subscribe({
      formState: { values: true },
      callback: () => {
        dirtySinceSave.current = true;
        setSaveState((s) => (s.kind === "saving" ? s : { kind: "idle" }));
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => void save(), 1200);
      },
    });
    return () => {
      unsubscribe();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [disabled, form, mode, save]);

  React.useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (dirtySinceSave.current && mode === "exhibitor") e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [mode]);

  async function onSubmit() {
    setBusy(true);
    setMessage(null);
    if (timer.current) clearTimeout(timer.current);
    const saved = await save();
    if (!saved) {
      setBusy(false);
      return;
    }
    const res = await submitModuleAction(view.module, versionRef.current);
    setBusy(false);
    if (res.ok) {
      setMessage({ tone: "ok", text: res.message ?? "Submitted." });
      form.clearErrors();
      router.refresh();
    } else {
      applyFieldErrors(res.fieldErrors);
      setMessage({ tone: "bad", text: res.error, details: res.fieldErrors });
    }
  }

  async function onNotRequired() {
    if (!window.confirm(`Mark this form as "${notRequiredLabel}"? Any entries in your draft will be cleared.`)) return;
    setBusy(true);
    if (timer.current) clearTimeout(timer.current);
    if (pending.current) await pending.current;
    const res = await notRequiredAction(view.module, versionRef.current);
    setBusy(false);
    if (res.ok) {
      dirtySinceSave.current = false;
      setMessage({ tone: "ok", text: res.message ?? "Saved." });
      router.refresh();
    } else setMessage({ tone: "bad", text: res.error });
  }

  async function onAdminSave() {
    setBusy(true);
    const res = await adminEditModuleAction(view.companyId, view.module, form.getValues(), view.version, reason);
    setBusy(false);
    if (res.ok) {
      setReasonOpen(false);
      setReason("");
      setMessage({ tone: "ok", text: res.message ?? "Saved." });
      router.refresh();
    } else {
      applyFieldErrors(res.fieldErrors);
      setMessage({ tone: "bad", text: res.error, details: res.fieldErrors });
      if (res.fieldErrors?.some((f) => f.path === "reason")) return;
      setReasonOpen(false);
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (mode === "exhibitor") void onSubmit();
        else setReasonOpen(true);
      }}
      noValidate
      className="space-y-6"
    >
      {disabled ? (
        <Alert tone="warn">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <Lock className="size-4" aria-hidden /> Deadline passed. Contact the organizers to reopen this form.
          </span>
        </Alert>
      ) : null}
      <fieldset disabled={disabled || busy} className="space-y-6 disabled:opacity-90">
        {children(form, { disabled })}
      </fieldset>

      {message ? (
        <Alert tone={message.tone} title={message.text}>
          {message.details?.length ? (
            <ul className="list-disc pl-5">
              {message.details.slice(0, 10).map((d, i) => (
                <li key={i}>{d.message}</li>
              ))}
            </ul>
          ) : null}
        </Alert>
      ) : null}

      <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-between gap-3 border-t-2 border-ink bg-white px-4 py-3 sm:mx-0">
        <p className="text-xs text-steel" aria-live="polite">
          {mode === "admin" ? (
            "Saved as a new revision and the exhibitor is notified."
          ) : saveState.kind === "saving" ? (
            "Saving…"
          ) : saveState.kind === "saved" ? (
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="size-3.5 text-ok" aria-hidden /> Draft saved {new Date(saveState.at).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" }).toUpperCase()}
            </span>
          ) : saveState.kind === "error" ? (
            <span className="font-semibold text-bad">Not saved: {saveState.message}</span>
          ) : null}
          {footerNote ? <span className="block">{footerNote}</span> : null}
        </p>
        <div className="flex flex-wrap gap-2">
          {mode === "exhibitor" && view.allowNotRequired ? (
            <Button variant="outline" onClick={() => void onNotRequired()} disabled={disabled || busy}>
              {notRequiredLabel}
            </Button>
          ) : null}
          <Button type="submit" variant={mode === "admin" ? "dark" : "primary"} disabled={disabled || busy}>
            {busy ? "Saving…" : mode === "admin" ? "Save as Admin Edit" : view.revision > 0 ? `Submit Revision ${view.revision + 1}` : submitLabel}
          </Button>
        </div>
      </div>

      <Dialog open={reasonOpen} onOpenChange={setReasonOpen}>
        <DialogContent title="Reason for Admin Edit" description="Stored with the revision and sent to the exhibitor.">
          <Field label="Reason" htmlFor="admin-reason" required>
            <Textarea id="admin-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
          </Field>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setReasonOpen(false)}>
              Cancel
            </Button>
            <Button variant="dark" onClick={() => void onAdminSave()} disabled={busy || !reason.trim()}>
              Save Revision
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </form>
  );
}
