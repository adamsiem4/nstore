const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

// Keep this path excluded from the Clerk matcher in src/proxy.ts.
export const sentryTunnel = { path: "/monitoring" };

export const sentryOptions = {
  dsn,
  enabled: Boolean(dsn),
  tracesSampleRate: process.env.NODE_ENV === "development" ? 1.0 : 0.1,
  // Checkout URLs carry a session ID and cookies include the cart and Clerk session.
  dataCollection: {
    userInfo: false,
    graphQL: { document: false, variables: false },
    genAI: { inputs: false, outputs: false },
    databaseQueryData: false,
    queues: false,
    httpBodies: [],
    httpHeaders: { deny: ["forwarded", "-ip", "remote-", "via", "-user"] },
    cookies: false,
    urlQueryParams: false,
  },
};
