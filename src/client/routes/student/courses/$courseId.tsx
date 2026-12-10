import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import type { ItemKind } from "../../../../shared/api.ts";
import { orNotFound } from "../../../api.ts";
import {
	formatActivity,
	Percentage,
	ProgressLegend,
	ProgressMeter,
	ScoreTrend,
} from "../../../components/analytics.tsx";
import { NotFoundState } from "../../../components/states.tsx";
import {
	Card,
	CardHeader,
	cx,
	PageTitle,
	SectionTitle,
	Table,
	Tag,
} from "../../../components/ui.tsx";
import { plural } from "../../../format.ts";
import { studentProgressQuery } from "../../../queries/analytics.ts";

const KIND_LABELS: Record<ItemKind, string> = { material: "Материал", test: "Тест" };
const STATUS_LABELS: Record<ItemKind, [todo: string, done: string]> = {
	material: ["Не просмотрено", "✓ Просмотрено"],
	test: ["Не пройден", "✓ Пройден"],
};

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
	const tests = progress.modules.flatMap((module) =>
		module.items.filter((item) => item.kind === "test"),
	);
	return (
		<>
			<p className="mb-5">
				<Link to="/student">← Мои курсы</Link>
			</p>
			<PageTitle>{course.title}</PageTitle>
			<p className="mb-8 max-w-2xl text-lg text-muted">{course.description}</p>
			<div className="grid max-w-3xl grid-cols-1 gap-7 pr-2 pb-2">
				<Card>
					<ProgressMeter value={progress.percent} label="Прогресс курса" />
					<p className="mt-3 text-sm text-muted">
						Завершено {progress.completed} из {progress.total}: изученные материалы и успешно
						пройденные тесты.
					</p>
					<p className="mt-1 text-sm text-muted">
						Последняя активность: {formatActivity(progress.lastActivity)}
					</p>
					<ProgressLegend />
				</Card>
				{progress.modules.map((module, index) => {
					const testCount = module.items.filter((item) => item.kind === "test").length;
					const materialCount = module.items.length - testCount;
					return (
						<Card key={module.id}>
							<CardHeader>
								<h2 className="font-display text-base font-bold">
									Модуль {index + 1}. {module.title}
								</h2>
								<p className="text-sm text-on-ink-muted">
									{materialCount} {plural(materialCount, ["материал", "материала", "материалов"])},{" "}
									{testCount} {plural(testCount, ["тест", "теста", "тестов"])}
								</p>
							</CardHeader>
							<p className="mb-2 text-sm font-semibold">
								{module.complete ? "Завершён" : module.completed ? "В процессе" : "Не начат"} ·{" "}
								<Percentage value={module.percent} />
							</p>
							{module.items.length === 0 ? (
								<p className="text-muted">В модуле пока нет материалов.</p>
							) : (
								<ol className="grid">
									{module.items.map((item, itemIndex) => (
										<li
											key={item.id}
											className="flex items-center gap-3 border-ink/10 py-2.5 not-first:border-t-2"
										>
											<span className="w-5 shrink-0 font-display text-sm font-bold text-muted">
												{itemIndex + 1}
											</span>
											<Tag
												tone={item.kind === "test" ? "amber" : "plain"}
												className="w-26 text-center"
											>
												{KIND_LABELS[item.kind]}
											</Tag>
											<span className="min-w-0">
												{item.kind === "material" ? (
													<Link
														to="/student/courses/$courseId/materials/$itemId"
														params={{ courseId, itemId: item.id }}
														className="block"
													>
														{item.title}
													</Link>
												) : (
													<Link
														to="/student/courses/$courseId/tests/$itemId"
														params={{ courseId, itemId: item.id }}
														className="block"
													>
														{item.title}
													</Link>
												)}
												<span
													className={cx(
														"block text-sm",
														item.done ? "font-semibold text-success" : "text-muted",
													)}
												>
													{STATUS_LABELS[item.kind][item.done ? 1 : 0]}
												</span>
											</span>
										</li>
									))}
								</ol>
							)}
						</Card>
					);
				})}
			</div>
			<SectionTitle>Результаты тестов</SectionTitle>
			<div className="grid max-w-3xl grid-cols-1 gap-7 pr-2 pb-2">
				{tests.map((item) => (
					<Card key={item.id}>
						<section aria-label={`Результаты: ${item.title}`}>
							<h3 className="font-display text-base font-bold">{item.title}</h3>
							<p className="mt-1 mb-3 text-sm text-muted">
								Использовано попыток: {item.attemptsUsed}
							</p>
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
					</Card>
				))}
			</div>
		</>
	);
}
