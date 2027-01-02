import type { Metadata } from "next";
import { requireExhibitorPage } from "@/server/session";
import { getConfig } from "@/server/services/event";
import { Card, CardBody, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { SERVICE_CATEGORIES, SERVICE_CATEGORY_LABELS } from "@/lib/constants";

export const metadata: Metadata = { title: "Service Partners" };
export const dynamic = "force-dynamic";

const courierPhone = "+91 90901 87781";

export default async function ServicesPage() {
  const actor = await requireExhibitorPage();
  const config = await getConfig(actor.eventId);
  const services = config.services.filter((s) => s.published && s.verified);
  const categories = SERVICE_CATEGORIES.filter((c) => services.some((s) => s.category === c));
  return (
    <>
      <PageHeader title="Service Partners" />
      <Card id="courier-address" className="mb-6 scroll-mt-24">
        <CardHeader title="Courier / Porter Address" description="Use this address to send exhibition materials by courier or porter." />
        <CardBody className="space-y-3 text-sm">
          <address className="not-italic leading-relaxed">
            <p className="font-semibold">Suresh Ji</p>
            <p className="font-semibold">AD-VENTURES ADVERTISING</p>
            <p>M5R/27, Acharya Vihar</p>
            <p>Smart City Bhubaneswar – 751013</p>
            <p>Odisha, India</p>
          </address>
          <p>Contact: <a className="font-semibold underline" href={`tel:${courierPhone.replace(/\s/g, "")}`}>{courierPhone}</a></p>
          <p className="text-steel">Please contact Suresh Ji before dispatch and mention your company name, hall and stall number on the package.</p>
        </CardBody>
      </Card>
      {categories.length ? (
        <div className="grid gap-6 md:grid-cols-2">
          {categories.map((cat) => (
            <Card key={cat}>
              <CardHeader title={SERVICE_CATEGORY_LABELS[cat]} />
              <CardBody>
                <ul className="space-y-4 text-sm">
                  {services
                    .filter((s) => s.category === cat)
                    .map((s) => (
                      <li key={String(s._id)}>
                        <p className="font-semibold">{s.name}</p>
                        {s.contactName ? <p>{s.contactName}</p> : null}
                        <p>
                          {s.phone ? (
                            <a className="underline" href={`tel:${s.phone.split("/")[0].replace(/[^+\d]/g, "")}`}>
                              {s.phone}
                            </a>
                          ) : null}
                          {s.phone && s.email ? " · " : null}
                          {s.email ? (
                            <a className="underline" href={`mailto:${s.email}`}>
                              {s.email}
                            </a>
                          ) : null}
                        </p>
                        {s.address ? <p className="text-steel">{s.address}</p> : null}
                        {s.website ? (
                          <a className="underline" href={s.website} target="_blank" rel="noopener noreferrer">
                            Website
                          </a>
                        ) : null}
                        {s.notes ? <p className="text-xs text-steel">{s.notes}</p> : null}
                      </li>
                    ))}
                </ul>
              </CardBody>
            </Card>
          ))}
        </div>
      ) : (
        <EmptyState title="Service partners will be listed here." />
      )}
    </>
  );
}
