/**
 * What a shared link shows. A broken preview is silent: the site works, and
 * only the card on LinkedIn is wrong. These tests pin the parts that a crawler
 * is strict about.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { siteMetadata } from "../lib/site-metadata";

describe("link preview metadata", () => {
  test("URLs resolve against the public https origin", () => {
    const base = new URL(String(siteMetadata.metadataBase));
    assert.equal(base.href, "https://verdant-supply-co.vercel.app/");
  });

  test("og:url follows the page instead of naming one page for all", () => {
    assert.equal(siteMetadata.openGraph?.url, "./");
  });

  test("the Open Graph block does not override a page's own title", () => {
    assert.ok(siteMetadata.title);
    assert.ok(siteMetadata.description);
    assert.equal(siteMetadata.openGraph?.title, undefined);
    assert.equal(siteMetadata.openGraph?.description, undefined);
  });
});

describe("link preview image", () => {
  // Next finds these by name, so renaming either one drops the tag silently.
  const image = readFileSync("app/opengraph-image.png");
  const alt = readFileSync("app/opengraph-image.alt.txt", "utf8");

  test("is a PNG in the 1.91:1 shape of a large card", () => {
    assert.equal(image.toString("latin1", 1, 4), "PNG");
    // Width and height are the first two fields of the PNG header.
    const width = image.readUInt32BE(16);
    const height = image.readUInt32BE(20);
    assert.ok(width >= 1200, `width ${width}`);
    assert.ok(height >= 627, `height ${height}`);
    assert.ok(Math.abs(width / height - 1.91) < 0.02, `${width}x${height}`);
  });

  test("stays small enough for a crawler to fetch", () => {
    // LinkedIn's documented limit is 5 MB. Some chat apps give up far sooner.
    assert.ok(image.byteLength < 600_000, `${image.byteLength} bytes`);
  });

  test("has alt text", () => {
    assert.ok(alt.trim().length > 0);
  });
});
