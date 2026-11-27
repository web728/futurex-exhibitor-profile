import type { Metadata } from "next";
import { requireExhibitorPage } from "@/server/session";
import { getConfig, getCurrentEvent } from "@/server/services/event";
import { Stall } from "@/server/models";
import { oid } from "@/server/actor";
import { applicability } from "@/server/services/modules";
import { Card, CardBody, PageHeader } from "@/components/ui";
import { ExhibitionFacts, ScheduleView } from "@/components/schedule-view";
import { MODULE_KEYS } from "@/lib/constants";

export const metadata: Metadata = { title: "Exhibition Schedule" };
export const dynamic = "force-dynamic";

export default async function SchedulePage() {
  const actor = await requireExhibitorPage();
  const [event, config, stall] = await Promise.all([getCurrentEvent(), getConfig(actor.eventId), Stall.findOne({ eventId: oid(actor.eventId), companyId: oid(actor.companyId!) }, { scheme: 1 }).lean()]);
  const modules = MODULE_KEYS.filter((m) => applicability(m, stall ?? null) !== "not_applicable");
  return (
    <>
      <PageHeader title="Exhibition Schedule" />
      <Card className="mb-6">
        <CardBody>
          <ExhibitionFacts event={event} config={config} />
        </CardBody>
      </Card>
      <ScheduleView config={config} modules={modules} />
    </>
  );
}
