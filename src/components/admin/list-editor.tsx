"use client";

import {
  memo,
  startTransition,
  useActionState,
  useCallback,
  useId,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";

import {
  ChevronDown,
  ChevronUp,
  Plus,
  Trash2,
  Save,
  ListChecks,
  GripVertical,
  LockKeyhole,
  LoaderCircle,
} from "lucide-react";

import {
  Badge,
  Button,
  Input,
  Select,
  Textarea,
} from "@/components/ui";

import {
  FormMessage,
  SubmitButton,
  type FormState,
} from "@/components/form-bits";

import { cn } from "@/lib/utils";

// ==============================================
// TYPES
// ==============================================

export interface ListField {
  key: string;
  label: string;

  type:
    | "text"
    | "textarea"
    | "checkbox"
    | "select"
    | "datetime";

  options?: {
    value: string;
    label: string;
  }[];

  wide?: boolean;
}

type Item = Record<
  string,
  string | boolean | null
>;

interface EditorItem {
  id: number;
  values: Item;
}

interface ListEditorProps {
  fields: ListField[];
  initial: Item[];

  action: (
    prev: FormState,
    fd: FormData,
  ) => Promise<FormState>;

  disabled?: boolean;
  addLabel: string;
  emptyItem: Item;
}

interface EditorRowProps {
  item: EditorItem;
  index: number;
  total: number;
  fields: ListField[];
  prefix: string;
  disabled: boolean;

  onChange: (
    id: number,
    key: string,
    value: string | boolean,
  ) => void;

  onMove: (
    id: number,
    direction: -1 | 1,
  ) => void;

  onRemove: (id: number) => void;
}

// ==============================================
// STYLING
// ==============================================

const reorderButtonClass =
  "size-8 shrink-0 rounded-[3px] border border-line bg-white text-steel hover:border-steel/50 hover:bg-mist hover:text-ink disabled:opacity-35";

const inputClass =
  "h-11 min-w-0 text-base sm:h-10 sm:text-sm";

// ==============================================
// MEMOIZED EDITOR ROW
// ==============================================

const EditorRow = memo(function EditorRow({
  item,
  index,
  total,
  fields,
  prefix,
  disabled,
  onChange,
  onMove,
  onRemove,
}: EditorRowProps) {
  return (
    <section className="min-w-0 overflow-hidden rounded-[3px] border border-line bg-white">

      {/* Item header */}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-line bg-mist/40 px-3 py-2.5 sm:px-4">

        <div className="flex min-w-0 items-center gap-2">
          <GripVertical
            className="size-4 shrink-0 text-steel/70"
            aria-hidden="true"
          />

          <span className="tabular inline-flex min-h-6 min-w-7 shrink-0 items-center justify-center rounded-[3px] border border-line bg-white px-1.5 text-[11px] font-semibold text-ink-2">
            {String(index + 1).padStart(2, "0")}
          </span>

          <span className="text-xs font-semibold text-ink">
            Item {index + 1}
          </span>
        </div>

        {/* Reorder and remove actions */}
        {!disabled ? (
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={index === 0}
              onClick={() =>
                onMove(item.id, -1)
              }
              aria-label={`Move item ${index + 1} up`}
              title="Move Up"
              className={reorderButtonClass}
            >
              <ChevronUp
                className="size-4"
                aria-hidden="true"
              />
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={index === total - 1}
              onClick={() =>
                onMove(item.id, 1)
              }
              aria-label={`Move item ${index + 1} down`}
              title="Move Down"
              className={reorderButtonClass}
            >
              <ChevronDown
                className="size-4"
                aria-hidden="true"
              />
            </Button>

            <span
              className="mx-0.5 h-5 w-px bg-line"
              aria-hidden="true"
            />

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() =>
                onRemove(item.id)
              }
              aria-label={`Remove item ${index + 1}`}
              className="h-8 gap-1.5 rounded-[3px] px-2 text-xs text-bad hover:bg-bad-soft hover:text-bad"
            >
              <Trash2
                className="size-3.5 shrink-0"
                aria-hidden="true"
              />

              Remove
            </Button>
          </div>
        ) : null}
      </div>

      {/* Item fields */}
      <div className="grid min-w-0 items-start gap-3.5 p-3 sm:grid-cols-2 sm:p-4 2xl:grid-cols-4">
        {fields.map((field) => {
          const id =
            `${prefix}-${item.id}-${field.key}`;

          const value =
            item.values[field.key];

          const wide =
            field.wide ||
            field.type === "textarea";

          return (
            <div
              key={field.key}
              className={cn(
                "min-w-0 space-y-1.5",
                wide &&
                  "sm:col-span-2 2xl:col-span-4",
              )}
            >
              {/* Checkbox field */}
              {field.type === "checkbox" ? (
                <label
                  htmlFor={id}
                  className={cn(
                    "flex min-h-10 min-w-0 items-center gap-2.5",
                    "rounded-[3px] border border-line bg-mist/30",
                    "px-3 py-2.5 text-xs font-medium leading-relaxed",
                    disabled
                      ? "cursor-default"
                      : "cursor-pointer transition-colors duration-150 hover:border-steel/50",
                  )}
                >
                  <input
                    id={id}
                    type="checkbox"
                    checked={!!value}
                    onChange={(event) =>
                      onChange(
                        item.id,
                        field.key,
                        event.target.checked,
                      )
                    }
                    className="size-4 shrink-0 accent-ink"
                  />

                  <span className="min-w-0 break-words">
                    {field.label}
                  </span>
                </label>
              ) : (
                <>
                  {/* Field label */}
                  <label
                    htmlFor={id}
                    className="block text-xs font-semibold leading-snug text-ink-2"
                  >
                    {field.label}
                  </label>

                  {/* Long text */}
                  {field.type === "textarea" ? (
                    <Textarea
                      id={id}
                      rows={3}
                      value={String(value ?? "")}
                      onChange={(event) =>
                        onChange(
                          item.id,
                          field.key,
                          event.target.value,
                        )
                      }
                      className="min-h-24 text-base leading-relaxed sm:text-sm"
                    />
                  ) : field.type === "select" ? (
                    <Select
                      id={id}
                      value={String(value ?? "")}
                      onChange={(event) =>
                        onChange(
                          item.id,
                          field.key,
                          event.target.value,
                        )
                      }
                      className={inputClass}
                    >
                      {!field.options?.some((option) => option.value === String(value ?? "")) ? (
                        <option value={String(value ?? "")} disabled>
                          Select a valid category
                        </option>
                      ) : null}
                      {field.options?.map(
                        (option) => (
                          <option
                            key={option.value}
                            value={option.value}
                          >
                            {option.label}
                          </option>
                        ),
                      )}
                    </Select>
                  ) : (
                    <Input
                      id={id}
                      type={
                        field.type === "datetime"
                          ? "datetime-local"
                          : "text"
                      }
                      value={String(value ?? "")}
                      onChange={(event) =>
                        onChange(
                          item.id,
                          field.key,
                          event.target.value,
                        )
                      }
                      className={inputClass}
                    />
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
});

// ==============================================
// LIST EDITOR
// ==============================================

export function ListEditor({
  fields,
  initial,
  action,
  disabled = false,
  addLabel,
  emptyItem,
}: ListEditorProps) {
  const prefix = useId();
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();

  const nextId = useRef(initial.length);

  const [items, setItems] =
    useState<EditorItem[]>(() =>
      initial.map((values, index) => ({
        id: index,
        values: { ...values },
      })),
    );

  // Dispatch manually instead of using a function-valued form action.
  // React's automatic form reset can reset controlled selects/checkboxes.
  type ListActionState = {
    response: FormState;
    submitted: string | null;
  };

  const initialActionState: ListActionState = {
    response: null,
    submitted: null,
  };

  const [result, dispatch, pending] = useActionState<ListActionState, FormData>(
    async (previous, fd): Promise<ListActionState> => {
      const response = await action(previous.response, fd);
      // Fetch fresh server props and the latest configuration version without a page reload.
      // Keep the manual submission path to avoid React resetting controlled fields.
      if (response?.ok) {
        startRefresh(() => router.refresh());
      }
      return { response, submitted: String(fd.get("json") ?? "") };
    },
    initialActionState,
  );
  const state = result.response;



  // Preserve the original server-side JSON structure.
  // Internal React IDs are never included in the payload.
  const payload = useMemo(
    () =>
      JSON.stringify(
        items.map((item) => item.values),
      ),
    [items],
  );

  // A different settings section may revalidate this page. Only replace
  // local edits when the list itself changed and it is safe to do so.
  const serverPayload = JSON.stringify(initial);
  const [seenServer, setSeenServer] = useState(serverPayload);
  const [externalConflict, setExternalConflict] = useState(false);
  if (seenServer !== serverPayload) {
    setSeenServer(serverPayload);
    if (!externalConflict && (payload === seenServer || pending || refreshing ||
        (state?.ok && result.submitted === payload))) {
      setItems(initial.map((values, index) => ({ id: index, values: { ...values } })));
    } else {
      setExternalConflict(true);
    }
  }
  const busy = pending || refreshing;
  const locked = disabled || busy || externalConflict;


  // ============================================
  // UPDATE ITEM FIELD
  // ============================================

  const updateItem = useCallback(
    (
      id: number,
      key: string,
      value: string | boolean,
    ) => {
      if (locked) return;

      setItems((current) =>
        current.map((item) => {
          if (
            item.id !== id ||
            item.values[key] === value
          ) {
            return item;
          }

          return {
            ...item,
            values: {
              ...item.values,
              [key]: value,
            },
          };
        }),
      );
    },
    [locked],
  );

  // ============================================
  // REORDER ITEM
  // ============================================

  const moveItem = useCallback(
    (
      id: number,
      direction: -1 | 1,
    ) => {
      if (locked) return;

      setItems((current) => {
        const index = current.findIndex(
          (item) => item.id === id,
        );

        const target = index + direction;

        if (
          index < 0 ||
          target < 0 ||
          target >= current.length
        ) {
          return current;
        }

        const reordered = [...current];

        [
          reordered[index],
          reordered[target],
        ] = [
          reordered[target],
          reordered[index],
        ];

        return reordered;
      });
    },
    [locked],
  );

  // ============================================
  // REMOVE ITEM
  // ============================================

  const removeItem = useCallback(
    (id: number) => {
      if (locked) return;

      setItems((current) =>
        current.filter(
          (item) => item.id !== id,
        ),
      );
    },
    [locked],
  );

  // ============================================
  // ADD ITEM
  // ============================================

  function addItem() {
    if (locked) return;

    const id = Math.max(nextId.current, ...items.map((item) => item.id + 1));
    nextId.current = id + 1;

    setItems((current) => [
      ...current,
      {
        id,
        values: { ...emptyItem },
      },
    ]);
  }

  return (
    <form
      aria-busy={busy}
      className="min-w-0 space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (locked) return;
        const fd = new FormData();
        fd.set("json", payload);
        startTransition(() => dispatch(fd));
      }}
    >
      {externalConflict ? (
        <div role="alert" className="rounded-[3px] border border-line bg-mist/40 p-3 text-sm">
          This list changed on the server. Reload the saved list before editing again.
          <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => {
            setItems(initial.map((values, index) => ({ id: index, values: { ...values } })));
            setExternalConflict(false);
          }}>Reload saved list (discard local edits)</Button>
        </div>
      ) : null}

      {/* List summary */}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-[3px] border border-line bg-mist/40 px-3.5 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <ListChecks
            className="size-[18px] shrink-0 text-steel"
            aria-hidden="true"
          />

          <div className="min-w-0">
            <p className="text-xs font-semibold leading-snug">
              Configured Items
            </p>

            <p className="mt-1 text-[11px] leading-relaxed text-steel">
              {disabled
                ? "Configuration is read only."
                : "Manage details and display order."}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">
            {items.length}{" "}
            {items.length === 1
              ? "Item"
              : "Items"}
          </Badge>

          {disabled ? (
            <Badge tone="dark">
              <LockKeyhole
                className="size-3"
                aria-hidden="true"
              />

              Read Only
            </Badge>
          ) : null}
        </div>
      </div>

      {/* Editable list */}
      <fieldset
        disabled={locked}
        className="min-w-0 space-y-3"
      >
        {items.length ? (
          items.map((item, index) => (
            <EditorRow
              key={item.id}
              item={item}
              index={index}
              total={items.length}
              fields={fields}
              prefix={prefix}
              disabled={disabled}
              onChange={updateItem}
              onMove={moveItem}
              onRemove={removeItem}
            />
          ))
        ) : (
          <div className="rounded-[3px] border border-dashed border-line bg-mist/30 px-4 py-7 text-center">
            <ListChecks
              className="mx-auto mb-2 size-6 text-steel"
              aria-hidden="true"
            />

            <p className="text-sm font-semibold">
              No items configured
            </p>

            {!disabled ? (
              <p className="mt-1 text-xs leading-relaxed text-steel">
                Select the add button to create
                your first item.
              </p>
            ) : null}
          </div>
        )}

        {/* Add and save actions */}
        {!disabled ? (
          <div className="flex min-w-0 flex-col gap-3 rounded-[3px] border border-line bg-mist/30 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addItem}
              className="h-auto min-h-10 w-full gap-2 whitespace-normal px-3 py-2 text-xs leading-snug sm:w-auto"
            >
              <Plus
                className="size-4 shrink-0"
                aria-hidden="true"
              />

              {addLabel}
            </Button>

            <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
              <p className="text-xs leading-relaxed text-steel">
                Changes apply after saving.
              </p>

              <SubmitButton
                size="sm"
                variant="dark"
                disabled={locked}
                pendingText="Saving…"
                className="h-auto min-h-10 w-full gap-2 whitespace-normal px-4 py-2 text-xs leading-snug sm:w-auto"
              >
                {busy ? (
                  <LoaderCircle className="size-4 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="size-4 shrink-0" aria-hidden="true" />
                )}
                {busy ? "Saving…" : "Save Changes"}
              </SubmitButton>
            </div>
          </div>
        ) : null}
      </fieldset>

      {/* Server response */}
      <FormMessage state={state} />
    </form>
  );
}
