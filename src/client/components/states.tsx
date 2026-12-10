import { type ErrorComponentProps, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Card, ErrorText } from "./ui.tsx";

export function PendingState() {
	return <p className="p-8 font-display font-semibold text-muted">Загрузка…</p>;
}

export function ErrorState({ error }: ErrorComponentProps) {
	return (
		<ErrorText>
			{error instanceof Error && error.message ? error.message : "Что-то пошло не так"}
		</ErrorText>
	);
}

export function NotFoundState({
	title = "Страница не найдена",
	back = <Link to="/">На главную</Link>,
}: {
	title?: string;
	back?: ReactNode;
}) {
	return (
		<Card className="grid w-full max-w-md gap-3">
			<h1 className="font-display text-2xl font-extrabold tracking-[-0.02em]">{title}</h1>
			<p>{back}</p>
		</Card>
	);
}
