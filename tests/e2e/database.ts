import { productDetails, products } from "@/server/db/schema";
import { sheets } from "@/server/db/seed/product-details";
import { catalog } from "@/server/db/seed/products";
import { createTestDatabase } from "../helpers/database";

async function seed() {
  const db = await createTestDatabase();
  await db.insert(products).values(catalog.map((product, position) => ({ ...product, position })));
  await db.insert(productDetails).values(catalog.map(({ id }) => ({ productId: id, ...sheets[id] })));
  return db;
}

// Route handlers and Server Components can be evaluated in separate module graphs.
const context = globalThis as typeof globalThis & { nstoreDatabase?: ReturnType<typeof seed> };
const db = await (context.nstoreDatabase ??= seed());
export function getDb() {
  return db;
}
