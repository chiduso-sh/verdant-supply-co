/**
 * A privacy policy goes wrong quietly: someone adds a table, and the page
 * keeps saying what used to be true. These tests make that a failing build.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { getTableName, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import PrivacyPage from "../app/privacy/page";
import TermsPage from "../app/terms/page";
import { CONTACT_EMAIL } from "../lib/contact";
import * as schema from "../lib/db/schema";

const privacyHtml = renderToStaticMarkup(createElement(PrivacyPage));
const termsHtml = renderToStaticMarkup(createElement(TermsPage));
const text = (html: string) =>
  html.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
const privacy = text(privacyHtml);
const terms = text(termsHtml);

/**
 * Every table, and the words in the policy that cover it. `null` means it
 * holds nothing about a person. Adding a table means deciding which it is.
 */
const COVERED_BY: Record<string, string | null> = {
  user: "your name, your email address, a link to your profile picture",
  account: "sign-in tokens Google issues",
  session: "keeps you signed in",
  verificationToken: null, // Required by Auth.js, unused with Google sign-in.
  product: null,
  order: "address and optional phone number",
  order_item: "What you ordered",
  cart: "Your cart.",
  cart_item: "Your cart.",
  api_token: "the device's name and when it was linked and last used",
  device_auth_request: "the device's name",
  rate_limit: "its network address with a count of recent attempts",
};

describe("privacy policy", () => {
  test("covers every table in the database", () => {
    const tables = Object.values(schema)
      .filter((value) => is(value, PgTable))
      .map((table) => getTableName(table as PgTable));
    assert.deepEqual(tables.sort(), Object.keys(COVERED_BY).sort());

    for (const [table, words] of Object.entries(COVERED_BY)) {
      if (words) assert.ok(privacy.includes(words), `${table}: "${words}"`);
    }
  });

  test("names every service that handles personal data", () => {
    for (const service of ["Google", "Vercel", "Neon", "Brevo"]) {
      assert.ok(privacyHtml.includes(`<strong>${service}</strong>`), service);
    }
  });
});

describe("deletion", () => {
  test("the policy and the footer both link to the page that does it", () => {
    assert.ok(privacyHtml.includes('href="/account"'));
    assert.ok(readFileSync("app/layout.tsx", "utf8").includes('href="/account"'));
  });
});

describe("both pages", () => {
  test("give a contact address", () => {
    for (const html of [privacyHtml, termsHtml]) {
      assert.ok(html.includes(`href="mailto:${CONTACT_EMAIL}"`));
    }
  });

  test("say that nothing is charged or shipped", () => {
    assert.match(privacy, /No payment is taken and nothing ships/);
    assert.match(terms, /takes no payment, ships nothing/);
  });

  test("the terms link to the privacy policy", () => {
    assert.ok(termsHtml.includes('href="/privacy"'));
  });

  test("the footer links to both, which Google checks for", () => {
    const layout = readFileSync("app/layout.tsx", "utf8");
    assert.ok(layout.includes('href="/privacy"'));
    assert.ok(layout.includes('href="/terms"'));
  });
});
