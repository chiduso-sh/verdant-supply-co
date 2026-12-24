# 0004 · Real product photos

## The problem

The shop's pictures came from `picsum.photos`, which returns a random photo for
any address. The product names were right and the pictures weren't: the preview
image for LinkedIn shows a rock face and a city tower, both labelled "Plants".

## What changes for you

**Nothing yet on the live shop.** This PR adds the photos and teaches the seed
script where they are. The picture addresses live in the production database,
and only running the seed changes those. The order matters:

1. Merge this, so the photos are online.
2. Run `npm run db:seed`, which switches the 12 products over.

Doing it the other way round would point the shop at pictures that don't exist
yet.

## Decisions and why

- **Free stock photos, one per product.** Eleven are from Unsplash and one is
  from Pexels. Both licences allow commercial use without credit. The
  photographers are credited anyway in [photo-credits.md](../photo-credits.md).
- **The photos live in the repo.** At 2.3 MB for all twelve they are small
  enough, and the shop no longer depends on another site to show its products.
- **Their addresses are written in full.** The phone app reads the same address
  from the API. `/products/zz-plant.jpg` means something on the website and
  nothing on a phone.
- **`picsum.photos` stays allowed.** A guest's cart is saved in their browser
  together with the picture address it had at the time. If that address were no
  longer allowed, anyone with an old cart would see broken pictures in it.

Some photos don't match their description exactly. The slate planter is pale
grey and a different shape from the ochre one, the terracotta pots are close in
size, and the copper can is smooth where the text says hammered.

## How it works

Files in `public/` are served as they are, so `public/products/zz-plant.jpg`
is at `/products/zz-plant.jpg`, beside the product's own page at
`/products/zz-plant`. The file name is the product's slug, so the address can be
worked out from the product and there is no second list to keep in step.

The product list moved out of the seed script into `lib/seed-catalogue.ts`.
Importing the script would run it against the database; importing the list
doesn't, which is what lets the tests read it. The products themselves are
unchanged.

## Tests

Seven new tests, 351 in total. They check that every product has a photo and no
photo is left over, that each is square and a sensible size, that the shop may
show them, that old carts still work, and that every photo is credited.

The production build was also run locally. All 12 photos and all 12 product
pages loaded, the old pictures still worked, and a picture from an unlisted site
was refused. The new photos can't be seen inside the shop's own pages until the
seed has run.

## Not in this PR

- **Running the seed.** It writes to the production database, so it waits for
  your yes.
- **A new LinkedIn image.** It needs a screenshot of the shop with the new
  photos, so it comes after the seed.
