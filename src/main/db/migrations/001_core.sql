-- 001_core.sql
CREATE TABLE IF NOT EXISTS schema_migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL);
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
