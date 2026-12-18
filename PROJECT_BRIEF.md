# Project Brief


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

