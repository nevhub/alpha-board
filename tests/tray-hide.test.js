'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {
  dbusNameHasOwnerOutput,
  queryDbusNameHasOwner,
  linuxStatusNotifierAvailable,
  linuxXembedTrayAvailable,
  linuxTrayHostAvailable,
  trayHostAvailable,
  shouldHideOnMinimize,
  trayMenuTemplate,
  trayIconNames,
} = require('../src/main/tray-hide');

describe('tray hide policy', () => {
  it('hides to the tray on Windows once the tray icon is ready', () => {
    assert.equal(trayHostAvailable('win32'), true);
    assert.equal(shouldHideOnMinimize({
      platform: 'win32',
      trayHostAvailable: true,
      trayReady: true,
    }), true);
    assert.equal(shouldHideOnMinimize({
      platform: 'win32',
      trayHostAvailable: true,
      trayReady: false,
    }), false);
  });

  it('hides to the tray on Linux only when a tray host is present', () => {
    assert.equal(shouldHideOnMinimize({
      platform: 'linux',
      trayHostAvailable: true,
      trayReady: true,
    }), true);
    assert.equal(shouldHideOnMinimize({
      platform: 'linux',
      trayHostAvailable: false,
      trayReady: true,
    }), false);
    assert.equal(shouldHideOnMinimize({
      platform: 'linux',
      trayHostAvailable: false,
      trayReady: false,
    }), false);
  });

  it('never hides the window on GNOME-style Linux sessions with no tray', () => {
    const hostAvailable = linuxTrayHostAvailable({
      env: { DISPLAY: ':0', XDG_CURRENT_DESKTOP: 'GNOME' },
      execFileSync: () => {
        throw new Error('no session tray');
      },
      xembedTrayAvailable: () => false,
    });
    assert.equal(hostAvailable, false);
    assert.equal(trayHostAvailable('linux', {
      env: { DISPLAY: ':0', XDG_CURRENT_DESKTOP: 'GNOME' },
      execFileSync: () => {
        throw new Error('no session tray');
      },
      xembedTrayAvailable: () => false,
    }), false);
    assert.equal(shouldHideOnMinimize({
      platform: 'linux',
      trayHostAvailable: hostAvailable,
      trayReady: false,
    }), false);
  });

  it('treats a registered StatusNotifier watcher as a Linux tray host', () => {
    const calls = [];
    const available = linuxStatusNotifierAvailable({
      execFileSync: (_cmd, args) => {
        calls.push(args[args.length - 1]);
        if (String(args[args.length - 1]).includes('org.kde.StatusNotifierWatcher')) {
          return 'method return\n   boolean true\n';
        }
        return 'method return\n   boolean false\n';
      },
    });
    assert.equal(available, true);
    assert.equal(calls[0], 'string:org.kde.StatusNotifierWatcher');
  });

  it('treats an XEmbed system tray as a Linux tray host when StatusNotifier is absent', () => {
    const available = linuxTrayHostAvailable({
      env: { DISPLAY: ':1' },
      execFileSync: () => 'method return\n   boolean false\n',
      xembedTrayAvailable: () => true,
    });
    assert.equal(available, true);
  });

  it('does not treat a missing DISPLAY as an XEmbed tray', () => {
    assert.equal(linuxXembedTrayAvailable({
      env: {},
      xembedTrayAvailable: () => true,
    }), false);
  });

  it('parses dbus-send NameHasOwner replies', () => {
    assert.equal(dbusNameHasOwnerOutput('   boolean true\n'), true);
    assert.equal(dbusNameHasOwnerOutput('   boolean false\n'), false);
    assert.equal(queryDbusNameHasOwner('org.kde.StatusNotifierWatcher', {
      execFileSync: () => 'boolean true',
    }), true);
  });

  it('exposes restore and quit on the tray menu and leaves close unlabeled', () => {
    const restored = [];
    const quit = [];
    const menu = trayMenuTemplate({
      restore: () => restored.push('show'),
      quit: () => quit.push('quit'),
    });
    assert.deepEqual(menu.map((item) => item.label || item.type), [
      'Show Alpha Board',
      'separator',
      'Quit Alpha Board',
    ]);
    menu[0].click();
    menu[2].click();
    assert.deepEqual(restored, ['show']);
    assert.deepEqual(quit, ['quit']);
    assert.equal(menu.some((item) => /close/i.test(item.label || '')), false);
  });

  it('prefers the Windows ico tray icon and the Linux png tray icon', () => {
    assert.deepEqual(trayIconNames('win32'), ['icon.ico', 'icon.png']);
    assert.deepEqual(trayIconNames('linux'), ['icon.png', 'icon.ico']);
  });
});

describe('desktop tray wiring', () => {
  const mainSource = fs.readFileSync(path.join(__dirname, '..', 'src', 'main', 'main.js'), 'utf8');

  it('hides on minimize, restores from a second launch, and leaves close quitting the app', () => {
    assert.match(mainSource, /requestSingleInstanceLock/);
    assert.match(mainSource, /second-instance/);
    assert.match(mainSource, /mainWindow\.on\('minimize'/);
    assert.match(mainSource, /hideMainWindowToTray/);
    assert.match(mainSource, /Show Alpha Board|trayMenuTemplate/);
    assert.match(mainSource, /window-all-closed/);
    assert.doesNotMatch(mainSource, /mainWindow\.on\('close'/);
    assert.match(mainSource, /backgroundThrottling:\s*false/);
  });

  it('keeps the tray icon files in the packaged app', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
    assert.equal(pkg.build.files.includes('assets/**/*'), true);
    assert.equal(fs.existsSync(path.join(__dirname, '..', 'assets', 'icon.png')), true);
    assert.equal(fs.existsSync(path.join(__dirname, '..', 'assets', 'icon.ico')), true);
  });
});
