# 0002 · CORS allowlist and cleaner device names

## The problem

**CORS.** Every API response said `Access-Control-Allow-Origin: *`, meaning a
page on any website could call the API from a visitor's browser and read the
answer. That was not a live hole, because the session cookie was never allowed
to travel with those calls. It was a trap: one later change adding
`Allow-Credentials` would have made it a real one.

**Device names.** `POST /api/auth/device` accepts a `deviceName` from anyone,
and `/link` shows it to the account owner. The only check was a cut at 80
characters. Writing the tests also turned up a bug: a name containing a NUL
character made the endpoint return a 500, because Postgres can't store one.

## What changes for you

- Only `http://localhost:8081` (`npm run web` in `mobile/`) can call the API
  from another origin. The website and the phone app are unaffected: the
  website is same-origin, and a native app isn't a browser.
- If you ever host a web build of the app elsewhere, or run Expo on another
  port, add that origin to `ALLOWED_ORIGINS` in `lib/server/http.ts`. Until
  then the browser will block it.
- Odd device names are tidied. "Pixel 8 Pro (Android)" is stored as is.

No database change and no new environment variable.

## Decisions and why

- **The list is in code, not an environment variable.** It has one entry, and a
  change to who may call the API should go through a pull request.
- **Origins are compared whole.** A "starts with" check would let in
  `http://localhost:8081.evil.example`.
- **Names are cleaned, not rejected.** A phone with an unusual name should get
  a plainer label, not a failed sign-in.
- **The rules target characters, not wording.** Control characters, invisible
  characters and text-reversing marks are removed. Accents, Chinese, Arabic and
  emoji stay. A name with no letter or digit left shows as "Unnamed device".

## How it works

`route()` already wraps every handler, like a layout component wrapping every
page. It now also stamps the CORS headers on whatever comes back, success or
error, so no route can forget them. The cart stream used to set its own
wildcard, and that line is gone. An origin on the list is echoed back; any
other gets no permission headers. `Vary: Origin` tells caches the answer
depends on who asked.

`cleanDeviceName()` in `lib/device-name.ts` runs just before the insert.

## Tests

Six CORS tests, two route tests for names, and seven unit tests. Eleven rules
were each broken on purpose, and a test failed every time. Examples: allowing
any origin, matching by prefix, restoring the stream's wildcard, and skipping
the name cleaning.

Also checked in a real browser against a local server: the app loads its
products from `localhost:8081`, the same page opened as `127.0.0.1:8081` is
blocked, and the website works as before.

## Not in this PR

- **Judging what a name says.** "Your laptop" is a valid name for a device that
  isn't yours. `/link` also shows the name only *after* you approve; showing it
  before would help more than any filter, and belongs with the UI work.
- **Blocking the calls themselves.** CORS stops another site reading a reply,
  not sending a simple request. The rate limit is what caps those.
