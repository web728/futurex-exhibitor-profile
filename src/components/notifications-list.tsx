import type { ReactNode } from "react";
import Link from "next/link";

import {
  Bell,
  BellRing,
  CheckCheck,
  ArrowRight,
  Clock3,
} from "lucide-react";

import { listNotifications } from "@/server/services/notify";
import { markReadAction } from "@/app/actions/portal";

import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  PageHeader,
} from "@/components/ui";

import { SubmitButton } from "@/components/form-bits";
import { formatIST } from "@/lib/dates";
import { cn } from "@/lib/utils";

interface NotificationsListProps {
  userId: string;
  linkPrefix: string;
  back?: ReactNode;
}

const NOTIFICATION_LIMIT = 100;

// Allow internal application links only.
function isInternalLink(
  href: string | null | undefined,
): href is string {
  return Boolean(
    href &&
      href.startsWith("/") &&
      !href.startsWith("//") &&
      !href.includes("\\"),
  );
}

export async function NotificationsList({
  userId,
  back,
}: NotificationsListProps) {
  // Fetch notifications only once.
  const items = await listNotifications(
    userId,
    NOTIFICATION_LIMIT,
  );

  const unread = items.filter(
    (item) => !item.readAt,
  ).length;

  const read = items.length - unread;

  return (
    <div className="min-w-0">
      {/* =========================================
          PAGE HEADER
          ========================================= */}

      <PageHeader
        title="Notifications"
        description={
          back ?? (
            "Stay updated with announcements, reminders and account activity."
          )
        }
        actions={
          unread > 0 ? (
            <form
              className="w-full sm:w-auto"
              action={async () => {
                "use server";
                await markReadAction();
              }}
            >
              <SubmitButton
                variant="outline"
                size="sm"
                className={cn(
                  "h-auto min-h-10 w-full",
                  "whitespace-normal px-3.5 py-2",
                  "leading-snug sm:w-auto",
                )}
              >
                <CheckCheck
                  className="size-4 shrink-0"
                  aria-hidden="true"
                />

                <span>Mark All as Read</span>
              </SubmitButton>
            </form>
          ) : null
        }
      />

      <div className="space-y-5 sm:space-y-6">

        {/* =======================================
            NOTIFICATIONS
            ======================================= */}

        <Card>
          <CardHeader
            title={
              <span className="flex items-center gap-2.5">
                <Bell
                  className="size-[18px] shrink-0 text-steel"
                  aria-hidden="true"
                />

                Recent Notifications
              </span>
            }
            description={`Showing ${items.length} recent ${
              items.length === 1
                ? "notification"
                : "notifications"
            }.`}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  tone={
                    unread > 0
                      ? "warn"
                      : "neutral"
                  }
                >
                  {unread} Unread
                </Badge>

                <Badge tone="neutral">
                  {read} Read
                </Badge>
              </div>
            }
          />

          <CardBody className="p-0 sm:p-0">
            {items.length ? (
              <ul className="divide-y divide-line">
                {items.map((notification) => {
                  const isUnread =
                    !notification.readAt;

                  return (
                    <li
                      key={notification._id.toString()}
                      className={cn(
                        "relative min-w-0",
                        "px-4 py-4 sm:px-5 sm:py-5",
                        "transition-colors duration-150",
                        isUnread
                          ? "bg-hazard-soft/35 hover:bg-hazard-soft/50"
                          : "bg-white hover:bg-mist/30",
                      )}
                    >
                      {/* Unread indicator */}
                      {isUnread ? (
                        <span
                          className="absolute inset-y-0 left-0 w-1 bg-hazard"
                          aria-hidden="true"
                        />
                      ) : null}

                      <div className="flex min-w-0 items-start gap-3 sm:gap-4">

                        {/* Notification icon */}
                        <div
                          className={cn(
                            "flex size-10 shrink-0",
                            "items-center justify-center",
                            "rounded-[3px] border",
                            "sm:size-11",
                            isUnread
                              ? "border-hazard/30 bg-hazard-soft text-warn"
                              : "border-line bg-mist text-steel",
                          )}
                        >
                          {isUnread ? (
                            <BellRing
                              className="size-[18px]"
                              aria-hidden="true"
                            />
                          ) : (
                            <Bell
                              className="size-[18px]"
                              aria-hidden="true"
                            />
                          )}
                        </div>

                        {/* Notification content */}
                        <div className="min-w-0 flex-1">

                          {/* Title and timestamp */}
                          <div
                            className={cn(
                              "flex flex-col items-start gap-2",
                              "lg:flex-row lg:justify-between",
                              "lg:gap-4",
                            )}
                          >
                            <div className="flex min-w-0 flex-wrap items-center gap-2">
                              <p
                                className={cn(
                                  "min-w-0 break-words",
                                  "text-sm leading-snug",
                                  "tracking-[-0.01em] text-ink",
                                  isUnread
                                    ? "font-bold"
                                    : "font-semibold",
                                )}
                              >
                                {notification.title}
                              </p>

                              {isUnread ? (
                                <span
                                  className="size-2 shrink-0 rounded-full bg-hazard"
                                  aria-label="Unread notification"
                                  role="img"
                                />
                              ) : null}
                            </div>

                            <span
                              className={cn(
                                "inline-flex shrink-0",
                                "items-center gap-1.5",
                                "tabular text-[11px]",
                                "leading-relaxed text-steel",
                              )}
                            >
                              <Clock3
                                className="size-3 shrink-0"
                                aria-hidden="true"
                              />

                              {formatIST(
                                notification.createdAt,
                              )}
                            </span>
                          </div>

                          {/* Notification message */}
                          {notification.body ? (
                            <p
                              className={cn(
                                "mt-2 max-w-3xl",
                                "whitespace-pre-line break-words",
                                "text-sm leading-[1.7]",
                                "text-ink-2",
                              )}
                            >
                              {notification.body}
                            </p>
                          ) : null}

                          {/* Internal notification link */}
                          {isInternalLink(
                            notification.link,
                          ) ? (
                            <Link
                              href={notification.link}
                              prefetch={false}
                              className={cn(
                                "group mt-3 inline-flex",
                                "max-w-full items-center gap-1.5",
                                "rounded-[2px]",
                                "text-xs font-semibold",
                                "leading-relaxed text-ink",
                                "underline decoration-ink/30",
                                "underline-offset-4",
                                "transition-colors duration-150",
                                "hover:decoration-current",
                              )}
                            >
                              View Details

                              <ArrowRight
                                className={cn(
                                  "size-3.5 shrink-0",
                                  "transition-transform duration-150",
                                  "motion-safe:group-hover:translate-x-0.5",
                                )}
                                aria-hidden="true"
                              />
                            </Link>
                          ) : null}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="p-4 sm:p-5">
                <EmptyState title="No notifications yet">
                  <Bell
                    className="mx-auto mb-3 mt-2 size-7 text-steel/60"
                    aria-hidden="true"
                  />

                  You&apos;re all caught up. New announcements,
                  reminders and account updates will
                  appear here.
                </EmptyState>
              </div>
            )}

            {/* Notification summary */}
            {items.length ? (
              <div
                className={cn(
                  "flex flex-wrap items-center",
                  "justify-between gap-2",
                  "border-t border-line bg-mist/30",
                  "px-4 py-3 sm:px-5",
                  "text-xs leading-relaxed text-steel",
                )}
              >
                <span className="tabular">
                  Showing {items.length} recent{" "}
                  {items.length === 1
                    ? "notification"
                    : "notifications"}
                </span>

                {unread > 0 ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="size-1.5 rounded-full bg-hazard"
                      aria-hidden="true"
                    />

                    {unread} unread
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-ok">
                    <CheckCheck
                      className="size-3.5"
                      aria-hidden="true"
                    />

                    All shown notifications read
                  </span>
                )}
              </div>
            ) : null}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
