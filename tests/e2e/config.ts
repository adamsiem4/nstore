import type { NextConfig } from "next";
import app from "../../next.config";

const config: NextConfig = {
  ...app,
  experimental: { ...app.experimental, cpus: 2 },
  serverExternalPackages: [...(app.serverExternalPackages ?? []), "@electric-sql/pglite"],
  turbopack: {
    ...app.turbopack,
    resolveAlias: {
      ...app.turbopack?.resolveAlias,
      "@/server/db": "../tests/e2e/database.ts",
      "@/server/services/stripe": "../tests/e2e/stripe.ts",
    },
  },
};

export default config;
