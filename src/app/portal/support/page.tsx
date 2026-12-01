import type { Metadata } from "next";
import { requireExhibitorPage } from "@/server/session";
import { getConfig, getCurrentEvent } from "@/server/services/event";
import { Card, CardBody, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { renderTerms } from "@/server/defaults";
import { currencyForCountry, depositLabel } from "@/lib/currency";
import { getBundleForActor } from "@/server/services/profile";

export const metadata: Metadata = { title: "Help and Support" };
export const dynamic = "force-dynamic";

export default async function SupportPage() {
  const actor = await requireExhibitorPage();
  const [config, event, bundle] = await Promise.all([getConfig(actor.eventId), getCurrentEvent(), getBundleForActor(actor)]);
  const contacts = config.contacts.filter((c) => c.published && c.verified);
  const faq = config.faq.filter((f) => f.published);
  const vars = { indoorMaxHeightFeet: config.indoorMaxHeightFeet, depositINR: depositLabel(config, currencyForCountry(bundle.company.country)) };
  return (
    <>
      <PageHeader title="Help and Support" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Organizer Contacts" />
          <CardBody>
            {contacts.length || config.supportEmail ? (
              <ul className="space-y-3 text-sm">
                {config.supportEmail ? (
                  <li>
                    <p className="font-semibold">Exhibitor Support</p>
                    <a className="underline" href={`mailto:${config.supportEmail}`}>
                      {config.supportEmail}
                    </a>
                  </li>
                ) : null}
                {contacts.map((c) => (
                  <li key={String(c._id)}>
                    <p className="font-semibold">
                      {c.name}
                      {c.role ? <span className="font-normal text-steel"> · {c.role}</span> : null}
                    </p>
                    <p>
                      {c.phone ? (
                        <a className="underline" href={`tel:${c.phone.replace(/[^+\d]/g, "")}`}>
                          {c.phone}
                        </a>
                      ) : null}
                      {c.phone && c.email ? " · " : null}
                      {c.email ? (
                        <a className="underline" href={`mailto:${c.email}`}>
                          {c.email}
                        </a>
                      ) : null}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="Contact details will be published here." />
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Venue" />
          <CardBody className="space-y-2 text-sm">
            <p className="font-semibold">{event.venue}</p>
            {config.map.venueNotes ? <p className="text-steel">{config.map.venueNotes}</p> : null}
            {config.map.url ? (
              <a href={config.map.url} className="underline" target="_blank" rel="noopener noreferrer">
                Venue Map
              </a>
            ) : null}
          </CardBody>
        </Card>
      </div>

      {faq.length ? (
        <Card className="mt-6">
          <CardHeader title="Frequently Asked Questions" />
          <CardBody className="space-y-2">
            {faq.map((f) => (
              <details key={String(f._id)} className="border border-line px-4 py-2">
                <summary className="cursor-pointer font-semibold">{f.question}</summary>
                <p className="mt-2 whitespace-pre-line text-sm">{f.answer}</p>
              </details>
            ))}
          </CardBody>
        </Card>
      ) : null}

      <Card className="mt-6">
        <CardHeader title={config.terms.general.title} />
        <CardBody>
          <div className="max-w-3xl space-y-3 text-sm">
            {renderTerms(config.terms.general.body, vars)
              .split(/\n{2,}/)
              .map((para, i) => {
                const m = /^([^.]{2,60})\.\s(.+)$/s.exec(para.trim());
                return m ? (
                  <p key={i}>
                    <strong>{m[1]}.</strong> {m[2]}
                  </p>
                ) : (
                  <p key={i}>{para}</p>
                );
              })}
          </div>
        </CardBody>
      </Card>
    </>
  );
}
