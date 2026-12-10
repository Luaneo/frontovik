import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { orNotFound } from "../../../../../api.ts";
import {
	formatActivity,
	Percentage,
	ProgressLegend,
} from "../../../../../components/analytics.tsx";
import { NotFoundState } from "../../../../../components/states.tsx";
import { Card, PageTitle, SectionTitle, Table } from "../../../../../components/ui.tsx";
import { groupResultsQuery } from "../../../../../queries/analytics.ts";

export const Route = createFileRoute("/teacher/groups/$groupId/courses/$courseId")({
	loader: ({ context, params }) =>
		orNotFound(
			context.queryClient.ensureQueryData(groupResultsQuery(params.groupId, params.courseId)),
		),
	component: GroupResults,
	notFoundComponent: () => (
		<NotFoundState title="Результаты не найдены" back={<Link to="/teacher">← Мои группы</Link>} />
	),
});

function GroupResults() {
	const { groupId, courseId } = Route.useParams();
	const data = useSuspenseQuery(groupResultsQuery(groupId, courseId)).data;
	return (
		<>
			<p className="mb-4">
				<Link to="/teacher">← Мои группы</Link>
			</p>
			<PageTitle>Результаты группы {data.group.name}</PageTitle>
			<p className="mb-4 text-muted">{data.course.title}</p>
			<ProgressLegend />
			{data.students.length === 0 ? (
				<p className="text-muted">В группе пока нет студентов.</p>
			) : (
				<Table
					head={["Студент", "Прогресс", "Результаты тестов и попытки", "Последняя активность"]}
				>
					{data.students.map(({ user, progress }) => (
						<tr key={user.id}>
							<td>
								{user.fullName}
								<div className="text-sm text-muted">{user.login}</div>
							</td>
							<td>
								<Percentage value={progress.percent} />
								<div className="text-sm text-muted">
									{progress.completed} из {progress.total}
								</div>
							</td>
							<td>
								<ul className="grid gap-3">
									{progress.modules
										.flatMap((module) => module.items.filter((item) => item.kind === "test"))
										.map((item) => (
											<li key={item.id}>
												<span className="text-sm">{item.title}</span>
												<div className="text-sm text-muted">
													Попыток: {item.attemptsUsed}; {item.done ? "пройден" : "не пройден"}
												</div>
												{item.attempts.map((attempt) => (
													<div key={attempt.attemptId} className="text-sm">
														№{attempt.attemptNumber}: {attempt.score}/{attempt.maxScore} (
														<Percentage value={attempt.percent} />)
													</div>
												))}
											</li>
										))}
								</ul>
							</td>
							<td>{formatActivity(progress.lastActivity)}</td>
						</tr>
					))}
				</Table>
			)}
			<SectionTitle>Средние показатели группы</SectionTitle>
			<Card>
				<dl className="grid gap-4 sm:grid-cols-3">
					<div>
						<dt className="text-sm text-muted">Средний прогресс</dt>
						<dd>
							<Percentage value={data.averageProgress} />
						</dd>
					</div>
					<div>
						<dt className="text-sm text-muted">Средний результат тестов</dt>
						<dd>
							{data.tests.attempts ? <Percentage value={data.tests.averageScore} /> : "Нет попыток"}
						</dd>
					</div>
					<div>
						<dt className="text-sm text-muted">Успешные попытки</dt>
						<dd>
							{data.tests.passed} из {data.tests.attempts}
						</dd>
					</div>
				</dl>
			</Card>
			<SectionTitle>Какие вопросы вызывают трудности</SectionTitle>
			<p className="mb-3 text-sm text-muted">
				Доля полностью правильных ответов среди всех проверенных попыток, включая повторные.
			</p>
			{data.questions.length === 0 ? (
				<p className="text-muted">Статистика появится после проверки тестов.</p>
			) : (
				<Table head={["Тема / тест", "Вопрос", "Ответов", "Правильно", "Сложность"]}>
					{data.questions.map((question) => (
						<tr key={`${question.itemId}:${question.questionId}`}>
							<td>{question.testTitle}</td>
							<td className="max-w-80">
								{question.prompt === null ? (
									<span className="text-muted">Вопрос удалён из банка</span>
								) : (
									<span className="line-clamp-3 break-words">{question.prompt}</span>
								)}
							</td>
							<td>{question.responses}</td>
							<td>
								<Percentage value={question.correctPercent} />
							</td>
							<td className={question.hardest ? "font-semibold text-danger" : "text-muted"}>
								{question.hardest ? "Самый сложный" : "—"}
							</td>
						</tr>
					))}
				</Table>
			)}
		</>
	);
}
