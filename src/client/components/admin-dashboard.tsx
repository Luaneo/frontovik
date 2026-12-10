import { useSuspenseQuery } from "@tanstack/react-query";
import { dashboardQuery } from "../queries/analytics.ts";
import { Percentage, ProgressLegend, ProgressMeter } from "./analytics.tsx";
import { Card, SectionTitle, Table } from "./ui.tsx";

export function AdminDashboard() {
	const data = useSuspenseQuery(dashboardQuery).data;
	const peakActivity = Math.max(1, ...data.activity.map((day) => day.count));
	return (
		<section aria-label="Статистика системы">
			<SectionTitle>Статистика системы</SectionTitle>
			<p className="mb-3 text-muted">
				Студентов: {data.studentCount} · Преподавателей: {data.teacherCount} · Групп:{" "}
				{data.groupCount}
			</p>
			<SectionTitle>Сравнение групп</SectionTitle>
			<ProgressLegend />
			{data.groups.length === 0 ? (
				<p className="text-muted">Группы пока не созданы.</p>
			) : (
				<Table
					head={[
						"Группа",
						"Студентов",
						"Средний прогресс",
						"Средний результат тестов",
						"Успешных попыток",
					]}
				>
					{data.groups.map((group) => (
						<tr key={group.id}>
							<td>{group.name}</td>
							<td>{group.studentCount}</td>
							<td>
								<ProgressMeter value={group.averageProgress} label={`Прогресс ${group.name}`} />
							</td>
							<td>
								{group.tests.attempts ? (
									<Percentage value={group.tests.averageScore} />
								) : (
									"Нет попыток"
								)}
							</td>
							<td>
								{group.tests.passed} / {group.tests.attempts}
							</td>
						</tr>
					))}
				</Table>
			)}
			<SectionTitle>Сводка тестирования</SectionTitle>
			<Card>
				<dl className="grid gap-4 sm:grid-cols-3">
					<div>
						<dt className="text-sm text-muted">Проверенных попыток</dt>
						<dd>{data.tests.attempts}</dd>
					</div>
					<div>
						<dt className="text-sm text-muted">Успешных попыток</dt>
						<dd>{data.tests.passed}</dd>
					</div>
					<div>
						<dt className="text-sm text-muted">Средний результат</dt>
						<dd>
							{data.tests.attempts ? <Percentage value={data.tests.averageScore} /> : "Нет попыток"}
						</dd>
					</div>
				</dl>
			</Card>
			<SectionTitle>Активность по дням</SectionTitle>
			<p className="mb-3 text-sm text-muted">
				Количество учебных событий за день. Точные значения указаны рядом с графиком.
			</p>
			{data.activity.length === 0 ? (
				<p className="text-muted">Учебной активности пока нет.</p>
			) : (
				<Table head={["Дата", "Событий", "Активность"]}>
					{data.activity.map((day) => (
						<tr key={day.date}>
							<td>{new Date(`${day.date}T12:00:00Z`).toLocaleDateString("ru-RU")}</td>
							<td>{day.count}</td>
							<td>
								<meter
									className="h-4 w-full accent-accent"
									value={day.count}
									min={0}
									max={peakActivity}
									aria-label={`Событий за ${day.date}`}
								>
									{day.count}
								</meter>
							</td>
						</tr>
					))}
				</Table>
			)}
		</section>
	);
}
