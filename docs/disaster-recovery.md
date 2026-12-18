# Disaster-recovery drill (T5.6)

Goal: after a PC fails, a second PC gets the school's students, progress and badges back with no manual database work.

## What protects the data
1. Automatic daily backup on every start, last 7 kept (`<data folder>/backups/auto-*.db`).
2. Manual backup to USB: Teacher area, Backup. Optional password.
3. If the database file is damaged, the app offers to restore the newest automatic backup that passes a check. The damaged file is kept as `pre-restore-*.db`.

## Drill (run once a term)
1. On PC A: Teacher area, Backup, "Create backup now" to a USB stick (use a password).
2. Install the app on PC B (see `it-install-guide.md`). Do not set it up.
3. On PC B: open "Teacher", create the first teacher account (any name), Backup, "Restore from backup", choose the file, enter the password. The app restarts.
4. Log in on PC B with the **old** teacher account. Check: students, results, badges, and the last activity date match PC A.
5. The previous PC B data is kept in `backups/pre-restore-*.db` in case the wrong file was chosen.

## Automated version
`tests/integration/phase45.test.js` ("disaster recovery drill") does steps 1 to 4 against real files and compares every student, attempt, answer, progress, badge and garden row, byte for byte as JSON.

## Merging two PCs instead
Use Teacher area, Packs and results. A student PC creates a results file; the teacher PC adds it. Adding the same file again changes nothing, and nothing is ever deleted.
