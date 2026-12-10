import { defineConfig, devices } from "@playwright/test";

const PORT = 5174;

// Browser tests run against the real dev server (Vite + local workerd + seeded local D1).
export default defineConfig({
	testDir: "e2e",
	fullyParallel: false,
	workers: 1,
	forbidOnly: Boolean(process.env.CI),
	retries: process.env.CI ? 1 : 0,
	reporter: process.env.CI ? "github" : "list",
	use: {
		baseURL: `http://localhost:${PORT}`,
		trace: "retain-on-failure",
	},
	projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
	webServer: {
		// `vp dev` directly (what `cf dev` runs): `cf dev` detaches Vite, so Playwright could not stop it.
		// JUDGE_MODE=fake: programming questions use src/worker/judge-fake.ts, so no Docker is needed.
		command: `node scripts/db-setup.ts && node scripts/fixture-history.ts && JUDGE_MODE=fake npx vp dev --port ${PORT} --strictPort`,
		url: `http://localhost:${PORT}/api/health`,
		reuseExistingServer: !process.env.CI,
		timeout: 120_000,
	},
});
