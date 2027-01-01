import assert from "node:assert/strict";
import { test } from "bun:test";
import { getDb } from "@/server/db";
import { productDetails } from "@/server/db/schema";
import { sheets } from "@/server/db/seed/product-details";
import { getProductDetails } from "@/server/queries/product-details";
import { setupTestCatalog } from "../../helpers/catalog";

await setupTestCatalog();

test("stored sheets match the seed and product lookups", async () => {
  // Compare the entire table in one request, then exercise the page query for a hit and a miss.
  const rows = await getDb().select().from(productDetails);
  const stored = Object.fromEntries(rows.map(({ productId, ...sheet }) => [productId, sheet]));
  assert.deepEqual(stored, sheets, "database detail sheets must match src/server/db/seed");

  const id = "cream-electric-kettle";
  assert.deepEqual(await getProductDetails(id), sheets[id]);
  assert.equal(await getProductDetails("no-such-product"), undefined);
});
