# 04: Single-choice test end to end

**Lane:** A

**What to build:** The tracer bullet for testing. A teacher adds single-choice questions to the course's question bank and builds a test in a module from those questions (choosing their order and points; one question can be reused in several tests). A student takes the test, moving between questions and then submitting. The server grades it, and the student sees their score, the number of correct answers, and whether they passed. Defines the **question-type contract** that 05 plugs into: each type supplies an authoring form, an answer input, a server grader, and a review view.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] Correct answers never reach the browser before grading; an API test checks the payloads
- [ ] An attempt takes a snapshot of its questions when it starts, so a teacher's later edits don't change it; submitting the same attempt again is rejected
- [ ] Pass mark defaults to 60% of the max score; the **best** attempt counts toward progress (default to confirm)
- [ ] Records the "test started", "test submitted" and "test graded" events, following the contract from 01
- [ ] A browser test covers: the teacher builds a test, and the student passes it
