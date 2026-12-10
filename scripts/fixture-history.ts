/** Run pnpm db:setup first and stop the dev server. LOCAL SQLite only, no remote access. */
import { DatabaseSync } from "node:sqlite";
import { globSync } from "node:fs";
import { seedFixtureHistory } from "../src/worker/db/fixture-history.ts";
const paths = [...globSync(".cloudflare/state/v3/d1/**/*.sqlite")];
const candidates = paths.filter((path) => {
	const db = new DatabaseSync(path, { readOnly: true });
	try {
		return !!db
			.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='events'")
			.get();
	} finally {
		db.close();
	}
});
if (candidates.length !== 1)
	throw new Error("Expected exactly one local LMS database. Run pnpm db:setup first.");
const sqlite = new DatabaseSync(candidates[0]!);
sqlite.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000");
function prepare(sql: string) {
	let params: (string | number | null)[] = [];
	const statement = {
		bind(...values: (string | number | null)[]) {
			params = values;
			return statement;
		},
		async first() {
			return sqlite.prepare(sql).get(...params) ?? null;
		},
		async all() {
			return { results: sqlite.prepare(sql).all(...params) };
		},
		async run() {
			const result = sqlite.prepare(sql).run(...params);
			return { meta: { changes: Number(result.changes) } };
		},
	};
	return statement;
}
const db = {
	prepare,
	async batch(statements: ReturnType<typeof prepare>[]) {
		sqlite.exec("BEGIN IMMEDIATE");
		try {
			const results = [];
			for (const statement of statements) results.push(await statement.run());
			sqlite.exec("COMMIT");
			return results;
		} catch (error) {
			sqlite.exec("ROLLBACK");
			throw error;
		}
	},
};
try {
	await seedFixtureHistory(db as unknown as Parameters<typeof seedFixtureHistory>[0]);
	console.log(
		"Fixture history ready: student1–student10 / student123; fixed dates in September 2026.",
	);
} finally {
	sqlite.close();
}
