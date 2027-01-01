# NStore

[![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org)
[![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Bun](https://img.shields.io/badge/Bun-1.5-14151A?logo=bun&logoColor=white)](https://bun.sh)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Stripe](https://img.shields.io/badge/Stripe-22-635BFF?logo=stripe&logoColor=white)](https://stripe.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-22C55E)](./LICENSE)

NStore is a portfolio store for home appliances and household goods. It includes a searchable catalog of 50 products in six categories, guest checkout, saved addresses, order tracking and return requests. The storefront supports light and dark themes, keyboard navigation and reduced motion.

## Run locally

Use Node.js 24 for Next.js and Bun for package management, scripts and tests. The exact pins live in [`.node-version`](./.node-version) and [`package.json`](./package.json). With fnm, run `fnm install` and `fnm use` from the repository root.

1. Run `bun install --frozen-lockfile`.
2. Copy [`.env.example`](./.env.example) to `.env.local` and set both Clerk keys and a development `DATABASE_URL`. Keep the sign-in and sign-up routes from the template.
3. Run `bun run db:migrate` against the intended database. For a fresh database, follow up with `bun run db:seed`. **Seeding replaces the entire catalog and all detail sheets.** For existing orders, see [Order history](#order-history).
4. Run `bun run dev` and open [localhost:3000](http://localhost:3000). Try [searching for a kettle](http://localhost:3000/products?q=kettle), adding it to the cart and changing the quantity.
5. To take a test payment and populate order history, follow [Checkout and webhooks](#checkout-and-webhooks).

For a quick check without credentials, install the dependencies and run `bun run test`. Without `DATABASE_URL`, the catalog queries run against a temporary PostgreSQL database using PGlite.

## Environment

Keep local credentials in ignored files. Values prefixed with `NEXT_PUBLIC_` are visible in the browser and are inlined at build time. Rebuild after changing them.

| Integration | Variables | How to configure |
| --- | --- | --- |
| Clerk | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Use the API keys of one Clerk development instance. |
| Clerk routes | `NEXT_PUBLIC_CLERK_SIGN_IN_URL`, `NEXT_PUBLIC_CLERK_SIGN_UP_URL`, both fallback redirect URLs | The template points at `/sign-in`, `/sign-up` and `/`. |
| Neon | `DATABASE_URL` | Use the pooled connection string for the intended database branch. The build reads the catalog. |
| Stripe | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Use a sandbox secret key and the signing secret for the current listener or deployed endpoint. |
| Resend | `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | Set both to enable transactional email. Use a verified sender and a test recipient you control. |
| PostHog | `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN`, `NEXT_PUBLIC_POSTHOG_HOST` | Set the project token and the ingestion host for your region. The browser loads PostHog after analytics consent. |
| Sentry | `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_AUTH_TOKEN` | The DSN enables monitoring. The build token enables release and source map uploads. Check the organization and project in [next.config.ts](./next.config.ts) before configuring uploads. |

## Checkout and webhooks

Use the [Stripe CLI](https://docs.stripe.com/webhooks#local-listener) in a second terminal. After signing in to the sandbox, start forwarding events.

```sh
stripe listen --forward-to http://localhost:3000/api/webhooks/stripe
```

Set `STRIPE_WEBHOOK_SECRET` to the listener's signing secret, then restart the dev server. Place a test order from the storefront so the Checkout Session contains the actual basket. Sign in first to see the order in `/orders`.

- **Prices and shipping.** The server looks up products from the catalog. Catalog prices are whole euros. Cart totals and Stripe amounts use integer cents. Shipping costs €4.95 below €60 and is free from €60.
- **Checkout.** Guests supply their email in Stripe Checkout. For members with a default address, the server updates or creates a Stripe customer to prefill shipping details. Clerk private metadata stores the Stripe customer ID and optional phone.
- **Browser return.** Cancellation keeps the basket. `/api/checkout/return` verifies payment and clears only the cart version associated with that session. An older session can still show confirmation without removing a newer cart.
- **Payment record.** The signed webhook at `/api/webhooks/stripe` retrieves the current PaymentIntent and upserts it in Neon. After payment succeeds, the handler saves the complete list of items before attempting email delivery. A delayed webhook can make an order appear after the customer reaches the confirmation screen.
- **Email.** A successful payment triggers a Resend confirmation for members and guests. A per-payment idempotency key and a database timestamp protect against retries. Missing Resend settings leave the payment recorded and skip email. A failed send allows Stripe to retry.
- **Returns.** Members can request a return from order details. The action checks ownership, payment and refund status, then stores `returnStatus` and `returnDetails` on the PaymentIntent. Staff review the 30-day window from delivery and handle instructions and refunds manually.

## Where to change things

| Area | Entry points |
| --- | --- |
| Storefront | [App Router pages](./src/app) and [shared components](./src/components), including local shadcn/ui primitives and Tailwind CSS v4 styles |
| Authentication | [Clerk proxy](./src/proxy.ts) redirects signed-out account and order visits. Protected pages and actions verify identity on the server. |
| Cart | [Cart math and shipping](./src/lib/cart.ts), [cookie mutations](./src/server/actions/cart.ts) and [checkout](./src/server/actions/checkout.ts) |
| Data | [Drizzle schema](./src/server/db/schema.ts), [queries](./src/server/queries), [Server Actions](./src/server/actions) and [SQL migrations](./drizzle) |
| Payments and email | [Stripe webhook](./src/app/api/webhooks/stripe/route.ts), [service clients](./src/server/services) and [email templates](./src/server/emails) |
| Monitoring | [PostHog consent and events](./src/lib/posthog.ts), [Sentry settings](./src/lib/sentry.ts) and [client instrumentation](./src/instrumentation-client.ts) |

Server Components render the storefront. Cache Components and partial prefetching are enabled. The unfiltered catalog revalidates after 15 minutes and expires after an hour. Searches query Neon directly. Personalized data such as the cart and order history loads at request time.

### Database and catalog

- For schema changes, edit the Drizzle schema, run `bun run db:generate`, inspect the generated SQL, then apply it to the intended database with `bun run db:migrate`. Use `bun run db:studio` to browse the data.
- For catalog changes, update [products and detail sheets](./src/server/db/seed) together with the corresponding [WebP images](./public/products). Run the seed tests before `bun run db:seed`. The seed replaces both catalog tables in one transaction and leaves payments and addresses intact.
- A reseed can leave cached product prices visible for up to an hour. Deploy a fresh build when a catalog change needs to appear immediately.

### Order history

Apply [migration 0004](./drizzle/0004_order_items.sql) before deploying the order queries. It adds `order_items` with a composite primary key on payment ID and Stripe line item ID. Each row preserves the line's position, purchase-time name, quantity, total in minor currency units, currency and optional catalog ID. Replacing the product catalog leaves the order intact.

For existing purchases, use the matching database and Stripe account, then run `bun run db:backfill-orders`. The [importer](./src/server/db/backfill-order-items.ts) checks paid sessions against payment ID, customer ownership, amount and currency. It skips orders that already have items, never replays webhooks and sends no email. Review any unmatched payments in the command summary.

The [order list](./src/server/queries/orders.ts) reads the latest 20 paid orders and their saved items from PostgreSQL. Orders with missing items fall back to Stripe. Older lines without a catalog ID use the product name for links. Order details still retrieve live fulfillment, returns and receipts from Stripe.

### Development-only order simulation

In your Clerk development instance, merge `"role": "admin"` into the user's **private** metadata. Preserve existing keys. Start `bun run dev`, sign in as that user and enable **Your account → Developer tools**. The switch saves `devToolsEnabled` in private metadata.

The order action checks the development environment, the current role, the switch, ownership and paid status. **Simulation writes Stripe metadata and can send real emails.** Use sandbox payments and controlled recipients. Production disables both the switch and simulation.

## Verification

```sh
bun run lint
bun run typecheck
bun run test
bun run build
```

`typecheck` generates App Router types before running TypeScript. `bun run test` enables isolated Bun test files, the React server condition and loading of `.env.local`. Seed checks validate product images, prices, specs and descriptions without credentials. With a seeded `DATABASE_URL`, integration tests also compare stored data with the seed and exercise search and lookups.

To check the production build locally, run `bun run start --hostname localhost` and open [localhost:3000](http://localhost:3000). On Windows, binding explicitly to `127.0.0.1` can cause timeouts on routes handled by Clerk. If the client connects over IPv4 only, set `NODE_OPTIONS=--dns-result-order=ipv4first` for the server process.

### Continuous integration

On pull requests and pushes to `master`, [GitHub Actions](./.github/workflows/ci.yml) runs two jobs in parallel without application secrets. Both install dependencies from the frozen lockfile.

- `checks` runs ESLint, TypeScript and the Bun tests. The catalog tests apply the committed migrations and seed an in-memory database.
- `storefront` builds the isolated test app and runs Playwright. A committed `test.only` fails the job. After a browser failure, download `playwright-traces` from the run summary within seven days and open an extracted trace with `bunx playwright show-trace <path-to-trace.zip>`.

The `verify` check passes only when both jobs pass. The separate [dependency audit](./.github/workflows/dependency-security.yml) runs on every pull request, daily and on relevant changes to `master`. Both workflows also support manual runs.

To block merges when a check fails, require **both** `verify` and `bun audit` in the GitHub ruleset for `master`. Netlify starts its own builds independently of GitHub Actions.

### Browser tests

```sh
bunx playwright install --only-shell chromium
bun run test:e2e
```

The [Playwright suite](./tests/e2e/store.e2e.ts) runs Chromium at desktop and mobile sizes. It covers search, quick add, shipping totals, removal, sign-in redirects, cancellation, guest payment, webhook persistence and a second tab editing the basket during checkout.

The command prepares a separate Next.js production build in `.e2e/` on localhost port 3197. It applies the committed migrations to in-memory PostgreSQL through PGlite and seeds the catalog. Only this build uses the simulated Stripe client and `/test-payment` endpoint. The simulated provider signs a delivery to the real webhook handler. Playwright checks the resulting database row and browser return.

Use the package script to refresh the test copy on each run. These checks do not exercise Stripe's hosted card form, a signed-in Clerk session or Resend delivery. Failed tests leave traces in `test-results/`.

### Dependency maintenance

- Run `bun outdated` and `bun update` for updates within current ranges. Keep the exact Next.js and `eslint-config-next` versions aligned, and upgrade React with React DOM. Review major migrations separately. Keep the Bun pin in sync with [Netlify](./netlify.toml).
- Review changes to both the manifest and lockfile. Run `bun install --frozen-lockfile`, `bun audit` and `bun audit --production` alongside the checks above. [Dependabot](./.github/dependabot.yml) checks weekly. The [dependency audit](./.github/workflows/dependency-security.yml) also runs daily.
- The scoped `drizzle-kit@0.31.11` override resolves the old `@esbuild-kit/esm-loader` package to `tsx`. Recheck the resolved dependency tree and Drizzle commands when the parent version changes. Remove the override when upstream no longer needs it.

## Deploy to Netlify

Import the repository, select the production branch in Netlify, configure environment variables and prepare the target database before the first build. [netlify.toml](./netlify.toml) pins Bun and requests a frozen install. Deploy Previews run `bun run build` for review.

Production deploys first run lint and the Bun tests. Only the test command gets an empty `DATABASE_URL` so it uses PGlite. If either check fails, the build stops before publication. Next.js then builds with the configured database and Netlify publishes `.next`. No deploy migrates or seeds the target database.

Register `https://<site>/api/webhooks/stripe` for `payment_intent.*` snapshot events in Stripe. Set the deployed endpoint's signing secret in Netlify and redeploy. Verify guest and member checkout, webhook delivery, email and the same-origin Sentry tunnel at `/monitoring` on the deployed site.

## Next priorities

1. **Before accepting live payments**, replace the placeholder [privacy contact](./src/app/%28store%29/privacy/page.tsx), verify the email sender and run complete sandbox purchases for guests and members. Include cancellation, a changed cart, a multi-page basket and a retried webhook.
2. **Build an admin workflow.** Track shipping, delivery and return decisions in PostgreSQL with an audit history. Keep development-only simulation separate from staff actions.
3. **Expand order history.** Give orders unique public numbers and preserve existing links. Paginate and search across all of a customer's orders.
4. **Extend integration coverage.** Check signed-in purchases and the deployable build with an isolated Neon branch and sandbox services.
5. **Improve product discovery.** Add product structured data, a sitemap, indexing rules, filters, sorting and a wishlist.

## License

[MIT](./LICENSE).
