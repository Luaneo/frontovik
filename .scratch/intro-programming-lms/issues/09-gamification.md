# 09: Points, levels and achievements

**Lane:** B

**What to build:** A student earns game points for learning actions, the points add up to levels, and the student unlocks the four achievements from the spec. All of it is shown in their cabinet. Points live in their own ledger, separate from test grades (spec 2.5).

**Blocked by:** 08

**Status:** ready-for-agent

- [ ] Default rules, kept in one config place: test passed +50, passed on the first attempt +25, module completed +30; a new level every 100 points
- [ ] Achievements: "Первый тест", "Без ошибок", "Первый модуль", "Курс завершён". Each is granted once and records the "achievement granted" event.
- [ ] Awards are driven by events and are idempotent: replaying the event log does not award anything twice
- [ ] The cabinet shows points, level, progress toward the next level, and both earned and locked achievements
