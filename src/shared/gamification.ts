export const GAME_RULES = {
	testPassed: 50,
	firstAttempt: 25,
	moduleCompleted: 30,
	pointsPerLevel: 100,
} as const;
export const ACHIEVEMENTS = [
	{ id: "first_test", title: "Первый тест", description: "Успешно пройти первый тест." },
	{ id: "flawless", title: "Без ошибок", description: "Получить максимальный балл за тест." },
	{
		id: "first_module",
		title: "Первый модуль",
		description: "Завершить все материалы и тесты одного модуля.",
	},
	{
		id: "course_completed",
		title: "Курс завершён",
		description: "Завершить все материалы и тесты курса.",
	},
] as const;

export type AchievementId = (typeof ACHIEVEMENTS)[number]["id"];

/** One attempt as far as rewards care. */
export interface RewardAttempt {
	attemptNumber: number;
	score: number;
	maxScore: number;
	passed: boolean;
}

/**
 * What one test's attempts earn. The cabinet's reward reconciliation and the landing demo both
 * use this, so the rules live in one place.
 */
export function testRewards(attempts: readonly RewardAttempt[]) {
	const passed = attempts.some((a) => a.passed);
	const firstAttempt = attempts.some((a) => a.passed && a.attemptNumber === 1);
	const flawless = attempts.some((a) => a.maxScore > 0 && a.score === a.maxScore);
	return {
		passed,
		firstAttempt,
		flawless,
		points: (passed ? GAME_RULES.testPassed : 0) + (firstAttempt ? GAME_RULES.firstAttempt : 0),
		achievements: [
			...(passed ? (["first_test"] as const) : []),
			...(flawless ? (["flawless"] as const) : []),
		] satisfies AchievementId[],
	};
}

/** Level 1 starts at 0 points; every GAME_RULES.pointsPerLevel points is the next level. */
export function levelOf(points: number) {
	const levelProgress = points % GAME_RULES.pointsPerLevel;
	return {
		level: Math.floor(points / GAME_RULES.pointsPerLevel) + 1,
		levelProgress,
		pointsToNextLevel: GAME_RULES.pointsPerLevel - levelProgress,
	};
}
