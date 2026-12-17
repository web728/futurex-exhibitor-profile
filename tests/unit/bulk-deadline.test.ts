import { describe, expect, it, vi } from "vitest";
import { Types } from "mongoose";
import { toISTLocalInput } from "@/lib/dates";
import type { Actor } from "@/server/actor";

const fake = vi.hoisted(() => ({
  getConfig: vi.fn(),
  updateOne: vi.fn(),
  audit: vi.fn(),
}));
vi.mock("@/server/models", () => ({
  EventConfig: { updateOne: fake.updateOne },
  Asset: {}, CatalogueItem: {}, Event: {},
}));
vi.mock("@/server/services/event", () => ({ getConfig: fake.getConfig, termsVersionStamp: vi.fn() }));
vi.mock("@/server/audit", () => ({ audit: fake.audit }));
import { extendFormDeadlines } from "@/server/services/config";

describe("extend all earlier deadlines", () => {
  it("updates an event atomically without changing later or open deadlines", async () => {
    const actor: Actor = { role: "super_admin", eventId: new Types.ObjectId().toString(), userId: new Types.ObjectId().toString(), name: "Admin", email: "admin@example.com", companyId: null };
    const early = new Date(Date.now() - 86400_000);
    const later = new Date(Date.now() + 7 * 86400_000);
    const requested = toISTLocalInput(new Date(Date.now() + 3 * 86400_000));
    fake.getConfig.mockResolvedValue({ version: 4, deadlines: { design: early, fascia: early, power: later, badges: null } });
    fake.updateOne.mockResolvedValue({ matchedCount: 1 });
    expect(await extendFormDeadlines(actor, 4, requested)).toEqual({ extended: 2 });
    expect(fake.updateOne).toHaveBeenCalledWith(
      { eventId: new Types.ObjectId(actor.eventId), version: 4 },
      { $set: { "deadlines.design": new Date(requested + ":00+05:30"), "deadlines.fascia": new Date(requested + ":00+05:30"), updatedBy: new Types.ObjectId(actor.userId) }, $inc: { version: 1 } },
    );
    await expect(extendFormDeadlines({ ...actor, role: "admin" }, 4, requested)).rejects.toThrow(/super admin/i);
    await expect(extendFormDeadlines(actor, 3, requested)).rejects.toThrow(/changed/i);
    await expect(extendFormDeadlines(actor, 4, "2020-01-01T12:00")).rejects.toThrow(/future/i);
    expect(fake.updateOne).toHaveBeenCalledTimes(1);
  });
});
