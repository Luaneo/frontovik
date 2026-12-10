import { expect, test } from "@playwright/test";
import { signIn, signOut } from "./helpers.ts";

// The course from content/intro-programming, imported by scripts/db-setup.ts.
test("student opens the course «Введение в программирование»: the ПУД comes first", async ({
	page,
}) => {
	await signIn(page, "student2", "student123");
	const courses = page.getByRole("main").getByRole("link", { name: /Введение в программирование/ });
	await courses.click();
	await expect(page).toHaveURL(/\/student\/courses\/vvp$/);
	await expect(page.getByRole("heading", { name: "Модуль 1. О дисциплине" })).toBeVisible();
	await expect(page.getByRole("heading", { name: "Модуль 8. Git" })).toBeVisible();
	await expect(
		page.getByRole("listitem").filter({ hasText: "Тест: алгоритмизация" }),
	).toBeVisible();

	await page.getByRole("link", { name: /Правила учебной дисциплины \(ПУД\)/ }).click();
	await expect(
		page.getByRole("heading", { level: 1, name: "Правила учебной дисциплины (ПУД)" }),
	).toBeVisible();
	await expect(page.getByRole("heading", { name: "Система оценивания" })).toBeVisible();
	await expect(page.getByText("И = 0,5 · СР + 0,5 · ЛБ")).toBeVisible();
	await signOut(page);
});
