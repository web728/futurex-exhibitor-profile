import type { Metadata } from "next";
import { requireExhibitorPage } from "@/server/session";
import { getBundleForActor } from "@/server/services/profile";
import { getConfig } from "@/server/services/event";
import { Alert, Badge, Card, CardBody, PageHeader } from "@/components/ui";
import { StallForm } from "@/components/profile-forms";
import { ShellFacilities } from "@/components/shell-facilities";
import { badgeCap } from "@/lib/calc";

export const metadata: Metadata = { title: "Stall Details" };
export const dynamic = "force-dynamic";

export default async function StallPage() {
  const actor = await requireExhibitorPage();
  const [b, config] = await Promise.all([getBundleForActor(actor), getConfig(actor.eventId)]);
  const s = b.stall;
  return (
    <>
      <PageHeader title="Stall Details" actions={s?.confirmed ? <Badge tone="ok">Confirmed</Badge> : null} />
      <div className="space-y-6">
        {b.duplicateStallCompanies.length ? <Alert tone="warn" title="This stall number is under review." /> : null}
        <Card>
          <CardBody className="space-y-4">
            <StallForm
              initial={{ stallNumber: s?.stallNumber ?? "", hall: s?.hall ?? "", zone: s?.zone ?? "", areaSqm: s ? String(s.areaSqm) : "", scheme: s?.scheme ?? "" }}
              version={s?.version}
              readOnly={!!s?.confirmed}
            />
            {s ? (
              <p className="text-sm">
                Badge Entitlement: <strong className="tabular">{badgeCap(s.areaSqm, s.badgeOverride)}</strong>
              </p>
            ) : null}
          </CardBody>
        </Card>
        <ShellFacilities stall={s ? { areaSqm: s.areaSqm, scheme: s.scheme, shellAllocation: s.shellAllocation } : null} bands={config.shellBands} />
      </div>
    </>
  );
}
