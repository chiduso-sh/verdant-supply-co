/**
 * Device names come from an unauthenticated request and are shown on /link.
 * These tests pin what is stripped, and that real phone names survive.
 */

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { cleanDeviceName, MAX_DEVICE_NAME_LENGTH } from "../lib/device-name";

describe("cleanDeviceName", () => {
  test("real device names come through unchanged", () => {
    for (const name of [
      "Pixel 8 Pro (Android)",
      "Ada’s iPhone (iOS)",
      "Verdant app on Web",
      "Téléphone de Zoë (iOS)",
      "小明的手机 (Android)",
      "هاتف سارة (Android)",
      "Party phone 🎉 (iOS)",
    ]) {
      assert.equal(cleanDeviceName(name), name);
    }
  });

  test("control characters go, including NUL, which Postgres refuses", () => {
    assert.equal(cleanDeviceName("Pi\u0000xel\u0007 8\u001b"), "Pixel 8");
  });

  test("bidi overrides go, so text cannot be displayed in another order", () => {
    assert.equal(cleanDeviceName("\u202Eenohp\u202C \u2066x\u2069"), "enohp x");
  });

  test("invisible characters go, so two names cannot look identical", () => {
    assert.equal(cleanDeviceName("Pix\u200Bel\uFEFF\u3164\u00AD"), "Pixel");
  });

  test("line breaks and runs of space collapse to one space", () => {
    assert.equal(cleanDeviceName(" Pixel\r\n\t 8\u2028\u00A0Pro "), "Pixel 8 Pro");
  });

  test("a name with no letter or digit left is no name", () => {
    for (const name of ["", "   ", "\u200B\u202E", "\u3164", "---", "🎉"]) {
      assert.equal(cleanDeviceName(name), null, JSON.stringify(name));
    }
    assert.equal(cleanDeviceName(null), null);
  });

  test("the cap never leaves half an emoji or a trailing space", () => {
    assert.equal(cleanDeviceName("x".repeat(500))?.length, MAX_DEVICE_NAME_LENGTH);

    const emoji = cleanDeviceName("x".repeat(MAX_DEVICE_NAME_LENGTH - 1) + "🎉🎉");
    assert.ok(emoji?.endsWith("x🎉"));
    assert.ok(emoji?.isWellFormed());

    const spaced = cleanDeviceName("x".repeat(MAX_DEVICE_NAME_LENGTH - 1) + " tail");
    assert.equal(spaced, "x".repeat(MAX_DEVICE_NAME_LENGTH - 1));
  });
});
