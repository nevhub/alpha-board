'use strict';

const { execFileSync } = require('child_process');

const STATUS_NOTIFIER_WATCHERS = [
  'org.kde.StatusNotifierWatcher',
  'org.freedesktop.StatusNotifierWatcher',
];

function dbusNameHasOwnerOutput(output) {
  return /\bboolean\s+true\b/.test(String(output || ''));
}

function queryDbusNameHasOwner(name, options = {}) {
  const run = options.execFileSync || execFileSync;
  const env = options.env || process.env;
  try {
    const output = run(
      'dbus-send',
      [
        '--session',
        '--print-reply',
        '--dest=org.freedesktop.DBus',
        '/org/freedesktop/DBus',
        'org.freedesktop.DBus.NameHasOwner',
        `string:${name}`,
      ],
      {
        encoding: 'utf8',
        timeout: 1500,
        env,
        stdio: ['ignore', 'pipe', 'ignore'],
      }
    );
    return dbusNameHasOwnerOutput(output);
  } catch (_err) {
    return false;
  }
}

function linuxStatusNotifierAvailable(options = {}) {
  const names = options.watchers || STATUS_NOTIFIER_WATCHERS;
  return names.some((name) => queryDbusNameHasOwner(name, options));
}

function linuxXembedTrayAvailable(options = {}) {
  const env = options.env || process.env;
  if (!env.DISPLAY) return false;
  if (typeof options.xembedTrayAvailable === 'function') {
    return Boolean(options.xembedTrayAvailable(env));
  }
  const run = options.execFileSync || execFileSync;
  try {
    const output = run(
      'python3',
      [
        '-c',
        [
          'import ctypes, ctypes.util, os, sys',
          'lib = ctypes.util.find_library("X11")',
          'if not lib: sys.exit(2)',
          'X11 = ctypes.cdll.LoadLibrary(lib)',
          'X11.XOpenDisplay.restype = ctypes.c_void_p',
          'X11.XOpenDisplay.argtypes = [ctypes.c_char_p]',
          'X11.XInternAtom.restype = ctypes.c_ulong',
          'X11.XInternAtom.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_int]',
          'X11.XGetSelectionOwner.restype = ctypes.c_ulong',
          'X11.XGetSelectionOwner.argtypes = [ctypes.c_void_p, ctypes.c_ulong]',
          'dpy = X11.XOpenDisplay(os.environ.get("DISPLAY", "").encode())',
          'if not dpy: sys.exit(3)',
          'atom = X11.XInternAtom(dpy, b"_NET_SYSTEM_TRAY_S0", 1)',
          'owner = X11.XGetSelectionOwner(dpy, atom) if atom else 0',
          'sys.exit(0 if owner else 1)',
        ].join('\n'),
      ],
      {
        encoding: 'utf8',
        timeout: 1500,
        env,
        stdio: ['ignore', 'pipe', 'ignore'],
      }
    );
    return output != null;
  } catch (_err) {
    return false;
  }
}

function linuxTrayHostAvailable(options = {}) {
  if (linuxStatusNotifierAvailable(options)) return true;
  return linuxXembedTrayAvailable(options);
}

function trayHostAvailable(platform, options = {}) {
  if (platform === 'win32') return true;
  if (platform === 'linux') return linuxTrayHostAvailable(options);
  return false;
}

function shouldHideOnMinimize({ platform, trayHostAvailable: hostAvailable, trayReady }) {
  if (!trayReady) return false;
  if (platform === 'win32') return true;
  if (platform === 'linux') return Boolean(hostAvailable);
  return false;
}

function trayMenuTemplate({ restore, quit }) {
  return [
    { label: 'Show Alpha Board', click: restore },
    { type: 'separator' },
    { label: 'Quit Alpha Board', click: quit },
  ];
}

function trayIconNames(platform) {
  return platform === 'win32' ? ['icon.ico', 'icon.png'] : ['icon.png', 'icon.ico'];
}

module.exports = {
  STATUS_NOTIFIER_WATCHERS,
  dbusNameHasOwnerOutput,
  queryDbusNameHasOwner,
  linuxStatusNotifierAvailable,
  linuxXembedTrayAvailable,
  linuxTrayHostAvailable,
  trayHostAvailable,
  shouldHideOnMinimize,
  trayMenuTemplate,
  trayIconNames,
};
