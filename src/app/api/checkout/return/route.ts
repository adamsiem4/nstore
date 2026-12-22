import { type NextRequest, NextResponse } from "next/server";
import { CART_COOKIE } from "@/lib/cart";
import { cartReference } from "@/server/queries/checkout";
import { getStripe } from "@/server/services/stripe";

/** Confirm payment even if the customer has since edited the cart in another tab. */
export async function GET(request: NextRequest) {
  const { origin, searchParams } = new URL(request.url);
  const sessionId = searchParams.get("session_id");
  const session = sessionId
    ? await getStripe().checkout.sessions.retrieve(sessionId).catch(() => null)
    : null;

  if (!session || session.payment_status !== "paid") {
    return NextResponse.redirect(new URL("/cart", origin));
  }

  const response = NextResponse.redirect(
    new URL(`/checkout/success?session_id=${session.id}`, origin),
  );
  const reference = cartReference(request.cookies.get(CART_COOKIE)?.value);
  if (reference && reference === session.client_reference_id) {
    response.cookies.delete(CART_COOKIE);
  }
  return response;
}
