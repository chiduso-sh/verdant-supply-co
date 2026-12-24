/**
 * Harness for the route-handler tests.
 *
 * The handlers run unmodified against a real Postgres, PGlite, which is
 * Postgres compiled to WASM and running in memory. A hand-rolled fake would
 * only test itself. The properties worth guarding here, like ownership in a
 * WHERE clause, an ON CONFLICT upsert or a LEAST cap, only mean something
 * when real SQL runs. No Docker, no network and no secrets, so CI runs it
 * as-is.
 *
 * Three modules are swapped with node:test module mocks, which is why
 * `npm test` passes --experimental-test-module-mocks:
 *
 * - `@/lib/db` becomes a Drizzle client over PGlite. The schema is created
 *   from lib/db/schema.ts by drizzle-kit, so it cannot drift from the real
 *   one. `db.batch()` is Neon-HTTP-only, so it is shimmed with BEGIN/COMMIT
 *   on PGlite's single connection, which keeps its all-or-nothing behaviour.
 * - `@/auth` becomes a stub whose session the test sets with
 *   `signInWithCookie`. Auth.js's own cookie validation is a library concern
 *   and is not what these tests guard. What they guard is what the app does
 *   with the session it is given. Its `signOut` ends that session and records
 *   where the person would be sent.
 * - `@/lib/email` records each confirmation instead of calling Brevo, so a
 *   test can assert who an email went to.
 *
 * Usage: call `startHarness()` in `before()`, then import the route modules.
 * The mocks have to be in place before anything imports `@/lib/db`. Call
 * `harness.reset()` in `beforeEach()`.
 */

import { mock } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { generateDrizzleJson, generateMigration } from "drizzle-kit/api";
import { drizzle } from "drizzle-orm/pglite";
import * as schema from "../../lib/db/schema";
import { generateBearerToken, hashToken } from "../../lib/tokens";

type Session = {
  user: { id: string; email: string | null; name: string | null };
} | null;

type SentEmail = { to: string; orderNumber: string; subtotalCents: number };

export type Harness = Awaited<ReturnType<typeof startHarness>>;

const TABLES = [
  "user",
  "account",
  "session",
  "verificationToken",
  "product",
  "order",
  "order_item",
  "cart",
  "cart_item",
  "api_token",
  "device_auth_request",
  "rate_limit",
];

/** Catalogue fixture. Prices are distinct so a wrong one is obvious. */
export const PRODUCTS = {
  monstera: { slug: "monstera", name: "Monstera", priceCents: 4800, category: "Plants" },
  pot: { slug: "terracotta-pot", name: "Terracotta Pot", priceCents: 2500, category: "Vessels" },
  feed: { slug: "plant-feed", name: "Plant Feed", priceCents: 1200, category: "Care" },
} as const;

export const VALID_SHIPPING = {
  fullName: "Ada Obi",
  line1: "12 Palm Avenue",
  city: "Lagos",
  state: "Lagos",
  postalCode: "100001",
  country: "Nigeria",
};

export async function startHarness() {
  // Nothing in a test may reach a real mail provider or a real database.
  delete process.env.BREVO_API_KEY;
  delete process.env.DATABASE_URL;
  delete process.env.AUTH_URL;

  const client = new PGlite();
  const db = Object.assign(drizzle(client, { schema }), {
    async batch(queries: readonly PromiseLike<unknown>[]) {
      await client.exec("BEGIN");
      try {
        const results = [];
        for (const query of queries) results.push(await query);
        await client.exec("COMMIT");
        return results;
      } catch (error) {
        await client.exec("ROLLBACK");
        throw error;
      }
    },
  });

  const ddl = await generateMigration(
    generateDrizzleJson({}),
    generateDrizzleJson(schema as Record<string, unknown>),
  );
  for (const statement of ddl) await client.exec(statement);

  let session: Session = null;
  const sentEmails: SentEmail[] = [];
  const signOuts: { redirectTo?: string }[] = [];

  mock.module("@/lib/db", { exports: { db, schema } });
  mock.module("@/auth", {
    exports: {
      auth: async () => session,
      signOut: async (options: { redirectTo?: string } = {}) => {
        session = null;
        signOuts.push(options);
      },
    },
  });
  mock.module("@/lib/email", {
    exports: {
      sendOrderConfirmation: async (input: SentEmail) => {
        sentEmails.push({
          to: input.to,
          orderNumber: input.orderNumber,
          subtotalCents: input.subtotalCents,
        });
        return { ok: true };
      },
    },
  });

  let userCount = 0;

  return {
    db,
    client,
    sentEmails,
    signOuts,

    async reset() {
      session = null;
      sentEmails.length = 0;
      signOuts.length = 0;
      await client.exec(
        `TRUNCATE ${TABLES.map((t) => `"${t}"`).join(", ")} RESTART IDENTITY CASCADE`,
      );
    },

    async createUser(
      overrides: { email?: string | null; name?: string | null } = {},
    ) {
      userCount += 1;
      const [user] = await db
        .insert(schema.users)
        .values({
          email:
            overrides.email === undefined
              ? `user${userCount}@example.test`
              : overrides.email,
          name: overrides.name === undefined ? `User ${userCount}` : overrides.name,
        })
        .returning();
      return user;
    },

    /** Inserts the PRODUCTS fixture. Returns each product's id by key. */
    async createProducts() {
      const rows = await db
        .insert(schema.products)
        .values(
          Object.values(PRODUCTS).map((p) => ({
            ...p,
            description: `${p.name} description`,
            imageUrl: `https://picsum.photos/seed/${p.slug}/800/800`,
          })),
        )
        .returning({ id: schema.products.id, slug: schema.products.slug });
      const id = (slug: string) => rows.find((r) => r.slug === slug)!.id;
      return {
        monstera: id(PRODUCTS.monstera.slug),
        pot: id(PRODUCTS.pot.slug),
        feed: id(PRODUCTS.feed.slug),
      };
    },

    /** Issues a bearer token the way a completed pairing would. */
    async issueToken(
      userId: string,
      overrides: { expiresAt?: Date; revokedAt?: Date } = {},
    ) {
      const token = generateBearerToken();
      const [row] = await db
        .insert(schema.apiTokens)
        .values({
          tokenHash: await hashToken(token),
          userId,
          deviceName: "Test phone",
          expiresAt: overrides.expiresAt ?? new Date(Date.now() + 60 * 60 * 1000),
          revokedAt: overrides.revokedAt ?? null,
        })
        .returning({ id: schema.apiTokens.id });
      return { token, tokenId: row.id };
    },

    /** Makes the stubbed Auth.js `auth()` return this user's session. */
    signInWithCookie(
      user: { id: string; email: string | null; name: string | null } | null,
    ) {
      session = user
        ? { user: { id: user.id, email: user.email, name: user.name } }
        : null;
    },
  };
}

type Handler<P> = (
  request: Request,
  context: { params: Promise<P> },
) => Promise<Response>;

/**
 * Calls a route handler as Next would, and returns the parsed response.
 *
 * `body` may be a string to send it verbatim, which is how malformed JSON is
 * tested.
 */
export async function call<P = Record<string, string>>(
  handler: Handler<P> | ((request: Request) => Promise<Response>),
  options: {
    method?: string;
    path?: string;
    token?: string;
    headers?: Record<string, string>;
    body?: unknown;
    params?: P;
    signal?: AbortSignal;
  } = {},
) {
  const headers = new Headers(options.headers);
  if (options.token) headers.set("authorization", `Bearer ${options.token}`);

  let body: string | undefined;
  if (options.body !== undefined) {
    body =
      typeof options.body === "string"
        ? options.body
        : JSON.stringify(options.body);
    headers.set("content-type", "application/json");
  }

  const request = new Request(`http://shop.test${options.path ?? "/api"}`, {
    method: options.method ?? "GET",
    headers,
    body,
    signal: options.signal,
  });

  const response = await (handler as Handler<P>)(request, {
    params: Promise.resolve(options.params ?? ({} as P)),
  });

  const text = await response.text();
  const json: any = text ? JSON.parse(text) : null;
  return { status: response.status, headers: response.headers, json };
}
