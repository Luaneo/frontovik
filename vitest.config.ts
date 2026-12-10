import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vite-plus";
import { loadCoursePackage } from "./scripts/course-package.ts";

// API tests run inside the Workers runtime against a real (local, per-test-file) D1 database.
export default defineConfig({
	plugins: [
		cloudflareTest(async () => ({
			config: true,
			miniflare: {
				bindings: {
					TEST_MIGRATIONS: await readD1Migrations(path.join(import.meta.dirname, "migrations")),
					// The workers runtime has no file system: test/course-package.test.ts imports this.
					INTRO_COURSE_PACKAGE: loadCoursePackage("content/intro-programming"),
					// Programs are "run" by src/worker/judge-fake.ts: no Docker needed.
					JUDGE_MODE: "fake",
				},
			},
		})),
	],
	test: {
		include: ["test/**/*.test.ts"],
		setupFiles: ["./test/setup.ts"],
	},
});
