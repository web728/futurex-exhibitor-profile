import type { Metadata } from "next";
import { requireAdminPage } from "@/server/session";
import { User } from "@/server/models";
import { getConfig } from "@/server/services/event";
import { createAdminAction, revokeSessionsAction, setAdminRoleAction, setUserActiveAction, resendInviteAction } from "@/app/actions/admin";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/form-bits";
import { Badge, Card, CardBody, CardHeader, Field, Input, PageHeader, Select, Table, Td, Th } from "@/components/ui";
import { formatIST } from "@/lib/dates";

export const metadata: Metadata = { title: "Admin Team" };
export const dynamic = "force-dynamic";

export default async function AdminsPage() {
  const actor = await requireAdminPage({ superOnly: true });
  const [admins, cfg] = await Promise.all([User.find({ role: { $in: ["admin", "super_admin"] } }).sort({ role: -1, name: 1 }).lean(), getConfig(actor.eventId)]);
  const limited = admins.filter((a) => a.role === "admin" && a.status !== "deactivated").length;
  return (
    <>
      <PageHeader title="Admin Team" description={`Super admin + up to ${cfg.maxLimitedAdmins} limited admins (${limited} in use). Limited admins can manage exhibitors, approvals, passes, unlocks, exports and reminders, but cannot delete, deactivate or change configuration.`} />
      <Card>
        <CardBody className="p-0">
          <Table>
            <thead>
              <tr>
                <Th>Name</Th>
                <Th>Email</Th>
                <Th>Role</Th>
                <Th>Status</Th>
                <Th>Last sign-in</Th>
                <Th>Actions</Th>
              </tr>
            </thead>
            <tbody>
              {admins.map((a) => {
                const id = a._id.toString();
                const self = id === actor.userId;
                return (
                  <tr key={id}>
                    <Td className="font-semibold">
                      {a.name} {self ? <Badge>you</Badge> : null}
                    </Td>
                    <Td>{a.email}</Td>
                    <Td>{a.role === "super_admin" ? <Badge tone="dark">Super Admin</Badge> : <Badge>Limited Admin</Badge>}</Td>
                    <Td>
                      <Badge tone={a.status === "active" ? "ok" : a.status === "deactivated" ? "bad" : "neutral"}>{a.status}</Badge>
                    </Td>
                    <Td>{formatIST(a.lastLoginAt)}</Td>
                    <Td>
                      {!self ? (
                        <div className="flex flex-wrap gap-1">
                          {a.status === "invited" ? (
                            <ActionForm action={resendInviteAction.bind(null, id)} className="space-y-1">
                              <SubmitButton size="sm" variant="ghost">
                                Resend Invitation
                              </SubmitButton>
                            </ActionForm>
                          ) : null}
                          <ActionForm action={setAdminRoleAction.bind(null, id, a.role === "super_admin" ? "admin" : "super_admin")} className="space-y-1" confirm="Change this admin's role?">
                            <SubmitButton size="sm" variant="ghost">
                              Make {a.role === "super_admin" ? "Limited Admin" : "Super Admin"}
                            </SubmitButton>
                          </ActionForm>
                          <ActionForm action={revokeSessionsAction.bind(null, id)} className="space-y-1">
                            <SubmitButton size="sm" variant="ghost">
                              Sign Out Everywhere
                            </SubmitButton>
                          </ActionForm>
                          <ActionForm action={setUserActiveAction.bind(null, id, a.status === "deactivated")} className="space-y-1" confirm={a.status === "deactivated" ? "Reactivate?" : "Deactivate this admin?"}>
                            <SubmitButton size="sm" variant={a.status === "deactivated" ? "ghost" : "danger"}>
                              {a.status === "deactivated" ? "Reactivate" : "Deactivate"}
                            </SubmitButton>
                          </ActionForm>
                        </div>
                      ) : null}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </CardBody>
      </Card>
      <Card className="mt-6 max-w-xl">
        <CardHeader title="Invite an Admin" description="They receive a 72-hour single-use link to set their password." />
        <CardBody>
          <ActionForm action={createAdminAction} resetOnSuccess>
            <Field label="Name" htmlFor="admin-name" required>
              <Input id="admin-name" name="name" />
            </Field>
            <Field label="Email" htmlFor="admin-email" required>
              <Input id="admin-email" name="email" type="email" />
            </Field>
            <Field label="Role" htmlFor="admin-role">
              <Select id="admin-role" name="role" defaultValue="admin">
                <option value="admin">Limited Admin</option>
                <option value="super_admin">Super Admin</option>
              </Select>
            </Field>
            <SubmitButton>Send Invitation</SubmitButton>
          </ActionForm>
        </CardBody>
      </Card>
    </>
  );
}
