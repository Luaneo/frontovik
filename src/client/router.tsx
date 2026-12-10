import { QueryCache, QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { ApiError } from "./api.ts";
import { ErrorState, NotFoundState, PendingState } from "./components/states.tsx";
import { meQuery } from "./queries/auth.ts";
import { routeTree } from "./routeTree.gen.ts";

export interface RouterContext {
	queryClient: QueryClient;
}

export const queryClient: QueryClient = new QueryClient({
	queryCache: new QueryCache({
		onError: (error) => {
			// The session expired or was revoked: forget the user and let the route guards
			// send them to the login page.
			if (error instanceof ApiError && error.status === 401) {
				queryClient.setQueryData(meQuery.queryKey, null);
				void router.invalidate();
			}
		},
	}),
	defaultOptions: {
		queries: {
			staleTime: 10_000,
			// 4xx answers won't change on retry; only retry network and server errors.
			retry: (failureCount, error) =>
				failureCount < 2 &&
				!(error instanceof ApiError && error.status >= 400 && error.status < 500),
		},
	},
});

export const router = createRouter({
	routeTree,
	context: { queryClient },
	// Loaders call queryClient.ensureQueryData, so let TanStack Query decide about freshness.
	defaultPreload: "intent",
	defaultPreloadStaleTime: 0,
	defaultPendingComponent: PendingState,
	defaultErrorComponent: ErrorState,
	defaultNotFoundComponent: () => <NotFoundState />,
	scrollRestoration: true,
});

declare module "@tanstack/react-router" {
	interface Register {
		router: typeof router;
	}
}
