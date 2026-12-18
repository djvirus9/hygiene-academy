const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { launch, seed, axeViolations } = require('./helpers');

const quiz = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'content', 'class-4', 'module-01-clean-hands', 'quiz.json'), 'utf8'));

test('whole quiz (single, true/false, sequence) is playable with the keyboard only, and its screens pass axe', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ha-e2e-')); seed(dir);
  const { app, page } = await launch({ dataDir: dir, width: 1024, height: 768 });
  await expect(page.locator('h1')).toHaveText('आप कौन हैं?', { timeout: 8000 });
  const key = async (loc, k = 'Enter') => { await loc.focus(); await page.keyboard.press(k); };
  await key(page.getByRole('button', { name: 'मैं पहले से हूँ' }));
  await key(page.getByRole('button', { name: 'कक्षा 4', exact: true }));
  await key(page.locator('.tile').first());
  await key(page.getByRole('button', { name: /आज का मिशन/ }));
  await key(page.getByRole('button', { name: 'शुरू करें' }));
  await key(page.getByRole('button', { name: 'आगे' })); // video
  await key(page.getByRole('button', { name: 'आगे' })); // reading 1
  await key(page.getByRole('button', { name: 'आगे' })); // reading 2
  let checkedAxe = false;
  for (const q of quiz.questions) {
    await expect(page.locator('h1')).toHaveText(q.text.hi);
    if (q.type === 'sequence') {
      const want = q.options.slice().sort((a, b) => a.order - b.order).map((o) => o.text.hi);
      for (let target = 0; target < want.length; target++) {
        for (let guard = 0; guard < 10; guard++) {
          const texts = (await page.locator('.option').allInnerTexts()).map((x) => x.split('\n').find((l) => want.includes(l.trim()))?.trim());
          const at = texts.indexOf(want[target]);
          if (at <= target) break;
          await key(page.locator('.option').nth(at).getByRole('button', { name: 'ऊपर ले जाएँ' }), 'Space');
        }
      }
    } else {
      await key(page.getByRole('radio', { name: q.options.find((o) => o.correct).text.hi, exact: true }), 'Space');
    }
    if (!checkedAxe) { expect(await axeViolations(page)).toEqual([]); checkedAxe = true; }
    await key(page.getByRole('button', { name: 'जाँचें' }));
    await expect(page.locator('.feedback').getByText('शाबाश! बिल्कुल सही उत्तर!')).toBeVisible();
    await key(page.getByRole('button', { name: /^(आगे|परिणाम देखें)$/ }));
  }
  await expect(page.locator('h1')).toHaveText('शाबाश! मिशन पूरा हुआ!');
  await expect(page.locator('h2').first()).toHaveText('70 / 70');
  expect(await axeViolations(page)).toEqual([]);
  // the visible focus ring exists on focused controls
  await page.getByRole('button', { name: 'होम', exact: true }).last().focus();
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
  expect(outline).not.toBe('none');
  await app.close();
});
