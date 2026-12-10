import { cloudflare } from "@cloudflare/vite-plugin";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig } from "vite-plus";

const ROUTE_TREE = "src/client/routeTree.gen.ts";

export default defineConfig({
	plugins: [
		// Must come before react(). Its options live in tsr.config.json, which the
		// `tsr generate` CLI (run by `pnpm typecheck`) reads too.
		tanstackRouter(),
		react(),
		// React Compiler 1.0 (stable, via Babel): memoizes components and hooks automatically.
		babel({ presets: [reactCompilerPreset()] }),
		tailwindcss(),
		cloudflare(),
	],
	fmt: {
		useTabs: true,
		ignorePatterns: [ROUTE_TREE],
		sortTailwindcss: { stylesheet: "./src/client/styles.css", functions: ["cx"] },
	},
	lint: {
		ignorePatterns: [ROUTE_TREE],
		// Type checking runs through `pnpm typecheck` (one tsconfig per runtime), not the linter.
		options: { typeAware: false, typeCheck: false },
	},
});
