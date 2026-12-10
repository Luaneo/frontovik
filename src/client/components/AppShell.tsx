import { Link, Outlet } from "@tanstack/react-router";
import type { CurrentUser } from "../../shared/api.ts";
import { ROLE_HOME, ROLE_LABELS } from "../../shared/roles.ts";
import { useLogout } from "../auth.ts";
import { Button, Tag } from "./ui.tsx";

/** Header + main area shared by every signed-in cabinet. Child routes render in the outlet. */
export function AppShell({ user }: { user: CurrentUser }) {
	const logout = useLogout();
	return (
		<div className="min-h-screen">
			<header className="mx-auto flex w-full max-w-295 flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-4 md:px-8">
				<Link
					to={ROLE_HOME[user.role]}
					className="font-display text-[1.0625rem] font-extrabold tracking-[-0.01em] text-ink hover:no-underline"
				>
					Введение в программирование
				</Link>
				<div className="flex flex-wrap items-center gap-3">
					<span className="font-semibold">{user.fullName}</span>
					<Tag tone="accent">{ROLE_LABELS[user.role]}</Tag>
					<Button
						variant="secondary"
						size="sm"
						disabled={logout.isPending}
						onClick={() => logout.mutate()}
					>
						Выйти
					</Button>
				</div>
			</header>
			<main className="mx-auto w-full max-w-295 px-4 pt-4 pb-16 md:px-8 md:pt-8">
				<Outlet />
			</main>
		</div>
	);
}
