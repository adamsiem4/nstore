import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://localhost:3197";

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/*.e2e.ts",
  use: { baseURL, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    cwd: ".e2e",
    command: "bun run next build && bun run next start --hostname localhost --port 3197",
    url: baseURL + "/manifest.webmanifest",
    timeout: 180_000,
    env: {
      NODE_OPTIONS: "--dns-result-order=ipv4first",
      NEXT_TELEMETRY_DISABLED: "1",
      CLERK_TELEMETRY_DISABLED: "1",
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test_" + Buffer.from("nstore.clerk.accounts.dev$").toString("base64"),
      CLERK_SECRET_KEY: "sk_test_fixture",
      NEXT_PUBLIC_CLERK_SIGN_IN_URL: "/sign-in",
      NEXT_PUBLIC_CLERK_SIGN_UP_URL: "/sign-up",
      DATABASE_URL: "",
      STRIPE_SECRET_KEY: "",
      STRIPE_WEBHOOK_SECRET: "whsec_fixture",
      RESEND_API_KEY: "",
      RESEND_FROM_EMAIL: "",
      NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN: "",
      NEXT_PUBLIC_SENTRY_DSN: "",
      SENTRY_AUTH_TOKEN: "",
    },
  },
});
