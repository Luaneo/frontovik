import { expect, test } from "@playwright/test";
import { signIn, signOut } from "./helpers.ts";

// Programs are "run" by the fake runner here (JUDGE_MODE=fake in playwright.config.ts): a marker
// in the source picks the behaviour, `#sum` adds the numbers of the input, `#echo` repeats it.
test("teacher writes a programming task and checks its tests; the student runs the examples and submits", async ({
	page,
}) => {
	test.slow(); // two sign-ins and three screens of forms
	// Its own course, so the seed data other specs rely on stays untouched.
	const stamp = Date.now().toString(36);
	const courseTitle = `Курс с программами e2e ${stamp}`;
	const testTitle = `Задачи e2e ${stamp}`;

	await signIn(page, "teacher", "teacher123");
	await page.getByLabel("Название курса").fill(courseTitle);
	await page.getByRole("button", { name: "Создать курс" }).click();
	await expect(page.getByRole("heading", { level: 1, name: courseTitle })).toBeVisible();
	await page.getByLabel("ИВТ-101").check();
	await page.getByRole("button", { name: "Сохранить группы" }).click();
	await page.getByLabel("Новый модуль").fill("Модуль e2e");
	await page.getByRole("button", { name: "Добавить модуль" }).click();
	await expect(page.getByRole("heading", { name: "Модуль 1. Модуль e2e" })).toBeVisible();

	// The task: Python and C++ only, one example and one hidden test.
	await page.getByRole("link", { name: "Банк вопросов" }).click();
	await page.getByLabel("Тип вопроса").selectOption("Программа");
	await page
		.getByLabel("Текст вопроса")
		.fill("Даны два целых числа через пробел. Выведите их сумму.");
	const languages = page.getByRole("group", { name: "Разрешённые языки" });
	for (const language of [
		"C",
		"JavaScript (Node.js)",
		"Java",
		"Go",
		"Rust",
		"Pascal (Free Pascal)",
	]) {
		await languages.getByRole("checkbox", { name: language, exact: true }).uncheck();
	}
	await page.getByRole("textbox", { name: "Ввод теста 1", exact: true }).fill("2 3");
	await page.getByRole("textbox", { name: "Вывод теста 1", exact: true }).fill("5");
	await expect(page.getByLabel(/^Тест 1 — пример/)).toBeChecked();
	await page.getByRole("button", { name: "Добавить тест" }).click();
	await page.getByRole("textbox", { name: "Ввод теста 2", exact: true }).fill("-7 10");
	await page.getByRole("textbox", { name: "Вывод теста 2", exact: true }).fill("4");
	await expect(page.getByLabel(/^Тест 2 — пример/)).not.toBeChecked();

	// The reference solution finds the mistake in test 2 before students do.
	await page.getByText("Проверить тесты эталонным решением").click();
	await page.getByRole("combobox", { name: "Язык решения" }).selectOption("Python 3");
	await page
		.getByRole("textbox", { name: "Эталонное решение" })
		.fill("a, b = map(int, input().split())\nprint(a + b)  # #sum");
	await page.getByRole("button", { name: "Проверить на всех тестах" }).click();
	const reference = page.getByRole("region", { name: "Эталонное решение" });
	await expect(reference).toContainText("пройдено 1 из 2");
	await expect(reference.getByRole("listitem").nth(1)).toContainText("Неправильный ответ");
	await page.getByRole("textbox", { name: "Вывод теста 2", exact: true }).fill("3");
	await page.getByRole("button", { name: "Проверить на всех тестах" }).click();
	await expect(reference).toContainText("пройдено 2 из 2");
	await page.getByRole("button", { name: "Добавить вопрос" }).click();
	await expect(page.getByRole("heading", { name: "Вопросы (1)" })).toBeVisible();
	await expect(page.getByText("Языки: C++, Python 3")).toBeVisible();

	// A test with this one task, with the detailed review.
	await page.getByRole("link", { name: /К курсу/ }).click();
	await page.getByLabel("Новый материал или тест").fill(testTitle);
	await page.getByRole("button", { name: "Добавить тест" }).click();
	await expect(page.getByLabel("Название теста")).toHaveValue(testTitle);
	await page.getByRole("button", { name: /^Добавить в тест: Даны два целых/ }).click();
	await page.getByLabel("Баллы за вопрос 1").fill("10");
	await page.getByLabel(/подробный разбор/).check();
	await page.getByLabel(/^Опубликован/).check();
	await page.getByRole("button", { name: "Сохранить", exact: true }).click();
	await expect(page.getByText("✓ Сохранено")).toBeVisible();
	await signOut(page);

	// The student sees the example, not the hidden test.
	await signIn(page, "student1", "student123");
	await page.getByRole("main").getByRole("link", { name: courseTitle }).click();
	await page.getByRole("link", { name: testTitle }).click();
	await page.getByRole("button", { name: "Начать тест" }).click();
	const quiz = page.getByRole("form", { name: "Прохождение теста" });
	await expect(quiz.getByText("Пример 1: ввод")).toBeVisible();
	await expect(quiz.getByText("её проверят на 1 скрытом тесте")).toBeVisible();
	await expect(quiz.getByText("-7 10")).toHaveCount(0);
	await expect(
		quiz.getByRole("combobox", { name: "Язык", exact: true }).getByRole("option"),
	).toHaveText(["C++", "Python 3"]);

	// A wrong program first: the trial run shows what it printed, and costs nothing.
	await quiz.getByRole("combobox", { name: "Язык", exact: true }).selectOption("Python 3");
	await quiz.getByRole("textbox", { name: "Код программы" }).fill("print(input())  # #echo");
	await quiz.getByRole("button", { name: "Запустить на примерах" }).click();
	const trial = quiz.getByRole("region", { name: "Запуск на примерах" });
	await expect(trial).toContainText("пройдено 0 из 1");
	await expect(trial).toContainText("Неправильный ответ");
	await expect(trial).toContainText("Вывод программы");
	await quiz
		.getByLabel("Код программы")
		.fill("a, b = map(int, input().split())\nprint(a + b)  # #sum");
	await quiz.getByRole("button", { name: "Запустить на примерах" }).click();
	await expect(trial).toContainText("пройдено 1 из 1");

	// The draft survives a reload, then the program is graded on every test.
	await page.reload();
	await expect(quiz.getByRole("textbox", { name: "Код программы" })).toHaveValue(/#sum/);
	await quiz.getByRole("button", { name: "Отправить на проверку" }).click();
	const result = page.getByRole("region", { name: "Проверено" });
	await expect(result.getByText("Тест пройден")).toBeVisible();
	await expect(result.getByText("10 из 10", { exact: true })).toBeVisible();
	const verdicts = page.getByRole("list", { name: "Результаты тестов" }).getByRole("listitem");
	await expect(verdicts).toHaveText([/Пример 1: Принято/, /Скрытый тест 2: Принято/]);
	// Even the detailed review keeps the hidden test's data on the server.
	await expect(page.getByText("-7 10")).toHaveCount(0);
});
