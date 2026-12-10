import { expect, test } from "@playwright/test";
test("admin creates group and imports a student after preview", async ({ page }) => {
	const suffix = Date.now().toString();
	const groupName = `CSV группа ${suffix}`,
		login = `csv_e2e_${suffix}`;
	await page.goto("/login");
	await page.getByLabel("Логин").fill("admin");
	await page.getByLabel("Пароль").fill("admin123");
	await page.getByRole("button", { name: "Войти", exact: true }).click();
	await page.getByRole("link", { name: "Пользователи и группы" }).click();
	await page.getByRole("button", { name: "Создать группу", exact: true }).click();
	await page.getByLabel("Название группы").fill(groupName);
	await page.getByRole("button", { name: "Сохранить группу" }).click();
	await expect(page.getByRole("cell", { name: groupName, exact: true })).toBeVisible();
	await page.getByLabel("Группа для импорта").selectOption({ label: groupName });
	await page.getByLabel("Файл CSV").setInputFiles({
		name: "students.csv",
		mimeType: "text/csv",
		buffer: Buffer.from(`\uFEFFlogin;fullName\n${login};Тестовый Студент`),
	});
	await page.getByRole("button", { name: "Предпросмотр импорта" }).click();
	await expect(page.getByRole("cell", { name: "Готово", exact: true })).toBeVisible();
	await page.getByRole("button", { name: "Подтвердить создание аккаунтов" }).click();
	await expect(page.getByRole("status")).toHaveText("Создано аккаунтов: 1");
	const download = page.waitForEvent("download");
	await page.getByRole("button", { name: "Скачать пароли (один раз)" }).click();
	expect((await download).suggestedFilename()).toBe("student-passwords.csv");
	await expect(page.getByRole("button", { name: "Пароли скачаны" })).toBeDisabled();
});
