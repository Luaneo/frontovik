# 01: Walking skeleton: sign in, roles, seeded course, event log

**Lane:** Shared (one person does it first thing; everything else builds on it)

**What to build:** The thinnest end-to-end path through the stack, plus the two contracts both lanes depend on. A user signs in, the server works out their role (студент / преподаватель / администратор), and they land in a cabinet for that role. A student sees the seeded course assigned to their group, and a teacher sees their group. Role checks run on the **server**, not just in the UI. Includes the data backbone (groups → students/teachers; courses → ordered modules → ordered items, where an item is a material or a test; courses assigned to groups) and an append-only **learning-activity event log** with one server-side recording helper. Record the stack and conventions in a short note in the repo, so agents in both lanes follow the same patterns.

**Blocked by:** None (can start immediately)

**Status:** done

- [x] One command runs the app locally with seed data: 1 admin, 1 teacher, 2 students, 1 group, 1 course with 2 modules of placeholder items, plus a second, unassigned course
- [x] Each role lands in its own cabinet; calling another role's API returns 403 (one API test per role)
- [x] A student sees only courses assigned to their group, and this is enforced by the API
- [x] Event types are defined in one shared place: material opened, material completed, test started, test submitted, test graded (score, max, passed, attempt number, per-question points), achievement granted. Analytics reads only from this log.
- [x] Tests run in CI: API tests plus one browser smoke test that signs in as each role
- [x] The UI is in Russian

**Done notes:** Stack: Cloudflare Workers + Static Assets, D1, Hono 5, React 19 + React Compiler, TanStack Router/Query, Tailwind 4, Node 26. Conventions are in AGENTS.md at the repo root (the decision record). Event contract: `src/shared/events.ts`; read and write it only through `recordEvent()` / `listEvents()`. Checks: 46 API tests, 6 Playwright smoke tests.
