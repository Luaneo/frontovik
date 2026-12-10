import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { type Answers, isAnswered, QUESTION_TYPE_LABELS } from "../../../../shared/questions.ts";
import type { AttemptResponse, StudentAttempt } from "../../../../shared/tests.ts";
import { ApiError, api, orNotFound } from "../../../api.ts";
import { Markdown } from "../../../components/Markdown.tsx";
import { NotFoundState } from "../../../components/states.tsx";
import { formatScore, StartAttemptButton } from "../../../components/tests.tsx";
import { Button, Card, CardHeader, cx, ErrorText, PageTitle } from "../../../components/ui.tsx";
import { plural } from "../../../format.ts";
import { StepDots } from "../../../questions/parts.tsx";
import { AnswerField, AnswerReview } from "../../../questions/registry.tsx";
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

const points = (n: number) => `${n} ${plural(n, ["балл", "балла", "баллов"])}`;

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
	const [index, setIndex] = useState(0);
	const promptId = useId();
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
	const answer = (questionId: string, value: Answers[string]) => {
		const next = { ...answers, [questionId]: value };
		setAnswers(next);
		saveDraft(draftKey, next);
	};

	const questions = attempt.questions;
	const question = questions[index]!;
	const last = index === questions.length - 1;
	const answered = (i: number) => isAnswered(questions[i]!.type, answers[questions[i]!.id]);
	const missing = questions.flatMap((_, i) => (answered(i) ? [] : [i + 1]));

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
			<Card>
				<form
					aria-label="Прохождение теста"
					noValidate
					onSubmit={(event) => {
						event.preventDefault();
						if (last) submit.mutate();
						else setIndex(index + 1);
					}}
				>
					<CardHeader>
						<p className="font-display text-[0.9375rem] font-bold">
							Вопрос {index + 1} из {questions.length}
						</p>
						<p className="text-[0.9375rem] text-on-ink-muted">
							{QUESTION_TYPE_LABELS[question.type]}
						</p>
					</CardHeader>
					<div className="flex min-h-96 flex-col">
						<div className="mb-5">
							<StepDots
								count={questions.length}
								current={index}
								answered={answered}
								onSelect={setIndex}
							/>
						</div>
						<div className="mb-5" key={question.id}>
							<div
								id={promptId}
								className="font-display text-[1.1875rem] leading-[1.3] font-semibold"
							>
								<Markdown>{question.prompt}</Markdown>
							</div>
							<p className="mt-1 text-sm text-muted">{points(question.points)}</p>
						</div>
						<AnswerField
							key={`answer-${question.id}`}
							question={question}
							answer={answers[question.id]}
							onChange={(value) => answer(question.id, value)}
							labelledBy={promptId}
						/>
						<div className="mt-auto grid gap-3 pt-6">
							{last && missing.length > 0 && (
								<p className="text-[0.9375rem] text-muted">
									Без ответа {missing.length === 1 ? "вопрос" : "вопросы"} {missing.join(", ")}. Их
									можно отправить пустыми, но баллов за них не будет.
								</p>
							)}
							{submit.isError && <ErrorText>{submit.error.message}</ErrorText>}
							<div className="flex justify-between gap-3 pr-1 pb-1">
								<Button
									variant="secondary"
									disabled={index === 0}
									onClick={() => setIndex(index - 1)}
								>
									Назад
								</Button>
								<Button type="submit" disabled={submit.isPending}>
									{last ? "Отправить на проверку" : "Дальше"}
								</Button>
							</div>
						</div>
					</div>
				</form>
			</Card>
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
	const byId = new Map(result.questions.map((q) => [q.questionId, q]));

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
					<p className="text-[0.9375rem] text-on-ink-muted">Попытка {attempt.attemptNumber}</p>
				</CardHeader>
				<div className="flex flex-wrap items-start gap-x-10 gap-y-4">
					<Score label="Баллы" value={formatScore(result)} />
					<Score
						label="Верных ответов"
						value={`${result.correctCount} из ${result.questions.length}`}
					/>
					<p
						className={cx(
							"inline-block -rotate-3 rounded-tag border-3 border-ink px-3 py-1 font-display text-2xl font-extrabold shadow-lift",
							result.passed ? "bg-success-tint" : "bg-danger-tint",
						)}
					>
						{result.passed ? "Тест пройден" : "Не пройден"}
					</p>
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
				<ol className="mt-3 grid gap-2">
					{attempt.questions.map((question, index) => {
						const graded = byId.get(question.id);
						const ok = graded?.correct ?? false;
						return (
							<li
								key={question.id}
								className={cx(
									"grid grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-tag px-3.5 py-3 text-[0.9375rem] leading-[1.45]",
									ok ? "bg-success-tint" : "bg-danger-tint",
								)}
							>
								<span
									aria-hidden
									className={cx(
										"mt-0.5 grid size-6.5 place-items-center rounded-full border-2 border-ink text-sm font-bold text-white",
										ok ? "bg-success" : "bg-danger",
									)}
								>
									{ok ? "✓" : "✕"}
								</span>
								<div className="min-w-0">
									<p className="sr-only">{ok ? "Верно." : "Неверно."}</p>
									<div className="flex gap-1.5 font-semibold">
										<span className="leading-[1.65]">{index + 1}.</span>
										<div className="min-w-0">
											<Markdown>{question.prompt}</Markdown>
										</div>
									</div>
									<div className="mt-0.5">
										<AnswerReview
											question={question}
											answer={graded?.answer ?? null}
											solution={graded?.solution}
										/>
									</div>
									{graded?.solution?.explanation && (
										<div className="mt-1">
											<span className="text-muted">Пояснение:</span>
											<Markdown>{graded.solution.explanation}</Markdown>
										</div>
									)}
									<p className="text-muted">
										{formatScore({ score: graded?.pointsEarned ?? 0, maxScore: question.points })}{" "}
										{plural(question.points, ["балла", "баллов", "баллов"])}
									</p>
								</div>
							</li>
						);
					})}
				</ol>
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

function Score({ label, value }: { label: string; value: string }) {
	return (
		<p>
			<span className="block text-[0.9375rem] text-muted">{label}</span>
			<strong className="block font-display text-[2.5rem] leading-[1.15] font-extrabold tracking-[-0.02em]">
				{value}
			</strong>
		</p>
	);
}
