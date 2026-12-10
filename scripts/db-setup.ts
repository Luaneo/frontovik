/**
 * Prepares a D1 database: applies new migrations, then seeds demo data (idempotent).
 *   pnpm db:setup          — LOCAL database (runs automatically before `pnpm dev`)
 *   pnpm db:reset          — wipe local D1 state first, then the same
 *   pnpm db:setup:remote   — the PRODUCTION database on Cloudflare (runs in CI before each deploy;
 *                            needs CLOUDFLARE_API_TOKEN or `cf auth login`)
 * Seeding uses INSERT OR IGNORE, so it never overwrites rows that already exist.
 */
import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { buildSeedStatements, DEMO_USERS } from "../src/worker/db/seed-data.ts";
import { LOCAL_D1_ID, PRODUCTION_D1_ID } from "./d1-ids.ts";

const remote = process.argv.includes("--remote");
const databaseId = remote ? PRODUCTION_D1_ID : LOCAL_D1_ID;

function cf(args: string[]): void {
	execFileSync("npx", ["cf", ...args, ...(remote ? [] : ["--local"])], {
		stdio: ["ignore", "ignore", "inherit"],
	});
}

if (process.argv.includes("--reset")) {
	if (remote) throw new Error("--reset only works on the local database");
	rmSync(".cloudflare/state/v3/d1", { recursive: true, force: true });
	console.log("Local D1 state removed.");
}

cf(["d1", "migrations", "apply", databaseId]);

const statements = await buildSeedStatements();
cf([
	"d1",
	"raw",
	databaseId,
	"--batch",
	JSON.stringify(statements.map(({ sql, params }) => ({ sql, params: params.map(String) }))),
]);

console.log(`${remote ? "Production" : "Local"} database is ready. Demo accounts:`);
for (const user of DEMO_USERS)
	console.log(`  ${user.role.padEnd(8)} ${user.login} / ${user.password}`);
