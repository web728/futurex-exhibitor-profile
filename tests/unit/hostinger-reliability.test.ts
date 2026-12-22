import { describe, expect, it } from "vitest";
import { backgroundOutboxEnabled, outboxPollMs } from "@/server/messaging/background";
import { isR2Endpoint } from "@/server/storage";

describe("Hostinger background queue settings", () => {
  it("only enables for explicitly configured production Node deployments, not builds or Workers", () => {
    const e: NodeJS.ProcessEnv = { NODE_ENV: "production", OUTBOX_BACKGROUND_WORKER: "true" };
    expect(backgroundOutboxEnabled(e)).toBe(true);
    expect(backgroundOutboxEnabled({ ...e, NEXT_PHASE: "phase-production-build" })).toBe(false);
    expect(backgroundOutboxEnabled({ ...e, CF_REQUEST_DB: "true" })).toBe(false);
    expect(backgroundOutboxEnabled({ ...e, NODE_ENV: "development" })).toBe(false);
    expect(backgroundOutboxEnabled({ NODE_ENV: "production" })).toBe(false);
  });
  it("handles missing, invalid and extreme polling settings", () => {
    expect(outboxPollMs("5")).toBe(5000);
    expect(outboxPollMs("30")).toBe(30000);
    for (const value of [undefined, "NaN", "0", "-5", "9999"]) expect(outboxPollMs(value)).toBe(10000);
  });
});
describe("S3 storage compatibility", () => {
  it("recognizes only genuine HTTPS R2 API endpoints", () => {
    expect(isR2Endpoint("https://account.r2.cloudflarestorage.com")).toBe(true);
    expect(isR2Endpoint("https://account.eu.r2.cloudflarestorage.com")).toBe(true);
    expect(isR2Endpoint("https://account.r2.cloudflarestorage.com.attacker.example")).toBe(false);
    expect(isR2Endpoint("https://s3.amazonaws.com")).toBe(false);
    expect(isR2Endpoint("http://account.r2.cloudflarestorage.com")).toBe(false);
    expect(isR2Endpoint("not a url")).toBe(false);
  });
});

import { vi } from "vitest";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { S3Storage } from "@/server/storage";

describe("small upload request construction", () => {
  it("omits unsupported SSE-S3 headers on R2, but retains them on AWS", async () => {
    const send = vi.spyOn(S3Client.prototype, "send").mockImplementation(async () => ({}));
    try {
      const options = { region: "auto", accessKeyId: "test", secretAccessKey: "test" };
      const data = Buffer.alloc(90 * 1024);
      await new S3Storage("bucket", { ...options, endpoint: "https://account.r2.cloudflarestorage.com" }).put("test/file.pdf", data, "application/pdf");
      await new S3Storage("bucket", { ...options, region: "us-east-1" }).put("test/file.pdf", data, "application/pdf");
      const first = send.mock.calls[0][0] as PutObjectCommand;
      const second = send.mock.calls[1][0] as PutObjectCommand;
      expect(first.input.Body).toBe(data);
      expect(first.input.ServerSideEncryption).toBeUndefined();
      expect(second.input.ServerSideEncryption).toBe("AES256");
    } finally { send.mockRestore(); }
  });
});
