# Introduction to Programming LMS: agent guide

A coursework web app for the course "Введение в программирование": courses, theory materials,
tests, progress, analytics and gamification, with three roles (student, teacher, admin).
**Read this file before starting any ticket.** It is the project's decision record. If you
deliberately change a decision here, update this file in the same change.

- Tickets are **GitHub Issues** in `Luaneo/frontovik` (`gh issue list`, `gh issue view <n>`).
  Take an open issue whose "Blocked by" issues are all closed (GitHub tracks them as issue
  dependencies). Labels: `lane: A`, `lane: B`, `lane: shared`, `ready-for-agent`, `awaiting-human-review`. Each issue is
  a vertical slice (DB → API → UI → tests). Tick its checkboxes as you go and close it from the
  commit or PR with `Closes #<n>`. Ticket numbers in this file are issue numbers.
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
| Styling    | Tailwind CSS 4, "sticker" design from landing variant 4, light theme only     | Utilities in JSX over a small set of tokens; Unbounded + Onest fonts, self-hosted |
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
pnpm dev          # migrate + seed the local DB (+ import content/), then start http://localhost:5173
pnpm db:reset     # wipe the local DB and re-seed
pnpm test         # API tests (Workers runtime, isolated D1 per test file)
pnpm test:e2e     # Playwright smoke tests (starts its own dev server on :5174)
pnpm typecheck    # regenerates the route tree and binding types, then type-checks client, worker and node projects
pnpm check        # format + lint (Vite+); `pnpm format` fixes formatting
pnpm build        # production build into .cloudflare/output
pnpm ship         # manual deploy: migrate + seed production, then `cf deploy` (CI does this on main)
pnpm judge:dev    # Docker: build the code runner's image and run it on http://localhost:8090 (#13)
pnpm judge:selftest  # Docker: the runner's own checks (languages, verdicts, isolation)
```

Before you say a ticket is done, run: `pnpm typecheck && pnpm check && pnpm test && pnpm test:e2e`.

Machine constraint: the dev laptops have 8 GB of RAM. Run at most one dev server at a time,
prefer `pnpm test` over watch mode, and don't install extra browsers or heavy tooling. The code
runner's image is 1.6 GB and Docker takes memory while it is up: stop it when you are done.
Tests don't need it.

Demo accounts (local and on the public deploy): `admin/admin123`, `teacher/teacher123`, `student1/student123`,
`student2/student123`.

## Layout

```
cloudflare.config.ts   Worker name, D1 + KV bindings, assets routing, observability, and the
                       code runner's settings (JUDGE_*) and optional container
judge/                 The code runner for programming questions (#13): a Docker image with the
                       compilers and an HTTP service; plain Node, no dependencies (judge/README.md)
migrations/            D1 SQL migrations: NNNN_description.sql, append-only
content/               Course packages, format v1 (content/demo-course/README.md)
  intro-programming/   The real course: course.json + materials/*.md, imported once per database
  demo-course/         Ticket #2's sample course: the format v1 reference, not imported
scripts/               Node scripts (DB setup, local and production); run with plain `node`
  course-package.ts    Reads a package directory for the importer (inlines each `bodyFile`)
src/shared/            Types and constants used by both client and worker (no runtime deps)
  api.ts               Request/response types for every endpoint
  events.ts            Learning-event contract (lane interface)
  code.ts              Programming questions: languages, limits, verdicts, the runner's protocol,
                       judge() (runner output → verdicts), trial-run types
  materials.ts         Authoring + material reading contracts, scroll threshold, file limits
  questions.ts         Question-type contract: data/view/answer shapes, toView(), gradeAttempt()
  tests.ts             Question bank, test builder and attempt contracts, default pass mark
  roles.ts             Roles, labels, role home routes
src/worker/            The API Worker
  index.ts             Hono app: middleware + route groups per role
  routes/<role>.ts     One Hono router per role, each guarded by requireRole()
  routes/teacher-authoring.ts  Course/module/material editing (mounted in the teacher router)
  routes/teacher-tests.ts      Question bank + test builder (mounted in the teacher router)
  routes/student-tests.ts      Attempts: start (snapshot), read, submit (mounted in the student router)
  questions.ts         zod schemas per question type (teacher data, student answer);
                       questionPrompts(): Lane A's lookup of bank prompts for statistics
  tests.ts             Stored questions and test settings: parseQuestion(), SETTINGS_COLUMNS,
                       toSettings(), assertTestPublishable()
  judge.ts             The ONLY code that talks to the code runner: runCode(), judgeConfigured(),
                       withRunLock(); judge-fake.ts stands in for it in tests, judge-container.ts
                       is the Durable Object in front of the Cloudflare Container
  authoring.ts         ownedCourse/ownedModule/ownedItem (404 unless the teacher owns it),
                       insertDraftItem(); shared by the teacher's editing routers
  routes/files.ts      GET /api/files/:id — attachment downloads, access checked per file
  files.ts             The ONLY code that touches the FILES KV namespace (file bytes)
  access.ts            Server-side access rules (who may see/edit which course)
  events.ts            recordEvent() / listEvents() / activityExists(): the ONLY access to the
                       event log
  auth/                Password hashing (PBKDF2) and sessions
  db/                  Outline queries, seed data; course-package.ts validates a content package
                       and builds its import SQL (COURSE_IMPORTS in seed-data.ts lists them)
src/client/            React SPA (index.html at the repo root is its entry)
  router.tsx           QueryClient + router setup (default pending/error/not-found states)
  styles.css           Tailwind entry: @theme tokens (colors, shadows, radii, fonts)
  components/ui.tsx    Shared UI pieces: PageTitle, Card, CardHeader, Button, TextField, TextArea,
                       Checkbox, ConfirmButton, Tag, Table, …
  components/Markdown.tsx  The ONLY way to render material text (safe Markdown)
  components/tests.tsx  StartAttemptButton, formatScore()
  components/quiz.tsx   QuizCard (the test form), AnswersReview, Score, PassSticker: shared by
                       course attempts and the landing demo
  components/gamification.tsx  LevelBar, AchievementList, AchievementBadge (+ the cabinet block)
  components/landing-demo.tsx  The landing's demo test (client-side only, localStorage)
  questions/           Question types in the browser: registry.tsx (Editor, Summary, AnswerInput,
                       Review per type; one file per type), parts.tsx (option cards, step dots,
                       sticker select from the design), editing.tsx (editor rows)
  useReadToEnd.ts      Marks a material studied after MATERIAL_SCROLL_THRESHOLD of it was seen
  auth.ts              requireRole() route guard, useLogin() / useLogout()
  api.ts               api() fetch wrapper (POST when given a body), apiUpload(), ApiError,
                       orNotFound() for loaders
  queries/<area>.ts    TanStack Query `queryOptions` per API area
  routes/              File routes: <role>/route.tsx is the guarded layout, the rest are screens;
                       index.tsx is the public landing (signed-in users are redirected)
  routeTree.gen.ts     Generated by the router plugin / `tsr generate`; git-ignored, never edit
test/                  API tests (*.test.ts) + setup and helpers
e2e/                   Playwright specs; scenario.spec.ts is the readiness scenario (#11)
docs/design/           variant-4.html: the chosen landing design, the visual reference for new UI
docs/demo-script.md    The defence walkthrough, step by step per role (mirrors scenario.spec.ts)
```

## Conventions

### API

- Every endpoint lives under `/api`. Route groups are split by role: `/api/student/*`,
  `/api/teacher/*`, `/api/admin/*`, plus `/api/auth/*` and `/api/files/*` (any signed-in role;
  each file is checked with `userCanDownloadFile`). A new endpoint goes into the router of the
  role that uses it. That router already applies `requireRole(...)`.
- **Authorization is always server-side.** `requireRole` checks the role. For any course,
  module or item id taken from the URL or body, also call a rule from `access.ts`, or add a new
  rule there. Hiding a link in the UI is never protection.
- Status codes: 401 means not signed in; 403 means wrong role, or an action forbidden for this
  user; 404 means the resource doesn't exist **or** the user may not see it (don't reveal
  existence). 400 means invalid input. 409 (`conflict()`) means the action clashes with
  existing data, e.g. deleting a material students already studied. 429 (`too_many_requests`)
  means the user already has a trial run of a program going; 503 (`unavailable`) means the code
  runner is down or not configured.
- Error body shape is always `{ "error": { "code", "message" } }` (`ApiErrorBody`). Throw
  `HttpError` or the helpers in `http.ts`; never build error responses by hand. Messages are in
  Russian and shown to users.
- Parse bodies with `readJson(c, zodSchema)`. It turns malformed JSON and validation failures
  into 400s.
- Add request/response types to `src/shared/api.ts` or the domain contracts `src/shared/admin.ts`,
  `src/shared/analytics.ts` and `src/shared/materials.ts`, and type responses with `c.json<T>()`.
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
- `events` has foreign keys to `items` and `modules`, and D1 enforces them. So an item or
  module with learning activity can't be deleted: check first and answer 409 (the teacher
  unpublishes it instead).
- Uploaded file bytes live in Workers KV (binding `FILES`, key = file id; R2 isn't enabled on
  the account). The `material_files` row is the access record. Only `src/worker/files.ts` touches
  `FILES`, so moving to R2 changes one file.
- Course packages in `content/` (listed in `COURSE_IMPORTS`) are imported by `db-setup.ts` after
  the seed, **once per database**: every statement is skipped once the package's
  `content_imports` row exists, and that row is written last. After that the database is the
  source of truth (teachers edit the course in the UI, deleted rows stay deleted), so editing a
  package doesn't change a database that already has it; ship such a fix as a migration. Package
  ids become database ids as is: prefix them per package (`vvp_…`). The package is validated with
  the same zod schemas as the question editor.

### Learning events (the contract between lanes)

- Event types and payloads are defined in `src/shared/events.ts`. Changing a payload is a
  **breaking change**: both engineers must agree, and you must bump `EVENT_VERSION`.
- Producers (Lane A) call `recordEvent()` from server code **after** the action has succeeded.
  Never add an HTTP endpoint that writes events.
- Idempotency keys are deterministic, for example `material_completed:<userId>:<itemId>` or
  `test_graded:<attemptId>`, so retries never create duplicates.
- Consumers (Lane B: progress, statistics, points, achievements) read **only** through
  `listEvents()` plus the outline tables. They never read Lane A's internal tables; when they
  need more (e.g. a question's text), Lane A exports a function for it (`questionPrompts()`).
- Materials (ticket #3): `GET /api/student/materials/:id` records `material_opened`
  (`material_opened:<userId>:<itemId>`, once). `POST /api/student/materials/:id/complete`
  records `material_completed` once the page has seen 90% of the text, or right away when
  the text fits on the screen. Both are domain actions, not event-writing endpoints.
- Tests (ticket #4): `POST /api/student/tests/:id/attempts` records `test_started`
  (`test_started:<attemptId>`). `POST /api/student/attempts/:id/submit` grades and records
  `test_submitted` and `test_graded` (`test_submitted:<attemptId>`, `test_graded:<attemptId>`);
  a repeated submit re-records them idempotently and answers 409. `questionId` in `test_graded`
  is the bank question's id, so the same question in two tests has one id.

### Tests and question types (tickets #4–#6)

- A question belongs to its course's bank (`questions`); a test (`tests` + `test_questions`)
  picks bank questions in order, with points per question. A question used in a test can't be
  deleted (409). Publishing a test needs at least one question.
- Starting an attempt freezes the questions, points and pass mark into `attempts.snapshot`;
  teacher edits only affect later attempts. One open attempt per student and test (partial
  unique index); submitting is a single `UPDATE … WHERE submitted_at IS NULL`.
- Pass: `score / maxScore * 100 >= passPercent`, no rounding; default 60%. The best attempt
  counts (progress treats any passed attempt as done).
- Correct answers and explanations never leave the server for students while an attempt is
  open: attempts go through `toView()`. After grading, each result question carries `solution`
  (the snapshot's data + explanation) only when the test's **current** `show_review` is on (off
  by default), so a teacher can open the review after the deadline; otherwise `solution: null`.
- Settings (#6), all optional on `tests`: `deadline`, `time_limit_minutes`, `max_attempts`,
  `show_review`. Starting is refused (403) past the deadline or the attempt limit; an open
  attempt can always be continued. `attempts.ends_at` is the time-limit end, fixed at start;
  the deadline is read live, so an attempt ends at min(`ends_at`, the test's current deadline)
  and moving the deadline moves open attempts too. Submits up to `SUBMIT_GRACE_SECONDS` (30 s)
  after the end are accepted; later ones get 409 and the attempt closes as `expired` with no
  answers, submitted at its end. Abandoned attempts close the same way lazily, when the student
  next opens the test or the attempt.
  The page counts down by the server's clock (`serverNow`) and auto-submits at zero. Unsent
  answers live in localStorage under `lms:test-draft:<userId>:<attemptId>`.
- Types (#5): single choice; multiple choice (all or nothing: the chosen set must equal the
  correct set); text answer (`normalizeTextAnswer`: trim, collapse spaces, lower case, ё → е;
  punctuation counts, so the teacher lists every accepted form); matching (one dropdown per left
  item, partial credit = points × correct pairs / pairs, extra right items are distractors).
  Data follows the `content/demo-course` format, so the importer (#11) stores it as is.
- `forAttempt` (optional per type) adapts a question when an attempt starts and is frozen into
  the snapshot: matching shuffles its right column there, so the order survives a reload, and
  renames the right items `m1…mN` by shown position. The student's view carries item ids, and
  authored ids often mirror the left column (`l1 → r1`), which would give the pairs away.
- Programming questions (#13, type `code`): see the next section.
- A new question type implements the contract in four places, and typecheck fails until all
  exist: `src/shared/questions.ts` (`QuestionDataMap`, `QuestionViewMap`, `AnswerMap`,
  `QUESTION_KINDS` with `toView`/`isAnswered`/`score`), `src/worker/questions.ts`
  (`QUESTION_SCHEMAS` and the `questionInput` union), `src/client/questions/registry.tsx`
  (`QUESTION_UI`), plus a label in `QUESTION_TYPE_LABELS`. Grading is pure and lives in shared,
  so the landing demo (#12) reuses it.

### Programming questions (ticket #13)

- A `code` question holds the allowed languages, a time and a memory limit per test, and tests
  (`input` → `output`; `sample` ones are shown to the student, the rest are hidden). Partial
  credit = points × passed tests / all tests. Outputs match when they are equal after
  `normalizeOutput()` (line endings, trailing spaces per line, trailing empty lines).
- The code runs in the runner (`judge/`), never in the Worker. The runner gets the source and
  the inputs only; the Worker compares outputs (`judge()` in `src/shared/code.ts`), so expected
  outputs never reach the machine that runs student code. Hidden tests' inputs and outputs never
  reach the browser either: the view carries the samples and a count, and the detailed review
  goes through `reviewData()`, which keeps the samples only (`forReview` in `QUESTION_KINDS`).
- Grading stays pure: at submit the server runs each program on all tests and stores the
  `judgement` inside the answer, then `score()` reads it. The answer schema is strict, so a
  client can't send its own `judgement`. A runner failure at submit is a 503 and the attempt
  stays open, except within `SUBMIT_GRACE_SECONDS` of the attempt's end or after it: then the
  submit is accepted with the programs unjudged (0 points), so the other answers aren't lost.
  One job's tests share 60 s in the runner; tests it didn't get to are `time_limit`.
- `POST /api/student/attempts/:id/run` runs a program on the samples of one question in an open
  attempt: no points, no attempt used, nothing stored. `POST
  /api/teacher/courses/:id/code-check` runs a reference solution on all tests of a question
  being edited. Both hold a per-user lock (`judge_locks`, expires on its own): a second run
  meanwhile is a 429.
- `src/worker/judge.ts` is the only code that talks to the runner, and picks it from the
  bindings: `JUDGE_MODE=fake` (tests and e2e: `judge-fake.ts`, where a marker in the source
  such as `#sum` or `#compile-error` picks the behaviour), else `JUDGE_URL` (+ `JUDGE_TOKEN`;
  dev defaults to `http://localhost:8090`, i.e. `pnpm judge:dev`), else the `JudgeContainer`
  Durable Object when `JUDGE_CONTAINER=1`. With none, `judgeConfigured()` is false: runs answer
  503, and a test with a `code` question can't be published (`assertTestPublishable`), because
  students couldn't submit it. The bindings are build-time values read from the environment in
  `cloudflare.config.ts`; don't test for the container through `ctx.exports` (the class is
  exported in every build).
- The runner image: one job at a time; the compiler and the program run as two unprivileged
  users under `prlimit`, with `no_new_privs`, and with no network (own `nft` rule, or it
  refuses to start). `selftest.mjs` checks all of it and runs in CI (`judge.yml`) when `judge/`
  changes. A new language: `judge/languages.mjs`, the Dockerfile, `CODE_LANGUAGES` + its label,
  and a line in the self-test.
- Production has no runner yet (the Cloudflare Container needs Workers Paid, and that path is
  untested), so the real course package has no `code` questions. Add them by migration once a
  runner is connected.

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
- The look is the "sticker" style of `docs/design/variant-4.html`: 3px ink outlines
  (`border-3 border-ink`), hard offset shadows (`shadow-lift-sm/lift/lift-lg`), things that press
  down on click, `font-display` (Unbounded) for headings and numbers. Its colors are **not** used:
  ours are in `styles.css`. For the test-taking screens (tickets 04–06) and gamification (09),
  copy the matching parts of that file (question card, answer options, step dots, result,
  level bar, achievement badges) and swap its colors for our tokens.
- Style with Tailwind utilities in `className`. Colors are semantic tokens only: `bg-canvas`
  (page), `bg-surface` (cards), `bg-paper` (controls), `text-ink`/`border-ink`, `text-muted`,
  `bg-accent text-on-accent` (primary actions), `bg-amber` (points, levels, achievements),
  `danger`/`success` and their `-tint`s, `text-warning` (the 50–79% band). The default palette
  is switched off. A new color or size is a new token in `@theme` in `styles.css`, not an
  arbitrary `[#hex]` value. Font sizes between Tailwind's steps are tokens too: `text-note`
  (15px secondary text), `text-body`, `text-prompt`, `text-score`, `text-title`, `text-hero`, …
- Reuse the pieces in `components/ui.tsx` for titles, cards, buttons, tags, inputs and tables. Add
  a piece there once two screens need it. Combine classes with `cx()`, but don't pass a class that
  fights a component's own (there is no class merging): add a prop instead, like `Tag size`.
  `pnpm format` sorts classes.
- React Compiler memoizes components automatically: don't add `useMemo`, `useCallback` or
  `memo()` by hand. Code must follow the Rules of React (no mutating props/state during render),
  or the compiler silently skips that component.
- Use accessible markup (labels, roles, headings). Playwright tests select elements by role and
  label.
- Teacher-written text (material bodies) is Markdown, and is shown **only** through
  `<Markdown>`. It drops raw HTML and unsafe link targets. Never use `dangerouslySetInnerHTML`.
  The rendered elements get their look from the `.markdown` rules in `styles.css`, the one place
  where CSS styles elements we don't write ourselves.
- No browser dialogs (`confirm`, `alert`): destructive buttons use `ConfirmButton`, which asks
  again inline.

### Tests (required for every ticket)

- **API tests** cover the ticket's behaviour **and its access rules**: the right role gets
  200, other roles get 403, and other users' data gets 404. Use the helpers in
  `test/helpers.ts` (`signInDemo`, `createUser`, `apiRequest`).
- API tests don't import the course packages. `test/course-package.test.ts` imports the real
  course itself; the workers runtime has no file system, so `vitest.config.ts` hands the package
  over as the `INTRO_COURSE_PACKAGE` binding.
- Each test file gets fresh, isolated storage with migrations and seed applied. Tests in one
  file share state, so create your own extra rows instead of mutating seed rows other tests
  rely on.
- Add a **Playwright** test when the ticket says "browser test". Keep specs fast and
  non-destructive to seed data. `/` is the public landing, so `signIn()` in `e2e/helpers.ts`
  opens `/login`. Shared API test helpers (`json()`, `apiRequest()`, …) live in `test/helpers.ts`.

## Deploying

**Every push to `main` that passes CI goes live** at
<https://intro-programming.select-money.workers.dev>. Send that link to testers; the demo
accounts above work there too. The `deploy` job in `.github/workflows/ci.yml` runs
`pnpm db:setup:remote` (apply new migrations to the production D1, seed demo data with
INSERT OR IGNORE, so existing rows are kept, and import course packages not yet imported), then
`pnpm build` and `cf deploy --prebuilt`. Pull requests are checked but not deployed.

- Migrations reach production **before** the new code does, while the old version is still
  serving. Keep them additive: add tables and columns. To drop or rename something, first ship
  code that stops using it, then drop it in a later migration.
- Seed data lands in production too. Add new demo rows there only if testers should see them.
  Because the seed runs on every deploy, a seeded row deleted in production comes back with
  the next deploy (edits are kept: INSERT OR IGNORE).
- `cf d1 raw --batch` takes the statements as one command-line argument, and Linux caps one
  argument at 128 KiB, so `db-setup.ts` sends them in batches of up to 100 KB (each one is a
  transaction). Imports survive a partial run: they are INSERT OR IGNORE, guard row last.
- A manual deploy from a laptop: `npx cf auth login`, then `pnpm ship`. Don't use
  `pnpm deploy`; that's a pnpm built-in command, not our script.
- Database ids are in `scripts/d1-ids.ts`: a fixed local id for dev and tests, plus the
  production id. The production KV namespace for files (`intro-programming-files`) is pinned in
  `cloudflare.config.ts`; dev and tests use a local simulated one. The local D1 id is never
  confused with the remote database.
- The code runner is chosen at build time from `JUDGE_URL` + `JUDGE_TOKEN` (a self-hosted
  runner) or `JUDGE_CONTAINER=1` (Cloudflare Container); the `deploy` job reads them from the
  repo variables and secrets of the same names. All are unset today. See `judge/README.md`.
- CI signs in with the repo secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. The
  token uses the "Edit Cloudflare Workers" template plus D1 Edit, has no IP filter, and expires
  in December 2027.
- Workers Logs and Traces are enabled. See the Cloudflare dashboard → Workers →
  intro-programming → Observability. Login takes about 0.3 s in production, so PBKDF2 at 100k
  iterations fits the CPU limit for now.

## Lane B implementation (tickets 07–10)

- `src/shared/progress.ts` owns the completion rule and thresholds; analytics and awards reuse it.
- `src/shared/gamification.ts` owns award amounts, achievement definitions and the rules
  `testRewards()` (points and achievements for one test's attempts) and `levelOf()`. The
  cabinet's reconciliation and the landing demo (#12) both call them. Rewards reconcile
  (`gamification()`) right after a graded submit or a studied material, and again on cabinet
  reads, using unique ledger keys; achievement event recording is retry-safe.
- Question statistics get prompts from Lane A's `questionPrompts()` (events carry only ids).
- `pnpm db:fixtures` runs against local SQLite only, with the dev server stopped. It calls
  `recordEvent()` with fixed timestamps and stable idempotency keys; it never touches remote D1.
- Analytics reads complete history through `listEvents()` (explicit `limit: -1`), not its default
  1000-event preview. Published outline items alone count toward completion.
- Ticket 02's sample package `content/demo-course/` is superseded by the real course and stays as
  the format reference. The real course «Введение в программирование» (`content/intro-programming/`,
  course id `vvp`) is adapted from the lecturer's ПУД, slides and guides; its self-check tests want
  the lecturer's review. The seeded demo course `crs_intro` is now «Демокурс: как устроен
  компьютер» (migration 0007).
