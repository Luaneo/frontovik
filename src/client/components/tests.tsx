import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import type { StartAttemptResponse } from "../../shared/tests.ts";
import { api } from "../api.ts";
import { Button, ErrorText } from "./ui.tsx";

/** «3 из 5», with a decimal comma when partial credit gives fractions. */
export function formatScore({ score, maxScore }: { score: number | null; maxScore: number }) {
	const n = (value: number) => value.toLocaleString("ru-RU", { maximumFractionDigits: 2 });
	return `${n(score ?? 0)} из ${n(maxScore)}`;
}

/**
 * Starts an attempt (the server returns the open one if there is one) and goes to it.
 * With `resume`, just goes to that attempt.
 */
export function StartAttemptButton({
	testId,
	resume,
	variant = "primary",
	children,
}: {
	testId: string;
	resume?: string;
	variant?: "primary" | "secondary";
	children: ReactNode;
}) {
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const start = useMutation({
		mutationFn: () =>
			resume
				? Promise.resolve({ attemptId: resume })
				: api<StartAttemptResponse>(`/student/tests/${encodeURIComponent(testId)}/attempts`, {
						method: "POST",
					}),
		onSuccess: async ({ attemptId }) => {
			await queryClient.invalidateQueries({ queryKey: ["student", "tests", testId] });
			await navigate({ to: "/student/attempts/$attemptId", params: { attemptId } });
		},
	});
	return (
		<div className="grid justify-items-start gap-3">
			<Button variant={variant} disabled={start.isPending} onClick={() => start.mutate()}>
				{children}
			</Button>
			{start.isError && <ErrorText>{start.error.message}</ErrorText>}
		</div>
	);
}
