import { bindings, defineConfig } from "cf/config";
import { LOCAL_D1_ID } from "./scripts/local-d1-id.ts";
import * as entrypoint from "./src/worker/index.ts" with { type: "cf-worker" };

export default defineConfig(({ mode }) => ({
	worker: {
		name: "intro-programming",
		// Matches the workerd version shipped with the installed toolchain.
		compatibilityDate: "2026-12-07",
		entrypoint,
		assets: {
			// The React SPA owns every non-API route; the Worker only handles /api/*.
			notFoundHandling: "single-page-application",
			runWorkerFirst: ["/api/*"],
		},
		observability: {
			enabled: true,
			traces: { enabled: true },
		},
		env: {
			// Locally the database is addressed by a fixed id (cf d1 ... --local needs a UUID).
			// In production the id is omitted so `cf deploy` provisions the database by name.
			DB: bindings.d1(
				mode === "production"
					? { name: "intro-programming-db" }
					: { name: "intro-programming-db", id: LOCAL_D1_ID },
			),
			// "production" when built for deploy; dev and tests get their own mode name.
			APP_ENV: bindings.text(mode === "production" ? "production" : (mode ?? "development")),
		},
	},
}));
