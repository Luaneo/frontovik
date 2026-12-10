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

test("teacher publishes a material; the student reads it to the end and it is marked studied", async ({
	page,
}) => {
	// Its own course, so the seed data other specs rely on stays untouched.
	const stamp = Date.now().toString(36);
	const courseTitle = `Курс e2e ${stamp}`;
	const materialTitle = `Материал e2e ${stamp}`;
	const body = [
		"# Введение",
		"<script>window.__xss = 'script'</script>",
		'<img src="x" onerror="window.__xss = \'img\'">',
		"[опасная ссылка](javascript:window.__xss='link')",
		"```python\nprint('привет')\n```",
		// Longer than the screen, so it counts only after scrolling.
		...Array.from({ length: 40 }, (_, i) => `Абзац ${i + 1}. ${"Текст материала. ".repeat(12)}`),
		"Конец материала.",
	].join("\n\n");

	await signIn(page, "teacher", "teacher123");
	await page.getByLabel("Название курса").fill(courseTitle);
	await page.getByRole("button", { name: "Создать курс" }).click();
	await expect(page.getByRole("heading", { level: 1, name: courseTitle })).toBeVisible();
	await page.getByLabel("ИВТ-101").check();
	await page.getByRole("button", { name: "Сохранить группы" }).click();
	await page.getByLabel("Новый модуль").fill("Модуль e2e");
	await page.getByRole("button", { name: "Добавить модуль" }).click();
	await page.getByLabel("Новый материал").fill(materialTitle);
	await page.getByRole("button", { name: "Добавить материал" }).click();

	await expect(page.getByLabel("Название материала")).toHaveValue(materialTitle);
	await page.getByLabel("Текст (Markdown)").fill(body);
	await page.getByLabel(/^Опубликован/).check();
	await page.getByRole("button", { name: "Сохранить", exact: true }).click();
	await expect(page.getByText("✓ Сохранено")).toBeVisible();
	await signOut(page);

	await signIn(page, "student1", "student123");
	await page.getByRole("main").getByRole("link", { name: courseTitle }).click();
	const outlineRow = page.getByRole("listitem").filter({ hasText: materialTitle });
	await expect(outlineRow).toContainText("Не просмотрено");
	await outlineRow.getByRole("link", { name: materialTitle }).click();

	const article = page.getByRole("article", { name: materialTitle });
	await expect(article.getByRole("heading", { name: "Введение" })).toBeVisible();
	await expect(article.getByText("print('привет')")).toBeVisible();
	// Teacher HTML never becomes markup, and unsafe link targets are dropped.
	await expect(article.locator("script, img[src='x']")).toHaveCount(0);
	await expect(article.getByRole("link", { name: "опасная ссылка" })).not.toHaveAttribute(
		"href",
		/javascript/i,
	);
	await expect(page.getByText("✓ Просмотрено")).toHaveCount(0);

	await article.getByText("Конец материала.").scrollIntoViewIfNeeded();
	await expect(page.getByText("✓ Просмотрено")).toBeVisible();
	expect(await page.evaluate(() => (globalThis as { __xss?: string }).__xss)).toBeUndefined();

	await page.getByRole("link", { name: "К плану курса" }).click();
	await expect(outlineRow).toContainText("✓ Просмотрено");
	await signOut(page);
});
