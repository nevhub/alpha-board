'use strict';

const ANN_LABELS = {
  pwr: 'PWR', wpn: 'WPN', thr: 'THR', shld: 'SHD', cool: 'COL',
  qdrv: 'QTM', radr: 'RDR', prox: 'PRX', hit: 'HIT', misl: 'MSL',
};

const RULE_ORDER = [
  'shields_low', 'shields_critical', 'shields_down', 'cm_low', 'cm_depleted',
  'annunciators', 'jurisdiction', 'crimestat', 'vitals_health', 'vitals_oxygen',
  'vitals_thirst', 'vitals_hunger', 'vitals_temp', 'actor_downed', 'actor_dead',
];

let state = null;
let rulesBuilt = false;

function $(id) { return document.getElementById(id); }

function fmtUec(value) {
  if (value == null || Number.isNaN(value)) return '—';
  const sign = value < 0 ? '-' : '';
  return `${sign}${Math.abs(Math.round(value)).toLocaleString()} aUEC`;
}

function fmtRate(value) {
  if (value == null || Number.isNaN(value)) return '—';
  return `${Math.round(value).toLocaleString()} / hr`;
}

function fmtDuration(ms) {
  const total = Math.max(0, Math.floor((ms || 0) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
}

function pct(value) {
  if (value == null || Number.isNaN(value)) return '—';
  return `${Math.round(value)}%`;
}

function setBar(id, value) {
  const el = $(id);
  const width = value == null ? 0 : Math.max(0, Math.min(100, value));
  el.style.width = `${width}%`;
  if (width <= 25) el.style.background = '#ff5d6c';
  else if (width <= 50) el.style.background = '#f0b429';
  else el.style.background = '';
}

function playCallouts(items) {
  if (!state || !items || !items.length) return;
  const volume = (state.settings.masterVolume == null ? 0.85 : state.settings.masterVolume);
  for (const item of items) {
    if (state.settings.chimeEnabled && item.chime) AlphaAudio.chime(volume);
    if (state.settings.ttsEnabled && item.voice && item.voiceText) {
      AlphaAudio.speak(item.voiceText, volume, state.settings.voiceName);
    }
  }
}

function renderRules() {
  if (!state) return;
  const root = $('alert-rules');
  root.innerHTML = '';
  for (const id of RULE_ORDER) {
    const rule = state.settings.alerts[id];
    if (!rule) continue;
    const row = document.createElement('div');
    row.className = 'rule';
    const thresholdField = ['annunciators', 'jurisdiction', 'crimestat', 'actor_downed', 'actor_dead', 'cm_depleted', 'shields_down'].includes(id)
      ? '<span class="muted">Event / state</span>'
      : `<label>Threshold <input data-rule="${id}" data-field="threshold" type="range" min="0" max="${id === 'vitals_temp' ? 45 : id.startsWith('cm_') ? 40 : 100}" value="${rule.threshold}" /></label>`;
    row.innerHTML = `
      <label class="toggle"><input data-rule="${id}" data-field="enabled" type="checkbox" ${rule.enabled ? 'checked' : ''}/> ${rule.label}</label>
      ${thresholdField}
      <label>Cooldown (s) <input data-rule="${id}" data-field="cooldownMs" type="range" min="2" max="60" value="${Math.round(rule.cooldownMs / 1000)}" /></label>
      <label class="toggle"><input data-rule="${id}" data-field="voice" type="checkbox" ${rule.voice ? 'checked' : ''}/> Voice</label>
      <label class="toggle"><input data-rule="${id}" data-field="chime" type="checkbox" ${rule.chime ? 'checked' : ''}/> Chime</label>
      <button data-test="${id}">Test</button>
    `;
    root.appendChild(row);
  }
  rulesBuilt = true;
}

function collectAlertSettings() {
  const alerts = JSON.parse(JSON.stringify(state.settings.alerts));
  document.querySelectorAll('[data-rule]').forEach((input) => {
    const rule = alerts[input.dataset.rule];
    if (!rule) return;
    const field = input.dataset.field;
    if (input.type === 'checkbox') rule[field] = input.checked;
    else if (field === 'cooldownMs') rule.cooldownMs = Number(input.value) * 1000;
    else rule[field] = Number(input.value);
  });
  return alerts;
}

function renderCockpit(snapshot) {
  $('pilot-name').textContent = snapshot && snapshot.playerName ? snapshot.playerName : '—';
  $('pilot-location').textContent = snapshot && snapshot.location ? snapshot.location.label || '—' : '—';
  $('pilot-jurisdiction').textContent = snapshot && snapshot.location ? snapshot.location.jurisdictionName || 'None' : '—';
  $('pilot-armistice').textContent = snapshot && snapshot.location ? (snapshot.location.armisticeZone ? 'Yes' : 'No') : '—';
  $('pilot-crime').textContent = snapshot && snapshot.crimeStat != null ? String(snapshot.crimeStat) : '0';
  $('pilot-uec').textContent = snapshot ? fmtUec(snapshot.uecBalance) : '—';

  $('veh-name').textContent = snapshot && snapshot.vehicle ? snapshot.vehicle.name || '—' : '—';
  $('veh-speed').textContent = snapshot && snapshot.vehicle && snapshot.vehicle.speed != null ? `${Math.round(snapshot.vehicle.speed)} m/s` : '—';
  $('veh-heading').textContent = snapshot && snapshot.vehicle && snapshot.vehicle.heading != null ? `${Math.round(snapshot.vehicle.heading)}°` : '—';
  $('veh-hfuel').textContent = snapshot && snapshot.vehicle && snapshot.vehicle.hydrogenFuel != null ? pct(snapshot.vehicle.hydrogenFuel * 100) : '—';
  const shieldPct = snapshot && snapshot.shields ? snapshot.shields.percent : null;
  $('shield-pct').textContent = pct(shieldPct);
  setBar('shield-bar', shieldPct);
  const faces = $('shield-faces');
  faces.innerHTML = '';
  if (snapshot && snapshot.shields && snapshot.shields.faces) {
    snapshot.shields.faces.forEach((face) => {
      const wrap = document.createElement('div');
      wrap.className = 'face';
      wrap.innerHTML = `<i style="width:${Math.round(face * 100)}%"></i>`;
      faces.appendChild(wrap);
    });
  }
  $('cm-total').textContent = snapshot && snapshot.countermeasures
    ? `${snapshot.countermeasures.total} (D ${snapshot.countermeasures.decoy} / N ${snapshot.countermeasures.noise})`
    : '—';

  const vitals = snapshot && snapshot.vitals ? snapshot.vitals : {};
  setBar('vital-health', vitals.healthPct); $('vital-health-n').textContent = pct(vitals.healthPct);
  setBar('vital-oxygen', vitals.oxygenPct); $('vital-oxygen-n').textContent = pct(vitals.oxygenPct);
  setBar('vital-thirst', vitals.thirstPct); $('vital-thirst-n').textContent = pct(vitals.thirstPct);
  setBar('vital-hunger', vitals.hungerPct); $('vital-hunger-n').textContent = pct(vitals.hungerPct);
  $('vital-temp').textContent = vitals.bodyTemp != null ? `${vitals.bodyTemp.toFixed(1)} °C` : '—';

  const ann = $('annunciators');
  ann.innerHTML = '';
  Object.keys(ANN_LABELS).forEach((key) => {
    const value = snapshot && snapshot.annunciators ? snapshot.annunciators[key] : '';
    const div = document.createElement('div');
    div.className = 'ann';
    if (String(value).includes('MAJOR')) div.classList.add('major');
    else if (String(value).includes('MINOR')) div.classList.add('warn');
    div.textContent = ANN_LABELS[key];
    ann.appendChild(div);
  });

  $('cockpit-contract').textContent = snapshot && snapshot.contract ? snapshot.contract.title || 'Pending details' : 'None';
  $('cockpit-objective').textContent = snapshot && snapshot.contract ? snapshot.contract.objective || '—' : '—';
  renderSystemMap(snapshot && snapshot.location ? snapshot.location.map : null);
}

function renderSystemMap(map) {
  const canvas = $('system-map');
  const ctx = canvas.getContext('2d');
  const width = canvas.clientWidth || 860;
  const height = canvas.clientHeight || 320;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);

  if (!map || !map.path || !map.path.length) {
    $('map-system').textContent = '—';
    $('map-here').textContent = '—';
    $('map-body').textContent = '—';
    $('map-path').textContent = 'Waiting for location telemetry.';
    ctx.fillStyle = '#8ea0b8';
    ctx.font = '14px Segoe UI, sans-serif';
    ctx.fillText('No location data yet', 18, 28);
    return;
  }

  const activeBody = (map.bodies || []).find((body) => body.id === map.activeBodyId);
  $('map-system').textContent = map.systemName || '—';
  $('map-here').textContent = map.hereLabel || '—';
  $('map-body').textContent = activeBody ? activeBody.name : '—';
  $('map-path').textContent = map.path.join('  ›  ');

  const cx = width * 0.48;
  const cy = height * 0.52;
  ctx.fillStyle = '#f0b429';
  ctx.beginPath();
  ctx.arc(cx, cy, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f7d98a';
  ctx.font = '12px Segoe UI, sans-serif';
  ctx.fillText(map.starName || map.systemName || 'Star', cx + 14, cy - 12);

  const bodies = map.bodies || [];
  bodies.forEach((body, index) => {
    const orbit = 42 + index * Math.min(34, (Math.min(width, height) * 0.38) / Math.max(bodies.length, 1));
    ctx.strokeStyle = 'rgba(62, 199, 255, 0.18)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, orbit * 1.35, orbit * 0.72, 0, 0, Math.PI * 2);
    ctx.stroke();

    const angle = -Math.PI / 2 + (index * (Math.PI * 2)) / Math.max(bodies.length, 1);
    const x = cx + Math.cos(angle) * orbit * 1.35;
    const y = cy + Math.sin(angle) * orbit * 0.72;
    const active = body.id === map.activeBodyId;
    ctx.fillStyle = active ? '#3ec7ff' : '#8ea0b8';
    ctx.beginPath();
    ctx.arc(x, y, active ? 8 : 5, 0, Math.PI * 2);
    ctx.fill();
    if (active) {
      ctx.strokeStyle = '#3ec7ff';
      ctx.beginPath();
      ctx.arc(x, y, 14, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = active ? '#e8eef8' : '#8ea0b8';
    ctx.fillText(body.name, x + 12, y - 12);

    if (active && body.moons && body.moons.length) {
      body.moons.forEach((moon, moonIndex) => {
        const moonAngle = angle + Math.PI * 0.15 + moonIndex * 0.42;
        const mx = x + Math.cos(moonAngle) * 46;
        const my = y + Math.sin(moonAngle) * 30;
        const moonActive = moon.id === map.activeMoonId;
        ctx.fillStyle = moonActive ? '#3dd68c' : '#5d6f86';
        ctx.beginPath();
        ctx.arc(mx, my, moonActive ? 4.5 : 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = moonActive ? '#3dd68c' : '#8ea0b8';
        ctx.fillText(moon.name, mx + 8, my + 4);
      });
    }
  });

  ctx.fillStyle = '#3dd68c';
  ctx.beginPath();
  ctx.arc(18, height - 18, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e8eef8';
  ctx.fillText(`You are here: ${map.hereLabel}`, 28, height - 14);
}

function renderEconomy(economy) {
  if (!economy) return;
  $('eco-balance').textContent = fmtUec(economy.currentBalance);
  $('eco-net').textContent = fmtUec(economy.netProfit);
  $('eco-net').style.color = economy.netProfit < 0 ? '#ff5d6c' : '#3dd68c';
  $('eco-rate').textContent = fmtRate(economy.auecPerHour);
  $('eco-elapsed').textContent = fmtDuration(economy.elapsedMs);
  $('eco-contract').textContent = economy.activeContract ? economy.activeContract.title || 'Pending details' : 'None';
  $('eco-objective').textContent = economy.activeContract ? economy.activeContract.objective || '—' : '—';
  $('eco-contract-elapsed').textContent = economy.activeContract ? fmtDuration(economy.activeContract.elapsedMs) : '—';

  fillTable('contract-breakdown', economy.contractBreakdown || []);
  fillTable('location-breakdown', economy.locationBreakdown || []);

  const ledger = $('ledger');
  ledger.innerHTML = '';
  (economy.ledger || []).slice().reverse().slice(0, 40).forEach((entry) => {
    const li = document.createElement('li');
    const amount = entry.amount ? fmtUec(entry.amount) : entry.type;
    li.innerHTML = `<span>${new Date(entry.timestamp).toLocaleTimeString()} · ${entry.note || entry.type} · ${entry.contract || ''}</span><strong>${amount}</strong>`;
    ledger.appendChild(li);
  });
}

function fillTable(id, rows) {
  const body = $(id);
  body.innerHTML = '';
  if (!rows.length) {
    body.innerHTML = '<tr><td colspan="5" class="muted">No payouts yet</td></tr>';
    return;
  }
  rows.forEach((row) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${row.name}</td><td>${fmtUec(row.earned)}</td><td>${row.count}</td><td>${fmtUec(row.average)}</td><td>${fmtRate(row.auecPerHour)}</td>`;
    body.appendChild(tr);
  });
}

function renderCalloutLog(items) {
  const log = $('callout-log');
  log.innerHTML = '';
  (items || []).forEach((item) => {
    const li = document.createElement('li');
    li.innerHTML = `<span>${new Date(item.timestamp).toLocaleTimeString()} · ${item.text}</span><strong>${item.preview ? 'preview' : 'live'}</strong>`;
    log.appendChild(li);
  });
}

function renderHistory(history) {
  const select = $('session-select');
  const current = select.value;
  select.innerHTML = '<option value="">Current session</option>';
  (history || []).forEach((session) => {
    const opt = document.createElement('option');
    opt.value = session.sessionId;
    opt.textContent = `${new Date(session.startedAt).toLocaleString()} · ${fmtUec(session.netProfit)}`;
    select.appendChild(opt);
  });
  select.value = state.viewingHistoryId || current || '';
}

function render(next) {
  state = next;
  const status = state.connection || { state: 'disconnected', message: '' };
  $('status-dot').className = `dot ${status.state || 'disconnected'}`;
  $('status-label').textContent = (status.state || 'disconnected').replace(/^\w/, (c) => c.toUpperCase());
  $('status-detail').textContent = status.message || '';
  $('demo-toggle').checked = Boolean(state.settings.demoMode);
  $('master-volume').value = Math.round((state.settings.masterVolume || 0) * 100);
  $('tts-enabled').checked = Boolean(state.settings.ttsEnabled);
  $('chime-enabled').checked = Boolean(state.settings.chimeEnabled);
  $('set-host').value = state.settings.host || '127.0.0.1';
  $('set-port').value = state.settings.port || 2942;
  $('set-pass').value = state.settings.passphrase || '';
  $('set-reconnect').checked = Boolean(state.settings.autoReconnect);
  $('data-dir').textContent = state.dataDir ? `Local data: ${state.dataDir}` : '';
  if (!rulesBuilt) renderRules();
  renderCockpit(state.snapshot);
  renderEconomy(state.economy);
  renderCalloutLog(state.callouts);
  renderHistory(state.history);
}

async function savePartial(partial) {
  const next = await window.alphaBoard.updateSettings(partial);
  render(next);
}

function bind() {
  document.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((el) => el.classList.remove('active'));
      document.querySelectorAll('.panel').forEach((el) => el.classList.remove('active'));
      tab.classList.add('active');
      $(`tab-${tab.dataset.tab}`).classList.add('active');
    });
  });

  $('connect-btn').addEventListener('click', async () => {
    const next = await window.alphaBoard.connect({
      host: $('set-host').value.trim() || '127.0.0.1',
      port: Number($('set-port').value) || 2942,
      passphrase: $('set-pass').value,
      autoReconnect: $('set-reconnect').checked,
    });
    render(next);
  });
  $('disconnect-btn').addEventListener('click', async () => render(await window.alphaBoard.disconnect()));
  $('demo-toggle').addEventListener('change', async (event) => {
    render(await window.alphaBoard.setDemo(event.target.checked));
  });
  $('save-settings').addEventListener('click', async () => {
    await savePartial({
      host: $('set-host').value.trim() || '127.0.0.1',
      port: Number($('set-port').value) || 2942,
      passphrase: $('set-pass').value,
      autoReconnect: $('set-reconnect').checked,
    });
  });
  $('master-volume').addEventListener('change', () => savePartial({ masterVolume: Number($('master-volume').value) / 100 }));
  $('tts-enabled').addEventListener('change', () => savePartial({ ttsEnabled: $('tts-enabled').checked }));
  $('chime-enabled').addEventListener('change', () => savePartial({ chimeEnabled: $('chime-enabled').checked }));
  $('test-voice').addEventListener('click', async () => {
    const preview = await window.alphaBoard.testVoice();
    playCallouts([preview]);
  });
  $('test-chime').addEventListener('click', async () => {
    const preview = await window.alphaBoard.testChime();
    playCallouts([preview]);
  });
  $('alert-rules').addEventListener('change', () => savePartial({ alerts: collectAlertSettings() }));
  $('alert-rules').addEventListener('click', async (event) => {
    const id = event.target && event.target.dataset ? event.target.dataset.test : null;
    if (!id) return;
    const preview = await window.alphaBoard.testAlert(id);
    playCallouts([preview]);
  });
  $('new-session').addEventListener('click', async () => render(await window.alphaBoard.newSession()));
  $('export-csv').addEventListener('click', () => window.alphaBoard.exportCsv());
  $('resume-live').addEventListener('click', async () => render(await window.alphaBoard.loadSession('')));
  $('session-select').addEventListener('change', async (event) => {
    render(await window.alphaBoard.loadSession(event.target.value));
  });
}

window.alphaBoard.onUpdate((payload) => render(payload));
window.alphaBoard.onCallouts((items) => playCallouts(items));
bind();
window.alphaBoard.getState().then(render);
