import { describe, expect, it } from "vitest";
import { argon2id, argon2Verify } from "hash-wasm";
import { hashPassword, verifyPassword, burnPasswordCheck } from "@/server/security/crypto";

const password = "Compat-Test-Password-42";
const options = { parallelism: 1, iterations: 2, memorySize: 19456, hashLength: 32 };

describe("Argon2id implementation compatibility", () => {
  it("verifies hashes created by the original implementation", async () => {
    const hash = await argon2id({ password, salt: new Uint8Array(16).fill(7), ...options, outputType: "encoded" });
    expect(await verifyPassword(hash, password)).toBe(true);
    expect(await verifyPassword(hash, "Wrong-Password-42")).toBe(false);
  }, 60_000);

  it("produces hashes readable by the original implementation", async () => {
    const hash = await hashPassword(password);
    expect(await argon2Verify({ password, hash })).toBe(true);
    expect(await verifyPassword(hash, password)).toBe(true);
  }, 60_000);

  it("rejects unsupported hashes without masking an operational error", async () => {
    await expect(verifyPassword("unsupported", password)).rejects.toThrow();
    expect(await verifyPassword(null, password)).toBe(false);
    await expect(burnPasswordCheck(password)).resolves.toBeUndefined();
  }, 60_000);
});
