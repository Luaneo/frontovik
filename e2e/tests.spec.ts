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

async function addQuestion(page: Page, prompt: string, options: string[], correct: number) {
	await page.getByLabel("Текст вопроса").fill(prompt);
	for (const [index, text] of options.entries()) {
		if (index >= 2) await page.getByRole("button", { name: "Добавить вариант" }).click();
		await page.getByRole("textbox", { name: `Вариант ${index + 1}`, exact: true }).fill(text);
	}
	await page.getByRole("radio", { name: `Вариант ${correct + 1} — правильный` }).check();
	await page.getByRole("button", { name: "Добавить вопрос" }).click();
}

test("teacher builds a timed single-choice test; the student passes it and sees the review", async ({
	page,
}) => {
	// Its own course, so the seed data other specs rely on stays untouched.
	const stamp = Date.now().toString(36);
	const courseTitle = `Курс тестов e2e ${stamp}`;
	const testTitle = `Тест e2e ${stamp}`;

	await signIn(page, "teacher", "teacher123");
	await page.getByLabel("Название курса").fill(courseTitle);
	await page.getByRole("button", { name: "Создать курс" }).click();
	await expect(page.getByRole("heading", { level: 1, name: courseTitle })).toBeVisible();
	await page.getByLabel("ИВТ-101").check();
	await page.getByRole("button", { name: "Сохранить группы" }).click();
	await page.getByLabel("Новый модуль").fill("Модуль e2e");
	await page.getByRole("button", { name: "Добавить модуль" }).click();
	await expect(page.getByRole("heading", { name: "Модуль 1. Модуль e2e" })).toBeVisible();

	// The question bank: two single-choice questions.
	await page.getByRole("link", { name: "Банк вопросов" }).click();
	await expect(page.getByRole("heading", { level: 1, name: "Банк вопросов" })).toBeVisible();
	await addQuestion(page, "Сколько бит в одном байте?", ["4", "8"], 1);
	await expect(page.getByRole("heading", { name: "Вопросы (1)" })).toBeVisible();
	await addQuestion(
		page,
		"Что выполняет команды программы?",
		["Монитор", "Процессор", "Клавиатура"],
		1,
	);
	await expect(page.getByRole("heading", { name: "Вопросы (2)" })).toBeVisible();

	// The test: both questions, the second one first and worth 2 points.
	await page.getByRole("link", { name: /К курсу/ }).click();
	await page.getByLabel("Новый материал или тест").fill(testTitle);
	await page.getByRole("button", { name: "Добавить тест" }).click();
	await expect(page.getByLabel("Название теста")).toHaveValue(testTitle);
	await expect(page.getByLabel(/Проходной балл/)).toHaveValue("60");
	await page.getByRole("button", { name: /^Добавить в тест: Сколько бит/ }).click();
	await page.getByRole("button", { name: /^Добавить в тест: Что выполняет/ }).click();
	await page.getByLabel("Баллы за вопрос 2").fill("2");
	await page.getByRole("button", { name: "Поднять вопрос 2" }).click();
	await expect(page.getByText("2 вопроса, максимум 3 балла")).toBeVisible();
	// One timed attempt, with the detailed review.
	await page.getByLabel("Время на попытку, мин").fill("15");
	await page.getByLabel("Попыток").fill("1");
	await page.getByLabel(/подробный разбор/).check();
	await page.getByLabel(/^Опубликован/).check();
	await page.getByRole("button", { name: "Сохранить", exact: true }).click();
	await expect(page.getByText("✓ Сохранено")).toBeVisible();
	await signOut(page);

	// The student takes it.
	await signIn(page, "student1", "student123");
	await page.getByRole("main").getByRole("link", { name: courseTitle }).click();
	const outlineRow = page.getByRole("listitem").filter({ hasText: testTitle });
	await expect(outlineRow).toContainText("Не пройден");
	await outlineRow.getByRole("link", { name: testTitle }).click();
	await expect(page.getByRole("heading", { level: 1, name: testTitle })).toBeVisible();
	await expect(page.getByText("Время на попытку: 15 минут")).toBeVisible();
	await expect(page.getByText("Попыток использовано: 0 из 1")).toBeVisible();
	await page.getByRole("button", { name: "Начать тест" }).click();

	const quiz = page.getByRole("form", { name: "Прохождение теста" });
	await expect(quiz.getByText("Вопрос 1 из 2")).toBeVisible();
	await expect(page.getByRole("timer", { name: "Осталось времени" })).toHaveText(/^1[45]:\d\d$/);
	await expect(quiz.getByRole("radiogroup")).toHaveAccessibleName(/Что выполняет команды/);
	await quiz.getByRole("radio", { name: "Процессор" }).check();
	// The draft survives a reload.
	await page.reload();
	await expect(quiz.getByRole("radio", { name: "Процессор" })).toBeChecked();
	await expect(quiz.getByRole("button", { name: "Вопрос 1, есть ответ" })).toBeVisible();
	await quiz.getByRole("button", { name: "Дальше" }).click();
	await expect(quiz.getByText("Вопрос 2 из 2")).toBeVisible();
	await expect(quiz.getByText(/Без ответа вопрос 2/)).toBeVisible();
	await quiz.getByRole("radio", { name: "8" }).check();
	await quiz.getByRole("button", { name: "Отправить на проверку" }).click();

	const result = page.getByRole("region", { name: "Проверено" });
	await expect(result).toBeVisible();
	await expect(result.getByText("Тест пройден")).toBeVisible();
	await expect(result.getByText("3 из 3", { exact: true })).toBeVisible();
	await expect(result.getByText("2 из 2", { exact: true })).toBeVisible();
	await expect(result.getByText("Ваш ответ: Процессор")).toBeVisible();
	await expect(result.getByText("Правильный ответ: Процессор")).toBeVisible();

	await result.getByRole("link", { name: "К плану курса" }).click();
	await expect(outlineRow).toContainText("✓ Пройден");
	// The only attempt is used up.
	await outlineRow.getByRole("link", { name: testTitle }).click();
	await expect(page.getByText("Попытки закончились.")).toBeVisible();
	await expect(page.getByRole("button", { name: "Пройти ещё раз" })).toHaveCount(0);
	await signOut(page);
});

test("multiple choice, text and matching questions go through the whole loop", async ({ page }) => {
	const stamp = Date.now().toString(36);
	const courseTitle = `Курс типов e2e ${stamp}`;
	const testTitle = `Смешанный тест ${stamp}`;

	await signIn(page, "teacher", "teacher123");
	await page.getByLabel("Название курса").fill(courseTitle);
	await page.getByRole("button", { name: "Создать курс" }).click();
	await expect(page.getByRole("heading", { level: 1, name: courseTitle })).toBeVisible();
	await page.getByLabel("ИВТ-101").check();
	await page.getByRole("button", { name: "Сохранить группы" }).click();
	await page.getByLabel("Новый модуль").fill("Модуль e2e");
	await page.getByRole("button", { name: "Добавить модуль" }).click();
	await expect(page.getByRole("heading", { name: "Модуль 1. Модуль e2e" })).toBeVisible();
	await page.getByRole("link", { name: "Банк вопросов" }).click();

	const field = (name: string) => page.getByRole("textbox", { name, exact: true });

	// Multiple choice: two of three correct.
	await page.getByLabel("Тип вопроса").selectOption("Несколько правильных ответов");
	await page.getByLabel("Текст вопроса").fill("Выберите устройства ввода.");
	await field("Вариант 1").fill("Клавиатура");
	await field("Вариант 2").fill("Принтер");
	await page.getByRole("button", { name: "Добавить вариант" }).click();
	await field("Вариант 3").fill("Мышь");
	await page.getByRole("checkbox", { name: "Вариант 1 — правильный" }).check();
	await page.getByRole("checkbox", { name: "Вариант 3 — правильный" }).check();
	await page.getByRole("button", { name: "Добавить вопрос" }).click();
	await expect(page.getByRole("heading", { name: "Вопросы (1)" })).toBeVisible();

	// Text answer with two accepted forms.
	await page.getByLabel("Тип вопроса").selectOption("Ответ текстом");
	await page.getByLabel("Текст вопроса").fill("Что управляет ресурсами компьютера?");
	await field("Правильный ответ 1").fill("операционная система");
	await page.getByRole("button", { name: "Добавить форму ответа" }).click();
	await field("Правильный ответ 2").fill("ОС");
	await page.getByRole("button", { name: "Добавить вопрос" }).click();
	await expect(page.getByRole("heading", { name: "Вопросы (2)" })).toBeVisible();

	// Matching: two pairs and a distractor.
	await page.getByLabel("Тип вопроса").selectOption("Сопоставление");
	await page.getByLabel("Текст вопроса").fill("Соотнесите устройство и его роль.");
	await field("Слева 1").fill("Процессор");
	await field("Справа 1").fill("Выполняет команды");
	await field("Слева 2").fill("Монитор");
	await field("Справа 2").fill("Показывает изображение");
	await page.getByRole("button", { name: "Добавить лишний вариант" }).click();
	await field("Лишний вариант 1").fill("Печатает на бумаге");
	await page.getByRole("button", { name: "Добавить вопрос" }).click();
	await expect(page.getByRole("heading", { name: "Вопросы (3)" })).toBeVisible();
	await expect(page.getByText("Принимаются: «операционная система», «ОС»")).toBeVisible();

	await page.getByRole("link", { name: /К курсу/ }).click();
	await page.getByLabel("Новый материал или тест").fill(testTitle);
	await page.getByRole("button", { name: "Добавить тест" }).click();
	await expect(page.getByLabel("Название теста")).toHaveValue(testTitle);
	await page.getByRole("button", { name: /^Добавить в тест: Выберите устройства/ }).click();
	await page.getByRole("button", { name: /^Добавить в тест: Что управляет/ }).click();
	await page.getByRole("button", { name: /^Добавить в тест: Соотнесите/ }).click();
	await page.getByLabel("Баллы за вопрос 3").fill("2");
	await page.getByLabel(/^Опубликован/).check();
	await page.getByRole("button", { name: "Сохранить", exact: true }).click();
	await expect(page.getByText("✓ Сохранено")).toBeVisible();
	await signOut(page);

	await signIn(page, "student1", "student123");
	await page.getByRole("main").getByRole("link", { name: courseTitle }).click();
	await page.getByRole("link", { name: testTitle }).click();
	await page.getByRole("button", { name: "Начать тест" }).click();

	const quiz = page.getByRole("form", { name: "Прохождение теста" });
	await quiz.getByRole("checkbox", { name: "Клавиатура" }).check();
	await quiz.getByRole("checkbox", { name: "Мышь" }).check();
	await quiz.getByRole("button", { name: "Дальше" }).click();
	await quiz.getByLabel("Ваш ответ").fill("  ос ");
	await quiz.getByRole("button", { name: "Дальше" }).click();
	await expect(quiz.getByRole("group", { name: /Соотнесите/ })).toBeVisible();
	await quiz
		.getByRole("combobox", { name: "Процессор" })
		.selectOption({ label: "Выполняет команды" });
	await quiz
		.getByRole("combobox", { name: "Монитор" })
		.selectOption({ label: "Печатает на бумаге" });
	await quiz.getByRole("button", { name: "Отправить на проверку" }).click();

	// 1 + 1 + half of 2 = 3 of 4.
	const result = page.getByRole("region", { name: "Проверено" });
	await expect(result.getByText("3 из 4", { exact: true })).toBeVisible();
	await expect(result.getByText("2 из 3", { exact: true })).toBeVisible();
	await expect(result.getByText("Тест пройден")).toBeVisible();
	await expect(result.getByText("Ваш ответ: Клавиатура; Мышь")).toBeVisible();
	await expect(result.getByText("Ваш ответ: «ос»")).toBeVisible();
	await expect(result.getByText("Монитор → Печатает на бумаге")).toBeVisible();
	await signOut(page);
});
