import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { TrialRunResponse } from "../../../../shared/code.ts";
import type { AnswerMap, Answers } from "../../../../shared/questions.ts";
import type { AttemptResponse, StudentAttempt } from "../../../../shared/tests.ts";
import { ApiError, api, orNotFound } from "../../../api.ts";
import { AnswersReview, PassSticker, QuizCard, Score } from "../../../components/quiz.tsx";
import { NotFoundState } from "../../../components/states.tsx";
import { CodeRunContext } from "../../../questions/code.tsx";
import { formatScore, StartAttemptButton } from "../../../components/tests.tsx";
import { Card, CardHeader, cx, ErrorText, PageTitle } from "../../../components/ui.tsx";
import { attemptQuery } from "../../../queries/tests.ts";

export const Route = createFileRoute("/student/attempts/$attemptId")({
	loader: ({ context, params }) =>
		orNotFound(context.queryClient.ensureQueryData(attemptQuery(params.attemptId))),
	component: AttemptPage,
	notFoundComponent: () => (
		<NotFoundState title="Попытка не найдена" back={<Link to="/student">← Мои курсы</Link>} />
	),
});

function AttemptPage() {
	const { attemptId } = Route.useParams();
	const { user } = Route.useRouteContext();
	const { data, dataUpdatedAt } = useSuspenseQuery(attemptQuery(attemptId));
	const { attempt } = data;
	const draftKey = `lms:test-draft:${user.id}:${attempt.id}`;
	return (
		<>
			<p className="mb-5">
				<Link
					to="/student/courses/$courseId/tests/$itemId"
					params={{ courseId: attempt.courseId, itemId: attempt.testId }}
				>
					← К тесту
				</Link>
			</p>
			<PageTitle>{attempt.title}</PageTitle>
			<div className="grid max-w-3xl grid-cols-1 gap-7 pr-2 pb-2">
				{attempt.result ? (
					<Result attempt={attempt} draftKey={draftKey} />
				) : (
					<Quiz
						key={attempt.id}
						attempt={attempt}
						draftKey={draftKey}
						// The server's clock minus ours, measured when the attempt arrived.
						clockOffset={Date.parse(attempt.serverNow) - dataUpdatedAt}
					/>
				)}
			</div>
		</>
	);
}

/**
 * Unsent answers live in localStorage (keyed by user and attempt), so a reload or a closed tab
 * keeps them. Storage may be unavailable (private mode), so every access is guarded.
 */
function loadDraft(key: string, questionIds: string[]): Answers {
	try {
		const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
		if (!saved || typeof saved !== "object") return {};
		return Object.fromEntries(
			Object.entries(saved).filter(([id]) => questionIds.includes(id)),
		) as Answers;
	} catch {
		return {};
	}
}

function saveDraft(key: string, answers: Answers | null) {
	try {
		if (answers) localStorage.setItem(key, JSON.stringify(answers));
		else localStorage.removeItem(key);
	} catch {
		// The draft is a convenience: without storage, answers just live until the page closes.
	}
}

/** One question at a time, with step dots to jump around, then «Отправить на проверку». */
function Quiz({
	attempt,
	draftKey,
	clockOffset,
}: {
	attempt: StudentAttempt;
	draftKey: string;
	clockOffset: number;
}) {
	const [answers, setAnswers] = useState<Answers>(() =>
		loadDraft(
			draftKey,
			attempt.questions.map((q) => q.id),
		),
	);
	const queryClient = useQueryClient();
	const submit = useMutation({
		mutationFn: () =>
			api<AttemptResponse>(`/student/attempts/${encodeURIComponent(attempt.id)}/submit`, {
				body: { answers },
			}),
		onSuccess: async (data) => {
			queryClient.setQueryData(attemptQuery(attempt.id).queryKey, data);
			// Progress, the test page and points all change with a graded attempt.
			await queryClient.invalidateQueries({
				queryKey: ["student"],
				predicate: (query) => query.queryKey[1] !== "attempts",
			});
		},
		onError: async (error) => {
			// Already graded (another tab) or the time ran out: reload to show the result.
			if (error instanceof ApiError && error.status === 409) {
				await queryClient.invalidateQueries({ queryKey: ["student"] });
			}
		},
	});
	const runSamples = async (questionId: string, program: AnswerMap["code"]) =>
		(
			await api<TrialRunResponse>(`/student/attempts/${encodeURIComponent(attempt.id)}/run`, {
				body: { questionId, language: program.language, source: program.source },
			})
		).result;
	const answer = (questionId: string, value: Answers[string]) => {
		const next = { ...answers, [questionId]: value };
		setAnswers(next);
		saveDraft(draftKey, next);
	};

	return (
		<>
			{attempt.endsAt && (
				<Countdown
					endsAt={Date.parse(attempt.endsAt)}
					clockOffset={clockOffset}
					onTimeUp={() => {
						if (!submit.isPending && !submit.isSuccess) submit.mutate();
					}}
				/>
			)}
			<CodeRunContext value={runSamples}>
				<QuizCard
					label="Прохождение теста"
					questions={attempt.questions}
					answers={answers}
					onAnswer={answer}
					onSubmit={() => submit.mutate()}
					submitting={submit.isPending}
					error={submit.isError && <ErrorText>{submit.error.message}</ErrorText>}
				/>
			</CodeRunContext>
		</>
	);
}

/** «4:59», or «1:04:59» past an hour. */
function formatClock(ms: number): string {
	const total = Math.max(0, Math.ceil(ms / 1000));
	const h = Math.floor(total / 3600);
	const m = Math.floor((total % 3600) / 60);
	const s = String(total % 60).padStart(2, "0");
	return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** Time left in the attempt, by the server's clock. Calls `onTimeUp` once when it reaches zero. */
function Countdown({
	endsAt,
	clockOffset,
	onTimeUp,
}: {
	endsAt: number;
	clockOffset: number;
	onTimeUp: () => void;
}) {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(timer);
	}, []);
	const left = endsAt - (now + clockOffset);
	const timeUp = left <= 0;
	const fireTimeUp = useEffectEvent(onTimeUp);
	useEffect(() => {
		if (timeUp) fireTimeUp();
	}, [timeUp]);
	return (
		<p
			className={cx(
				"justify-self-start rounded-tag border-3 border-ink px-3.5 py-1.5 font-semibold shadow-lift-sm",
				left < 60_000 ? "bg-danger-tint" : "bg-paper",
			)}
		>
			{timeUp ? "Время вышло, отправляем ответы…" : "Осталось "}
			{!timeUp && (
				<span role="timer" aria-label="Осталось времени" className="font-display font-bold">
					{formatClock(left)}
				</span>
			)}
		</p>
	);
}

function Result({ attempt, draftKey }: { attempt: StudentAttempt; draftKey: string }) {
	const result = attempt.result!;
	const heading = useRef<HTMLHeadingElement>(null);
	// The result replaces the form in place: move focus so screen readers announce it.
	useEffect(() => heading.current?.focus({ preventScroll: true }), []);
	// The answers are graded now, so the draft has served its purpose.
	useEffect(() => saveDraft(draftKey, null), [draftKey]);

	return (
		<Card>
			<section aria-labelledby="result-heading">
				<CardHeader>
					<h2
						id="result-heading"
						ref={heading}
						tabIndex={-1}
						className="font-display text-base font-bold"
					>
						Проверено
					</h2>
					<p className="text-note text-on-ink-muted">Попытка {attempt.attemptNumber}</p>
				</CardHeader>
				<div className="flex flex-wrap items-start gap-x-10 gap-y-4">
					<Score label="Баллы" value={formatScore(result)} />
					<Score
						label="Верных ответов"
						value={`${result.correctCount} из ${result.questions.length}`}
					/>
					<PassSticker passed={result.passed} />
				</div>
				{result.expired && (
					<p className="mt-4 font-semibold text-danger">
						Время на попытку вышло раньше, чем ответы были отправлены, поэтому они не засчитаны.
					</p>
				)}
				<p className="mt-4">
					Для зачёта нужно {attempt.passPercent}% от максимума.{" "}
					{result.passed
						? "Тест засчитан в прогресс курса."
						: "Засчитывается лучшая попытка, так что можно пройти тест ещё раз."}
				</p>

				<h3 className="mt-6 font-display text-base font-bold">Ваши ответы</h3>
				<AnswersReview questions={attempt.questions} graded={result.questions} />
				<div className="mt-6 flex flex-wrap gap-3 pr-1 pb-1">
					<StartAttemptButton testId={attempt.testId}>Пройти ещё раз</StartAttemptButton>
					<Link
						to="/student/courses/$courseId"
						params={{ courseId: attempt.courseId }}
						className="self-center"
					>
						К плану курса
					</Link>
				</div>
			</section>
		</Card>
	);
}
