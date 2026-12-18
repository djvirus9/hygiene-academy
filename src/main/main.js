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
      db = openDatabase(paths.dbPath, { logger });
    } catch (e) {
      logger.error('database open failed', e);
      dialog.showErrorBox('Hygiene Academy', require('./messages.json').dbOpenFailed + '\n' + e.code);
      app.quit();
      return;
    }
    app.on('before-quit', () => { try { db.close(); } catch (_) { /* already closed */ } });
    const checkSender = (event) => {
      const url = (event.senderFrame && event.senderFrame.url) || '';
      return url.startsWith('file://') && url.includes('/src/renderer/');
    };
    const ctx = {
      db, deviceId, paths, logger, dialog, relaunch: () => { app.relaunch(); app.exit(0); }, appVersion: app.getVersion(), checkSender, contentRoots,
      session: { studentId: null, teacher: null },
      showDrafts: process.env.HA_SHOW_DRAFTS === '1' || isDev,
    };
    try { logger.info('content indexed', indexContent(db, contentRoots, logger)); } catch (e) { logger.error('content index failed', e); }
    registerIpc(ipcMain, ctx, logger);
    autoBackup({ db, backupDir: paths.backupDir, logger }).then((r) => logger.info('auto backup', r)).catch((e) => logger.error('auto backup error', e));
    mediaProtocol.registerHandler({ protocol, net, roots: contentRoots, logger });
    win = createMainWindow({
      BrowserWindow, session, isDev, logger,
      rendererIndex: path.join(root, 'src', 'renderer', 'index.html'),
    });
  });

  app.on('window-all-closed', () => app.quit());
}
