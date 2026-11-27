#!/usr/bin/env node
/** Delete the LOCAL Miniflare D1/R2 state and re-apply migrations. Local only. */
import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
if (process.argv.includes("--remote")) {
  console.error("Refusing: reset is local-only.");
  process.exit(1);
}
rmSync(new URL("../.wrangler/state", import.meta.url), { recursive: true, force: true });
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "DB", "--local"], {
  stdio: "inherit",
});
console.log(
  "Local state reset and migrations applied. Run `npm run db:seed:local` for demo fixtures.",
);
