const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { launch, seed, axeViolations } = require('./helpers');

// Visual smoke at the three budget resolutions. Screenshots go to test-results/screens for human review.
for (const [w, h] of [[1024, 768], [1366, 768], [1920, 1080]]) {
  test(`key screens render without overflow at ${w}x${h}`, async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ha-e2e-')); seed(dir);
    const { app, page } = await launch({ dataDir: dir, width: w, height: h });
    const out = path.join(__dirname, '..', '..', 'test-results', 'screens');
    fs.mkdirSync(out, { recursive: true });
    const shot = async (name) => {
      await page.screenshot({ path: path.join(out, `${name}-${w}x${h}.png`) });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      expect(overflow, `${name} horizontal overflow`).toBe(false);
      expect(await axeViolations(page), `${name} a11y`).toEqual([]);
    };
    await expect(page.locator('h1')).toHaveText('आप कौन हैं?', { timeout: 8000 });
    await shot('gateway');
    await page.getByRole('button', { name: 'मैं पहले से हूँ' }).click();
    await shot('class-picker');
    await page.getByRole('button', { name: 'कक्षा 4', exact: true }).click();
    await shot('roll-picker');
    await page.locator('.tile').first().click();
    await expect(page.locator('h1')).toContainText('नमस्ते');
    await shot('dashboard');
    await page.getByRole('button', { name: /आज का मिशन/ }).click();
    await shot('mission');
    await page.getByRole('button', { name: 'शुरू करें' }).click();
    await shot('video');
    await page.getByRole('button', { name: 'आगे' }).click();
    await shot('reading');
    await app.close();
  });
}
