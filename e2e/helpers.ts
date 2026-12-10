import { expect, type Page } from "@playwright/test";

/** Signs in through the login page (the root is the public landing). */
export async function signIn(page: Page, login: string, password: string) {
	await page.goto("/login");
	await page.getByLabel("Логин").fill(login);
	await page.getByLabel("Пароль").fill(password);
	await page.getByRole("button", { name: "Войти" }).click();
}

export async function signOut(page: Page) {
	await page.getByRole("button", { name: "Выйти" }).click();
	await expect(page).toHaveURL(/\/login$/);
}
