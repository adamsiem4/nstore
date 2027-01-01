import { createCatalogDatabase } from "../helpers/database";

// Route handlers and Server Components can be evaluated in separate module graphs.
const context = globalThis as typeof globalThis & { nstoreDatabase?: ReturnType<typeof createCatalogDatabase> };
const db = await (context.nstoreDatabase ??= createCatalogDatabase());
export function getDb() {
  return db;
}
