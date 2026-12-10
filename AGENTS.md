# Introduction to Programming LMS: agent guide

A coursework web app for the course "Введение в программирование": courses, theory materials,
tests, progress, analytics and gamification, with three roles (student, teacher, admin).
**Read this file before starting any ticket.** It is the project's decision record. If you
deliberately change a decision here, update this file in the same change.

- Tickets live in `.scratch/intro-programming-lms/issues/`. Work only on tickets whose blockers
  are done. Each ticket is a vertical slice (DB → API → UI → tests).
- Two lanes work in parallel: **A** handles learning & testing, **B** handles people & insights.
  The interfaces between them are the course outline tables and the event log (see below).
- User-facing text is in **Russian**. Code, comments and identifiers are in English.

## Stack (decided in ticket 01)

| Concern    | Choice                                                                        | Why                                                                               |
| ---------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Hosting    | Cloudflare Workers + Workers Static Assets                                    | One deploy serves both the SPA and the API; free tier; nothing to administer      |
| API        | Hono 5 in the Worker, under `/api/*`                                          | Small, typed, Workers-native                                                      |
| Database   | Cloudflare D1 (SQLite), plain SQL migrations                                  | Managed SQL with local simulation; no ORM to learn                                |
| Validation | zod 4                                                                         | Shared schemas for request bodies                                                 |
| Frontend   | React 19 + React Compiler 1.0, TanStack Router (file routes) + TanStack Query | Type-safe routes/params, loaders with a shared cache, no manual memo; SPA, no SSR |
| Styling    | Tailwind CSS 4 with semantic color tokens (`src/client/styles.css`)           | Utilities in JSX, light/dark themes from one set of tokens                        |
| Build/dev  | Vite+ (`vp`) + Cloudflare Vite plugin, driven by the `cf` CLI                 | The Worker runs in real `workerd` during dev                                      |
| API tests  | Vitest + `@cloudflare/vitest-plugin`                                          | Tests run inside the Workers runtime against a real local D1                      |
| UI tests   | Playwright (Chromium only)                                                    | Browser smoke tests against the dev server                                        |
| Runtime    | Node 26 LTS (`.nvmrc`), pnpm 12 (`packageManager`)                            | `cf` supports Node `^22.23 \|\| ^24.22 \|\| ^26.12` only; Node 26 has no Corepack |

Use the **`cf` CLI** for anything Cloudflare (`npx cf ...`). There is no Wrangler config. Do
not add one.

## Commands

```sh
nvm use                      # once per shell; install pnpm 12 once: npm i -g pnpm@12
pnpm install
pnpm dev          # migrate + seed the local DB, then start http://localhost:5173
pnpm db:reset     # wipe the local DB and re-seed
pnpm test         # API tests (Workers runtime, isolated D1 per test file)
pnpm test:e2e     # Playwright smoke tests (starts its own dev server on :5174)
pnpm typecheck    # regenerates the route tree and binding types, then type-checks client, worker and node projects
pnpm check        # format + lint (Vite+); `pnpm format` fixes formatting
pnpm build        # production build into .cloudflare/output
```

Before you say a ticket is done, run: `pnpm typecheck && pnpm check && pnpm test && pnpm test:e2e`.

Machine constraint: the dev laptops have 8 GB of RAM. Run at most one dev server at a time,
prefer `pnpm test` over watch mode, and don't install extra browsers or heavy tooling.

Demo accounts (local only): `admin/admin123`, `teacher/teacher123`, `student1/student123`,
`student2/student123`.

## Layout

```
cloudflare.config.ts   Worker name, D1 binding, assets routing, observability
migrations/            D1 SQL migrations: NNNN_description.sql, append-only
scripts/               Node scripts (local DB setup); run with plain `node`
src/shared/            Types and constants used by both client and worker (no runtime deps)
  api.ts               Request/response types for every endpoint
  events.ts            Learning-event contract (lane interface)
  roles.ts             Roles, labels, role home routes
src/worker/            The API Worker
  index.ts             Hono app: middleware + route groups per role
  routes/<role>.ts     One Hono router per role, each guarded by requireRole()
  access.ts            Server-side access rules (who may see/edit which course)
  events.ts            recordEvent() / listEvents(): the ONLY access to the event log
  auth/                Password hashing (PBKDF2) and sessions
  db/                  Outline queries, seed data
src/client/            React SPA (index.html at the repo root is its entry)
  router.tsx           QueryClient + router setup (default pending/error/not-found states)
  styles.css           Tailwind entry: @theme tokens (colors, radius, font) + dark values
  components/ui.tsx    Shared UI pieces: PageTitle, SectionTitle, Card, Button, TextField, Table, …
  auth.ts              requireRole() route guard, useLogin() / useLogout()
  api.ts               api() fetch wrapper, ApiError, orNotFound() for loaders
  queries/<area>.ts    TanStack Query `queryOptions` per API area
  routes/              File routes: <role>/route.tsx is the guarded layout, the rest are screens
  routeTree.gen.ts     Generated by the router plugin / `tsr generate`; git-ignored, never edit
test/                  API tests (*.test.ts) + setup and helpers
e2e/                   Playwright specs
```

## Conventions

### API

- Every endpoint lives under `/api`. Route groups are split by role: `/api/student/*`,
  `/api/teacher/*`, `/api/admin/*`, plus `/api/auth/*`. A new endpoint goes into the router of
  the role that uses it. That router already applies `requireRole(...)`.
- **Authorization is always server-side.** `requireRole` checks the role. For any course,
  module or item id taken from the URL or body, also call a rule from `access.ts`, or add a new
  rule there. Hiding a link in the UI is never protection.
- Status codes: 401 means not signed in; 403 means wrong role, or an action forbidden for this
  user; 404 means the resource doesn't exist **or** the user may not see it (don't reveal
  existence). 400 means invalid input.
- Error body shape is always `{ "error": { "code", "message" } }` (`ApiErrorBody`). Throw
  `HttpError` or the helpers in `http.ts`; never build error responses by hand. Messages are in
  Russian and shown to users.
- Parse bodies with `readJson(c, zodSchema)`. It turns malformed JSON and validation failures
  into 400s.
- Add request/response types to `src/shared/api.ts` or the domain contracts `src/shared/admin.ts`
  and `src/shared/analytics.ts`, and type responses with `c.json<T>()`.
- JSON fields are camelCase. DB columns are snake_case. Map between them in the worker.

### Database

- Schema changes go in a **new** migration file. Never edit an applied migration.
  `pnpm db:setup` applies new migrations locally, and tests apply them automatically.
- IDs are TEXT, created with `crypto.randomUUID()` (seed data uses readable ids such as
  `crs_intro`). Timestamps are ISO-8601 UTC TEXT.
- Order of modules and items is the explicit `position` column, never creation time.
- Group related reads into `db.batch([...])` to save round-trips.
- Lane A puts kind-specific content (material bodies, questions, tests, attempts) in its own
  tables keyed by `items.id`. Lane B puts gamification tables in its own migrations.

### Learning events (the contract between lanes)

- Event types and payloads are defined in `src/shared/events.ts`. Changing a payload is a
  **breaking change**: both engineers must agree, and you must bump `EVENT_VERSION`.
- Producers (Lane A) call `recordEvent()` from server code **after** the action has succeeded.
  Never add an HTTP endpoint that writes events.
- Idempotency keys are deterministic, for example `material_completed:<userId>:<itemId>` or
  `test_graded:<attemptId>`, so retries never create duplicates.
- Consumers (Lane B: progress, statistics, points, achievements) read **only** through
  `listEvents()` plus the outline tables. They never read Lane A's internal tables.

### Auth

- Sessions use an HttpOnly, SameSite=Lax cookie `sid` (Secure on HTTPS), valid for 7 days. The
  DB stores only the SHA-256 of the token.
- Passwords use PBKDF2-SHA256 with 100,000 iterations (the Workers maximum). The iteration
  count is stored inside each hash. If login exceeds the Free plan's 10 ms CPU limit in
  production (error 1102), lower `PASSWORD_ITERATIONS`. Old hashes keep working.
- Never trust a role, user id or score sent by the client. Use `currentUser(c)`.

### Frontend

- A new screen is a file in `src/client/routes/` under its role folder, e.g.
  `student/courses/$courseId.tsx` becomes `/student/courses/$courseId`. The role's `route.tsx`
  layout already runs `requireRole()` in `beforeLoad` (a UI gate only; the server decides) and
  puts `user` in the route context. A route file exports only `Route`.
- Data: add `queryOptions` to `src/client/queries/<area>.ts` and call `api()` inside them. The
  route `loader` calls `context.queryClient.ensureQueryData(...)`, and the component reads it
  with `useSuspenseQuery(...)`. Loading, error and not-found states come from the router
  defaults, so don't hand-roll spinners. Wrap a loader in `orNotFound()` when an API 404 should
  render the route's `notFoundComponent`.
- Writes use `useMutation`, then `queryClient.invalidateQueries({ queryKey: [...] })` for the
  data they change. Never keep server data in `useState`. Local-only state (form fields, the
  test draft in localStorage) is fine.
- Use typed links (`<Link to="/student/courses/$courseId" params={...}>`), not string URLs.
  Search params go through `validateSearch` with a zod schema.
- Style with Tailwind utilities in `className`. Colors are semantic tokens only (`bg-surface`,
  `text-muted`, `border-line`, `bg-accent text-on-accent`, `text-danger`, `text-success`, …); the
  default palette is switched off so dark mode can't break. A new color or size is a new token
  in `@theme` in `styles.css` (plus its dark value), not an arbitrary `[#hex]` value.
- Reuse the pieces in `components/ui.tsx` for titles, cards, buttons, inputs and tables. Add a
  piece there once two screens need it. Combine classes with `cx()`. `pnpm format` sorts classes.
- React Compiler memoizes components automatically: don't add `useMemo`, `useCallback` or
  `memo()` by hand. Code must follow the Rules of React (no mutating props/state during render),
  or the compiler silently skips that component.
- Use accessible markup (labels, roles, headings). Playwright tests select elements by role and
  label.

### Tests (required for every ticket)

- **API tests** cover the ticket's behaviour **and its access rules**: the right role gets
  200, other roles get 403, and other users' data gets 404. Use the helpers in
  `test/helpers.ts` (`signInDemo`, `createUser`, `apiRequest`).
- Each test file gets fresh, isolated storage with migrations and seed applied. Tests in one
  file share state, so create your own extra rows instead of mutating seed rows other tests
  rely on.
- Add a **Playwright** test when the ticket says "browser test". Keep specs fast and
  non-destructive to seed data.

## Deploying (ticket 11)

`cf auth login`, then `pnpm deploy`. The first deploy creates the D1 database
`intro-programming-db` by name, because production config omits the id. After that:

1. `npx cf d1 list` to get the database id.
2. `npx cf d1 migrations apply <id>` to migrate the remote DB.
3. Create the demo accounts for production. This is not automated yet.

The local DB uses a fixed id (`scripts/local-d1-id.ts`), so it is never confused with the
remote one. Workers Logs and Traces are enabled in config.

## Lane B implementation (tickets 07–10)

- `src/shared/progress.ts` owns the completion rule and thresholds; analytics and awards reuse it.
- `src/shared/gamification.ts` owns award amounts and achievement definitions. Rewards reconcile
  on cabinet reads using unique ledger keys; achievement event recording is retry-safe.
- `pnpm db:fixtures` runs against local SQLite only, with the dev server stopped. It calls
  `recordEvent()` with fixed timestamps and stable idempotency keys; it never touches remote D1.
- Analytics reads complete history through `listEvents()` (explicit `limit: -1`), not its default
  1000-event preview. Published outline items alone count toward completion.
- Content for ticket 02 lives in `content/demo-course/` and awaits human content review.
