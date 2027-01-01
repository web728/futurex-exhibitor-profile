import type { Metadata } from "next";
import Link from "next/link";

import {
  CheckCircle2,
  XCircle,
  ShieldCheck,
  QrCode,
  Search,
  FileText,
  ArrowRight,
  ScanLine,
  Info,
  RotateCcw,
  Package,
  Building2,
} from "lucide-react";

import { requireAdminPage } from "@/server/session";
import AdminLayout from "@/app/admin/layout";
import { verifyReturnFromParams } from "@/lib/verify-return";
import { verifyPass } from "@/server/services/passes";

import {
  Button,
  Card,
  CardBody,
  CardHeader,
  Field,
  Input,
  KeyValue,
  PageHeader,
  Table,
  Td,
  Th,
  Badge,
  Alert,
  buttonVariants,
} from "@/components/ui";

import {
  PASS_TYPE_LABELS,
  SCHEME_LABELS,
} from "@/lib/constants";

import { formatIST } from "@/lib/dates";
import { cn } from "@/lib/utils";

import type { PassDraft } from "@/lib/schemas";

export const metadata: Metadata = {
  title: "Verify Pass",
  referrer: "no-referrer",
};

export const dynamic = "force-dynamic";

interface VerifyPageProps {
  searchParams: Promise<
    Record<string, string | string[] | undefined>
  >;
}

function getParam(
  value: string | string[] | undefined,
): string {
  return typeof value === "string"
    ? value.trim()
    : "";
}

export default async function VerifyPage({
  searchParams,
}: VerifyPageProps) {
  const sp = await searchParams;
  const actor = await requireAdminPage({ returnTo: verifyReturnFromParams(sp) });

  const passNumber = getParam(sp.n);
  const versionInput = getParam(sp.v);
  const token = getParam(sp.t);

  const hasInput =
    sp.n !== undefined ||
    sp.v !== undefined ||
    sp.t !== undefined;

  const version = Number(versionInput);

  const validInput =
    passNumber.length > 0 &&
    /^\d+$/.test(versionInput) &&
    Number.isSafeInteger(version) &&
    version > 0 &&
    token.length > 0;

  const result =
    hasInput && validInput
      ? await verifyPass(
          actor,
          passNumber,
          version,
          token,
        )
      : null;

  const materials =
    result?.valid && result.pass
      ? (
          (result.pass.submitted as PassDraft | null)
            ?.items ?? []
        )
      : [];

  const actionClass =
    "h-auto min-h-10 max-w-full gap-2 whitespace-normal px-4 py-2.5 text-sm leading-snug";

  return (
    <AdminLayout>
    <div className="min-w-0 space-y-5 sm:space-y-6">

      {/* PAGE HEADER */}

      <PageHeader
        title="Verify Pass"
        description="Verify exhibitor passes, material movement authorization and QR credentials securely."
        actions={
          <Badge tone="dark">
            <ShieldCheck
              className="size-3.5 shrink-0"
              aria-hidden="true"
            />
            Organizer Access Only
          </Badge>
        }
      />

      {/* VERIFICATION RESULT */}

      {result ? (
        <Card
          className={cn(
            "min-w-0 overflow-hidden border-l-4",
            result.valid
              ? "border-l-ok"
              : "border-l-bad",
          )}
        >
          <CardBody>
            <div
              role="status"
              className={cn(
                "flex min-w-0 flex-col gap-4 rounded-[3px] border p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5",
                result.valid
                  ? "border-ok/25 bg-ok-soft"
                  : "border-bad/25 bg-bad-soft",
              )}
            >
              <div className="flex min-w-0 items-start gap-3.5 sm:items-center">

                <div
                  className={cn(
                    "flex size-12 shrink-0 items-center justify-center rounded-[3px] border bg-white sm:size-14",
                    result.valid
                      ? "border-ok/25 text-ok"
                      : "border-bad/25 text-bad",
                  )}
                >
                  {result.valid ? (
                    <CheckCircle2
                      className="size-7 sm:size-8"
                      aria-hidden="true"
                    />
                  ) : (
                    <XCircle
                      className="size-7 sm:size-8"
                      aria-hidden="true"
                    />
                  )}
                </div>

                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-steel">
                    Verification Result
                  </p>

                  <h2
                    className={cn(
                      "font-display mt-1 break-words text-2xl uppercase leading-tight sm:text-3xl",
                      result.valid
                        ? "text-ok"
                        : "text-bad",
                    )}
                  >
                    {result.valid
                      ? "Valid Pass"
                      : "Invalid Pass"}
                  </h2>

                  <p
                    className={cn(
                      "mt-1 break-words text-xs leading-relaxed sm:text-sm",
                      result.valid
                        ? "text-ink-2"
                        : "font-medium text-bad",
                    )}
                  >
                    {result.valid
                      ? "Pass verification completed successfully."
                      : result.reason ||
                        "This pass could not be verified."}
                  </p>
                </div>
              </div>

              <div className="shrink-0">
                <Badge tone={result.valid ? "ok" : "warn"}>
                  {result.valid
                    ? "Verified"
                    : "Verification Failed"}
                </Badge>
              </div>
            </div>

            {/* PASS INFORMATION */}

            {result.pass ? (
              <div className="mt-5 min-w-0 space-y-5">

                <section className="min-w-0">
                  <div className="mb-3 flex items-center gap-2">
                    <FileText
                      className="size-4 shrink-0 text-steel"
                      aria-hidden="true"
                    />

                    <h3 className="text-sm font-bold">
                      Pass Information
                    </h3>
                  </div>

                  <div className="min-w-0 break-words rounded-[3px] border border-line bg-white p-3 sm:p-4">
                    <KeyValue
                      items={[
                        [
                          "Pass Number",
                          result.pass.passNumber,
                        ],
                        [
                          "Pass Type",
                          PASS_TYPE_LABELS[
                            result.pass.type
                          ],
                        ],
                        [
                          "Current Version",
                          String(result.pass.version),
                        ],
                        [
                          "Exhibitor",
                          result.company
                            ? result.company.displayName ||
                              result.company.legalName
                            : "—",
                        ],

                        ...(result.valid && result.stall
                          ? ([
                              [
                                "Stall Number",
                                `${result.stall.hall}/${result.stall.stallNumber}`,
                              ],
                              [
                                "Stall Scheme",
                                SCHEME_LABELS[
                                  result.stall.scheme
                                ],
                              ],
                            ] as [string, string][])
                          : []),

                        ...(result.valid ? ([
                          ["Vehicle Type", result.pass.submitted?.vehicleType || "—"],
                          ["Vehicle Number", result.pass.submitted?.vehicleNumber || "—"],
                          ["Driver", [result.pass.submitted?.driverName, result.pass.submitted?.driverPhone].filter(Boolean).join(" · ") || "—"],
                        ] as [string, string][]) : []),
                        [
                          "Approved At",
                          result.pass.approvedAt
                            ? formatIST(
                                result.pass.approvedAt,
                              )
                            : "—",
                        ],
                        [
                          "Approved By",
                          result.pass.approvedByName ||
                            "—",
                        ],
                      ]}
                    />
                  </div>
                </section>

                {/* VERIFIED MATERIALS */}

                {result.valid && materials.length > 0 ? (
                  <section className="min-w-0">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">

                      <div className="flex items-center gap-2">
                        <Package
                          className="size-4 shrink-0 text-steel"
                          aria-hidden="true"
                        />

                        <h3 className="text-sm font-bold">
                          Authorized Materials
                        </h3>
                      </div>

                      <Badge tone="neutral">
                        {materials.length}{" "}
                        {materials.length === 1
                          ? "Item"
                          : "Items"}
                      </Badge>
                    </div>

                    <div className="min-w-0 overflow-x-auto rounded-[3px] border border-line">
                      <Table
                        aria-label="Authorized materials"
                        className="min-w-[600px]"
                      >
                        <thead>
                          <tr>
                            <Th>#</Th>
                            <Th>Description</Th>
                            <Th>Qty</Th>
                            <Th>Unit</Th>
                            <Th>Serial Number</Th>
                          </tr>
                        </thead>

                        <tbody>
                          {materials.map((item, index) => (
                            <tr
                              key={index}
                              className="hover:bg-mist/40"
                            >
                              <Td>
                                <span className="tabular text-xs text-steel">
                                  {String(
                                    index + 1,
                                  ).padStart(2, "0")}
                                </span>
                              </Td>

                              <Td>
                                <span className="block min-w-32 whitespace-normal break-words font-medium">
                                  {item.description}
                                </span>
                              </Td>

                              <Td>
                                <span className="tabular font-semibold">
                                  {item.qty}
                                </span>
                              </Td>

                              <Td>{item.unit}</Td>

                              <Td>
                                <span className="break-all">
                                  {item.serial || "—"}
                                </span>
                              </Td>
                            </tr>
                          ))}
                        </tbody>
                      </Table>
                    </div>
                  </section>
                ) : null}

                {/* RESULT ACTIONS */}

                <div className="flex min-w-0 flex-col gap-2.5 border-t border-line pt-4 sm:flex-row sm:flex-wrap">

                  <Link
                    href={`/admin/passes/${result.pass._id}`}
                    className={cn(
                      buttonVariants({
                        variant: "dark",
                      }),
                      actionClass,
                      "w-full sm:w-auto",
                    )}
                  >
                    <FileText
                      className="size-4 shrink-0"
                      aria-hidden="true"
                    />

                    Open Pass Record

                    <ArrowRight
                      className="size-4 shrink-0"
                      aria-hidden="true"
                    />
                  </Link>

                  <Link
                    href="/admin/verify"
                    className={cn(
                      buttonVariants({
                        variant: "outline",
                      }),
                      actionClass,
                      "w-full sm:w-auto",
                    )}
                  >
                    <RotateCcw
                      className="size-4 shrink-0"
                      aria-hidden="true"
                    />

                    Verify Another Pass
                  </Link>
                </div>
              </div>
            ) : null}
          </CardBody>
        </Card>
      ) : null}

      {/* INVALID OR INCOMPLETE INPUT */}

      {hasInput && !validInput ? (
        <Alert
          tone="warn"
          title="Incomplete Verification Details"
        >
          Enter a pass number, a valid positive version
          number and the verification token from the
          original QR code.
        </Alert>
      ) : null}

      {/* VERIFICATION WORKSPACE */}

      <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px] xl:gap-6">

        {/* MANUAL VERIFICATION FORM */}

        <Card className="min-w-0 border-t-4 border-t-hazard">
          <CardHeader
            title={
              <span className="flex min-w-0 items-center gap-2">
                <Search
                  className="size-[18px] shrink-0"
                  aria-hidden="true"
                />

                Manual Verification
              </span>
            }
            description="Enter the credentials provided in the original pass QR code."
          />

          <CardBody>
            <form
              method="get"
              action="/admin/verify"
              className="min-w-0 space-y-5"
              autoComplete="off"
            >
              <div className="grid min-w-0 items-start gap-4 sm:grid-cols-[minmax(0,1fr)_130px]">

                <Field
                  label="Pass Number"
                  htmlFor="n"
                >
                  <Input
                    id="n"
                    name="n"
                    defaultValue={passNumber}
                    placeholder="OMIE27-ME-0001"
                    required
                    spellCheck={false}
                    autoCapitalize="characters"
                    className="h-11 min-w-0 text-base sm:text-sm"
                  />
                </Field>

                <Field
                  label="Version"
                  htmlFor="v"
                >
                  <Input
                    id="v"
                    name="v"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    step={1}
                    defaultValue={versionInput}
                    placeholder="1"
                    required
                    className="h-11 min-w-0 tabular text-base sm:text-sm"
                  />
                </Field>

                <Field
                  label="Verification Token (from QR)"
                  htmlFor="t"
                  className="min-w-0 sm:col-span-2"
                >
                  <Input
                    id="t"
                    name="t"
                    defaultValue={token}
                    placeholder="Enter the original QR verification token"
                    required
                    spellCheck={false}
                    autoCapitalize="none"
                    className="h-11 min-w-0 font-mono text-base sm:text-sm"
                  />

                  <p className="mt-1.5 text-[11px] leading-relaxed text-steel">
                    Use the exact token embedded in the
                    original pass. Tokens are specific to
                    the pass and its version.
                  </p>
                </Field>
              </div>

              <div className="flex min-w-0 flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-center">

                <Button
                  type="submit"
                  variant="dark"
                  className={cn(
                    actionClass,
                    "w-full sm:w-auto",
                  )}
                >
                  <ShieldCheck
                    className="size-4 shrink-0"
                    aria-hidden="true"
                  />

                  Verify Pass
                </Button>

                <Link
                  href="/admin/verify"
                  className={cn(
                    buttonVariants({
                      variant: "outline",
                    }),
                    actionClass,
                    "w-full sm:w-auto",
                  )}
                >
                  <RotateCcw
                    className="size-4 shrink-0"
                    aria-hidden="true"
                  />

                  Clear Details
                </Link>
              </div>
            </form>
          </CardBody>
        </Card>

        {/* QR VERIFICATION GUIDE */}

        <div className="min-w-0 space-y-5">
          <Card className="min-w-0">
            <CardHeader
              title={
                <span className="flex items-center gap-2">
                  <QrCode
                    className="size-[18px] shrink-0"
                    aria-hidden="true"
                  />

                  QR Code Verification
                </span>
              }
            />

            <CardBody>
              <div className="mb-5 flex flex-col items-center rounded-[3px] border border-line bg-mist/40 px-4 py-6">

                <div className="relative flex size-24 items-center justify-center rounded-[3px] border border-line bg-white">

                  <span
                    className="absolute left-0 top-0 size-4 border-l-2 border-t-2 border-hazard"
                    aria-hidden="true"
                  />

                  <span
                    className="absolute right-0 top-0 size-4 border-r-2 border-t-2 border-hazard"
                    aria-hidden="true"
                  />

                  <span
                    className="absolute bottom-0 left-0 size-4 border-b-2 border-l-2 border-hazard"
                    aria-hidden="true"
                  />

                  <span
                    className="absolute bottom-0 right-0 size-4 border-b-2 border-r-2 border-hazard"
                    aria-hidden="true"
                  />

                  <ScanLine
                    className="size-12 text-ink"
                    aria-hidden="true"
                  />
                </div>

                <p className="mt-3 text-center text-xs font-semibold">
                  Scan Original Pass QR Code
                </p>

                <p className="mt-1 text-center text-[11px] leading-relaxed text-steel">
                  Use your phone&apos;s built-in camera
                  or QR scanner.
                </p>
              </div>

              <ol className="space-y-3.5">
                {[
                  "Sign in using an authorized organizer account.",
                  "Open your phone camera and scan the pass QR code.",
                  "Open the verification link displayed by your device.",
                  "Review the verification result and pass details.",
                ].map((step, index) => (
                  <li
                    key={step}
                    className="flex min-w-0 items-start gap-3"
                  >
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-[3px] bg-hazard text-xs font-bold text-ink">
                      {index + 1}
                    </span>

                    <p className="min-w-0 pt-0.5 text-xs leading-relaxed text-ink-2">
                      {step}
                    </p>
                  </li>
                ))}
              </ol>
            </CardBody>
          </Card>

          {/* SECURITY INFORMATION */}

          <Card className="min-w-0">
            <CardBody>
              <div className="flex items-start gap-3">

                <ShieldCheck
                  className="mt-0.5 size-5 shrink-0 text-ink"
                  aria-hidden="true"
                />

                <div className="min-w-0">
                  <h3 className="text-sm font-bold">
                    Secure Verification
                  </h3>

                  <p className="mt-1.5 text-xs leading-relaxed text-steel">
                    Pass verification is restricted to
                    authorized organizer staff. Always
                    verify the current pass status before
                    permitting material movement or
                    other authorized activity.
                  </p>
                </div>
              </div>
            </CardBody>
          </Card>
        </div>
      </div>

      {/* VERIFICATION NOTICE */}

      <div className="flex min-w-0 items-start gap-3 rounded-[3px] border border-line bg-mist/30 p-3.5 sm:p-4">

        <Info
          className="mt-0.5 size-4 shrink-0 text-steel"
          aria-hidden="true"
        />

        <p className="min-w-0 text-xs leading-relaxed text-steel">
          A printed or downloaded pass should not be
          treated as valid solely on its appearance.
          Verify its current status through the organizer
          portal. Follow venue safety and material
          movement procedures at all times.
        </p>
      </div>

      {/* FOOTER BRANDING */}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">

        <div className="flex items-center gap-2 text-steel">
          <Building2
            className="size-3.5 shrink-0"
            aria-hidden="true"
          />

          <span className="text-[11px] font-medium">
            Futurex Exhibitor Connect
          </span>
        </div>

        <span className="text-[11px] text-steel">
          Organizer Pass Verification System
        </span>
      </div>
    </div>
    </AdminLayout>
  );
}
