import { expect, type Page, test } from "@playwright/test";

async function signIn(page: Page, login: string, password: string) {
	await page.goto("/");
	await expect(page).toHaveURL(/\/login$/);
	await page.getByLabel("Логин").fill(login);
	await page.getByLabel("Пароль").fill(password);
	await page.getByRole("button", { name: "Войти" }).click();
}

async function signOut(page: Page) {
	await page.getByRole("button", { name: "Выйти" }).click();
	await expect(page).toHaveURL(/\/login$/);
}

test("student signs in, sees only the assigned course and its outline", async ({ page }) => {
	await signIn(page, "student1", "student123");
	await expect(page).toHaveURL(/\/student$/);
	await expect(page.getByRole("heading", { name: "Мои курсы" })).toBeVisible();
	await expect(page.getByText("Петров Алексей")).toBeVisible();
	await expect(page.getByText("Черновик курса")).toHaveCount(0);

	await page
		.getByRole("main")
		.getByRole("link", { name: /Введение в программирование/ })
		.click();
	await expect(
		page.getByRole("heading", { name: "Модуль 1. Как устроен компьютер" }),
	).toBeVisible();
	await expect(
		page.getByRole("listitem").filter({ hasText: "Тест: системы счисления" }),
	).toBeVisible();

	// The UI gate sends a student away from another role's cabinet.
	await page.goto("/admin");
	await expect(page).toHaveURL(/\/student$/);
	await signOut(page);
});

test("teacher signs in and sees their group", async ({ page }) => {
	await signIn(page, "teacher", "teacher123");
	await expect(page).toHaveURL(/\/teacher$/);
	await expect(page.getByRole("heading", { name: "Мои группы" })).toBeVisible();
	await expect(page.getByRole("cell", { name: "ИВТ-101" })).toBeVisible();
	await signOut(page);
});

test("admin signs in and sees the system overview", async ({ page }) => {
	await signIn(page, "admin", "admin123");
	await expect(page).toHaveURL(/\/admin$/);
	await expect(page.getByRole("heading", { name: "Администрирование" })).toBeVisible();
	await expect(page.getByRole("cell", { name: "Черновик курса" })).toBeVisible();
	await signOut(page);
});

test("wrong password shows an error and stays on the login page", async ({ page }) => {
	await signIn(page, "admin", "wrong-password");
	await expect(page.getByRole("alert")).toHaveText("Неверный логин или пароль");
	await expect(page).toHaveURL(/\/login$/);
});

test("signed-out visitors log in and return to the page they asked for", async ({ page }) => {
	await page.goto("/student/courses/crs_intro");
	await expect(page).toHaveURL(/\/login\?redirect=/);
	await page.getByLabel("Логин").fill("student2");
	await page.getByLabel("Пароль").fill("student123");
	await page.getByRole("button", { name: "Войти" }).click();
	await expect(page).toHaveURL(/\/student\/courses\/crs_intro$/);
	await expect(
		page.getByRole("heading", { name: "Модуль 1. Как устроен компьютер" }),
	).toBeVisible();
});

test("a course the student may not see shows «не найден»", async ({ page }) => {
	await signIn(page, "student1", "student123");
	await expect(page).toHaveURL(/\/student$/);
	await page.goto("/student/courses/crs_draft");
	await expect(page.getByRole("heading", { name: "Курс не найден" })).toBeVisible();
	await signOut(page);
});
