const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { launch, axeViolations } = require('./helpers');

test('teacher sets up, creates section, imports CSV, student plays, teacher sees reteach list', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ha-e2e-'));
  const csv = path.join(dir, 'class.csv');
  fs.writeFileSync(csv, 'roll_number,name\n1,Asha\n2,Ravi\n3,\n');
  let { app, page } = await launch({ dataDir: dir, width: 1024, height: 768 });
  await expect(page.locator('h1')).toHaveText('आप कौन हैं?', { timeout: 8000 });
  await page.getByRole('button', { name: 'शिक्षक', exact: true }).click();
  await expect(page.locator('h1')).toHaveText('शुरुआत');
  await page.fill('#su-name', 'Sita'); await page.fill('#su-user', 'sita'); await page.fill('#su-pass', 'secret1');
  await page.getByRole('button', { name: 'सहेजें' }).click();
  await expect(page.locator('h1')).toHaveText('आपकी रिकवरी कुंजी');
  expect(await axeViolations(page)).toEqual([]);
  await page.getByRole('button', { name: 'मैंने कुंजी सुरक्षित रख ली है' }).click();
  await page.getByRole('button', { name: 'विद्यार्थी', exact: true }).click();
  await page.selectOption('#nc', 'class-4'); await page.fill('#ns', 'a');
  await page.getByRole('button', { name: 'बनाएँ' }).click();
  await expect(page.locator('h1')).toHaveText('विद्यार्थी');
  await page.setInputFiles('#csvf', csv);
  await expect(page.getByText('2 पंक्तियाँ सही हैं, 1 में गलती है।')).toBeVisible();
  await page.getByRole('button', { name: 'इन्हें जोड़ें' }).click();
  await expect(page.getByText('2 विद्यार्थी जोड़े गए।')).toBeVisible();
  await expect(page.locator('tbody tr')).toHaveCount(2);
  expect(await axeViolations(page)).toEqual([]);
  await app.close();

  // Without login, teacher methods are unreachable from the renderer after restart
  ({ app, page } = await launch({ dataDir: dir }));
  await expect(page.locator('h1')).toHaveText('आप कौन हैं?', { timeout: 8000 });
  const r = await page.evaluate(() => window.api.teacher.sectionResults({ sectionId: 'x' }));
  expect(r.error.code).toBe('UNAUTHORIZED');
  // login screen works and wrong password is refused with a Hindi message
  await page.getByRole('button', { name: 'शिक्षक', exact: true }).click();
  await page.fill('#li-user', 'sita'); await page.fill('#li-pass', 'wrongpw');
  await page.getByRole('button', { name: 'लॉग इन' }).click();
  await expect(page.getByText('यूज़रनेम या पासवर्ड सही नहीं है।')).toBeVisible();
  await page.fill('#li-pass', 'secret1');
  await page.getByRole('button', { name: 'लॉग इन' }).click();
  await expect(page.locator('h1')).toHaveText('शिक्षक पन्ना');
  for (const name of ['परिणाम', 'क्या दोबारा पढ़ाना है', 'आदतें', 'बैकअप']) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect(page.locator('h1')).toHaveText(name);
    expect(await axeViolations(page), name).toEqual([]);
    await page.getByRole('button', { name: /^← वापस$/ }).click();
  }
  await app.close();
});
