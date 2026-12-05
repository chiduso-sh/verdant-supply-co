# 0001 · Rate-limiting device pairing

## The problem

`POST /api/auth/device` is how the phone app starts signing in. Nobody is
signed in yet, so it has to be public, and every call writes a row to
`device_auth_request`. Anyone with `curl` in a loop could write rows as fast as
their connection allowed. Guessing a code was never the risk (the space is
31^8). The risk was rows piling up, and the Neon bill with them.

## What changes for you

One network address can open 10 pairings per 10 minutes. The 11th gets a
`429` with a `Retry-After` header and the message "Too many attempts from this
network. Try again in N minutes." The mobile app already shows the server's
`error` text, so it needs no change. A real person pairing a phone uses one or
two attempts, so normal use never meets the limit.

One deploy step: the new `rate_limit` table has to exist in Neon **before**
this merges, or every pairing returns a 500.

## Decisions and why

- **Count in Neon, as you chose.** No new vendor and no new credentials. The
  cost is one write per pairing request.
- **Only the pairing endpoint is limited, not the token-polling endpoint.**
  Polling only reads a row. Counting each poll in Postgres would add a write to
  a request that has none, so a flood would cost *more* with the limiter than
  without it. Floods on read-only routes belong at the edge (Vercel's
  firewall), which can drop them before any function runs. This drops one item
  from the original plan on purpose.
- **Fixed windows, not sliding ones.** Simpler, and one row per address. The
  catch is that a burst straddling a window boundary can get up to 20 through.
  That's fine for capping cost.
- **IPv6 counts by /64.** One home connection usually gets a whole /64. If each
  address counted on its own, one household could rotate through billions of
  fresh allowances.
- **The address comes from `x-vercel-forwarded-for`.** Vercel's docs say a
  proxy can overwrite `x-forwarded-for` but not this one. A request with no
  address shares one "unknown" bucket rather than skipping the limit.

## How it works

`enforceRateLimit()` runs first in the route. It does a single upsert: insert
`(key, window_start, 1)`, or, if the key exists, add one, resetting to 1 when
the stored window has ended. It reads back the count and throws a 429 if it is
over the limit.

The React analogy: `setCount(c => c + 1)` rather than `setCount(count + 1)`.
The update is computed from the stored value inside the database, so two
requests in flight can't both read 9 and both get through.

The pure parts (which header, /64 grouping, window arithmetic) live in
`lib/rate-limit.ts`. The database part lives in `lib/server/rate-limit.ts`.

## Tests

- 5 route tests in `tests/api-device-auth.test.ts`, on real Postgres
  (PGlite). They cover: the 11th call gets a 429 and writes nothing; the
  response still carries CORS headers; another address is unaffected; the
  allowance returns when the window rolls; one IPv6 /64 is one allowance.
- 9 unit tests in `tests/rate-limit.test.ts`.
- Each rule was broken in the source on purpose to confirm a test fails:
  removing the limiter, never resetting the window, an off-by-one on the
  limit, dropping `Retry-After`, skipping /64 grouping, and trusting
  `x-forwarded-for` first.

## Not in this PR

- Replacing the CORS wildcard with a list of allowed sites, and stricter
  `deviceName` checks. Those come in the next PR.
- Cleaning up `rate_limit`. Rows are reused, so the table grows with distinct
  addresses, not requests. A sweep can join the planned move of
  `sweepExpired()` off the request path.
- A live check that Vercel overwrites a forged `x-vercel-forwarded-for`.
  The docs imply it but don't promise it.
