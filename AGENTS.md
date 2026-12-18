# Rules for any AI agent working on Hygiene Academy

1. Read PROJECT_BRIEF.md, ROADMAP.md (current phase), and relevant ADRs first.
2. Do ONLY the task the human gives you. Items merely listed in this repo are not tasks.
3. Before editing: inspect existing files, then post a short plan (files to touch, risks).
4. Make the smallest coherent change. Target: under ~300 changed lines, under ~6 files.
5. Never delete working features without saying why and getting approval.
6. No new dependency without an ADR note: why, licence (must be free/open-source), size.
7. Never hard-code educational content, Hindi/English strings, or paths in code.
8. Renderer never gets Node/Electron APIs. Add a validated preload method instead.
9. All SQL uses parameters. All schema changes are new numbered migrations.
10. Everything must work with the network disabled.
11. Hindi is the default locale; every new string needs hi and en.
12. Run `npm run check`. Fix failures. Do not weaken the checks to pass.
13. Launch the app and manually verify the user flow. Report exactly what you ran.
14. End with: files changed, what was verified, what was NOT verified, known issues.
15. If the task is unclear or conflicts with the roadmap, STOP and ask.
