/**
 * The seed writes photo URLs into the database without checking that anything
 * is at the other end. These tests check that every URL has a file behind it
 * and that the shop is allowed to show it.
 */

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { hasRemoteMatch } from "next/dist/shared/lib/match-remote-pattern";
import { CATALOG, productPhotoUrl } from "../lib/seed-catalogue";
import nextConfig from "../next.config";

const PHOTO_DIR = "public/products";

/** Width and height from a JPEG's start-of-frame segment. */
function jpegSize(bytes: Buffer): { width: number; height: number } {
  assert.equal(bytes.readUInt16BE(0), 0xffd8, "not a JPEG");
  let at = 2;
  while (at < bytes.length) {
    const marker = bytes[at + 1];
    if (marker >= 0xc0 && marker <= 0xc2) {
      return {
        height: bytes.readUInt16BE(at + 5),
        width: bytes.readUInt16BE(at + 7),
      };
    }
    at += 2 + bytes.readUInt16BE(at + 2);
  }
  throw new Error("no frame header");
}

function allowed(url: string): boolean {
  return hasRemoteMatch([], nextConfig.images?.remotePatterns ?? [], new URL(url));
}

describe("product photos", () => {
  test("every product has a photo, and no photo is left over", () => {
    assert.deepEqual(
      readdirSync(PHOTO_DIR).sort(),
      CATALOG.map((p) => `${p.slug}.jpg`).sort(),
    );
  });

  test("every photo is square, sharp enough and not too heavy", () => {
    for (const { slug } of CATALOG) {
      const bytes = readFileSync(`${PHOTO_DIR}/${slug}.jpg`);
      const { width, height } = jpegSize(bytes);
      assert.equal(width, height, slug);
      assert.ok(width >= 1000, `${slug} is ${width}px wide`);
      assert.ok(bytes.byteLength < 500_000, `${slug}: ${bytes.byteLength} bytes`);
    }
  });

  test("URLs are absolute, so the phone app can load them", () => {
    assert.equal(
      productPhotoUrl("zz-plant"),
      "https://verdant-supply-co.vercel.app/products/zz-plant.jpg",
    );
  });

  test("next/image may show every photo", () => {
    for (const { slug } of CATALOG) assert.ok(allowed(productPhotoUrl(slug)), slug);
  });

  test("next/image still accepts the old placeholders kept in guest carts", () => {
    assert.ok(allowed("https://picsum.photos/seed/zz-plant/800/800"));
  });

  test("next/image refuses other hosts", () => {
    assert.equal(allowed("https://example.com/products/zz-plant.jpg"), false);
  });

  test("every photo is credited", () => {
    const credits = readFileSync("docs/photo-credits.md", "utf8");
    for (const { slug } of CATALOG) {
      assert.ok(credits.includes(`| \`${slug}.jpg\` |`), slug);
    }
  });
});
