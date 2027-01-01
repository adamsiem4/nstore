import { afterAll, mock } from "bun:test";
import { createCatalogDatabase } from "./database";

/** Keep the Neon integration check when a development database is configured. */
export async function setupTestCatalog() {
  if (process.env.DATABASE_URL) return;

  const db = await createCatalogDatabase();
  afterAll(() => db.$client.close());
  mock.module("@/server/db", () => ({ getDb: () => db }));
}
