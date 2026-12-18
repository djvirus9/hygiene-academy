# Build status against ROADMAP.md

Built and verified by automated tests (`npm run check`, `npm run test:e2e`):

- **Phase 0 (v0.1):** all of T0.1 to T0.8. Secure Electron shell, config/portable mode, rotating logs, migrations (001 schema, 002 seed, 003 append-only events), IPC envelope with validators, architecture checker, CI workflow, Dependabot, renderer bootstrap with bundled Noto fonts.
- **Phase 1:** content validator (F4 rules, one test per rule), indexer, media through `app-media://` with traversal rejection, sample pack (Class 4, two modules, 11 questions), narration tool with hash manifest, pluggable engine.
- **Phase 2:** entry flow, picture PIN with persistent lockout, dashboard, lesson player with captions/low quality/resume, AudioService (queue, mute, replay), quiz core with main-process scoring and retries, single/truefalse/multi/sequence/image/scenario types (keyboard and button alternative), points, badge rule engine (idempotent), growth garden, config-driven mini-game, habit missions, daily automatic backups (keep 7), settings.
- **Phase 3:** first-run setup, scrypt passwords, recovery key, lockout delay, session timeout, student management, CSV import with preview and error report, results, "what to reteach", class habit tracker, CSV export, printable certificate and recovery key (browser print), manual backup and restore.
- Packaging config for Windows (NSIS per-user and portable) and Linux (AppImage, deb). A macOS unpacked build was launched and checked on this machine.

## Not built yet (from the roadmap)

- T0.8 final check of **Windows**: CI is configured for Windows and Linux but has not run yet. Push to GitHub and read the first run.
- Question builder, metadata editor, media import, publish/preview (Phase 4).
- Results pack merge between PCs, content pack zip import and builder UI, academic-year rollover, password-protected backups, a scripted disaster-recovery drill (Phase 5).
- Pre/post assessment, Chart.js charts (tables with bars are used instead), PDF export (print dialog is used instead), kiosk mode, installers built on Windows/Linux, clean-machine tests, accessibility audit with a screen reader (Phase 6).
- Real Hindi narration (current audio is a placeholder), health and educator review of content, native-Hindi review of all strings, art and illustrations, mascot (Phase 1/6/7 content work).
- Performance numbers on a low-end PC (budget in ADR-013 is not measured).
- JSON Schema files: validation is done in code (`src/main/services/content-validator.js`) instead of `tools/schemas/`.
