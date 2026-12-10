import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import type { AttemptSummary } from "../../../../../../shared/tests.ts";
import { orNotFound } from "../../../../../api.ts";
import { NotFoundState } from "../../../../../components/states.tsx";
import { Card, ErrorText, PageTitle, Table, Tag } from "../../../../../components/ui.tsx";
import { formatDateTime, plural } from "../../../../../format.ts";
import { studentTestQuery } from "../../../../../queries/tests.ts";
import { formatScore, StartAttemptButton } from "../../../../../components/tests.tsx";

export const Route = createFileRoute("/student/courses/$courseId_/tests/$itemId")({
	loader: async ({ context, params }) => {
		const { test } = await orNotFound(
			context.queryClient.ensureQueryData(studentTestQuery(params.itemId)),
		);
		if (test.courseId !== params.courseId) throw notFound();
	},
	component: TestIntro,
	notFoundComponent: () => (
		<NotFoundState title="Тест не найден" back={<Link to="/student">← Мои курсы</Link>} />
	),
});

function TestIntro() {
	const { courseId, itemId } = Route.useParams();
	const { test, attempts, best, blocked } = useSuspenseQuery(studentTestQuery(itemId)).data;
	const open = attempts.find((attempt) => attempt.submittedAt === null);
	const done = attempts.filter((attempt) => attempt.submittedAt !== null);

	return (
		<>
			<p className="mb-5">
				<Link to="/student/courses/$courseId" params={{ courseId }}>
					← К плану курса
				</Link>
			</p>
			<PageTitle>{test.title}</PageTitle>
			<div className="grid max-w-3xl grid-cols-1 gap-7 pr-2 pb-2">
				<Card className="grid gap-5">
					<dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
						<Fact label="Вопросов" value={test.questionCount} />
						<Fact
							label="Максимум"
							value={`${test.maxScore} ${plural(test.maxScore, ["балл", "балла", "баллов"])}`}
						/>
						<Fact label="Для зачёта" value={`от ${test.passPercent}%`} />
					</dl>
					{(test.deadline || test.timeLimitMinutes || test.maxAttempts) && (
						<ul className="grid gap-1.5" aria-label="Условия">
							{test.deadline && (
								<li>
									Сдать до: <strong>{formatDateTime(test.deadline)}</strong>
								</li>
							)}
							{test.timeLimitMinutes && (
								<li>
									Время на попытку:{" "}
									<strong>
										{test.timeLimitMinutes}{" "}
										{plural(test.timeLimitMinutes, ["минута", "минуты", "минут"])}
									</strong>
									. Таймер идёт с начала попытки, по истечении ответы отправятся сами.
								</li>
							)}
							{test.maxAttempts && (
								<li>
									Попыток использовано:{" "}
									<strong>
										{attempts.length} из {test.maxAttempts}
									</strong>
								</li>
							)}
						</ul>
					)}
					<p>
						{best ? (
							<>
								Лучший результат: <strong>{formatScore(best)}</strong>{" "}
								<Tag tone={best.passed ? "success" : "danger"}>
									{best.passed ? "Зачтено" : "Не зачтено"}
								</Tag>
							</>
						) : (
							<span className="text-muted">Вы ещё не проходили этот тест.</span>
						)}
					</p>
					<p className="text-sm text-muted">
						Вопросы идут по одному, между ними можно переходить. Ответы проверяются после отправки;
						засчитывается лучшая попытка.
					</p>
					{test.questionCount === 0 ? (
						<ErrorText>В тесте пока нет вопросов.</ErrorText>
					) : blocked ? (
						<p className="font-semibold text-danger">{blocked}</p>
					) : (
						<StartAttemptButton testId={itemId} resume={open?.id}>
							{open ? "Продолжить попытку" : done.length > 0 ? "Пройти ещё раз" : "Начать тест"}
						</StartAttemptButton>
					)}
				</Card>
				{done.length > 0 && (
					<section aria-label="Мои попытки" className="grid gap-4">
						<h2 className="font-display text-xl font-bold tracking-[-0.01em]">Мои попытки</h2>
						<Table head={["Попытка", "Дата", "Баллы", "Итог", ""]}>
							{done.map((attempt) => (
								<AttemptRow key={attempt.id} attempt={attempt} />
							))}
						</Table>
					</section>
				)}
			</div>
		</>
	);
}

function Fact({ label, value }: { label: string; value: string | number }) {
	return (
		<div>
			<dt className="text-sm text-muted">{label}</dt>
			<dd className="font-display text-2xl font-extrabold tracking-[-0.02em]">{value}</dd>
		</div>
	);
}

function AttemptRow({ attempt }: { attempt: AttemptSummary }) {
	return (
		<tr>
			<td>{attempt.attemptNumber}</td>
			<td className="whitespace-nowrap">
				{new Date(attempt.submittedAt ?? attempt.startedAt).toLocaleString("ru-RU")}
			</td>
			<td className="whitespace-nowrap">{formatScore(attempt)}</td>
			<td className={attempt.passed ? "font-semibold text-success" : ""}>
				{attempt.passed ? "Зачтено" : "Не зачтено"}
			</td>
			<td>
				<Link to="/student/attempts/$attemptId" params={{ attemptId: attempt.id }}>
					Результат
				</Link>
			</td>
		</tr>
	);
}
