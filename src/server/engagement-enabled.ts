import { notFound } from "@/server/errors";
export function engagementEnabled() { return process.env.EVENT_ENGAGEMENT_ENABLED !== "false"; }
export function nativeRegistrationEnabled() { return process.env.VISITOR_NEW_REGISTRATION_ENABLED === "true"; }
export function assertEngagementEnabled() {
  if (!engagementEnabled()) throw notFound("Visitor engagement is disabled by the organizer. Contact support.");
}
