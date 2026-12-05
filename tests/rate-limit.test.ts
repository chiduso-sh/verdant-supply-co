/**
 * The pure half of the rate limiter: which address a request counts
 * against, and which window it falls in. The counting itself runs against
 * real Postgres in api-device-auth.test.ts.
 */

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  clientAddress,
  limitBucket,
  secondsUntilReset,
  windowStartFor,
} from "../lib/rate-limit";

const headers = (init: Record<string, string>) => new Headers(init);

describe("clientAddress", () => {
  test("prefers Vercel's own header, which a proxy in front cannot overwrite", () => {
    assert.equal(
      clientAddress(
        headers({
          "x-vercel-forwarded-for": "203.0.113.7",
          "x-real-ip": "198.51.100.1",
          "x-forwarded-for": "198.51.100.2",
        }),
      ),
      "203.0.113.7",
    );
  });

  test("falls back to x-real-ip, then the first x-forwarded-for entry", () => {
    assert.equal(clientAddress(headers({ "x-real-ip": "198.51.100.1" })), "198.51.100.1");
    assert.equal(
      clientAddress(headers({ "x-forwarded-for": " 198.51.100.2 , 10.0.0.1" })),
      "198.51.100.2",
    );
  });

  test("no address at all is one shared bucket, not a free pass", () => {
    assert.equal(clientAddress(headers({})), "unknown");
    assert.equal(clientAddress(headers({ "x-forwarded-for": " , " })), "unknown");
  });
});

describe("limitBucket", () => {
  test("an IPv4 address is its own bucket", () => {
    assert.equal(limitBucket("203.0.113.7"), "203.0.113.7");
  });

  test("an IPv6 address is reduced to its /64, however it is written", () => {
    const expected = "2001:db8:1:2::/64";
    assert.equal(limitBucket("2001:db8:1:2::1"), expected);
    assert.equal(limitBucket("2001:0DB8:0001:0002:ffff:ffff:ffff:ffff"), expected);
    assert.equal(limitBucket("2001:db8:1:2:3:4:5:6"), expected);
    assert.equal(limitBucket("fe80::1%eth0"), "fe80:0:0:0::/64");
    assert.equal(limitBucket("::1"), "0:0:0:0::/64");
  });

  test("an IPv4-mapped IPv6 address counts as the IPv4 address", () => {
    assert.equal(limitBucket("::ffff:203.0.113.7"), "203.0.113.7");
  });

  test("anything else is kept but capped, so a header cannot make a huge key", () => {
    assert.equal(limitBucket("unknown"), "unknown");
    assert.equal(limitBucket("x".repeat(500)).length, 64);
  });
});

describe("windows", () => {
  const tenMinutes = 10 * 60 * 1000;

  test("a window starts on a whole multiple of its length", () => {
    const now = Date.UTC(2026, 11, 5, 12, 34, 56);
    assert.equal(
      windowStartFor(now, tenMinutes).toISOString(),
      "2026-12-05T12:30:00.000Z",
    );
  });

  test("seconds until reset rounds up and is never zero", () => {
    const start = Date.UTC(2026, 11, 5, 12, 30, 0);
    assert.equal(secondsUntilReset(start, tenMinutes), 600);
    assert.equal(secondsUntilReset(start + 599_500, tenMinutes), 1);
    assert.equal(secondsUntilReset(start + 4 * 60_000 + 1, tenMinutes), 360);
  });
});
