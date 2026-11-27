import { defineConfig } from "drizzle-kit";

// Drizzle only GENERATES reviewed SQL into ./migrations. Wrangler is the single
// migration runner/ledger (`wrangler d1 migrations apply`), see DECISIONS.md D-004.
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/db/schema.ts",
  out: "./migrations",
  strict: true,
  verbose: true,
});
