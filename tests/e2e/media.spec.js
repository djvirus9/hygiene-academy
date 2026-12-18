const { test, expect, _electron: electron } = require('@playwright/test');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const probe = (page) => page.evaluate(() => {
  const load = (tag, url, ev) => new Promise((res) => { const e = document.createElement(tag); e.onerror = () => res('error'); e[ev] = () => res('ok'); e.src = url; if (tag !== 'img') e.preload = 'metadata'; setTimeout(() => res('timeout'), 4000); });
  const B = 'app-media://content/class-4/module-01-clean-hands/';
  return Promise.all([load('img', B + 'thumbnail.svg', 'onload'), load('video', B + 'lesson.mp4', 'onloadedmetadata'), load('audio', B + 'audio/intro.hi.mp3', 'onloadedmetadata'), load('img', 'app-media://content/%2e%2e/package.json', 'onload'), load('img', B + '../../../package.json', 'onload')]);
});
for (const exe of [null]) {
  test(`app-media serves content and rejects traversal`, async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ha-pk-'));
    const app = await electron.launch(exe ? { executablePath: exe, env: { ...process.env, HA_DATA_DIR: dir } } : { args: [path.join(__dirname, '..', '..')], env: { ...process.env, HA_DATA_DIR: dir } });
    const page = await app.firstWindow();
    await expect(page.locator('h1')).toHaveText('आप कौन हैं?', { timeout: 10000 });
    // thumbnail, video, audio load; both traversal attempts are rejected
    expect(await probe(page)).toEqual(['ok', 'ok', 'ok', 'error', 'error']);
    await app.close();
  });
}
