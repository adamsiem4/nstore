import assert from "node:assert/strict";
import { mock, test } from "bun:test";
import { catalog } from "@/server/db/seed/products";
import { getProduct, getProducts } from "@/server/queries/products";
import { setupTestCatalog } from "../../helpers/catalog";

await setupTestCatalog();

// `use cache` is a build-time directive; outside Next.js its lifetime call has nothing to configure.
mock.module("next/cache", () => ({ cacheLife: () => {}, io: async () => {} }));

test("seed match, lookup, and category search", async () => {
  const products = await getProducts();
  assert.deepEqual(
    products,
    catalog,
    "database catalog must match src/server/db/seed — run bun run db:seed",
  );
  const kettle = products.find((p) => p.id === "cream-electric-kettle");
  assert.ok(kettle);
  assert.deepEqual(await getProduct(kettle.id), kettle);
  assert.deepEqual(await getProducts("  KETTLE  "), [kettle]);
  assert.deepEqual(
    await getProducts("  HOME COMFORT  "),
    products.filter((p) => p.category === "Home comfort"),
    "category navigation must search independently of product names",
  );
  assert.deepEqual(
    (await getProducts("silicone seals")).map((p) => p.id),
    ["glass-storage-jars"],
    "search must include descriptions",
  );
  assert.deepEqual(
    await getProducts("%"),
    products.filter((p) => `${p.name} ${p.description} ${p.category}`.includes("%")),
    "search must treat % literally",
  );
  assert.deepEqual(await getProducts(""), products);
  assert.deepEqual(await getProducts("no-such-household-product"), []);
  assert.equal(await getProduct("nope"), undefined);
});
