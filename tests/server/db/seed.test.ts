import assert from "node:assert/strict";
import { test } from "bun:test";
import { sheets } from "@/server/db/seed/product-details";
import { catalog } from "@/server/db/seed/products";

test("the seed has unique product IDs, whole-euro prices and local images", async () => {
  const ids = catalog.map(({ id }) => id);
  assert.ok(ids.length > 0);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(Object.keys(sheets).sort(), ids.sort(), "each product must have exactly one sheet");
  for (const { id, price, image } of catalog) {
    assert.ok(Number.isSafeInteger(price) && price > 0, `${id}: invalid price`);
    assert.equal(image, `/products/${id}.webp`);
    assert.ok(await Bun.file(`public${image}`).exists(), `${id}: missing image`);
  }
});

// A product page renders the whole sheet, so a missing or thin one is a hole in
// the page, not a degraded section.
test("every product has a complete detail sheet", () => {
  for (const product of catalog) {
    const sheet = sheets[product.id];
    assert.ok(sheet, `${product.id} has no detail sheet`);
    assert.equal(sheet.highlights.length, 3, `${product.id}: three highlights`);
    assert.ok(sheet.specs.length >= 5, `${product.id}: at least five spec rows`);
    assert.ok(sheet.materials.length >= 2, `${product.id}: at least two materials`);
    assert.ok(sheet.inBox.length >= 2, `${product.id}: at least two box contents`);
    assert.ok(sheet.care.trim().length > 0, `${product.id}: care line`);

    const filled = [
      ...sheet.highlights.flatMap((h) => [h.title, h.body]),
      ...sheet.specs.flatMap((s) => [s.label, s.value]),
      ...sheet.materials,
      ...sheet.inBox,
    ];
    assert.ok(filled.every((value) => value.trim().length > 0), `${product.id}: no blank fields`);
  }
});

// Numbers quoted in the catalog description must reappear in the sheet: the two
// are shown on the same page and may not disagree.
test("sheet figures match the catalog description", () => {
  const measurement = /\d[\d.,]*\s?(?:L\b|ml\b|cm\b|mm\b|W\b|m²|°C|bar\b)/gi;
  for (const product of catalog) {
    const sheet = sheets[product.id];
    assert.ok(sheet);
    const flat = JSON.stringify(sheet).replace(/\s+/g, "").toLowerCase();
    for (const fact of product.description.match(measurement) ?? []) {
      const needle = fact.replace(/\s+/g, "").toLowerCase();
      assert.ok(flat.includes(needle), `${product.id}: sheet drops "${fact}" from the description`);
    }
  }
});
