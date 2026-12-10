import { expect, type Page, test } from "@playwright/test";
import { signIn, signOut } from "./helpers.ts";

// The readiness scenario from the spec (ticket #11), with no developer steps in between: the
// admin creates the accounts and a group, the teacher builds a course with a test, the student
// studies and passes, and every role then sees the saved results. Everything is new per run, so
// the seed data other specs rely on stays untouched.

const PASSWORD = "scenario-pass-1";

async function createUser(page: Page, login: string, fullName: string, role: string) {
	await page.getByRole("button", { name: "Создать пользователя" }).click();
	await page.getByLabel("Логин").fill(login);
	await page.getByLabel("ФИО").fill(fullName);
	await page.getByRole("combobox", { name: /^Роль/ }).selectOption(role);
	await page.getByLabel("Пароль", { exact: true }).fill(PASSWORD);
	await page.getByRole("button", { name: "Сохранить пользователя" }).click();
	await expect(page.getByRole("cell", { name: login, exact: true })).toBeVisible();
}

test("readiness scenario: admin → teacher → student → results, progress, points and statistics", async ({
	page,
}) => {
	test.slow();
	const stamp = Date.now().toString(36);
	const teacher = { login: `scn_teacher_${stamp}`, name: `Сценарий Преподаватель ${stamp}` };
	const student = { login: `scn_student_${stamp}`, name: `Сценарий Студент ${stamp}` };
	const groupName = `Группа сценария ${stamp}`;
	const courseTitle = `Курс сценария ${stamp}`;
	const materialTitle = `Что такое алгоритм ${stamp}`;
	const testTitle = `Тест сценария ${stamp}`;

	// 1. Admin: a teacher and a student account, a group with both of them.
	await signIn(page, "admin", "admin123");
	await page.getByRole("link", { name: "Пользователи и группы" }).click();
	await createUser(page, teacher.login, teacher.name, "teacher");
	await createUser(page, student.login, student.name, "student");
	await page.getByRole("button", { name: "Создать группу", exact: true }).click();
	await page.getByLabel("Название группы").fill(groupName);
	await page.getByRole("button", { name: "Сохранить группу" }).click();
	await expect(page.getByRole("cell", { name: groupName, exact: true })).toBeVisible();
	await page.getByRole("button", { name: `Настроить ${groupName}` }).click();
	await page.getByRole("checkbox", { name: student.name }).check();
	await page.getByRole("checkbox", { name: teacher.name }).check();
	await page.getByRole("button", { name: "Сохранить группу" }).click();
	const groupRow = page
		.getByRole("row")
		.filter({ has: page.getByRole("cell", { name: groupName, exact: true }) });
	await expect(groupRow.getByRole("cell").nth(1)).toHaveText("1");
	await signOut(page);

	// 2. Teacher: sees the group, creates a course for it with a material and a test.
	await signIn(page, teacher.login, PASSWORD);
	await expect(page.getByRole("cell", { name: groupName, exact: true })).toBeVisible();
	await page.getByLabel("Название курса").fill(courseTitle);
	await page.getByRole("button", { name: "Создать курс" }).click();
	await expect(page.getByRole("heading", { level: 1, name: courseTitle })).toBeVisible();
	await page.getByLabel(groupName).check();
	await page.getByRole("button", { name: "Сохранить группы" }).click();
	await page.getByLabel("Новый модуль").fill("Алгоритмы");
	await page.getByRole("button", { name: "Добавить модуль" }).click();
	await expect(page.getByRole("heading", { name: "Модуль 1. Алгоритмы" })).toBeVisible();

	await page.getByLabel("Новый материал или тест").fill(materialTitle);
	await page.getByRole("button", { name: "Добавить материал" }).click();
	await expect(page.getByLabel("Название материала")).toHaveValue(materialTitle);
	await page
		.getByLabel("Текст (Markdown)")
		.fill("**Алгоритм** — конечная последовательность шагов, которая решает задачу.");
	await page.getByLabel(/^Опубликован/).check();
	await page.getByRole("button", { name: "Сохранить", exact: true }).click();
	await expect(page.getByText("✓ Сохранено")).toBeVisible();

	await page.getByRole("link", { name: /К курсу/ }).click();
	await page.getByRole("link", { name: "Банк вопросов" }).click();
	await page
		.getByLabel("Текст вопроса")
		.fill("Какое свойство алгоритма требует конечного числа шагов?");
	await page.getByRole("textbox", { name: "Вариант 1", exact: true }).fill("Массовость");
	await page.getByRole("textbox", { name: "Вариант 2", exact: true }).fill("Конечность");
	await page.getByRole("radio", { name: "Вариант 2 — правильный" }).check();
	await page.getByRole("button", { name: "Добавить вопрос" }).click();
	await expect(page.getByRole("heading", { name: "Вопросы (1)" })).toBeVisible();
	await page.getByLabel("Тип вопроса").selectOption("Ответ текстом");
	await page.getByLabel("Текст вопроса").fill("Как называется графическая запись алгоритма?");
	await page.getByRole("textbox", { name: "Правильный ответ 1", exact: true }).fill("блок-схема");
	await page.getByRole("button", { name: "Добавить вопрос" }).click();
	await expect(page.getByRole("heading", { name: "Вопросы (2)" })).toBeVisible();

	await page.getByRole("link", { name: /К курсу/ }).click();
	await page.getByLabel("Новый материал или тест").fill(testTitle);
	await page.getByRole("button", { name: "Добавить тест" }).click();
	await expect(page.getByLabel("Название теста")).toHaveValue(testTitle);
	await page.getByRole("button", { name: /^Добавить в тест: Какое свойство/ }).click();
	await page.getByRole("button", { name: /^Добавить в тест: Как называется/ }).click();
	await page.getByLabel(/^Опубликован/).check();
	await page.getByRole("button", { name: "Сохранить", exact: true }).click();
	await expect(page.getByText("✓ Сохранено")).toBeVisible();
	await signOut(page);

	// 3. Student: starts at zero, studies the material, passes the test.
	await signIn(page, student.login, PASSWORD);
	await expect(page.getByText("Уровень 1", { exact: true })).toBeVisible();
	await page.getByRole("main").getByRole("link", { name: courseTitle }).click();
	const progress = page.getByRole("progressbar", { name: "Прогресс курса" });
	await expect(progress).toHaveJSProperty("value", 0);
	await page.getByRole("link", { name: materialTitle }).click();
	// The text fits on the screen, so opening it marks it studied.
	await expect(page.getByText("✓ Просмотрено")).toBeVisible();
	await page.getByRole("link", { name: "К плану курса" }).click();
	await expect(progress).toHaveJSProperty("value", 50);

	await page.getByRole("link", { name: testTitle }).click();
	await page.getByRole("button", { name: "Начать тест" }).click();
	const quiz = page.getByRole("form", { name: "Прохождение теста" });
	await quiz.getByRole("radio", { name: "Конечность" }).check();
	await quiz.getByRole("button", { name: "Дальше" }).click();
	await quiz.getByLabel("Ваш ответ").fill("Блок-схема");
	await quiz.getByRole("button", { name: "Отправить на проверку" }).click();
	const result = page.getByRole("region", { name: "Проверено" });
	await expect(result.getByText("Тест пройден")).toBeVisible();
	// Points and correct answers: 2 of 2 each.
	await expect(result.getByText("2 из 2", { exact: true })).toHaveCount(2);

	// Saved: the course plan, the test history and the cabinet all reflect it.
	await result.getByRole("link", { name: "К плану курса" }).click();
	await expect(progress).toHaveJSProperty("value", 100);
	await expect(page.getByRole("region", { name: `Результаты: ${testTitle}` })).toContainText(
		"Пройден",
	);
	await page.getByRole("link", { name: "← Мои курсы" }).click();
	// 50 for the pass + 25 for the first try + 30 for the module = 105 points.
	await expect(page.getByText("Уровень 2", { exact: true })).toBeVisible();
	await expect(page.getByText("Всего 105 игровых баллов")).toBeVisible();
	for (const name of ["Первый тест", "Без ошибок", "Первый модуль", "Курс завершён"]) {
		await expect(page.getByRole("listitem").filter({ hasText: name })).toContainText("Получено:");
	}
	await signOut(page);

	// 4. Teacher: the group's results and question statistics.
	await signIn(page, teacher.login, PASSWORD);
	await page.getByRole("link", { name: `${courseTitle} — результаты` }).click();
	await expect(page.getByRole("heading", { name: `Результаты группы ${groupName}` })).toBeVisible();
	const row = page.getByRole("row", { name: new RegExp(student.name) });
	await expect(row).toContainText("100%");
	await expect(row).toContainText("2 из 2");
	await expect(row).toContainText("№1: 2/2");
	await expect(page.getByRole("row", { name: /Как называется графическая запись/ })).toContainText(
		"100%",
	);
	await signOut(page);

	// 5. Admin: the group in the system statistics.
	await signIn(page, "admin", "admin123");
	const stats = page.getByRole("region", { name: "Статистика системы" });
	const statsRow = stats
		.getByRole("row")
		.filter({ has: page.getByRole("cell", { name: groupName, exact: true }) });
	await expect(
		statsRow.getByRole("progressbar", { name: `Прогресс ${groupName}` }),
	).toHaveJSProperty("value", 100);
	await expect(statsRow.getByRole("cell").last()).toHaveText("1 / 1");
	await signOut(page);
});
