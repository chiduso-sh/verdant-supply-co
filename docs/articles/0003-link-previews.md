# 0003 · Link previews

## The problem

Paste the shop's address into LinkedIn and it had no image to show, only the
plain page title and description to go on. Sites describe themselves to LinkedIn,
WhatsApp and X through Open Graph tags, a few `<meta>` lines in the page's
`<head>`. The shop had none.

## What changes for you

- A shared link now has a large card: your LinkedIn thumbnail, the shop's name
  and its description.
- It works for every page, not only the home page. Each page reports its own
  address, so a shared product link still leads to that product.
- Nothing changes on the site itself. There is no database change and no new
  environment variable.

LinkedIn remembers what it saw the last time a link was shared. If the old
card shows up after this is live, run the address through LinkedIn's
[Post Inspector](https://www.linkedin.com/post-inspector/), which fetches it
again.

## Decisions and why

- **Your thumbnail is used exactly as it is.** It is 2400×1254 and 251 KB.
  LinkedIn asks for at least 1200×627, a 1.91:1 shape and under 5 MB. The
  original folder, `linkedin/`, is not tracked by git, so the image was copied
  into `app/`.
- **The site's address is written in the code.** Crawlers need full URLs, and
  the shop has one public address. If you move to a custom domain, change
  `metadataBase` in `lib/site-metadata.ts`.
- **Pages keep their own titles.** `/link` is shared as "Link a device", not
  under the home page's title.
- **The page address is relative.** Every page inherits the site-wide settings.
  Writing the home page's address there would have told LinkedIn that every
  product link is really the home page.

## How it works

Next.js treats metadata like props passed down a component tree: the root layout
sets defaults, and a page overrides what it needs. The defaults now live in
`lib/site-metadata.ts`, and `app/layout.tsx` exports them.

The image needs no code. Next looks for a file named `opengraph-image.png` in
`app/`, with its alt text in `opengraph-image.alt.txt` beside it, and writes the
image tags for every page, including the ones X reads.

## Tests

Six new tests, 344 in total. They check that addresses resolve against the
public site, that no page is forced to share the home page's address or title,
and that the image keeps the right shape, a small size and its alt text. A
broken preview is silent, because the site itself still works, so the tests are
there to notice.

The production build was also run locally and read the way LinkedIn's crawler
reads it. The home page, a product page, `/link` and `/cart` all had the full
set of tags, and the image came back identical to your thumbnail. The real card
on LinkedIn can only be checked once this is live.

## Not in this PR

- **Plant photos.** The thumbnail's screenshot shows the current random
  pictures, so two of the "Plants" are a rock face and a city tower. Retake it
  when the real photos are in. It also says "310 tests", which is now 344.
- **A card per product.** Product links use the shop's title and image for now.
  Their own photo is worth showing once it is a real one.
