
"use client";

import {
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";

import { useRouter } from "next/navigation";

import {
  FileSpreadsheet,
  ClipboardList,
  Download,
  CheckCircle2,
  AlertCircle,
  Users,
  Mail,
  LoaderCircle,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  FileCheck,
} from "lucide-react";

import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Field,
  Input,
  Table,
  Td,
  Textarea,
  Th,
} from "@/components/ui";

import {
  commitImportAction,
  previewImportAction,
} from "@/app/actions/admin";

import type {
  PreviewRow,
} from "@/server/services/accounts";

import {
  SCHEME_LABELS,
  type Scheme,
} from "@/lib/constants";

import { cn } from "@/lib/utils";

const PAGE_SIZE = 50;

const MAX_FILE_SIZE = 5 * 1024 * 1024;

type Operation = "preview" | "commit" | null;

interface ImportResult {
  created: {
    rowNumber: number;
    email: string;
  }[];

  failed: {
    rowNumber: number;
    email: string;
    error: string;
  }[];
}

const sectionTitleClass =
  "flex min-w-0 items-center gap-2.5 text-sm font-semibold leading-snug text-ink";

export function ImportPanel() {
  const router = useRouter();

  const busyRef = useRef(false);

  const [rows, setRows] =
    useState<PreviewRow[] | null>(null);

  const [error, setError] =
    useState<string | null>(null);

  const [operation, setOperation] =
    useState<Operation>(null);

  const [sendInvite, setSendInvite] =
    useState(true);

  const [result, setResult] =
    useState<ImportResult | null>(null);

  const [page, setPage] = useState(1);

  const busy = operation !== null;

  // Calculate import statistics only when rows change.
  const summary = useMemo(() => {
    const validRows: PreviewRow[] = [];

    let warningCount = 0;

    for (const row of rows ?? []) {
      if (!row.errors.length) {
        validRows.push(row);
      }

      if (row.warnings.length) {
        warningCount += 1;
      }
    }

    return {
      validRows,
      total: rows?.length ?? 0,
      valid: validRows.length,
      invalid: (rows?.length ?? 0) - validRows.length,
      warnings: warningCount,
    };
  }, [rows]);

  const totalPages = Math.max(
    1,
    Math.ceil(summary.total / PAGE_SIZE),
  );

  const currentPage = Math.min(
    page,
    totalPages,
  );

  const start = (currentPage - 1) * PAGE_SIZE;

  const visibleRows =
    rows?.slice(start, start + PAGE_SIZE) ?? [];

  function invalidatePreview() {
    setRows(null);
    setError(null);
    setResult(null);
    setPage(1);
  }

  // ============================================
  // VALIDATE AND PREVIEW
  // ============================================

  async function preview(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (busyRef.current) return;

    const data = new FormData(event.currentTarget);

    const text = String(
      data.get("text") ?? "",
    ).trim();

    const file = data.get("file");

    const hasFile =
      file instanceof File && file.size > 0;

    setError(null);
    setRows(null);
    setResult(null);
    setPage(1);

    if (!text && !hasFile) {
      setError(
        "Paste an exhibitor list or select an Excel file.",
      );
      return;
    }

    if (
      hasFile &&
      file.size > MAX_FILE_SIZE
    ) {
      setError(
        "The Excel file must not exceed 5 MB.",
      );
      return;
    }

    if (
      hasFile &&
      !file.name.toLowerCase().endsWith(".xlsx")
    ) {
      setError(
        "Please select a valid XLSX file.",
      );
      return;
    }

    busyRef.current = true;
    setOperation("preview");

    try {
      const response =
        await previewImportAction(data);

      if (response.ok) {
        setRows(response.rows);
      } else {
        setError(response.error);
      }
    } catch {
      setError(
        "Unable to validate the import. Please check your connection and try again.",
      );
    } finally {
      busyRef.current = false;
      setOperation(null);
    }
  }

  // ============================================
  // CREATE VALID ACCOUNTS
  // ============================================

  async function commit() {
    if (
      busyRef.current ||
      !rows ||
      !summary.valid
    ) {
      return;
    }

    const validRows = summary.validRows;

    const confirmed = window.confirm(
      `Create ${validRows.length} exhibitor account(s)${
        sendInvite
          ? " and send invitations"
          : ""
      }? Rows with errors are skipped.`,
    );

    if (!confirmed) return;

    busyRef.current = true;

    setOperation("commit");
    setError(null);
    setResult(null);

    try {
      const response = await commitImportAction(
        validRows,
        sendInvite,
      );

      if (response.ok) {
        setResult(response.data);
        setRows(null);
        setPage(1);

        router.refresh();
      } else {
        setError(response.error);
      }
    } catch {
      // Avoid retrying an uncertain import without
      // first checking whether accounts were created.
      setRows(null);

      setError(
        "The import could not be confirmed. Check the exhibitor list before validating or importing these accounts again.",
      );
    } finally {
      busyRef.current = false;
      setOperation(null);
    }
  }

  return (
    <div
      className="min-w-0 space-y-5"
      aria-busy={busy}
    >
      {/* ======================================
          STEP 01 — IMPORT DATA
          ====================================== */}

      <section className="min-w-0 rounded-[3px] border border-line bg-white">

        <div className="flex min-w-0 items-start gap-3 border-b border-line px-4 py-3.5">

          <div className="flex size-8 shrink-0 items-center justify-center rounded-[3px] bg-hazard text-xs font-bold text-ink">
            01
          </div>

          <div className="min-w-0">
            <h3 className={sectionTitleClass}>
              Import Exhibitor Data
            </h3>

            <p className="mt-1 text-xs leading-relaxed text-steel">
              Paste account details or upload an
              Excel spreadsheet.
            </p>
          </div>
        </div>

        <form
          onSubmit={preview}
          onChange={invalidatePreview}
          className="min-w-0"
        >
          <fieldset
            disabled={busy}
            className="min-w-0 space-y-4 p-4"
          >
            {/* Paste list */}
            <Field
              label="Paste Exhibitor List"
              htmlFor="import-text"
              hint="One exhibitor per line. Use comma or tab-separated values. Only email is required."
            >
              <Textarea
                id="import-text"
                name="text"
                rows={5}
                spellCheck={false}
                placeholder={
                  "ops@acme-mining.example.com, Acme Mining Pvt Ltd, A12, H1, 9, Indoor Shell\nsales@beta.example.com, Beta Equipment Ltd"
                }
                className="min-h-28 font-mono text-xs leading-relaxed sm:text-sm"
              />
            </Field>

            {/* Expected column order */}
            <div className="rounded-[3px] border border-line bg-mist/40 px-3 py-2.5">
              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-steel">
                Column Order
              </p>

              <div className="flex flex-wrap gap-1.5">
                {[
                  "Email",
                  "Company Name",
                  "Stall",
                  "Hall",
                  "Area (m²)",
                  "Scheme",
                ].map((column) => (
                  <span
                    key={column}
                    className="rounded-[2px] border border-line bg-white px-2 py-1 text-[10px] font-medium leading-snug text-ink-2"
                  >
                    {column}
                  </span>
                ))}
              </div>
            </div>

            {/* OR divider */}
            <div className="flex items-center gap-3">
              <span
                className="h-px flex-1 bg-line"
                aria-hidden="true"
              />

              <span className="text-[10px] font-semibold uppercase tracking-wide text-steel">
                Or upload a file
              </span>

              <span
                className="h-px flex-1 bg-line"
                aria-hidden="true"
              />
            </div>

            {/* Excel upload */}
            <div className="min-w-0 rounded-[3px] border border-dashed border-line bg-mist/30 p-3.5">

              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-[3px] bg-ok-soft">
                    <FileSpreadsheet
                      className="size-[18px] text-ok"
                      aria-hidden="true"
                    />
                  </div>

                  <div className="min-w-0">
                    <p className="text-xs font-semibold">
                      Excel Spreadsheet
                    </p>

                    <p className="mt-1 text-[10px] text-steel">
                      XLSX · Maximum 5 MB
                    </p>
                  </div>
                </div>

                <a
                  href="/api/import-template"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink underline decoration-ink/30 underline-offset-4 hover:decoration-hazard"
                >
                  <Download
                    className="size-3.5 shrink-0"
                    aria-hidden="true"
                  />

                  Download Template
                </a>
              </div>

              <Field
                label="Select Excel File"
                htmlFor="import-file"
                hint="The first worksheet must contain a header row."
              >
                <Input
                  id="import-file"
                  name="file"
                  type="file"
                  accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  className="h-auto min-h-10 bg-white py-2 text-xs file:mr-3 file:cursor-pointer file:border-0 file:bg-transparent file:text-xs file:font-semibold"
                />
              </Field>
            </div>

            {/* Validate button */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
              <p className="text-xs leading-relaxed text-steel">
                No accounts are created during validation.
              </p>

              <Button
                type="submit"
                variant="dark"
                disabled={busy}
                className="h-auto min-h-10 w-full gap-2 whitespace-normal px-3.5 py-2 text-xs leading-snug sm:w-auto"
              >
                {operation === "preview" ? (
                  <LoaderCircle
                    className="size-4 shrink-0 motion-safe:animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <FileCheck
                    className="size-4 shrink-0"
                    aria-hidden="true"
                  />
                )}

                {operation === "preview"
                  ? "Validating…"
                  : "Validate and Preview"}
              </Button>
            </div>
          </fieldset>
        </form>
      </section>

      {/* Request error */}
      {error ? (
        <Alert tone="bad">
          <div className="flex min-w-0 items-start gap-2">
            <AlertCircle
              className="mt-0.5 size-4 shrink-0"
              aria-hidden="true"
            />

            <p className="min-w-0 break-words text-sm leading-relaxed">
              {error}
            </p>
          </div>
        </Alert>
      ) : null}

      {/* ======================================
          IMPORT RESULT
          ====================================== */}

      {result ? (
        <Alert
          tone={
            result.failed.length
              ? "warn"
              : "ok"
          }
          title={`${result.created.length} created, ${result.failed.length} skipped`}
        >
          {result.failed.length ? (
            <div className="mt-2 space-y-2">
              <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed">
                {result.failed
                  .slice(0, 20)
                  .map((failure) => (
                    <li
                      key={failure.rowNumber}
                      className="break-words"
                    >
                      Row {failure.rowNumber} ·{" "}
                      {failure.email}:{" "}
                      {failure.error}
                    </li>
                  ))}
              </ul>

              {result.failed.length > 20 ? (
                <p className="text-xs">
                  Showing the first 20 of{" "}
                  {result.failed.length} failed rows.
                </p>
              ) : null}
            </div>
          ) : (
            <p className="mt-1 text-xs">
              Import completed successfully.
            </p>
          )}
        </Alert>
      ) : null}

      {/* ======================================
          STEP 02 — REVIEW AND CREATE
          ====================================== */}

      {rows !== null ? (
        <section className="min-w-0 overflow-hidden rounded-[3px] border border-line bg-white">

          {/* Preview header */}
          <div className="flex min-w-0 items-start gap-3 border-b border-line px-4 py-3.5">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-[3px] bg-hazard text-xs font-bold text-ink">
              02
            </div>

            <div className="min-w-0">
              <h3 className={sectionTitleClass}>
                Review and Create Accounts
              </h3>

              <p className="mt-1 text-xs leading-relaxed text-steel">
                Review the validation results.
                Rows with errors will be skipped.
              </p>
            </div>
          </div>

          {/* Validation summary */}
          <div className="grid grid-cols-2 gap-2.5 p-4 xl:grid-cols-4">
            {[
              {
                label: "Total Rows",
                value: summary.total,
                color: "text-ink",
                bg: "bg-mist/40",
              },
              {
                label: "Valid",
                value: summary.valid,
                color: "text-ok",
                bg: "bg-ok-soft/50",
              },
              {
                label: "With Errors",
                value: summary.invalid,
                color: "text-bad",
                bg: "bg-bad-soft/50",
              },
              {
                label: "With Warnings",
                value: summary.warnings,
                color: "text-warn",
                bg: "bg-hazard-soft/50",
              },
            ].map((stat) => (
              <div
                key={stat.label}
                className={cn(
                  "min-w-0 rounded-[3px] border border-line p-3",
                  stat.bg,
                )}
              >
                <p className="text-[10px] font-semibold uppercase leading-snug tracking-wide text-steel">
                  {stat.label}
                </p>

                <p
                  className={cn(
                    "tabular mt-2 text-2xl font-bold leading-none",
                    stat.color,
                  )}
                >
                  {stat.value}
                </p>
              </div>
            ))}
          </div>

          {/* Preview table */}
          {visibleRows.length ? (
            <Table
              className="min-w-[780px]"
              aria-label="Exhibitor import preview"
            >
              <thead>
                <tr>
                  <Th className="w-14">
                    Row
                  </Th>

                  <Th className="min-w-[200px]">
                    Email
                  </Th>

                  <Th className="min-w-[170px]">
                    Company
                  </Th>

                  <Th className="min-w-[160px]">
                    Stall
                  </Th>

                  <Th className="min-w-[180px]">
                    Validation
                  </Th>
                </tr>
              </thead>

              <tbody>
                {visibleRows.map((row) => (
                  <tr
                    key={row.rowNumber}
                    className={cn(
                      "transition-colors duration-150",
                      row.errors.length
                        ? "bg-bad-soft/40"
                        : "hover:bg-mist/30",
                    )}
                  >
                    <Td className="tabular text-xs text-steel">
                      {row.rowNumber}
                    </Td>

                    <Td className="max-w-[240px]">
                      <p className="break-all text-xs font-medium">
                        {row.email || "—"}
                      </p>
                    </Td>

                    <Td className="max-w-[220px]">
                      {row.companyName ? (
                        <p className="break-words text-xs font-semibold">
                          {row.companyName}
                        </p>
                      ) : (
                        <span className="text-xs text-steel">
                          Exhibitor will enter
                        </span>
                      )}
                    </Td>

                    <Td>
                      {row.stallNumber ? (
                        <div className="space-y-1 text-xs">
                          <p className="font-semibold">
                            {row.hall}/{row.stallNumber}
                          </p>

                          <p className="tabular text-steel">
                            {row.areaSqm} m²
                          </p>

                          <p className="text-steel">
                            {row.scheme
                              ? SCHEME_LABELS[
                                  row.scheme as Scheme
                                ]
                              : ""}
                          </p>
                        </div>
                      ) : (
                        <span className="text-steel">
                          —
                        </span>
                      )}
                    </Td>

                    <Td className="max-w-[240px]">
                      {row.errors.length ? (
                        <div className="space-y-2">
                          <Badge tone="bad">
                            Invalid
                          </Badge>

                          <ul className="list-disc space-y-1 pl-3 text-[11px] leading-relaxed text-bad">
                            {row.errors.map(
                              (message, index) => (
                                <li
                                  key={index}
                                  className="break-words"
                                >
                                  {message}
                                </li>
                              ),
                            )}
                          </ul>
                        </div>
                      ) : (
                        <Badge tone="ok">
                          <CheckCircle2
                            className="size-3 shrink-0"
                            aria-hidden="true"
                          />

                          Valid
                        </Badge>
                      )}

                      {row.warnings.length ? (
                        <div className="mt-2 space-y-1">
                          {row.warnings.map(
                            (warning, index) => (
                              <p
                                key={index}
                                className="break-words text-[11px] leading-relaxed text-warn"
                              >
                                {warning}
                              </p>
                            ),
                          )}
                        </div>
                      ) : null}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : (
            <div className="border-y border-line px-4 py-6 text-center">
              <ClipboardList
                className="mx-auto mb-2 size-6 text-steel"
                aria-hidden="true"
              />

              <p className="text-sm font-semibold">
                No rows found
              </p>
            </div>
          )}

          {/* Preview pagination */}
          {summary.total > PAGE_SIZE ? (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3">
              <p className="tabular text-xs text-steel">
                Showing {start + 1}–
                {Math.min(
                  start + PAGE_SIZE,
                  summary.total,
                )}{" "}
                of {summary.total}
              </p>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  disabled={
                    busy || currentPage <= 1
                  }
                  onClick={() =>
                    setPage(currentPage - 1)
                  }
                  aria-label="Previous preview page"
                  className="size-8"
                >
                  <ChevronLeft
                    className="size-4"
                    aria-hidden="true"
                  />
                </Button>

                <span className="tabular text-xs font-medium">
                  {currentPage} / {totalPages}
                </span>

                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  disabled={
                    busy ||
                    currentPage >= totalPages
                  }
                  onClick={() =>
                    setPage(currentPage + 1)
                  }
                  aria-label="Next preview page"
                  className="size-8"
                >
                  <ChevronRight
                    className="size-4"
                    aria-hidden="true"
                  />
                </Button>
              </div>
            </div>
          ) : null}

          {/* Invitation preference */}
          <div className="space-y-4 border-t border-line p-4">
            <div className="rounded-[3px] border border-line bg-mist/40 p-3.5">

              <div className="mb-3 flex items-center gap-2">
                <Mail
                  className="size-4 shrink-0 text-steel"
                  aria-hidden="true"
                />

                <p className="text-xs font-semibold">
                  Account Invitations
                </p>
              </div>

              <Checkbox
                id="send-invite"
                label="Send Invitation Emails"
                checked={sendInvite}
                disabled={busy}
                onChange={(event) =>
                  setSendInvite(
                    event.target.checked,
                  )
                }
              />

              <p className="mt-2 text-[11px] leading-relaxed text-steel">
                Send invitations to successfully
                created exhibitor accounts.
              </p>
            </div>

            {/* Commit controls */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs leading-relaxed text-steel">
                <strong className="tabular text-ink">
                  {summary.valid}
                </strong>{" "}
                valid accounts ready to create.
                No accounts have been created yet.
              </p>

              <Button
                type="button"
                disabled={
                  busy || summary.valid === 0
                }
                onClick={() => void commit()}
                className="h-auto min-h-11 w-full gap-2 whitespace-normal px-4 py-2.5 text-sm leading-snug sm:w-auto"
              >
                {operation === "commit" ? (
                  <LoaderCircle
                    className="size-4 shrink-0 motion-safe:animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Users
                    className="size-4 shrink-0"
                    aria-hidden="true"
                  />
                )}

                {operation === "commit"
                  ? "Creating Accounts…"
                  : `Create ${summary.valid} ${
                      summary.valid === 1
                        ? "Account"
                        : "Accounts"
                    }`}

                {operation !== "commit" ? (
                  <ArrowRight
                    className="size-4 shrink-0"
                    aria-hidden="true"
                  />
                ) : null}
              </Button>
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
