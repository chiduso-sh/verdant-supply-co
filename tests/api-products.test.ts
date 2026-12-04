/**
 * The public catalogue routes. No credential needed.
 */

import assert from "node:assert/strict";
import { before, beforeEach, test } from "node:test";
import { call, PRODUCTS, startHarness, type Harness } from "./support/api-harness";

let h: Harness;
let list: typeof import("../app/api/products/route");
let one: typeof import("../app/api/products/[slug]/route");

before(async () => {
  h = await startHarness();
  list = await import("../app/api/products/route");
  one = await import("../app/api/products/[slug]/route");
});

beforeEach(async () => {
  await h.reset();
  await h.createProducts();
});

test("lists every product without a credential", async () => {
  const res = await call(list.GET, { path: "/api/products" });
  assert.equal(res.status, 200);
  assert.deepEqual(
    res.json.products.map((p: { slug: string }) => p.slug).sort(),
    Object.values(PRODUCTS).map((p) => p.slug).sort(),
  );
});

test("exposes only the public columns", async () => {
  const res = await call(list.GET, { path: "/api/products" });
  assert.deepEqual(Object.keys(res.json.products[0]).sort(), [
    "category",
    "description",
    "id",
    "imageUrl",
    "name",
    "priceCents",
    "slug",
  ]);
});

test("?grouped=1 groups by category in shop-front order", async () => {
  const res = await call(list.GET, { path: "/api/products?grouped=1" });
  assert.deepEqual(
    res.json.groups.map((g: { category: string }) => g.category),
    ["Plants", "Vessels", "Care"],
  );
});

test("reads one product by slug", async () => {
  const res = await call(one.GET, { params: { slug: PRODUCTS.pot.slug } });
  assert.equal(res.status, 200);
  assert.equal(res.json.product.priceCents, PRODUCTS.pot.priceCents);
});

test("an unknown slug is a 404", async () => {
  const res = await call(one.GET, { params: { slug: "no-such-plant" } });
  assert.equal(res.status, 404);
  assert.equal(res.json.code, "not_found");
});
