# 03: Teacher writes materials; student reads them and gets progress marks

**Lane:** A

**What to build:** A teacher creates a course, manages its modules and theory materials (formatted text with code blocks, images and file attachments), reorders them, and assigns the course to their groups. A student reads the published materials. When they scroll past a threshold, the material is marked as studied ("просмотрено") and the course outline shows what is done and what is left.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] A teacher can edit only their own courses, and this is enforced by the API
- [ ] Items are reordered with up/down buttons; drag-and-drop is out of scope
- [ ] Teacher content is rendered safely, with no script injection
- [ ] Image and file uploads can be downloaded only by students who have access to the course
- [ ] Scroll threshold defaults to 90%; a short material counts as studied once it's opened. Completion is stored once per student and records the "material opened" and "material completed" events.
- [ ] A browser test covers: the teacher publishes a material, and the student reads it and sees it marked as studied
