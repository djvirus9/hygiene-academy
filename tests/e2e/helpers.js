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
