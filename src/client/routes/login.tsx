import { createFileRoute, redirect } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { z } from "zod";
import { ROLE_HOME } from "../../shared/roles.ts";
import { useLogin } from "../auth.ts";
import { Button, Card, CenteredScreen, ErrorText, TextField } from "../components/ui.tsx";
import { meQuery } from "../queries/auth.ts";

export const Route = createFileRoute("/login")({
	validateSearch: z.object({ redirect: z.string().optional() }),
	beforeLoad: async ({ context }) => {
		const user = await context.queryClient.ensureQueryData(meQuery);
		if (user) throw redirect({ to: ROLE_HOME[user.role], replace: true });
	},
	component: LoginPage,
});

function LoginPage() {
	const { redirect: redirectTo } = Route.useSearch();
	const login = useLogin(redirectTo);
	const [loginValue, setLoginValue] = useState("");
	const [password, setPassword] = useState("");

	function handleSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		login.mutate({ login: loginValue, password });
	}

	return (
		<CenteredScreen>
			<Card className="w-full max-w-md">
				<form className="grid gap-5" onSubmit={handleSubmit}>
					<div>
						<h1 className="font-display text-3xl font-extrabold tracking-[-0.02em]">Вход</h1>
						<p className="mt-1 text-muted">Введение в программирование</p>
					</div>
					<TextField
						label="Логин"
						name="login"
						autoComplete="username"
						value={loginValue}
						onChange={(event) => setLoginValue(event.target.value)}
						required
					/>
					<TextField
						label="Пароль"
						name="password"
						type="password"
						autoComplete="current-password"
						value={password}
						onChange={(event) => setPassword(event.target.value)}
						required
					/>
					{login.error && <ErrorText>{login.error.message}</ErrorText>}
					<Button type="submit" disabled={login.isPending} className="mt-1">
						{login.isPending ? "Входим…" : "Войти"}
					</Button>
				</form>
			</Card>
		</CenteredScreen>
	);
}
