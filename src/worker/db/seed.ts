import { buildSeedStatements } from "./seed-data.ts";

/** Seeds demo data through a D1 binding (used by the test setup). */
export async function seedDatabase(db: D1Database): Promise<void> {
	const statements = await buildSeedStatements();
	await db.batch(statements.map(({ sql, params }) => db.prepare(sql).bind(...params)));
}
