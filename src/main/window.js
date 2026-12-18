'use strict';
const path = require('node:path');

const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' app-media: data:",
  "media-src 'self' app-media:",
  "font-src 'self'",
  "connect-src 'self' app-media:",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

function isAllowedUrl(url) {
  return /^file:\/\//.test(url) || /^app-media:\/\//.test(url);
}

function createMainWindow({ BrowserWindow, session, isDev, logger, rendererIndex }) {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    backgroundColor: '#f7f6f2',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      autoplayPolicy: 'no-user-gesture-required',
      devTools: isDev,
    },
  });

  session.defaultSession.webRequest.onHeadersReceived((details, cb) => {
    cb({ responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': [CSP] } });
  });
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  const guard = (event, url) => {
    if (!isAllowedUrl(url)) {
      event.preventDefault();
      logger.warn('navigation blocked', url);
    }
  };
  win.webContents.on('will-navigate', guard);
  win.webContents.on('will-redirect', guard);
  win.webContents.on('will-attach-webview', (e) => e.preventDefault());

  win.once('ready-to-show', () => win.show());
  win.loadFile(rendererIndex);
  return win;
}

module.exports = { createMainWindow, CSP, isAllowedUrl };
