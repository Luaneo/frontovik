import type { CurrentUser } from "../shared/api.ts";

/** Hono environment for every route: Worker bindings plus the per-request signed-in user. */
export interface AppEnv {
	Bindings: Env;
	Variables: {
		/** Set by sessionMiddleware on every request; null when not signed in. */
		user: CurrentUser | null;
	};
}
