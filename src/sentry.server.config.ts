import * as Sentry from "@sentry/nextjs";
import { sentryOptions, sentryTunnel } from "@/lib/sentry";

Sentry.init({
  ...sentryOptions,
  integrations: [Sentry.serveTunnelIntegration(sentryTunnel)],
});
