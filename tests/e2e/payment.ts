import { eq } from "drizzle-orm";
import { orderItems } from "@/server/db/schema";
import { getDb } from "./database";
import { getStripe, sessions } from "./stripe";

// Mounted only in .e2e. Simulate the provider's signed delivery separately from the browser return.
export async function POST(request: Request) {
  const session = sessions.get(new URL(request.url).searchParams.get("session_id") ?? "");
  if (!session) return new Response(null, { status: 404 });
  session.payment_status = "paid";
  const body = JSON.stringify({
    id: `evt_${session.id}`, object: "event", type: "payment_intent.succeeded",
    data: { object: { object: "payment_intent", id: session.payment_intent } },
  });
  const signature = await getStripe().webhooks.generateTestHeaderStringAsync({
    payload: body, secret: "whsec_fixture",
  });
  const delivery = await fetch(new URL("/api/webhooks/stripe", request.url), {
    method: "POST", body, headers: { "stripe-signature": signature },
  });
  if (!delivery.ok) return new Response("Webhook failed", { status: 502 });
  return Response.redirect(session.success, 303);
}

export async function GET(request: Request) {
  const session = sessions.get(new URL(request.url).searchParams.get("session_id") ?? "");
  if (!session) return new Response(null, { status: 404 });
  const items = await getDb().select({
    productId: orderItems.productId, quantity: orderItems.quantity, amount: orderItems.amount,
  }).from(orderItems).where(eq(orderItems.paymentId, session.payment_intent));
  return Response.json(items);
}
