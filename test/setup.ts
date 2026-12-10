// Runs before every test file; each file gets its own isolated D1 storage.
import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { seedDatabase } from "../src/worker/db/seed.ts";

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
await seedDatabase(env.DB);
