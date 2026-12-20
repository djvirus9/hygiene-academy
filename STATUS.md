# Build status against ROADMAP.md

Every roadmap task now has an implementation, except the items under "Cannot be done from here". Verified by `npm run check` (80+ unit and integration tests, including a 5,000-call IPC fuzz test) and `npm run test:e2e` (real Electron app: learning loop, keyboard-only quiz, teacher flows, authoring, packs, results merge, rollover, kiosk, production mode, three screen sizes, axe accessibility checks).

| Phase | Tasks | State |
|---|---|---|
| 0 Foundation | T0.1 to T0.8 | Done |
| 1 Content | T1.1 to T1.6 | Done (validator in code, not JSON Schema files). Pack builder and importer exist as CLI and in the app |
| 2 Student MVP | T2.1 to T2.14 | Done. Games: one (hand-washing order). More games are JSON files, but only the "order steps" type exists |
| 3 Teacher | T3.1 to T3.9 | Done. Charts use Chart.js. PDF through Electron's printToPDF |
| 4 Authoring | T4.1 to T4.6 | Done. Question types: single, true/false, multi, sequence, picture. No "match" type. No audio recording inside the app (MP3 import only) |
| 5 Backup and merge | T5.1 to T5.6 | Done. Password-protected backup, restore with safety copy, results pack merge, content pack import UI, year rollover, scripted recovery drill |
| 6 Hardening | T6.1 to T6.9 | Done in code and docs: low-resource mode, kiosk mode, corrupt-database recovery, security review (`docs/security-review.md`), installers built, guides, checklists |

Installers built on macOS: Windows NSIS (per-user) and portable `.exe`, Linux AppImage and `.deb`, macOS unpacked app. Only the macOS build was launched.

## Cannot be done from here (needs people or other machines)

1. **Windows and Linux runs.** The `.exe`, AppImage and `.deb` were cross-built but never run. The CI workflow (`.github/workflows/check.yml`, including an Ubuntu e2e job under xvfb) has never run. Push to GitHub and read the first result.
2. **Low-end PC measurements (T2.14, T6.1, T6.8) and a missed budget.** Cold start is fast (0.3 to 0.65 s on a Mac and on GitHub's Linux runner). Idle memory summed over Electron's processes was 370 to 425 MB on the Mac and 548 MB on the Linux runner, **above the 300 MB budget in ADR-013**. The budget is not met and needs your decision (see ADR-013). Nothing was measured on Windows 10 with 4 GB RAM. Do the clean-machine and low-end tests with `docs/manual-test-checklists/release.md`.
3. **Real Hindi narration.** The audio files are placeholder output from the macOS "Lekha" voice, whose redistribution is not cleared. Choose an engine by listening test (ADR-007), regenerate with `npm run narrate`, and have a native speaker review it.
4. **Hindi review (T6.3).** Every Hindi string and guide was written by an AI and needs a native-speaker educator.
5. **Content review gate.** The sample modules are `draft`. A packaged build hides draft pack content. An educator and a health reviewer must fill in the `review` block and publish. The lesson videos are blank test patterns. There is no real art or mascot yet.
6. **Curriculum mapping to NCERT or SCERT** (Part M) and the legal check of the privacy position (DPDP Act).
7. **Screen-reader testing.** Automated axe checks pass, the quiz is fully keyboard-playable, and labels are in Hindi. A manual test with a screen reader was not done.
8. **Code signing.** Installers are unsigned; Windows SmartScreen will warn.
9. **Package metadata.** `homepage` points at this repository. The author contact is your GitHub no-reply address; replace it with a support address if you want one.
10. **Phase 8 (optional online and LAN features)** is intentionally not built.
