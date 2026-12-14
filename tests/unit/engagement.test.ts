import { describe, expect, it } from "vitest";
import { ACCESS_PATTERN, BADGE_PATTERN, cosineSimilarity, dayInZone, keywordScore, leadTemperature, scanBucket, parseWarpBayBadge, isSupportedVisitorBadge } from "@/lib/engagement";
describe("visitor engagement pure rules", () => {
  it("keeps QR credentials separate from private visitor access", () => {
    expect(BADGE_PATTERN.test(`FXV1.${"a".repeat(32)}`)).toBe(true);
    expect(BADGE_PATTERN.test("name@example.com")).toBe(false);
    expect(ACCESS_PATTERN.test("a".repeat(43))).toBe(true);
    expect(ACCESS_PATTERN.test(`FXV1.${"a".repeat(32)}`)).toBe(false);
  });
  it("uses deterministic keyword and semantic scores", () => {
    expect(keywordScore("Mining pumps pumps", "Industrial mining pumps")).toBe(2);
    expect(cosineSimilarity([1,0], [1,0])).toBe(1);
    expect(cosineSimilarity([1,0], [0,1])).toBe(0);
    expect(cosineSimilarity([0,0], [0,0])).toBe(0);
    expect(leadTemperature(5)).toBe("Hot");
    expect(leadTemperature(0)).toBe("Unrated");
  });
  it("uses IST days and deterministic short deduplication buckets", () => {
    expect(dayInZone(new Date("2027-01-07T20:00:00Z"), "Asia/Kolkata")).toBe("2027-01-08");
    expect(scanBucket(new Date("2027-01-07T05:00:01Z"))).toBe(scanBucket(new Date("2027-01-07T05:00:10Z")));
    expect(scanBucket(new Date("2027-01-08T05:00:01Z"))).not.toBe(scanBucket(new Date("2027-01-07T05:00:01Z")));
  });
});

describe("Warp Bay OMI 2027 badge format", () => {
  const raw = ["5OM&IIE27WBTEST01", "0123456789ABCDEF01234567", "Synthetic Visitor", "Buyer", "Example Company"].join("\t");
  it("decodes five tab-separated fields and never invents contact details", () => {
    expect(parseWarpBayBadge(raw)).toEqual({ code: "5OM&IIE27WBTEST01", id: "0123456789ABCDEF01234567", name: "Synthetic Visitor", designation: "Buyer", company: "Example Company" });
    expect(isSupportedVisitorBadge(raw)).toBe(true);
    expect(isSupportedVisitorBadge(`FXV1.${"A".repeat(32)}`)).toBe(true);
    expect(parseWarpBayBadge(raw.replace("Buyer", ""))?.designation).toBe("");
  });
  it("rejects unsupported events, malformed identifiers, extra columns, controls and oversized data", () => {
    for (const invalid of [raw.replace("5OM&IIE27WB", "OTHERWB"), raw.replace("0123456789ABCDEF01234567", "123"), raw + "\textra", raw.replace("Synthetic Visitor", "Bad\nName"), raw.replace("Example Company", ""), raw.replace("Synthetic Visitor", "x".repeat(121)), "https://example.org", null]) expect(parseWarpBayBadge(invalid)).toBeNull();
  });
});
