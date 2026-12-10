/**
 * Prepares a D1 database: applies new migrations, seeds demo data, then imports the course
 * packages from content/ (each once per database; see src/worker/db/course-package.ts).
 * Everything is idempotent.
 *   pnpm db:setup          — LOCAL database (runs automatically before `pnpm dev`)
 *   pnpm db:reset          — wipe local D1 state first, then the same
 *   pnpm db:setup:remote   — the PRODUCTION database on Cloudflare (runs in CI before each deploy;
 *                            needs CLOUDFLARE_API_TOKEN or `cf auth login`)
 * Seeding uses INSERT OR IGNORE, so it never overwrites rows that already exist.
 */
import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { coursePackageStatements, parseCoursePackage } from "../src/worker/db/course-package.ts";
import {
	buildSeedStatements,
	COURSE_IMPORTS,
	DEMO_USERS,
	type SeedStatement,
} from "../src/worker/db/seed-data.ts";
import { loadCoursePackage } from "./course-package.ts";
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

/**
 * `cf d1 raw` takes the batch as one command-line argument, and Linux (CI) caps a single argument
 * at 128 KiB, so long batches go in several calls. Each call is one transaction.
 */
const MAX_BATCH_BYTES = 100_000;

function runStatements(statements: SeedStatement[]): void {
	let batch: string[] = [];
	let bytes = 0;
	const flush = () => {
		if (batch.length > 0) cf(["d1", "raw", databaseId, "--batch", `[${batch.join(",")}]`]);
		batch = [];
		bytes = 0;
	};
	for (const { sql, params } of statements) {
		const json = JSON.stringify({ sql, params: params.map(String) });
		const size = Buffer.byteLength(json) + 1;
		if (size > MAX_BATCH_BYTES) throw new Error(`Statement too large for one batch: ${sql}`);
		if (bytes + size > MAX_BATCH_BYTES) flush();
		batch.push(json);
		bytes += size;
	}
	flush();
}

runStatements(await buildSeedStatements());
for (const { dir, ...options } of COURSE_IMPORTS) {
	runStatements(coursePackageStatements(parseCoursePackage(loadCoursePackage(dir)), options));
	console.log(`Course package ${dir} is imported (once per database).`);
}

console.log(`${remote ? "Production" : "Local"} database is ready. Demo accounts:`);
for (const user of DEMO_USERS)
	console.log(`  ${user.role.padEnd(8)} ${user.login} / ${user.password}`);
