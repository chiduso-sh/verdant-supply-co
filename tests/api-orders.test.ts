/**
 * Order creation and reads through the HTTP API.
 *
 * The properties guarded here are the expensive ones to get wrong:
 * - What an order costs is decided by `product`, never by the request.
 * - An order is only ever visible to the user who placed it, with ownership
 *   enforced in the query.
 * - The confirmation goes to the account's address, never one from the body.
 */

import assert from "node:assert/strict";
import { before, beforeEach, describe, test } from "node:test";
import { eq } from "drizzle-orm";
import { orderItems, orders, products } from "../lib/db/schema";
import {
  call,
  PRODUCTS,
  startHarness,
  VALID_SHIPPING,
  type Harness,
} from "./support/api-harness";

let h: Harness;
let ordersRoute: typeof import("../app/api/orders/route");
let orderRoute: typeof import("../app/api/orders/[id]/route");
let items: typeof import("../app/api/cart/items/route");
let cart: typeof import("../app/api/cart/route");

let ids: Awaited<ReturnType<Harness["createProducts"]>>;
let user: Awaited<ReturnType<Harness["createUser"]>>;
let token: string;

before(async () => {
  h = await startHarness();
  ordersRoute = await import("../app/api/orders/route");
  orderRoute = await import("../app/api/orders/[id]/route");
  items = await import("../app/api/cart/items/route");
  cart = await import("../app/api/cart/route");
});

beforeEach(async () => {
  await h.reset();
  ids = await h.createProducts();
  user = await h.createUser({ email: "buyer@example.test", name: "Buyer" });
  ({ token } = await h.issueToken(user.id));
});

const placeOrder = (body: Record<string, unknown>, as = token) =>
  call(ordersRoute.POST, { method: "POST", token: as, body });

describe("creating an order", () => {
  test("explicit lines are priced from the database", async () => {
    const res = await placeOrder({
      shipping: VALID_SHIPPING,
      lines: [
        { productId: ids.monstera, quantity: 2 },
        { productId: ids.feed, quantity: 1 },
      ],
    });
    assert.equal(res.status, 201);
    assert.match(res.json.order.orderNumber, /^VS-[A-Z0-9]{6}$/);
    assert.equal(res.json.emailSent, true);

    const [row] = await h.db.select().from(orders).where(eq(orders.id, res.json.order.id));
    assert.equal(row.subtotalCents, 2 * PRODUCTS.monstera.priceCents + PRODUCTS.feed.priceCents);
    assert.equal(row.userId, user.id);
  });

  test("a client-supplied price is ignored (the tampering probe)", async () => {
    const res = await placeOrder({
      shipping: VALID_SHIPPING,
      lines: [{ productId: ids.monstera, quantity: 1, priceCents: 1, unitPriceCents: 1 }],
      subtotalCents: 1,
    });
    assert.equal(res.status, 201);

    const [row] = await h.db.select().from(orders).where(eq(orders.id, res.json.order.id));
    assert.equal(row.subtotalCents, PRODUCTS.monstera.priceCents);

    const [lineItem] = await h.db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, res.json.order.id));
    assert.equal(lineItem.unitPriceCents, PRODUCTS.monstera.priceCents);
    assert.equal(lineItem.nameSnapshot, PRODUCTS.monstera.name);
  });

  test("with no lines it buys the server cart, then empties it", async () => {
    await call(items.POST, { method: "POST", token, body: { productId: ids.pot, quantity: 3 } });

    const res = await placeOrder({ shipping: VALID_SHIPPING });
    assert.equal(res.status, 201);

    const [row] = await h.db.select().from(orders).where(eq(orders.id, res.json.order.id));
    assert.equal(row.subtotalCents, 3 * PRODUCTS.pot.priceCents);

    const after = (await call(cart.GET, { token })).json.cart;
    assert.deepEqual(after.lines, []);
    assert.equal(after.version, 2, "clearing the cart has to bump the version");
  });

  test("duplicate lines for one product are collapsed", async () => {
    const res = await placeOrder({
      shipping: VALID_SHIPPING,
      lines: [
        { productId: ids.pot, quantity: 1 },
        { productId: ids.pot, quantity: 2 },
      ],
    });
    const lineItems = await h.db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, res.json.order.id));
    assert.equal(lineItems.length, 1);
    assert.equal(lineItems[0].quantity, 3);
  });

  test("the confirmation goes to the account's email, not the body's", async () => {
    await placeOrder({
      shipping: VALID_SHIPPING,
      email: "attacker@example.test",
      to: "attacker@example.test",
      lines: [{ productId: ids.feed, quantity: 1 }],
    });
    assert.deepEqual(
      h.sentEmails.map((e) => e.to),
      ["buyer@example.test"],
    );
  });

  test("an empty cart is a 400 and writes nothing", async () => {
    const res = await placeOrder({ shipping: VALID_SHIPPING });
    assert.equal(res.status, 400);
    assert.equal((await h.db.select().from(orders)).length, 0);
  });

  test("a product that does not exist is a 409 and writes nothing", async () => {
    const res = await placeOrder({
      shipping: VALID_SHIPPING,
      lines: [{ productId: 777_777, quantity: 1 }],
    });
    assert.equal(res.status, 409);
    assert.equal((await h.db.select().from(orders)).length, 0);
  });

  test("a missing shipping field is a 400", async () => {
    const { city: _city, ...noCity } = VALID_SHIPPING;
    const res = await placeOrder({
      shipping: noCity,
      lines: [{ productId: ids.feed, quantity: 1 }],
    });
    assert.equal(res.status, 400);
    assert.match(res.json.error, /City/);
  });

  test("an unknown country is a 400", async () => {
    const res = await placeOrder({
      shipping: { ...VALID_SHIPPING, country: "Atlantis" },
      lines: [{ productId: ids.feed, quantity: 1 }],
    });
    assert.equal(res.status, 400);
  });

  test("shipping that is not an object, or has a non-string field, is a 400", async () => {
    assert.equal((await placeOrder({ shipping: "Lagos" })).json.code, "bad_shipping");
    assert.equal(
      (await placeOrder({ shipping: { ...VALID_SHIPPING, postalCode: 100001 } })).json.code,
      "bad_shipping",
    );
  });

  test("an account with no email is a 409 no_email", async () => {
    const noEmail = await h.createUser({ email: null });
    const { token: noEmailToken } = await h.issueToken(noEmail.id);
    const res = await placeOrder(
      { shipping: VALID_SHIPPING, lines: [{ productId: ids.feed, quantity: 1 }] },
      noEmailToken,
    );
    assert.equal(res.status, 409);
    assert.equal(res.json.code, "no_email");
  });

  test("an anonymous caller is a 401", async () => {
    const res = await call(ordersRoute.POST, {
      method: "POST",
      body: { shipping: VALID_SHIPPING, lines: [{ productId: ids.feed, quantity: 1 }] },
    });
    assert.equal(res.status, 401);
  });
});

describe("reading orders", () => {
  const order = async (as = token) =>
    (
      await placeOrder(
        { shipping: VALID_SHIPPING, lines: [{ productId: ids.pot, quantity: 2 }] },
        as,
      )
    ).json.order;

  test("the owner can read an order, with snapshot prices and address", async () => {
    const { id } = await order();
    const res = await call(orderRoute.GET, { token, params: { id } });
    assert.equal(res.status, 200);
    assert.equal(res.json.order.subtotalCents, 2 * PRODUCTS.pot.priceCents);
    assert.equal(res.json.order.items[0].unitPriceCents, PRODUCTS.pot.priceCents);
    assert.equal(res.json.order.shipping.city, "Lagos");
  });

  test("a later price change does not rewrite a past order", async () => {
    const { id } = await order();
    await h.db.update(products).set({ priceCents: 1 }).where(eq(products.id, ids.pot));
    const res = await call(orderRoute.GET, { token, params: { id } });
    assert.equal(res.json.order.items[0].unitPriceCents, PRODUCTS.pot.priceCents);
  });

  test("another user's order is a 404, not their address", async () => {
    const { id } = await order();
    const other = await h.createUser();
    const { token: otherToken } = await h.issueToken(other.id);

    const res = await call(orderRoute.GET, { token: otherToken, params: { id } });
    assert.equal(res.status, 404);
    assert.deepEqual(res.json, { error: "No such order.", code: "not_found" });
  });

  test("an order id that does not exist is a 404", async () => {
    const res = await call(orderRoute.GET, {
      token,
      params: { id: crypto.randomUUID() },
    });
    assert.equal(res.status, 404);
  });

  test("the list holds only the caller's orders", async () => {
    const first = await order();
    const second = await order();
    const other = await h.createUser();
    await order((await h.issueToken(other.id)).token);

    const res = await call(ordersRoute.GET, { token });
    assert.deepEqual(
      new Set(res.json.orders.map((o: { id: string }) => o.id)),
      new Set([first.id, second.id]),
    );
  });
});
