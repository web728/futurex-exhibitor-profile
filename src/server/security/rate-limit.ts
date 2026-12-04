
import { RateLimit } from "@/server/models";
import { rateLimited } from "@/server/errors";
import { sha256Hex } from "./crypto";

/**
 * Fixed-window rate limiter stored in MongoDB.
 * Keys are hashed so emails and IP addresses
 * are not stored in clear text.
 */
export async function consumeRateLimit(
  scope: string,
  identity: string,
  limit: number,
  windowSeconds: number,
): Promise<number> {
  const windowStart = Math.floor(
    Date.now() / 1000 / windowSeconds,
  );

  const id = `${scope}:${sha256Hex(
    identity.toLowerCase(),
  )}:${windowStart}`;

  const expiresAt = new Date(
    (windowStart + 1) *
      windowSeconds *
      1000,
  );

  const doc = await RateLimit.findOneAndUpdate(
    {
      _id: id,
    },
    {
      $inc: {
        count: 1,
      },

      $setOnInsert: {
        expiresAt,
      },
    },
    {
      upsert: true,

      returnDocument: "after",

      lean: true,
    },
  );

  const count = doc?.count ?? 1;

  if (count > limit) {
    throw rateLimited();
  }

  return limit - count;
}

export async function resetRateLimit(
  scope: string,
  identity: string,
  windowSeconds: number,
) {
  const windowStart = Math.floor(
    Date.now() / 1000 / windowSeconds,
  );

  await RateLimit.deleteOne({
    _id: `${scope}:${sha256Hex(
      identity.toLowerCase(),
    )}:${windowStart}`,
  });
}
