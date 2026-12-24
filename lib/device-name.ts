/**
 * Cleaning up a device's self-reported name.
 *
 * The name arrives on an unauthenticated request and is later shown on /link
 * to the person deciding what is signed in to their account. React escapes
 * it, so it cannot inject markup. What it could still do is mislead: reorder
 * its own text with bidi overrides, or hide characters so two names look the
 * same.
 *
 * It is cleaned rather than rejected. A phone with an unusual name should get
 * a plainer label, not a failed sign-in.
 *
 * What this cannot do is judge meaning. "Your laptop" is a valid name for a
 * device that is not your laptop, so nothing should treat a name as proof of
 * which device it is.
 */

export const MAX_DEVICE_NAME_LENGTH = 80;

/** Returns a safe-to-display name, or null if nothing readable is left. */
export function cleanDeviceName(raw: string | null): string | null {
  if (!raw) return null;

  const cleaned = raw
    // Every kind of whitespace, line breaks included, becomes one space.
    .replace(/\s+/gu, " ")
    // \p{C}: control characters (NUL among them, which Postgres refuses to
    // store), bidi overrides and zero-width characters. The second class adds
    // invisible characters that Unicode files as letters or marks.
    .replace(/[\p{C}\p{Default_Ignorable_Code_Point}]/gu, "")
    // Removing a character can leave the spaces on either side of it touching.
    .replace(/ +/g, " ")
    .trim();

  // Array.from splits by code point, so the cap cannot cut an emoji in half.
  const capped = Array.from(cleaned)
    .slice(0, MAX_DEVICE_NAME_LENGTH)
    .join("")
    .trimEnd();

  return /[\p{L}\p{N}]/u.test(capped) ? capped : null;
}
