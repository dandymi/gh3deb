'use strict';
/**
 * installers/index.js — installer dispatch by package format.
 * Every installer implements: available(), install(ctx, opts), update(ctx, entry, opts),
 * uninstall(ctx, entry), verifyInstalled(ctx, entry).
 */

const appimage = require('./appimage');
const deb = require('./deb');
const rpm = require('./rpm');
const portable = require('./portable');

const INSTALLERS = { appimage, deb, rpm, portable };

function getInstaller(format) {
  const mod = INSTALLERS[format];
  if (!mod) throw new Error(`Unsupported package format: ${format}`);
  return mod;
}

module.exports = { getInstaller, INSTALLERS };
