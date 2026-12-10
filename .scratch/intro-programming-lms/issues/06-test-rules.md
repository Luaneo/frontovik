# 06: Deadlines, timer, attempt limits, saved drafts, detailed review

**Lane:** A

**What to build:** The test settings from the spec. In the test builder, a teacher sets a deadline, a time limit, a maximum number of attempts, and whether students see a detailed review after submitting. The server enforces all of them. While taking a test, the student sees a countdown, and their answers survive an accidental page close.

**Blocked by:** 04

**Status:** ready-for-agent

- [ ] Starting an attempt after the deadline or past the attempt limit is refused by the API, not just hidden in the UI
- [ ] An attempt ends at whichever comes first: the time limit or the deadline. The page auto-submits at that moment, and the server rejects submissions that arrive later than a short grace period after it.
- [ ] Answers are saved to the browser's local storage per user and attempt, restored when the active attempt is reopened, and cleared on submit
- [ ] With detailed review allowed, the result page shows each question with the student's answer and the correct answer. With it off, the API does not send correct answers at all (off by default).
