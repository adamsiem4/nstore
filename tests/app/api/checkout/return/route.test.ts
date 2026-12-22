import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mock, test } from "bun:test";
import { NextRequest } from "next/server";

const originalCart = '{"cream-electric-kettle":2}';
const reference = createHash("sha256").update(originalCart).digest("hex");

mock.module("@/server/services/stripe", () => ({
  getStripe: () => ({
    checkout: {
      sessions: {
        retrieve: async (id: string) => {
          if (id === "invalid") throw new Error("No such checkout session");
          return {
            id,
            payment_status: id === "unpaid" ? "unpaid" : "paid",
            client_reference_id: id === "legacy" ? null : reference,
          };
        },
      },
    },
  }),
}));

test("only paid checkout returns clear the cart", async () => {
  const { GET } = await import("@/app/api/checkout/return/route");
  for (const id of [null, "invalid", "unpaid", "paid"]) {
    const response = await GET(new NextRequest(
      `http://localhost/api/checkout/return${id ? `?session_id=${id}` : ""}`,
      { headers: { cookie: `cart=${encodeURIComponent(originalCart)}` } },
    ));
    assert.equal(response.status, 307);
    assert.equal(response.headers.get("location"), id === "paid"
      ? "http://localhost/checkout/success?session_id=paid"
      : "http://localhost/cart");
    if (id === "paid") {
      assert.match(response.headers.get("set-cookie") ?? "", /cart=;.*Expires=Thu, 01 Jan 1970/);
    } else {
      assert.equal(response.headers.get("set-cookie"), null);
    }
  }
});

test("a paid return confirms the order but preserves a new or unrelated cart", async () => {
  const { GET } = await import("@/app/api/checkout/return/route");
  for (const [id, cart] of [["paid", '{"cream-electric-kettle":3}'], ["legacy", originalCart], ["paid", ""]]) {
    const response = await GET(new NextRequest(
      `http://localhost/api/checkout/return?session_id=${id}`,
      { headers: { cookie: cart ? `cart=${encodeURIComponent(cart)}` : "" } },
    ));
    assert.equal(response.headers.get("location"), `http://localhost/checkout/success?session_id=${id}`);
    assert.equal(response.headers.get("set-cookie"), null);
  }
});
