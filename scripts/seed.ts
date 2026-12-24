import { config } from "dotenv";
import { CATALOG, productPhotoUrl } from "../lib/seed-catalogue";

// Must run before anything touches process.env.DATABASE_URL.
config({ path: ".env.local" });

async function seed() {
  // Imported dynamically, not at the top of the file: a static import is
  // hoisted above the dotenv call above, so lib/db would be evaluated before
  // DATABASE_URL exists and would throw on a perfectly valid .env.local.
  const { db } = await import("../lib/db");
  const { products } = await import("../lib/db/schema");

  console.log(`Seeding ${CATALOG.length} products...`);

  for (const item of CATALOG) {
    const row = {
      ...item,
      imageUrl: productPhotoUrl(item.slug),
    };

    // Upsert by slug. Products are never deleted, because order_items
    // reference them with ON DELETE RESTRICT.
    await db
      .insert(products)
      .values(row)
      .onConflictDoUpdate({ target: products.slug, set: row });

    console.log(`  ok  ${item.slug}`);
  }

  console.log("Done.");
}

seed().catch((error) => {
  console.error(error);
  process.exit(1);
});
