
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { argon2id, argon2Verify } from "hash-wasm";

// Argon2id parameters:
// Memory: 19 MiB
// Iterations: 2
// Parallelism: 1
// Output: 32 bytes
const ARGON_OPTIONS = {
  parallelism: 1,
  iterations: 2,
  memorySize: 19456,
  hashLength: 32,
};

export async function hashPassword(password: string): Promise<string> {
  return argon2id({
    password,
    salt: new Uint8Array(randomBytes(16)),
    ...ARGON_OPTIONS,
    outputType: "encoded",
  });
}

export async function verifyPassword(
  passwordHash: string | null | undefined,
  password: string
): Promise<boolean> {
  if (!passwordHash) return false;

  try {
    return await argon2Verify({
      password,
      hash: passwordHash,
    });
  } catch {
    return false;
  }
}

/** A valid-looking hash used to keep timing similar for unknown users. */
let dummyHash: Promise<string> | null = null;

export async function burnPasswordCheck(password: string) {
  dummyHash ??= hashPassword("dummy-password-for-timing-equalisation");
  await verifyPassword(await dummyHash, password);
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function sha256Hex(input: string | Buffer): string {
  return createHash("sha256").update(input).digest("hex");
}

export function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
}

export interface PasswordPolicyResult {
  ok: boolean;
  error?: string;
}

const COMMON = new Set([
  "password",
  "password123",
  "123456789",
  "qwertyuiop",
  "futurex123",
  "exhibitor1",
  "admin12345",
  "welcome123",
  "odisha2027",
]);

export function checkPasswordPolicy(
  password: string,
  email?: string
): PasswordPolicyResult {
  if (typeof password !== "string" || password.length < 10) {
    return { ok: false, error: "Password must be at least 10 characters." };
  }

  if (password.length > 128) {
    return { ok: false, error: "Password must be at most 128 characters." };
  }

  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return { ok: false, error: "Use at least one letter and one number." };
  }

  if (COMMON.has(password.toLowerCase())) {
    return { ok: false, error: "This password is too common." };
  }

  if (/^(.)\1+$/.test(password)) {
    return { ok: false, error: "This password is too simple." };
  }

  if (
    email &&
    password.toLowerCase().includes(email.split("@")[0].toLowerCase()) &&
    email.split("@")[0].length >= 4
  ) {
    return {
      ok: false,
      error: "Password must not contain your email name.",
    };
  }

  return { ok: true };
}

/** Human-friendly temporary password: 4 groups of 4 from an unambiguous alphabet + guaranteed digit. */
export function generateTemporaryPassword(): string {
  const alphabet =
    "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

  const bytes = randomBytes(16);
  let out = "";

  for (let i = 0; i < 16; i++) {
    out += alphabet[bytes[i] % alphabet.length];

    if (i % 4 === 3 && i < 15) {
      out += "-";
    }
  }

  return /\d/.test(out) ? out : `${out}7`;
}
