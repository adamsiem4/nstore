import { cpSync, mkdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

// Keep test-only service replacements and the test build outside the deployable app.
if (process.cwd() !== resolve(import.meta.dirname, "../..")) throw new Error("Run from the NStore root");
mkdirSync(".e2e", { recursive: true });
if (realpathSync(".e2e") !== resolve(".e2e")) throw new Error("Expected a local .e2e directory");
for (const path of ["src", "public", "drizzle", "postcss.config.mjs", "tsconfig.json"]) {
  const target = resolve(".e2e", path);
  rmSync(target, { recursive: true, force: true });
  cpSync(path, target, { recursive: true });
}
mkdirSync(".e2e/src/app/test-payment");
writeFileSync(".e2e/src/app/test-payment/route.ts", 'export { GET, POST } from "../../../../tests/e2e/payment";\n');
writeFileSync(".e2e/next.config.ts", 'export { default } from "../tests/e2e/config";\n');
