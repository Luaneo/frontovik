/**
 * Reads a content package directory (content/<name>/) for the importer: course.json, with each
 * material's `bodyFile` (a Markdown file inside the package) inlined as `bodyMarkdown`. Validation
 * and the SQL live in src/worker/db/course-package.ts. Used by db-setup.ts and vitest.config.ts.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

/** Plain JSON, so the package can also travel as a test binding (vitest.config.ts). */
export type JsonValue =
	| string
	| number
	| boolean
	| null
	| JsonValue[]
	| { [key: string]: JsonValue };

interface RawPackage {
	modules?: Array<{ materials?: Array<Record<string, unknown>> }>;
}

export function loadCoursePackage(dir: string): JsonValue {
	const root = path.resolve(dir);
	const course = JSON.parse(readFileSync(path.join(root, "course.json"), "utf8")) as RawPackage;
	for (const material of (course.modules ?? []).flatMap((module) => module.materials ?? [])) {
		if (typeof material.bodyFile !== "string") continue;
		const file = path.resolve(root, material.bodyFile);
		if (!file.startsWith(root + path.sep)) {
			throw new Error(`bodyFile must be inside the package: ${material.bodyFile}`);
		}
		material.bodyMarkdown = readFileSync(file, "utf8");
		delete material.bodyFile;
	}
	return course as JsonValue;
}
