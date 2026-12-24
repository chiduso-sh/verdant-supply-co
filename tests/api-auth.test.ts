/**
 * Who the API thinks is calling, and the plumbing every route shares.
 *
 * Both credentials (Auth.js cookie, bearer token) have to resolve to the same
 * user. A dead, revoked or made-up token has to be worth nothing. Only an
 * allowlisted origin may read a response from a browser, and Allow-Credentials
 * is never sent. See lib/server/http.ts for why.
 */

import assert from "node:assert/strict";
import { before, beforeEach, describe, test } from "node:test";
import { eq } from "drizzle-orm";
import { apiTokens } from "../lib/db/schema";
import { call, startHarness, type Harness } from "./support/api-harness";

let h: Harness;
let me: typeof import("../app/api/me/route");
let cart: typeof import("../app/api/cart/route");
let stream: typeof import("../app/api/cart/stream/route");
let http: typeof import("../lib/server/http");

before(async () => {
  h = await startHarness();
  me = await import("../app/api/me/route");
  cart = await import("../app/api/cart/route");
  stream = await import("../app/api/cart/stream/route");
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
  test("JSON responses are never cached", async () => {
    const user = await h.createUser();
    h.signInWithCookie(user);
    assert.equal((await call(cart.GET)).headers.get("cache-control"), "no-store");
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

describe("CORS", () => {
  const EXPO_WEB = "http://localhost:8081";

  /** Origins that look close to the allowed one, plus the usual tricks. */
  const REFUSED = [
    "https://evil.example",
    "http://localhost:3001",
    "https://localhost:8081",
    "http://localhost:8081.evil.example",
    "http://evil.example/http://localhost:8081",
    "null",
  ];

  const preflight = (origin?: string) =>
    http.OPTIONS(
      new Request("http://shop.test/api/cart", {
        method: "OPTIONS",
        headers: origin ? { origin } : {},
      }),
    );

  test("an allowed origin is echoed back on preflight and on the response", async () => {
    const pre = preflight(EXPO_WEB);
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get("access-control-allow-origin"), EXPO_WEB);
    assert.match(pre.headers.get("access-control-allow-headers") ?? "", /authorization/);

    const res = await call(me.GET, { headers: { origin: EXPO_WEB } });
    assert.equal(res.headers.get("access-control-allow-origin"), EXPO_WEB);
  });

  test("any other origin gets no CORS permission at all", async () => {
    for (const origin of REFUSED) {
      const pre = preflight(origin);
      assert.equal(pre.status, 204);
      const res = await call(me.GET, { headers: { origin } });

      for (const headers of [pre.headers, res.headers]) {
        assert.equal(headers.get("access-control-allow-origin"), null, origin);
        assert.equal(headers.get("access-control-allow-headers"), null, origin);
        assert.equal(headers.get("access-control-allow-methods"), null, origin);
      }
    }
  });

  test("a request with no Origin still works, as the native app sends none", async () => {
    const user = await h.createUser();
    const { token } = await h.issueToken(user.id);
    const res = await call(me.GET, { token });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("access-control-allow-origin"), null);
  });

  test("every response varies on Origin, so a cache cannot mix them up", async () => {
    assert.equal(preflight(EXPO_WEB).headers.get("vary"), "Origin");
    assert.equal(preflight().headers.get("vary"), "Origin");
    assert.equal((await call(me.GET)).headers.get("vary"), "Origin");
  });

  test("Allow-Credentials is never sent, even to an allowed origin", async () => {
    const res = await call(me.GET, { headers: { origin: EXPO_WEB } });
    assert.equal(res.headers.get("access-control-allow-credentials"), null);
    assert.equal(
      preflight(EXPO_WEB).headers.get("access-control-allow-credentials"),
      null,
    );
  });

  test("the cart stream follows the same allowlist", async () => {
    // It builds its own Response rather than using json(), so it is the one
    // route that could keep a wildcard by accident.
    const user = await h.createUser();
    h.signInWithCookie(user);
    const open = async (origin: string) => {
      const abort = new AbortController();
      const res = await stream.GET(
        new Request("http://shop.test/api/cart/stream", {
          headers: { origin },
          signal: abort.signal,
        }),
      );
      const reader = res.body!.getReader();
      await reader.read();
      abort.abort();
      return res.headers.get("access-control-allow-origin");
    };

    assert.equal(await open(EXPO_WEB), EXPO_WEB);
    assert.equal(await open("https://evil.example"), null);
  });
});
