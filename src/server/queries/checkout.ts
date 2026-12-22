import "server-only";

import { createHash } from "node:crypto";
import type Stripe from "stripe";
import type { orderItems } from "@/server/db/schema";

/** Match the exact cookie at checkout, including its revision, without sending it to Stripe. */
export function cartReference(cookie: string | undefined) {
  return cookie ? createHash("sha256").update(cookie).digest("hex") : undefined;
}

/** Stripe can truncate expanded line_items. The paginated list starts at the first item. */
export async function getCheckoutItems(stripe: Stripe, session: Stripe.Checkout.Session | null | undefined) {
  if (!session) return [];
  if (session.line_items && !session.line_items.has_more) return session.line_items.data;

  return stripe.checkout.sessions
    .listLineItems(session.id, { limit: 100 })
    .autoPagingToArray({ limit: 1000 });
}

export function orderItemRows(paymentId: string, items: Stripe.LineItem[]): (typeof orderItems.$inferSelect)[] {
  return items.map((item, position) => ({
    paymentId,
    id: item.id,
    position,
    productId: item.metadata?.productId || null,
    name: item.description,
    quantity: item.quantity,
    amount: item.amount_total,
    currency: item.currency,
  }));
}
