const { _electron: electron } = require('@playwright/test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

async function launch({ dataDir, width = 1366, height = 768 } = {}) {
  const dir = dataDir || fs.mkdtempSync(path.join(os.tmpdir(), 'ha-e2e-'));
  const app = await electron.launch({
    args: [path.join(__dirname, '..', '..')],
    env: { ...process.env, HA_DATA_DIR: dir },
  });
  const page = await app.firstWindow();
  await app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setSize(w, h), [width, height]);
  return { app, page, dir };
}
module.exports = { launch };

const Database = require('better-sqlite3');
const { openDatabase } = require('../../src/main/db/database');

/** Pre-create a DB with a class-4 section and a few students. */
function seed(dir, { students = 3 } = {}) {
  const db = openDatabase(path.join(dir, 'hygiene.db'));
  db.prepare("INSERT INTO sections (id, class_level_id, academic_year_id, name) VALUES ('sec4','class-4','ay-default','A')").run();
  for (let i = 1; i <= students; i++) {
    db.prepare("INSERT INTO students (id, display_name, roll_number, section_id, device_id, created_at, updated_at) VALUES (?, ?, ?, 'sec4', 'seed', 'x', 'x')").run(`st${i}`, ['Asha', 'Ravi', 'Meena'][i - 1] || `S${i}`, String(i));
  }
  db.close();
}

const AXE = require.resolve('axe-core/axe.min.js');
async function axeViolations(page) {
  await page.evaluate(require('node:fs').readFileSync(AXE, 'utf8')); // evaluate bypasses the page CSP
  return page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`));
}
module.exports.seed = seed;
module.exports.axeViolations = axeViolations;

const passwords = require('../../src/main/services/passwords');
function seedTeacher(dir) {
  const db = openDatabase(path.join(dir, 'hygiene.db'));
  db.prepare("INSERT INTO teachers (id, name, username, password_hash, recovery_hash, role, created_at, updated_at) VALUES ('t1','Sita','sita',?,?,'admin','x','x')").run(passwords.hash('secret1'), passwords.hash('AAAAA-BBBBB-CCCCC-DDDDD'));
  db.close();
}
async function teacherLogin(page) {
  await page.getByRole('button', { name: 'शिक्षक', exact: true }).click();
  await page.fill('#li-user', 'sita'); await page.fill('#li-pass', 'secret1');
  await page.getByRole('button', { name: 'लॉग इन' }).click();
  await page.locator('h1').filter({ hasText: 'शिक्षक पन्ना' }).waitFor();
}
module.exports.seedTeacher = seedTeacher;
module.exports.teacherLogin = teacherLogin;
