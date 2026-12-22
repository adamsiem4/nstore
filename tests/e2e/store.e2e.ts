import { expect, test, type Page } from "@playwright/test";

const name = "Cream Electric Kettle";

test.beforeEach(async ({ context, baseURL }) => {
  // An anonymous development browser, with no Clerk user session or hosted handshake.
  await context.addCookies([{ name: "__clerk_db_jwt", value: "guest-fixture", url: baseURL! }]);
  // Only the simulated hosted checkout is allowed outside localhost.
  await context.route("https://**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "checkout.stripe.test") return route.abort();
    await route.fulfill({
      contentType: "text/html",
      body: `<form action="${baseURL}/test-payment?session_id=${url.searchParams.get("session_id")}" method="post">
               <button>Pay</button>
             </form>
             <a href="${url.searchParams.get("cancel")}">Cancel</a>`,
    });
  });
});

const checkoutButton = (page: Page) => page.getByRole("main").getByRole("button", { name: /Check out/ });

async function addKettle(page: Page) {
  await page.goto("/products/cream-electric-kettle");
  await page.getByRole("button", { name: "Reject analytics" }).click();
  await page.getByRole("button", { name: /Add to cart/ }).click();
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByRole("list", { name: "Cart items" })).toContainText(name);
  await drawer.getByRole("link", { name: "View cart" }).click();
  await expect(page).toHaveURL("/cart");
  await expect(checkoutButton(page)).toContainText("€53.95");
}

test("search, quick add, quantity, shipping and confirmed removal", async ({ page, isMobile }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Reject analytics" }).click();
  await page.locator(isMobile ? 'label[for="site-menu"]' : 'label[for="site-search"]').click();
  const search = page.getByRole("searchbox", { name: "Search home essentials" });
  await search.fill("kettle");
  await search.press("Enter");
  await expect(page).toHaveURL("/products?q=kettle");
  await expect(page.getByRole("article")).toHaveCount(1);
  await page.getByRole("button", { name: `Add ${name} to cart` }).click();
  if (isMobile) await page.locator('label[for="site-menu"]').click();
  await page.getByRole("link", { name: "Cart, 1 item" }).click();
  await page.getByRole("dialog").getByRole("link", { name: "View cart" }).click();
  await expect(checkoutButton(page)).toContainText("€53.95");
  await page.getByRole("main").getByRole("button", { name: `One more ${name}` }).click();
  await expect(page.getByRole("main").getByRole("status").filter({ hasText: "got free shipping" })).toBeVisible();
  await page.reload();
  await expect(checkoutButton(page)).toContainText("€98.00");
  await page.getByRole("button", { name: `Remove ${name}` }).click();
  await page.getByRole("button", { name: `Yes, remove ${name}` }).click();
  await expect(page.getByRole("main").getByText("Your cart is empty.")).toBeVisible();
});

test("guest checkout can be cancelled, retried and paid", async ({ page }) => {
  await addKettle(page);
  await checkoutButton(page).click();
  await page.getByRole("link", { name: "Cancel" }).click();
  await expect(page).toHaveURL("/cart");
  await checkoutButton(page).click();
  await page.getByRole("button", { name: "Pay" }).click();
  await expect(page.getByRole("heading", { name: "Thanks for your order" })).toBeVisible();
  await expect(page.getByRole("main")).toContainText("We charged €53.95.");
  await expect(page.getByRole("main")).toContainText(name);
  const payment = await page.request.get("/test-payment" + new URL(page.url()).search);
  expect(await payment.json()).toEqual([{ productId: "cream-electric-kettle", quantity: 1, amount: 4900 }]);
  await page.goto("/cart");
  await expect(page.getByRole("main").getByText("Your cart is empty.")).toBeVisible();
});

test("a paid return preserves edits from a second tab", async ({ page, context }) => {
  await addKettle(page);
  await checkoutButton(page).click();
  await expect(page.getByRole("button", { name: "Pay" })).toBeVisible();
  const tab = await context.newPage();
  await tab.goto("/cart");
  await tab.getByRole("button", { name: `One more ${name}` }).click();
  await expect(checkoutButton(tab)).toContainText("€98.00");
  await page.getByRole("button", { name: "Pay" }).click();
  await expect(page.getByRole("heading", { name: "Thanks for your order" })).toBeVisible();
  await page.goto("/cart");
  await expect(checkoutButton(page)).toContainText("€98.00");
});

test("private pages preserve the destination on sign-in", async ({ request }) => {
  for (const path of ["/orders", "/account/addresses"]) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBe(307);
    const target = new URL(response.headers().location, response.url());
    expect(target.pathname).toBe("/sign-in");
    expect(new URL(target.searchParams.get("redirect_url")!, target).pathname).toBe(path);
  }
});
