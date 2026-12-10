import { createFileRoute } from "@tanstack/react-router";
import { requireRole } from "../../auth.ts";
import { AppShell } from "../../components/AppShell.tsx";

/** Layout for every /admin/* screen: checks the role, then renders the shell around them. */
export const Route = createFileRoute("/admin")({
	beforeLoad: ({ context, location }) => requireRole(context.queryClient, "admin", location),
	component: AdminLayout,
});

function AdminLayout() {
	const { user } = Route.useRouteContext();
	return <AppShell user={user} />;
}
