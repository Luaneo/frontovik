# frontovik

Веб-приложение для адаптационного курса «Введение в программирование» с теорией, тестами,
прогрессом, статистикой и геймификацией. В нём три роли: студент, преподаватель и администратор.

Стек: Cloudflare Workers + D1, Hono 5, React 19 (с React Compiler) + TanStack Router/Query,
Tailwind CSS 4. Подробности, соглашения и правила для агентов
описаны в [AGENTS.md](AGENTS.md). Тикеты лежат в `.scratch/intro-programming-lms/issues/`.

## Быстрый старт

Нужны Node 26 (через nvm) и pnpm 12. Corepack в Node 26 больше не входит, поэтому pnpm ставим
через npm.

```sh
nvm install && nvm use
npm install -g pnpm@12      # проверьте, что `pnpm -v` показывает 12.x
pnpm install
pnpm dev            # http://localhost:5173
```

`pnpm dev` сам применяет миграции к локальной базе и заполняет её демо-данными.

| Роль          | Логин      | Пароль       |
| ------------- | ---------- | ------------ |
| Администратор | `admin`    | `admin123`   |
| Преподаватель | `teacher`  | `teacher123` |
| Студент       | `student1` | `student123` |
| Студент       | `student2` | `student123` |

## Проверки

```sh
pnpm typecheck && pnpm check && pnpm test
pnpm exec playwright install --only-shell chromium   # один раз
pnpm test:e2e
```
