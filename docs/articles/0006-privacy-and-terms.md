# 0006 · Privacy policy and terms

## The problem

Google's sign-in settings ask for a link to a privacy policy and terms of
service, and call them required for an app open to the public. The shop had
neither. It does store personal details (names, emails, delivery addresses), so
visitors arriving from LinkedIn should be able to see what happens to them.

## What changes for you

- Two new pages, `/privacy` and `/terms`, linked from the footer of every page.
- **Your email address is public on both**, and in this public repo, as the
  contact.
- **You are promising to delete people's data when they ask.** There is no button
  for it, so you would do it by hand in Neon. Delete the person's orders first:
  the database refuses to delete a user who still has any. Their cart, sessions
  and linked devices go with the user.

After this is live, put the two links on Google's Branding page and save.

## Decisions and why

- **The policy describes the code, not a template.** Each line was checked
  against what the shop does. For example, it says Google's sign-in tokens are
  stored, because they are, even though nothing uses them afterwards.
- **It tells people they can use a made-up address.** Nothing ships, so there is
  no reason to collect a real one.
- **It admits what isn't tidy.** Signed-out devices stay on record, and the
  network addresses kept for rate limiting are never cleared automatically.
- **No promised deadline or named country.** The pages don't say how fast you
  answer a deletion request or which country's law applies. Those are yours to
  decide.

These pages are plain, honest descriptions. They haven't been reviewed by a
lawyer, and would need to be before the shop took real payments.

## How it works

Both pages are ordinary React components with no data of their own, sharing one
frame, `components/legal-page.tsx`, for the title, date and text column. The
email address is in `lib/contact.ts`, so changing it there changes it everywhere.

The "last updated" date is typed by hand. A date that moved on every deploy
would say the policy had changed when it hadn't.

## Tests

Six new tests, 357 in total. The useful one lists every database table beside
the words in the policy that cover it. Add a table without deciding whether it
holds personal data and the build fails. It can't notice a new column in a table
that is already listed, so that still needs a person to remember.

The others check that both pages give a contact address, that the four services
handling data are named, and that the footer links are there.

The production build was also opened in a browser at desktop and phone sizes.

## Not in this PR

- **A delete-my-account button.** Worth adding if requests start coming in.
- **Clearing old records automatically**: signed-out devices and rate-limit
  addresses.
- **The phone app.** It doesn't link to these pages yet. An app store would ask
  for that.
