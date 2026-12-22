import Stripe from "stripe";

// This module is aliased only in the isolated Playwright build.
function makeSession(params: Stripe.Checkout.SessionCreateParams) {
  const id = "cs_test_" + crypto.randomUUID();
  const data = (params.line_items ?? []).map(({ quantity = 1, price_data, metadata }, index) => ({
    id: `li_${index}`,
    description: price_data?.product_data?.name,
    quantity,
    metadata,
    amount_total: price_data!.unit_amount! * quantity,
    currency: price_data!.currency,
  }));
  const subtotal = data.reduce((sum, item) => sum + item.amount_total, 0);
  const shipping = params.shipping_options![0].shipping_rate_data!.fixed_amount!.amount;
  const url = new URL("https://checkout.stripe.test/pay");
  url.searchParams.set("session_id", id);
  url.searchParams.set("cancel", params.cancel_url!);
  return {
    id,
    url: url.href,
    success: params.success_url!.replace("{CHECKOUT_SESSION_ID}", id),
    client_reference_id: params.client_reference_id,
    payment_intent: "pi_" + id.replaceAll(/[^a-z0-9]/gi, ""),
    payment_status: "unpaid",
    amount_total: subtotal + shipping,
    amount_subtotal: subtotal,
    currency: "eur",
    shipping_cost: { amount_total: shipping },
    line_items: { data, has_more: false },
  };
}

type Session = ReturnType<typeof makeSession>;
const context = globalThis as typeof globalThis & { nstoreSessions?: Map<string, Session> };
export const sessions = context.nstoreSessions ??= new Map<string, Session>();

function findSession(intentId: string) {
  const session = [...sessions.values()].find((item) => item.payment_intent === intentId);
  if (!session) throw new Error("Unknown fixture payment");
  return session;
}

export function getStripe() {
  return {
    webhooks: new Stripe("sk_test_fixture").webhooks,
    paymentIntents: {
      async retrieve(id: string) {
        const session = findSession(id);
        return {
          id, metadata: {}, receipt_email: null, currency: session.currency,
          status: session.payment_status === "paid" ? "succeeded" : "processing",
          amount_received: session.amount_total,
        };
      },
    },
    checkout: {
      sessions: {
        async create(params: Stripe.Checkout.SessionCreateParams) {
          const session = makeSession(params);
          sessions.set(session.id, session);
          return session;
        },
        async retrieve(id: string) {
          return sessions.get(id);
        },
        async list({ payment_intent }: { payment_intent: string }) {
          return { data: [findSession(payment_intent)] };
        },
      },
    },
  };
}
