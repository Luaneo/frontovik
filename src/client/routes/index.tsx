import { createFileRoute, redirect } from "@tanstack/react-router";
import { ROLE_HOME } from "../../shared/roles.ts";
import { meQuery } from "../queries/auth.ts";

/** "/" has no screen of its own: it sends the user to their cabinet or to the login page. */
export const Route = createFileRoute("/")({
	beforeLoad: async ({ context }) => {
		const user = await context.queryClient.ensureQueryData(meQuery);
		throw redirect({ to: user ? ROLE_HOME[user.role] : "/login", replace: true });
	},
});
