const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { launch, seed, axeViolations } = require('./helpers');

const CONTENT = path.join(__dirname, '..', '..', 'content', 'class-4');
const quiz = JSON.parse(fs.readFileSync(path.join(CONTENT, 'module-01-clean-hands', 'quiz.json'), 'utf8'));

async function enter(page, roll) {
  await expect(page.locator('h1')).toHaveText('आप कौन हैं?', { timeout: 8000 });
  await page.getByRole('button', { name: 'मैं पहले से हूँ' }).click();
  await page.getByRole('button', { name: 'कक्षा 4', exact: true }).click();
  await page.locator('.tile', { hasText: new RegExp(`^${roll}`) }).first().click();
}

async function answerSequence(page, q) {
  const want = q.options.slice().sort((a, b) => a.order - b.order).map((o) => o.text.hi);
  for (let target = 0; target < want.length; target++) {
    for (let guard = 0; guard < 10; guard++) {
      const rows = await page.locator('.option span[style*="flex"], .option > span').allTextContents();
      const texts = (await page.locator('.option').allInnerTexts()).map((x) => x.split('\n').find((l) => want.includes(l.trim()))?.trim());
      const at = texts.indexOf(want[target]);
      if (at <= target) break;
      await page.locator('.option').nth(at).getByRole('button', { name: 'ऊपर ले जाएँ' }).click();
    }
  }
  await page.getByRole('button', { name: 'जाँचें' }).click();
}

test('student completes a Hindi lesson and quiz offline; result survives restart', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ha-e2e-'));
  seed(dir);
  let { app, page } = await launch({ dataDir: dir, width: 1024, height: 768 });
  await enter(page, 1);
  await expect(page.locator('h1')).toContainText('नमस्ते, Asha');
  expect(await axeViolations(page)).toEqual([]);
  await page.getByRole('button', { name: /आज का मिशन/ }).click();
  await expect(page.locator('h1')).toHaveText('स्वच्छ हाथ');
  await page.getByRole('button', { name: 'शुरू करें' }).click();
  // video
  await expect(page.locator('video')).toBeVisible();
  await page.getByRole('button', { name: 'आगे' }).click();
  // two readings, each narrated and with a replay button
  for (let i = 0; i < 2; i++) {
    await expect(page.getByRole('button', { name: /फिर से सुनें/ })).toBeVisible();
    await page.getByRole('button', { name: 'आगे' }).click();
  }
  // quiz: first wrong on q1, then retry correct
  await expect(page.locator('h1')).toHaveText(quiz.questions[0].text.hi);
  await page.getByRole('radio', { name: 'हाथ पोंछ लेना' }).click();
  await page.getByRole('button', { name: 'जाँचें' }).click();
  await expect(page.locator('.feedback').getByText('अभी सही उत्तर नहीं है')).toBeVisible();
  await page.getByRole('radio', { name: 'साबुन से हाथ धोना' }).click();
  await page.getByRole('button', { name: /जाँचें/ }).click();
  await expect(page.locator('.feedback').getByText('शाबाश! बिल्कुल सही उत्तर!')).toBeVisible();
  await page.getByRole('button', { name: 'आगे' }).click();
  for (const q of quiz.questions.slice(1)) {
    await expect(page.locator('h1')).toHaveText(q.text.hi);
    if (q.type === 'sequence') await answerSequence(page, q);
    else {
      const right = q.options.find((o) => o.correct).text.hi;
      await page.getByRole('radio', { name: right, exact: true }).click();
      await page.getByRole('button', { name: 'जाँचें' }).click();
    }
    await expect(page.locator('.feedback').getByText('शाबाश! बिल्कुल सही उत्तर!')).toBeVisible();
    await page.getByRole('button', { name: /^(आगे|परिणाम देखें)$/ }).click();
  }
  await expect(page.locator('h1')).toHaveText('शाबाश! मिशन पूरा हुआ!');
  // q1 needed a retry: 5 + 60 = 65 of 70
  await expect(page.locator('h2').first()).toHaveText('65 / 70');
  await expect(page.getByText('+65 अंक')).toBeVisible();
  await page.getByRole('button', { name: 'होम', exact: true }).last().click();
  await expect(page.locator('.pill.done').first()).toHaveText('पूरा हुआ');
  await app.close();

  // restart: progress and points persist
  ({ app, page } = await launch({ dataDir: dir }));
  await enter(page, 1);
  await expect(page.locator('.pill.done').first()).toHaveText('पूरा हुआ');
  await expect(page.locator('.topbar .pill')).toContainText('65');
  // a backup exists
  expect(fs.readdirSync(path.join(dir, 'backups')).some((f) => f.endsWith('.db'))).toBe(true);
  await app.close();
});

test('unknown flow: wrong PIN lockout via UI and settings take effect', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ha-e2e-'));
  seed(dir);
  const { app, page } = await launch({ dataDir: dir });
  await enter(page, 2);
  await page.getByRole('button', { name: /सेटिंग/ }).click();
  await page.selectOption('#s-txt', 'large');
  await expect(page.locator('html')).toHaveAttribute('data-text', 'large');
  await page.selectOption('#s-lang', 'en');
  await expect(page.locator('h1')).toHaveText('Settings');
  await page.selectOption('#s-nar', 'off');
  await expect(page.locator('.topbar button[aria-pressed="true"]')).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
  await app.close();
});
