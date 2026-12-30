'use strict';

(function initTabletUi() {
  const LIVE_TABS = new Set(['cockpit', 'controls', 'health', 'mfd', 'starmap', 'callouts', 'economy']);
  const STORE_KEY = 'alpha-board-tablet';
  let screenWakeLock = null;

  function $(id) { return document.getElementById(id); }

  function tabletStore() {
    try {
      return JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {};
    } catch (_err) {
      return {};
    }
  }

  function saveTabletStore(next) {
    localStorage.setItem(STORE_KEY, JSON.stringify(next));
  }

  function allowScreenDim() {
    return Boolean(tabletStore().allowScreenDim);
  }

  function paired() {
    const saved = window.alphaBoard && window.alphaBoard.tablet ? window.alphaBoard.tablet.stored() : {};
    return Boolean(saved && saved.token);
  }

  function refreshPairFields() {
    const saved = window.alphaBoard.tablet.stored();
    if ($('tablet-host') && !$('tablet-host').value) {
      $('tablet-host').value = saved.host || window.alphaBoard.tablet.defaultHost() || '';
    }
    if ($('tablet-paired-host')) $('tablet-paired-host').textContent = saved.host || 'Not paired';
    if ($('tablet-paired-state')) $('tablet-paired-state').textContent = saved.token ? 'Paired' : 'Offline lists only';
    if ($('pair-btn')) $('pair-btn').textContent = saved.token ? 'Paired' : 'Pair';
  }

  function currentTab() {
    const active = document.querySelector('.tab.active');
    return active && active.dataset ? active.dataset.tab : 'cockpit';
  }

  function refreshLiveNeeded() {
    const banner = $('live-needed');
    if (!banner) return;
    const needsLive = LIVE_TABS.has(currentTab());
    banner.classList.toggle('hidden', paired() || !needsLive || currentTab() === 'cockpit');
    const card = $('connect-card');
    if (card && currentTab() !== 'cockpit') {
      // Pairing stays on Hud. Other live pages use the banner.
    }
    if (card) card.classList.toggle('hidden', paired() && currentTab() === 'cockpit' && card.classList.contains('hidden') ? true : card.classList.contains('hidden'));
  }

  async function releaseWakeLock() {
    if (!screenWakeLock) return;
    try {
      await screenWakeLock.release();
    } catch (_err) {
      // The browser may already have dropped the lock.
    }
    screenWakeLock = null;
  }

  async function requestWakeLock() {
    if (!navigator.wakeLock || document.visibilityState !== 'visible') return;
    try {
      screenWakeLock = await navigator.wakeLock.request('screen');
      screenWakeLock.addEventListener('release', () => {
        screenWakeLock = null;
      });
    } catch (_err) {
      screenWakeLock = null;
    }
  }

  async function applyScreenPolicy() {
    const dim = allowScreenDim();
    const keepOn = !dim;
    if ($('tablet-allow-dim')) $('tablet-allow-dim').checked = dim;
    if ($('tablet-keep-screen')) $('tablet-keep-screen').textContent = keepOn ? 'On' : 'Off';
    document.body.dataset.keepScreenOn = keepOn ? 'on' : 'off';
    const native = window.AlphaBoardAndroid;
    if (native && typeof native.setKeepScreenOn === 'function') {
      native.setKeepScreenOn(keepOn);
    }
    if (keepOn && document.visibilityState === 'visible') await requestWakeLock();
    else await releaseWakeLock();
  }

  function setAllowScreenDim(allow) {
    const saved = tabletStore();
    saved.allowScreenDim = Boolean(allow);
    saveTabletStore(saved);
    applyScreenPolicy();
  }

  document.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => refreshLiveNeeded());
  });

  if ($('pair-btn')) {
    $('pair-btn').addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((el) => el.classList.remove('active'));
      document.querySelectorAll('.panel').forEach((el) => el.classList.remove('active'));
      const hud = document.querySelector('.tab[data-tab="cockpit"]');
      if (hud) hud.classList.add('active');
      if ($('tab-cockpit')) $('tab-cockpit').classList.add('active');
      const card = $('connect-card');
      if (card) card.classList.remove('hidden');
      if ($('tablet-code')) $('tablet-code').focus();
    });
  }

  if ($('tablet-unpair')) {
    $('tablet-unpair').addEventListener('click', async () => {
      await window.alphaBoard.disconnect();
      refreshPairFields();
      refreshLiveNeeded();
      window.alphaBoard.getState().then((state) => {
        if (window.alphaBoard) {
          const event = new Event('tablet-unpaired');
          window.dispatchEvent(event);
        }
        const detail = $('status-detail');
        if (detail) detail.textContent = state.connection.message;
      });
    });
  }

  if ($('tablet-allow-dim')) {
    $('tablet-allow-dim').addEventListener('change', (event) => {
      setAllowScreenDim(Boolean(event.target.checked));
    });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') applyScreenPolicy();
    else releaseWakeLock();
  });

  function refreshTabletUpdateUi() {
    if (!window.AlphaBoardAndroid) return;
    const install = $('update-install');
    if (install) install.textContent = 'Install update';
    const folder = $('update-folder');
    if (folder) folder.hidden = true;
  }

  window.alphaBoard.onUpdate(() => {
    refreshPairFields();
    refreshLiveNeeded();
    refreshTabletUpdateUi();
  });

  if ($('tablet-flight-close')) {
    $('tablet-flight-close').addEventListener('click', () => {
      document.body.classList.remove('flight-mode');
      if ($('flight-view')) $('flight-view').classList.add('hidden');
    });
  }

  refreshPairFields();
  refreshLiveNeeded();
  refreshTabletUpdateUi();
  applyScreenPolicy();
})();
