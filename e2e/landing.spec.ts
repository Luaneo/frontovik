import { expect, test } from "@playwright/test";

test("a visitor plays the demo test through to the result, and it survives a reload", async ({
	page,
}) => {
	await page.setViewportSize({ width: 360, height: 800 });
	await page.goto("/");
	await expect(
		page.getByRole("heading", { level: 1, name: "Проверьте себя до первой пары" }),
	).toBeVisible();
	const hud = page.getByRole("region", { name: "Прогресс в пробном тесте" });
	await expect(hud.getByText("Уровень 1")).toBeVisible();
	await expect(hud.getByRole("progressbar", { name: "Баллы до уровня 2" })).toHaveAttribute(
		"value",
		"0",
	);

	const quiz = page.getByRole("form", { name: "Пробный тест" });
	await quiz.getByRole("radio", { name: "8" }).check();
	await quiz.getByRole("button", { name: "Дальше" }).click();
	await quiz.getByRole("checkbox", { name: "1 ИЛИ 0" }).check();
	await quiz.getByRole("checkbox", { name: "НЕ 0" }).check();
	await quiz.getByRole("button", { name: "Дальше" }).click();
	await quiz.getByLabel("Ваш ответ").fill("11");

	// Answers survive a reload.
	await page.reload();
	await expect(quiz.getByRole("button", { name: "Вопрос 3, есть ответ" })).toBeVisible();
	await quiz.getByRole("button", { name: "Вопрос 4", exact: true }).click();
	await quiz.getByRole("combobox", { name: "Процессор" }).selectOption("выполняет команды");
	await quiz
		.getByRole("combobox", { name: "Оперативная память" })
		.selectOption("хранит данные до выключения");
	// One pair wrong: 3⅔ of 4, still a pass.
	await quiz.getByRole("combobox", { name: "Накопитель" }).selectOption("выполняет команды");
	await quiz.getByRole("button", { name: "Отправить на проверку" }).click();

	const result = page.getByRole("region", { name: "Проверено" });
	await expect(result.getByText("3,67 из 4", { exact: true })).toBeVisible();
	await expect(result.getByText("+75")).toBeVisible();
	await expect(result.getByText("Достижение «Первый тест»")).toBeVisible();
	await expect(result.getByText("Достижение «Без ошибок»")).toHaveCount(0);
	await expect(result.getByText("Правильный ответ: 8")).toBeVisible();
	await expect(hud.getByRole("progressbar", { name: "Баллы до уровня 2" })).toHaveAttribute(
		"value",
		"75",
	);
	await expect(hud.getByRole("heading", { name: "Первый тест" })).toBeVisible();
	await expect(hud.getByText("Получено", { exact: true })).toHaveCount(1);

	// No sideways scrolling on a narrow phone.
	const overflow = await page
		.locator("html")
		.evaluate((html) => html.scrollWidth - html.clientWidth);
	expect(overflow).toBe(0);

	// The result survives a reload too; «Пройти ещё раз» resets answers, points and achievements.
	await page.reload();
	await expect(result).toBeVisible();
	await result.getByRole("button", { name: "Пройти ещё раз" }).click();
	await expect(quiz.getByText("Вопрос 1 из 4")).toBeVisible();
	await expect(quiz.getByRole("radio", { name: "8" })).not.toBeChecked();
	await expect(hud.getByRole("progressbar", { name: "Баллы до уровня 2" })).toHaveAttribute(
		"value",
		"0",
	);
	await expect(hud.getByText("Получено", { exact: true })).toHaveCount(0);
});

test("«Войти» leads to the login page, and signed-in users skip the landing", async ({ page }) => {
	await page.goto("/");
	await page.getByRole("banner").getByRole("link", { name: "Войти" }).click();
	await expect(page).toHaveURL(/\/login$/);
	await page.getByLabel("Логин").fill("student1");
	await page.getByLabel("Пароль").fill("student123");
	await page.getByRole("button", { name: "Войти" }).click();
	await expect(page).toHaveURL(/\/student$/);
	await page.goto("/");
	await expect(page).toHaveURL(/\/student$/);
});
