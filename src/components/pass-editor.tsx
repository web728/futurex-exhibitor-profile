"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { useRouter } from "next/navigation";
import { RECORD_CONFLICT_MESSAGE, REQUEST_UNCERTAIN_MESSAGE, snapshotDecision } from "@/lib/record-sync";
import { publishPortalChange } from "@/components/shell/portal-sync";

import {
  useFieldArray,
  useForm,
  useWatch,
  type Control,
} from "react-hook-form";

import {
  Plus,
  Trash2,
  Package,
  Truck,
  ClipboardList,
  Cloud,
  CloudUpload,
  CheckCircle2,
  LoaderCircle,
  AlertCircle,
  Save,
  Send,
} from "lucide-react";

import {
  Alert,
  Badge,
  Button,
  Field,
  Input,
  Select,
  Table,
  Td,
  Textarea,
  Th,
} from "@/components/ui";

import {
  savePassDraftAction,
  submitPassAction,
} from "@/app/actions/portal";

import {
  reconcilePassItems,
  type PassItem,
} from "@/lib/calc";

import type { PassDraft } from "@/lib/schemas";

import { getPath } from "@/components/modules/module-frame";
import { cn } from "@/lib/utils";

const EMPTY = {
  description: "",
  qty: "",
  unit: "pcs",
  serial: "",
  remarks: "",
};

const AUTOSAVE_DELAY = 1200;

type PassType =
  | "material_entry"
  | "temporary_removal"
  | "exit";

type SaveStatus =
  | "idle"
  | "dirty"
  | "saving"
  | "saved"
  | "error";

type Message = {
  tone: "ok" | "bad" | "warn";
  text: string;
  list?: string[];
};

interface PassEditorProps {
  passId: string;
  type: PassType;
  initial: PassDraft;
  docVersion: number;
  version: number;
  readOnly?: boolean;
  entryItems?: PassDraft["items"];
  otherExitItems?: PassDraft["items"];
}

function toItems(
  items: PassDraft["items"],
): PassItem[] {
  return items
    .filter((item) => item.description.trim())
    .map((item) => ({
      description: item.description,
      qty: Number(item.qty) || 0,
      unit: item.unit,
      serial: item.serial || null,
    }));
}

function savedTime() {
  return new Date()
    .toLocaleTimeString("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      minute: "2-digit",
    })
    .toUpperCase();
}

// ==============================================
// ISOLATED EXIT PASS RECONCILIATION
// ==============================================

function ExitWarnings({
  control,
  entryItems,
  otherExitItems,
}: {
  control: Control<PassDraft>;
  entryItems: PassDraft["items"];
  otherExitItems: PassDraft["items"];
}) {
  const items = useWatch({
    control,
    name: "items",
  }) ?? [];

  const warnings = reconcilePassItems(
    toItems(entryItems),
    toItems([...otherExitItems, ...items]),
  );

  if (!warnings.length) return null;

  return (
    <Alert
      tone="warn"
      title="Company-wide Material Entry / Exit Differences"
    >
      <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs leading-relaxed sm:text-sm">
        {warnings.map((warning, index) => (
          <li key={index} className="break-words">
            {warning.kind === "missing_on_exit"
              ? `"${warning.description}" (${warning.entryQty}) is missing`
              : warning.kind === "quantity_differs"
                ? `"${warning.description}": entry ${warning.entryQty}, exit ${warning.exitQty}`
                : `"${warning.description}" (${warning.exitQty}) was not on the entry passes`}
          </li>
        ))}
      </ul>

      <p className="mt-3 text-xs font-medium leading-relaxed">
        Totals include the other submitted or approved exit passes. Remaining goods may leave on another vehicle; the organizers will review these differences.
      </p>
    </Alert>
  );
}

// ==============================================
// AUTOSAVE STATUS
// ==============================================

function DraftStatus({
  status,
  saved,
}: {
  status: SaveStatus;
  saved: string | null;
}) {
  const Icon =
    status === "saving"
      ? LoaderCircle
      : status === "saved"
        ? CheckCircle2
        : status === "error"
          ? AlertCircle
          : status === "dirty"
            ? CloudUpload
            : Cloud;

  const label =
    status === "saving"
      ? "Saving draft…"
      : status === "saved"
        ? `Draft saved${saved ? ` at ${saved}` : ""}`
        : status === "error"
          ? "Draft not saved"
          : status === "dirty"
            ? "Unsaved changes"
            : "Autosave enabled";

  return (
    <div
      role="status"
      className={cn(
        "flex min-w-0 items-center gap-2",
        "text-xs font-medium leading-relaxed",
        status === "saved"
          ? "text-ok"
          : status === "error"
            ? "text-bad"
            : "text-steel",
      )}
    >
      <Icon
        className={cn(
          "size-4 shrink-0",
          status === "saving" &&
            "motion-safe:animate-spin",
        )}
        aria-hidden="true"
      />

      <span>{label}</span>
    </div>
  );
}

// ==============================================
// SHARED FIELD STYLING
// ==============================================

const itemInputClass =
  "h-10 min-w-0 bg-white px-2.5 text-base sm:h-9 sm:text-sm";

const sectionTitleClass =
  "flex items-center gap-2 text-sm font-semibold leading-snug text-ink";

// ==============================================
// PASS EDITOR
// ==============================================

export function PassEditor({
  passId,
  type,
  initial,
  docVersion,
  version,
  readOnly = false,
  entryItems,
  otherExitItems = [],
}: PassEditorProps) {
  const router = useRouter();

  const form = useForm<PassDraft>({
    defaultValues: {
      ...initial,
      items: initial.items.length
        ? initial.items
        : readOnly
          ? []
          : [{ ...EMPTY }],
    },
  });

  const {
    control,
    register,
    subscribe,
    getValues,
    setError,
    clearErrors,
  } = form;

  const {
    fields,
    append,
    remove,
  } = useFieldArray({
    control,
    name: "items",
  });

  const docRef = useRef(docVersion);
  const applied = useRef({ version: docVersion, data: JSON.stringify(initial) });
  const resetting = useRef(false);

  const timer = useRef<
    ReturnType<typeof setTimeout> | null
  >(null);

  const inFlight = useRef<Promise<boolean> | null>(
    null,
  );

  const revision = useRef(0);
  const savedRevision = useRef(-1);

  const submitting = useRef(false);
  const completed = useRef(false);
  const conflict = useRef(false);
  const [hasConflict, setHasConflict] = useState(false);
  const mounted = useRef(false);

  const [msg, setMsg] =
    useState<Message | null>(null);

  const [saveError, setSaveError] =
    useState<Message | null>(null);

  const [busy, setBusy] = useState(false);

  const [submitted, setSubmitted] =
    useState(false);

  const [status, setStatus] =
    useState<SaveStatus>("idle");

  const [saved, setSaved] =
    useState<string | null>(null);

  const locked = readOnly || busy || submitted;

  const err = (path: string) =>
    (
      getPath(form.formState.errors, path) as
        | { message?: string }
        | undefined
    )?.message;

  const cancelTimer = useCallback(() => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  // ============================================
  // SERIALIZED DRAFT SAVE
  // ============================================

  const save = useCallback(
    async (force = false, forSubmit = false): Promise<boolean> => {
      // Wait for any existing save request.
      while (inFlight.current) {
        const ok = await inFlight.current;

        if (!ok) return false;
      }

      if (submitting.current && !forSubmit) return true;
      if (
        !mounted.current ||
        readOnly ||
        conflict.current ||
        completed.current
      ) {
        return false;
      }

      // Skip repeated saves of unchanged data.
      if (
        !force &&
        savedRevision.current === revision.current
      ) {
        return true;
      }

      const currentRevision = revision.current;

      const request = (async () => {
        setStatus("saving");

        try {
          const values = structuredClone(getValues());

          const result = await savePassDraftAction(
            passId,
            values,
            docRef.current,
          );

          if (!result.ok) {
            const isConflict =
              result.code === "conflict";

            if (isConflict) {
              conflict.current = true;
              setHasConflict(true);
            }

            setStatus("error");

            setSaveError({
              tone: isConflict ? "warn" : "bad",
              text: isConflict
                ? RECORD_CONFLICT_MESSAGE
                : result.error,
            });

            return false;
          }

          // Always use the latest server document version.
          docRef.current = result.data.docVersion;
          savedRevision.current = currentRevision;
          publishPortalChange();

          setSaved(savedTime());
          setSaveError(null);

          setStatus(
            revision.current === currentRevision
              ? "saved"
              : "dirty",
          );

          return true;
        } catch {
          setStatus("error");

          setSaveError({
            tone: "bad",
            text: REQUEST_UNCERTAIN_MESSAGE,
          });

          return false;
        }
      })();

      const tracked = request.finally(() => {
        inFlight.current = null;
      });

      inFlight.current = tracked;

      return tracked;
    },
    [getValues, passId, readOnly],
  );

  // ============================================
  // DEBOUNCED AUTOSAVE
  // ============================================

  useEffect(() => {
    mounted.current = true;

    if (readOnly) {
      return () => {
        mounted.current = false;
        cancelTimer();
      };
    }

    const unsubscribe = subscribe({
      formState: {
        values: true,
      },

      callback: () => {
        if (
          resetting.current ||
          submitting.current ||
          completed.current
        ) {
          return;
        }

        revision.current += 1;

        if (conflict.current) return;

        setStatus("dirty");
        cancelTimer();

        timer.current = setTimeout(() => {
          timer.current = null;

          if (!submitting.current) {
            void save();
          }
        }, AUTOSAVE_DELAY);
      },
    });

    return () => {
      mounted.current = false;
      unsubscribe();
      cancelTimer();
    };
  }, [
    subscribe,
    readOnly,
    save,
    cancelTimer,
  ]);

  // RSC refresh may deliver an approval or a newly saved draft without remounting this editor.
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled || conflict.current) return;
      const data = JSON.stringify(initial);
      const decision = snapshotDecision({ currentVersion: docRef.current, incomingVersion: docVersion,
        changed: docVersion !== applied.current.version || data !== applied.current.data,
        dirty: revision.current > 0 && savedRevision.current !== revision.current,
        busy: submitting.current || inFlight.current !== null });
      if (decision === "conflict") {
        conflict.current = true; setHasConflict(true); cancelTimer();
        setSaveError({ tone: "warn", text: RECORD_CONFLICT_MESSAGE });
        return;
      }
      if (decision !== "adopt") return;
      docRef.current = docVersion;
      applied.current = { version: docVersion, data };
      resetting.current = true;
      try { form.reset({ ...initial, items: initial.items.length ? initial.items : readOnly ? [] : [{ ...EMPTY }] }); }
      finally { resetting.current = false; }
      revision.current = 0;
      savedRevision.current = 0;
      completed.current = false;
      setSubmitted(false);
      setStatus("idle");
      setSaveError(null);
    });
    return () => { cancelled = true; };
  }, [docVersion, initial, form, readOnly, busy, status, cancelTimer]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (inFlight.current || submitting.current || (revision.current > 0 && revision.current !== savedRevision.current)) {
        event.preventDefault(); event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  function loadLatest() {
    if (!window.confirm("Load the latest pass? Copy any unsaved entries first. Local unsaved entries will be discarded.")) return;
    cancelTimer();
    savedRevision.current = revision.current;
    window.location.reload();
  }

  // ============================================
  // MANUAL DRAFT SAVE
  // ============================================

  async function saveDraft() {
    if (
      locked ||
      submitting.current ||
      conflict.current
    ) {
      return;
    }

    cancelTimer();
    await save();
  }

  // ============================================
  // SUBMIT FOR APPROVAL
  // ============================================

  async function submit() {
    if (
      readOnly ||
      submitting.current ||
      completed.current ||
      conflict.current
    ) {
      return;
    }

    submitting.current = true;

    setBusy(true);
    setMsg(null);

    cancelTimer();

    try {
      // Wait for pending autosave and persist latest values.
      let didSave = await save(false, true);
      while (didSave && savedRevision.current !== revision.current) didSave = await save(false, true);

      if (!didSave) return;

      const result = await submitPassAction(
        passId,
        docRef.current,
      );

      if (result.ok) {
        docRef.current = result.data.docVersion;
        savedRevision.current = revision.current;
        completed.current = true;
        publishPortalChange();

        setSubmitted(true);

        setMsg({
          tone: "ok",
          text: result.message ?? "Submitted for approval.",
        });

        router.refresh();
      } else {
        if (result.code === "conflict") { conflict.current = true; setHasConflict(true); }
        clearErrors();

        for (const field of result.fieldErrors ?? []) {
          setError(field.path as never, {
            message: field.message,
          });
        }

        setMsg({
          tone: "bad",
          text: result.code === "conflict" ? RECORD_CONFLICT_MESSAGE : result.error,
          list: result.fieldErrors?.map(
            (field) => field.message,
          ),
        });
      }
    } catch {
      setMsg({
        tone: "bad",
        text: REQUEST_UNCERTAIN_MESSAGE,
      });
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <form
      noValidate
      aria-busy={busy || status === "saving"}
      data-sync-dirty={hasConflict || status === "dirty" || status === "error"}
      className="min-w-0 space-y-5 sm:space-y-6"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <fieldset
        disabled={locked}
        className="min-w-0 space-y-5 sm:space-y-6"
      >
        {/* Removal reason */}
        {type === "temporary_removal" ? (
          <section className="space-y-3 rounded-[3px] border border-line bg-white p-4">
            <h3 className={sectionTitleClass}>
              <ClipboardList
                className="size-4 shrink-0 text-steel"
                aria-hidden="true"
              />

              Removal Details
            </h3>

            <Field
              label="Reason for Removal"
              htmlFor="reason"
              required
              error={err("reason")}
            >
              <Textarea
                id="reason"
                rows={3}
                placeholder="Explain why these materials are being removed"
                aria-invalid={!!err("reason")}
                {...register("reason")}
              />
            </Field>
          </section>
        ) : null}

        {/* ======================================
            MATERIAL ITEMS
            ====================================== */}

        <section className="min-w-0 overflow-hidden rounded-[3px] border border-line bg-white">

          {/* Section header */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3.5">
            <div className="min-w-0">
              <h3 className={sectionTitleClass}>
                <Package
                  className="size-4 shrink-0 text-steel"
                  aria-hidden="true"
                />

                Material Items

                <Badge tone="neutral">
                  {fields.length}
                </Badge>
              </h3>

              <p className="mt-1 text-xs leading-relaxed text-steel">
                List all materials covered by this pass.
              </p>
            </div>

            {!locked ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  append({ ...EMPTY })
                }
                className="gap-1.5"
              >
                <Plus
                  className="size-4"
                  aria-hidden="true"
                />

                Add Item
              </Button>
            ) : null}
          </div>

          {/* Item validation */}
          {err("items") ? (
            <div className="border-b border-bad/15 bg-bad-soft px-4 py-2.5 text-xs font-medium text-bad">
              {err("items")}
            </div>
          ) : null}

          {/* Responsive material table */}
          {fields.length ? (
            <Table
              aria-label="Material items"
              className="min-w-[860px]"
            >
              <thead>
                <tr>
                  <Th className="w-10 text-center">
                    #
                  </Th>

                  <Th className="min-w-[200px]">
                    Description
                  </Th>

                  <Th className="w-24">
                    Qty
                  </Th>

                  <Th className="w-24">
                    Unit
                  </Th>

                  <Th className="min-w-[140px]">
                    Serial Number
                  </Th>

                  <Th className="min-w-[160px]">
                    Remarks
                  </Th>

                  {!locked ? (
                    <Th className="w-14 text-center">
                      <span className="sr-only">
                        Remove Item
                      </span>
                    </Th>
                  ) : null}
                </tr>
              </thead>

              <tbody>
                {fields.map((field, index) => (
                  <tr
                    key={field.id}
                    className="transition-colors duration-150 hover:bg-mist/30 [&:last-child>td]:border-b-0"
                  >
                    <Td className="tabular text-center align-middle text-xs text-steel">
                      {index + 1}
                    </Td>

                    <Td className="align-middle">
                      <Input
                        aria-label={`Item ${index + 1} description`}
                        aria-invalid={
                          !!err(
                            `items.${index}.description`,
                          )
                        }
                        placeholder="Item description"
                        className={itemInputClass}
                        {...register(
                          `items.${index}.description` as const,
                        )}
                      />
                    </Td>

                    <Td className="align-middle">
                      <Input
                        aria-label={`Item ${index + 1} quantity`}
                        aria-invalid={
                          !!err(`items.${index}.qty`)
                        }
                        inputMode="decimal"
                        placeholder="0"
                        className={cn(
                          itemInputClass,
                          "tabular",
                        )}
                        {...register(
                          `items.${index}.qty` as const,
                        )}
                      />
                    </Td>

                    <Td className="align-middle">
                      <Input
                        aria-label={`Item ${index + 1} unit`}
                        aria-invalid={
                          !!err(`items.${index}.unit`)
                        }
                        placeholder="pcs"
                        className={itemInputClass}
                        {...register(
                          `items.${index}.unit` as const,
                        )}
                      />
                    </Td>

                    <Td className="align-middle">
                      <Input
                        aria-label={`Item ${index + 1} serial number`}
                        placeholder="Optional"
                        className={itemInputClass}
                        {...register(
                          `items.${index}.serial` as const,
                        )}
                      />
                    </Td>

                    <Td className="align-middle">
                      <Input
                        aria-label={`Item ${index + 1} remarks`}
                        placeholder="Optional"
                        className={itemInputClass}
                        {...register(
                          `items.${index}.remarks` as const,
                        )}
                      />
                    </Td>

                    {!locked ? (
                      <Td className="text-center align-middle">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove item ${index + 1}`}
                          onClick={() =>
                            remove(index)
                          }
                          className="size-9 text-steel hover:bg-bad-soft hover:text-bad"
                        >
                          <Trash2
                            className="size-4"
                            aria-hidden="true"
                          />
                        </Button>
                      </Td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : (
            <div className="px-4 py-7 text-center">
              <Package
                className="mx-auto mb-2 size-6 text-steel"
                aria-hidden="true"
              />

              <p className="text-sm font-medium">
                No material items
              </p>

              {!locked ? (
                <p className="mt-1 text-xs text-steel">
                  Select Add Item to enter materials.
                </p>
              ) : null}
            </div>
          )}

          {!locked && fields.length ? (
            <div className="flex justify-between gap-3 border-t border-line bg-mist/30 px-4 py-2.5">
              <p className="text-xs leading-relaxed text-steel">
                {fields.length}{" "}
                {fields.length === 1 ? "item" : "items"}
              </p>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() =>
                  append({ ...EMPTY })
                }
                className="h-7 gap-1.5 px-2 text-xs"
              >
                <Plus
                  className="size-3.5"
                  aria-hidden="true"
                />

                Add Another
              </Button>
            </div>
          ) : null}
        </section>

        {/* ======================================
            TRANSPORT DETAILS
            ====================================== */}

        <section className="min-w-0 rounded-[3px] border border-line bg-white">

          <div className="border-b border-line px-4 py-3.5">
            <h3 className={sectionTitleClass}>
              <Truck
                className="size-4 shrink-0 text-steel"
                aria-hidden="true"
              />

              Transport Details
            </h3>

            <p className="mt-1 text-xs leading-relaxed text-steel">
              Enter information for this vehicle or trip only. Other vehicles must have separate passes.
            </p>
          </div>

          <div className="grid min-w-0 gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3">
            <Field label="Vehicle Type" htmlFor="vehicleType" error={err("vehicleType")}>
              <Select id="vehicleType" {...register("vehicleType")}>
                <option value="">Select vehicle type</option>
                <option value="Truck">Truck</option>
                <option value="Car">Car</option>
                <option value="Van">Van</option>
                <option value="Tempo / Pickup">Tempo / Pickup</option>
                <option value="Other">Other</option>
              </Select>
            </Field>
            <Field
              label="Vehicle Number"
              htmlFor="veh"
              error={err("vehicleNumber")}
            >
              <Input
                id="veh"
                placeholder="OD 02 AB 1234"
                className="uppercase"
                {...register("vehicleNumber")}
              />
            </Field>

            <Field
              label="Driver Name"
              htmlFor="drv"
              error={err("driverName")}
            >
              <Input
                id="drv"
                placeholder="Enter driver name"
                {...register("driverName")}
              />
            </Field>

            <Field
              label="Driver Mobile"
              htmlFor="drvp"
              error={err("driverPhone")}
              className="sm:col-span-2 xl:col-span-1"
            >
              <Input
                id="drvp"
                type="tel"
                autoComplete="tel"
                placeholder="Enter mobile number"
                aria-invalid={!!err("driverPhone")}
                {...register("driverPhone")}
              />
            </Field>
          </div>
        </section>
      </fieldset>

      {/* Exit pass differences */}
      {type === "exit" && entryItems ? (
        <ExitWarnings
          control={control}
          entryItems={entryItems}
          otherExitItems={otherExitItems}
        />
      ) : null}

      {/* Draft save error */}
      {saveError && !readOnly ? (
        <Alert
          tone={saveError.tone}
          title={saveError.text}
        />
      ) : null}

      {hasConflict ? <Button type="button" variant="outline" onClick={loadLatest} disabled={busy}>Load latest version</Button> : null}

      {/* Submission response */}
      {msg ? (
        <Alert tone={msg.tone} title={msg.text}>
          {msg.list?.length ? (
            <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-relaxed">
              {[...new Set(msg.list)]
                .slice(0, 8)
                .map((message) => (
                  <li key={message}>
                    {message}
                  </li>
                ))}
            </ul>
          ) : null}
        </Alert>
      ) : null}

      {/* ========================================
          SAVE AND SUBMIT ACTIONS
          ======================================== */}

      {!readOnly && !submitted ? (
        <div className="flex min-w-0 flex-col gap-3 rounded-[3px] border border-line bg-mist/40 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">

          <DraftStatus
            status={status}
            saved={saved}
          />

          <div className="grid min-w-0 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <Button
              type="button"
              variant="outline"
              disabled={
                busy ||
                status === "saving" ||
                status === "saved" ||
                hasConflict
              }
              onClick={() => void saveDraft()}
              className="h-auto min-h-10 w-full whitespace-normal px-3 py-2 text-xs sm:w-auto"
            >
              <Save
                className="size-4 shrink-0"
                aria-hidden="true"
              />

              Save Draft
            </Button>

            <Button
              type="submit"
              disabled={
                busy || hasConflict
              }
              aria-busy={busy}
              className="h-auto min-h-10 w-full whitespace-normal px-4 py-2.5 text-sm leading-snug sm:w-auto"
            >
              {busy ? (
                <LoaderCircle
                  className="size-4 shrink-0 motion-safe:animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <Send
                  className="size-4 shrink-0"
                  aria-hidden="true"
                />
              )}

              {busy
                ? "Submitting…"
                : version > 0
                  ? `Submit Version ${version + 1}`
                  : "Submit for Approval"}
            </Button>
          </div>
        </div>
      ) : null}
    </form>
  );
}
