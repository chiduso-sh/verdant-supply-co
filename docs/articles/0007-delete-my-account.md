# 0007 · Delete my account

## The problem

The privacy policy promises that people can have their data deleted. Until now
that meant they emailed you and you removed the rows by hand in Neon, in the
right order. Once sign-in is open to everyone, those requests can come from
strangers, and a slip in the database could delete the wrong person.

## What changes for you

- A new page, `/account`, linked from the footer as **Account**. It shows which
  Google account is signed in and has a **Delete my account** button.
- The person types `delete` to confirm. Their profile, cart, orders and linked
  devices are then gone at once, and they land on a page that says so.
- **You lose the orders too.** There is no copy and no undo.
- You only handle an email request when someone can't sign in.
- The privacy policy now points to the button.

No database change and no new environment variable.

## Decisions and why

- **Orders are deleted, not kept with the name removed.** A real shop might have
  to keep sales records. This one takes no payment, so there is no reason to.
- **A typed word, not a second Google sign-in.** It stops a stray tap. It does
  not stop someone using a browser that was left signed in.
- **The website only.** The phone app signs in through the website anyway, so
  its users can delete their account there.
- **The policy says what the button can't reach**: confirmation emails already
  sent, and any logs or backups that Vercel, Neon and Brevo keep.

## How it works

The form calls a server action, `app/account/actions.ts`. Think of it as an
`onSubmit` that runs on the server. It takes the user from the session, never
from the form, so there is no id to tamper with.

The database refuses to delete a user who still has orders. That rule stays,
because it protects orders from every other piece of code. So
`lib/server/account.ts` deletes the orders and then the user, as one
transaction: both happen or neither does. The cart, sessions and linked devices
go with the user automatically.

The browser also keeps its own copy of a signed-in cart. The final page clears
it, so nothing is left behind on a shared computer.

## Tests

Seven new tests, 364 in total. The main one takes a snapshot of every table,
adds a customer with something in each table that can hold it, deletes them, and
checks that the database matches the snapshot exactly. A new table that points
at a user fails this test until someone adds it.

Others check that a failure half-way loses nothing, that a wrong word or a
signed-out visitor deletes nothing, and that a linked phone stops working.

The whole flow was also clicked through in a browser, on a copy of the site with
a temporary database. **It has not been tried with a real Google account.**

## Not in this PR

- **A button in the phone app.** An app store would ask for one. Until then, a
  phone that is open when the account is deleted shows errors, and returns to
  the sign-in screen the next time it starts.
- **Clearing old records automatically**: rate-limit addresses, and signed-out
  devices of people who keep their account.
