# 05: Multiple-choice, text-answer and matching questions

**Lane:** A

**What to build:** The remaining three question types from the spec, each going through the whole loop (bank → test builder → taking → grading → review view) by implementing the contract from 04.

**Blocked by:** 04

**Status:** ready-for-agent

- [ ] Multiple choice: full points only when the selected set exactly matches the correct set (default; the alternative is partial credit)
- [ ] Text answer: the teacher lists accepted answers; comparison ignores case and extra spaces, and treats ё as е
- [ ] Matching: one dropdown per left-hand item (no drag-and-drop); the right-hand side is shuffled per attempt; partial credit is proportional to the number of correct pairs (default)
- [ ] Each grader has unit tests for edge cases (empty answer, extra spaces, partly correct)
