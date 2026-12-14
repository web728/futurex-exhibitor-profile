import { afterEach, describe, expect, it, vi } from "vitest";
import { assertEngagementEnabled, engagementEnabled, nativeRegistrationEnabled } from "@/server/engagement-enabled";

afterEach(() => vi.unstubAllEnvs());

describe("visitor module activation", () => {
  it.each([undefined, "", "false", "TRUE"])("defaults to disabled for %s", (value) => {
    vi.stubEnv("EVENT_ENGAGEMENT_ENABLED", value);
    vi.stubEnv("VISITOR_NEW_REGISTRATION_ENABLED", "true");
    expect(engagementEnabled()).toBe(false);
    expect(nativeRegistrationEnabled()).toBe(false);
    expect(() => assertEngagementEnabled()).toThrow();
  });
  it("allows explicit activation without enabling duplicate registration", () => {
    vi.stubEnv("EVENT_ENGAGEMENT_ENABLED", "true");
    vi.stubEnv("VISITOR_NEW_REGISTRATION_ENABLED", "false");
    expect(engagementEnabled()).toBe(true);
    expect(nativeRegistrationEnabled()).toBe(false);
    expect(() => assertEngagementEnabled()).not.toThrow();
  });
});
