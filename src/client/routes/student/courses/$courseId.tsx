import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { orNotFound } from "../../../api.ts";
import { NotFoundState } from "../../../components/states.tsx";
import { Card, PageTitle, SectionTitle, Table } from "../../../components/ui.tsx";
import {
	formatActivity,
	Percentage,
	ProgressLegend,
	ProgressMeter,
	ScoreTrend,
} from "../../../components/analytics.tsx";
import { studentProgressQuery } from "../../../queries/analytics.ts";

export const Route = createFileRoute("/student/courses/$courseId")({
	loader: ({ context, params }) =>
		orNotFound(context.queryClient.ensureQueryData(studentProgressQuery(params.courseId))),
	component: StudentCourse,
	notFoundComponent: () => (
		<NotFoundState title="Курс не найден" back={<Link to="/student">← Мои курсы</Link>} />
	),
});

function StudentCourse() {
	const { courseId } = Route.useParams();
	const { course, progress } = useSuspenseQuery(studentProgressQuery(courseId)).data;
	return (
		<>
			<p className="mb-4">
				<Link to="/student">← Мои курсы</Link>
			</p>
			<PageTitle>{course.title}</PageTitle>
			<p className="mb-6 text-muted">{course.description}</p>
			<Card>
				<ProgressMeter value={progress.percent} label="Прогресс курса" />
				<p className="mt-2 text-sm text-muted">
					Завершено {progress.completed} из {progress.total}: изученные материалы и успешно
					пройденные тесты.
				</p>
				<p className="mt-2 text-sm text-muted">
					Последняя активность: {formatActivity(progress.lastActivity)}
				</p>
			</Card>
			<ProgressLegend />
			<div className="grid gap-4">
				{progress.modules.map((module, index) => (
					<Card key={module.id}>
						<h2 className="mb-2 text-lg font-semibold">
							Модуль {index + 1}. {module.title}
						</h2>
						<p className="mb-3">
							{module.complete ? "Завершён" : module.completed ? "В процессе" : "Не завершён"} ·{" "}
							<Percentage value={module.percent} />
						</p>
						{module.items.length === 0 ? (
							<p className="text-muted">В модуле пока нет материалов.</p>
						) : (
							<ol className="grid list-decimal gap-2 pl-5">
								{module.items.map((item) => (
									<li key={item.id}>
										<span className="mr-2 text-sm text-muted">
											{item.kind === "test" ? "Тест" : "Материал"}
										</span>
										{item.title}
										<span
											className={
												item.done ? "ml-2 text-sm text-success" : "ml-2 text-sm text-muted"
											}
										>
											{item.done ? "Завершено" : "Не завершено"}
										</span>
									</li>
								))}
							</ol>
						)}
					</Card>
				))}
			</div>
			<SectionTitle>Результаты тестов</SectionTitle>
			{progress.modules
				.flatMap((module) => module.items.filter((item) => item.kind === "test"))
				.map((item) => (
					<section key={item.id} className="mb-6" aria-label={`Результаты: ${item.title}`}>
						<h3 className="mb-2 font-semibold">{item.title}</h3>
						<p className="mb-2 text-sm text-muted">Использовано попыток: {item.attemptsUsed}</p>
						{item.attempts.length === 0 ? (
							<p className="text-muted">Завершённых попыток пока нет.</p>
						) : (
							<>
								<ScoreTrend
									points={item.attempts.map((attempt) => ({
										label: `Попытка ${attempt.attemptNumber}`,
										value: attempt.percent,
									}))}
								/>
								<Table head={["Попытка", "Дата", "Баллы", "Результат", "Статус"]}>
									{item.attempts.map((attempt) => (
										<tr key={attempt.attemptId}>
											<td>{attempt.attemptNumber}</td>
											<td>{formatActivity(attempt.createdAt)}</td>
											<td>
												{attempt.score} / {attempt.maxScore}
											</td>
											<td>
												<Percentage value={attempt.percent} />
											</td>
											<td>{attempt.passed ? "Пройден" : "Не пройден"}</td>
										</tr>
									))}
								</Table>
							</>
						)}
					</section>
				))}
		</>
	);
}
