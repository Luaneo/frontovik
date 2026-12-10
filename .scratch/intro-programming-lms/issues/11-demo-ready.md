# 11: Demo-ready: import the course, deploy, run the full scenario

**Lane:** Shared (both engineers, end of day 2)

**What to build:** Import the demo course from 02 and deploy the app. Then walk through the spec's readiness scenario with no developer intervention: the admin creates a group and assigns a teacher → the teacher adds a course and tests → the student studies and passes → results are saved, and progress, points and statistics update.

**Blocked by:** 02, 03, 05, 06, 07, 09, 10

**Status:** ready-for-agent

- [ ] Re-running the import doesn't duplicate content, and every question type appears in the imported tests
- [ ] The app is reachable at a public URL with demo accounts for all three roles
- [ ] The readiness scenario runs as an automated browser test and passes
- [ ] A short demo script for the defence lists the steps for each role
