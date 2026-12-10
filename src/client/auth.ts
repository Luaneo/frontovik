import { type QueryClient, useMutation, useQueryClient } from "@tanstack/react-query";
import { redirect, useRouter } from "@tanstack/react-router";
import type { CurrentUser, LoginRequest, MeResponse } from "../shared/api.ts";
import { ROLE_HOME, type Role } from "../shared/roles.ts";
import { api } from "./api.ts";
import { meQuery } from "./queries/auth.ts";

/**
 * `beforeLoad` guard for a role's layout route. It is a UI-side gate only: the real check is
 * requireRole() on the server. It keeps users out of screens whose API calls would fail anyway.
 * Returns `{ user }`, which child routes read from their route context.
 */
export async function requireRole(
	queryClient: QueryClient,
	role: Role,
	location: { href: string },
): Promise<{ user: CurrentUser }> {
	const user = await queryClient.ensureQueryData(meQuery);
	if (!user) throw redirect({ to: "/login", search: { redirect: location.href } });
	if (user.role !== role) throw redirect({ to: ROLE_HOME[user.role], replace: true });
	return { user };
}

/** Signs in, then goes to `redirectTo` if it is inside the user's cabinet, else to its home. */
export function useLogin(redirectTo: string | undefined) {
	const queryClient = useQueryClient();
	const router = useRouter();
	return useMutation({
		mutationFn: (request: LoginRequest) =>
			api<MeResponse>("/auth/login", { method: "POST", body: request }),
		onSuccess: async ({ user }) => {
			// Drop anything cached for a previous user before showing the new one's screens.
			queryClient.clear();
			queryClient.setQueryData(meQuery.queryKey, user);
			const home = ROLE_HOME[user.role];
			await router.navigate({
				href: redirectTo?.startsWith(home) ? redirectTo : home,
				replace: true,
			});
		},
	});
}

export function useLogout() {
	const queryClient = useQueryClient();
	const router = useRouter();
	return useMutation({
		mutationFn: () => api<void>("/auth/logout", { method: "POST", body: {} }),
		onSuccess: async () => {
			queryClient.setQueryData(meQuery.queryKey, null);
			await router.navigate({ to: "/login", replace: true });
			queryClient.clear();
		},
	});
}
