/**
 * Prepares the LOCAL D1 database: applies migrations, then seeds demo data (idempotent).
 *   pnpm db:setup   — apply new migrations + seed (runs automatically before `pnpm dev`)
 *   pnpm db:reset   — wipe local D1 state first, then the same
 * Never touches the remote (Cloudflare) database.
 */
import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { buildSeedStatements, DEMO_USERS } from "../src/worker/db/seed-data.ts";
import { LOCAL_D1_ID } from "./local-d1-id.ts";

function cf(args: string[]): void {
	execFileSync("npx", ["cf", ...args, "--local"], { stdio: ["ignore", "ignore", "inherit"] });
}

if (process.argv.includes("--reset")) {
	rmSync(".cloudflare/state/v3/d1", { recursive: true, force: true });
	console.log("Local D1 state removed.");
}

cf(["d1", "migrations", "apply", LOCAL_D1_ID]);

const statements = await buildSeedStatements();
cf([
	"d1",
	"raw",
	LOCAL_D1_ID,
	"--batch",
	JSON.stringify(statements.map(({ sql, params }) => ({ sql, params: params.map(String) }))),
]);

console.log("Local database is ready. Demo accounts:");
for (const user of DEMO_USERS)
	console.log(`  ${user.role.padEnd(8)} ${user.login} / ${user.password}`);
