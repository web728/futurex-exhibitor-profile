import type { Metadata } from "next";
import { requireExhibitorPage } from "@/server/session";
import { getConfig } from "@/server/services/event";
import { Card, CardBody, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { SERVICE_CATEGORIES, SERVICE_CATEGORY_LABELS } from "@/lib/constants";

export const metadata: Metadata = { title: "Service Partners" };
export const dynamic = "force-dynamic";

export default async function ServicesPage() {
  const actor = await requireExhibitorPage();
  const config = await getConfig(actor.eventId);
  const services = config.services.filter((s) => s.published && s.verified);
  const categories = SERVICE_CATEGORIES.filter((c) => services.some((s) => s.category === c));
  return (
    <>
      <PageHeader title="Service Partners" />
      {categories.length ? (
        <div className="grid gap-6 md:grid-cols-2">
          {categories.map((cat) => (
            <Card key={cat} id={cat === "courier" ? "courier-address" : undefined} className="scroll-mt-24">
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
