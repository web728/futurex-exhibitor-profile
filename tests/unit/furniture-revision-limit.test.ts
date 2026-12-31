import { describe, expect, it } from "vitest";
import { furnitureSubmissionCount, furnitureSubmissionsRemaining } from "@/lib/furniture-revision-limit";

describe("one-time furniture revision", () => {
  it("permits initial submission and one revision, then closes", () => {
    expect([0, 1, 2, 5].map(furnitureSubmissionsRemaining)).toEqual([2, 1, 0, 0]);
  });
  it("does not count organizer edits for legacy records", () => {
    expect(furnitureSubmissionCount(3, undefined, 2)).toBe(1);
    expect(furnitureSubmissionsRemaining(furnitureSubmissionCount(5, undefined, 3))).toBe(0);
  });
  it("uses persisted count instead of the total revision number", () => {
    expect(furnitureSubmissionCount(9, 1, 1)).toBe(1);
    expect(furnitureSubmissionCount(3, 0, 0)).toBe(0);
  });
  it("does not award additional attempts when legacy history is incomplete", () => {
    expect(furnitureSubmissionsRemaining(furnitureSubmissionCount(3, undefined))).toBe(0);
  });
});
