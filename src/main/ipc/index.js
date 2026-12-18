'use strict';
const { registerAll } = require('./register');

const domains = [require('./app')];

function registerIpc(ipcMain, ctx, logger) {
  const defs = Object.assign({}, ...domains.map((d) => d.defs));
  registerAll(ipcMain, defs, ctx, logger);
  return Object.keys(defs);
}

module.exports = { registerIpc };
