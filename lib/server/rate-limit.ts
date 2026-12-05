/**
 * Rate limiting, the counting half: one atomic upsert in Postgres.
 *
 * Counting in the database we already have means no new vendor, and no new
 * credentials to manage. The cost is one write per limited request. That is
 * why only the endpoint that writes a row per call is limited. On an
 * endpoint that only reads, the counter would cost more than the request it
 * guards. See the README's "Rate limiting" section.
 */

import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { rateLimits } from "@/lib/db/schema";
import {
  clientAddress,
  limitBucket,
  secondsUntilReset,
  windowStartFor,
  type RateLimit,
} from "@/lib/rate-limit";
import { ApiError } from "@/lib/server/http";

/**
 * Counts this request against its address, and throws a 429 once the address
 * is over the limit.
 *
 * One row per scope and address, reused across windows. The upsert either
 * adds one to the count, or resets it to 1 if the stored window is over.
 * Because that is a single statement, two requests racing each other cannot
 * both read the same count and both slip under the limit.
 *
 * Refused requests are still counted. That costs nothing extra (the write
 * has already happened) and it means hammering does not shorten the wait.
 */
export async function enforceRateLimit(
  request: Request,
  limit: RateLimit,
): Promise<void> {
  const now = Date.now();
  const key = `${limit.scope}:${limitBucket(clientAddress(request.headers))}`;
  const windowStart = windowStartFor(now, limit.windowMs);

  const [row] = await db
    .insert(rateLimits)
    .values({ key, windowStart, count: 1 })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`CASE WHEN ${rateLimits.windowStart} = excluded.window_start THEN ${rateLimits.count} + 1 ELSE 1 END`,
        windowStart: sql`excluded.window_start`,
      },
    })
    .returning({ count: rateLimits.count });

  if (row.count <= limit.max) return;

  const seconds = secondsUntilReset(now, limit.windowMs);
  const minutes = Math.ceil(seconds / 60);
  throw new ApiError(
    429,
    `Too many attempts from this network. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`,
    "rate_limited",
    { "retry-after": String(seconds) },
  );
}
