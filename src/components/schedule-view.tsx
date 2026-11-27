import { Badge, Card, CardBody, CardHeader, Table, Td, Th } from "@/components/ui";
import { MODULE_KEYS, MODULE_LABELS, SCHEDULE_CATEGORIES, SCHEDULE_CATEGORY_LABELS, type ModuleKey } from "@/lib/constants";
import { formatClock, formatDateRange, formatISTDay, formatISTTime } from "@/lib/dates";
import type { EventConfigDoc, EventDoc } from "@/server/models";

function When({ d }: { d: Date | null | undefined }) {
  if (!d) return <span className="text-steel">—</span>;
  return (
    <span className="whitespace-nowrap">
      {formatISTDay(d)} <span className="text-steel">· {formatISTTime(d)}</span>
    </span>
  );
}

export function ExhibitionFacts({ event, config }: { event: Pick<EventDoc, "startDate" | "endDate" | "venue">; config: Pick<EventConfigDoc, "visitorHours"> }) {
  return (
    <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-3">
      <div>
        <dt className="text-xs font-semibold uppercase tracking-wide text-steel">Exhibition Dates</dt>
        <dd className="mt-0.5 font-semibold">{formatDateRange(new Date(event.startDate), new Date(event.endDate))}</dd>
      </div>
      <div>
        <dt className="text-xs font-semibold uppercase tracking-wide text-steel">Visitor Timings</dt>
        <dd className="mt-0.5 font-semibold">
          {formatClock(config.visitorHours?.open)} – {formatClock(config.visitorHours?.close)}
        </dd>
      </div>
      <div>
        <dt className="text-xs font-semibold uppercase tracking-wide text-steel">Venue</dt>
        <dd className="mt-0.5 font-semibold">{event.venue}</dd>
      </div>
    </dl>
  );
}

export function ScheduleView({ config, modules }: { config: Pick<EventConfigDoc, "schedule" | "deadlines" | "scheduleStatus">; modules?: ModuleKey[] }) {
  const deadlineRows = (modules ?? [...MODULE_KEYS])
    .map((m) => ({ m, at: config.deadlines?.[m] ? new Date(config.deadlines[m]!) : null }))
    .filter((r) => r.at)
    .sort((a, b) => a.at!.getTime() - b.at!.getTime());
  const provisional = config.scheduleStatus !== "confirmed";
  return (
    <div className="space-y-6">
      {provisional ? (
        <p className="flex items-center gap-2 text-sm">
          <Badge tone="warn">Provisional</Badge> Subject to confirmation by the organizers.
        </p>
      ) : null}
      <Card>
        <CardHeader title="Submission Deadlines" />
        <CardBody className="p-0">
          <Table>
            <thead>
              <tr>
                <Th>Form</Th>
                <Th>Deadline (IST)</Th>
              </tr>
            </thead>
            <tbody>
              {deadlineRows.map((r) => (
                <tr key={r.m}>
                  <Td className="font-semibold">{MODULE_LABELS[r.m]}</Td>
                  <Td>
                    <When d={r.at} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </CardBody>
      </Card>
      {SCHEDULE_CATEGORIES.filter((c) => c !== "deadline" && config.schedule.some((s) => (s.category ?? "other") === c)).map((cat) => (
        <Card key={cat}>
          <CardHeader title={SCHEDULE_CATEGORY_LABELS[cat]} />
          <CardBody className="p-0">
            <Table>
              <thead>
                <tr>
                  <Th className="w-[34%]">Activity</Th>
                  <Th>From</Th>
                  <Th>Until</Th>
                  <Th>Notes</Th>
                </tr>
              </thead>
              <tbody>
                {config.schedule
                  .filter((s) => (s.category ?? "other") === cat)
                  .map((s, i) => (
                    <tr key={i}>
                      <Td className="font-semibold">{s.label}</Td>
                      <Td>
                        <When d={s.start} />
                      </Td>
                      <Td>
                        <When d={s.end} />
                      </Td>
                      <Td className="text-steel">{s.notes || ""}</Td>
                    </tr>
                  ))}
              </tbody>
            </Table>
          </CardBody>
        </Card>
      ))}
    </div>
  );
}
