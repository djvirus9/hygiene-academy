# Hygiene Academy

Free, offline-first hygiene and health learning app for Indian schools (Kindergarten to Class 8). Electron + SQLite, Hindi by default.

- Rules for contributors and AI agents: `AGENTS.md`
- Product brief: `PROJECT_BRIEF.md`
- Plan and tasks: `ROADMAP.md`
- Decisions: `docs/adr/`

## Commands
- `npm install` install dependencies
- `npm run check` lint, architecture check, content validation, tests (placeholders until later tasks)

## Run

```
npm install
npm start                # dev mode (draft sample content is visible)
npm run check            # lint, architecture check, content validation, unit and integration tests
npm run test:e2e         # Playwright end to end (launches the real app)
npm run build:win        # run on Windows
npm run build:linux      # run on Linux
```

Requires Node 22 or newer. See `STATUS.md` for what is built and what is not, and `docs/guides/` for teacher, IT and content guides.
