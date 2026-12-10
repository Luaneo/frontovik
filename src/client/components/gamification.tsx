import { useSuspenseQuery } from "@tanstack/react-query";
import { gamificationQuery } from "../queries/analytics.ts";
import { Card, SectionTitle } from "./ui.tsx";
import { formatActivity, ProgressMeter } from "./analytics.tsx";

export function Gamification() {
	const data = useSuspenseQuery(gamificationQuery).data;
	return (
		<section aria-label="Игровой прогресс">
			<SectionTitle>Мои достижения</SectionTitle>
			<Card>
				<dl className="mb-4 flex flex-wrap gap-8">
					<div>
						<dt className="text-muted">Игровые очки</dt>
						<dd className="text-3xl font-semibold">{data.points}</dd>
					</div>
					<div>
						<dt className="text-muted">Уровень</dt>
						<dd className="text-3xl font-semibold">{data.level}</dd>
					</div>
				</dl>
				<ProgressMeter value={data.levelProgress} label="До следующего уровня" />
				<p className="mt-2 text-sm text-muted">
					Осталось {data.pointsToNextLevel} очков. Игровые очки не влияют на оценки за тесты.
				</p>
			</Card>
			<ul className="mt-4 grid gap-3 sm:grid-cols-2">
				{data.achievements.map((achievement) => (
					<li key={achievement.id}>
						<Card className="h-full">
							<h3 className="font-semibold">{achievement.title}</h3>
							<p className="text-sm text-muted">{achievement.description}</p>
							<p className={achievement.earnedAt ? "mt-2 text-success" : "mt-2 text-muted"}>
								{achievement.earnedAt
									? `Получено: ${formatActivity(achievement.earnedAt)}`
									: "Ещё не получено"}
							</p>
						</Card>
					</li>
				))}
			</ul>
		</section>
	);
}
