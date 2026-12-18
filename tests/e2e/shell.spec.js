const { test, expect } = require('@playwright/test');
const { launch } = require('./helpers');

test('renderer is isolated, Hindi renders, external navigation blocked', async () => {
  const { app, page } = await launch();
  await expect(page.locator('h1')).toHaveText('हाइजीन अकादमी');
  const probe = await page.evaluate(() => ({
    req: typeof require, proc: typeof process, apiKeys: Object.keys(window.api), lang: document.documentElement.lang,
  }));
  expect(probe.req).toBe('undefined');
  expect(probe.proc).toBe('undefined');
  expect(probe.apiKeys).toEqual(['app', 'content', 'students', 'learning', 'auth', 'teacher', 'backup', 'packs', 'results', 'year']);
  expect(probe.lang).toBe('hi');
  // IPC works through the envelope
  const info = await page.evaluate(() => window.api.app.getInfo());
  expect(info.ok).toBe(true);
  // unknown channels are not reachable (no generic invoke exposed)
  expect(await page.evaluate(() => typeof window.api.invoke)).toBe('undefined');
  // external navigation is blocked
  await page.evaluate(() => { window.location.href = 'https://example.com'; });
  await page.waitForTimeout(500);
  expect(page.url()).toMatch(/^file:/);
  // window.open denied
  const opened = await page.evaluate(() => window.open('https://example.com') === null);
  expect(opened).toBe(true);
  // CSP blocks inline script
  const inline = await page.evaluate(() => { try { const s = document.createElement('script'); s.textContent = 'window.__x=1'; document.head.append(s); return window.__x === 1; } catch (e) { return false; } });
  expect(inline).toBe(false);
  await app.close();
});

test('gateway shows after splash at 1024x768 with Devanagari font loaded', async () => {
  const { app, page } = await launch({ width: 1024, height: 768 });
  await expect(page.locator('h1')).toHaveText('आप कौन हैं?', { timeout: 8000 });
  const fonts = await page.evaluate(async () => { await document.fonts.ready; return [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family); });
  expect(fonts.join()).toContain('Noto Sans Devanagari');
  await app.close();
});
