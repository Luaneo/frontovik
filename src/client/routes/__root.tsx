import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";
import { NotFoundState } from "../components/states.tsx";
import { CenteredScreen } from "../components/ui.tsx";
import type { RouterContext } from "../router.tsx";

export const Route = createRootRouteWithContext<RouterContext>()({
	component: Outlet,
	notFoundComponent: () => (
		<CenteredScreen>
			<NotFoundState />
		</CenteredScreen>
	),
});
