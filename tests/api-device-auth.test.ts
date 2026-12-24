/**
 * Device pairing, end to end, and device sign-out.
 *
 * Approval is a server action on /link, which a route handler cannot reach.
 * So these tests call `approvePairing` / `denyPairing` from
 * lib/server/device-auth directly, the same functions the action calls.
 *
 * What is guarded here:
 * - One approval mints exactly one token, and the token belongs to the
 *   approver.
 * - A denied, expired, consumed or unknown pairing never yields a token.
 * - A user can only list and revoke their own devices.
 * - One network address cannot open pairings without limit.
 */

import assert from "node:assert/strict";
import { before, beforeEach, describe, test } from "node:test";
import { eq } from "drizzle-orm";
import { apiTokens, deviceAuthRequests, rateLimits } from "../lib/db/schema";
import { PAIRING_LIMIT } from "../lib/rate-limit";
import { hashToken } from "../lib/tokens";
import { call, startHarness, type Harness } from "./support/api-harness";

let h: Harness;
let device: typeof import("../app/api/auth/device/route");
let tokenRoute: typeof import("../app/api/auth/device/token/route");
let signout: typeof import("../app/api/auth/device/signout/route");
let me: typeof import("../app/api/me/route");
let pairing: typeof import("../lib/server/device-auth");

before(async () => {
  h = await startHarness();
  device = await import("../app/api/auth/device/route");
  tokenRoute = await import("../app/api/auth/device/token/route");
  signout = await import("../app/api/auth/device/signout/route");
  me = await import("../app/api/me/route");
  pairing = await import("../lib/server/device-auth");
});

beforeEach(() => h.reset());

const start = (body: Record<string, unknown> = { deviceName: "Pixel" }) =>
  call(device.POST, { method: "POST", path: "/api/auth/device", body });

const poll = (deviceCode: string) =>
  call(tokenRoute.POST, { method: "POST", body: { deviceCode } });

describe("pairing", () => {
  test("start returns a code, a /link URL on the request origin, and stores only a hash", async () => {
    const res = await start();
    assert.equal(res.status, 201);
    // Displayed as XXXX-XXXX, from an alphabet with no 0/O/1/I/L.
    assert.match(res.json.userCode, /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/);
    assert.equal(res.json.verificationUri, "http://shop.test/link");
    assert.equal(
      res.json.verificationUriComplete,
      `http://shop.test/link?code=${res.json.userCode}`,
    );

    const [row] = await h.db.select().from(deviceAuthRequests);
    assert.equal(row.deviceCodeHash, await hashToken(res.json.deviceCode));
    assert.notEqual(row.deviceCodeHash, res.json.deviceCode);
  });

  test("AUTH_URL wins over the request origin for the /link URL", async (t) => {
    process.env.AUTH_URL = "https://shop.example";
    t.after(() => delete process.env.AUTH_URL);
    const res = await start();
    assert.equal(res.json.verificationUri, "https://shop.example/link");
  });

  test("the device name is truncated to 80 characters", async () => {
    await start({ deviceName: "x".repeat(500) });
    const [row] = await h.db.select().from(deviceAuthRequests);
    assert.equal(row.deviceName?.length, 80);
  });

  test("a hostile device name is cleaned before it is stored", async () => {
    const res = await start({ deviceName: "  Pixel\u0000 \u202E8\n Pro\u200B " });
    assert.equal(res.status, 201);
    const [row] = await h.db.select().from(deviceAuthRequests);
    assert.equal(row.deviceName, "Pixel 8 Pro");
  });

  test("a device name with nothing readable in it is stored as none", async () => {
    assert.equal((await start({ deviceName: "\u200B\u3164 --- " })).status, 201);
    const [row] = await h.db.select().from(deviceAuthRequests);
    assert.equal(row.deviceName, null);
  });

  test("full flow: pending, approve, exchange once, then the token works", async () => {
    const user = await h.createUser({ email: "phone@example.test" });
    const { deviceCode, userCode } = (await start()).json;

    const pending = await poll(deviceCode);
    assert.equal(pending.status, 202);
    assert.equal(pending.json.status, "pending");

    const approved = await pairing.approvePairing(userCode, user.id);
    assert.deepEqual(approved, { ok: true, deviceName: "Pixel" });

    const exchanged = await poll(deviceCode);
    assert.equal(exchanged.status, 200);
    assert.equal(exchanged.json.status, "approved");

    const whoami = await call(me.GET, { token: exchanged.json.token });
    assert.equal(whoami.json.user.id, user.id);
    assert.equal(whoami.json.via, "bearer");

    const again = await poll(deviceCode);
    assert.equal(again.status, 410, "a pairing must be single-use");
    assert.equal((await h.db.select().from(apiTokens)).length, 1);
  });

  test("the user code is accepted however it is typed", async () => {
    const user = await h.createUser();
    const { userCode } = (await start()).json;
    const typed = `${userCode.slice(0, 4).toLowerCase()}-${userCode.slice(4).toLowerCase()}`;
    assert.equal((await pairing.approvePairing(typed, user.id)).ok, true);
  });

  test("a second approval of the same code fails and does not rebind it", async () => {
    const first = await h.createUser();
    const second = await h.createUser();
    const { deviceCode, userCode } = (await start()).json;

    assert.equal((await pairing.approvePairing(userCode, first.id)).ok, true);
    assert.equal((await pairing.approvePairing(userCode, second.id)).ok, false);

    const exchanged = await poll(deviceCode);
    const whoami = await call(me.GET, { token: exchanged.json.token });
    assert.equal(whoami.json.user.id, first.id);
  });

  test("a denied pairing is a 403 and cannot then be approved", async () => {
    const user = await h.createUser();
    const { deviceCode, userCode } = (await start()).json;

    assert.deepEqual(await pairing.denyPairing(userCode), { ok: true });
    assert.equal((await pairing.approvePairing(userCode, user.id)).ok, false);

    const res = await poll(deviceCode);
    assert.equal(res.status, 403);
    assert.equal(res.json.code, "denied");
  });

  test("an expired pairing is a 410 and cannot be approved", async () => {
    const user = await h.createUser();
    const { deviceCode, userCode } = (await start()).json;
    await h.db
      .update(deviceAuthRequests)
      .set({ expiresAt: new Date(Date.now() - 1000) });

    assert.equal((await pairing.approvePairing(userCode, user.id)).ok, false);
    const res = await poll(deviceCode);
    assert.equal(res.status, 410);
    assert.equal(res.json.code, "expired");
  });

  test("an approval that expires before the exchange mints nothing", async () => {
    const user = await h.createUser();
    const { deviceCode, userCode } = (await start()).json;
    await pairing.approvePairing(userCode, user.id);
    await h.db
      .update(deviceAuthRequests)
      .set({ expiresAt: new Date(Date.now() - 1000) });

    assert.equal((await poll(deviceCode)).status, 410);
    assert.equal((await h.db.select().from(apiTokens)).length, 0);
  });

  test("an unknown device code is a 404; a missing one is a 400", async () => {
    assert.equal((await poll("made-up")).status, 404);
    const missing = await call(tokenRoute.POST, { method: "POST", body: {} });
    assert.equal(missing.status, 400);
  });

  test("starting a pairing sweeps expired ones", async () => {
    await start();
    await h.db
      .update(deviceAuthRequests)
      .set({ expiresAt: new Date(Date.now() - 1000) });
    await start();
    assert.equal((await h.db.select().from(deviceAuthRequests)).length, 1);
  });
});

describe("pairing rate limit", () => {
  const from = (address: string, headers: Record<string, string> = {}) =>
    call(device.POST, {
      method: "POST",
      path: "/api/auth/device",
      headers: { "x-vercel-forwarded-for": address, ...headers },
      body: { deviceName: "Pixel" },
    });

  const fillWindow = async (address: string) => {
    for (let i = 0; i < PAIRING_LIMIT.max; i += 1) {
      assert.equal((await from(address)).status, 201, `pairing ${i + 1} should pass`);
    }
  };

  test("one pairing past the limit is a 429 that stores nothing", async () => {
    await fillWindow("203.0.113.7");

    const res = await from("203.0.113.7");
    assert.equal(res.status, 429);
    assert.equal(res.json.code, "rate_limited");
    const retryAfter = Number(res.headers.get("retry-after"));
    assert.ok(
      Number.isInteger(retryAfter) && retryAfter > 0 && retryAfter <= PAIRING_LIMIT.windowMs / 1000,
      `retry-after should be whole seconds within the window, got ${res.headers.get("retry-after")}`,
    );
    assert.equal(
      (await h.db.select().from(deviceAuthRequests)).length,
      PAIRING_LIMIT.max,
      "a refused pairing must not write a pairing row",
    );
  });

  test("a 429 still carries the CORS headers, so Expo web can read the message", async () => {
    await fillWindow("203.0.113.7");
    const origin = "http://localhost:8081";
    const res = await from("203.0.113.7", { origin });
    assert.equal(res.status, 429);
    assert.equal(res.headers.get("access-control-allow-origin"), origin);
  });

  test("another address has its own allowance", async () => {
    await fillWindow("203.0.113.7");
    assert.equal((await from("198.51.100.20")).status, 201);
  });

  test("the allowance comes back when the window rolls over", async () => {
    await fillWindow("203.0.113.7");
    await h.db.update(rateLimits).set({
      windowStart: new Date(Date.now() - PAIRING_LIMIT.windowMs - 1000),
    });
    assert.equal((await from("203.0.113.7")).status, 201);
  });

  test("addresses in one IPv6 /64 share an allowance", async () => {
    // One home connection is handed a whole /64, so rotating the low bits
    // must not buy a fresh allowance.
    for (let i = 0; i < PAIRING_LIMIT.max; i += 1) {
      assert.equal((await from(`2001:db8:1:2::${(i + 1).toString(16)}`)).status, 201);
    }
    assert.equal((await from("2001:db8:1:2:ffff:ffff:ffff:ffff")).status, 429);
    assert.equal((await from("2001:db8:1:3::1")).status, 201, "a different /64 is separate");
  });
});

describe("device sign-out", () => {
  test("a device can revoke its own token, which then stops working", async () => {
    const user = await h.createUser();
    const { token, tokenId } = await h.issueToken(user.id);

    const res = await call(signout.POST, { method: "POST", token });
    assert.deepEqual(res.json, { ok: true, tokenId });
    assert.equal((await call(me.GET, { token })).status, 401);
  });

  test("the web can revoke a device by id", async () => {
    const user = await h.createUser();
    const { token, tokenId } = await h.issueToken(user.id);
    h.signInWithCookie(user);

    const res = await call(signout.POST, { method: "POST", body: { tokenId } });
    assert.equal(res.status, 200);

    // Signed out of the browser too, so a dead bearer cannot fall back to
    // the cookie and mask the result.
    h.signInWithCookie(null);
    assert.equal((await call(me.GET, { token })).status, 401);
  });

  test("a cookie caller with no tokenId is a 400", async () => {
    const user = await h.createUser();
    h.signInWithCookie(user);
    const res = await call(signout.POST, { method: "POST" });
    assert.equal(res.status, 400);
    assert.equal(res.json.code, "no_token_id");
  });

  test("one user cannot revoke another user's device", async () => {
    const victim = await h.createUser();
    const attacker = await h.createUser();
    const { token: victimToken, tokenId: victimTokenId } = await h.issueToken(victim.id);
    const { token: attackerToken } = await h.issueToken(attacker.id);

    const res = await call(signout.POST, {
      method: "POST",
      token: attackerToken,
      body: { tokenId: victimTokenId },
    });
    assert.equal(res.status, 404);
    assert.equal((await call(me.GET, { token: victimToken })).status, 200);
  });

  test("revoking twice is a 404 the second time", async () => {
    const user = await h.createUser();
    const { tokenId } = await h.issueToken(user.id);
    h.signInWithCookie(user);

    await call(signout.POST, { method: "POST", body: { tokenId } });
    const again = await call(signout.POST, { method: "POST", body: { tokenId } });
    assert.equal(again.status, 404);
  });

  test("the device list holds only the caller's live tokens", async () => {
    const user = await h.createUser();
    const other = await h.createUser();
    const { tokenId: live } = await h.issueToken(user.id);
    await h.issueToken(user.id, { revokedAt: new Date() });
    await h.issueToken(user.id, { expiresAt: new Date(Date.now() - 1000) });
    await h.issueToken(other.id);
    h.signInWithCookie(user);

    const res = await call(signout.GET);
    assert.deepEqual(res.json.devices.map((d: { id: string }) => d.id), [live]);
    // The list must never expose a hash or a token.
    assert.deepEqual(Object.keys(res.json.devices[0]).sort(), [
      "createdAt",
      "deviceName",
      "expiresAt",
      "id",
      "lastUsedAt",
    ]);
  });

  test("revocation is a stamp, not a delete", async () => {
    const user = await h.createUser();
    const { token, tokenId } = await h.issueToken(user.id);
    await call(signout.POST, { method: "POST", token });

    const [row] = await h.db.select().from(apiTokens).where(eq(apiTokens.id, tokenId));
    assert.ok(row.revokedAt);
  });
});
