import { afterEach, describe, expect, it, vi } from "vitest";
import { lookupWebsiteRegistration, checkWebsiteRegistration, listWebsiteRegistrations } from "@/server/services/registration-source";

const event = "0123456789abcdef01234567";
const badge = { id: "0123456789ABCDEF01234567", name: "Test Buyer", company: "Test Company", designation: "Manager" };
function setup() {
  vi.stubEnv("FUTUREX_VISITOR_SOURCE_URL", "https://example.test/api/internal/visitor-directory");
  vi.stubEnv("FUTUREX_VISITOR_SYNC_SECRET", "a".repeat(64));
  vi.stubEnv("FUTUREX_VISITOR_SOURCE_EVENT_ID", event);
  vi.stubEnv("FUTUREX_WARPBAY_ID_CONFIRMED", "false");
}
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
describe("website visitor registration connection", () => {
  it("does not call a source for the wrong event or before mapping confirmation", async () => {
    setup(); const fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock);
    expect(await lookupWebsiteRegistration(event, badge)).toBeNull();
    expect(await lookupWebsiteRegistration("another-event", badge)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("supports a read-only mapping check and refuses automatic linking until enabled", async () => {
    setup();
    const profile = { matched: true, registrationId: event, ...badge, email: "buyer@example.test", phone: "+919000000000", interests: "Mining", shareContact: false };
    const fetchMock = vi.fn(async () => Response.json(profile)); vi.stubGlobal("fetch", fetchMock);
    expect(await checkWebsiteRegistration(event, badge)).toMatchObject({ registrationId: event, shareContact: false });
    vi.stubEnv("FUTUREX_WARPBAY_ID_CONFIRMED", "true");
    expect(await lookupWebsiteRegistration(event, badge)).toMatchObject({ email: "buyer@example.test" });
  });
  it("keeps no-match and unavailable-source outcomes separate", async () => {
    setup(); vi.stubEnv("FUTUREX_WARPBAY_ID_CONFIRMED", "true");
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ matched: false })));
    expect(await lookupWebsiteRegistration(event, badge)).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 503 })));
    await expect(lookupWebsiteRegistration(event, badge)).rejects.toMatchObject({ status: 503 });
  });
  it("validates the admin source roster response and paginates", async () => {
    setup(); vi.stubGlobal("fetch", vi.fn(async () => Response.json({ rows: [], nextCursor: null })));
    expect(await listWebsiteRegistrations(event)).toEqual({ rows: [], nextCursor: null });
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ rows: null })));
    await expect(listWebsiteRegistrations(event)).rejects.toMatchObject({ status: 503 });
  });
});
