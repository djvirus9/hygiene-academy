# Hygiene Academy — Master Roadmap & AI Build Playbook (v3)

Principal-architect review of your roadmap, plus a rebuilt plan that any AI coding tool can follow from an empty folder.

## How to use this document

- Export this doc as Markdown and save it as `ROADMAP.md` in the repo root.
- Copy Part B into `PROJECT_BRIEF.md` and the rules in Part D into `AGENTS.md`.
- Give the AI tool ONE task from Part J at a time, using the prompt templates in Part N.
- Never ask any tool to "build the whole app". Small tasks, verified, committed.

---

## Part A — Architect's review of the current roadmap

### A1. Verdict

The architecture is sound: offline-first, Electron with a secure preload, SQLite with migrations, content separated from code, and small phases. Keep all of it. The gaps are not in the technical skeleton. They are in (1) things that are very expensive to add later (IDs, voice, hardware target), (2) the real-world school context (shared PCs, locked-down machines, no admin rights, no internet), and (3) whether the product actually changes hygiene behaviour, not just quiz scores.

### A2. What is strong (keep unchanged)

- Offline-first as a P0 rule, and optional connectivity only after the core is stable.
- Content/code separation with metadata-driven discovery.
- Stable IDs for classes (never translated names as identifiers).
- Secure Electron model: no Node in the renderer, narrow preload API.
- Numbered migrations, never a hand-made schema.
- Backup/restore treated as a real feature.
- The "What NOT to build yet" list and the rule against giving an AI agent a giant task.
- The manual-validation rule: launch the app and test the real flow after automated checks.

### A3. Gaps found, with the fix for each

**P0 = fix before writing feature code. P1 = fix in the phase shown. P2 = polish.**

1. **P0 — Voice narration is missing.** The roadmap lists narration as an optional accessibility item. For Kindergarten to Class 2, and for any low-reading-level child, audio is the interface. Fix: Hindi narration ON by default for every text screen and every lesson; mute is the opt-out; replay button everywhere; narration is pre-rendered at authoring time with a free offline TTS so old PCs do no heavy work.
2. **P0 — Hindi is "first-class" in words but not in the rules.** Fix: default locale is `hi`; every string and every content item must have Hindi before English; the content validator fails the build if Hindi is missing; core services must not assume Hindi (so other languages can be added later).
3. **P0 — IDs are not merge-safe.** Auto-increment integer IDs collide the moment two school PCs are combined (USB result merge, LAN hub, restore onto another PC). Fix: UUID text primary keys, a `device_id`, `created_at`/`updated_at`, and an append-only `activity_events` table from day one. This costs nothing now and avoids a painful rewrite later.
4. **P0 — Hardware and OS target is undefined.** Current Electron needs Windows 10 or newer (Windows 7/8 support ended at Electron 23). Many school PCs are older. Fix: write an ADR with a minimum spec and a performance budget (Part C), test on a low-end VM, and decide early what happens on unsupported PCs (see open decisions in Part O).
5. **P0 — Student identity on shared PCs.** Young children share computers and forget passwords. Fix: no student passwords. Flow is class, then roll number, then avatar/picture-PIN (optional, from Class 4). Auto-return to the gateway after inactivity. Kiosk mode on student PCs. Teacher actions always need teacher login.
6. **P0 — Backup arrives too late (Phase 4).** The first real student data would be unprotected for months. Fix: automatic rolling local backups (daily, keep 7, using SQLite's online backup) from the first student release. Manual export/restore stays in its own phase.
7. **P0 — Teacher account recovery.** Offline means no "forgot password" email. Fix: a recovery key shown once at setup, support for a second admin teacher, and a documented reset procedure.
8. **P1 — Behaviour change is not measured.** Hygiene education succeeds when habits change. Add real-world missions, a class habit tracker (for example "washed hands before lunch"), a pre/post assessment per class, and a teacher report on habit adoption.
9. **P1 — Fun and age-fit are under-specified.** Add age bands (K–2, 3–5, 6–8, Advanced), a restrained mascot as learning guide, a private per-student "growth garden", mini-games (handwashing sequence, germ spotter, safe-water sort, brushing timer), a daily mission, gentle streaks with no loss penalties, and certificates. Keep the professional, non-childish visual rules.
10. **P1 — No content production pipeline.** The roadmap defines the content format but not how content is made, checked, versioned or licensed. Add a validator CLI, versioned content packs with checksums, a narration pipeline, a provenance/licence register for every image, font, voice and model, and a health-expert review gate before school deployment.
11. **P1 — Curriculum alignment is unspecified.** Map modules to NCERT / State SCERT health and well-being competencies and school hygiene indicators, and confirm with practising teachers.
12. **P1 — Child privacy.** India's Digital Personal Data Protection Act, 2023 and its Rules treat data of under-18s specially (parental consent, limits on tracking), with some exemptions for educational institutions. Have the school or a legal adviser confirm the position. Regardless, design for minimum data: nickname or first name plus roll number only, no photos, no phone or address, no telemetry by default, optional password-protected exports, a Hindi privacy notice.
13. **P1 — Deployment reality.** School PCs are locked down (no admin rights), offline, and software arrives on USB. Add a per-user installer, a portable USB build, manual app and content update packs, and an "Export diagnostics" button.
14. **P1 — School operations are missing.** Add sections (A/B), CSV bulk student import, academic-year rollover with promotion, student transfer/archive, printable certificates and class reports (PDF), and a "what to reteach" view for teachers.
15. **P1 — Scope risk in the teacher phase.** Letting teachers create lessons and import video inside the app is a large build. Fix: V1 authoring is a question builder plus a metadata editor plus content-pack import. The full lesson/video editor stays developer/NGO tooling until proven necessary.
16. **P1 — No maintenance plan.** Electron/Chromium needs continuing security patches. Add version pinning, Dependabot, a quarterly Electron upgrade cycle and a release checklist. This directly serves your own "can we maintain it for years" test.
17. **P1 — Testing is mostly manual.** Add automated end-to-end tests (Playwright for Electron), an architecture checker, the content validator in CI, screenshot checks at three resolutions, and automated accessibility checks.
18. **P2 — Accessibility needs specifics.** Larger base size for Devanagari, Hindi captions, colour-blind-safe palette, reduced-motion, logical focus order, large touch targets, and Hindi screen-reader labels.
19. **P2 — Offline observability.** Rotating local logs, startup database integrity check, crash recovery, and diagnostics export for support.
20. **P2 — Governance and licensing.** Architecture decision records (ADRs), AGENTS.md rules, a task template, commit conventions, a code licence (MIT or Apache-2.0) and a content licence (for example CC BY-SA 4.0). Verify the licence of any TTS engine and each voice model before bundling.

### A4. Revised phase order

- Phase 0 — Foundation (secure shell, DB, migrations, IPC, checks)
- Phase 1 — Content system (schemas, loader, validator, sample pack, narration pipeline)
- Phase 2 — Student MVP (learning loop, narration, fun systems, automatic backups)
- Phase 3 — Teacher portal (auth, students, results, analytics, reports)
- Phase 4 — Authoring (question builder first, then metadata, then packs)
- Phase 5 — Backup, restore, USB merge, academic-year rollover
- Phase 6 — Hardening, accessibility, low-resource, installer, clean-machine tests
- Phase 7 — Pilot in one school, fix list, 1.0
- Phase 8 — Optional online and LAN features

---

## Part B — Project brief (paste into PROJECT\_BRIEF.md)

**Mission.** A free, offline-first hygiene and health learning platform for government and under-resourced schools in India, Kindergarten to Class 8 plus advanced modules.

**Users.**

- Student, Band A (K–2): cannot rely on reading. Audio-first, icon-driven, big targets.
- Student, Band B (Classes 3–5): reads simple Hindi, likes games and rewards.
- Student, Band C (Classes 6–8) and Advanced: needs a more mature tone. Must never look babyish.
- Teacher: non-technical, manages students, views results, maintains questions.
- Content creator (NGO or developer): produces lessons, narration and quizzes as packs.
- School IT person (often a teacher): installs, backs up, restores.

**Hard constraints.**

1. Fully offline. No feature may require internet.
2. Free and open-source tools only, for the app, content production and voice.
3. Hindi is the default language and is always present. Narration is on by default.
4. Content lives in files, never in application code.
5. Secure Electron: no Node in the renderer.
6. Runs on modest hardware (see budget in Part C).
7. Minimum personal data about children.
8. Simple, enjoyable, fun for kids, without looking childish for older students.

**Learning loop (V1).** Entry, then class, then roll number, then dashboard, then mission, then lesson (with narration), then quiz or game, then feedback, then points and badge, then progress saved, then next mission.

**Non-goals for V1.** Cloud accounts, mobile app, AI tutor, multiplayer, online leaderboards, payments, automatic translation APIs, complex animation, a UI framework.

**Definition of success.** A teacher in a school with no internet installs from USB, enrols a class, and students complete missions with Hindi narration. The teacher sees which topics are weak, and school data survives a PC failure.

---

## Part C — Architecture decisions (ADRs)

Record each as `docs/adr/NNN-title.md` when implementing. Change one only with a new ADR.

- **ADR-001 UI stack.** Electron, plain HTML/CSS and ES modules. No React/Vue/etc. Pin exact versions in `package.json` and commit the lockfile. At project start, pick the current stable Electron version and write it into the ADR.
- **ADR-002 Database.** SQLite through `better-sqlite3` (synchronous, main process only). On open: `PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA integrity_check` at startup. Migrations are numbered SQL files tracked in a `schema_migrations` table. Backups use the library's online backup API, not file copy. Use `electron-builder install-app-deps` (or equivalent) so the native module matches Electron.
- **ADR-003 Identifiers and time.** Primary keys are UUID text from `crypto.randomUUID()`. Class levels use stable slug IDs (`kindergarten`, `class-1` … `class-8`, `advanced`). Timestamps are ISO-8601 UTC text. Every row written by the app records `device_id`. Fixed content IDs (modules, questions in packs) are stable slugs.
- **ADR-004 Electron security.** `nodeIntegration:false`, `contextIsolation:true`, `sandbox:true`. Strict Content-Security-Policy (no remote scripts, no inline script). Deny `window.open` and block navigation away from the app. Serve content through a custom protocol (for example `app-media://`) that resolves only inside the content directory and rejects path traversal. DevTools disabled in production builds. All IPC handlers validate their input and return a uniform result envelope.
- **ADR-005 Passwords.** Teacher passwords hashed with Node's built-in `crypto.scrypt` with a per-user salt. No extra dependency. Recovery key stored as a hash.
- **ADR-006 Internationalisation.** JSON dictionaries per locale, stable keys, fallback chain `hi → en`. Default `hi`. Content text uses `{ "hi": "…", "en": "…" }` maps. Never use display text as an identifier.
- **ADR-007 Narration.** Pre-rendered audio files per narratable item (`audio-hi.mp3`, optionally `audio-en.mp3`). Mono MP3, about 64 kbps, 22.05 or 24 kHz. One central `AudioService` handles play, replay, mute, queueing and stopping on navigation. Generation uses a free offline TTS at authoring time, never on the school PC. Candidates: AI4Bharat Indic Parler-TTS (best Hindi quality, heavier) or Piper (lighter). Verify the engine and each voice's licence before bundling.
- **ADR-008 Video.** MP4, H.264 video, AAC audio, 720p, target about 1 Mbps, at most about 30 MB per lesson. Optional 480p `lesson-low.mp4`. Captions as WebVTT (`hi`, `en`). Standard HTML5 `<video>`.
- **ADR-009 Assets.** Charts: Chart.js. Icons: Lucide, copied locally as SVG. Fonts: Noto Sans Devanagari and Noto Sans, bundled locally (SIL OFL). Illustrations: flat vector SVG, no text baked into artwork, no human characters in ambient backgrounds.
- **ADR-010 Packaging.** `electron-builder`. Windows: per-user NSIS installer (no admin rights) and a portable build for USB. Linux: AppImage or deb. No auto-update in V1. Updates arrive as manual packs.
- **ADR-011 Testing.** Unit and integration: Node's built-in test runner (or Vitest). End-to-end: Playwright with Electron. Accessibility: axe-core. Content: the custom validator. All run from one `npm run check`.
- **ADR-012 Licensing.** Code under MIT or Apache-2.0. Content under CC BY-SA 4.0 (or your choice). A `docs/provenance.md` register lists every third-party asset, font, voice and model with its licence.
- **ADR-013 Target hardware and performance budget.**
  - Minimum: Windows 10 64-bit, 4 GB RAM, dual-core CPU, 1024×768 display, no GPU needed.
  - Also supported: a mainstream Linux distribution.
  - Budgets: cold start 8 s or less; idle memory 300 MB or less; page transitions 200 ms or less; no continuous animation; installed size without content 250 MB or less.
  - Test at 1024×768, 1366×768 and 1920×1080.

---

## Part D — Repository, scripts and AI-agent rules

### D1. Repository layout

```
hygiene-academy/
├── AGENTS.md                  # rules for any AI agent (see D3)
├── PROJECT_BRIEF.md           # Part B
├── ROADMAP.md                 # this document
├── CHANGELOG.md
├── docs/
│   ├── adr/                   # decisions
│   ├── provenance.md          # licences of assets/fonts/voices/models
│   └── manual-test-checklists/
├── src/
│   ├── main/                  # Electron main process
│   │   ├── main.js
│   │   ├── window.js          # secure BrowserWindow, CSP, navigation guards
│   │   ├── protocol.js        # app-media:// handler
│   │   ├── config.js          # paths, portable mode, device_id
│   │   ├── logger.js
│   │   ├── db/
│   │   │   ├── database.js
│   │   │   ├── migrate.js
│   │   │   └── migrations/    # 001_*.sql, 002_*.sql ...
│   │   ├── ipc/               # one file per domain, plus register.js
│   │   └── services/          # students, content, quiz, progress, badges,
│   │                          # auth, reports, backup, export
│   ├── preload/preload.js     # the only bridge; explicit methods only
│   ├── shared/                # pure JS used by both sides (validators, scoring rules)
│   └── renderer/
│       ├── index.html
│       ├── css/               # tokens.css, base.css, components/, scenes/
│       ├── js/                # app.js, router.js, state.js, audio.js, views/
│       ├── i18n/              # hi.json, en.json
│       └── assets/            # fonts, icons, illustrations (local only)
├── content/                   # lesson and quiz packs (see Part F)
├── tools/                     # validate-content, build-pack, narrate, arch-check
├── tests/                     # unit/, integration/, e2e/
├── data/                      # runtime only, git-ignored
└── package.json
```

### D2. Required npm scripts

- `npm start` — launch the app in dev mode.
- `npm run check` — runs, in order: lint, architecture check, content validation, unit and integration tests. Must pass before any commit.
- `npm run test:e2e` — Playwright end-to-end tests.
- `npm run build:win` / `npm run build:linux` — packaging.
- `npm run content:validate` — validator only.
- `npm run db:migrate` — apply migrations to a dev database.

The **architecture checker** (`tools/arch-check`) must fail on: `require`/`import` of Node modules inside `src/renderer`; `nodeIntegration:true`; hard-coded absolute or machine paths; hard-coded pixel positions in JS for layout; educational text inside JS; network calls (`http`, `https`, `fetch` to remote URLs) in core code; and duplicated asset-loading logic.

### D3. AGENTS.md — copy this text

```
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
```

### D4. Git and task discipline

- Branches: `main` (always working), `dev`, and `task/T2.4-lesson-player` per task. Merge to `dev` after the checks and manual test pass. Tag releases from `main`.
- Commit style: `T2.4: lesson player with narration` (task id first).
- One task equals one branch equals one pull request or merge. Keep a `CHANGELOG.md` entry per task.
- Every task has acceptance criteria (Part J). A task is done only when every criterion is verified, not when the code merely runs.

---

## Part E — Data model (migration 001)

**Rules.** UUID text primary keys. Timestamps are ISO-8601 UTC text. Every JSON text column is guarded by `json_valid()`. Student, question and module rows are soft-deleted via `status`, never physically deleted. `activity_events` is append-only (no UPDATE or DELETE). Foreign keys are on. An AI tool may refine column details in later migrations, but must keep these tables, names and constraints.

```sql
-- 001_core.sql
CREATE TABLE schema_migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL);
-- settings keys: device_id, school_name, default_locale('hi'), narration_default('on'),
--   allow_self_registration, inactivity_timeout_sec, data_version

CREATE TABLE class_levels (
  id TEXT PRIMARY KEY,   -- kindergarten, class-1 .. class-8, advanced
  sort_order INTEGER NOT NULL,
  age_band TEXT NOT NULL CHECK (age_band IN ('A','B','C','ADV'))
);
CREATE TABLE academic_years (
  id TEXT PRIMARY KEY, label TEXT NOT NULL, is_current INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE sections (
  id TEXT PRIMARY KEY,
  class_level_id TEXT NOT NULL REFERENCES class_levels(id),
  academic_year_id TEXT NOT NULL REFERENCES academic_years(id),
  name TEXT NOT NULL,    -- 'A', 'B'
  UNIQUE (class_level_id, academic_year_id, name)
);
CREATE TABLE students (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,   -- first name or nickname only
  roll_number TEXT NOT NULL,
  section_id TEXT NOT NULL REFERENCES sections(id),
  avatar_id TEXT, pin_hash TEXT, preferred_locale TEXT,
  total_points INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived','transferred')),
  device_id TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  UNIQUE (section_id, roll_number)
);
CREATE TABLE teachers (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL, recovery_hash TEXT,
  role TEXT NOT NULL DEFAULT 'teacher' CHECK (role IN ('teacher','admin')),
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);

-- content index (files are the source of truth; this is a cache plus teacher content)
CREATE TABLE modules (
  id TEXT PRIMARY KEY,   -- stable slug, e.g. class-4-handwashing-01
  class_level_id TEXT NOT NULL REFERENCES class_levels(id),
  family TEXT NOT NULL CHECK (family IN ('hand','water','dental','food','personal','school','habits')),
  sort_order INTEGER NOT NULL, version INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft','published','retired')),
  source TEXT NOT NULL CHECK (source IN ('pack','teacher')),
  content_hash TEXT, path TEXT NOT NULL, indexed_at TEXT NOT NULL
);
CREATE TABLE module_items (
  id TEXT PRIMARY KEY,
  module_id TEXT NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('video','reading','quiz','game','activity','habit')),
  ref TEXT NOT NULL
);
CREATE TABLE questions (
  id TEXT PRIMARY KEY, module_id TEXT NOT NULL REFERENCES modules(id),
  type TEXT NOT NULL CHECK (type IN ('single','multi','truefalse','image','sequence','match','scenario')),
  difficulty INTEGER NOT NULL DEFAULT 1 CHECK (difficulty BETWEEN 1 AND 3),
  points INTEGER NOT NULL DEFAULT 10, position INTEGER NOT NULL DEFAULT 0,
  text_json TEXT NOT NULL CHECK (json_valid(text_json)),
  explanation_json TEXT CHECK (explanation_json IS NULL OR json_valid(explanation_json)),
  media_json TEXT CHECK (media_json IS NULL OR json_valid(media_json)),
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft','published','inactive')),
  source TEXT NOT NULL CHECK (source IN ('pack','teacher')),
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE question_options (
  id TEXT PRIMARY KEY,
  question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  text_json TEXT NOT NULL CHECK (json_valid(text_json)),
  media_json TEXT CHECK (media_json IS NULL OR json_valid(media_json)),
  is_correct INTEGER NOT NULL DEFAULT 0,
  order_index INTEGER    -- correct position for 'sequence' questions
);

-- learning records
CREATE TABLE attempts (
  id TEXT PRIMARY KEY, student_id TEXT NOT NULL REFERENCES students(id),
  module_id TEXT NOT NULL REFERENCES modules(id),
  kind TEXT NOT NULL DEFAULT 'quiz' CHECK (kind IN ('quiz','pre','post','game')),
  started_at TEXT NOT NULL, finished_at TEXT,
  score INTEGER NOT NULL DEFAULT 0, max_score INTEGER NOT NULL DEFAULT 0,
  device_id TEXT NOT NULL
);
CREATE TABLE attempt_answers (
  id TEXT PRIMARY KEY,
  attempt_id TEXT NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL REFERENCES questions(id),
  response_json TEXT NOT NULL CHECK (json_valid(response_json)),
  is_correct INTEGER NOT NULL, time_ms INTEGER, answered_at TEXT NOT NULL
);
CREATE TABLE progress (
  student_id TEXT NOT NULL REFERENCES students(id),
  module_id TEXT NOT NULL REFERENCES modules(id),
  status TEXT NOT NULL CHECK (status IN ('not_started','in_progress','completed')),
  best_score INTEGER NOT NULL DEFAULT 0, last_activity_at TEXT, completed_at TEXT,
  PRIMARY KEY (student_id, module_id)
);
CREATE TABLE badges (
  id TEXT PRIMARY KEY, rule_json TEXT NOT NULL CHECK (json_valid(rule_json)),
  name_json TEXT NOT NULL, description_json TEXT NOT NULL, icon TEXT NOT NULL
);
CREATE TABLE student_badges (
  student_id TEXT NOT NULL REFERENCES students(id),
  badge_id TEXT NOT NULL REFERENCES badges(id),
  awarded_at TEXT NOT NULL, PRIMARY KEY (student_id, badge_id)
);
CREATE TABLE garden_items (   -- private growth garden; items only ever grow
  student_id TEXT NOT NULL REFERENCES students(id), item_id TEXT NOT NULL,
  stage INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL,
  PRIMARY KEY (student_id, item_id)
);

-- real-world habits
CREATE TABLE habits (
  id TEXT PRIMARY KEY, label_json TEXT NOT NULL, icon TEXT NOT NULL
);
CREATE TABLE habit_logs (
  id TEXT PRIMARY KEY, habit_id TEXT NOT NULL REFERENCES habits(id),
  section_id TEXT NOT NULL REFERENCES sections(id),
  student_id TEXT REFERENCES students(id),   -- NULL = whole-class tick
  log_date TEXT NOT NULL, done INTEGER NOT NULL,
  recorded_by TEXT REFERENCES teachers(id), device_id TEXT NOT NULL
);

-- audit and operations
CREATE TABLE activity_events (   -- append-only; basis for analytics and later sync
  id TEXT PRIMARY KEY, student_id TEXT, teacher_id TEXT,
  type TEXT NOT NULL,
  payload_json TEXT CHECK (payload_json IS NULL OR json_valid(payload_json)),
  occurred_at TEXT NOT NULL, device_id TEXT NOT NULL
);
CREATE TABLE backups_log (
  id TEXT PRIMARY KEY, created_at TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('auto','manual','pre-restore')),
  path TEXT NOT NULL, size_bytes INTEGER, status TEXT NOT NULL
);

CREATE INDEX idx_students_section ON students(section_id, status);
CREATE INDEX idx_attempts_student ON attempts(student_id, module_id);
CREATE INDEX idx_answers_question ON attempt_answers(question_id, is_correct);
CREATE INDEX idx_events_time ON activity_events(occurred_at);
CREATE INDEX idx_modules_class ON modules(class_level_id, status, sort_order);
```

**Seed data (migration 002).** The ten class levels with age bands: kindergarten, class-1 and class-2 are band A; class-3, class-4 and class-5 are band B; class-6, class-7 and class-8 are band C; advanced is ADV. Also one current academic year, default settings, the badge definitions (Part I) and the habit definitions.

**Later migrations.** `003` content-index views if needed, `004` teacher recovery fields, `005` export/import bookkeeping, and a `sync_queue` table only in Phase 8.

---

## Part F — Content system

### F1. Folder layout

```
content/
  class-4/
    module-01-clean-hands/
      module.json            # metadata and ordered items
      quiz.json              # questions
      lesson.mp4             # H.264 720p
      lesson-low.mp4         # optional 480p
      captions-hi.vtt
      captions-en.vtt
      thumbnail.svg
      audio/                 # narration, one file per narratable text
        intro.hi.mp3
        q001.hi.mp3
        q001-exp.hi.mp3
      audio-manifest.json    # text hash per audio file (detects stale audio)
```

### F2. module.json (example)

```json
{
  "schemaVersion": 1,
  "id": "class-4-handwashing-01",
  "classLevel": "class-4",
  "family": "hand",
  "order": 1,
  "version": 1,
  "status": "published",
  "title": { "hi": "स्वच्छ हाथ", "en": "Clean Hands" },
  "description": {
    "hi": "जानिए कि हाथ कब और कैसे धोने चाहिए।",
    "en": "Learn when and how to wash your hands."
  },
  "thumbnail": "thumbnail.svg",
  "items": [
    { "type": "video", "file": "lesson.mp4", "lowFile": "lesson-low.mp4",
      "captions": { "hi": "captions-hi.vtt", "en": "captions-en.vtt" } },
    { "type": "reading", "key": "intro",
      "text": { "hi": "खाना खाने से पहले हाथ धोना हमें बीमारियों से बचाता है।",
                "en": "Washing hands before eating protects us from illness." },
      "audio": { "hi": "audio/intro.hi.mp3" } },
    { "type": "quiz", "file": "quiz.json" },
    { "type": "habit", "habitId": "handwash-before-eating" }
  ],
  "review": { "educator": "", "healthReviewer": "", "reviewedOn": "" }
}
```

### F3. quiz.json (example with two question types)

```json
{
  "schemaVersion": 1,
  "moduleId": "class-4-handwashing-01",
  "passPercent": 60,
  "questions": [
    {
      "id": "c4-hw-001", "type": "single", "difficulty": 1, "points": 10,
      "text": { "hi": "खाना खाने से पहले हमें क्या करना चाहिए?",
                "en": "What should we do before eating?" },
      "audio": { "hi": "audio/q001.hi.mp3" },
      "options": [
        { "id": "a", "correct": true,
          "text": { "hi": "साबुन से हाथ धोना", "en": "Wash hands with soap" } },
        { "id": "b", "correct": false,
          "text": { "hi": "हाथ पोंछ लेना", "en": "Just wipe hands" } }
      ],
      "explanation": {
        "hi": "साबुन कीटाणुओं को हाथ से हटा देता है। सिर्फ़ पोंछने से ऐसा नहीं होता।",
        "en": "Soap removes germs from hands. Wiping does not."
      },
      "audioExplanation": { "hi": "audio/q001-exp.hi.mp3" }
    },
    {
      "id": "c4-hw-002", "type": "sequence", "difficulty": 2, "points": 20,
      "text": { "hi": "हाथ धोने के कदम सही क्रम में लगाइए।",
                "en": "Put the hand-washing steps in the right order." },
      "options": [
        { "id": "s1", "order": 1, "text": { "hi": "हाथ गीले करें", "en": "Wet hands" } },
        { "id": "s2", "order": 2, "text": { "hi": "साबुन लगाकर मलें", "en": "Lather with soap" } },
        { "id": "s3", "order": 3, "text": { "hi": "साफ़ पानी से धोएं", "en": "Rinse with clean water" } }
      ]
    }
  ]
}
```

### F4. Content validator (tools/validate-content) must fail on

- Invalid JSON, wrong `schemaVersion`, or failure against the JSON Schemas in `tools/schemas/`.
- Duplicate module or question IDs, or an ID that does not match its folder or file.
- Missing Hindi text on any title, description, question, option or explanation (English alone is a failure).
- Missing media: video, captions, thumbnail.
- Missing narration: any narratable text without its `audio.hi` file, or a stale file (text hash differs from `audio-manifest.json`).
- A `single` question without exactly one correct option; a `multi` question with no correct option; a `sequence` question with gaps or duplicates in `order`; fewer than two options.
- Audio outside spec (not mono MP3, bitrate above about 80 kbps), video above the size budget, or a thumbnail that is not SVG or WebP.
- A `published` module with an incomplete `review` block.
- Any file path that escapes the module folder.

The validator prints a plain list (file, problem, how to fix) and exits non-zero. It also runs inside content-pack import.

### F5. Content packs (USB distribution)

A pack is a `.zip` containing `pack.json` and the content folders.

```json
{
  "packId": "ha-core-class-4",
  "version": "1.0.0",
  "minAppVersion": "0.2.0",
  "locales": ["hi", "en"],
  "license": "CC-BY-SA-4.0",
  "files": { "class-4/module-01-clean-hands/module.json": "<sha256>" }
}
```

Import steps: validate the pack, verify every checksum, check `minAppVersion`, copy to a staging folder, run the content validator, swap in atomically, re-index. A failed import changes nothing. Teacher-created content is never overwritten by a pack.

### F6. Review gate

Status flow: `draft`, then educator-reviewed, then health-reviewed, then `published`. The `review` block records who and when. Official school deployment uses only `published` content.

### F7. Narration pipeline (tools/narrate)

1. Read every narratable text: readings, questions, helpful options, explanations, feedback phrases.
2. Generate Hindi audio with the chosen free offline TTS. Convert to mono MP3 at about 64 kbps.
3. Write the file under `audio/` and record the text hash in `audio-manifest.json`.
4. Re-running regenerates only items whose text changed.
5. A native Hindi speaker reviews a sample of every batch for pronunciation and tone before publishing.

---

## Part G — IPC and API contract

**Envelope.** Every method returns `{ ok: true, data }` or `{ ok: false, error: { code, messageKey, details? } }`. Error codes: `VALIDATION`, `NOT_FOUND`, `CONFLICT`, `UNAUTHORIZED`, `FORBIDDEN`, `DB_ERROR`, `CONTENT_INVALID`, `INTERNAL`. The UI shows `messageKey` through i18n, never raw errors.

**Rules.**

- The preload exposes one object, `window.api`, with explicit methods only. No generic "invoke any channel" helper.
- Channels are named `domain:action`. Every handler validates its input using validators in `src/shared/validators`.
- Scoring and correctness are decided in the main process, never in the renderer.
- Teacher sessions live in the main process (an opaque token with an inactivity timeout). The renderer stores no credentials.
- Media is requested by ID and resolved by the `app-media://` protocol. The renderer never builds file paths.

**Methods by namespace.**

- `app`: `getInfo`, `getSettings`, `setSetting` (allow-listed keys only), `getConnectivity` (informational only), `exportDiagnostics`.
- `students`: `listClasses`, `listSections`, `listRollNumbers(sectionId)`, `findByRoll`, `selfRegister` (only if enabled), `verifyPin`, `getProfile`, `updatePreferences`.
- `content`: `listModules(classLevelId)`, `getModule(id)`, `getQuestions(moduleId)`, `getMediaUrl(ref)`.
- `learning`: `startAttempt`, `submitAnswer`, `finishAttempt`, `getProgress`, `getBadges`, `getGarden`, `logHabit`.
- `auth`: `setupFirstTeacher`, `login`, `logout`, `resetWithRecoveryKey`, `changePassword`.
- `teacher` (login required): `students.*` (create, update, archive, importCsv, promoteYear), `results.*` (byStudent, bySection, byQuestion), `analytics.*`, `questions.*` (create, update, duplicate, deactivate, reorder, preview), `habits.*`, `reports.export` (CSV, PDF), `certificates.print`.
- `backup` (teacher login): `create`, `list`, `restore`, `exportResultsPack`, `importResultsPack`, `importContentPack`.

---

## Part H — Language and voice

### H1. Dictionary format

`src/renderer/i18n/hi.json` and `en.json` use flat, stable keys such as `gateway.newStudent` and `quiz.feedback.notQuite`. A missing `hi` key fails `npm run check`. A missing `en` key only warns. Lookup falls back from `hi` to `en`, and shows the raw key in development only. Numbers and dates go through `Intl`, with a user setting for Devanagari or Latin digits.

### H2. Hindi tone guide

- Spoken, simple, short sentences. Warm, never scolding.
- Prefer everyday words over formal or Sanskritised ones.
- No word-for-word machine translation. A native Hindi-speaking teacher reviews every user-facing string.
- Correct answer: "शाबाश! बिल्कुल सही उत्तर!"
- Not yet correct: "अभी सही उत्तर नहीं है। आइए समझते हैं।" Never a bare "गलत".

### H3. AudioService behaviour

- Set the window's `autoplayPolicy` to `no-user-gesture-required` so narration can play on screen load.
- Narration plays automatically on lessons, questions, feedback and key screens. A persistent speaker button mutes or unmutes. A replay button sits next to every narrated text.
- Mute is remembered per device and per student.
- Navigation stops current audio. Audio is queued, never overlapped.
- If a file is missing, show the replay icon as disabled and log a warning. The screen still works.
- Discoverable, not nagging: no repeated prompts and no looping.

---

## Part I — Experience and design system

### I1. Age bands

- **Band A (K–2).** Audio-first. Icon and picture buttons, almost no reading. Targets at least 64 px. One idea per screen. Games over quizzes.
- **Band B (Classes 3–5).** Short Hindi text with audio. Quizzes plus games. Growth garden and badges are central.
- **Band C (Classes 6–8) and Advanced.** Calmer palette, more text, scenario questions, real-world missions, less mascot. Must not feel babyish.

The band is derived from the class and changes density, tone, font size and which fun systems appear.

### I2. Screens

1. Splash (about 3 seconds, once per launch).
2. Gateway: New student or Existing student.
3. Class picker, then roll-number picker (large grid). Optional avatar or picture-PIN from Class 4 up.
4. Student dashboard: mission map, daily mission, garden, points.
5. Mission page: ordered items (lesson, reading, quiz or game, habit).
6. Lesson player: video with captions, narration controls, low-quality option.
7. Quiz and games.
8. Result: score, feedback, points, new badge or garden growth.
9. Settings: language, narration, text size, reduced motion.
10. Teacher area: separate entry, requires login.

### I3. Tokens and accessibility floor

- Minimum touch target 48 px (64 px for Band A). Body text at least 18 px at 1024 px width. Devanagari about 10 percent larger than Latin at the same visual size.
- Contrast at least WCAG AA (4.5:1 for text). Colour is never the only signal. Colour-blind-safe palette.
- Motion at most 200 ms, no continuous animation, plus a reduced-motion setting that removes it.
- Full keyboard navigation with a visible focus ring. Hindi labels for assistive technology.
- Layout uses CSS Grid, `clamp()` and container queries. No pixel positions set in JavaScript.

### I4. Visual rules (anti-childish guardrails)

- Flat vector (SVG) scenes on a calm palette with a neutral base.
- No text baked into artwork. No glossy 3D renders, no big-eyed toy-proportioned characters, no human characters in ambient backgrounds.
- The mascot is a small learning guide, never the centre of the screen. Character choice lives in a separate step.
- Scenes use three layers: background, mid-ground, and a reserved UI safe zone that artwork must not enter.
- Every new image passes a human review against these rules before it enters the repo.

### I5. Fun systems (keep restrained)

- **Growth garden.** Private to each student. Plants grow with completed missions and good habits. It only ever grows, never shrinks.
- **Badges.** Meaningful and rule-based: Scholar (विद्वान), Achiever (उपलब्धि विशेषज्ञ), Clean Hands Champion (स्वच्छ हाथ चैंपियन), Water Guardian (जल संरक्षक), Smile Champion (मुस्कान चैंपियन), Healthy Choice (स्वस्थ विकल्प), School Guardian (विद्यालय संरक्षक), Hygiene Hero (स्वच्छता नायक). Rules live in `badges.rule_json`, not in code.
- **Mini-games.** Handwashing sequence, Germ Spotter (find hygiene mistakes in a scene), Safe or Unsafe Water sort, Brushing timer, Healthy plate. Each is configuration-driven so new content needs no code.
- **Daily mission.** One small suggested activity.
- **Gentle streaks.** A pause is never a reset. Returning shows "वापसी पर स्वागत!".
- **Class challenge.** The teacher starts an offline class-wide goal. It never ranks individual children.
- **Certificates.** Printable, per module or class.
- **Feedback.** Three parts: acknowledge, explain why, offer a retry. Retries are always allowed. Points reward effort and improvement.

### I6. Teacher interface principles

Simple Hindi and English words, no technical terms, one screen per job, large tables, and a prominent "what to reteach" list showing the most-missed questions and weakest modules.

---

## Part J — Phased build plan (agent-sized tasks)

Each task is one branch and one review. Give a tool exactly one task at a time. "Done when" lists the acceptance criteria. After the automated checks pass, always launch the app and verify the flow by hand.

Version map: v0.1 = Phase 0, v0.2 = Phases 1–2, v0.3 = Phase 3, v0.4 = Phase 4, v0.5 = Phase 5, v0.9 = Phase 6, v1.0 = Phase 7.

### Phase 0 — Foundation (v0.1)

**T0.1 Repository bootstrap.** Git repo, `.gitignore` (data, backups, node\_modules, dist), LICENSE, `.editorconfig`, `.nvmrc`, `package.json` with pinned versions, the folder skeleton from D1, README, AGENTS.md, PROJECT\_BRIEF.md, ROADMAP.md, ADR stubs. **Done when:** `npm install` is clean and `npm run check` exists and passes (placeholder steps allowed).

**T0.2 Secure Electron shell.** `main.js`, `window.js`, a stub preload, strict CSP, navigation and `window.open` guards, DevTools disabled in production, single-instance lock, `autoplayPolicy`, and the `app-media://` protocol that rejects path traversal. **Done when:** the app opens a page; an automated test proves `require` and `process` are undefined in the renderer; navigating to an external URL is blocked.

**T0.3 Config, paths and logging.** `config.js` (data directory, portable mode when a marker file sits next to the executable, one-time `device_id`), `logger.js` with rotation (for example 5 files of about 1 MB). **Done when:** logs are written and rotate; portable mode keeps all data in a local folder.

**T0.4 Migration runner and DB service.** `migrate.js` and `database.js`: WAL, foreign keys on, integrity check at start, each migration in a transaction, refuse to open a database newer than the app understands with a clear message. **Done when:** tests prove an empty DB reaches the latest schema, re-running is a no-op, and a failing migration rolls back.

**T0.5 Schema 001 and seed 002.** Exactly Part E. **Done when:** tests confirm the unique roll constraint, `json_valid` rejection, foreign-key enforcement, and the ten seeded class levels.

**T0.6 IPC framework.** `ipc/register.js`, shared validators, result envelope, error mapper, and `window.api.app.getInfo`. **Done when:** invalid input returns `VALIDATION`; unknown channels are not reachable from the renderer; every handler has a test.

**T0.7 Architecture checker and CI.** `tools/arch-check` with the rules in D2, a GitHub Actions workflow that runs `npm run check`, and Dependabot for npm and Actions. **Done when:** adding `require('fs')` to the renderer makes the check fail.

**T0.8 Renderer bootstrap.** `index.html`, `tokens.css`, `base.css`, bundled Noto fonts, the i18n loader (Hindi default), a router skeleton, an AudioService skeleton. **Done when:** Hindi renders correctly at 1024×768, 1366×768 and 1920×1080, and the app runs with the network disabled.

**Exit criteria v0.1.** App launches cleanly, migrations work from an empty database, the renderer has no Node access, `npm run check` passes in CI, and the app works fully offline.

### Phase 1 — Content system (v0.2a)

**T1.1 JSON Schemas and validator CLI.** Implement every rule in F4 with a unit test per rule. **Done when:** a deliberately broken sample fails with a clear message for each rule.

**T1.2 Content loader and indexer.** Scan `content/`, validate, and upsert modules, items, questions and options. Idempotent; skips unchanged content by hash; marks removed modules `retired`. **Done when:** adding a module folder makes it appear after re-index with no code change.

**T1.3 Media through the protocol.** `content.getMediaUrl`, captions, audio and thumbnails via `app-media://`. **Done when:** a traversal attempt is rejected and a missing file yields a graceful error.

**T1.4 Sample pack.** One class (Class 4) with two modules, a short placeholder lesson video, placeholder narration, and about ten questions across single, true/false and sequence types. **Done when:** the validator passes.

**T1.5 Narration tool.** `tools/narrate` with a pluggable engine adapter, install notes for the chosen offline TTS, mono 64 kbps output, and the manifest hashing from F7. **Done when:** changing one sentence regenerates only that clip.

**T1.6 Pack builder and importer (CLI).** Build a zip with checksums; import with a dry-run mode. **Done when:** a tampered file is detected and the import changes nothing.

**Exit criteria.** `npm run content:validate` passes and the app lists modules from files with the network disabled.

### Phase 2 — Student MVP (v0.2)

**T2.1 Entry flow.** Splash, gateway, class picker, roll-number picker, self-registration (only if enabled in settings), return to gateway after inactivity. **Done when:** a student reaches the dashboard by class and roll; an unknown roll shows a friendly message with audio.

**T2.2 Picture-PIN (Class 4 and up).** Optional icon PIN stored hashed; after five failures ask for the teacher. **Done when:** the lockout works and survives restart.

**T2.3 Dashboard and mission map.** Modules by class and band with progress states and a daily-mission placeholder. **Done when:** progress states reflect saved data after restart.

**T2.4 Lesson player.** Video, captions, low-quality variant, narration controls, resume position, graceful handling of missing media. **Done when:** a lesson plays offline and resumes where it stopped.

**T2.5 AudioService complete.** Auto-narration, persistent mute, replay buttons, queueing, stop on navigation. **Done when:** no overlapping audio under rapid navigation and the mute setting persists.

**T2.6 Quiz core.** Single and true/false questions, main-process scoring, the three-part feedback, retries, a results screen, saved attempts and answers, activity events. **Done when:** scores persist across restart and the renderer cannot alter a score.

**T2.7 Remaining question types.** Multi, image, sequence (drag and a keyboard/tap alternative), match and scenario. **Done when:** each type is playable with keyboard only.

**T2.8 Points, progress and badges.** Rule engine reading `badges.rule_json`; idempotent awarding; badge screen. **Done when:** a badge is awarded once and only once.

**T2.9 Growth garden.** Private SVG garden that grows with completions and habits and never shrinks. **Done when:** garden state persists and no action reduces it.

**T2.10 Mini-game framework and first game.** Configuration-driven; first game is the handwashing sequence. **Done when:** a new game config loads without a code change.

**T2.11 Real-world missions.** A mission item with a take-home prompt and a self-tick, shown as a habit. **Done when:** ticks are stored as events and visible to the teacher later.

**T2.12 Automatic rolling backups.** Daily on launch or exit using SQLite's online backup, keep seven, record in `backups_log`. **Done when:** force-quitting mid-session loses no committed data, a backup exists, and a restore by hand opens correctly.

**T2.13 Settings and accessibility basics.** Language, narration, text size, reduced motion, all persisted. **Done when:** every setting takes effect immediately and after restart.

**T2.14 Student MVP validation.** Full manual checklist offline, Playwright test of the entire learning loop, performance measured on a low-end VM against the budget. **Done when:** checklist signed off and the budget is met.

**Exit criteria v0.2.** A student completes a Hindi-narrated lesson and quiz entirely offline, earns points, and the result survives restart.

### Phase 3 — Teacher portal (v0.3)

**T3.1 First-run setup and teacher auth.** First-launch wizard creates the first admin teacher. Passwords hashed with scrypt. Session token held in the main process with an inactivity timeout. Show a recovery key once, with a print option. Allow a second admin. **Done when:** wrong password, lockout delay, timeout and recovery-key reset all work and no credential is visible to the renderer.

**T3.2 Teacher shell.** Separate entry point, navigation, role guards, Hindi and English. **Done when:** a non-logged-in user cannot reach any teacher method through `window.api`.

**T3.3 Student management.** List, filter and search by section; create, edit and archive; reset PIN; manage sections; CSV import with a preview and an error report. **Done when:** a 40-row CSV with two bad rows imports 38 and reports the two clearly.

**T3.4 Results views.** Per student, per section, per module, with last activity. **Done when:** numbers match the raw attempts in the database.

**T3.5 Analytics and reteach list.** Chart.js, local only. Class overview, strongest and weakest modules, most-missed questions with percent correct, and a "what to reteach" list. **Done when:** the reteach list reflects new attempts immediately.

**T3.6 Habit tracker.** Class-level daily tick and an adoption chart. **Done when:** ticks are stored with date and recorded-by and shown in the report.

**T3.7 Pre/post assessment.** Define a pre and post quiz per module or class and show the learning gain. **Done when:** a class report shows average before, after and change.

**T3.8 Exports and printing.** CSV results, PDF class report, and certificates, with Hindi fonts embedded. **Done when:** printed output shows Devanagari correctly.

**T3.9 Teacher validation.** Manual checklist and Playwright flow. **Exit criteria v0.3.** A teacher sets up, enrols a class from CSV, sees who is struggling and what to reteach, and exports a report, all offline.

### Phase 4 — Authoring (v0.4)

**T4.1 Question builder.** Create, edit, duplicate, deactivate and reorder questions; types single, true/false, image and sequence first; live preview; the same validation rules as the content validator; stored with `source = teacher`. **Done when:** a teacher adds a question and a student sees it, with no code edit.

**T4.2 Hindi-first forms.** Hindi required, English optional. Teacher-created text has no pre-rendered narration: show a clear "no audio" state, and allow importing a teacher-recorded MP3 within the audio spec. **Done when:** the form blocks saving without Hindi.

**T4.3 Module metadata editor.** Titles, descriptions, status (draft or published), assigning questions to modules. **Done when:** drafts never appear to students.

**T4.4 Media import.** Images, audio and optional video with type, size and duration checks, copied into the user content folder. **Done when:** an oversized or wrong-format file is refused with a plain message.

**T4.5 Publish and preview.** Preview exactly as a student would see it, then publish. **Done when:** unpublishing hides the content without deleting history.

**T4.6 Export own content as a pack.** **Done when:** a pack made on one PC imports on another and passes the validator.

**Exit criteria v0.4.** A teacher can add and publish a new quiz question without touching code.

### Phase 5 — Backup, restore, merge, rollover (v0.5)

**T5.1 Manual backup.** Choose a location (USB). Output contains the database and `metadata.json` (app version, schema version, device\_id, counts, checksum). Optional password protection using built-in crypto (AES-256-GCM with a scrypt-derived key). **Done when:** the backup verifies and a wrong password fails cleanly.

**T5.2 Restore.** Validate, make a pre-restore safety backup, restore, run the integrity check, migrate if the backup is older, restart. **Done when:** restoring onto a clean machine reproduces students, progress and badges exactly.

**T5.3 Results pack (student PC to teacher PC).** Export attempts, events and progress; import by UUID, idempotent. Rules: append-only records are never duplicated; profile fields use latest `updated_at`; nothing is ever deleted by an import. **Done when:** importing the same pack twice changes nothing.

**T5.4 Content pack import UI.** Validate, show what will change, confirm, import. **Done when:** a failed import leaves existing content untouched.

**T5.5 Academic-year rollover.** Create the new year, promote sections, archive leavers, keep history. **Done when:** last year's results remain viewable and new-year students start clean.

**T5.6 Disaster-recovery drill.** Document and run the full recovery on a second PC. **Exit criteria v0.5.** School data moves between computers with no manual database work.

### Phase 6 — Hardening, accessibility, deployment (v0.9)

- **T6.1 Performance pass** against the ADR-013 budget, plus a low-resource mode (low-quality video, reduced effects).
- **T6.2 Accessibility audit.** axe-core checks, manual keyboard pass, Hindi labels, contrast, Devanagari legibility at 1024×768.
- **T6.3 Hindi review.** A native-speaking educator reviews every string and a sample of narration. Fix list closed.
- **T6.4 State review.** Loading, empty and error states; missing media; disk full; corrupted database path.
- **T6.5 Kiosk mode.** Full-screen student mode with blocked shortcuts and a teacher exit code. Normal mode for teacher PCs.
- **T6.6 Security review.** ADR-004 checklist, `npm audit`, CSP verification, IPC input fuzzing.
- **T6.7 Installers.** Per-user NSIS installer, portable build, Linux package. Uninstall keeps data by default.
- **T6.8 Clean-machine tests.** No dev tools, no admin rights, low-end Windows 10 and one Linux machine.
- **T6.9 Documentation.** Hindi teacher guide, IT install guide, content creator guide, privacy notice, troubleshooting, diagnostics export.

**Exit criteria v0.9.** A non-technical school user installs from USB, launches, and uses the app without help.

### Phase 7 — Pilot and 1.0

- **T7.1 Pilot.** One or two classes in one real school for four to six weeks. Teacher feedback form, classroom observation, diagnostics export.
- **T7.2 Fix list.** Content corrections, performance issues, usability changes.
- **T7.3 1.0 release.** Tag, checksums, Hindi release notes, versioned content packs, a support contact.

### Phase 8 — Optional online and LAN (after 1.0)

Only after the pilot shows the offline product is reliable: content update service (a plain static file host, USB stays supported), opt-in encrypted cloud backup, a sync queue with conflict rules, a LAN school hub, opt-in anonymised aggregate analytics, additional languages, narration highlighting, and a teacher lesson/video editor.

---

## Part K — Testing and Definition of Done

**Layers.**

- Unit: validators, scoring, badge rules, i18n lookup, migration runner.
- Integration: every IPC handler against a temporary database; content import; backup and restore.
- End to end (Playwright): the learning loop, teacher setup, question creation, backup and restore.
- Visual: screenshots at 1024×768, 1366×768 and 1920×1080 for key screens.
- Accessibility: axe-core on every screen.
- Manual: launch, register, play a lesson, take a quiz, restart, go offline, teacher login, create a question, back up, restore.
- Clean machine: packaged installer on a PC with no development tools.

**A task is done only when all of these hold.**

1. Functional: expected behaviour works, errors are handled, data persists across restart.
2. Offline: works with the network disabled and has no hidden network call.
3. Security: renderer has no Node access; inputs are validated; queries are parameterised.
4. Language and audio: Hindi and English present; narration works or degrades gracefully.
5. UX: loading, empty, success and error states exist; keyboard works; targets are large enough.
6. Data: schema change is a numbered migration; existing data is preserved; backup impact considered.
7. Quality: `npm run check` passes; a test exists for new logic; the CHANGELOG entry is written.
8. Manual: the user flow was launched and verified by a human, and the report says exactly what was run.

---

## Part L — Release, maintenance, security and privacy

- **Versioning.** Semantic versions. App, schema and content packs each have their own version. The app refuses a database or pack from an incompatible future version with a clear message.
- **Updates.** No silent updates. New app builds and content packs arrive on USB with release notes in Hindi.
- **Maintenance cycle.** Dependabot pull requests reviewed weekly. Electron upgraded at least quarterly and after any serious Chromium security fix. A release checklist is run for each release.
- **Backups.** Automatic daily, seven kept, plus manual on demand. Keep backup USB sticks physically secured, since they hold student names.
- **Privacy.** Store only nickname or first name, roll number and class. No photos, phone, address or other identifiers. No telemetry by default. Exports can be password-protected. Provide a Hindi privacy notice. Confirm legal position (DPDP Act and school policy) with the school or an adviser before deployment.
- **Diagnostics.** "Export diagnostics" bundles recent logs, versions and database integrity results, with no student data, so a teacher can send it for support.
- **Content integrity.** Packs carry checksums. Only `published` content (reviewed by an educator and a health reviewer) is deployed to schools.
- **Licences.** Maintain `docs/provenance.md` for every image, font, voice and model, with its licence and source.

---

## Part M — Curriculum map (starting point)

Validate with practising teachers and a health reviewer, and align with NCERT or your State SCERT competencies before publishing. Each module follows the pattern: short lesson, narration, quiz or game, real-world mission.

**Band A (Kindergarten to Class 2).** Washing hands with soap, clean body and nails, using the toilet and washing after, brushing teeth, safe drinking water and covered containers, keeping the classroom and school tidy, simple healthy foods, cough and sneeze manners.

**Band B (Classes 3–5).** When to wash hands and the correct sequence, how germs spread, safe water storage and handling, brushing technique, sugary food and teeth, washing fruits and vegetables, personal cleanliness (bathing, clothes, hair), waste segregation, hydration and sleep.

**Band C (Classes 6–8).** Disease prevention and hygiene links, water contamination and purification at home, food safety and storage, cross-contamination, oral health and checkups, hygiene during adolescence, school sanitation and toilets, community hygiene and waste, nutrition and physical activity.

**Advanced modules.** Case studies and scenario questions, project-based missions for a class or school hygiene audit, peer teaching, and teacher-led challenges.

**Mission families.** Hand hygiene, safe water, dental hygiene, food hygiene, personal hygiene, school hygiene, healthy habits. These map to the `family` field in `module.json`.

---

## Part N — Prompt templates for any AI tool

Replace the placeholders in square brackets. Paste one at a time.

### N1. Session starter (once per new chat)

```
You are a senior engineer on Hygiene Academy, an offline-first Electron + SQLite
learning app for under-resourced Indian schools. Hindi is the default language and
narration is on by default. Only free/open-source tools are allowed.

First read these files in the repo: AGENTS.md, PROJECT_BRIEF.md, and the section of
ROADMAP.md for the current phase. Then reply with a 5-line summary of the rules you
will follow. Do not change any file yet. Wait for my task.
```

### N2. Task prompt

```
Task [T2.6 Quiz core] from ROADMAP.md Part J.

1. Inspect the existing files that this task touches and summarise the current state.
2. Post a short plan: files to create or change, risks, and anything unclear.
   Stop and ask me if anything conflicts with the roadmap.
3. After I say "go", implement the smallest coherent change that meets every
   "Done when" criterion for this task. No new dependencies unless you explain why
   and they are free/open-source.
4. Write or update tests for new logic.
5. Run `npm run check` and fix failures. Do not weaken any check.
6. Launch the app and manually verify the user flow with the network disabled.
7. Finish with: files changed, what you ran and saw, what you did NOT verify,
   and known issues.
```

### N3. Review prompt (use a second tool or a fresh chat)

```
Review the changes on branch [task/T2.6-quiz-core] against AGENTS.md and the
"Done when" criteria of T2.6. Check specifically: renderer has no Node access, all
SQL is parameterised, no hard-coded text or paths, Hindi strings present, offline
safe, tests meaningful. List problems by severity with file and line. Do not edit.
```

### N4. Bug-fix prompt

```
Bug: [what happened]. Expected: [what should happen]. Steps: [1, 2, 3].
First reproduce it and write a failing test. Then find the root cause and fix the
smallest thing. Do not refactor unrelated code. Run `npm run check`, then verify
manually and report.
```

### N5. Recovery prompt (when a tool wanders off)

```
Stop. Revert to the last commit with `git stash` or `git checkout`. Re-read
AGENTS.md. List which rules the last change broke. Then redo Task [ID] from the
plan only, in smaller steps.
```

### N6. Content prompt (for generating draft lessons or questions)

```
Draft [6] single-choice questions for [Class 4] on [safe drinking water]. Output
valid quiz.json (schemaVersion 1) with Hindi first and English second. Simple,
spoken Hindi for age [9-10]. Each question has one correct option, a kind
explanation that teaches, and no trick questions. Mark the file draft: a human
educator and a health reviewer must approve before publishing.
```

**Tips that make any tool work better.**

- Keep the context small: point the tool at files rather than pasting the whole roadmap.
- Commit before every task so you can always revert.
- If a task changes more than about 300 lines, stop and split it.
- Ask for the plan before the code. Reject plans that add frameworks or skip tests.
- When a free or small model struggles, shrink the task, not the rules.

---

## Part O — Risks, open decisions and success measures

### O1. Open decisions (decide in Phase 0 and record as ADRs)

1. **Unsupported PCs.** If many target PCs run Windows 7/8 or 32-bit, decide on a fallback: a static HTML build for an older browser, a Linux live USB, or accepting a minimum spec and supplying hardware advice.
2. **TTS engine and voice.** Choose between a higher-quality heavy model and a lighter one, after a listening test with native Hindi speakers. Record the licence of the engine and each voice.
3. **Student enrolment.** Teacher-created only, or self-registration allowed. Self-registration is easier but invites duplicate and fake profiles.
4. **Picture-PIN.** Whether to use it at all, and from which class.
5. **Content licence.** Which Creative Commons licence, and who owns the content.
6. **Teacher-created audio.** Teacher-recorded MP3 import, or text-only for teacher-made questions in V1.
7. **Code licence.** MIT or Apache-2.0.
8. **Minimum supported Electron version policy** and who performs quarterly upgrades.

### O2. Top risks

- **AI-agent drift.** Mitigation: small tasks, AGENTS.md, architecture checker, review prompt, commit before each task.
- **Content is the real bottleneck.** Code is not the hard part; reviewed Hindi lessons, narration and quizzes are. Start the content pipeline in Phase 1, not at the end.
- **Childish art creep.** Mitigation: the I4 rules plus a human gate on every asset.
- **Old hardware.** Mitigation: performance budget, low-end VM testing, low-resource mode.
- **Single point of failure for data.** Mitigation: automatic backups from Phase 2, drill in Phase 5.
- **Native module build failures** (SQLite driver against Electron). Mitigation: prove it in T0.4 on Windows and Linux before building anything on top.
- **Maintainability.** Mitigation: Dependabot, quarterly upgrades, ADRs, tests.

### O3. Success measures for the pilot

- Teachers can enrol a class and read the reteach list without help.
- At least most pilot students complete a mission without teacher assistance.
- Average pre-to-post quiz gain is positive across the pilot class.
- Class habit ticks (such as washing hands before lunch) increase over the pilot weeks.
- No data loss, and a restore drill succeeds on a second PC.
- The app meets the performance budget on the school's slowest PC.
- Teacher satisfaction recorded on a short form, with their requested changes listed.

### O4. Project north star (unchanged, extended)

For every decision, ask: does it improve learning, work offline, stay free, suit a non-technical teacher, protect children's privacy, run on modest hardware, keep content separate from code, stay maintainable for years, **work in Hindi with voice by default, and stay fun without looking childish?** If a feature fails most of these tests, it does not belong in the core product.
