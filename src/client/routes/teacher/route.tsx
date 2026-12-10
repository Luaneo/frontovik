import { createFileRoute } from "@tanstack/react-router";
import { requireRole } from "../../auth.ts";
import { AppShell } from "../../components/AppShell.tsx";

/** Layout for every /teacher/* screen: checks the role, then renders the shell around them. */
export const Route = createFileRoute("/teacher")({
	beforeLoad: ({ context, location }) => requireRole(context.queryClient, "teacher", location),
	component: TeacherLayout,
});

function TeacherLayout() {
	const { user } = Route.useRouteContext();
	return <AppShell user={user} />;
}
