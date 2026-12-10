# 07: Admin manages users, groups and CSV import

**Lane:** B

**What to build:** An admin creates, edits and deactivates accounts and sets their roles; creates groups, adds students, assigns teachers and assigns courses to groups; and imports a list of students from a CSV file into a group. Changes immediately affect what students and teachers can see.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] All of these endpoints are admin-only (API tests)
- [ ] Deactivated users can't sign in, and their learning history is kept; the last admin can't be deactivated
- [ ] CSV import shows a preview with per-row errors (missing required field, duplicate within the file, account already exists) and creates accounts only after the admin confirms
- [ ] CSV import accepts UTF-8 files with either comma or semicolon separators (Excel in a Russian locale saves semicolons)
- [ ] Generated passwords for imported students can be downloaded once
