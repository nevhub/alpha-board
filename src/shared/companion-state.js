'use strict';

const TABLET_CONNECTION_MESSAGES = {
  connected: 'Live feed from the game PC.',
  connecting: 'The game PC is connecting to Game Telemetry.',
  disconnected: 'The game PC is not connected to Game Telemetry.',
  unauthenticated: 'The game PC needs its telemetry passphrase. The tablet does not receive that passphrase.',
  error: 'The game PC telemetry link has an error.',
};

function tabletConnection(connection) {
  const state = (connection && connection.state) || 'disconnected';
  return {
    state,
    message: TABLET_CONNECTION_MESSAGES[state] || TABLET_CONNECTION_MESSAGES.disconnected,
  };
}

function sanitizeTabletSettings(settings) {
  const src = settings || {};
  return {
    masterVolume: src.masterVolume == null ? 0.85 : src.masterVolume,
    ttsEnabled: src.ttsEnabled !== false,
    chimeEnabled: src.chimeEnabled !== false,
    voiceName: src.voiceName || '',
    demoMode: Boolean(src.demoMode),
    alerts: src.alerts || {},
    flightViewOnTop: false,
    autoReconnect: false,
    autoCheckUpdates: false,
    autoDownloadUpdates: false,
    host: '',
    port: 0,
    passphrase: '',
    githubToken: '',
    shipControlsLayout: src.shipControlsLayout && typeof src.shipControlsLayout === 'object'
      ? src.shipControlsLayout
      : null,
  };
}

function sanitizeTabletState(state) {
  const src = state || {};
  return {
    settings: sanitizeTabletSettings(src.settings),
    connection: tabletConnection(src.connection),
    snapshot: src.snapshot || null,
    economy: src.economy || null,
    callouts: Array.isArray(src.callouts) ? src.callouts : [],
    dataDir: '',
    viewingHistoryId: src.viewingHistoryId || null,
    history: Array.isArray(src.history) ? src.history : [],
    version: src.version || '',
    update: null,
    companion: { role: 'tablet' },
  };
}

function payloadHasSecrets(payload, secrets) {
  const text = JSON.stringify(payload || {});
  return (secrets || []).filter(Boolean).some((secret) => text.includes(String(secret)));
}

const api = {
  TABLET_CONNECTION_MESSAGES,
  tabletConnection,
  sanitizeTabletSettings,
  sanitizeTabletState,
  payloadHasSecrets,
};

if (typeof module === 'object' && module.exports) {
  module.exports = api;
}
if (typeof globalThis !== 'undefined') {
  globalThis.CompanionState = api;
}
