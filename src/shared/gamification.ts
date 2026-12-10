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
