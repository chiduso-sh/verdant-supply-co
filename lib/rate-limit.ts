/**
 * Rate limiting, the pure half: which address a request counts against, and
 * which window it falls in. The counting lives in lib/server/rate-limit.ts.
 *
 * The scheme is a fixed window: a counter per address that resets when the
 * clock crosses a multiple of the window length. It lets through up to twice
 * the limit across a window boundary, which is fine here. The goal is to cap
 * what one address can cost, not to meter it precisely.
 */

export type RateLimit = {
  /** Names the counter, so two limits on one address never share a count. */
  scope: string;
  /** Requests allowed per window. */
  max: number;
  windowMs: number;
};

/**
 * Opening a device pairing: POST /api/auth/device.
 *
 * Someone pairing a phone needs one or two attempts. Ten per ten minutes
 * leaves room for several people behind one carrier NAT or office network,
 * while capping a flood from one address at 60 rows an hour instead of
 * whatever the attacker's bandwidth allows.
 */
export const PAIRING_LIMIT: RateLimit = {
  scope: "pairing",
  max: 10,
  windowMs: 10 * 60 * 1000,
};

/**
 * The caller's address, as Vercel reports it.
 *
 * `x-vercel-forwarded-for` comes first because Vercel's docs say a proxy in
 * front of Vercel can overwrite `x-forwarded-for` but not this one. The
 * others are fallbacks for hosts that are not Vercel.
 *
 * A request with no address at all gets the shared bucket "unknown" rather
 * than skipping the limit. Otherwise stripping the headers would be a way
 * around it.
 */
export function clientAddress(headers: Headers): string {
  const candidates = [
    headers.get("x-vercel-forwarded-for"),
    headers.get("x-real-ip"),
    headers.get("x-forwarded-for"),
  ];

  for (const value of candidates) {
    // A forwarded-for list is "client, proxy1, proxy2". The client is first.
    const first = value?.split(",")[0]?.trim();
    if (first) return first;
  }
  return "unknown";
}

const MAX_BUCKET_LENGTH = 64;

/**
 * The bucket an address counts against.
 *
 * IPv4 addresses count one by one. IPv6 addresses count by /64, because a
 * single home connection is usually handed a whole /64. Counting each
 * address would let one household rotate through 2^64 fresh allowances.
 */
export function limitBucket(address: string): string {
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(address);
  if (mapped) return mapped[1];

  const groups = expandIPv6(address);
  if (groups) return `${groups.slice(0, 4).join(":")}::/64`;

  return address.slice(0, MAX_BUCKET_LENGTH);
}

/** The eight groups of an IPv6 address, without leading zeros, or null. */
function expandIPv6(address: string): string[] | null {
  const bare = address.split("%")[0].toLowerCase();
  if (!bare.includes(":") || !/^[0-9a-f:]+$/.test(bare)) return null;

  const halves = bare.split("::");
  if (halves.length > 2) return null;

  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;

  const groups = [...head, ...Array(Math.max(missing, 0)).fill("0"), ...tail];
  if (groups.some((group) => group.length < 1 || group.length > 4)) return null;

  return groups.map((group) => parseInt(group, 16).toString(16));
}

/** When the window holding `now` began. */
export function windowStartFor(now: number, windowMs: number): Date {
  return new Date(Math.floor(now / windowMs) * windowMs);
}

/** Whole seconds until the window holding `now` ends, for `Retry-After`. */
export function secondsUntilReset(now: number, windowMs: number): number {
  const end = windowStartFor(now, windowMs).getTime() + windowMs;
  return Math.max(1, Math.ceil((end - now) / 1000));
}
