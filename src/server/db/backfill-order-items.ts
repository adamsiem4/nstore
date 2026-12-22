import { and, eq, notExists } from "drizzle-orm";
import { getDb } from "@/server/db";
import { orderItems, payments } from "@/server/db/schema";
import { getCheckoutItems, orderItemRows } from "@/server/queries/checkout";
import { getStripe } from "@/server/services/stripe";

// Import historical checkouts without replaying webhooks or sending email.
const db = getDb();
const stripe = getStripe();
const missing = await db.select({
  id: payments.id,
  userId: payments.clerkUserId,
  amount: payments.amount,
  currency: payments.currency,
}).from(payments).where(and(
  eq(payments.status, "succeeded"),
  notExists(db.select({ id: orderItems.id }).from(orderItems).where(eq(orderItems.paymentId, payments.id))),
));

let inserted = 0;
let skipped = 0;
for (const payment of missing) {
  const { data: [session] } = await stripe.checkout.sessions.list({
    payment_intent: payment.id,
    expand: ["data.payment_intent", "data.line_items"],
    limit: 1,
  });
  const intent = session?.payment_intent;
  if (!session || session.payment_status !== "paid" || !intent || typeof intent === "string" ||
      intent.id !== payment.id || (intent.metadata.clerkUserId || null) !== payment.userId ||
      session.amount_total !== payment.amount || session.currency !== payment.currency) {
    skipped++;
    continue;
  }
  const items = orderItemRows(payment.id, await getCheckoutItems(stripe, session));
  if (!items.length) {
    skipped++;
    continue;
  }
  const saved = await db.insert(orderItems).values(items).onConflictDoNothing().returning({ id: orderItems.id });
  inserted += saved.length;
}

console.log(`Checked ${missing.length} payments, inserted ${inserted} items, skipped ${skipped} unmatched payments.`);
