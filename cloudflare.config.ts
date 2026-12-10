import { bindings, defineConfig } from "cf/config";
import { LOCAL_D1_ID, PRODUCTION_D1_ID } from "./scripts/d1-ids.ts";
import * as entrypoint from "./src/worker/index.ts" with { type: "cf-worker" };

/** KV namespace "intro-programming-files", created once with `cf kv namespaces create`. */
const PRODUCTION_FILES_KV_ID = "76b5f1244e2241babf298deb13352d86";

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
			// Dev and tests use a fixed local id; production points at the real Cloudflare database.
			DB: bindings.d1({
				name: "intro-programming-db",
				id: mode === "production" ? PRODUCTION_D1_ID : LOCAL_D1_ID,
			}),
			// Bytes of files attached to materials (metadata and access rules are in D1).
			// Dev and tests get a local simulated namespace; production uses the real one.
			FILES: bindings.kv(mode === "production" ? { id: PRODUCTION_FILES_KV_ID } : {}),
			// "production" when built for deploy; dev and tests get their own mode name.
			APP_ENV: bindings.text(mode === "production" ? "production" : (mode ?? "development")),
		},
	},
}));
