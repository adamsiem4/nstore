<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# NStore

NStore is a portfolio storefront for home appliances and household goods. See [README.md](./README.md) for setup, integrations and deployment. Keep both Next.js managed blocks in this file.

## Git

The user owns every Git write. Agents may edit files and inspect Git state only. Never stage, commit, push, merge, rebase, or open PRs.

## Tooling and updates

- Use Node.js from `.node-version` for Next.js and Bun from `packageManager` for all package and script commands. Translate npm, npx and pnpm examples to `bun install`, `bun add`, `bunx` or `bun run <script>`.
- Use `bun install --frozen-lockfile` for a reproducible install. Update `package.json` and `bun.lock` together. Keep Next.js paired with `eslint-config-next`, React with React DOM, and the Bun pin with `netlify.toml`.
- Add a dependency only when the installed stack cannot reasonably do the job. Use `bun add <pkg>@latest`. Check the scoped Drizzle Kit override when updating its parent.
- Follow the installed versions' APIs. Migrate deprecated usage reported by lint, TypeScript, builds or the IDE.

## App conventions

- App Router pages live in `src/app/` and shared UI in `src/components/`. Use Server Components by default and keep `"use client"` boundaries small. Keep request-specific data outside shared caches and behind appropriate Suspense boundaries.
- Use Tailwind CSS v4 canonical utilities whenever available, including `scrollbar-none`, `data-stuck:` and `min-w-3xl`. Apply the IDE's canonical-class suggestions.
- In `src/server/`, use `actions/` for mutations, `queries/` for reads, `services/` for Stripe and Resend clients, `db/` for Drizzle and seed data, and `emails/` for templates. Reserve Route Handlers for HTTP endpoints such as Stripe callbacks.
- Keep secrets, database access, authorization, Stripe operations and business rules on the server. Use `src/proxy.ts` for Clerk redirects. Check identity and ownership again inside protected reads and mutations.

## Store invariants

- Treat the cart cookie as untrusted. Resolve products and prices on the server. Catalog prices are whole euros. Cart totals and Stripe amounts are integer cents. Clear only the cart matching a paid Checkout Session.
- Verify webhook signatures against the raw body. Keep payment writes and confirmation emails safe to retry. Use `getCheckoutItems` for paginated Stripe line items.
- Save paid line items in `order_items` even with email disabled. Keep historical names, amounts and product IDs independent of reseeds. Use stored items for order lists and keep the Stripe fallback for older payments.
- Keep PostHog behind analytics consent and keep checkout session IDs out of events.
- Generate schema changes with `bun run db:generate` and inspect the SQL in `drizzle/`. Check the target database before migrations or seeding. The seed replaces the catalog and detail sheets.

## Verification

Mirror `src/` under `tests/`. After code changes, run all four checks and fix failures.

```bash
bun run lint
bun run typecheck
bun run test
bun run build
```

Use `bun run test` to preserve module isolation, React server conditions and local environment loading. Without `DATABASE_URL`, Neon integration tests skip. Full verification and the build need a seeded database. Report skipped checks. After dependency changes also run `bun audit` and `bun audit --production`.

For storefront, order and checkout changes run `bun run test:e2e`. Install the browser once with `bunx playwright install --only-shell chromium`. The runner creates a disposable build under `.e2e/`. Keep its PGlite driver, simulated payment endpoint and Stripe fixture in `tests/`, outside the deployed app.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
