# 08: Student progress and teacher results

**Lane:** B

**What to build:** A student sees their course completion percentage, the status of each module, their test results, and how their scores changed over time. A teacher sees a table for their group: each student's progress, test scores, attempts used and last activity, with colour coding. Below it are group averages and per-question statistics showing which topics are hard. Everything is computed from the event log and the course outline. A fixture-history script fills the seed course with realistic events, so this lane can be built before Lane A's events are real.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] The progress rule is defined in one place and reused by 09 and 10. Default: course % = (studied materials + passed tests) / all items; a module is complete when all its items are done.
- [ ] The fixture-history script is deterministic and covers about 10 students, including failed and repeated attempts
- [ ] Colour thresholds: below 50% red, 50–79% yellow, 80% and above green, with a legend
- [ ] Per-question statistics show the % correct for each question and highlight the hardest ones
- [ ] A student sees only their own data; a teacher sees only their own groups (API tests)
