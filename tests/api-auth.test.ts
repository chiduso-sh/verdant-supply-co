/**
 * Who the API thinks is calling, and the plumbing every route shares.
 *
 * Both credentials (Auth.js cookie, bearer token) have to resolve to the same
 * user. A dead, revoked or made-up token has to be worth nothing, and the
 * CORS headers must never include Allow-Credentials. See lib/server/http.ts
 * for why that last one matters.
 */

import assert from "node:assert/strict";
import { before, beforeEach, describe, test } from "node:test";
import { eq } from "drizzle-orm";
import { apiTokens } from "../lib/db/schema";
import { call, startHarness, type Harness } from "./support/api-harness";

let h: Harness;
let me: typeof import("../app/api/me/route");
let cart: typeof import("../app/api/cart/route");
let http: typeof import("../lib/server/http");

before(async () => {
  h = await startHarness();
  me = await import("../app/api/me/route");
  cart = await import("../app/api/cart/route");
  http = await import("../lib/server/http");
});

beforeEach(() => h.reset());

describe("caller resolution", () => {
  test("no credential is a 401 with the standard error shape", async () => {
    const res = await call(me.GET);
    assert.equal(res.status, 401);
    assert.deepEqual(res.json, {
      error: "You need to be signed in.",
      code: "unauthenticated",
    });
  });

  test("a cookie session resolves to that user", async () => {
    const user = await h.createUser({ email: "ada@example.test", name: "Ada" });
    h.signInWithCookie(user);

    const res = await call(me.GET);
    assert.equal(res.status, 200);
    assert.deepEqual(res.json, {
      user: { id: user.id, email: "ada@example.test", name: "Ada" },
      via: "cookie",
    });
  });

  test("a bearer token resolves to its owner, read from the user row", async () => {
    const user = await h.createUser({ email: "ada@example.test", name: "Ada" });
    const { token } = await h.issueToken(user.id);

    const res = await call(me.GET, { token });
    assert.equal(res.status, 200);
    assert.deepEqual(res.json, {
      user: { id: user.id, email: "ada@example.test", name: "Ada" },
      via: "bearer",
    });
  });

  test("a valid bearer token wins over a cookie for a different user", async () => {
    const cookieUser = await h.createUser();
    const tokenUser = await h.createUser();
    h.signInWithCookie(cookieUser);
    const { token } = await h.issueToken(tokenUser.id);

    const res = await call(me.GET, { token });
    assert.equal(res.json.user.id, tokenUser.id);
    assert.equal(res.json.via, "bearer");
  });

  test("an unknown token is a 401", async () => {
    await h.createUser();
    const res = await call(me.GET, { token: "not-a-real-token" });
    assert.equal(res.status, 401);
  });

  test("an expired token is a 401", async () => {
    const user = await h.createUser();
    const { token } = await h.issueToken(user.id, {
      expiresAt: new Date(Date.now() - 1000),
    });
    assert.equal((await call(me.GET, { token })).status, 401);
  });

  test("a revoked token is a 401", async () => {
    const user = await h.createUser();
    const { token } = await h.issueToken(user.id, { revokedAt: new Date() });
    assert.equal((await call(me.GET, { token })).status, 401);
  });

  test("using a token stamps lastUsedAt", async () => {
    const user = await h.createUser();
    const { token, tokenId } = await h.issueToken(user.id);

    await call(me.GET, { token });

    const [row] = await h.db
      .select({ lastUsedAt: apiTokens.lastUsedAt })
      .from(apiTokens)
      .where(eq(apiTokens.id, tokenId));
    assert.ok(row.lastUsedAt, "lastUsedAt should be set after first use");
  });

  test("every authenticated route rejects an anonymous caller", async () => {
    for (const handler of [cart.GET, cart.PUT, cart.DELETE]) {
      assert.equal((await call(handler, { method: "POST" })).status, 401);
    }
  });
});

describe("shared plumbing", () => {
  test("preflight is a 204 with CORS headers and never Allow-Credentials", () => {
    const res = http.OPTIONS();
    assert.equal(res.status, 204);
    assert.equal(res.headers.get("access-control-allow-origin"), "*");
    // The wildcard origin is safe only while this header is absent. If this
    // assertion ever has to change, the wildcard has to become an allowlist
    // in the same commit.
    assert.equal(res.headers.get("access-control-allow-credentials"), null);
  });

  test("JSON responses carry CORS, no Allow-Credentials, and no-store", async () => {
    const user = await h.createUser();
    h.signInWithCookie(user);
    const res = await call(cart.GET);
    assert.equal(res.headers.get("access-control-allow-origin"), "*");
    assert.equal(res.headers.get("access-control-allow-credentials"), null);
    assert.equal(res.headers.get("cache-control"), "no-store");
  });

  test("malformed JSON is a 400 bad_json, not a 500", async () => {
    const user = await h.createUser();
    h.signInWithCookie(user);
    const res = await call(cart.PUT, { method: "PUT", body: "{nope" });
    assert.equal(res.status, 400);
    assert.equal(res.json.code, "bad_json");
  });

  test("a JSON body that is not an object is a 400 bad_json", async () => {
    const user = await h.createUser();
    h.signInWithCookie(user);
    const res = await call(cart.PUT, { method: "PUT", body: "[1,2]" });
    assert.equal(res.status, 400);
    assert.equal(res.json.code, "bad_json");
  });

  test("an unexpected error becomes a bare 500 that leaks nothing", async (t) => {
    t.mock.method(console, "error", () => {});
    const handler = http.route(async () => {
      throw new Error("connection to postgres://secret@db failed");
    });

    const res = await call(handler);
    assert.equal(res.status, 500);
    assert.deepEqual(res.json, {
      error: "Something went wrong on our end.",
      code: "internal",
    });
  });
});
