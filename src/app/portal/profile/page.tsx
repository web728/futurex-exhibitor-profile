import type { Metadata } from "next";
import { requireExhibitorPage } from "@/server/session";
import { getBundleForActor } from "@/server/services/profile";
import { Card, CardBody, CardHeader, KeyValue, PageHeader } from "@/components/ui";
import { CommunicationPreference, ProfileForm } from "@/components/profile-forms";
import { currencyForCountry } from "@/lib/currency";
import { toProfileInput } from "@/lib/profile-input";

export const metadata: Metadata = { title: "Company Profile" };
export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const actor = await requireExhibitorPage();
  const b = await getBundleForActor(actor);
  const c = b.company;
  return (
    <>
      <PageHeader title="Company Profile" />
      <div className="space-y-6">
        <Card>
          <CardBody>
            <ProfileForm initial={toProfileInput(c)} version={c.version} />
          </CardBody>
        </Card>
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader title="Account" />
            <CardBody>
              <KeyValue items={[["Login Email", c.accountEmail], ["Billing Currency", currencyForCountry(c.country)]]} />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Communication Preferences" />
            <CardBody>
              <CommunicationPreference optOut={!!c.marketing?.commsOptOut} />
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
