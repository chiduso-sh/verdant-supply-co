/**
 * The server cart through its HTTP surface.
 *
 * What is guarded here:
 * - A caller only ever reads or changes their own cart.
 * - Name and price always come from `product`, never from the request.
 * - Every mutation bumps `version`, which is what other devices watch.
 * - Caps and dead products are handled where the write happens.
 */

import assert from "node:assert/strict";
import { before, beforeEach, describe, test } from "node:test";
import { eq } from "drizzle-orm";
import { products } from "../lib/db/schema";
import { call, PRODUCTS, startHarness, type Harness } from "./support/api-harness";

let h: Harness;
let cart: typeof import("../app/api/cart/route");
let items: typeof import("../app/api/cart/items/route");
let item: typeof import("../app/api/cart/items/[productId]/route");
let merge: typeof import("../app/api/cart/merge/route");
let version: typeof import("../app/api/cart/version/route");
let stream: typeof import("../app/api/cart/stream/route");

let ids: Awaited<ReturnType<Harness["createProducts"]>>;
let token: string;

before(async () => {
  h = await startHarness();
  cart = await import("../app/api/cart/route");
  items = await import("../app/api/cart/items/route");
  item = await import("../app/api/cart/items/[productId]/route");
  merge = await import("../app/api/cart/merge/route");
  version = await import("../app/api/cart/version/route");
  stream = await import("../app/api/cart/stream/route");
});

beforeEach(async () => {
  await h.reset();
  ids = await h.createProducts();
  const user = await h.createUser();
  ({ token } = await h.issueToken(user.id));
});

const add = (productId: number, quantity?: number, as = token) =>
  call(items.POST, {
    method: "POST",
    token: as,
    body: quantity === undefined ? { productId } : { productId, quantity },
  });

const getCart = async (as = token) => (await call(cart.GET, { token: as })).json.cart;

describe("reading and writing", () => {
  test("a user with no cart row gets an empty cart at version 0", async () => {
    assert.deepEqual(await getCart(), {
      version: 0,
      lines: [],
      count: 0,
      subtotalCents: 0,
      updatedAt: null,
    });
  });

  test("adding returns 201 and the hydrated cart", async () => {
    const res = await add(ids.monstera, 2);
    assert.equal(res.status, 201);
    assert.equal(res.json.cart.version, 1);
    assert.equal(res.json.cart.count, 2);
    assert.equal(res.json.cart.subtotalCents, 2 * PRODUCTS.monstera.priceCents);
    assert.equal(res.json.cart.lines[0].name, PRODUCTS.monstera.name);
  });

  test("adding the same product again increments it", async () => {
    await add(ids.pot, 2);
    const res = await add(ids.pot, 3);
    assert.equal(res.json.cart.lines[0].quantity, 5);
  });

  test("adding caps the quantity at 99 in SQL", async () => {
    await add(ids.pot, 90);
    const res = await add(ids.pot, 90);
    assert.equal(res.json.cart.lines[0].quantity, 99);
  });

  test("adding a product that does not exist is a 404", async () => {
    const res = await add(999_999);
    assert.equal(res.status, 404);
  });

  test("adding with a non-integer productId or quantity is a 400", async () => {
    assert.equal((await call(items.POST, { method: "POST", token, body: { productId: "1" } })).status, 400);
    assert.equal((await add(ids.pot, 1.5)).status, 400);
  });

  test("PATCH sets an absolute quantity, capped at 99", async () => {
    await add(ids.feed, 1);
    const set = await call(item.PATCH, {
      method: "PATCH",
      token,
      params: { productId: String(ids.feed) },
      body: { quantity: 500 },
    });
    assert.equal(set.status, 200);
    assert.equal(set.json.cart.lines[0].quantity, 99);
  });

  test("PATCH to zero removes the line", async () => {
    await add(ids.feed, 3);
    const res = await call(item.PATCH, {
      method: "PATCH",
      token,
      params: { productId: String(ids.feed) },
      body: { quantity: 0 },
    });
    assert.deepEqual(res.json.cart.lines, []);
  });

  test("a non-numeric productId in the path is a 400", async () => {
    const res = await call(item.DELETE, {
      method: "DELETE",
      token,
      params: { productId: "abc" },
    });
    assert.equal(res.status, 400);
  });

  test("DELETE on an item removes just that line", async () => {
    await add(ids.feed, 1);
    await add(ids.pot, 1);
    const res = await call(item.DELETE, {
      method: "DELETE",
      token,
      params: { productId: String(ids.feed) },
    });
    assert.deepEqual(res.json.cart.lines.map((l: { productId: number }) => l.productId), [ids.pot]);
  });

  test("PUT replaces the cart and silently drops dead products", async () => {
    await add(ids.monstera, 1);
    const res = await call(cart.PUT, {
      method: "PUT",
      token,
      body: {
        lines: [
          { productId: ids.pot, quantity: 2 },
          { productId: 424242, quantity: 1 },
        ],
      },
    });
    assert.equal(res.status, 200);
    assert.deepEqual(
      res.json.cart.lines.map((l: { productId: number; quantity: number }) => [l.productId, l.quantity]),
      [[ids.pot, 2]],
    );
  });

  test("PUT with malformed lines is a 400", async () => {
    const res = await call(cart.PUT, {
      method: "PUT",
      token,
      body: { lines: [{ productId: ids.pot }] },
    });
    assert.equal(res.status, 400);
    assert.equal(res.json.code, "bad_lines");
  });

  test("DELETE on the cart empties it but keeps the row", async () => {
    await add(ids.pot, 1);
    const res = await call(cart.DELETE, { method: "DELETE", token });
    assert.deepEqual(res.json.cart.lines, []);
    assert.equal(res.json.cart.version, 2);
  });

  test("a line whose product was deleted disappears from reads", async () => {
    await add(ids.pot, 1);
    await add(ids.feed, 1);
    await h.db.delete(products).where(eq(products.id, ids.feed));
    const lines = (await getCart()).lines;
    assert.deepEqual(lines.map((l: { productId: number }) => l.productId), [ids.pot]);
  });
});

describe("prices never come from the client", () => {
  test("price and name sent in a PUT are ignored", async () => {
    const res = await call(cart.PUT, {
      method: "PUT",
      token,
      body: {
        lines: [
          { productId: ids.monstera, quantity: 1, priceCents: 1, name: "Free plant" },
        ],
      },
    });
    const [line] = res.json.cart.lines;
    assert.equal(line.priceCents, PRODUCTS.monstera.priceCents);
    assert.equal(line.name, PRODUCTS.monstera.name);
    assert.equal(res.json.cart.subtotalCents, PRODUCTS.monstera.priceCents);
  });

  test("a price change in the catalogue shows up on the next read", async () => {
    await add(ids.pot, 2);
    await h.db.update(products).set({ priceCents: 3000 }).where(eq(products.id, ids.pot));
    assert.equal((await getCart()).subtotalCents, 6000);
  });
});

describe("isolation between users", () => {
  test("one user's cart is invisible to another", async () => {
    await add(ids.monstera, 3);
    const other = await h.createUser();
    const { token: otherToken } = await h.issueToken(other.id);

    const theirs = await getCart(otherToken);
    assert.deepEqual(theirs.lines, []);
    assert.equal(theirs.version, 0);
  });

  test("another user's writes never touch this cart", async () => {
    await add(ids.monstera, 3);
    const other = await h.createUser();
    const { token: otherToken } = await h.issueToken(other.id);

    await add(ids.monstera, 1, otherToken);
    await call(item.DELETE, {
      method: "DELETE",
      token: otherToken,
      params: { productId: String(ids.monstera) },
    });
    await call(cart.DELETE, { method: "DELETE", token: otherToken });

    const mine = await getCart();
    assert.equal(mine.lines[0].quantity, 3);
    assert.equal(mine.version, 1);
  });

  test("cookie and bearer for the same user share one cart", async () => {
    const user = await h.createUser();
    const { token: phone } = await h.issueToken(user.id);
    h.signInWithCookie(user);

    await add(ids.feed, 2, phone);
    const viaCookie = (await call(cart.GET)).json.cart;
    assert.equal(viaCookie.lines[0].quantity, 2);
  });
});

describe("versioning", () => {
  test("every mutation bumps the version by one", async () => {
    const seen = [(await getCart()).version];
    seen.push((await add(ids.pot, 1)).json.cart.version);
    seen.push((await add(ids.pot, 1)).json.cart.version);
    seen.push(
      (await call(item.PATCH, { method: "PATCH", token, params: { productId: String(ids.pot) }, body: { quantity: 5 } })).json.cart.version,
    );
    seen.push(
      (await call(item.DELETE, { method: "DELETE", token, params: { productId: String(ids.pot) } })).json.cart.version,
    );
    seen.push((await call(cart.PUT, { method: "PUT", token, body: { lines: [] } })).json.cart.version);
    assert.deepEqual(seen, [0, 1, 2, 3, 4, 5]);
  });

  test("/api/cart/version matches the cart's version", async () => {
    assert.equal((await call(version.GET, { token })).json.version, 0);
    await add(ids.pot, 1);
    await add(ids.feed, 1);
    assert.equal((await call(version.GET, { token })).json.version, 2);
  });

  test("the stream rejects an anonymous caller", async () => {
    assert.equal((await call(stream.GET)).status, 401);
  });

  test("the stream opens with the current version", async () => {
    const user = await h.createUser();
    h.signInWithCookie(user);
    await add(ids.pot, 1, (await h.issueToken(user.id)).token);

    const abort = new AbortController();
    const request = new Request("http://shop.test/api/cart/stream", { signal: abort.signal });
    const response = await stream.GET(request);
    assert.equal(response.status, 200);

    const reader = response.body!.getReader();
    const { value } = await reader.read();
    abort.abort();
    await reader.cancel();

    assert.match(new TextDecoder().decode(value), /event: version\ndata: \{"version":1\}/);
  });
});

describe("merging a local cart", () => {
  test("union, resolving a shared product to the larger quantity", async () => {
    await add(ids.monstera, 1);
    await add(ids.pot, 4);

    const res = await call(merge.POST, {
      method: "POST",
      token,
      body: {
        lines: [
          { productId: ids.pot, quantity: 2 },
          { productId: ids.feed, quantity: 3 },
        ],
      },
    });

    const quantities = Object.fromEntries(
      res.json.cart.lines.map((l: { productId: number; quantity: number }) => [l.productId, l.quantity]),
    );
    assert.deepEqual(quantities, { [ids.monstera]: 1, [ids.pot]: 4, [ids.feed]: 3 });
  });

  test("a merge that changes nothing does not bump the version", async () => {
    await add(ids.pot, 2);
    const res = await call(merge.POST, {
      method: "POST",
      token,
      body: { lines: [{ productId: ids.pot, quantity: 1 }] },
    });
    assert.equal(res.json.cart.version, 1);
  });

  test("an empty merge into no cart creates the row", async () => {
    const res = await call(merge.POST, { method: "POST", token, body: { lines: [] } });
    assert.equal(res.json.cart.version, 1);
  });

  test("an unknown strategy is a 400", async () => {
    const res = await call(merge.POST, {
      method: "POST",
      token,
      body: { lines: [], strategy: "overwrite-everything" },
    });
    assert.equal(res.status, 400);
  });
});
