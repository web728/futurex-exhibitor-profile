
import type { Metadata } from "next";

import {
  UserPlus,
  Mail,
  LogOut,
  UserCheck,
  UserX,
  Users,
} from "lucide-react";

import { requireAdminPage } from "@/server/session";
import { User } from "@/server/models";
import { getConfig } from "@/server/services/event";

import {
  createAdminAction,
  revokeSessionsAction,
  setAdminRoleAction,
  setUserActiveAction,
  resendInviteAction,
} from "@/app/actions/admin";

import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/form-bits";

import {
  Alert,
  Badge,
  Card,
  CardBody,
  CardHeader,
  Field,
  Input,
  PageHeader,
  Progress,
  Select,
  Stat,
  Table,
  Td,
  Th,
} from "@/components/ui";

import { formatIST } from "@/lib/dates";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Admin Team",
};

export const dynamic = "force-dynamic";

export default async function AdminsPage() {
  // Preserve super admin access restrictions.
  const actor = await requireAdminPage({
    superOnly: true,
  });

  // Fetch independent data concurrently.
  const [admins, cfg] = await Promise.all([
    User.find({
      role: {
        $in: ["admin", "super_admin", "technical", "accounts"],
      },
    })
      .select(
        "_id name email role status lastLoginAt",
      )
      .sort({
        role: -1,
        name: 1,
      })
      .lean(),

    getConfig(actor.eventId),
  ]);

  const limited = admins.filter(
    (admin) =>
      admin.role === "admin" &&
      admin.status !== "deactivated",
  ).length;

  const maxAdmins = cfg.maxLimitedAdmins;

  const availableSlots = Math.max(
    0,
    maxAdmins - limited,
  );

  const capacityReached =
    limited >= maxAdmins;

  const capacityPercent =
    maxAdmins > 0
      ? Math.min(
          100,
          Math.round((limited / maxAdmins) * 100),
        )
      : 100;

  return (
    <div className="min-w-0">

      {/* ===============================================
          PAGE HEADER
          =============================================== */}

      <PageHeader
        title="Admin & Department Team"
        description="Manage organizer accounts, administrative permissions and account access."
      />

      <div className="space-y-5 sm:space-y-6">

        {/* =============================================
            ADMIN OVERVIEW
            ============================================= */}

        <section
          aria-label="Administrator overview"
          className={cn(
            "grid min-w-0 grid-cols-1 gap-3",
            "min-[400px]:grid-cols-2",
            "xl:grid-cols-3 xl:gap-4",
          )}
        >
          <Stat
            label="Total Admin Accounts"
            value={admins.length}
            hint="All administrator accounts"
          />

          <Stat
            label="Limited Admins"
            value={limited}
            hint={`${maxAdmins} accounts permitted`}
            tone={
              capacityReached
                ? "warn"
                : "default"
            }
          />

          <Stat
            label="Available Slots"
            value={availableSlots}
            hint="Additional Limited Admins"
            tone={
              capacityReached
                ? "warn"
                : "ok"
            }
          />
        </section>

        {/* =============================================
            ADMIN CAPACITY
            ============================================= */}

        <Card>
          <CardBody>
            <div className="space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <Users
                    className="size-4 shrink-0 text-steel"
                    aria-hidden="true"
                  />

                  Limited Admin Capacity
                </h2>

                <span className="tabular text-xs font-medium text-steel">
                  {limited} of {maxAdmins} used
                </span>
              </div>

              <Progress
                value={capacityPercent}
                label="Limited admin capacity"
              />

              <p className="text-xs leading-relaxed text-steel">
                {capacityReached
                  ? "The Limited Admin capacity has been reached."
                  : `${availableSlots} additional Limited Admin account${
                      availableSlots === 1 ? "" : "s"
                    } can be invited.`}
              </p>
            </div>
          </CardBody>
        </Card>

        {/* =============================================
            PERMISSION INFORMATION
            ============================================= */}

        <Alert
          tone="info"
          title="Limited Admin Permissions"
        >
          Limited admins can manage exhibitors,
          approvals, passes, unlocks, exports and
          reminders, but cannot delete, deactivate
          or change configuration.
        </Alert>

        {/* =============================================
            ADMINISTRATOR ACCOUNTS
            ============================================= */}

        <Card>
          <CardHeader
            title="Administrator Accounts"
            description="Manage account roles, invitations, sessions and access status."
            actions={
              <Badge tone="neutral">
                {admins.length} accounts
              </Badge>
            }
          />

          <CardBody className="p-0 sm:p-0">
            <Table
              aria-label="Administrator accounts"
              className="min-w-[1000px]"
            >
              <thead>
                <tr>
                  <Th className="min-w-[150px]">
                    Name
                  </Th>

                  <Th className="min-w-[190px]">
                    Email
                  </Th>

                  <Th className="whitespace-nowrap">
                    Role
                  </Th>

                  <Th>Status</Th>

                  <Th className="min-w-[140px] whitespace-nowrap">
                    Last Sign-in
                  </Th>

                  <Th className="min-w-[270px]">
                    Actions
                  </Th>
                </tr>
              </thead>

              <tbody>
                {admins.map((admin) => {
                  const id =
                    admin._id.toString();

                  const self =
                    id === actor.userId;

                  const isSuperAdmin =
                    admin.role === "super_admin";

                  const isDeactivated =
                    admin.status === "deactivated";

                  const isInvited =
                    admin.status === "invited";

                  const statusTone =
                    admin.status === "active"
                      ? "ok"
                      : isDeactivated
                        ? "bad"
                        : isInvited
                          ? "warn"
                          : "neutral";

                  return (
                    <tr
                      key={id}
                      className={cn(
                        "transition-colors duration-150",
                        "hover:bg-mist/40",
                        "[&:last-child>td]:border-b-0",
                      )}
                    >

                      {/* Account name */}
                      <Td className="align-middle">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="break-words font-semibold leading-snug text-ink">
                            {admin.name}
                          </span>

                          {self ? (
                            <Badge tone="info">
                              You
                            </Badge>
                          ) : null}
                        </div>
                      </Td>

                      {/* Email address */}
                      <Td className="max-w-[280px] align-middle">
                        <span className="break-all text-xs leading-relaxed text-ink-2">
                          {admin.email}
                        </span>
                      </Td>

                      {/* Account role */}
                      <Td className="align-middle">
                        <Badge
                          tone={
                            isSuperAdmin
                              ? "dark"
                              : "neutral"
                          }
                        >
                          {isSuperAdmin
                            ? "Super Admin"
                            : admin.role === "technical" ? "Technical Team" : admin.role === "accounts" ? "Accounts Team" : "Limited Admin"}
                        </Badge>
                      </Td>

                      {/* Account status */}
                      <Td className="align-middle">
                        <Badge
                          tone={statusTone}
                          className="capitalize"
                        >
                          <span
                            className="size-1.5 shrink-0 rounded-full bg-current"
                            aria-hidden="true"
                          />

                          {admin.status}
                        </Badge>
                      </Td>

                      {/* Last login */}
                      <Td className="align-middle">
                        <span className="tabular text-xs leading-relaxed text-steel">
                          {formatIST(
                            admin.lastLoginAt,
                          )}
                        </span>
                      </Td>

                      {/* Account actions */}
                      <Td className="align-middle">
                        {!self ? (
                          <div
                            className={cn(
                              "grid grid-cols-1 gap-1.5",
                              "min-[1200px]:grid-cols-2",
                            )}
                          >

                            {/* Resend invitation */}
                            {isInvited ? (
                              <ActionForm
                                action={resendInviteAction.bind(
                                  null,
                                  id,
                                )}
                                className="min-w-0"
                              >
                                <SubmitButton
                                  size="sm"
                                  variant="outline"
                                  className="w-full justify-start text-xs"
                                >
                                  <Mail
                                    className="size-3.5 shrink-0"
                                    aria-hidden="true"
                                  />

                                  Resend Invitation
                                </SubmitButton>
                              </ActionForm>
                            ) : null}

                        
{/* Change role */}
<ActionForm action={setAdminRoleAction.bind(null, id)} confirm="Change this account's access level? Existing sessions will be signed out.">
  <Select name="role" aria-label="New role" defaultValue={admin.role}>
    <option value="admin">Limited Admin</option>
    <option value="super_admin">Super Admin</option>
    <option value="technical">Technical Team</option>
    <option value="accounts">Accounts Team</option>
  </Select>
  <SubmitButton size="sm" variant="outline">Update Role</SubmitButton>
</ActionForm>

                            {/* Revoke sessions */}
                            <ActionForm
                              action={revokeSessionsAction.bind(
                                null,
                                id,
                              )}
                              className="min-w-0"
                            >
                              <SubmitButton
                                size="sm"
                                variant="outline"
                                className="w-full justify-start text-xs"
                              >
                                <LogOut
                                  className="size-3.5 shrink-0"
                                  aria-hidden="true"
                                />

                                End Sessions
                              </SubmitButton>
                            </ActionForm>

                            {/* Activate or deactivate */}
                            <ActionForm
                              action={setUserActiveAction.bind(
                                null,
                                id,
                                isDeactivated,
                              )}
                              className="min-w-0"
                              confirm={
                                isDeactivated
                                  ? "Reactivate?"
                                  : "Deactivate this admin?"
                              }
                            >
                              <SubmitButton
                                size="sm"
                                variant={
                                  isDeactivated
                                    ? "outline"
                                    : "danger"
                                }
                                className="w-full justify-start text-xs"
                              >
                                {isDeactivated ? (
                                  <UserCheck
                                    className="size-3.5 shrink-0"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <UserX
                                    className="size-3.5 shrink-0"
                                    aria-hidden="true"
                                  />
                                )}

                                {isDeactivated
                                  ? "Reactivate"
                                  : "Deactivate"}
                              </SubmitButton>
                            </ActionForm>
                          </div>
                        ) : (
                          <span className="text-xs font-medium text-steel">
                            Current account
                          </span>
                        )}
                      </Td>
                    </tr>
                  );
                })}

                {!admins.length ? (
                  <tr>
                    <Td
                      colSpan={6}
                      className="py-10 text-center text-sm text-steel"
                    >
                      No administrator accounts found.
                    </Td>
                  </tr>
                ) : null}
              </tbody>
            </Table>
          </CardBody>
        </Card>

        {/* =============================================
            INVITE ADMIN
            ============================================= */}

        <Card className="w-full max-w-2xl">
          <CardHeader
            title={
              <span className="flex items-center gap-2.5">
                <UserPlus
                  className="size-[18px] shrink-0 text-steel"
                  aria-hidden="true"
                />

                Invite an Admin
              </span>
            }
            description="Send a secure, single-use invitation link valid for 72 hours."
          />

          <CardBody>
            <div className="space-y-5">

              {capacityReached ? (
                <Alert
                  tone="warn"
                  title="Limited Admin capacity reached"
                >
                  Increase the admin limit in
                  Settings or deactivate an
                  existing Limited Admin before
                  inviting another one.
                </Alert>
              ) : null}

              <ActionForm
                action={createAdminAction}
                resetOnSuccess
                className="space-y-5"
              >
                <Field
                  label="Name"
                  htmlFor="admin-name"
                  required
                >
                  <Input
                    id="admin-name"
                    name="name"
                    placeholder="Enter full name"
                    autoComplete="off"
                    required
                  />
                </Field>

                <Field
                  label="Email Address"
                  htmlFor="admin-email"
                  required
                >
                  <Input
                    id="admin-email"
                    name="email"
                    type="email"
                    placeholder="name@example.com"
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    required
                  />
                </Field>

                <Field
                  label="Team Role"
                  htmlFor="admin-role"
                  hint="Choose the access level for this team member."
                >
                  <Select
                    id="admin-role"
                    name="role"
                    defaultValue="admin"
                  >
                    <option value="admin">
                      Limited Admin
                    </option>

                    <option value="technical">Technical Team</option>
                    <option value="accounts">Accounts Team</option>
                    <option value="super_admin">
                      Super Admin
                    </option>
                  </Select>
                </Field>

                <div className="border-t border-line pt-5">
                  <SubmitButton className="w-full sm:w-auto">
                    <Mail
                      className="size-4"
                      aria-hidden="true"
                    />

                    Send Invitation
                  </SubmitButton>
                </div>
              </ActionForm>
            </div>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
