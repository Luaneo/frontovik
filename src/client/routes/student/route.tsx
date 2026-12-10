import { createFileRoute } from "@tanstack/react-router";
import { requireRole } from "../../auth.ts";
import { AppShell } from "../../components/AppShell.tsx";

/** Layout for every /student/* screen: checks the role, then renders the shell around them. */
export const Route = createFileRoute("/student")({
	beforeLoad: ({ context, location }) => requireRole(context.queryClient, "student", location),
	component: StudentLayout,
});

function StudentLayout() {
	const { user } = Route.useRouteContext();
	return <AppShell user={user} />;
}
