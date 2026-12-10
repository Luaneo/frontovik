// Test-only bindings added in vitest.config.ts.
declare namespace Cloudflare {
	interface Env {
		TEST_MIGRATIONS: import("cloudflare:test").D1Migration[];
		/** content/intro-programming as read by scripts/course-package.ts (not yet validated). */
		INTRO_COURSE_PACKAGE: unknown;
	}
}
