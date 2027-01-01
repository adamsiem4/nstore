import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { productDetails, products } from "@/server/db/schema";
import { sheets } from "@/server/db/seed/product-details";
import { catalog } from "@/server/db/seed/products";

/** An isolated PostgreSQL instance running the same migrations as Neon. */
export async function createTestDatabase() {
  const db = drizzle(new PGlite());
  await migrate(db, { migrationsFolder: "drizzle" });
  return db;
}

export async function createCatalogDatabase() {
  const db = await createTestDatabase();
  await db.insert(products).values(catalog.map((product, position) => ({ ...product, position })));
  await db.insert(productDetails).values(catalog.map(({ id }) => ({ productId: id, ...sheets[id] })));
  return db;
}
