# 0005 · A preview image with the real plants

## The problem

The image people see when the shop is shared was made on 5 December, before the
real photos. Its screenshot showed a rock face and a city tower labelled
"Plants". It also said "310 tests", a number that was already wrong: there are
351 now.

## What changes for you

- A shared link shows the shop as it looks today, with the monstera, the fiddle
  leaf fig and the snake plant.
- The "310 tests · CI" label now reads "Tested · CI".
- `linkedin/thumbnail.png` on your computer is the same new image, ready to
  upload to LinkedIn. The old files are in `linkedin/original/`.

Nothing changes on the site itself.

## Decisions and why

- **The layout is yours, untouched.** Only the screenshot and that one label
  changed. The screenshot is cropped where it was before, so the tops of the
  plants show and the pots don't.
- **No test count.** Every pull request that adds a test would make the number
  wrong again, and nobody would think to redo the image.
- **The source files stay out of the repo.** `linkedin/` was already kept out of
  git on your computer. Only the finished image is needed to run the site.

## How it works

The image is a small web page, `linkedin/thumbnail.html`, photographed by a
browser. It is like a React component that takes a screenshot as a prop: change
the prop, render again, and the layout stays the same.

1. Chrome opened the live home page at 1440×900, at double sharpness, and saved
   `site-home.png`.
2. Chrome opened `thumbnail.html`, which places that picture in the browser
   frame, and saved it at 2400×1254.
3. The result was copied to `app/opengraph-image.png`, where Next.js picks it
   up by name.

Next.js adds a code to the image's address that depends on its contents. A new
image therefore gets a new address, so an app that saved the old picture won't
mistake it for this one. LinkedIn also remembers the whole card for a page, and
[Post Inspector](https://www.linkedin.com/post-inspector/) makes it look again.

## Tests

No new tests. The ones from [0003](0003-link-previews.md) already check the
image's shape, size and alt text, and they pass on the new file, along with the
rest of the 351.

The production build was also run locally. The home page pointed to the new
image, and the image it served was identical to the file.

## Not in this PR

- **A card per product.** A shared product link still shows this image. With real
  photos in place, each product could now show its own.
