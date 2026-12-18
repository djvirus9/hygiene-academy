# Manual test checklist (run before every release)

Run on a clean machine with no development tools, network disabled. Tick each line and note the build.

- [ ] Install from USB (per-user installer) without admin rights. Portable build runs from the USB stick.
- [ ] Splash appears once, then the gateway. Hindi renders correctly.
- [ ] Teacher: first-run setup, recovery key shown once and printable, logout, login, wrong password refused.
- [ ] Teacher: create a section, import a CSV (with one bad row), see the error report.
- [ ] Student: class, roll number, dashboard. Unknown roll shows a friendly message.
- [ ] Lesson: video plays with captions, low-quality toggle works, resumes after leaving.
- [ ] Narration plays on reading and question screens, replay works, mute persists after restart.
- [ ] Quiz: wrong answer then retry, explanation shown, result screen, points saved.
- [ ] Restart the app: progress, points and badges are still there.
- [ ] Keyboard only: complete a quiz with a sequence question.
- [ ] Text size and reduced motion settings take effect immediately and after restart.
- [ ] Teacher: results table, "what to reteach", class habit tick, CSV export opens in Excel with Hindi intact.
- [ ] Backup to USB, restore on a second PC, students and progress match.
- [ ] Pull the power (force quit) mid-quiz: no committed data lost.
- [ ] Listen to a sample of narration with a native Hindi speaker.
- [ ] Performance on the slowest PC: start within 8 s, idle memory under 300 MB.
