
import {
  CalendarDays,
  CalendarClock,
  Clock3,
  MapPin,
  ClipboardList,
} from "lucide-react";

import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  Table,
  Td,
  Th,
} from "@/components/ui";

import {
  MODULE_KEYS,
  MODULE_LABELS,
  SCHEDULE_CATEGORIES,
  SCHEDULE_CATEGORY_LABELS,
  type ModuleKey,
} from "@/lib/constants";

import {
  formatClock,
  formatDateRange,
  formatISTDay,
  formatISTTime,
} from "@/lib/dates";

import type {
  EventConfigDoc,
  EventDoc,
} from "@/server/models";

function When({
  d,
}: {
  d: Date | null | undefined;
}) {
  if (!d) {
    return (
      <span className="text-xs text-steel">
        —
      </span>
    );
  }

  return (
    <div className="min-w-0 whitespace-nowrap">
      <p className="tabular text-sm font-semibold leading-snug text-ink">
        {formatISTDay(d)}
      </p>

      <p className="tabular mt-1 flex items-center gap-1.5 text-xs leading-snug text-steel">
        <Clock3
          className="size-3 shrink-0"
          aria-hidden="true"
        />

        {formatISTTime(d)}
      </p>
    </div>
  );
}

// ==============================================
// EXHIBITION INFORMATION
// ==============================================

export function ExhibitionFacts({
  event,
  config,
}: {
  event: Pick<
    EventDoc,
    "startDate" | "endDate" | "venue"
  >;

  config: Pick<
    EventConfigDoc,
    "visitorHours"
  >;
}) {
  const facts = [
    {
      label: "Exhibition Dates",
      value: formatDateRange(
        new Date(event.startDate),
        new Date(event.endDate),
      ),
      icon: CalendarDays,
    },
    {
      label: "Visitor Timings",
      value: `${formatClock(
        config.visitorHours?.open,
      )} – ${formatClock(
        config.visitorHours?.close,
      )}`,
      icon: Clock3,
    },
    {
      label: "Venue",
      value: event.venue,
      icon: MapPin,
    },
  ];

  return (
    <dl className="grid min-w-0 gap-3 sm:grid-cols-3">
      {facts.map((fact) => {
        const Icon = fact.icon;

        return (
          <div
            key={fact.label}
            className="flex min-w-0 items-start gap-3 rounded-[3px] border border-line bg-mist/40 p-3.5 sm:p-4"
          >
            <div className="flex size-9 shrink-0 items-center justify-center rounded-[3px] border border-hazard/20 bg-hazard-soft">
              <Icon
                className="size-4 text-ink"
                aria-hidden="true"
              />
            </div>

            <div className="min-w-0 flex-1">
              <dt className="text-[10px] font-semibold uppercase leading-relaxed tracking-[0.09em] text-steel">
                {fact.label}
              </dt>

              <dd className="mt-1.5 break-words text-sm font-semibold leading-relaxed text-ink">
                {fact.value}
              </dd>
            </div>
          </div>
        );
      })}
    </dl>
  );
}

// ==============================================
// OPERATIONAL SCHEDULE
// ==============================================

export function ScheduleView({
  config,
  modules,
}: {
  config: Pick<
    EventConfigDoc,
    "schedule" | "deadlines" | "scheduleStatus"
  >;

  modules?: ModuleKey[];
}) {
  const deadlineRows = (
    modules ?? MODULE_KEYS
  )
    .flatMap((module) => {
      const value = config.deadlines?.[module];

      if (!value) return [];

      const at = new Date(value);

      if (!Number.isFinite(at.getTime())) {
        return [];
      }

      return [{ module, at }];
    })
    .sort(
      (a, b) =>
        a.at.getTime() - b.at.getTime(),
    );

  // Group schedule entries in a single pass.
  const grouped = new Map<
    string,
    EventConfigDoc["schedule"]
  >();

  for (const item of config.schedule) {
    const category = item.category ?? "other";

    if (category === "deadline") continue;

    const existing = grouped.get(category);

    if (existing) {
      existing.push(item);
    } else {
      grouped.set(category, [item]);
    }
  }

  const provisional =
    config.scheduleStatus !== "confirmed";

  const scheduleCount = Array.from(
    grouped.values(),
  ).reduce(
    (total, rows) => total + rows.length,
    0,
  );

  return (
    <div className="min-w-0 space-y-5 sm:space-y-6">

      {/* Schedule status */}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-[3px] border border-line bg-white px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <CalendarClock
            className="size-[18px] shrink-0 text-steel"
            aria-hidden="true"
          />

          <div className="min-w-0">
            <p className="text-sm font-semibold leading-snug">
              Exhibition Schedule
            </p>

            <p className="mt-1 text-xs leading-relaxed text-steel">
              All dates and timings are in IST.
            </p>
          </div>
        </div>

        <Badge tone={provisional ? "warn" : "ok"}>
          {provisional
            ? "Provisional"
            : "Confirmed"}
        </Badge>
      </div>

      {provisional ? (
        <div className="border-l-[3px] border-hazard bg-hazard-soft/60 px-3.5 py-2.5 text-xs leading-relaxed text-warn">
          Schedule is subject to confirmation by
          the organizers.
        </div>
      ) : null}

      {/* Submission deadlines */}
      <Card className="min-w-0 overflow-hidden">
        <CardHeader
          title="Submission Deadlines"
          description="Important deadlines for exhibitor forms and submissions."
          actions={
            <Badge tone="neutral">
              {deadlineRows.length}{" "}
              {deadlineRows.length === 1
                ? "Deadline"
                : "Deadlines"}
            </Badge>
          }
        />

        <CardBody className="p-0">
          {deadlineRows.length ? (
            <div className="min-w-0 overflow-x-auto">
              <Table className="min-w-[420px]">
                <thead>
                  <tr>
                    <Th className="w-12 text-center">
                      #
                    </Th>

                    <Th>Form</Th>

                    <Th className="min-w-[160px]">
                      Deadline (IST)
                    </Th>
                  </tr>
                </thead>

                <tbody>
                  {deadlineRows.map(
                    (row, index) => (
                      <tr
                        key={row.module}
                        className="transition-colors duration-150 hover:bg-mist/40 [&:last-child>td]:border-b-0"
                      >
                        <Td className="tabular text-center align-middle text-xs text-steel">
                          {String(index + 1).padStart(
                            2,
                            "0",
                          )}
                        </Td>

                        <Td className="align-middle">
                          <div className="flex items-center gap-2.5">
                            <ClipboardList
                              className="size-4 shrink-0 text-steel"
                              aria-hidden="true"
                            />

                            <span className="text-sm font-semibold leading-snug">
                              {MODULE_LABELS[row.module]}
                            </span>
                          </div>
                        </Td>

                        <Td className="align-middle">
                          <When d={row.at} />
                        </Td>
                      </tr>
                    ),
                  )}
                </tbody>
              </Table>
            </div>
          ) : (
            <div className="px-4 py-7 text-center">
              <CalendarDays
                className="mx-auto mb-2 size-6 text-steel"
                aria-hidden="true"
              />

              <p className="text-sm font-semibold">
                No deadlines announced
              </p>

              <p className="mt-1 text-xs text-steel">
                Submission deadlines will appear
                here when configured.
              </p>
            </div>
          )}
        </CardBody>
      </Card>

      {/* Operational activities */}
      {SCHEDULE_CATEGORIES.map((category) => {
        if (category === "deadline") return null;

        const rows = grouped.get(category);

        if (!rows?.length) return null;

        return (
          <Card
            key={category}
            className="min-w-0 overflow-hidden"
          >
            <CardHeader
              title={
                SCHEDULE_CATEGORY_LABELS[category]
              }
              actions={
                <Badge tone="neutral">
                  {rows.length}{" "}
                  {rows.length === 1
                    ? "Activity"
                    : "Activities"}
                </Badge>
              }
            />

            <CardBody className="p-0">
              <div className="min-w-0 overflow-x-auto">
                <Table className="min-w-[720px]">
                  <thead>
                    <tr>
                      <Th className="w-[32%] min-w-[180px]">
                        Activity
                      </Th>

                      <Th className="min-w-[145px]">
                        From (IST)
                      </Th>

                      <Th className="min-w-[145px]">
                        Until (IST)
                      </Th>

                      <Th className="min-w-[180px]">
                        Notes
                      </Th>
                    </tr>
                  </thead>

                  <tbody>
                    {rows.map((item, index) => (
                      <tr
                        key={index}
                        className="transition-colors duration-150 hover:bg-mist/40 [&:last-child>td]:border-b-0"
                      >
                        <Td className="align-middle">
                          <p className="break-words text-sm font-semibold leading-relaxed">
                            {item.label}
                          </p>
                        </Td>

                        <Td className="align-middle">
                          <When d={item.start} />
                        </Td>

                        <Td className="align-middle">
                          <When d={item.end} />
                        </Td>

                        <Td className="max-w-[320px] align-middle">
                          <p className="whitespace-pre-line break-words text-xs leading-relaxed text-steel sm:text-sm">
                            {item.notes || "—"}
                          </p>
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            </CardBody>
          </Card>
        );
      })}

      {!scheduleCount ? (
        <div className="rounded-[3px] border border-dashed border-line bg-mist/30 px-4 py-6 text-center">
          <p className="text-sm font-semibold">
            Operational schedule not announced
          </p>

          <p className="mt-1 text-xs leading-relaxed text-steel">
            Exhibition activities will appear here
            once published in the schedule.
          </p>
        </div>
      ) : null}

      <p className="flex items-center gap-1.5 text-xs leading-relaxed text-steel">
        <Clock3
          className="size-3.5 shrink-0"
          aria-hidden="true"
        />

        All timings follow Indian Standard Time (IST).
      </p>
    </div>
  );
}
