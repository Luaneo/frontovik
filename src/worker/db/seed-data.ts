/**
 * Demo data for local development, tests and the public demo deploy. Imported by the Worker test setup AND by
 * scripts/db-setup.ts under plain Node, so it must stay runtime-agnostic (no D1 or Workers APIs).
 * Every statement is INSERT OR IGNORE, so seeding is idempotent.
 */
import { hashPassword } from "../auth/password.ts";

export interface SeedStatement {
	sql: string;
	params: (string | number)[];
}

/** Demo accounts. Also seeded into production, so testers can sign in with them. */
export const DEMO_USERS = [
	{
		id: "usr_admin",
		login: "admin",
		password: "admin123",
		fullName: "Администратор Системы",
		role: "admin",
	},
	{
		id: "usr_teacher",
		login: "teacher",
		password: "teacher123",
		fullName: "Иванова Мария Петровна",
		role: "teacher",
	},
	{
		id: "usr_student1",
		login: "student1",
		password: "student123",
		fullName: "Петров Алексей",
		role: "student",
	},
	{
		id: "usr_student2",
		login: "student2",
		password: "student123",
		fullName: "Смирнова Анна",
		role: "student",
	},
] as const;

export const DEMO_IDS = {
	group: "grp_ivt101",
	assignedCourse: "crs_intro",
	unassignedCourse: "crs_draft",
} as const;

const MODULES = [
	{ id: "mod_intro_1", courseId: "crs_intro", title: "Как устроен компьютер", position: 1 },
	{ id: "mod_intro_2", courseId: "crs_intro", title: "Представление информации", position: 2 },
	{ id: "mod_draft_1", courseId: "crs_draft", title: "Черновой модуль", position: 1 },
] as const;

const ITEMS = [
	{
		id: "itm_intro_1_1",
		moduleId: "mod_intro_1",
		kind: "material",
		title: "Архитектура фон Неймана",
		position: 1,
	},
	{
		id: "itm_intro_1_2",
		moduleId: "mod_intro_1",
		kind: "test",
		title: "Тест: устройство компьютера",
		position: 2,
	},
	{
		id: "itm_intro_2_1",
		moduleId: "mod_intro_2",
		kind: "material",
		title: "Системы счисления",
		position: 1,
	},
	{
		id: "itm_intro_2_2",
		moduleId: "mod_intro_2",
		kind: "material",
		title: "Кодирование текста",
		position: 2,
	},
	{
		id: "itm_intro_2_3",
		moduleId: "mod_intro_2",
		kind: "test",
		title: "Тест: системы счисления",
		position: 3,
	},
	{
		id: "itm_draft_1_1",
		moduleId: "mod_draft_1",
		kind: "material",
		title: "Заготовка материала",
		position: 1,
	},
] as const;

/** Markdown bodies of the demo materials (ticket #3). INSERT OR IGNORE keeps teachers' edits. */
const MATERIAL_BODIES: Record<string, string> = {
	itm_intro_1_1: `Почти все современные компьютеры устроены по принципам **Джона фон Неймана** (1945).

## Основные блоки

1. **Процессор** выполняет команды одну за другой.
2. **Оперативная память** хранит и программу, и данные, с которыми она работает.
3. **Устройства ввода и вывода** связывают компьютер с внешним миром.

## Принцип хранимой программы

Программа лежит в той же памяти, что и данные. Поэтому одну программу можно загрузить
вместо другой, не меняя «железо».

\`\`\`text
выборка команды → декодирование → выполнение → следующая команда
\`\`\`

> Этот цикл процессор повторяет миллиарды раз в секунду.`,
	itm_intro_2_1: `Система счисления — способ записывать числа цифрами.

| Десятичная | Двоичная | Шестнадцатеричная |
| ---------- | -------- | ----------------- |
| 5          | 101      | 5                 |
| 10         | 1010     | A                 |
| 255        | 11111111 | FF                |

Чтобы перевести число из двоичной системы в десятичную, сложите степени двойки там, где стоят
единицы: \`1010₂ = 8 + 2 = 10\`.

\`\`\`python
print(int("1010", 2))  # 10
print(bin(10))         # 0b1010
\`\`\``,
	itm_intro_2_2: `Компьютер хранит текст как числа: каждому символу соответствует **код**.

- **ASCII** — 128 символов: латиница, цифры, знаки препинания.
- **Unicode** — больше миллиона символов, включая кириллицу и эмодзи.
- **UTF-8** — самый распространённый способ записать Unicode в байты: латиница занимает 1 байт,
  кириллица — 2.

\`\`\`python
print(ord("A"), ord("Я"))      # 65 1071
print("Я".encode("utf-8"))     # b'\\xd0\\xaf'
\`\`\``,
	itm_draft_1_1: "Черновик: текст материала ещё пишется.",
};

export async function buildSeedStatements(): Promise<SeedStatement[]> {
	const statements: SeedStatement[] = [];

	for (const user of DEMO_USERS) {
		statements.push({
			sql: "INSERT OR IGNORE INTO users (id, login, full_name, role, password_hash) VALUES (?, ?, ?, ?, ?)",
			params: [user.id, user.login, user.fullName, user.role, await hashPassword(user.password)],
		});
	}

	statements.push(
		{
			sql: "INSERT OR IGNORE INTO groups (id, name) VALUES (?, ?)",
			params: [DEMO_IDS.group, "ИВТ-101"],
		},
		{
			sql: "INSERT OR IGNORE INTO group_teachers (group_id, teacher_id) VALUES (?, ?)",
			params: [DEMO_IDS.group, "usr_teacher"],
		},
		{
			sql: "INSERT OR IGNORE INTO group_students (group_id, student_id) VALUES (?, ?)",
			params: [DEMO_IDS.group, "usr_student1"],
		},
		{
			sql: "INSERT OR IGNORE INTO group_students (group_id, student_id) VALUES (?, ?)",
			params: [DEMO_IDS.group, "usr_student2"],
		},
		{
			sql: "INSERT OR IGNORE INTO courses (id, title, description, owner_id) VALUES (?, ?, ?, ?)",
			params: [
				DEMO_IDS.assignedCourse,
				"Введение в программирование",
				"Адаптационный курс для первокурсников перед дисциплиной «Алгоритмы и алгоритмические языки».",
				"usr_teacher",
			],
		},
		{
			sql: "INSERT OR IGNORE INTO courses (id, title, description, owner_id) VALUES (?, ?, ?, ?)",
			params: [
				DEMO_IDS.unassignedCourse,
				"Черновик курса",
				"Курс ещё не назначен ни одной группе.",
				"usr_teacher",
			],
		},
		{
			sql: "INSERT OR IGNORE INTO group_courses (group_id, course_id) VALUES (?, ?)",
			params: [DEMO_IDS.group, DEMO_IDS.assignedCourse],
		},
	);

	for (const module of MODULES) {
		statements.push({
			sql: "INSERT OR IGNORE INTO modules (id, course_id, title, position) VALUES (?, ?, ?, ?)",
			params: [module.id, module.courseId, module.title, module.position],
		});
	}
	for (const item of ITEMS) {
		statements.push({
			sql: "INSERT OR IGNORE INTO items (id, module_id, kind, title, position) VALUES (?, ?, ?, ?, ?)",
			params: [item.id, item.moduleId, item.kind, item.title, item.position],
		});
	}
	for (const [itemId, body] of Object.entries(MATERIAL_BODIES)) {
		statements.push({
			sql: "INSERT OR IGNORE INTO materials (item_id, body) VALUES (?, ?)",
			params: [itemId, body],
		});
	}
	return statements;
}
