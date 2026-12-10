import { useSuspenseQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { type AchievementId, GAME_RULES } from "../../shared/gamification.ts";
import { plural } from "../format.ts";
import { gamificationQuery } from "../queries/analytics.ts";
import { formatActivity } from "./analytics.tsx";
import { Card, cx, SectionTitle } from "./ui.tsx";

/** The student's cabinet: points, level and achievements, as the server reconciled them. */
export function Gamification() {
	const data = useSuspenseQuery(gamificationQuery).data;
	return (
		<section aria-label="Игровой прогресс">
			<SectionTitle>Мои достижения</SectionTitle>
			<Card className="grid gap-6">
				<LevelBar {...data} />
				<p className="text-sm text-muted">
					Всего {data.points}{" "}
					{plural(data.points, ["игровой балл", "игровых балла", "игровых баллов"])}. Они повышают
					уровень и не влияют на оценки за тесты.
				</p>
				<AchievementList
					achievements={data.achievements.map((achievement) => ({
						...achievement,
						id: achievement.id as AchievementId,
						earned: achievement.earnedAt !== null,
						status: achievement.earnedAt
							? `Получено: ${formatActivity(achievement.earnedAt)}`
							: "Ещё не получено",
					}))}
				/>
			</Card>
		</section>
	);
}

/** «Уровень 2», the points left to the next one and the amber bar. Shared with the landing demo. */
export function LevelBar({
	level,
	levelProgress,
	avatar,
}: {
	level: number;
	levelProgress: number;
	/** Shown to the left of the level, e.g. the course mascot. */
	avatar?: ReactNode;
}) {
	const next = level + 1;
	return (
		<div>
			<div className="flex items-center gap-4">
				{avatar}
				<div>
					<p className="font-display text-[1.375rem] leading-[1.2] font-bold tracking-[-0.01em]">
						Уровень {level}
					</p>
					<p className="mt-0.5">
						{levelProgress} из {GAME_RULES.pointsPerLevel}{" "}
						{plural(GAME_RULES.pointsPerLevel, ["балла", "баллов", "баллов"])} до уровня {next}
					</p>
				</div>
			</div>
			<progress
				className="mt-4 block h-6 w-full appearance-none overflow-hidden rounded-full border-3 border-ink bg-paper [&::-moz-progress-bar]:bg-amber [&::-webkit-progress-bar]:bg-paper [&::-webkit-progress-value]:bg-amber [&::-webkit-progress-value]:transition-[width] [&::-webkit-progress-value]:duration-700"
				max={GAME_RULES.pointsPerLevel}
				value={levelProgress}
				aria-label={`Баллы до уровня ${next}`}
			>
				{levelProgress} из {GAME_RULES.pointsPerLevel}
			</progress>
		</div>
	);
}

export interface AchievementView {
	id: AchievementId;
	title: string;
	description: string;
	earned: boolean;
	/** The line under the description; «Получено» / «Ещё не получено» by default. */
	status?: string;
}

/** Achievements as sticker badges: amber when earned, dashed outline until then. */
export function AchievementList({ achievements }: { achievements: AchievementView[] }) {
	return (
		<ul className="grid grid-cols-[repeat(auto-fit,minmax(14.5rem,1fr))] gap-x-6 gap-y-4">
			{achievements.map((achievement) => (
				<li key={achievement.id} className="flex items-center gap-3.5">
					<AchievementBadge id={achievement.id} earned={achievement.earned} />
					<div>
						<h3 className="font-display text-[0.9375rem] leading-[1.3] font-semibold">
							{achievement.title}
						</h3>
						<p className="mt-0.5 text-[0.9375rem] leading-[1.35] text-muted">
							{achievement.description}
						</p>
						<p
							className={cx(
								"text-[0.9375rem]",
								achievement.earned ? "font-semibold text-success" : "text-muted",
							)}
						>
							{achievement.status ?? (achievement.earned ? "Получено" : "Ещё не получено")}
						</p>
					</div>
				</li>
			))}
		</ul>
	);
}

/** Badge shapes and icons from the design (docs/design/variant-4.html). */
const BADGES: Record<AchievementId, { shape: ReactNode; icon: ReactNode }> = {
	first_test: {
		shape: <circle cx="28" cy="28" r="23" />,
		icon: <path d="M18 29l7 7 13-14" fill="none" strokeWidth="4.5" />,
	},
	flawless: {
		shape: <polygon points="28,3 53,28 28,53 3,28" />,
		icon: (
			<polygon
				points="28,17 30.7,24.3 38.5,24.6 32.4,29.4 34.5,36.9 28,32.6 21.5,36.9 23.6,29.4 17.5,24.6 25.3,24.3"
				strokeWidth="1.5"
			/>
		),
	},
	first_module: {
		shape: <polygon points="28,3 50,15.5 50,40.5 28,53 6,40.5 6,15.5" />,
		icon: <path d="M24 22l5-4v20M24 38h10" fill="none" strokeWidth="4" />,
	},
	course_completed: {
		shape: <path d="M7 6h42v24c0 12-10 19-21 23C17 49 7 42 7 30z" />,
		icon: <path d="M22 17v23M22 18l14 5-14 6z" strokeWidth="3.5" />,
	},
};

export function AchievementBadge({
	id,
	earned,
	small = false,
}: {
	id: AchievementId;
	earned: boolean;
	small?: boolean;
}) {
	const { shape, icon } = BADGES[id];
	return (
		<svg
			viewBox="0 0 56 56"
			aria-hidden
			className={cx(
				"shrink-0 overflow-visible",
				small ? "size-10" : "size-13",
				earned && "drop-shadow-[3px_3px_0_var(--color-ink)]",
			)}
		>
			<g
				className={cx("stroke-ink", earned ? "fill-amber" : "fill-surface")}
				strokeWidth="3"
				strokeLinejoin="round"
				strokeDasharray={earned ? undefined : "5 5"}
			>
				{shape}
			</g>
			<g
				className={cx("fill-ink stroke-ink", !earned && "opacity-40")}
				strokeLinecap="round"
				strokeLinejoin="round"
			>
				{icon}
			</g>
		</svg>
	);
}
