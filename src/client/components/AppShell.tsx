import { Link, Outlet } from "@tanstack/react-router";
import type { CurrentUser } from "../../shared/api.ts";
import { ROLE_HOME, ROLE_LABELS } from "../../shared/roles.ts";
import { useLogout } from "../auth.ts";
import { Button } from "./ui.tsx";

/** Header + main area shared by every signed-in cabinet. Child routes render in the outlet. */
export function AppShell({ user }: { user: CurrentUser }) {
	const logout = useLogout();
	return (
		<div className="min-h-screen">
			<header className="flex flex-wrap items-center justify-between gap-4 border-b border-line bg-surface px-6 py-3">
				<Link to={ROLE_HOME[user.role]} className="font-semibold text-fg hover:no-underline">
					Введение в программирование
				</Link>
				<div className="flex items-center gap-3">
					<span>{user.fullName}</span>
					<span className="rounded-full border border-line px-2 py-0.5 text-xs text-muted">
						{ROLE_LABELS[user.role]}
					</span>
					<Button variant="ghost" disabled={logout.isPending} onClick={() => logout.mutate()}>
						Выйти
					</Button>
				</div>
			</header>
			<main className="mx-auto max-w-240 px-4 pt-6 pb-12">
				<Outlet />
			</main>
		</div>
	);
}
