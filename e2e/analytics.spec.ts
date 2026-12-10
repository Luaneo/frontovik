import { expect, type Page, test } from "@playwright/test";

async function signIn(page: Page, login: string, password: string) {
	await page.goto("/login");
	await page.getByLabel("Логин").fill(login);
	await page.getByLabel("Пароль").fill(password);
	await page.getByRole("button", { name: "Войти" }).click();
}

test("student sees achievements, module completion and test history", async ({ page }) => {
	await signIn(page, "student1", "student123");
	await expect(page.getByRole("heading", { name: "Мои достижения" })).toBeVisible();
	for (const name of ["Первый тест", "Без ошибок", "Первый модуль", "Курс завершён"]) {
		await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
	}
	await page
		.getByRole("main")
		.getByRole("link", { name: /Введение в программирование/ })
		.click();
	await expect(page.getByRole("progressbar", { name: "Прогресс курса" })).toBeVisible();
	await expect(page.getByRole("heading", { name: "Результаты тестов" })).toBeVisible();
	await expect(page.getByLabel("Легенда результатов")).toContainText("50–79%");
	await expect(page.getByText("Использовано попыток:", { exact: false }).first()).toBeVisible();
});

test("teacher opens assigned group results and question statistics", async ({ page }) => {
	await signIn(page, "teacher", "teacher123");
	await page.getByRole("link", { name: "Введение в программирование — результаты" }).click();
	await expect(page.getByRole("heading", { name: "Результаты группы ИВТ-101" })).toBeVisible();
	await expect(page.getByRole("heading", { name: "Средние показатели группы" })).toBeVisible();
	await expect(
		page.getByRole("heading", { name: "Какие вопросы вызывают трудности" }),
	).toBeVisible();
	await expect(page.getByRole("cell", { name: /Петров Алексей/ })).toBeVisible();
	await page.goto("/teacher/groups/not-my-group/courses/crs_intro");
	await expect(page.getByRole("heading", { name: "Результаты не найдены" })).toBeVisible();
});

test("admin compares groups and views test and activity summaries", async ({ page }) => {
	await signIn(page, "admin", "admin123");
	await expect(page.getByRole("heading", { name: "Сравнение групп" })).toBeVisible();
	await expect(page.getByRole("heading", { name: "Сводка тестирования" })).toBeVisible();
	await expect(page.getByRole("heading", { name: "Активность по дням" })).toBeVisible();
	await expect(page.getByRole("link", { name: "Пользователи и группы" })).toBeVisible();
	await expect(page.getByRole("progressbar", { name: "Прогресс ИВТ-101" })).toBeVisible();
});

test("fixture history shows score changes and earned rewards", async ({ page }) => {
	await signIn(page, "student3", "student123");
	await page.goto("/student/courses/crs_intro");
	await expect(
		page.getByRole("img", {
			name: "Динамика результатов тестов: точные значения приведены в таблице",
		}),
	).toHaveCount(2);
	await expect(page.getByRole("cell", { name: "Не пройден", exact: true })).toHaveCount(2);
	await expect(page.getByRole("cell", { name: "Пройден", exact: true })).toHaveCount(2);
});
