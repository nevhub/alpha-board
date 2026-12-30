'use strict';

(function initTabletBridge() {
  const STORE_KEY = 'alpha-board-tablet';
  const updateListeners = [];
  const calloutListeners = [];
  let eventAbort = null;
  let reconnectTimer = null;
  let lastState = null;
  let nativeWaiters = [];

  function nativeApp() {
    return window.AlphaBoardAndroid || null;
  }

  function nativeJson(method, fallback) {
    const app = nativeApp();
    if (!app || typeof app[method] !== 'function') return fallback;
    try {
      const raw = app[method]();
      if (raw && typeof raw === 'object') return raw;
      return raw ? JSON.parse(raw) : fallback;
    } catch (_err) {
      return fallback;
    }
  }

  function apkVersion() {
    const app = nativeApp();
    if (!app || typeof app.getVersion !== 'function') return '';
    try {
      return String(app.getVersion() || '').trim();
    } catch (_err) {
      return '';
    }
  }

  function nativeUpdate() {
    return nativeJson('getUpdateState', null);
  }

  function nativeFlag(method, fallback) {
    const app = nativeApp();
    if (!app || typeof app[method] !== 'function') return fallback;
    try {
      return Boolean(app[method]());
    } catch (_err) {
      return fallback;
    }
  }

  function displayVersion(state) {
    const apk = apkVersion();
    if (!apk) return (state && state.version) || 'tablet';
    const pc = state && state.companion && state.companion.paired ? String(state.version || '').trim() : '';
    if (pc && pc !== 'tablet' && pc !== apk) return `${apk} · PC ${pc}`;
    return apk;
  }

  function withTabletUpdate(state) {
    const next = state || offlineState();
    lastState = next;
    if (!nativeApp()) return next;
    const saved = stored();
    return {
      ...next,
      settings: {
        ...(next.settings || {}),
        autoCheckUpdates: nativeFlag('getAutoCheck', saved.autoCheckUpdates !== false),
        autoDownloadUpdates: nativeFlag('getAutoDownload', saved.autoDownloadUpdates !== false),
      },
      version: displayVersion(next),
      apkVersion: apkVersion(),
      pcVersion: next.companion && next.companion.paired ? next.version : '',
      update: nativeUpdate(),
    };
  }

  function settleNativeWaiters() {
    const waiters = nativeWaiters;
    nativeWaiters = [];
    waiters.forEach((resolve) => resolve(withTabletUpdate(lastState || offlineState())));
  }

  function waitForNative(start) {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        nativeWaiters = nativeWaiters.filter((waiter) => waiter !== finish);
        resolve(withTabletUpdate(lastState || offlineState()));
      }, 60000);
      function finish(state) {
        clearTimeout(timer);
        resolve(state);
      }
      nativeWaiters.push(finish);
      start();
    });
  }

  function onNativeUpdate() {
    const state = withTabletUpdate(lastState || offlineState());
    emitUpdate(state);
    const update = state.update || {};
    if (!['checking', 'downloading'].includes(update.state)) settleNativeWaiters();
  }

  function stored() {
    try {
      return JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {};
    } catch (_err) {
      return {};
    }
  }

  function saveStored(next) {
    localStorage.setItem(STORE_KEY, JSON.stringify(next));
  }

  const SHIP_LAYOUT_KEY = 'alpha-board-ship-controls-layout';

  function readLocalShipLayout() {
    try {
      const raw = JSON.parse(localStorage.getItem(SHIP_LAYOUT_KEY) || 'null');
      return raw && typeof raw === 'object' ? raw : null;
    } catch (_err) {
      return null;
    }
  }

  function writeLocalShipLayout(layout) {
    if (!layout) localStorage.removeItem(SHIP_LAYOUT_KEY);
    else localStorage.setItem(SHIP_LAYOUT_KEY, JSON.stringify(layout));
  }

  function defaultHost() {
    const saved = stored();
    if (saved.host) return saved.host;
    if (location.protocol === 'http:' || location.protocol === 'https:') {
      const host = String(location.hostname || '');
      if (host && host !== 'localhost' && host !== '127.0.0.1' && host !== '::1') {
        return location.host;
      }
    }
    return '';
  }

  function apiBase() {
    const saved = stored();
    const host = String(saved.host || defaultHost() || '').trim();
    if (!host) return '';
    if (/^https?:\/\//i.test(host)) return host.replace(/\/+$/, '');
    return `http://${host.replace(/\/+$/, '')}`;
  }

  function token() {
    return stored().token || '';
  }

  function offlineState(message) {
    return {
      settings: {
        masterVolume: 0.85,
        ttsEnabled: true,
        chimeEnabled: true,
        voiceName: '',
        demoMode: false,
        alerts: {},
        flightViewOnTop: false,
        autoReconnect: false,
        autoCheckUpdates: nativeApp() ? nativeFlag('getAutoCheck', true) : false,
        autoDownloadUpdates: nativeApp() ? nativeFlag('getAutoDownload', true) : false,
        host: '',
        port: 0,
        passphrase: '',
        githubToken: '',
      },
      connection: {
        state: 'disconnected',
        message: message || 'Pair with the game PC to see live Hud, Controls, Ship Health, Ship MFD, and maps.',
      },
      snapshot: null,
      economy: null,
      callouts: [],
      dataDir: '',
      viewingHistoryId: null,
      history: [],
      version: apkVersion() || 'tablet',
      update: nativeUpdate(),
      companion: { role: 'tablet', paired: Boolean(token()) },
    };
  }

  async function api(path, options = {}) {
    const base = apiBase();
    if (!base) throw new Error('Enter the game PC address first.');
    const headers = { ...(options.headers || {}) };
    if (token()) headers.Authorization = `Bearer ${token()}`;
    if (options.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
    const response = await fetch(`${base}${path}`, { ...options, headers });
    const text = await response.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch (_err) { json = null; }
    if (!response.ok) {
      const message = (json && json.message) || `PC link failed (${response.status})`;
      const err = new Error(message);
      err.status = response.status;
      throw err;
    }
    return json;
  }

  function emitUpdate(state) {
    updateListeners.forEach((callback) => callback(state));
  }

  function emitCallouts(items) {
    calloutListeners.forEach((callback) => callback(items));
  }

  async function readSse(response) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split('\n\n');
      buffer = parts.pop();
      parts.forEach((block) => {
        let event = 'message';
        const dataLines = [];
        block.split('\n').forEach((line) => {
          if (line.startsWith('event:')) event = line.slice(6).trim();
          if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
        });
        if (!dataLines.length) return;
        const payload = JSON.parse(dataLines.join('\n'));
        if (event === 'callouts') emitCallouts(payload);
        else emitUpdate(withTabletUpdate(payload));
      });
    }
  }

  function stopEvents() {
    if (eventAbort) {
      eventAbort.abort();
      eventAbort = null;
    }
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  }

  async function startEvents() {
    stopEvents();
    if (!token() || !apiBase()) return;
    eventAbort = new AbortController();
    try {
      const response = await fetch(`${apiBase()}/api/events`, {
        headers: { Authorization: `Bearer ${token()}` },
        signal: eventAbort.signal,
      });
      if (response.status === 401) {
        const next = stored();
        delete next.token;
        saveStored(next);
        emitUpdate(withTabletUpdate(offlineState('Pairing expired. Enter the new code from the game PC.')));
        return;
      }
      if (!response.ok) throw new Error('Live PC link failed');
      await readSse(response);
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
    reconnectTimer = setTimeout(() => {
      startEvents();
    }, 1500);
  }

  function sortHarvestables(catalog) {
    const items = ((catalog && catalog.items) || []).map((item) => ({
      ...item,
      locations: [...(item.locations || [])],
    }));
    items.sort((left, right) => String(left.name || '').localeCompare(String(right.name || ''), 'en', { sensitivity: 'base' }));
    return { source: (catalog && catalog.source) || '', items };
  }

  async function loadLocalJson(path) {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`Could not read ${path}`);
    return response.json();
  }

  async function pairNow() {
    const hostInput = document.getElementById('tablet-host');
    const codeInput = document.getElementById('tablet-code');
    const host = String((hostInput && hostInput.value) || defaultHost() || '').trim();
    const code = String((codeInput && codeInput.value) || '').replace(/\D/g, '');
    const status = document.getElementById('tablet-pair-status');
    if (!host) {
      if (status) status.textContent = 'Enter the game PC address shown in Alpha Board Settings.';
      return withTabletUpdate(offlineState('Enter the game PC address shown in Alpha Board Settings.'));
    }
    if (code.length !== 6) {
      if (status) status.textContent = 'Enter the 6-digit pairing code from the game PC.';
      return withTabletUpdate(offlineState('Enter the 6-digit pairing code from the game PC.'));
    }
    saveStored({ ...stored(), host });
    const paired = await api('/api/pair', { method: 'POST', body: JSON.stringify({ code }) });
    saveStored({ ...stored(), host, token: paired.token });
    if (status) status.textContent = 'Paired. Live pages now use the game PC.';
    await startEvents();
    return withTabletUpdate(await api('/api/state'));
  }

  window.alphaBoard = {
    getState: async () => {
      if (!token() || !apiBase()) return withTabletUpdate(offlineState());
      try {
        const state = await api('/api/state');
        startEvents();
        return withTabletUpdate(state);
      } catch (err) {
        return withTabletUpdate(offlineState(err.message || 'The game PC link is not available.'));
      }
    },
    getSystemCatalog: async () => {
      try {
        return await loadLocalJson('shared/system-catalog.json');
      } catch (_err) {
        if (token() && apiBase()) return api('/api/catalog');
        return [];
      }
    },
    getHarvestables: async () => {
      try {
        return sortHarvestables(await loadLocalJson('shared/harvestables.json'));
      } catch (_err) {
        if (apiBase()) return api('/api/harvestables');
        return { items: [] };
      }
    },
    listTriggerableActions: async () => {
      if (!token() || !apiBase()) {
        try {
          const offline = await loadLocalJson('offline-actions.json');
          return { ...offline, canTrigger: false, connected: false, shipLayout: readLocalShipLayout() };
        } catch (_err) {
          return {
            source: 'snapshot',
            connected: false,
            demoMode: false,
            canTrigger: false,
            liveError: '',
            holdMaxMs: 10000,
            actions: [],
            groups: [],
            shipLayout: readLocalShipLayout(),
          };
        }
      }
      return api('/api/actions');
    },
    saveShipControlsLayout: async (layout) => {
      if (!token() || !apiBase()) {
        writeLocalShipLayout(layout);
        return { ok: true, shipLayout: layout || null, local: true };
      }
      return api('/api/ship-controls-layout', { method: 'POST', body: JSON.stringify({ layout: layout || null }) });
    },
    triggerGameAction: async (payload) => {
      if (!token() || !apiBase()) {
        return { ok: false, message: 'Pair with the game PC before sending a control.' };
      }
      return api('/api/trigger', { method: 'POST', body: JSON.stringify(payload || {}) });
    },
    connect: () => pairNow(),
    disconnect: async () => {
      stopEvents();
      const next = stored();
      delete next.token;
      saveStored(next);
      return withTabletUpdate(offlineState());
    },
    setDemo: async () => window.alphaBoard.getState(),
    updateSettings: async (partial) => {
      const nextPartial = partial || {};
      const app = nativeApp();
      if (app) {
        if (Object.prototype.hasOwnProperty.call(nextPartial, 'autoCheckUpdates')) {
          app.setAutoCheck(Boolean(nextPartial.autoCheckUpdates));
        }
        if (Object.prototype.hasOwnProperty.call(nextPartial, 'autoDownloadUpdates')) {
          app.setAutoDownload(Boolean(nextPartial.autoDownloadUpdates));
        }
        saveStored({
          ...stored(),
          autoCheckUpdates: nativeFlag('getAutoCheck', true),
          autoDownloadUpdates: nativeFlag('getAutoDownload', true),
        });
      }
      if (!token() || !apiBase()) return withTabletUpdate(offlineState());
      return withTabletUpdate(await api('/api/settings', { method: 'POST', body: JSON.stringify(nextPartial) }));
    },
    testAlert: async () => null,
    testVoice: async () => ({
      id: `test-voice-${Date.now()}`,
      text: 'Alpha Board voice check',
      voiceText: 'Alpha Board voice check',
      voice: true,
      chime: false,
      timestamp: Date.now(),
      preview: true,
    }),
    testChime: async () => ({
      id: `test-chime-${Date.now()}`,
      text: 'Chime check',
      voiceText: '',
      voice: false,
      chime: true,
      timestamp: Date.now(),
      preview: true,
    }),
    newSession: async () => window.alphaBoard.getState(),
    listSessions: async () => [],
    loadSession: async () => window.alphaBoard.getState(),
    exportCsv: async () => ({ ok: false }),
    checkUpdate: async () => {
      const app = nativeApp();
      if (!app) return window.alphaBoard.getState();
      return waitForNative(() => app.checkUpdate());
    },
    downloadUpdate: async () => {
      const app = nativeApp();
      if (!app) return window.alphaBoard.getState();
      return waitForNative(() => app.downloadUpdate());
    },
    installUpdate: async () => {
      const app = nativeApp();
      if (!app) return { ok: false };
      app.installUpdate();
      const state = await window.alphaBoard.getState();
      return { ok: true, state };
    },
    openUpdateFolder: async () => ({ ok: false }),
    openFlightView: async () => {
      document.body.classList.add('flight-mode');
      const view = document.getElementById('flight-view');
      if (view) view.classList.remove('hidden');
      return window.alphaBoard.getState();
    },
    closeFlightView: async () => window.alphaBoard.getState(),
    setFlightViewOnTop: async () => window.alphaBoard.getState(),
    setCompanion: async () => window.alphaBoard.getState(),
    rotateCompanionCode: async () => window.alphaBoard.getState(),
    revokeCompanionTablets: async () => window.alphaBoard.getState(),
    onUpdate: (callback) => {
      updateListeners.push(callback);
      return () => {};
    },
    onCallouts: (callback) => {
      calloutListeners.push(callback);
      return () => {};
    },
    tablet: {
      stored,
      defaultHost,
      apiBase,
      pairNow,
      unpair: () => window.alphaBoard.disconnect(),
      onNativeUpdate,
    },
  };

  if (nativeApp()) {
    document.body.classList.add('tablet-apk');
    if (nativeFlag('getAutoCheck', true)) {
      window.alphaBoard.checkUpdate();
    }
  }
})();
