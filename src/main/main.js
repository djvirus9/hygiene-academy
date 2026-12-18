'use strict';
const path = require('node:path');
const { app, BrowserWindow, session, protocol, net, ipcMain, dialog } = require('electron');
const { resolvePaths, ensureDirs, getDeviceId } = require('./config');
const { createLogger } = require('./logger');
const { createMainWindow } = require('./window');
const mediaProtocol = require('./protocol');
const { openDatabase } = require('./db/database');
const { registerIpc } = require('./ipc');
const { indexContent } = require('./services/content');
const { autoBackup, applyPendingRestore } = require('./services/backup');
const { openWithRecovery } = require('./services/recovery');
const messages = require('./messages.json');

const root = path.join(__dirname, '..', '..');
const isDev = !app.isPackaged && process.env.HA_PROD !== '1';

mediaProtocol.registerScheme(protocol);

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  const paths = resolvePaths({
    isPackaged: app.isPackaged,
    execDir: path.dirname(process.execPath),
    userDataDir: app.getPath('userData'),
    devRoot: root,
    overrideDir: process.env.HA_DATA_DIR,
  });
  ensureDirs(paths);
  const logger = createLogger({ dir: paths.logDir, echo: isDev });
  const deviceId = getDeviceId(paths.dataDir);
  logger.info(`start v${app.getVersion()} device=${deviceId} portable=${paths.portable}`);

  let win;
  app.on('second-instance', () => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });

  process.on('uncaughtException', (e) => logger.error('uncaughtException', e));
  process.on('unhandledRejection', (e) => logger.error('unhandledRejection', e));

  // Packaged builds keep content outside app.asar so media can be streamed from real files.
  const builtinContent = app.isPackaged ? path.join(process.resourcesPath, 'content') : path.join(root, 'content');
  const contentRoots = [builtinContent, paths.userContentDir];
  app.whenReady().then(() => {
    applyPendingRestore({ dbPath: paths.dbPath, dataDir: paths.dataDir, backupDir: paths.backupDir, logger });
    let db;
    try {
      db = openWithRecovery({
        paths, logger, open: () => openDatabase(paths.dbPath, { logger }),
        ask: () => dialog.showMessageBoxSync({ type: 'warning', title: messages.dbRecoverTitle, message: messages.dbRecoverTitle, detail: messages.dbRecoverBody, buttons: [messages.dbRecoverYes, messages.dbRecoverNo], defaultId: 0, cancelId: 1 }) === 0,
      });
    } catch (e) {
      dialog.showErrorBox('Hygiene Academy', messages.dbOpenFailed + '\n' + (e.code || ''));
      app.quit();
      return;
    }
    app.on('before-quit', () => { try { db.close(); } catch (_) { /* already closed */ } });
    const checkSender = (event) => {
      const url = (event.senderFrame && event.senderFrame.url) || '';
      return url.startsWith('file://') && url.includes('/src/renderer/');
    };
    // Tests can answer file dialogs by setting HA_TEST_FILE at run time. Unset in normal use.
    const dlg = {
      showSaveDialog: (o) => (process.env.HA_TEST_FILE ? Promise.resolve({ canceled: false, filePath: process.env.HA_TEST_FILE }) : dialog.showSaveDialog(win, o)),
      showOpenDialog: (o) => (process.env.HA_TEST_FILE ? Promise.resolve({ canceled: false, filePaths: [process.env.HA_TEST_FILE] }) : dialog.showOpenDialog(win, o)),
    };
    let allowQuit = false;
    const ctx = {
      db, deviceId, paths, logger, dialog: dlg, relaunch: () => { app.relaunch(); app.exit(0); }, appVersion: app.getVersion(), checkSender, contentRoots,
      applyKiosk: (on) => { if (win) win.setKiosk(on); },
      quit: () => { allowQuit = true; app.quit(); },
      printToPdf: () => win.webContents.printToPDF({ printBackground: true, pageSize: 'A4' }),
      session: { studentId: null, teacher: null },
      showDrafts: process.env.HA_SHOW_DRAFTS === '1' || isDev,
    };
    try { logger.info('content indexed', indexContent(db, contentRoots, logger)); } catch (e) { logger.error('content index failed', e); }
    registerIpc(ipcMain, ctx, logger);
    autoBackup({ db, backupDir: paths.backupDir, logger }).then((r) => logger.info('auto backup', r)).catch((e) => logger.error('auto backup error', e));
    mediaProtocol.registerHandler({ protocol, net, roots: contentRoots, logger });
    win = createMainWindow({
      BrowserWindow, session, isDev, logger,
      kiosk: process.env.HA_KIOSK === '1' || db.prepare("SELECT value FROM settings WHERE key = 'kiosk_mode'").get()?.value === 'on',
      canQuit: () => allowQuit,
      rendererIndex: path.join(root, 'src', 'renderer', 'index.html'),
    });
  });

  app.on('window-all-closed', () => app.quit());
}
