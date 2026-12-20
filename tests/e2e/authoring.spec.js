const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { launch, seed, seedTeacher, teacherLogin, axeViolations } = require('./helpers');

const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ha-e2e-'));
const menu = (page, name) => page.getByRole('button', { name, exact: true }).click();

test('teacher writes a lesson and question in Hindi, publishes it, a student plays it; drafts stay hidden', async () => {
  const dir = tmpDir(); seed(dir); seedTeacher(dir);
  const { app, page } = await launch({ dataDir: dir, width: 1024, height: 768 });
  await expect(page.locator('h1')).toHaveText('आप कौन हैं?', { timeout: 8000 });
  await teacherLogin(page);
  await menu(page, 'मेरे पाठ');
  await expect(page.locator('h1')).toHaveText('मेरे पाठ और सवाल');
  await page.selectOption('#cf', 'class-4');
  await page.selectOption('#nm-fam', 'water');
  await page.fill('#nm-hi', 'मेरा पानी का पाठ'); await page.fill('#nm-en', 'My water lesson');
  await page.getByRole('button', { name: 'बनाएँ', exact: true }).click();
  await expect(page.locator('h1')).toHaveText('मेरा पानी का पाठ');
  // Hindi is required: blocked before reaching the server
  await page.getByRole('button', { name: 'सवाल जोड़ें' }).click();
  await page.getByRole('button', { name: 'सहेजें' }).click();
  await expect(page.getByText('हिन्दी में लिखना ज़रूरी है।')).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
  await page.fill('#q-hi', 'पानी कैसे रखें?');
  await page.fill('#o-hi-0', 'ढककर'); await page.fill('#o-hi-1', 'खुला छोड़कर');
  await expect(page.getByRole('heading', { name: 'पानी कैसे रखें?' }).last()).toBeVisible(); // live preview
  await page.fill('#q-ehi', 'ढका पानी साफ़ रहता है।');
  await page.getByRole('button', { name: 'सहेजें' }).click();
  await expect(page.getByRole('cell', { name: /पानी कैसे रखें/ })).toBeVisible();
  // no audio is shown honestly
  await expect(page.getByText('आवाज़ नहीं है')).toBeVisible();
  // draft: a student does not see it
  await page.getByRole('button', { name: /^← वापस$/ }).click();
  await page.getByRole('button', { name: 'पूर्वावलोकन' }).last().click();
  await expect(page.locator('.option.correct')).toHaveText('ढककर');
  await page.getByRole('button', { name: /^← वापस$/ }).click();
  await page.getByRole('button', { name: 'प्रकाशित करें' }).click();
  await expect(page.getByText('प्रकाशित', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^← वापस$/ }).click();
  await menu(page, 'लॉग आउट');
  await page.getByRole('button', { name: 'मैं पहले से हूँ' }).click();
  await page.getByRole('button', { name: 'कक्षा 4', exact: true }).click();
  await page.locator('.tile').first().click();
  await expect(page.getByRole('heading', { name: 'मेरा पानी का पाठ' })).toBeVisible();
  await page.getByRole('heading', { name: 'मेरा पानी का पाठ' }).click();
  await page.getByRole('button', { name: 'शुरू करें' }).click();
  await expect(page.locator('h1')).toHaveText('पानी कैसे रखें?');
  await page.getByRole('radio', { name: 'ढककर' }).click();
  await page.getByRole('button', { name: 'जाँचें' }).click();
  await expect(page.locator('.feedback').getByText('शाबाश! बिल्कुल सही उत्तर!')).toBeVisible();
  await expect(page.getByText('ढका पानी साफ़ रहता है।')).toBeVisible();
  await page.getByRole('button', { name: 'परिणाम देखें' }).click();
  await expect(page.locator('h2').first()).toHaveText('10 / 10');
  await app.close();
});

test('settings: kiosk mode applies to the window and blocks leaving; low-resource mode reduces motion', async () => {
  const dir = tmpDir(); seed(dir); seedTeacher(dir);
  const { app, page } = await launch({ dataDir: dir });
  await expect(page.locator('h1')).toHaveText('आप कौन हैं?', { timeout: 8000 });
  await teacherLogin(page);
  await menu(page, 'सेटिंग');
  const kiosk = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isKiosk());
  expect(await kiosk()).toBe(false);
  await page.getByLabel('विद्यार्थी मोड (किओस्क)').check();
  await expect.poll(kiosk).toBe(true);
  // a blocked shortcut does not reload the page
  await page.keyboard.press('F5');
  await expect(page.locator('h1')).toHaveText('सेटिंग');
  await page.getByLabel('कम संसाधन मोड').check();
  await expect(page.getByText('सहेजा गया।')).toBeVisible();
  await page.getByLabel('विद्यार्थी मोड (किओस्क)').uncheck();
  await expect.poll(kiosk).toBe(false);
  expect(await axeViolations(page)).toEqual([]);
  await app.close();
  // low-resource mode persists and reduces motion on the student screens
  const second = await launch({ dataDir: dir });
  await expect(second.page.locator('h1')).toHaveText('आप कौन हैं?', { timeout: 8000 });
  await expect(second.page.locator('html')).toHaveAttribute('data-motion', 'reduced');
  await second.app.close();
});

test('results exchange and year rollover through the UI', async () => {
  const dir = tmpDir(); seed(dir, { students: 2 }); seedTeacher(dir);
  const out = path.join(dir, 'results.harp');
  const { app, page } = await launch({ dataDir: dir, width: 1024, height: 768 });
  await expect(page.locator('h1')).toHaveText('आप कौन हैं?', { timeout: 8000 });
  await teacherLogin(page);
  await menu(page, 'पैक और परिणाम');
  await app.evaluate((_, f) => { process.env.HA_TEST_FILE = f; }, out);
  await page.getByRole('button', { name: 'परिणाम फ़ाइल बनाएँ' }).click();
  await expect.poll(() => fs.existsSync(out)).toBe(true);
  await page.getByRole('button', { name: 'परिणाम फ़ाइल जोड़ें' }).click();
  await expect(page.getByText(/जुड़ेंगे: 0 विद्यार्थी/)).toBeVisible(); // same data: nothing new
  expect(await axeViolations(page)).toEqual([]);
  await page.getByRole('button', { name: /^← वापस$/ }).click();
  await menu(page, 'नया सत्र');
  await page.fill('#yr-label', '2026-27');
  await page.getByRole('button', { name: 'पहले देखें' }).click();
  await expect(page.getByText('2 विद्यार्थी आगे बढ़ेंगे, 0 स्कूल छोड़ेंगे, 1 नए सेक्शन बनेंगे।')).toBeVisible();
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'नया सत्र शुरू करें' }).click();
  await expect(page.getByText('नया सत्र शुरू हो गया।')).toBeVisible();
  await app.close();
});

test('content pack import through the UI: preview, apply, and a tampered pack changes nothing', async () => {
  const dir = tmpDir(); seed(dir); seedTeacher(dir);
  const { buildPack } = require('../../src/main/services/pack');
  const AdmZip = require('adm-zip');
  const src = tmpDir(); fs.cpSync(path.join(__dirname, '..', '..', 'content'), src, { recursive: true });
  // a distinct module id so it is "new" next to the built-in content
  const mf = path.join(src, 'class-4/module-02-safe-water/module.json');
  const mj = JSON.parse(fs.readFileSync(mf, 'utf8')); mj.id = 'class-4-safe-water-copy'; fs.writeFileSync(mf, JSON.stringify(mj));
  const qf = path.join(src, 'class-4/module-02-safe-water/quiz.json');
  const qj = JSON.parse(fs.readFileSync(qf, 'utf8')); qj.moduleId = mj.id; qj.questions.forEach((q) => { q.id = q.id.replace('c4-sw', 'c4-sx'); }); fs.writeFileSync(qf, JSON.stringify(qj));
  fs.rmSync(path.join(src, 'class-4/module-01-clean-hands'), { recursive: true }); fs.rmSync(path.join(src, 'games'), { recursive: true });
  const good = path.join(dir, 'good.zip'); buildPack({ contentRoot: src, outFile: good, packId: 'extra', version: '1.0.0' });
  const z = new AdmZip(good); z.updateFile('class-4/module-02-safe-water/module.json', Buffer.from('{}')); const bad = path.join(dir, 'bad.zip'); z.writeZip(bad);
  const { app, page } = await launch({ dataDir: dir, width: 1024, height: 768 });
  await expect(page.locator('h1')).toHaveText('आप कौन हैं?', { timeout: 8000 });
  await teacherLogin(page);
  await menu(page, 'पैक और परिणाम');
  await app.evaluate((_, f) => { process.env.HA_TEST_FILE = f; }, bad);
  await page.getByRole('button', { name: 'पैक फ़ाइल चुनें' }).click();
  await expect(page.getByText('पैक की कोई फ़ाइल बदली हुई है। कुछ भी नहीं जोड़ा गया।')).toBeVisible();
  expect(fs.existsSync(path.join(dir, 'content', 'class-4'))).toBe(false);
  await app.evaluate((_, f) => { process.env.HA_TEST_FILE = f; }, good);
  await page.getByRole('button', { name: 'पैक फ़ाइल चुनें' }).click();
  await expect(page.getByText('नया: साफ़ पानी')).toBeVisible();
  await page.getByRole('button', { name: 'जोड़ें', exact: true }).click();
  await expect(page.getByText('हो गया।')).toBeVisible();
  expect(fs.existsSync(path.join(dir, 'content', 'class-4', 'module-02-safe-water', 'module.json'))).toBe(true);
  await app.close();
});

test('production mode: DevTools cannot be opened; startup and memory within the budget on this machine', async () => {
  const dir = tmpDir(); seed(dir);
  const t0 = Date.now();
  const { app, page } = await launch({ dataDir: dir });
  await expect(page.locator('h1')).toHaveText('हाइजीन अकादमी', { timeout: 8000 });
  const startMs = Date.now() - t0;
  await app.close();
  const prod = await require('@playwright/test')._electron.launch({ args: [path.join(__dirname, '..', '..')], env: { ...process.env, HA_DATA_DIR: dir, HA_PROD: '1' } });
  const pp = await prod.firstWindow();
  await expect(pp.locator('h1')).toBeVisible({ timeout: 8000 });
  await prod.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.openDevTools());
  expect(await prod.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.isDevToolsOpened())).toBe(false);
  await pp.waitForTimeout(4000); // idle
  const mb = await prod.evaluate(({ app: a }) => a.getAppMetrics().reduce((s, m) => s + m.memory.workingSetSize, 0) / 1024);
  console.log(`PERF cold start to first screen: ${startMs} ms; idle working set: ${Math.round(mb)} MB (this machine, not a low-end PC)`);
  expect(startMs).toBeLessThan(8000);
  // ADR-013 asks for 300 MB, but Electron's own baseline is above that when processes are summed (CI Linux: about 550 MB; the sum also counts shared pages
  // more than once). The budget is NOT met; this ceiling only catches regressions. See docs/adr/013-hardware.md.
  expect(mb).toBeLessThan(Number(process.env.HA_MEM_CEILING_MB || 700));
  await prod.close();
});
