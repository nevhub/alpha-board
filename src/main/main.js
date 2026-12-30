'use strict';

const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, ipcMain, dialog, shell, Tray, Menu, nativeImage } = require('electron');

app.setName('Alpha Board');
const { AppStore } = require('./store');
const { TelemetryClient } = require('./telemetry-client');
const { MockTelemetryServer } = require('./mock-server');
const { DemoSimulator } = require('./simulator');
const { defaultProtoRoot } = require('./proto');
const { ContractLatch } = require('../shared/contract-latch');
const { ContractPlaceTracker } = require('../shared/contract-location');
const { normalizeFrame } = require('../shared/frame');
const { AlertEngine } = require('../shared/alert-engine');
const { EconomyTracker } = require('../shared/economy-tracker');
const { mergeSettings } = require('../shared/defaults');
const { systemCatalog } = require('../shared/system-map');
const { listHarvestables, catalogSource } = require('../shared/harvestables');
const {
  presentActions,
  resolveActionList,
  clampHoldMs,
  statusMessage,
  snapshotActions,
} = require('../shared/triggerable-actions');
const {
  normalizeShipLayout,
  isDefaultShipLayout,
} = require('../shared/ship-controls-layout');
const { QuantumTrack } = require('../shared/quantum-track');
const { FrameMerger } = require('../shared/frame-merge');
const { LocationHold } = require('../shared/location-hold');
const { AppUpdater } = require('./updater');
const { CompanionServer, DEFAULT_PORT } = require('./companion-server');
const { sanitizeTabletState } = require('../shared/companion-state');
const {
  trayHostAvailable,
  shouldHideOnMinimize,
  trayMenuTemplate,
  trayIconNames,
} = require('./tray-hide');

let mainWindow = null;
let flightWindow = null;
let store = null;
let settings = null;
let client = null;
let demoServer = null;
let demoSim = null;
let latch = new ContractLatch();
let places = new ContractPlaceTracker();
let alerts = null;
let economy = null;
let connection = {
  state: 'disconnected',
  message: 'Disconnected. The passphrase is copied from Options > Comms, FOIP, VR & Head Tracking.',
};
let latestSnapshot = null;
let calloutLog = [];
let lastUiPush = 0;
let persistTimer = null;
let viewingHistoryId = null;
const quantumTrack = new QuantumTrack();
const frameMerger = new FrameMerger();
const locationHold = new LocationHold();
let updater = null;
let companion = null;
let tray = null;
let trayReady = false;
let hiddenToTray = false;
let pendingRestore = false;
let isQuitting = false;

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    restoreMainWindow();
  });
}

function resolveProtoRoot() {
  const candidates = [];
  if (process.resourcesPath) candidates.push(path.join(process.resourcesPath, 'proto'));
  candidates.push(defaultProtoRoot());
  if (app && app.getAppPath) {
    candidates.push(path.join(app.getAppPath(), 'proto'));
    candidates.push(path.join(`${app.getAppPath()}.unpacked`, 'proto'));
  }
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(path.join(candidate, 'sc', 'game', 'telemetry', 'v1', 'api.proto'))) {
      return candidate;
    }
  }
  return defaultProtoRoot();
}

function publicSettings() {
  return mergeSettings(settings);
}

function buildState() {
  return {
    settings: publicSettings(),
    connection,
    snapshot: latestSnapshot,
    economy: economy ? economy.getState() : null,
    callouts: calloutLog.slice(0, 40),
    dataDir: store ? store.rootDir : '',
    viewingHistoryId,
    history: store ? summarizeHistory(store.loadHistory()) : [],
    version: app.getVersion(),
    update: updater ? updater.snapshot() : null,
    companion: companion ? companion.snapshot() : {
      enabled: false,
      port: (settings && settings.companionPort) || DEFAULT_PORT,
      pairingCode: '',
      pairedCount: 0,
      liveClients: 0,
      urls: [],
      localUrl: '',
    },
  };
}

function summarizeHistory(sessions) {
  return sessions.map((session) => ({
    sessionId: session.sessionId,
    startedAt: session.startedAt,
    endedAt: session.endedAt,
    startBalance: session.startBalance,
    currentBalance: session.currentBalance,
    netProfit:
      session.startBalance != null && session.currentBalance != null
        ? session.currentBalance - session.startBalance
        : 0,
    events: Array.isArray(session.ledger) ? session.ledger.length : 0,
  }));
}

function windows() {
  return [mainWindow, flightWindow].filter((win) => win && !win.isDestroyed());
}

function pushState(force) {
  const targets = windows();
  const now = Date.now();
  if (!force && now - lastUiPush < 80) return;
  if (!targets.length && !(companion && companion.clients.size)) return;
  lastUiPush = now;
  const state = buildState();
  for (const win of targets) win.webContents.send('state-update', state);
  if (companion) companion.broadcast('state', sanitizeTabletState(state));
}

function persistSession() {
  if (!store || !economy || viewingHistoryId) return;
  store.saveCurrentSession(economy.toJSON());
}

function emitCallouts(items) {
  if (!items.length) return;
  calloutLog = items.concat(calloutLog).slice(0, 80);
  for (const win of windows()) win.webContents.send('callouts', items);
  if (companion) companion.broadcast('callouts', items);
}

function resetTracking() {
  latch = new ContractLatch();
  places.reset();
  quantumTrack.reset();
  frameMerger.reset();
  locationHold.reset();
}

function handleFrame(frame) {
  const snapshot = quantumTrack.apply(places.apply(locationHold.apply(normalizeFrame(frameMerger.absorb(frame), latch))));
  latestSnapshot = snapshot;
  if (!viewingHistoryId) {
    economy.process(snapshot);
  }
  const fired = alerts.process(snapshot);
  emitCallouts(fired);
  pushState(false);
}

async function stopDemo() {
  if (demoServer) {
    await demoServer.stop();
    demoServer = null;
  }
  demoSim = null;
}

function beginFreshSession() {
  persistSession();
  if (economy) {
    const archived = economy.toJSON();
    if (archived.startBalance != null || (Array.isArray(archived.ledger) && archived.ledger.length)) {
      archived.endedAt = Date.now();
      store.archiveSession(archived);
    }
  }
  economy = new EconomyTracker();
  viewingHistoryId = null;
  syncSessionClock();
  persistSession();
}

async function startDemo() {
  await stopDemo();
  demoSim = new DemoSimulator();
  demoServer = new MockTelemetryServer({
    protoRoot: resolveProtoRoot(),
    passphrase: 'alpha-demo',
    intervalMs: 50,
    liveFactory: () => demoSim.nextFrame(),
    onAction: (actionName) => {
      if (demoSim) demoSim.applyAction(actionName);
    },
  });
  const addr = await demoServer.start();
  settings.host = addr.host;
  settings.port = addr.port;
  settings.passphrase = 'alpha-demo';
  settings.demoMode = true;
  store.saveSettings(settings);
  // A new demo run starts the wallet at 125,000. Keep that reset from looking
  // like aUEC spent on the session that was already open.
  beginFreshSession();
  return addr;
}

async function connectNow(partial) {
  settings = store.saveSettings({ ...settings, ...partial, alerts: (partial && partial.alerts) || settings.alerts });
  resetTracking();
  alerts.reset();
  client.setAutoReconnect(settings.autoReconnect);
  await client.connect({
    host: settings.host,
    port: settings.port,
    passphrase: settings.passphrase,
  });
}

function syncSessionClock() {
  if (!economy || viewingHistoryId) return;
  if (connection && connection.state === 'connected') economy.resumeClock();
  else economy.pauseClock();
}

function resolveTrayIconPath() {
  const names = trayIconNames(process.platform);
  const roots = [
    path.join(__dirname, '..', '..', 'assets'),
    path.join(app.getAppPath(), 'assets'),
    process.resourcesPath ? path.join(process.resourcesPath, 'assets') : '',
  ];
  for (const root of roots) {
    if (!root) continue;
    for (const name of names) {
      const candidate = path.join(root, name);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return path.join(__dirname, '..', '..', 'assets', names[0]);
}

function trayStatusPayload() {
  const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
  return {
    trayReady,
    hiddenToTray,
    hideSupported: canHideToTray(),
    trayHostAvailable: trayHostAvailable(process.platform),
    windowVisible: Boolean(win && win.isVisible()),
    windowMinimized: Boolean(win && win.isMinimized()),
    companionRunning: Boolean(companion && companion.server),
    companionPort: companion ? companion.snapshot().port : null,
    connectionState: connection && connection.state,
    demoMode: Boolean(settings && settings.demoMode),
  };
}

function writeTrayStatus() {
  const statusFile = String(process.env.ALPHA_BOARD_TRAY_STATUS || '').trim();
  if (!statusFile) return;
  try {
    fs.writeFileSync(statusFile, JSON.stringify(trayStatusPayload(), null, 2));
  } catch (_err) {
    // Status file is only for local verification.
  }
}

function canHideToTray() {
  return shouldHideOnMinimize({
    platform: process.platform,
    trayHostAvailable: trayHostAvailable(process.platform),
    trayReady,
  });
}

function destroyTray() {
  if (tray && !tray.isDestroyed()) tray.destroy();
  tray = null;
  trayReady = false;
}

function ensureTray() {
  if (tray && !tray.isDestroyed()) {
    trayReady = true;
    return true;
  }
  if (!trayHostAvailable(process.platform)) {
    trayReady = false;
    return false;
  }
  try {
    const iconPath = resolveTrayIconPath();
    const image = nativeImage.createFromPath(iconPath);
    tray = new Tray(image.isEmpty() ? iconPath : image);
    tray.setToolTip('Alpha Board');
    tray.setContextMenu(Menu.buildFromTemplate(trayMenuTemplate({
      restore: () => restoreMainWindow(),
      quit: () => {
        isQuitting = true;
        app.quit();
      },
    })));
    tray.on('click', () => restoreMainWindow());
    tray.on('double-click', () => restoreMainWindow());
    trayReady = true;
    writeTrayStatus();
    return true;
  } catch (_err) {
    destroyTray();
    return false;
  }
}

function hideMainWindowToTray() {
  if (!mainWindow || mainWindow.isDestroyed() || isQuitting) return;
  ensureTray();
  if (!canHideToTray()) {
    writeTrayStatus();
    return;
  }
  hiddenToTray = true;
  mainWindow.setSkipTaskbar(true);
  mainWindow.hide();
  writeTrayStatus();
}

function restoreMainWindow() {
  pendingRestore = true;
  if (!mainWindow || mainWindow.isDestroyed()) {
    if (app.isReady() && store) createWindow();
    return;
  }
  pendingRestore = false;
  hiddenToTray = false;
  mainWindow.setSkipTaskbar(false);
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  writeTrayStatus();
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 1080,
    minHeight: 720,
    backgroundColor: '#070b12',
    title: 'Alpha Board',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
    },
  });
  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  mainWindow.on('minimize', (event) => {
    if (isQuitting) return;
    ensureTray();
    if (!canHideToTray()) {
      writeTrayStatus();
      return;
    }
    if (event && typeof event.preventDefault === 'function') event.preventDefault();
    hideMainWindowToTray();
  });
  mainWindow.on('show', () => {
    hiddenToTray = false;
    if (!mainWindow.isDestroyed()) mainWindow.setSkipTaskbar(false);
    writeTrayStatus();
  });
  mainWindow.on('closed', () => {
    if (flightWindow && !flightWindow.isDestroyed()) flightWindow.close();
    mainWindow = null;
    writeTrayStatus();
  });
  if (pendingRestore) restoreMainWindow();
  ensureTray();
  writeTrayStatus();
}

function openFlightView() {
  if (flightWindow && !flightWindow.isDestroyed()) {
    flightWindow.show();
    flightWindow.focus();
    flightWindow.setAlwaysOnTop(Boolean(settings.flightViewOnTop));
    return flightWindow;
  }
  flightWindow = new BrowserWindow({
    width: 420,
    height: 640,
    minWidth: 340,
    minHeight: 480,
    backgroundColor: '#070b12',
    title: 'Alpha Board Flight',
    autoHideMenuBar: true,
    alwaysOnTop: Boolean(settings.flightViewOnTop),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  flightWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'), { query: { view: 'flight' } });
  flightWindow.on('closed', () => {
    flightWindow = null;
  });
  return flightWindow;
}

async function maybeAutoConnect() {
  if (!settings || !String(settings.passphrase || '').trim()) return;
  if (settings.demoMode) return;
  try {
    await connectNow({});
  } catch (_err) {
    // Reconnect loop continues from the telemetry client.
  }
}

function companionStaticRoots() {
  const srcRoot = path.join(__dirname, '..');
  const tabletDir = path.join(srcRoot, 'tablet');
  const rendererDir = path.join(srcRoot, 'renderer');
  const sharedDir = path.join(srcRoot, 'shared');
  return [{
    dir: tabletDir,
    map: {
      '/': path.join(tabletDir, 'index.html'),
      '/index.html': path.join(tabletDir, 'index.html'),
      '/styles.css': path.join(rendererDir, 'styles.css'),
      '/app.js': path.join(rendererDir, 'app.js'),
      '/controls.js': path.join(rendererDir, 'controls.js'),
      '/audio.js': path.join(rendererDir, 'audio.js'),
      '/star-map-search.js': path.join(sharedDir, 'star-map-search.js'),
      '/control-states.js': path.join(sharedDir, 'control-states.js'),
      '/shared/harvestables.json': path.join(sharedDir, 'harvestables.json'),
      '/shared/system-catalog.json': path.join(sharedDir, 'system-catalog.json'),
      '/star-map-search.js': path.join(sharedDir, 'star-map-search.js'),
      '/control-states.js': path.join(sharedDir, 'control-states.js'),
      '/ship-controls-layout.js': path.join(sharedDir, 'ship-controls-layout.js'),
      '/flight-gauges.js': path.join(sharedDir, 'flight-gauges.js'),
      '/fonts/B612-Regular.ttf': path.join(rendererDir, 'fonts', 'B612-Regular.ttf'),
      '/fonts/B612-Bold.ttf': path.join(rendererDir, 'fonts', 'B612-Bold.ttf'),
    },
  }];
}

async function listTriggerableActions() {
  const connected = Boolean(client && connection && connection.state === 'connected');
  let liveActions = null;
  let liveError = '';
  if (connected) {
    try {
      liveActions = await client.listActions();
    } catch (err) {
      liveError = err && (err.details || err.message) ? (err.details || err.message) : 'Could not read the live action list';
      liveActions = null;
    }
  }
  const resolved = resolveActionList({
    connected: connected && Array.isArray(liveActions),
    liveActions,
    demoMode: Boolean(settings && settings.demoMode),
  });
  const presented = presentActions(resolved.actions);
  const shipLayout = settings && settings.shipControlsLayout
    ? normalizeShipLayout(settings.shipControlsLayout, presented.groups)
    : null;
  return {
    source: resolved.source,
    connected,
    demoMode: Boolean(settings && settings.demoMode),
    canTrigger: connected,
    liveError,
    holdMaxMs: 10000,
    actions: presented.actions,
    groups: presented.groups,
    shipLayout,
  };
}

function persistShipControlsLayout(layout) {
  const presented = presentActions(snapshotActions());
  let next = null;
  if (layout && typeof layout === 'object') {
    const normalized = normalizeShipLayout(layout, presented.groups);
    next = isDefaultShipLayout(normalized, presented.groups) ? null : normalized;
  }
  settings = store.saveSettings({
    ...settings,
    shipControlsLayout: next,
  });
  pushState(true);
  return { ok: true, shipLayout: next };
}

async function triggerGameAction(payload) {
  const actionName = String((payload && payload.actionName) || '').trim();
  const holdMs = clampHoldMs(payload && payload.holdMs);
  if (!actionName) return { ok: false, message: 'No action was named' };
  if (!client || !connection || connection.state !== 'connected') {
    return { ok: false, message: 'Connect to Game Telemetry, or turn on Demo simulator, before sending a control.' };
  }
  let liveActions = [];
  try {
    liveActions = await client.listActions();
  } catch (err) {
    return { ok: false, message: err && (err.details || err.message) ? (err.details || err.message) : 'Could not confirm the live action list' };
  }
  const listed = (liveActions || []).find((action) => (action.actionName || action.name) === actionName);
  if (!listed) {
    return { ok: false, message: 'That action is not on the live list from the game.' };
  }
  if (holdMs > 0 && !listed.holdable) {
    return { ok: false, message: 'That action cannot be held.' };
  }
  if (listed.holdable && holdMs <= 0) {
    return { ok: false, message: 'Hold that button, then release it.' };
  }
  try {
    const response = await client.triggerAction(actionName, listed.holdable ? holdMs : 0);
    const status = response && response.status;
    const ok = status === 'TRIGGER_GAME_ACTION_STATUS_OK' || status === 1 || status === '1';
    return {
      ok,
      status,
      message: statusMessage(status, response && response.message),
      actionName,
      holdMs: listed.holdable ? holdMs : 0,
    };
  } catch (err) {
    return { ok: false, message: err && (err.details || err.message) ? (err.details || err.message) : 'The control was not sent' };
  }
}

async function startCompanion() {
  if (companion && companion.server) return companion.snapshot();
  companion = new CompanionServer({
    port: Number(settings && settings.companionPort) || DEFAULT_PORT,
    host: '0.0.0.0',
    tokenPath: path.join(store.rootDir, 'companion-tokens.json'),
    getState: () => sanitizeTabletState(buildState()),
    listActions: listTriggerableActions,
    triggerAction: triggerGameAction,
    saveShipLayout: async (layout) => persistShipControlsLayout(layout),
    getHarvestables: () => ({ source: catalogSource, items: listHarvestables() }),
    getCatalog: () => systemCatalog(),
    updateTabletSettings: async (partial) => {
      const allowed = {};
      if (partial && partial.masterVolume != null) allowed.masterVolume = partial.masterVolume;
      if (partial && partial.ttsEnabled != null) allowed.ttsEnabled = partial.ttsEnabled;
      if (partial && partial.chimeEnabled != null) allowed.chimeEnabled = partial.chimeEnabled;
      if (partial && partial.voiceName != null) allowed.voiceName = partial.voiceName;
      if (partial && partial.alerts) allowed.alerts = partial.alerts;
      settings = store.saveSettings({
        ...settings,
        ...allowed,
        alerts: allowed.alerts || settings.alerts,
      });
      alerts.configure(settings.alerts);
      pushState(true);
      return sanitizeTabletState(buildState());
    },
    staticRoots: companionStaticRoots(),
    onChange: () => {
      const statusFile = String(process.env.ALPHA_BOARD_COMPANION_STATUS || '').trim();
      if (statusFile && companion) {
        try {
          fs.writeFileSync(statusFile, JSON.stringify(companion.snapshot(), null, 2));
        } catch (_err) {
          // Status file is only for local verification.
        }
      }
      if (mainWindow && !mainWindow.isDestroyed()) pushState(true);
    },
  });
  await companion.start();
  return companion.snapshot();
}

async function stopCompanion() {
  if (!companion) return;
  await companion.stop();
  companion = null;
}

function registerIpc() {
  ipcMain.handle('get-state', () => buildState());
  ipcMain.handle('get-system-catalog', () => systemCatalog());
  ipcMain.handle('get-harvestables', () => ({
    source: catalogSource,
    items: listHarvestables(),
  }));

  ipcMain.handle('list-triggerable-actions', () => listTriggerableActions());
  ipcMain.handle('trigger-game-action', (_event, payload) => triggerGameAction(payload));
  ipcMain.handle('save-ship-controls-layout', (_event, layout) => persistShipControlsLayout(layout));

  ipcMain.handle('connect', async (_event, opts) => {
    if (settings.demoMode) {
      await startDemo();
    }
    await connectNow(opts || {});
    pushState(true);
    return buildState();
  });

  ipcMain.handle('disconnect', async () => {
    client.disconnect();
    if (settings.demoMode) {
      settings.demoMode = false;
      store.saveSettings(settings);
      await stopDemo();
    }
    pushState(true);
    return buildState();
  });

  ipcMain.handle('set-demo', async (_event, enabled) => {
    if (enabled) {
      await startDemo();
      resetTracking();
      alerts.reset();
      client.setAutoReconnect(true);
      await client.connect({
        host: settings.host,
        port: settings.port,
        passphrase: settings.passphrase,
      });
    } else {
      client.disconnect();
      settings.demoMode = false;
      settings.host = '127.0.0.1';
      settings.port = 2942;
      if (settings.passphrase === 'alpha-demo') settings.passphrase = '';
      store.saveSettings(settings);
      await stopDemo();
    }
    pushState(true);
    return buildState();
  });

  ipcMain.handle('update-settings', (_event, partial) => {
    settings = store.saveSettings({
      ...settings,
      ...partial,
      alerts: partial && partial.alerts ? partial.alerts : settings.alerts,
    });
    alerts.configure(settings.alerts);
    client.setAutoReconnect(settings.autoReconnect);
    pushState(true);
    return buildState();
  });

  ipcMain.handle('test-alert', (_event, ruleId) => {
    const preview = alerts.preview(ruleId);
    if (preview) emitCallouts([preview]);
    pushState(true);
    return preview;
  });

  ipcMain.handle('test-voice', () => {
    const preview = {
      id: `test-voice-${Date.now()}`,
      ruleId: 'test_voice',
      text: 'Alpha Board voice check',
      voiceText: 'Alpha Board voice check',
      voice: true,
      chime: false,
      timestamp: Date.now(),
      preview: true,
    };
    emitCallouts([preview]);
    return preview;
  });

  ipcMain.handle('test-chime', () => {
    const preview = {
      id: `test-chime-${Date.now()}`,
      ruleId: 'test_chime',
      text: 'Chime check',
      voiceText: '',
      voice: false,
      chime: true,
      timestamp: Date.now(),
      preview: true,
    };
    emitCallouts([preview]);
    return preview;
  });

  ipcMain.handle('new-session', () => {
    beginFreshSession();
    pushState(true);
    return buildState();
  });

  ipcMain.handle('list-sessions', () => summarizeHistory(store.loadHistory()));

  ipcMain.handle('load-session', (_event, sessionId) => {
    if (!sessionId) {
      const current = store.loadCurrentSession();
      economy = current ? EconomyTracker.fromJSON(current) : new EconomyTracker();
      viewingHistoryId = null;
    } else {
      const found = store.loadHistory().find((session) => session.sessionId === sessionId);
      if (found) {
        persistSession();
        economy = EconomyTracker.fromJSON(found);
        viewingHistoryId = sessionId;
      }
    }
    pushState(true);
    return buildState();
  });

  ipcMain.handle('export-csv', async () => {
    const csv = economy.exportCsv();
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Export session CSV',
      defaultPath: `alpha-board-${economy.sessionId}.csv`,
      filters: [{ name: 'CSV', extensions: ['csv'] }],
    });
    if (!result.canceled && result.filePath) {
      fs.writeFileSync(result.filePath, csv, 'utf8');
      return { ok: true, path: result.filePath };
    }
    return { ok: false };
  });

  ipcMain.handle('check-update', async () => {
    if (!updater) return buildState();
    await updater.check({ download: Boolean(settings.autoDownloadUpdates) });
    pushState(true);
    return buildState();
  });

  ipcMain.handle('download-update', async () => {
    if (!updater) return buildState();
    await updater.download();
    pushState(true);
    return buildState();
  });

  ipcMain.handle('install-update', async () => {
    if (!updater) return { ok: false };
    persistSession();
    const result = await updater.install();
    pushState(true);
    if (result.ok && result.quit) {
      if (result.relaunch) app.relaunch();
      setTimeout(() => app.quit(), 400);
    }
    return { ok: Boolean(result.ok), state: buildState() };
  });

  ipcMain.handle('open-update-folder', async () => {
    const file = updater && updater.snapshot().downloadedPath;
    if (!file) return { ok: false };
    shell.showItemInFolder(file);
    return { ok: true };
  });

  ipcMain.handle('open-flight-view', () => {
    openFlightView();
    pushState(true);
    return buildState();
  });

  ipcMain.handle('close-flight-view', () => {
    if (flightWindow && !flightWindow.isDestroyed()) flightWindow.close();
    return buildState();
  });

  ipcMain.handle('set-flight-view-on-top', (_event, onTop) => {
    settings = store.saveSettings({ ...settings, flightViewOnTop: Boolean(onTop) });
    if (flightWindow && !flightWindow.isDestroyed()) {
      flightWindow.setAlwaysOnTop(Boolean(settings.flightViewOnTop));
    }
    pushState(true);
    return buildState();
  });

  ipcMain.handle('set-companion', async (_event, enabled) => {
    settings = store.saveSettings({ ...settings, companionEnabled: Boolean(enabled) });
    if (settings.companionEnabled) await startCompanion();
    else await stopCompanion();
    pushState(true);
    return buildState();
  });

  ipcMain.handle('rotate-companion-code', () => {
    if (companion) companion.rotatePairingCode();
    pushState(true);
    return buildState();
  });

  ipcMain.handle('revoke-companion-tablets', () => {
    if (companion) companion.revokeTokens();
    pushState(true);
    return buildState();
  });
}

function localUpdateFeed() {
  const feed = String(process.env.ALPHA_BOARD_UPDATE_FEED || '').trim();
  if (!feed) return '';
  try {
    const parsed = new URL(feed);
    if (parsed.protocol === 'http:' && (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')) {
      return feed;
    }
  } catch (_err) {
    return '';
  }
  return '';
}

app.whenReady().then(() => {
  if (!gotSingleInstanceLock) return;
  store = new AppStore(app.getPath('userData'));
  settings = store.loadSettings();
  alerts = new AlertEngine(settings.alerts);
  const saved = store.loadCurrentSession();
  economy = saved ? EconomyTracker.fromJSON(saved) : new EconomyTracker();
  if (settings.demoMode) {
    settings.demoMode = false;
    settings.host = '127.0.0.1';
    settings.port = 2942;
    if (settings.passphrase === 'alpha-demo') settings.passphrase = '';
    store.saveSettings(settings);
  }
  economy.pauseClock();
  client = new TelemetryClient({
    protoRoot: resolveProtoRoot(),
    autoReconnect: settings.autoReconnect,
    onFrame: handleFrame,
    onStatus: (status) => {
      connection = status;
      try {
        syncSessionClock();
        pushState(true);
      } catch (_err) {
        // Keep the reconnect loop alive if a UI push fails.
      }
    },
  });
  persistTimer = setInterval(persistSession, 2000);
  updater = new AppUpdater({
    currentVersion: app.getVersion(),
    userData: app.getPath('userData'),
    platform: process.platform,
    packaged: app.isPackaged,
    feedUrl: localUpdateFeed(),
    getToken: () => (settings && settings.githubToken) || process.env.ALPHA_BOARD_GITHUB_TOKEN || '',
    onChange: () => pushState(true),
  });
  registerIpc();
  createWindow();
  if (process.env.ALPHA_BOARD_COMPANION === '1') {
    settings = store.saveSettings({ ...settings, companionEnabled: true });
  }

  mainWindow.webContents.once('did-finish-load', async () => {
    if (settings.autoCheckUpdates && process.env.ALPHA_BOARD_SKIP_UPDATE !== '1') {
      updater.check({ download: Boolean(settings.autoDownloadUpdates) }).then(() => pushState(true));
    }
    if (settings.companionEnabled) {
      try {
        await startCompanion();
      } catch (err) {
        console.error(err);
      }
    }
    if (process.env.ALPHA_BOARD_AUTOSTART_DEMO === '1') {
      await startDemo();
      resetTracking();
      alerts.reset();
      client.setAutoReconnect(true);
      await client.connect({
        host: settings.host,
        port: settings.port,
        passphrase: settings.passphrase,
      });
      pushState(true);
    } else {
      await maybeAutoConnect();
      pushState(true);
    }
    if (process.env.ALPHA_BOARD_CAPTURE) {
      setTimeout(async () => {
        try {
          const dest = process.env.ALPHA_BOARD_CAPTURE;
          const shot = async (file) => {
            const image = await mainWindow.webContents.capturePage();
            fs.writeFileSync(file, image.toPNG());
          };
          await mainWindow.webContents.executeJavaScript(
            'document.querySelector(".map-card") && document.querySelector(".map-card").scrollIntoView({ block: "start" })'
          );
          await new Promise((resolve) => setTimeout(resolve, 300));
          await shot(dest);
          if (process.env.ALPHA_BOARD_CAPTURE_TABS === '1') {
            const dir = path.dirname(dest);
            for (const tab of ['callouts', 'economy', 'settings']) {
              await mainWindow.webContents.executeJavaScript(
                `document.querySelector('.tab[data-tab="${tab}"]').click()`
              );
              await new Promise((resolve) => setTimeout(resolve, 400));
              await shot(path.join(dir, `${tab}.png`));
            }
          }
        } catch (err) {
          console.error(err);
        }
        app.quit();
      }, Number(process.env.ALPHA_BOARD_CAPTURE_MS || 4500));
    }
  });
});

app.on('window-all-closed', async () => {
  persistSession();
  if (client) client.disconnect(false);
  await stopDemo();
  await stopCompanion();
  if (persistTimer) clearInterval(persistTimer);
  destroyTray();
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  isQuitting = true;
  destroyTray();
  if (flightWindow && !flightWindow.isDestroyed()) flightWindow.destroy();
});

app.on('activate', () => {
  restoreMainWindow();
});
