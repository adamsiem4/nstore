import assert from "node:assert/strict";
import { afterAll, beforeEach, mock, test } from "bun:test";
import Stripe from "stripe";
import { orderItems, payments } from "@/server/db/schema";
import { createTestDatabase } from "../../../../helpers/database";

const db = await createTestDatabase();
afterAll(() => db.$client.close());
mock.module("@/server/db", () => ({ getDb: () => db }));
const paymentRows = () => db.select().from(payments);
const itemRows = () => db.select().from(orderItems).orderBy(orderItems.position);

process.env.STRIPE_SECRET_KEY = "sk_test_nstore";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_nstore";

// What Stripe, Postgres and Resend hold; each test sets these, the route reads them.
let intent: Record<string, unknown> | null = null; // null: an intent Stripe doesn't know
let session: Record<string, unknown> | null = null; // null: a payment made outside Checkout
let allLineItems: Record<string, unknown>[] = []; // what Stripe returns when asked for every line item
let sent: { to: string; subject: string; html: string; text: string; key?: string }[] = [];
let emailConfigured = true;
let failSend = false;

beforeEach(async () => {
  intent = null;
  session = null;
  allLineItems = [];
  await db.delete(orderItems);
  await db.delete(payments);
  sent = [];
  emailConfigured = true;
  failSend = false;
});

// Real signature checks; only the lookups are stubbed.
mock.module("@/server/services/stripe", () => ({
  getStripe: () => {
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
    stripe.paymentIntents.retrieve = (async () => {
      if (intent) return intent;
      throw new Stripe.errors.StripeInvalidRequestError({
        type: "invalid_request_error",
        code: "resource_missing",
        message: "No such payment_intent",
      });
    }) as never;
    stripe.checkout.sessions.list = (async () => ({ data: session ? [session] : [] })) as never;
    stripe.checkout.sessions.listLineItems = (() => ({ autoPagingToArray: async () => allLineItems })) as never;
    return stripe;
  },
}));
mock.module("@/server/services/resend", () => ({
  isEmailConfigured: () => emailConfigured,
  sendEmail: async (email: { to: string; subject: string; html: string; text: string }, key?: string) => {
    if (failSend) throw new Error("Resend failed: unavailable");
    sent.push({ ...email, key });
  },
}));
// Load the route after mocks; a static import would initialize the real Stripe, Resend and db modules.
const { POST } = await import("@/app/api/webhooks/stripe/route");

const payload = JSON.stringify({
  id: "evt_nstore",
  object: "event",
  type: "customer.created",
  data: { object: { id: "cus_nstore", object: "customer" } },
});

function sign(body: string) {
  return new Stripe(process.env.STRIPE_SECRET_KEY!).webhooks.generateTestHeaderStringAsync({
    payload: body,
    secret: process.env.STRIPE_WEBHOOK_SECRET!,
  });
}

function webhook(headers: HeadersInit = {}, body = payload) {
  return POST(
    new Request("http://localhost/api/webhooks/stripe", { method: "POST", headers, body }),
  );
}

/** A signed `payment_intent.succeeded` delivery for whatever `intent` currently is. */
async function deliver() {
  const body = JSON.stringify({
    id: "evt_paid",
    object: "event",
    type: "payment_intent.succeeded",
    data: { object: { id: "pi_3TestAB12CD34", object: "payment_intent" } },
  });
  return webhook({ "stripe-signature": await sign(body) }, body);
}

const paid = {
  id: "pi_3TestAB12CD34",
  status: "succeeded",
  amount_received: 6495,
  currency: "eur",
  created: 1_790_000_000,
};
const checkout = {
  amount_subtotal: 6000,
  shipping_cost: { amount_total: 495 },
  total_details: { amount_tax: 0, amount_discount: 0 },
  customer_details: { email: "guest@example.com" },
  collected_information: { shipping_details: null },
  line_items: { data: [{ id: "li_1", metadata: { productId: "cream-electric-kettle" }, description: "Cream Electric Kettle", quantity: 2, amount_total: 6000, currency: "eur" }] },
};

test("accepts a valid signature", async () => {
  assert.equal((await webhook({ "stripe-signature": await sign(payload) })).status, 200);
  assert.deepEqual(await paymentRows(), [], "events that are not payment intents write nothing");
});

test("acknowledges a payment intent Stripe doesn't know", async () => {
  const response = await deliver();
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { received: true });
  assert.deepEqual(await paymentRows(), []);
});

test("rejects an invalid or missing signature", async () => {
  assert.equal((await webhook({ "stripe-signature": "invalid" })).status, 400);
  assert.equal((await webhook()).status, 400);
});

test("a paid member order is recorded and emailed once, however often Stripe redelivers", async () => {
  intent = { ...paid, receipt_email: "member@example.com", metadata: { clerkUserId: "user_member" } };
  session = checkout;

  assert.equal((await deliver()).status, 200);
  assert.equal((await paymentRows()).length, 1);
  const [payment] = await paymentRows();
  assert.equal(payment.id, paid.id);
  assert.equal(payment.status, "succeeded");
  assert.equal(payment.clerkUserId, "user_member");
  assert.equal(payment.amount, 6495);
  assert.equal(payment.currency, "eur");
  assert.equal(payment.receiptEmail, "member@example.com");
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, "member@example.com");
  assert.equal(sent[0].key, `payment-confirmation/${paid.id}`, "Resend dedupes concurrent deliveries on this key");
  assert.ok(sent[0].text.includes("Cream Electric Kettle × 2"), "line items come from the Checkout Session");
  assert.ok(sent[0].text.includes("http://localhost/orders/ab12cd34"), "members get a link to their order");
  assert.ok((await paymentRows())[0].confirmationEmailSentAt instanceof Date);

  assert.equal((await deliver()).status, 200);
  assert.equal((await paymentRows()).length, 1, "a redelivery still syncs the payment");
  assert.equal(sent.length, 1, "but never sends a second email");
  assert.deepEqual(await itemRows(), [{
    paymentId: paid.id, id: "li_1", productId: "cream-electric-kettle", position: 0,
    name: "Cream Electric Kettle", quantity: 2, amount: 6000, currency: "eur",
  }]);
});

test("a guest order is emailed to the address typed into Checkout, without an account link", async () => {
  intent = { ...paid, receipt_email: null, metadata: {} };
  session = checkout;

  assert.equal((await deliver()).status, 200);
  assert.equal((await paymentRows())[0].clerkUserId, null);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, "guest@example.com");
  assert.equal((await itemRows()).length, 1);
  assert.ok(sent[0].text.includes("Total paid: €64.95"));
  assert.ok(!sent[0].html.includes("/orders/") && !sent[0].text.includes("/orders/"), "guests have no order page");
  assert.ok((await paymentRows())[0].confirmationEmailSentAt instanceof Date);
});

test("a basket larger than Stripe's first page of line items is listed in full", async () => {
  const line = (n: number) => ({ id: `li_${n}`, description: `Product ${n}`, quantity: 1, amount_total: 500, currency: "eur" });
  allLineItems = Array.from({ length: 12 }, (_, index) => line(index + 1));
  intent = { ...paid, receipt_email: "member@example.com", metadata: { clerkUserId: "user_member" } };
  // Stripe expands the first ten and flags that there are more.
  session = { ...checkout, id: "cs_test_big", line_items: { has_more: true, data: allLineItems.slice(0, 10) } };

  assert.equal((await deliver()).status, 200);
  assert.deepEqual((await itemRows()).map((item) => item.id), allLineItems.map((item) => item.id));
  assert.ok(sent[0].text.includes("Product 10 × 1"));
  assert.ok(sent[0].text.includes("Product 12 × 1"), "items past the first page are in the email");
});

test("unpaid, unaddressed and email-disabled payments are recorded without an email", async () => {
  intent = { ...paid, status: "processing", amount_received: 0, receipt_email: "member@example.com", metadata: { clerkUserId: "user_member" } };
  session = checkout;
  assert.equal((await deliver()).status, 200);
  assert.equal((await paymentRows())[0].status, "processing");
  assert.deepEqual(await itemRows(), []);

  // Paid outside Checkout with no receipt address: nobody to write to.
  intent = { ...paid, receipt_email: null, metadata: {} };
  session = null;
  assert.equal((await deliver()).status, 200);

  // README: an empty Resend variable disables email. Stripe must still get a 200.
  intent = { ...paid, receipt_email: "member@example.com", metadata: { clerkUserId: "user_member" } };
  session = checkout;
  emailConfigured = false;
  assert.equal((await deliver()).status, 200);

  assert.equal((await paymentRows()).length, 1, "every delivery updates the same payment");
  assert.equal((await itemRows()).length, 1, "items are saved without Resend");
  assert.deepEqual(sent, []);
  assert.equal((await paymentRows())[0].confirmationEmailSentAt, null, "so a later delivery can still send it");
});

test("a failed send fails the delivery, so Stripe retries and the email is not marked sent", async () => {
  intent = { ...paid, receipt_email: "member@example.com", metadata: { clerkUserId: "user_member" } };
  session = checkout;
  failSend = true;

  await assert.rejects(deliver(), /Resend failed/);
  assert.equal((await paymentRows()).length, 1, "the payment itself is already recorded");
  assert.equal((await paymentRows())[0].confirmationEmailSentAt, null);

  assert.equal((await itemRows()).length, 1, "a failed email leaves the items saved");
  failSend = false;
  assert.equal((await deliver()).status, 200);
  assert.equal((await itemRows()).length, 1, "retrying the email does not duplicate items");
  assert.equal(sent.length, 1);
});
