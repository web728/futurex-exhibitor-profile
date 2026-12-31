"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useForm, type FieldValues, type UseFormReturn, type Path } from "react-hook-form";
import { CheckCircle2, Lock } from "lucide-react";
import { Alert, Button, Field, Textarea } from "@/components/ui";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { adminEditModuleAction, notRequiredAction, saveModuleDraftAction, submitModuleAction } from "@/app/actions/portal";
import { emptyModuleData, type FieldError } from "@/lib/schemas";
import { FURNITURE_REVISION_LIMIT_MESSAGE } from "@/lib/furniture-revision-limit";
import type { ModuleKey } from "@/lib/constants";
import { RECORD_CONFLICT_MESSAGE, requestFailureMessage, snapshotDecision } from "@/lib/record-sync";
import { publishPortalChange } from "@/components/shell/portal-sync";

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
  furnitureSubmissionsRemaining?: number;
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
  const [unsaved, setUnsaved] = React.useState(false);
  const [conflicted, setConflicted] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = React.useRef<Promise<boolean> | null>(null);
  const dirtySinceSave = React.useRef(false);
  const needsDraft = React.useRef(!view.draftSavedAt);
  const mutating = React.useRef(false);
  const conflictRef = React.useRef(false);
  const resetting = React.useRef(false);
  const lastObserved = React.useRef("");
  const applied = React.useRef({ version: view.version, data: JSON.stringify(view.data) });
  const [localRemaining, setLocalRemaining] = React.useState<number | undefined>();
  const remaining = mode === "exhibitor" && view.module === "furniture" && view.furnitureSubmissionsRemaining !== undefined ? Math.min(view.furnitureSubmissionsRemaining, localRemaining ?? view.furnitureSubmissionsRemaining) : undefined;
  const furnitureFinal = remaining === 0;
  const disabled = mode === "exhibitor" && (view.locked || furnitureFinal);
  const cancelTimer = React.useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const applyFieldErrors = React.useCallback(
    (errs: FieldError[] | undefined) => {
      form.clearErrors();
      for (const e of errs ?? []) if (e.path) form.setError(e.path as Path<T>, { type: "server", message: e.message });
    },
    [form],
  );

  const markConflict = React.useCallback(() => {
    conflictRef.current = true;
    cancelTimer();
    setConflicted(true);
    setMessage({ tone: "warn", text: RECORD_CONFLICT_MESSAGE });
  }, [cancelTimer]);

  const save = React.useCallback(async (force = false, forMutation = false): Promise<boolean> => {
    if (mode !== "exhibitor" || disabled) return false;
    // Multiple timer callbacks and Submit may all wait for the same request. Recheck
    // the lock after every await; only one writer can own the current version.
    while (pending.current) {
      if (!await pending.current) return false;
    }
    if (conflictRef.current) return false;
    if (mutating.current && !forMutation) return true;
    if (!force && !dirtySinceSave.current) return true;
    const values = structuredClone(form.getValues());
    dirtySinceSave.current = false;
    setSaveState({ kind: "saving" });
    const request = (async () => {
      try {
        const res = await saveModuleDraftAction(view.module, values, versionRef.current);
        if (res.ok) {
          versionRef.current = res.data.version;
          needsDraft.current = false;
          setUnsaved(dirtySinceSave.current);
          setSaveState(dirtySinceSave.current ? { kind: "idle" } : { kind: "saved", at: res.data.savedAt });
          publishPortalChange();
          return true;
        }
        dirtySinceSave.current = true;
        setUnsaved(true);
        setSaveState({ kind: "error", message: res.code === "conflict" ? "A newer version exists." : res.error });
        if (res.code === "conflict") markConflict();
        else if (res.code === "locked") setMessage({ tone: "bad", text: res.error });
        if (res.fieldErrors) applyFieldErrors(res.fieldErrors);
        return false;
      } catch (error) {
        dirtySinceSave.current = true;
        setUnsaved(true);
        setSaveState({ kind: "error", message: requestFailureMessage(error) });
        return false;
      }
    })();
    const tracked: Promise<boolean> = request.finally(() => {
      if (pending.current === tracked) pending.current = null;
    });
    pending.current = tracked;
    return tracked;
  }, [applyFieldErrors, disabled, form, markConflict, mode, view.module]);

  React.useEffect(() => {
    lastObserved.current = JSON.stringify(form.getValues());
    const unsubscribe = form.subscribe({
      formState: { values: true },
      callback: () => {
        if (resetting.current) return;
        const snapshot = JSON.stringify(form.getValues());
        if (lastObserved.current === snapshot) return;
        lastObserved.current = snapshot;
        dirtySinceSave.current = true;
        setUnsaved(true);
        setSaveState((s) => (s.kind === "saving" ? s : { kind: "idle" }));
        cancelTimer();
        if (mode === "exhibitor" && !disabled && !mutating.current && !conflictRef.current) {
          timer.current = setTimeout(() => {
            timer.current = null;
            void save();
          }, 1200);
        }
      },
    });
    return () => { unsubscribe(); cancelTimer(); };
  }, [cancelTimer, disabled, form, mode, save]);

  // router.refresh() updates props but does not remount this client component.
  // Adopt fresh values only when local edits are safe; never downgrade a version.
  React.useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled || conflictRef.current) return;
      const data = JSON.stringify(view.data);
      const decision = snapshotDecision({
        currentVersion: versionRef.current,
        incomingVersion: view.version,
        changed: view.version !== applied.current.version || data !== applied.current.data,
        dirty: dirtySinceSave.current,
        busy: mutating.current || pending.current !== null,
      });
      if (decision === "conflict") { markConflict(); return; }
      if (decision !== "adopt") return;
      versionRef.current = view.version;
      needsDraft.current = !view.draftSavedAt;
      applied.current = { version: view.version, data };
      resetting.current = true;
      try { form.reset(view.data); lastObserved.current = JSON.stringify(form.getValues()); }
      finally { resetting.current = false; }
      dirtySinceSave.current = false;
      setUnsaved(false);
      setSaveState(view.draftSavedAt ? { kind: "saved", at: view.draftSavedAt } : { kind: "idle" });
    });
    return () => { cancelled = true; };
  }, [view.data, view.version, view.draftSavedAt, form, markConflict, busy, saveState.kind, unsaved]);

  React.useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (dirtySinceSave.current || pending.current || mutating.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, []);

  function loadLatest() {
    if (!window.confirm("Load the latest saved version? Any unsaved entries on this page will be discarded. Copy them first if needed.")) return;
    cancelTimer();
    dirtySinceSave.current = false;
    window.location.reload();
  }

  async function onSubmit() {
    if (mutating.current || conflictRef.current || disabled) return;
    if (remaining === 1 && !window.confirm("Submit your one-time furniture revision? After this, only the organizer can make further changes.")) return;
    mutating.current = true;
    setBusy(true);
    setMessage(null);
    cancelTimer();
    try {
      let saved = await save(needsDraft.current, true);
      // An upload or another input may have completed while the preceding draft was saving.
      while (saved && dirtySinceSave.current) saved = await save(false, true);
      if (!saved) return;
      const res = await submitModuleAction(view.module, versionRef.current);
      if (res.ok) {
        // Submit itself increments the version. The next revision must use this value,
        // even before Next.js finishes refreshing the server-rendered page.
        versionRef.current = res.data.version;
        if (typeof res.data.furnitureSubmissionsRemaining === "number") setLocalRemaining(res.data.furnitureSubmissionsRemaining);
        setMessage({ tone: "ok", text: res.message ?? "Submitted." });
        form.clearErrors();
        publishPortalChange();
        router.refresh();
      } else {
        applyFieldErrors(res.fieldErrors);
        if (res.code === "conflict") markConflict();
        else setMessage({ tone: "bad", text: res.error, details: res.fieldErrors });
      }
    } catch (error) { setMessage({ tone: "bad", text: requestFailureMessage(error) }); }
    finally {
      mutating.current = false;
      setBusy(false);
    }
  }

  async function onNotRequired() {
    if (mutating.current || conflictRef.current || disabled) return;
    if (!window.confirm(`Mark this form as "${notRequiredLabel}"? Any entries in your draft will be cleared.${remaining === 1 ? " This uses your final furniture revision." : ""}`)) return;
    mutating.current = true;
    setBusy(true);
    setMessage(null);
    cancelTimer();
    try {
      while (pending.current) { if (!await pending.current) return; }
      if (conflictRef.current) return;
      const res = await notRequiredAction(view.module, versionRef.current);
      if (res.ok) {
        versionRef.current = res.data.version;
        if (typeof res.data.furnitureSubmissionsRemaining === "number") setLocalRemaining(res.data.furnitureSubmissionsRemaining);
        needsDraft.current = true;
        // Clear the local draft immediately, including furniture's expanded quantity rows.
        const empty = emptyModuleData(view.module as ModuleKey) as unknown as T;
        if (view.module === "furniture") {
          const rows = (form.getValues() as unknown as { lines: { itemId: string; qty: number }[] }).lines;
          Object.assign(empty, { lines: rows.map(row => ({ ...row, qty: 0 })) });
        }
        resetting.current = true;
        try { form.reset(empty); lastObserved.current = JSON.stringify(form.getValues()); }
        finally { resetting.current = false; }
        dirtySinceSave.current = false;
        setUnsaved(false);
        setSaveState({ kind: "idle" });
        setMessage({ tone: "ok", text: res.message ?? "Saved." });
        // The cleared local draft and fresh version are usable even before refresh completes.
        publishPortalChange();
        router.refresh();
      } else if (res.code === "conflict") markConflict();
      else setMessage({ tone: "bad", text: res.error, details: res.fieldErrors });
    } catch (error) { setMessage({ tone: "bad", text: requestFailureMessage(error) }); }
    finally { mutating.current = false; setBusy(false); }
  }

  async function onAdminSave() {
    if (mutating.current || conflictRef.current) return;
    mutating.current = true;
    setBusy(true);
    try {
      const res = await adminEditModuleAction(view.companyId, view.module, form.getValues(), versionRef.current, reason);
      if (res.ok) {
        versionRef.current = res.data.version;
        dirtySinceSave.current = false;
        setUnsaved(false);
        setReasonOpen(false);
        setReason("");
        setMessage({ tone: "ok", text: res.message ?? "Saved." });
        publishPortalChange();
        router.refresh();
      } else {
        applyFieldErrors(res.fieldErrors);
        if (res.code === "conflict") markConflict();
        else setMessage({ tone: "bad", text: res.error, details: res.fieldErrors });
        if (!res.fieldErrors?.some((f) => f.path === "reason")) setReasonOpen(false);
      }
    } catch (error) { setMessage({ tone: "bad", text: requestFailureMessage(error) }); setReasonOpen(false); }
    finally { mutating.current = false; setBusy(false); }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (busy || conflicted || disabled) return;
        if (mode === "exhibitor") void onSubmit();
        else setReasonOpen(true);
      }}
      noValidate
      aria-busy={busy || saveState.kind === "saving"}
      data-sync-dirty={unsaved || conflicted}
      className="space-y-6"
    >
      {remaining !== undefined && !furnitureFinal ? (
        <Alert tone="info" title="One-Time Revision Only">
          You may revise Furniture &amp; Fittings only once after your initial submission, before the deadline. Choosing Not Required counts as a submission.
          {remaining === 1 ? " You have 1 revision remaining. Please verify your quantities before submitting." : ""}
        </Alert>
      ) : null}
      {disabled ? (
        <Alert tone="warn">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <Lock className="size-4" aria-hidden /> {furnitureFinal ? FURNITURE_REVISION_LIMIT_MESSAGE : "Deadline passed. Contact the organizers to reopen this form."}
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
          {conflicted ? <Button type="button" variant="outline" onClick={loadLatest} disabled={busy}>Load latest version</Button> : null}
          {mode === "exhibitor" && !conflicted && saveState.kind === "error" ? <Button type="button" variant="outline" onClick={() => { cancelTimer(); setMessage(null); void save(true); }} disabled={disabled || busy || conflicted}>Retry draft save</Button> : null}
          {mode === "exhibitor" && view.allowNotRequired ? (
            <Button variant="outline" onClick={() => void onNotRequired()} disabled={disabled || busy || conflicted}>
              {notRequiredLabel}
            </Button>
          ) : null}
          <Button type="submit" variant={mode === "admin" ? "dark" : "primary"} disabled={disabled || busy || conflicted}>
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
            <Button variant="dark" onClick={() => void onAdminSave()} disabled={busy || conflicted || !reason.trim()}>
              Save Revision
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </form>
  );
}
