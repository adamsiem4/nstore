import { and, asc, desc, eq, ilike, inArray, or } from "drizzle-orm";
import { getDb } from "@/server/db";
import { orderItems, payments, products } from "@/server/db/schema";
import { getCheckoutItems, orderItemRows } from "@/server/queries/checkout";
import { getStripe } from "@/server/services/stripe";

export type Order = Awaited<ReturnType<typeof getOrders>>[number];

/** What customers see and type: the payment id's last 8 characters, uppercased. */
export const orderNumber = (id: string) => id.slice(-8).toUpperCase();

/** The user's 20 latest paid orders, or just the one whose order number is `number`. */
export async function getOrders(userId: string, number?: string) {
  // Also keeps LIKE wildcards out of the suffix match below.
  if (number !== undefined && !/^[a-z0-9]{8}$/i.test(number)) return [];

  // The Stripe webhook records every payment with the Clerk id it was made under.
  // shortcut: the 8-character suffix is unique per user in practice, not by
  // constraint; store an order number in the webhook if collisions ever matter.
  const db = getDb();
  const orders = await db
    .select({
      id: payments.id,
      amount: payments.amount,
      currency: payments.currency,
      createdAt: payments.createdAt,
    })
    .from(payments)
    .where(
      and(
        eq(payments.clerkUserId, userId),
        eq(payments.status, "succeeded"),
        number ? ilike(payments.id, `%${number}`) : undefined,
      ),
    )
    .orderBy(desc(payments.createdAt))
    .limit(number ? 1 : 20);

  if (!orders.length) return [];

  // Only payment IDs from the ownership-filtered query can reach the item lookup.
  const rows = await db.select().from(orderItems)
    .where(inArray(orderItems.paymentId, orders.map((order) => order.id)))
    .orderBy(asc(orderItems.position));
  const stored = Map.groupBy(rows, (item) => item.paymentId);

  // The list needs only saved items. Details still need live tracking, returns and receipts.
  const stripe = number || orders.some((order) => !stored.has(order.id)) ? getStripe() : null;
  const details = await Promise.all(
    orders.map(async (order) => {
      const saved = stored.get(order.id);
      if (!stripe || (saved && !number)) return { session: null, items: saved ?? [] };

      const session = await stripe.checkout.sessions
        .list({
          payment_intent: order.id,
          limit: 1,
          expand: [
            ...(saved ? [] : ["data.line_items"]),
            ...(number ? ["data.payment_intent.latest_charge"] : []),
          ],
        })
        .then(({ data }) => data[0] ?? null)
        .catch(() => null);
      // Keep payment and tracking details available if pagination alone fails.
      const items = saved ?? orderItemRows(order.id, await getCheckoutItems(stripe, session).catch(() => []));
      return { session, items };
    }),
  );

  // Only legacy items without product metadata need name matching.
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const { items } of details) {
    for (const item of items) {
      if (item.productId) ids.add(item.productId);
      else if (item.name) names.add(item.name);
    }
  }
  const catalog = ids.size || names.size
    ? await db
        .select({ id: products.id, name: products.name, image: products.image })
        .from(products)
        .where(or(inArray(products.id, [...ids]), inArray(products.name, [...names])))
    : [];
  const byId = new Map(catalog.map((product) => [product.id, product]));
  const byName = new Map(catalog.map((product) => [product.name, product]));

  return orders.map((order, index) => {
    const { session, items } = details[index];
    const intent = typeof session?.payment_intent === "object" ? session.payment_intent : null;
    const charge = typeof intent?.latest_charge === "object" ? intent.latest_charge : null;
    const returnStatus: "available" | "requested" | "refunded" | "unavailable" = !intent ? "unavailable"
      : charge?.refunded ? "refunded"
      : intent.metadata.returnStatus === "requested" ? "requested" : "available";
    // Fulfillment lives on the payment's metadata, like returns; only the dev tool sets it for now.
    const step = intent?.metadata.fulfillment;
    const fulfillment: "confirmed" | "shipped" | "delivered" = step === "shipped" || step === "delivered" ? step : "confirmed";
    const date = (value: string | undefined) => (value ? new Date(value) : null);

    return {
      ...order,
      number: orderNumber(order.id),
      returnStatus,
      fulfillment,
      shippedAt: date(intent?.metadata.shippedAt),
      deliveredAt: date(intent?.metadata.deliveredAt),
      // Everything below is null when the Stripe lookup failed; the page says so.
      subtotal: session?.amount_subtotal ?? null,
      shipping: session?.shipping_cost?.amount_total ?? null,
      tax: session?.total_details?.amount_tax ?? 0,
      discount: session?.total_details?.amount_discount ?? 0,
      email: session?.customer_details?.email ?? null,
      shipTo: session?.collected_information?.shipping_details ?? null,
      card: charge?.payment_method_details?.card ?? null,
      receiptUrl: charge?.receipt_url ?? null,
      items: items.map((item) => ({
        id: item.id,
        name: item.name,
        quantity: item.quantity,
        amount: item.amount,
        currency: item.currency,
        product: item.productId ? byId.get(item.productId) : byName.get(item.name ?? ""),
      })),
    };
  });
}
