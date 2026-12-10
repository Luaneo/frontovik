import { bindings, defineConfig, defineContainer, exports } from "cf/config";
import { LOCAL_D1_ID, PRODUCTION_D1_ID } from "./scripts/d1-ids.ts";
import * as entrypoint from "./src/worker/index.ts" with { type: "cf-worker" };

/** KV namespace "intro-programming-files", created once with `cf kv namespaces create`. */
const PRODUCTION_FILES_KV_ID = "76b5f1244e2241babf298deb13352d86";

/** Build-time settings from the environment (the config is evaluated in Node). */
const buildEnv =
	(globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};

/**
 * The code runner for programming questions (#13), judge/. As a Cloudflare Container it needs the
 * Workers Paid plan, so a production build includes it only with JUDGE_CONTAINER=1. Without it
 * the Worker calls JUDGE_URL (dev: `pnpm judge:dev`; or a self-hosted runner), or answers 503.
 */
const judge = defineContainer({
	name: "intro-programming-judge",
	image: { dockerfile: "./judge/Dockerfile" },
	instanceType: "standard-1",
	maxInstances: 3,
});

export default defineConfig(({ mode }) => {
	const judgeContainer = mode === "production" && buildEnv.JUDGE_CONTAINER === "1";
	return {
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
				// The code runner (#13), see src/worker/judge.ts. "fake" in tests.
				JUDGE_MODE: bindings.text(buildEnv.JUDGE_MODE ?? ""),
				JUDGE_URL: bindings.text(
					buildEnv.JUDGE_URL ?? (mode === "production" ? "" : "http://localhost:8090"),
				),
				JUDGE_TOKEN: bindings.text(buildEnv.JUDGE_TOKEN ?? ""),
				// "1" when this build includes the container below. The Worker can't tell from
				// `ctx.exports`: the class is exported either way.
				JUDGE_CONTAINER: bindings.text(judgeContainer ? "1" : ""),
			},
			// Spread, not a ternary of two objects: the config type rejects a key typed `undefined`.
			exports: {
				...(judgeContainer && {
					JudgeContainer: exports.durableObject({ storage: "sqlite", container: judge }),
				}),
			},
		},
		containers: judgeContainer ? [judge] : [],
	};
});
