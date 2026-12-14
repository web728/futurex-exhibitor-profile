import { notFound } from "@/server/errors";
export function engagementEnabled() { return process.env.EVENT_ENGAGEMENT_ENABLED === "true"; }
export function nativeRegistrationEnabled() { return engagementEnabled() && process.env.VISITOR_NEW_REGISTRATION_ENABLED === "true"; }
export function assertEngagementEnabled() {
  if (!engagementEnabled()) throw notFound("Visitor engagement is disabled by the organizer. Contact support.");
}
