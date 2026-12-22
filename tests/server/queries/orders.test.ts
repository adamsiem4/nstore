import assert from "node:assert/strict";
import { afterAll, beforeEach, mock, test } from "bun:test";
import { orderItems, payments, products } from "@/server/db/schema";
import { catalog } from "@/server/db/seed/products";
import { createTestDatabase } from "../../helpers/database";

const order = { id: "pi_12345678", amount: 1200, currency: "eur", createdAt: new Date() };
const items = Array.from({ length: 12 }, (_, index) => ({
  id: `li_${index}`, description: `Item ${index}`, quantity: 1, amount_total: 100, currency: "eur",
}));
const db = await createTestDatabase();
afterAll(() => db.$client.close());
let paginated = false;
let failPage = false;
let stripeCalls = 0;
let pageRequests: string[] = [];

beforeEach(async () => {
  await db.delete(orderItems);
  await db.delete(payments);
  await db.delete(products);
  await db.insert(payments).values({ ...order, status: "succeeded", clerkUserId: "user" });
  paginated = false;
  failPage = false;
  stripeCalls = 0;
  pageRequests = [];
});

mock.module("@/server/db", () => ({ getDb: () => db }));

mock.module("@/server/services/stripe", () => ({
  getStripe: () => {
    stripeCalls++;
    return {
      checkout: {
        sessions: {
          list: async () => ({
            data: [{
              id: "cs_order",
              payment_intent: { metadata: { fulfillment: "shipped" } },
              line_items: { has_more: paginated, data: items.slice(0, paginated ? 10 : 2) },
            }],
          }),
          listLineItems: (id: string) => ({
            autoPagingToArray: async () => {
              pageRequests.push(id);
              if (failPage) throw new Error("Stripe unavailable");
              return items;
            },
          }),
        },
      },
    };
  },
}));

const { getOrders } = await import("@/server/queries/orders");

test("an empty order history works without Stripe credentials", async () => {
  assert.deepEqual(await getOrders("another-user"), []);
  assert.equal(stripeCalls, 0);
});

test("saved items survive a rename and reseed, preserve line order and require no Stripe list calls", async () => {
  const product = catalog[0];
  await db.insert(products).values({ ...product, name: "Renamed", position: 0 });
  const line = { paymentId: order.id, productId: product.id, quantity: 2, amount: 600, currency: "eur" };
  await db.insert(orderItems).values([
    { ...line, id: "li_second", name: "Second", position: 1 },
    { ...line, id: "li_first", name: "Original", position: 0 },
  ]);
  const [saved] = await getOrders("user");
  assert.deepEqual(saved.items.map((item) => item.name), ["Original", "Second"]);
  assert.equal(saved.items[0].product?.id, product.id);
  assert.equal(stripeCalls, 0);
  assert.deepEqual(await getOrders("another-user", "12345678"), []);
  await db.delete(products);
  paginated = true;
  const [detail] = await getOrders("user", "12345678");
  assert.equal(detail.fulfillment, "shipped");
  assert.equal(detail.items[0].product, undefined);
  assert.equal(detail.items[0].name, "Original");
  assert.deepEqual(pageRequests, []);
});

test("small orders use the expanded items without an extra request", async () => {
  const [result] = await getOrders("user");
  assert.deepEqual(result.items.map(item => item.id), ["li_0", "li_1"]);
  assert.deepEqual(pageRequests, []);
});

test("order history includes every line exactly once across Stripe pages", async () => {
  paginated = true;
  const [result] = await getOrders("user");
  assert.deepEqual(result.items.map(item => item.id), items.map(item => item.id));
  assert.deepEqual(pageRequests, ["cs_order"]);
});

test("a failed page leaves the order visible without a misleading partial list", async () => {
  paginated = failPage = true;
  const [result] = await getOrders("user", "12345678");
  assert.equal(result.amount, order.amount);
  assert.equal(result.fulfillment, "shipped");
  assert.deepEqual(result.items, []);
});
