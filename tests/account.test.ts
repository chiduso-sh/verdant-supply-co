/**
 * Deleting an account, through the server action the button calls.
 *
 * What is guarded here:
 * - Everything held about the person goes, in every table that points at them.
 * - Nobody else loses anything.
 * - It is all or nothing: a failure part-way leaves the account whole.
 * - Nothing happens without a session and the typed confirmation.
 */

import assert from "node:assert/strict";
import { before, beforeEach, describe, test } from "node:test";
import { getTableName, is } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import * as schema from "../lib/db/schema";
import {
  call,
  startHarness,
  VALID_SHIPPING,
  type Harness,
} from "./support/api-harness";

let h: Harness;
let account: typeof import("../app/account/actions");
let ordersRoute: typeof import("../app/api/orders/route");
let itemsRoute: typeof import("../app/api/cart/items/route");
let me: typeof import("../app/api/me/route");

before(async () => {
  h = await startHarness();
  account = await import("../app/account/actions");
  ordersRoute = await import("../app/api/orders/route");
  itemsRoute = await import("../app/api/cart/items/route");
  me = await import("../app/api/me/route");
});

beforeEach(() => h.reset());

const tables = Object.values(schema).filter((value) =>
  is(value, PgTable),
) as unknown as PgTable[];

/** Tables with a column that points at `user`. */
const personal = tables.filter((table) =>
  getTableConfig(table).foreignKeys.some(
    (key) => getTableName(key.reference().foreignTable) === "user",
  ),
);

/** Every row in the database, by table. */
async function snapshot() {
  const rows: Record<string, unknown[]> = {};
  for (const table of tables) {
    const name = getTableName(table);
    const result = await h.client.query(`SELECT * FROM "${name}" ORDER BY 1, 2`);
    rows[name] = result.rows;
  }
  return rows;
}

/** A person with at least one row in every table that can hold one. */
async function createCustomer(productId: number) {
  const user = await h.createUser();
  const { token } = await h.issueToken(user.id);

  await h.db.insert(schema.accounts).values({
    userId: user.id,
    type: "oidc",
    provider: "google",
    providerAccountId: `google-${user.id}`,
  });
  await h.db.insert(schema.sessions).values({
    sessionToken: `session-${user.id}`,
    userId: user.id,
    expires: new Date(Date.now() + 60_000),
  });
  await h.db.insert(schema.deviceAuthRequests).values({
    deviceCodeHash: `hash-${user.id}`,
    userCode: user.id.slice(0, 8),
    userId: user.id,
    expiresAt: new Date(Date.now() + 60_000),
  });

  const order = await call(ordersRoute.POST, {
    method: "POST",
    token,
    body: { lines: [{ productId, quantity: 2 }], shipping: VALID_SHIPPING },
  });
  assert.equal(order.status, 201);

  // After the order, because placing one empties the cart.
  const cart = await call(itemsRoute.POST, {
    method: "POST",
    token,
    body: { productId, quantity: 1 },
  });
  assert.ok(cart.status < 300, `cart: ${cart.status}`);

  return { user, token };
}

function submit(confirmation?: string) {
  const form = new FormData();
  if (confirmation !== undefined) form.set("confirmation", confirmation);
  return account.deleteMyAccount({ error: null }, form);
}

describe("deleting an account", () => {
  test("removes every trace of the person and nothing of anyone else's", async () => {
    const products = await h.createProducts();
    await createCustomer(products.monstera);
    const withoutAda = await snapshot();

    const ada = await createCustomer(products.pot);
    // Fails when a new table points at `user` and createCustomer ignores it,
    // so the comparison below cannot pass by never having had a row to lose.
    for (const table of personal) {
      const name = getTableName(table);
      const rows = (await snapshot())[name];
      assert.ok(
        rows.length > withoutAda[name].length,
        `createCustomer adds nothing to "${name}"`,
      );
    }

    h.signInWithCookie(ada.user);
    await submit("delete");

    assert.deepEqual(await snapshot(), withoutAda);
  });

  test("signs the browser out and every linked phone with it", async () => {
    const products = await h.createProducts();
    const { user, token } = await createCustomer(products.pot);
    assert.equal((await call(me.GET, { token })).status, 200);

    h.signInWithCookie(user);
    await submit("delete");

    assert.deepEqual(h.signOuts, [{ redirectTo: "/account/deleted" }]);
    assert.equal((await call(me.GET, { token })).status, 401);
  });

  test("a failure part-way leaves everything in place", async (t) => {
    const products = await h.createProducts();
    const { user } = await createCustomer(products.pot);
    const before = await snapshot();

    // Orders are deleted first, so refusing the user row is the failure that
    // would lose them if the two were not one transaction.
    await h.client.exec(`
      CREATE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql
        AS $$ BEGIN RAISE EXCEPTION 'refused'; END $$;
      CREATE TRIGGER refuse BEFORE DELETE ON "user"
        FOR EACH ROW EXECUTE FUNCTION refuse();`);
    t.after(() => h.client.exec(`DROP FUNCTION refuse CASCADE`));
    t.mock.method(console, "error", () => {});

    h.signInWithCookie(user);
    const result = await submit("delete");

    assert.match(result.error ?? "", /could not delete your account/i);
    assert.deepEqual(h.signOuts, []);
    assert.deepEqual(await snapshot(), before);
  });
});

describe("confirmation", () => {
  test("anything but the word leaves the account alone", async () => {
    const user = await h.createUser();
    h.signInWithCookie(user);

    for (const typed of [undefined, "", "yes", "delete my account"]) {
      const result = await submit(typed);
      assert.match(result.error ?? "", /type delete/i, String(typed));
    }
    assert.equal((await h.db.select().from(schema.users)).length, 1);
    assert.deepEqual(h.signOuts, []);
  });

  test("a phone keyboard's capital letter or trailing space is accepted", async () => {
    h.signInWithCookie(await h.createUser());
    await submit("Delete ");
    assert.equal((await h.db.select().from(schema.users)).length, 0);
  });

  test("signed out, it deletes nothing", async () => {
    await h.createUser();
    const result = await submit("delete");
    assert.match(result.error ?? "", /signed in/i);
    assert.equal((await h.db.select().from(schema.users)).length, 1);
  });
});
