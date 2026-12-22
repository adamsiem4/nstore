import * as Sentry from "@sentry/nextjs";
import { startPostHog } from "@/lib/posthog";
import { sentryOptions, sentryTunnel } from "@/lib/sentry";

Sentry.init({ ...sentryOptions, tunnel: sentryTunnel });

startPostHog();

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
