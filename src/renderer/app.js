'use strict';

const ANN_LABELS = {
  pwr: 'PWR', wpn: 'WPN', thr: 'THR', shld: 'SHD', cool: 'COL',
  qdrv: 'QTM', radr: 'RDR', prox: 'PRX', hit: 'HIT', misl: 'MSL',
};

const ANN_FULL_LABELS = {
  pwr: 'Power', wpn: 'Weapons', thr: 'Thrusters', shld: 'Shields', cool: 'Coolers',
  qdrv: 'Quantum drive', radr: 'Radar', prox: 'Proximity', hit: 'Hit', misl: 'Missile',
};

const RULE_ORDER = [
  'shields_low', 'shields_critical', 'shields_down', 'cm_low', 'cm_depleted',
  'annunciators', 'jurisdiction', 'crimestat', 'vitals_health', 'vitals_oxygen',
  'vitals_thirst', 'vitals_hunger', 'vitals_temp', 'actor_downed', 'actor_dead',
  'contract_location', 'hull_low', 'hydrogen_low', 'quantum_fuel_low',
  'quantum_arrival', 'contract_timeout',
];

const EVENT_RULES = [
  'annunciators', 'jurisdiction', 'crimestat', 'actor_downed', 'actor_dead',
  'cm_depleted', 'shields_down', 'contract_location', 'quantum_arrival',
];

const FLIGHT_VIEW = new URLSearchParams(window.location.search).get('view') === 'flight';
const LABEL_ZOOM = 1.45;

let state = null;
let rulesBuilt = false;
let lastMap = null;
let locationFilter = '';
let locationListKey = '';
let locationSelectedId = '';
let starCatalog = [];
let starSystemChoice = 'follow';
let starLocationFilter = '';
let starLocationListKey = '';
let starSelectedLocationId = '';
let lastStarMap = null;
let lastStarPlayerMap = null;
let lastQuantum = null;
let updateDismissed = '';
const MAP_ZOOM_MIN = 0.55;
const MAP_ZOOM_MAX = 6;
const mapCameras = {
  star: { zoom: 1, panX: 0, panY: 0 },
  system: { zoom: 1, panX: 0, panY: 0 },
};
let starShowNonPlanets = true;
let systemShowNonPlanets = true;
const mapPointers = {
  star: emptyMapPointer(),
  system: emptyMapPointer(),
};

function emptyMapPointer() {
  return {
    dragging: false,
    pointerId: null,
    lastX: 0,
    lastY: 0,
    moved: 0,
    pinch: false,
    lastDist: 0,
    active: new Map(),
  };
}

function pointerDistance(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function pinchPair(active) {
  const points = Array.from(active.values());
  if (points.length < 2) return null;
  return { a: points[0], b: points[1] };
}

const mapHits = { star: [], system: [] };
let lastContractPlaces = [];
let harvestCatalog = [];
let harvestFilter = '';
let harvestSystemChoice = 'all';

function $(id) { return document.getElementById(id); }

function resetMapCamera(key) {
  const camera = mapCameras[key];
  if (!camera) return;
  camera.zoom = 1;
  camera.panX = 0;
  camera.panY = 0;
}

function clampMapZoom(value) {
  return Math.max(MAP_ZOOM_MIN, Math.min(MAP_ZOOM_MAX, value));
}

function zoomMapCamera(key, factor, focusX, focusY, pane) {
  const camera = mapCameras[key];
  if (!camera) return;
  const oldZoom = camera.zoom;
  const newZoom = clampMapZoom(oldZoom * factor);
  if (newZoom === oldZoom) return;
  if (pane && Number.isFinite(focusX) && Number.isFinite(focusY)) {
    const originX = pane.left + pane.width * 0.5;
    const originY = pane.top + pane.height * 0.54;
    const ratio = 1 - (newZoom / oldZoom);
    camera.panX += (focusX - originX - camera.panX) * ratio;
    camera.panY += (focusY - originY - camera.panY) * ratio;
  }
  camera.zoom = newZoom;
}

function starMapSearchApi() {
  return window.StarMapSearch || null;
}

function starSearchMatches(map) {
  const api = starMapSearchApi();
  if (!api || !map) return [];
  return api.searchLocations(map.locations || [], starLocationFilter);
}

function starMapViewOptions() {
  const map = lastStarMap;
  return {
    camera: mapCameras.star,
    showNonPlanets: starShowNonPlanets,
    searchMatches: starSearchMatches(map),
    selectedLocationId: starSelectedLocationId,
    contractPlaces: lastContractPlaces,
    hitKey: 'star',
    searching: Boolean(starLocationFilter.trim()),
  };
}

function screenSpotForCatalogPoint(point, positions, cx, cy, scale, left, top, width, height) {
  if (!point) return null;
  if (point.kind === 'moon' && point.moonId && positions[point.moonId]) return positions[point.moonId];
  if (point.kind === 'planet' && point.bodyId && positions[point.bodyId] && !point.viaParent) return positions[point.bodyId];
  return projectLayoutPoint(point, cx, cy, scale, left, top, width, height);
}

function drawSearchMatchMarkers(ctx, map, matches, selectedLocationId, positions, cx, cy, scale, left, top, width, height, occupied, pane) {
  const api = starMapSearchApi();
  if (!api || !matches.length) return;
  matches.forEach((location) => {
    const point = api.catalogPointFor(map.layout, location);
    const spot = screenSpotForCatalogPoint(point, positions, cx, cy, scale, left, top, width, height);
    if (!spot) return;
    const selected = location.id === selectedLocationId;
    ctx.strokeStyle = '#ff4ec8';
    ctx.fillStyle = '#ff4ec8';
    ctx.lineWidth = selected ? 2.4 : 1.6;
    ctx.beginPath();
    ctx.arc(spot.x, spot.y, selected ? 8 : 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(spot.x, spot.y, selected ? 3.4 : 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 1;
    if (selected || matches.length <= 8) {
      const lines = [{ text: location.label || location.name, color: '#ff9ae8' }];
      drawFittedLabel(ctx, lines, spot.x + 9, spot.y - 8, 'left', occupied, pane);
    }
  });
}

function locationDisplayName(location) {
  return location ? (location.label || location.name || '') : '';
}

function selectedLocationLabel(map, selectedId) {
  if (!map || !selectedId) return 'None';
  const location = (map.locations || []).find((entry) => entry.id === selectedId);
  if (!location) return 'None';
  const name = locationDisplayName(location) || 'None';
  return location.parent ? `${name} · ${location.parent}` : name;
}

function fillSearchWithLocation(inputId, location) {
  const input = $(inputId);
  if (!input || !location) return;
  input.value = locationDisplayName(location);
}

function clearStarSearch(resetView) {
  starLocationFilter = '';
  starSelectedLocationId = '';
  starLocationListKey = '';
  const input = $('star-location-filter');
  if (input) input.value = '';
  if ($('star-selected')) $('star-selected').textContent = 'None';
  if (resetView) resetMapCamera('star');
}

function fillStarSearchItem(item, location) {
  const row = document.createElement('div');
  row.className = 'loc-row';
  const name = document.createElement('span');
  name.textContent = location.label || location.name;
  const kind = document.createElement('span');
  kind.className = 'kind';
  kind.textContent = location.kind;
  row.appendChild(name);
  row.appendChild(kind);
  item.appendChild(row);
}

function systemSearchMatches(map) {
  const api = starMapSearchApi();
  if (!api || !map) return [];
  return api.searchLocations(map.locations || [], locationFilter);
}

function systemMapViewOptions() {
  return {
    camera: mapCameras.system,
    showNonPlanets: systemShowNonPlanets,
    searchMatches: systemSearchMatches(lastMap),
    selectedLocationId: locationSelectedId,
    contractPlaces: lastContractPlaces,
    hitKey: 'system',
    searching: Boolean(locationFilter.trim()),
  };
}

function focusMapLocation(cameraKey, canvasId, paneBounds, map, location) {
  const api = starMapSearchApi();
  if (!api || !map || !map.layout || !location) return;
  const point = api.catalogPointFor(map.layout, location);
  if (!point) return;
  const canvas = $(canvasId);
  if (!canvas) return;
  const pane = paneBounds(canvas);
  if (pane.width < 40 || pane.height < 40) return;
  const camera = mapCameras[cameraKey];
  if (!camera) return;
  camera.zoom = clampMapZoom(Math.max(camera.zoom, api.focusZoomFor(point)));
  const scale = layoutScale(map.layout, pane.width, pane.height) * camera.zoom;
  camera.panX = -point.x * scale;
  camera.panY = point.y * scale;
}

function focusStarLocation(map, location) {
  focusMapLocation('star', 'star-map', starSystemPaneBounds, map, location);
}

function focusSystemLocation(map, location) {
  focusMapLocation('system', 'system-map', cockpitSystemPaneBounds, map, location);
}

function clearSystemSearch(resetView) {
  locationFilter = '';
  locationSelectedId = '';
  locationListKey = '';
  const input = $('map-location-filter');
  if (input) input.value = '';
  if ($('map-selected')) $('map-selected').textContent = 'None';
  if (resetView) resetMapCamera('system');
}

function starSystemPaneBounds(canvas) {
  const width = canvas.clientWidth || 0;
  const height = canvas.clientHeight || 0;
  const playerHere = Boolean(lastStarMap && lastStarMap.playerHere !== false);
  const split = playerHere ? Math.max(360, width * 0.68) : width;
  return { left: 0, top: 0, width: split, height };
}

function cockpitSystemPaneBounds(canvas) {
  const width = canvas.clientWidth || 0;
  const height = canvas.clientHeight || 0;
  const split = Math.max(280, width * 0.62);
  return { left: 0, top: 0, width: split, height };
}

function locationForHitName(map, name) {
  const api = starMapSearchApi();
  if (!map || !name) return null;
  const needle = api ? api.normalizeName(name) : String(name).toLowerCase().replace(/[^a-z0-9]+/g, '');
  return (map.locations || []).find((location) => {
    const names = [location.label, location.name, ...(location.aliases || [])];
    return names.some((value) => (api ? api.normalizeName(value) : String(value).toLowerCase().replace(/[^a-z0-9]+/g, '')) === needle);
  }) || null;
}

function recordMapHit(key, x, y, radius, name, locationId) {
  if (!mapHits[key]) mapHits[key] = [];
  mapHits[key].push({ x, y, r: radius, name, locationId: locationId || '' });
}

function hitMapMarker(key, x, y) {
  const hits = mapHits[key] || [];
  let best = null;
  let bestDist = 14;
  for (const hit of hits) {
    const dist = Math.hypot(hit.x - x, hit.y - y);
    if (dist <= Math.max(bestDist, hit.r + 6) && (!best || dist < bestDist)) {
      best = hit;
      bestDist = dist;
    }
  }
  return best;
}

function selectMapLocation(key, location) {
  if (!location) return;
  if (key === 'star') {
    starSelectedLocationId = location.id;
    starLocationListKey = '';
    focusStarLocation(lastStarMap, location);
    renderStarMap(lastStarPlayerMap);
    return;
  }
  locationSelectedId = location.id;
  locationListKey = '';
  focusSystemLocation(lastMap, location);
  const liveMap = state && state.snapshot && state.snapshot.location ? state.snapshot.location.map : lastMap;
  renderSystemMap(liveMap);
}

function bindMapInteractions(key, canvasId, redraw, paneBounds) {
  const canvas = $(canvasId);
  if (!canvas) return;
  const pointer = mapPointers[key];
  if (!pointer.active) pointer.active = new Map();

  function inPane(event) {
    const rect = canvas.getBoundingClientRect();
    const pane = paneBounds(canvas);
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    return x >= pane.left && x <= pane.left + pane.width && y >= pane.top && y <= pane.top + pane.height;
  }

  function applyPinch() {
    const pair = pinchPair(pointer.active);
    if (!pair) return;
    const dist = pointerDistance(pair.a, pair.b);
    if (pointer.lastDist >= 8 && dist >= 8) {
      const rect = canvas.getBoundingClientRect();
      const pane = paneBounds(canvas);
      const focusX = ((pair.a.x + pair.b.x) / 2) - rect.left;
      const focusY = ((pair.a.y + pair.b.y) / 2) - rect.top;
      zoomMapCamera(key, dist / pointer.lastDist, focusX, focusY, pane);
      redraw();
    }
    pointer.lastDist = dist;
    pointer.pinch = true;
    pointer.moved = Math.max(pointer.moved, 99);
    pointer.dragging = false;
    pointer.pointerId = null;
  }

  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const pane = paneBounds(canvas);
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    if (x < pane.left || x > pane.left + pane.width || y < pane.top || y > pane.top + pane.height) return;
    const factor = event.deltaY < 0 ? 1.12 : 0.9;
    zoomMapCamera(key, factor, x, y, pane);
    redraw();
  }, { passive: false });

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    if (!pointer.active.size && !inPane(event)) return;
    pointer.active.set(event.pointerId, { x: event.clientX, y: event.clientY });
    canvas.setPointerCapture(event.pointerId);
    canvas.classList.add('panning');
    if (pointer.active.size === 1) {
      pointer.dragging = true;
      pointer.pointerId = event.pointerId;
      pointer.lastX = event.clientX;
      pointer.lastY = event.clientY;
      pointer.moved = 0;
      pointer.pinch = false;
      pointer.lastDist = 0;
      return;
    }
    const pair = pinchPair(pointer.active);
    pointer.lastDist = pair ? pointerDistance(pair.a, pair.b) : 0;
    pointer.pinch = true;
    pointer.moved = Math.max(pointer.moved, 99);
    pointer.dragging = false;
    pointer.pointerId = null;
  });

  canvas.addEventListener('pointermove', (event) => {
    if (!pointer.active.has(event.pointerId)) return;
    pointer.active.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointer.active.size >= 2) {
      applyPinch();
      return;
    }
    if (!pointer.dragging || pointer.pointerId !== event.pointerId) return;
    const dx = event.clientX - pointer.lastX;
    const dy = event.clientY - pointer.lastY;
    pointer.moved += Math.hypot(dx, dy);
    const camera = mapCameras[key];
    camera.panX += dx;
    camera.panY += dy;
    pointer.lastX = event.clientX;
    pointer.lastY = event.clientY;
    redraw();
  });

  const endPan = (event) => {
    if (event.pointerId != null && pointer.active.has(event.pointerId)) {
      pointer.active.delete(event.pointerId);
    } else if (event.pointerId != null && pointer.pointerId !== event.pointerId && !pointer.pinch) {
      return;
    }

    if (pointer.active.size >= 2) {
      const pair = pinchPair(pointer.active);
      pointer.lastDist = pair ? pointerDistance(pair.a, pair.b) : 0;
      return;
    }

    if (pointer.active.size === 1) {
      const remaining = pointer.active.entries().next().value;
      pointer.dragging = true;
      pointer.pointerId = remaining[0];
      pointer.lastX = remaining[1].x;
      pointer.lastY = remaining[1].y;
      pointer.pinch = true;
      pointer.moved = Math.max(pointer.moved, 99);
      pointer.lastDist = 0;
      return;
    }

    const wasClick = !pointer.pinch && pointer.moved < 5;
    pointer.dragging = false;
    pointer.pointerId = null;
    pointer.pinch = false;
    pointer.lastDist = 0;
    pointer.moved = 0;
    canvas.classList.remove('panning');
    if (!wasClick) return;
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX != null ? event.clientX : pointer.lastX) - rect.left;
    const y = (event.clientY != null ? event.clientY : pointer.lastY) - rect.top;
    const hit = hitMapMarker(key, x, y);
    if (!hit) return;
    const map = key === 'star' ? lastStarMap : lastMap;
    const location = (hit.locationId && map && (map.locations || []).find((entry) => entry.id === hit.locationId))
      || locationForHitName(map, hit.name);
    if (location) selectMapLocation(key, location);
  };
  canvas.addEventListener('pointerup', endPan);
  canvas.addEventListener('pointercancel', endPan);
}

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

function fuelPct(value) {
  if (value == null || Number.isNaN(value)) return '—';
  return pct(value * 100);
}

function meters(value) {
  if (value == null || Number.isNaN(value)) return '—';
  if (Math.abs(value) >= 1000) return `${(value / 1000).toFixed(1)} km`;
  return `${Math.round(value)} m`;
}

function gearLabel(vehicle) {
  if (!vehicle) return '—';
  const gear = vehicle.gear || '';
  if (!gear && vehicle.landed == null) return '—';
  const pretty = gear ? gear.charAt(0) + gear.slice(1).toLowerCase() : 'Unknown';
  if (vehicle.landed) return `${pretty} · landed`;
  return pretty;
}

function masterModeLabel(vehicle) {
  if (!vehicle || !vehicle.masterMode) return '—';
  const mode = vehicle.masterMode === 'NAVIGATION' ? 'NAV' : vehicle.masterMode;
  if (vehicle.masterModeSpooled === false) return `${mode} spooling`;
  return mode;
}

function boostLabel(vehicle) {
  const boost = vehicle && vehicle.boost;
  if (!boost) return '—';
  const reserve = boost.reserves != null ? pct(boost.reserves * 100) : '—';
  if (boost.critical) return `Critical · ${reserve}`;
  return boost.engaged ? `On · ${reserve}` : `Off · ${reserve}`;
}

function weaponReadyLabel(snapshot) {
  const weapons = snapshot && snapshot.weapons;
  if (!weapons) return '—';
  return weapons.ready ? `Ready (${weapons.readyCount}/${weapons.total})` : `Not ready (${weapons.readyCount}/${weapons.total})`;
}

function seatLabel(snapshot) {
  const seat = snapshot && snapshot.seat;
  if (!seat) return '—';
  const name = seat.name || '';
  const role = seat.crewRole && seat.crewRole !== 'UNSPECIFIED' ? seat.crewRole : '';
  if (name && role) return `${name} · ${role}`;
  return name || role || '—';
}

function contractObjectives(contract) {
  if (!contract) return '—';
  const done = contract.objectivesCompleted;
  const total = contract.objectivesTotal;
  if (done == null && total == null) return '—';
  return `${done || 0} / ${total || 0}`;
}

function contractTimeLeft(contract, now) {
  if (!contract || !contract.endsAtUnixMs) return '—';
  const left = Number(contract.endsAtUnixMs) - (now || Date.now());
  if (!Number.isFinite(left)) return '—';
  if (left <= 0) return 'Time expired';
  return fmtDuration(left);
}

function contractMarkText(map) {
  if (!lastContractPlaces.length) return { label: 'None', note: false };
  const names = lastContractPlaces.filter((name) => !map || locationForHitName(map, name) || true);
  return {
    label: names.join(', ') || 'None',
    note: names.length > 0,
  };
}

function setIfIdle(id, value, prop = 'value') {
  const el = $(id);
  if (!el) return;
  if (document.activeElement === el) return;
  el[prop] = value;
}

function weakFaceLabel(shields) {
  if (!shields || !Array.isArray(shields.faces) || !shields.faces.length) return '—';
  let index = 0;
  shields.faces.forEach((face, i) => {
    if (face < shields.faces[index]) index = i;
  });
  const label = (shields.faceLabels && shields.faceLabels[index]) || `Face ${index + 1}`;
  return `${label} ${pct(shields.faces[index] * 100)}`;
}

function currentWarningText(snapshot, callouts) {
  if (callouts && callouts.length) return callouts[0].text;
  if (snapshot && snapshot.trippedAnnunciators && snapshot.trippedAnnunciators.length) {
    return snapshot.trippedAnnunciators.map((key) => ANN_FULL_LABELS[key] || key).join(', ');
  }
  return 'None';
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
    const thresholdMax = id === 'vitals_temp' ? 45 : id.startsWith('cm_') ? 40 : id === 'contract_timeout' ? 600 : 100;
    const thresholdUnit = id === 'contract_timeout' ? 's' : id.startsWith('cm_') ? '' : '%';
    const thresholdField = EVENT_RULES.includes(id)
      ? '<span class="muted">Event / state</span>'
      : `<label><span class="slider-head"><span>Threshold</span><strong class="slider-value" data-threshold-value="${id}">${rule.threshold}${thresholdUnit}</strong></span><input data-rule="${id}" data-field="threshold" data-unit="${thresholdUnit}" type="range" min="0" max="${thresholdMax}" value="${rule.threshold}" /></label>`;
    row.innerHTML = `
      <label class="toggle"><input data-rule="${id}" data-field="enabled" type="checkbox" ${rule.enabled ? 'checked' : ''}/> ${rule.label}</label>
      ${thresholdField}
      <label><span class="slider-head"><span>Cooldown (s)</span><strong class="slider-value" data-cooldown-value="${id}">${Math.round(rule.cooldownMs / 1000)}s</strong></span><input data-rule="${id}" data-field="cooldownMs" type="range" min="2" max="60" value="${Math.round(rule.cooldownMs / 1000)}" /></label>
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
  if ($('pilot-seat')) $('pilot-seat').textContent = seatLabel(snapshot);
  if ($('pilot-shard')) $('pilot-shard').textContent = snapshot && snapshot.shard ? snapshot.shard : '—';
  if ($('pilot-ping')) {
    $('pilot-ping').textContent = snapshot && snapshot.pingMs != null ? `${Math.round(snapshot.pingMs)} ms` : '—';
  }
  if ($('pilot-server-fps')) {
    $('pilot-server-fps').textContent = snapshot && snapshot.serverFps != null ? String(Math.round(snapshot.serverFps)) : '—';
  }
  lastContractPlaces = snapshot && snapshot.contract && Array.isArray(snapshot.contract.objectiveLocations)
    ? snapshot.contract.objectiveLocations
    : [];

  const vehicle = snapshot && snapshot.vehicle ? snapshot.vehicle : null;
  $('veh-name').textContent = vehicle ? vehicle.name || '—' : '—';
  $('veh-speed').textContent = vehicle && vehicle.speed != null ? `${Math.round(vehicle.speed)} m/s` : '—';
  $('veh-heading').textContent = vehicle && vehicle.heading != null ? `${Math.round(vehicle.heading)}°` : '—';
  $('veh-hfuel').textContent = vehicle && vehicle.hydrogenFuel != null ? fuelPct(vehicle.hydrogenFuel) : '—';
  if ($('veh-qfuel')) $('veh-qfuel').textContent = vehicle && vehicle.quantumFuel != null ? fuelPct(vehicle.quantumFuel) : '—';
  if ($('veh-altitude')) {
    const altitude = vehicle && vehicle.altitude != null ? vehicle.altitude : (vehicle && vehicle.radarAltitude != null ? vehicle.radarAltitude : null);
    const prefix = vehicle && vehicle.altitude != null ? '' : (vehicle && vehicle.radarAltitude != null ? 'Radar ' : '');
    $('veh-altitude').textContent = altitude == null ? '—' : `${prefix}${meters(altitude)}`;
  }
  if ($('veh-gear')) $('veh-gear').textContent = gearLabel(vehicle);
  if ($('veh-master-mode')) $('veh-master-mode').textContent = masterModeLabel(vehicle);
  if ($('veh-boost')) $('veh-boost').textContent = boostLabel(vehicle);
  if ($('veh-weapon')) $('veh-weapon').textContent = weaponReadyLabel(snapshot);
  if ($('veh-hull')) $('veh-hull').textContent = vehicle && vehicle.health != null ? pct(vehicle.health * 100) : '—';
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
  $('cockpit-accepted').textContent = snapshot && snapshot.contract ? snapshot.contract.acceptedAt || '—' : '—';
  $('cockpit-contract-location').textContent = snapshot && snapshot.contract ? snapshot.contract.objectiveLocation || 'Not named' : '—';
  if ($('cockpit-giver')) $('cockpit-giver').textContent = snapshot && snapshot.contract ? snapshot.contract.giverName || '—' : '—';
  if ($('cockpit-objectives')) $('cockpit-objectives').textContent = snapshot && snapshot.contract ? contractObjectives(snapshot.contract) : '—';
  if ($('cockpit-time-left')) $('cockpit-time-left').textContent = snapshot && snapshot.contract ? contractTimeLeft(snapshot.contract) : '—';
  lastQuantum = snapshot && snapshot.vehicle ? snapshot.vehicle.quantumTravel || null : null;
  renderQuantumReadout(lastQuantum);
  renderSystemMap(snapshot && snapshot.location ? snapshot.location.map : null);
  renderStarMap(snapshot && snapshot.location ? snapshot.location.map : null);
}

function renderQuantumReadout(quantum) {
  const active = quantum && (quantum.state === 'ALIGNING' || quantum.state === 'TRAVELING');
  const stateLabel = !quantum || !quantum.state
    ? '—'
    : quantum.state === 'TRAVELING'
      ? 'Traveling'
      : quantum.state === 'ALIGNING'
        ? 'Aligning'
        : quantum.state === 'COOLDOWN'
          ? 'Cooldown'
          : quantum.state === 'IDLE'
            ? 'Ready'
            : 'Off';
  const destination = active && quantum.destinationName ? quantum.destinationName : '—';
  const eta = quantum && quantum.etaSeconds != null ? `${Math.max(0, Math.round(quantum.etaSeconds))} s` : '—';
  const remaining = quantum && quantum.remainingDistanceM != null
    ? `${(quantum.remainingDistanceM / 1e9).toFixed(2)} Gm`
    : '—';
  if ($('veh-quantum')) $('veh-quantum').textContent = active ? `${stateLabel} · ${destination}` : stateLabel;
  if ($('veh-quantum-eta')) $('veh-quantum-eta').textContent = eta;
  if ($('veh-quantum-range')) $('veh-quantum-range').textContent = remaining;
  if ($('star-quantum')) $('star-quantum').textContent = stateLabel;
  if ($('star-quantum-dest')) $('star-quantum-dest').textContent = destination;
  if ($('star-quantum-eta')) $('star-quantum-eta').textContent = eta;
  if ($('star-quantum-range')) $('star-quantum-range').textContent = remaining;
}

function renderSystemMap(map) {
  const canvas = $('system-map');
  const ctx = canvas.getContext('2d');
  const width = canvas.clientWidth || 860;
  const height = canvas.clientHeight || 460;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);

  if (!map || !map.path || !map.path.length) {
    $('map-system').textContent = '—';
    $('map-here').textContent = '—';
    $('map-body').textContent = '—';
    $('map-where').textContent = '—';
    if ($('map-selected')) $('map-selected').textContent = 'None';
    $('map-path').textContent = 'Waiting for location telemetry.';
    $('map-location-count').textContent = '';
    const hint = $('map-search-hint');
    if (hint) hint.textContent = 'Click a marker, or type a name to find locations. Matches are marked on the map.';
    $('map-locations').innerHTML = '';
    $('map-locations').classList.add('hidden');
    locationListKey = '';
    lastMap = null;
    ctx.fillStyle = '#8ea0b8';
    ctx.font = '14px Segoe UI, sans-serif';
    ctx.fillText('No location data yet', 18, 28);
    return;
  }

  const activeBody = (map.bodies || []).find((body) => body.id === map.activeBodyId);
  $('map-system').textContent = map.systemName || '—';
  const traveling = lastQuantum && (lastQuantum.state === 'ALIGNING' || lastQuantum.state === 'TRAVELING') && lastQuantum.destinationName;
  $('map-here').textContent = traveling ? `Traveling to ${lastQuantum.destinationName}` : (map.hereLabel || '—');
  $('map-body').textContent = activeBody ? activeBody.name : '—';
  $('map-where').textContent = traveling ? `Quantum travel to ${lastQuantum.destinationName}` : whereLabel(map, activeBody);
  if ($('map-selected')) $('map-selected').textContent = selectedLocationLabel(map, locationSelectedId);
  const mapMark = contractMarkText(map);
  if ($('map-contract-mark')) $('map-contract-mark').textContent = mapMark.label;
  if ($('map-contract-note')) $('map-contract-note').classList.toggle('hidden', !mapMark.note);
  $('map-path').textContent = map.path.join('  ›  ');
  if (lastMap && map.systemId && lastMap.systemId !== map.systemId) {
    clearSystemSearch(true);
  }
  lastMap = map;
  applyMapSky(canvas, map.systemId);
  renderLocationList(map);

  const split = Math.max(280, width * 0.62);
  const view = systemMapViewOptions();
  drawSystemPane(ctx, map, 0, 0, split, height, view);
  drawLocalPane(ctx, map, activeBody, split, 0, width - split, height, view);
}

function renderLocationList(map) {
  const list = $('map-locations');
  const hint = $('map-search-hint');
  const locations = map.locations || [];
  const filter = locationFilter.trim();
  const visible = systemSearchMatches(map);
  if (!filter) {
    $('map-location-count').textContent = '';
    if (hint) hint.textContent = 'Click a marker, or type a name to find locations. Matches are marked on the map.';
    list.innerHTML = '';
    list.classList.add('hidden');
    locationListKey = `${map.systemId}|idle`;
    return;
  }
  $('map-location-count').textContent = visible.length ? `(${visible.length})` : '(0)';
  if (hint) {
    hint.textContent = visible.length
      ? 'Pick a match to fill it in as the selected location. Magenta markers show every match.'
      : 'No locations match that search.';
  }
  list.classList.remove('hidden');
  const key = `${map.systemId}|${filter}|${locations.length}|${map.activeLocationId || ''}|${visible.length}|${locationSelectedId}`;
  if (key === locationListKey && list.childElementCount) return;
  locationListKey = key;
  list.innerHTML = '';
  visible.forEach((location) => {
    const item = document.createElement('li');
    item.dataset.locationId = location.id;
    const classes = [];
    if (location.id === map.activeLocationId || location.name === map.hereLabel) classes.push('active');
    if (location.id === locationSelectedId) classes.push('selected');
    if (classes.length) item.className = classes.join(' ');
    fillStarSearchItem(item, location);
    list.appendChild(item);
  });
}

function whereLabel(map, activeBody) {
  if (map.locationKind === 'moon') return `At ${map.hereLabel}, moon of ${activeBody ? activeBody.name : 'the planet'}`;
  if (map.locationKind === 'orbit') return `In orbit at ${map.hereLabel}`;
  if (map.locationKind === 'place') return `At ${map.hereLabel}${activeBody ? `, ${activeBody.name}` : ''}`;
  if (map.locationKind === 'body') return `At ${activeBody ? activeBody.name : map.hereLabel}`;
  if (map.locationKind === 'system') return `In the ${map.systemName} system`;
  return map.hereLabel || '—';
}

const SYSTEM_SKIES = {
  stanton: {
    base: '#07111c',
    edge: 'rgba(3, 8, 16, 0.78)',
    glow: 'rgba(58, 132, 196, 0.28)',
    clouds: [
      { x: 0.40, y: 0.46, rx: 0.56, ry: 0.48, color: 'rgba(32, 108, 176, 0.42)' },
      { x: 0.72, y: 0.28, rx: 0.34, ry: 0.30, color: 'rgba(214, 168, 64, 0.18)' },
      { x: 0.22, y: 0.72, rx: 0.36, ry: 0.32, color: 'rgba(24, 92, 118, 0.28)' },
    ],
    stars: ['rgba(220, 236, 255, 0.88)', 'rgba(164, 198, 230, 0.40)'],
    dust: 'rgba(110, 176, 220, 0.07)',
    bandAngle: -0.42,
  },
  pyro: {
    base: '#140806',
    edge: 'rgba(10, 4, 3, 0.80)',
    glow: 'rgba(214, 86, 28, 0.30)',
    clouds: [
      { x: 0.48, y: 0.50, rx: 0.58, ry: 0.50, color: 'rgba(168, 42, 16, 0.44)' },
      { x: 0.26, y: 0.30, rx: 0.34, ry: 0.28, color: 'rgba(232, 118, 36, 0.22)' },
      { x: 0.76, y: 0.70, rx: 0.34, ry: 0.30, color: 'rgba(88, 16, 12, 0.36)' },
    ],
    stars: ['rgba(255, 224, 196, 0.86)', 'rgba(214, 154, 112, 0.38)'],
    dust: 'rgba(220, 92, 36, 0.08)',
    bandAngle: 0.28,
  },
  nyx: {
    base: '#090814',
    edge: 'rgba(4, 3, 10, 0.80)',
    glow: 'rgba(118, 86, 196, 0.28)',
    clouds: [
      { x: 0.46, y: 0.48, rx: 0.56, ry: 0.48, color: 'rgba(82, 48, 156, 0.42)' },
      { x: 0.70, y: 0.26, rx: 0.32, ry: 0.28, color: 'rgba(32, 142, 158, 0.24)' },
      { x: 0.22, y: 0.74, rx: 0.34, ry: 0.30, color: 'rgba(46, 24, 92, 0.34)' },
    ],
    stars: ['rgba(232, 226, 255, 0.88)', 'rgba(168, 158, 220, 0.40)'],
    dust: 'rgba(132, 104, 210, 0.07)',
    bandAngle: -0.18,
  },
};

const DEFAULT_SKY = {
  base: '#05070c',
  edge: 'rgba(2, 4, 8, 0.74)',
  glow: 'rgba(40, 80, 110, 0.18)',
  clouds: [
    { x: 0.50, y: 0.52, rx: 0.58, ry: 0.50, color: 'rgba(18, 72, 58, 0.28)' },
  ],
  stars: ['rgba(190, 220, 255, 0.70)', 'rgba(150, 180, 210, 0.35)'],
  dust: 'rgba(120, 160, 190, 0.04)',
  bandAngle: -0.40,
};

function skyFor(systemId) {
  return SYSTEM_SKIES[systemId] || DEFAULT_SKY;
}

function fillMapText(ctx, text, x, y) {
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.88)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 1;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function applyMapSky(canvas, systemId) {
  if (canvas) canvas.style.background = skyFor(systemId).base;
}

function drawNebulaCloud(ctx, left, top, width, height, cloud) {
  const cx = left + width * cloud.x;
  const cy = top + height * cloud.y;
  const rx = Math.max(24, Math.max(width, height) * cloud.rx);
  const ry = Math.max(18, Math.max(width, height) * cloud.ry);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, ry / rx);
  const wash = ctx.createRadialGradient(0, 0, 6, 0, 0, rx);
  wash.addColorStop(0, cloud.color);
  wash.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = wash;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawStarfield(ctx, left, top, width, height, seed, systemId) {
  const sky = skyFor(systemId);
  ctx.fillStyle = sky.base;
  ctx.fillRect(left, top, width, height);

  const glow = ctx.createRadialGradient(
    left + width * 0.50,
    top + height * 0.52,
    10,
    left + width * 0.50,
    top + height * 0.52,
    Math.max(width, height) * 0.72,
  );
  glow.addColorStop(0, sky.glow);
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(left, top, width, height);

  (sky.clouds || []).forEach((cloud) => drawNebulaCloud(ctx, left, top, width, height, cloud));

  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, width, height);
  ctx.clip();
  ctx.translate(left + width * 0.5, top + height * 0.5);
  ctx.rotate(sky.bandAngle || -0.4);
  const band = ctx.createLinearGradient(0, -height * 0.20, 0, height * 0.20);
  band.addColorStop(0, 'rgba(0, 0, 0, 0)');
  band.addColorStop(0.5, sky.dust);
  band.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = band;
  ctx.fillRect(-width, -height * 0.20, width * 2, height * 0.40);
  ctx.restore();

  let value = seed || 1;
  for (let i = 0; i < 168; i += 1) {
    value = (value * 16807) % 2147483647;
    const x = left + (value % 1000) / 1000 * width;
    value = (value * 16807) % 2147483647;
    const y = top + (value % 1000) / 1000 * height;
    const bright = i % 11 === 0;
    ctx.fillStyle = bright ? sky.stars[0] : sky.stars[1];
    const size = bright ? 1.8 : 1.15;
    ctx.fillRect(x, y, size, size);
  }

  const vignette = ctx.createRadialGradient(
    left + width * 0.50,
    top + height * 0.50,
    Math.min(width, height) * 0.22,
    left + width * 0.50,
    top + height * 0.50,
    Math.max(width, height) * 0.74,
  );
  vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vignette.addColorStop(0.70, 'rgba(0, 0, 0, 0)');
  vignette.addColorStop(1, sky.edge);
  ctx.fillStyle = vignette;
  ctx.fillRect(left, top, width, height);
}

function drawHex(ctx, x, y, radius) {
  ctx.beginPath();
  for (let i = 0; i < 6; i += 1) {
    const angle = Math.PI / 6 + (i * Math.PI) / 3;
    const px = x + Math.cos(angle) * radius;
    const py = y + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function projectPoint(x, y, cx, cy, scale) {
  return { x: cx + x * scale, y: cy - y * scale };
}

function layoutScale(layout, width, height) {
  let maxR = 1;
  (layout.bodies || []).forEach((body) => {
    if (body.kind === 'planet' && !body.parentId) maxR = Math.max(maxR, Math.hypot(body.x, body.y));
  });
  (layout.belts || []).forEach((belt) => {
    maxR = Math.max(maxR, belt.radiusM || 0);
  });
  (layout.stations || []).forEach((station) => {
    maxR = Math.max(maxR, Math.hypot(station.x, station.y));
  });
  return (Math.min(width, height) * 0.40) / maxR;
}

function placeOnRim(spot, cx, cy, left, top, width, height, margin) {
  const dx = spot.x - cx;
  const dy = spot.y - cy;
  const inside = spot.x >= left + margin && spot.x <= left + width - margin
    && spot.y >= top + margin && spot.y <= top + height - margin;
  if (inside) return spot;
  const limitX = Math.max(8, (width / 2) - margin);
  const limitY = Math.max(8, (height / 2) - margin);
  const scale = Math.min(limitX / Math.max(Math.abs(dx), 1), limitY / Math.max(Math.abs(dy), 1));
  return { x: cx + dx * scale, y: cy + dy * scale };
}

function textBox(ctx, text, x, y, align) {
  const width = ctx.measureText(text).width;
  const left = align === 'right' ? x - width : align === 'center' ? x - width / 2 : x;
  return { x: left, y: y - 10, w: width, h: 13 };
}

function boxesOverlap(a, b) {
  return !(a.x + a.w + 3 < b.x || b.x + b.w + 3 < a.x || a.y + a.h + 2 < b.y || b.y + b.h + 2 < a.y);
}

function labelFits(ctx, lines, x, y, align, occupied) {
  return lines.every((line, index) => {
    const box = textBox(ctx, line.text, x, y + index * 12, align);
    return !occupied.some((other) => boxesOverlap(box, other));
  });
}

function occupyCircle(occupied, x, y, radius) {
  occupied.push({ x: x - radius, y: y - radius, w: radius * 2, h: radius * 2 });
}

function drawFittedLabel(ctx, lines, x, y, align, occupied, pane) {
  const placed = [];
  lines.forEach((line, index) => {
    const ly = y + index * 12;
    let box = textBox(ctx, line.text, x, ly, align);
    if (box.x < pane.left + 6) {
      const shift = pane.left + 6 - box.x;
      box = { ...box, x: box.x + shift };
    }
    if (box.x + box.w > pane.left + pane.width - 6) {
      const shift = box.x + box.w - (pane.left + pane.width - 6);
      box = { ...box, x: box.x - shift };
    }
    placed.push({ line, box, y: ly });
  });
  const clash = placed.some((item) => occupied.some((other) => boxesOverlap(item.box, other)));
  placed.forEach((item) => {
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.88)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 1;
    ctx.fillStyle = item.line.color;
    ctx.textAlign = 'left';
    ctx.fillText(item.line.text, item.box.x, item.y);
    ctx.restore();
    occupied.push(item.box);
  });
  return clash;
}

function lagrangeForLocation(layout, location) {
  if (!layout || !location) return null;
  const name = String(location.name || '').toUpperCase();
  const rules = [
    [/HUR-?L([1-5])/, 'HUR L'],
    [/CRU-?L([1-5])/, 'CRU L'],
    [/ARC-?L([1-5])/, 'ARC L'],
    [/MIC-?L([1-5])/, 'MIC L'],
    [/CHECKMATE/, 'PYR2 L4'],
    [/PATCH CITY/, 'PYR3 L3'],
    [/GASLIGHT/, 'PYR5 L2'],
    [/RAT'?S NEST/, 'PYR5 L5'],
  ];
  for (const [pattern, prefix] of rules) {
    const match = name.match(pattern);
    if (!match) continue;
    const pointName = prefix.startsWith('PYR') ? prefix : `${prefix}${match[1]}`;
    return (layout.lagrange || []).find((point) => point.name === pointName) || null;
  }
  return null;
}

function stationForLocation(layout, location, hereLabel) {
  if (!layout) return null;
  const names = [hereLabel, location && location.name, location && location.label]
    .map((value) => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ''))
    .filter(Boolean);
  if (!names.length) return null;
  return (layout.stations || []).find((station) => {
    const hay = String(station.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
    return names.some((name) => name === hay);
  }) || null;
}

function placeForLocation(layout, hereLabel) {
  const needle = String(hereLabel || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  if (!layout || !needle) return null;
  return (layout.places || []).find((place) => String(place.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '') === needle) || null;
}

function projectLayoutPoint(point, cx, cy, scale, left, top, width, height) {
  if (!point) return null;
  const raw = projectPoint(point.x, point.y, cx, cy, scale);
  return placeOnRim(raw, cx, cy, left, top, width, height, 42);
}

function jumpForLocation(layout, location) {
  if (!layout || !location) return null;
  const name = String(location.name || location.label || '').toLowerCase();
  const jumps = layout.jumps || [];
  const gateway = name.match(/\b(stanton|pyro|nyx|terra|magnus)\s+gateway\b/);
  if (gateway) {
    const dest = gateway[1] === 'magnus' ? 'nyx' : gateway[1];
    return jumps.find((jump) => jump.name.toLowerCase().includes(dest)) || null;
  }
  return jumps.find((jump) => {
    const jumpName = jump.name.toLowerCase();
    return name.includes(jumpName) || jumpName.includes(name.replace(' jump point', '').trim());
  }) || null;
}

function drawPlayerMarker(ctx, x, y, label) {
  ctx.strokeStyle = '#3dd68c';
  ctx.fillStyle = '#3dd68c';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, 10, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x, y - 6);
  ctx.lineTo(x + 5, y + 4);
  ctx.lineTo(x - 5, y + 4);
  ctx.closePath();
  ctx.fill();
  if (label) {
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.88)';
    ctx.shadowBlur = 4;
    ctx.font = '11px Segoe UI, sans-serif';
    ctx.fillStyle = '#3dd68c';
    ctx.textAlign = 'left';
    ctx.fillText(label, x + 13, y - 14);
    ctx.restore();
  }
  ctx.lineWidth = 1;
}

function drawSystemPane(ctx, map, left, top, width, height, view = {}) {
  const layout = map.layout;
  const camera = view.camera || { zoom: 1, panX: 0, panY: 0 };
  const showNonPlanets = view.showNonPlanets !== false;
  const hitKey = view.hitKey || '';
  if (hitKey) mapHits[hitKey] = [];
  const labelsOpen = (camera.zoom || 1) >= LABEL_ZOOM || Boolean(view.searching);
  const contractNames = new Set((view.contractPlaces || []).map((name) => String(name || '').toLowerCase()));
  drawStarfield(ctx, left, top, width, height, (map.systemName || 'star').length * 97, map.systemId);
  if (!layout) {
    ctx.fillStyle = '#8ea0b8';
    ctx.font = '12px Segoe UI, sans-serif';
    ctx.fillText(map.systemName || 'System', left + 12, top + 18);
    return;
  }

  const cx = left + width * 0.50 + (camera.panX || 0);
  const cy = top + height * 0.54 + (camera.panY || 0);
  const scale = layoutScale(layout, width, height) * (camera.zoom || 1);
  const pane = { left, top, width, height };
  const occupied = [];
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, width, height);
  ctx.clip();
  ctx.font = '11px Segoe UI, sans-serif';

  const planets = (layout.bodies || []).filter((body) => body.kind === 'planet' && !body.parentId);
  if (showNonPlanets) {
    (layout.belts || []).forEach((belt) => {
      const radius = belt.radiusM * scale;
      ctx.strokeStyle = 'rgba(120, 190, 210, 0.42)';
      ctx.setLineDash([2, 5]);
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      let best = null;
      for (let step = 0; step < 16; step += 1) {
        const angle = -Math.PI + (step * Math.PI) / 8;
        const lx = cx + Math.cos(angle) * (radius + 8);
        const ly = cy + Math.sin(angle) * (radius + 8);
        const clear = planets.every((body) => {
          const spot = projectPoint(body.x, body.y, cx, cy, scale);
          return Math.hypot(spot.x - lx, spot.y - ly) > 46;
        });
        if (clear) {
          best = { x: lx, y: ly, align: Math.cos(angle) >= 0 ? 'left' : 'right' };
          break;
        }
      }
      if (best) {
        drawFittedLabel(ctx, [{ text: belt.name.toUpperCase(), color: '#8fb0c0' }], best.x, best.y, best.align, occupied, pane);
      }
    });
  }

  planets.forEach((body) => {
    ctx.strokeStyle = 'rgba(78, 196, 214, 0.55)';
    ctx.beginPath();
    ctx.arc(cx, cy, Math.hypot(body.x, body.y) * scale, 0, Math.PI * 2);
    ctx.stroke();
  });

  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 22);
  glow.addColorStop(0, layout.star.color || '#ffe7a3');
  glow.addColorStop(1, 'rgba(255, 200, 80, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = layout.star.color || '#ffe7a3';
  ctx.beginPath();
  ctx.arc(cx, cy, 7, 0, Math.PI * 2);
  ctx.fill();
  occupyCircle(occupied, cx, cy, 16);

  const positions = {};
  planets.forEach((body) => {
    positions[body.id] = projectPoint(body.x, body.y, cx, cy, scale);
  });

  if (showNonPlanets) {
    (layout.lagrange || []).forEach((point) => {
      const spot = projectPoint(point.x, point.y, cx, cy, scale);
      positions[point.name] = spot;
      ctx.strokeStyle = 'rgba(126, 196, 214, 0.8)';
      drawHex(ctx, spot.x, spot.y, 3.2);
      ctx.stroke();
      recordMapHit(hitKey, spot.x, spot.y, 6, point.name);
    });
  }

  planets.forEach((body) => {
    const spot = positions[body.id];
    const active = body.id === map.activeBodyId;
    const radius = body.id === 'crusader' || body.id === 'pyro5' || body.id === 'nyx3' ? 8 : 5.5;
    ctx.fillStyle = body.color || '#d5e4f2';
    ctx.beginPath();
    ctx.arc(spot.x, spot.y, radius, 0, Math.PI * 2);
    ctx.fill();
    if (active) {
      ctx.strokeStyle = '#9fe7ff';
      ctx.beginPath();
      ctx.arc(spot.x, spot.y, radius + 5, 0, Math.PI * 2);
      ctx.stroke();
    }
    occupyCircle(occupied, spot.x, spot.y, radius + 4);
    recordMapHit(hitKey, spot.x, spot.y, radius + 6, body.name);

    const companions = (layout.bodies || []).filter((item) => item.parentId === body.id);
    companions.forEach((moon, index) => {
      const dx = moon.x - body.x;
      const dy = moon.y - body.y;
      const length = Math.hypot(dx, dy) || 1;
      const dist = 15 + index * 2.4;
      const mx = spot.x + (dx / length) * dist;
      const my = spot.y - (dy / length) * dist;
      positions[moon.id] = { x: mx, y: my };
      const moonActive = moon.id === map.activeMoonId || moon.id === map.activeBodyId;
      ctx.strokeStyle = moonActive ? '#9dffd0' : (moon.color && moon.color !== '#d5e4f2' ? moon.color : 'rgba(186, 214, 230, 0.9)');
      drawHex(ctx, mx, my, moonActive ? 4.5 : 3.1);
      ctx.stroke();
      occupyCircle(occupied, mx, my, 5);
      recordMapHit(hitKey, mx, my, 7, moon.name);
    });
  });

  const starLines = [
    { text: (layout.star.name || map.starName || '').toUpperCase(), color: '#d7c48a' },
    { text: 'STAR', color: '#6f8798' },
  ];
  const starSpots = [
    { x: cx, y: cy + 26, align: 'center' },
    { x: cx, y: cy - 22, align: 'center' },
    { x: cx + 18, y: cy + 4, align: 'left' },
    { x: cx - 18, y: cy + 4, align: 'right' },
  ];
  const starAt = starSpots.find((spot) => labelFits(ctx, starLines, spot.x, spot.y, spot.align, occupied)) || starSpots[0];
  drawFittedLabel(ctx, starLines, starAt.x, starAt.y, starAt.align, occupied, pane);

  planets.forEach((body) => {
    const spot = positions[body.id];
    const active = body.id === map.activeBodyId;
    const outward = Math.atan2(spot.y - cy, spot.x - cx);
    const lines = [{ text: body.name.toUpperCase(), color: active ? '#f4fbff' : '#d5e7f2' }];
    if (body.designation) lines.push({ text: body.designation, color: '#6f93a6' });
    const angles = [0, 0.55, -0.55, 1.15, -1.15, 1.8, -1.8, Math.PI];
    let labelAt = null;
    for (const dist of [18, 30, 44]) {
      for (const turn of angles) {
        const angle = outward + turn;
        const labelX = spot.x + Math.cos(angle) * dist;
        const labelY = spot.y + Math.sin(angle) * dist;
        const align = Math.cos(angle) >= 0 ? 'left' : 'right';
        if (labelFits(ctx, lines, labelX, labelY - 2, align, occupied)) {
          labelAt = { x: labelX, y: labelY, align };
          break;
        }
      }
      if (labelAt) break;
    }
    if (!labelAt) {
      labelAt = {
        x: spot.x + Math.cos(outward) * 18,
        y: spot.y + Math.sin(outward) * 18,
        align: Math.cos(outward) >= 0 ? 'left' : 'right',
      };
    }
    drawFittedLabel(ctx, lines, labelAt.x, labelAt.y - 2, labelAt.align, occupied, pane);

    const pyro4 = positions.pyro4;
    if (body.id === 'pyro5' && pyro4) {
      const away = Math.atan2(pyro4.y - spot.y, pyro4.x - spot.x);
      const pyroLines = [{ text: 'PYRO IV', color: '#d5e7f2' }];
      const pyroOptions = [0, 0.8, -0.8, 1.6, -1.6].map((turn) => {
        const angle = away + turn;
        return {
          x: pyro4.x + Math.cos(angle) * 12,
          y: pyro4.y + Math.sin(angle) * 12,
          align: Math.cos(angle) >= 0 ? 'left' : 'right',
        };
      });
      const pyroAt = pyroOptions.find((option) => labelFits(ctx, pyroLines, option.x, option.y, option.align, occupied)) || pyroOptions[0];
      drawFittedLabel(ctx, pyroLines, pyroAt.x, pyroAt.y, pyroAt.align, occupied, pane);
    }
  });

  if (showNonPlanets) {
    (layout.jumps || []).forEach((jump) => {
      const raw = projectPoint(jump.x, jump.y, cx, cy, scale);
      const spot = placeOnRim(raw, cx, cy, left, top, width, height, 42);
      positions[jump.name] = spot;
      ctx.strokeStyle = '#d7b56a';
      ctx.beginPath();
      ctx.arc(spot.x, spot.y, 4, 0, Math.PI * 2);
      ctx.stroke();
      const inward = spot.x >= cx ? -1 : 1;
      const align = inward < 0 ? 'right' : 'left';
      const lines = [
        { text: jump.name.toUpperCase(), color: '#d7c48a' },
        { text: 'JUMP POINT', color: '#8a7344' },
      ];
      occupyCircle(occupied, spot.x, spot.y, 6);
      recordMapHit(hitKey, spot.x, spot.y, 8, jump.name);
      const options = [
        { x: spot.x + inward * 8, y: spot.y - 2, align },
        { x: spot.x + inward * 8, y: spot.y - 20, align },
        { x: spot.x + inward * 8, y: spot.y + 16, align },
        { x: spot.x - inward * 8, y: spot.y - 2, align: inward < 0 ? 'left' : 'right' },
        { x: spot.x, y: spot.y - 18, align: 'center' },
        { x: spot.x, y: spot.y + 24, align: 'center' },
        { x: spot.x + inward * 8, y: spot.y - 34, align },
        { x: spot.x + inward * 8, y: spot.y + 30, align },
      ];
      const choice = options.find((option) => labelFits(ctx, lines, option.x, option.y, option.align, occupied)) || options[0];
      drawFittedLabel(ctx, lines, choice.x, choice.y, choice.align, occupied, pane);
    });
  }

  const quantum = map.playerHere !== false ? lastQuantum : null;
  const destination = quantum && quantum.destinationPoint ? quantum.destinationPoint : null;
  if (showNonPlanets) {
    (layout.stations || []).forEach((station) => {
      const spot = projectLayoutPoint(station, cx, cy, scale, left, top, width, height);
      positions[`station:${station.id}`] = spot;
      const active = map.playerHere !== false && stationForLocation(layout, { name: map.hereLabel }, map.hereLabel) === station;
      const targeted = destination && destination.name === station.name;
      const minor = station.kind === 'comm' || station.kind === 'terraformer' || station.kind === 'outpost';
      ctx.fillStyle = targeted ? '#9fe7ff' : active ? '#f0b429' : minor ? 'rgba(168, 196, 214, 0.85)' : '#e0c27a';
      ctx.beginPath();
      ctx.arc(spot.x, spot.y, minor ? 1.6 : active || targeted ? 3.4 : 2.3, 0, Math.PI * 2);
      ctx.fill();
      occupyCircle(occupied, spot.x, spot.y, minor ? 3 : 4);
      recordMapHit(hitKey, spot.x, spot.y, minor ? 6 : 8, station.name);
      const selectedHere = view.selectedLocationId && locationForHitName(map, station.name)
        && locationForHitName(map, station.name).id === view.selectedLocationId;
      const contractHere = contractNames.has(String(station.name || '').toLowerCase());
      const shouldLabel = !minor && (active || targeted || selectedHere || contractHere || ((station.kind === 'station' || station.kind === 'gateway') && labelsOpen));
      if (!shouldLabel) return;
      const shortName = station.name
        .replace("People's Service Station ", 'PSS ')
        .replace('QV Breaker Station ', '')
        .replace('Transit Point ', '')
        .replace(' Wide Forest Station', '')
        .replace(' Lively Pathway Station', '')
        .replace(' Modern Express Station', '')
        .replace(' Faint Glen Station', '')
        .replace(' Yellow Core Station', '')
        .replace(' Ambitious Dream Station', '')
        .replace(' Shallow Fields Station', '')
        .replace(' Beautiful Glen Station', '')
        .replace(' Green Glade Station', '')
        .replace(' Faithful Dream Station', '')
        .replace(' Thundering Express Station', '')
        .replace(' Melodic Fields Station', '')
        .replace(' High Course Station', '')
        .replace(' Shallow Frontier Station', '')
        .replace(' Long Forest Station', '')
        .replace(' Endless Odyssey Station', '')
        .replace(' Red Crossroads Station', '')
        .replace(' Modern Icarus Station', '')
        .replace(' Station', '');
      const lines = [{ text: shortName, color: targeted ? '#9fe7ff' : active ? '#ffe7a3' : '#cbb98a' }];
      const outward = Math.atan2(spot.y - cy, spot.x - cx);
      let placed = false;
      for (const dist of [8, 16, 26]) {
        for (const turn of [0, 0.7, -0.7, 1.4, -1.4, Math.PI]) {
          const angle = outward + turn;
          const labelX = spot.x + Math.cos(angle) * dist;
          const labelY = spot.y + Math.sin(angle) * dist;
          const align = Math.cos(angle) >= 0 ? 'left' : 'right';
          if (labelFits(ctx, lines, labelX, labelY, align, occupied)) {
            drawFittedLabel(ctx, lines, labelX, labelY, align, occupied, pane);
            placed = true;
            break;
          }
        }
        if (placed) break;
      }
      if (!placed && (active || targeted)) {
        const align = spot.x >= cx ? 'left' : 'right';
        drawFittedLabel(ctx, lines, spot.x + (align === 'left' ? 6 : -6), spot.y - 6, align, occupied, pane);
      }
    });
  }

  const playerHere = map.playerHere !== false;
  const point = playerHere ? map.playerPoint : null;
  let marker = null;
  if (point && point.kind === 'moon' && point.moonId && positions[point.moonId]) marker = positions[point.moonId];
  else if (point && point.stationId && positions[`station:${point.stationId}`]) marker = positions[`station:${point.stationId}`];
  else if (point) marker = projectLayoutPoint(point, cx, cy, scale, left, top, width, height);
  else if (playerHere && map.activeMoonId && positions[map.activeMoonId]) marker = positions[map.activeMoonId];
  else if (playerHere && map.activeBodyId && positions[map.activeBodyId]) marker = positions[map.activeBodyId];

  if (playerHere && quantum && (quantum.state === 'ALIGNING' || quantum.state === 'TRAVELING') && destination) {
    const destSpot = projectLayoutPoint(destination, cx, cy, scale, left, top, width, height);
    const originPoint = quantum.originPoint || map.playerPoint;
    const origin = originPoint
      ? projectLayoutPoint(originPoint, cx, cy, scale, left, top, width, height)
      : (marker || { x: cx, y: cy });
    ctx.strokeStyle = 'rgba(159, 231, 255, 0.85)';
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(origin.x, origin.y);
    ctx.lineTo(destSpot.x, destSpot.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = '#9fe7ff';
    ctx.beginPath();
    ctx.arc(destSpot.x, destSpot.y, 8, 0, Math.PI * 2);
    ctx.stroke();
    if (quantum.trackPoint) {
      marker = projectLayoutPoint(quantum.trackPoint, cx, cy, scale, left, top, width, height);
    }
  }

  if (playerHere && marker) {
    drawPlayerMarker(ctx, marker.x, marker.y, 'YOU');
  } else if (playerHere && !map.activeBodyId) {
    drawPlayerMarker(ctx, cx, cy, 'YOU');
  }

  (view.contractPlaces || []).forEach((placeName) => {
    const location = locationForHitName(map, placeName) || { name: placeName, label: placeName };
    const api = starMapSearchApi();
    const point = api ? api.catalogPointFor(map.layout, location) : null;
    const spot = screenSpotForCatalogPoint(point, positions, cx, cy, scale, left, top, width, height);
    if (!spot) return;
    ctx.strokeStyle = '#f0b429';
    ctx.fillStyle = '#f0b429';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(spot.x, spot.y - 9);
    ctx.lineTo(spot.x + 8, spot.y);
    ctx.lineTo(spot.x, spot.y + 9);
    ctx.lineTo(spot.x - 8, spot.y);
    ctx.closePath();
    ctx.stroke();
    ctx.lineWidth = 1;
    drawFittedLabel(ctx, [{ text: `${placeName} · objective`, color: '#ffe7a3' }], spot.x + 10, spot.y - 8, 'left', occupied, pane);
    recordMapHit(hitKey, spot.x, spot.y, 10, placeName, location.id);
  });

  drawSearchMatchMarkers(
    ctx,
    map,
    view.searchMatches || [],
    view.selectedLocationId || '',
    positions,
    cx,
    cy,
    scale,
    left,
    top,
    width,
    height,
    occupied,
    pane,
  );

  ctx.restore();
  ctx.fillStyle = '#8ea0b8';
  ctx.textAlign = 'left';
  ctx.font = '11px Segoe UI, sans-serif';
  fillMapText(ctx, map.systemName || 'System', left + 12, top + 18);
}

function drawLocalPane(ctx, map, activeBody, left, top, width, height, view = {}) {
  const showNonPlanets = view.showNonPlanets !== false;
  drawStarfield(ctx, left, top, width, height, 41, map.systemId);
  if (map.playerHere === false) {
    ctx.strokeStyle = 'rgba(36, 52, 77, 0.9)';
    ctx.beginPath();
    ctx.moveTo(left, top + 12);
    ctx.lineTo(left, top + height - 12);
    ctx.stroke();
    ctx.fillStyle = '#8ea0b8';
    ctx.font = '13px Segoe UI, sans-serif';
    ctx.textAlign = 'left';
    fillMapText(ctx, 'You are not in this system', left + 16, top + 28);
    return;
  }
  ctx.strokeStyle = 'rgba(36, 52, 77, 0.9)';
  ctx.beginPath();
  ctx.moveTo(left, top + 12);
  ctx.lineTo(left, top + height - 12);
  ctx.stroke();

  ctx.fillStyle = '#8ea0b8';
  ctx.font = '12px Segoe UI, sans-serif';
  ctx.textAlign = 'left';
  const jump = jumpForLocation(map.layout, { name: map.hereLabel });
  const lagrange = map.playerPoint && map.playerPoint.kind === 'lagrange' ? map.playerPoint : null;
  const jumpHere = (map.playerPoint && map.playerPoint.kind === 'jump') || (jump && !activeBody);
  const traveling = lastQuantum && (lastQuantum.state === 'ALIGNING' || lastQuantum.state === 'TRAVELING') && lastQuantum.destinationName;
  fillMapText(ctx, traveling ? `Traveling to ${lastQuantum.destinationName}` : (lagrange ? lagrange.name : (jumpHere ? ((jump && jump.name) || map.hereLabel) : (activeBody ? activeBody.name : 'Local area'))), left + 14, top + 18);

  const cx = left + width * 0.50;
  const cy = top + height * 0.54;
  const layout = map.layout;
  if (traveling && layout) {
    const progress = lastQuantum.trackPoint && lastQuantum.trackPoint.progress != null ? lastQuantum.trackPoint.progress : 0;
    const startX = left + 36;
    const endX = left + width - 36;
    const routeY = cy;
    ctx.strokeStyle = 'rgba(159, 231, 255, 0.9)';
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(startX, routeY);
    ctx.lineTo(endX, routeY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#d7c48a';
    ctx.beginPath();
    ctx.arc(startX, routeY, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#9fe7ff';
    ctx.beginPath();
    ctx.arc(endX, routeY, 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#d5e7f2';
    ctx.font = '12px Segoe UI, sans-serif';
    ctx.textAlign = 'left';
    fillMapText(ctx, (lastQuantum.originPoint && lastQuantum.originPoint.name) || map.hereLabel || 'Departure', startX, routeY + 24);
    ctx.textAlign = 'right';
    fillMapText(ctx, lastQuantum.destinationName, endX, routeY + 24);
    ctx.textAlign = 'left';
    const shipX = startX + (endX - startX) * progress;
    drawPlayerMarker(ctx, shipX, routeY, 'YOU');
    const remaining = lastQuantum.remainingDistanceM != null ? `${(lastQuantum.remainingDistanceM / 1e9).toFixed(2)} Gm left` : 'In quantum travel';
    ctx.fillStyle = '#9fe7ff';
    fillMapText(ctx, remaining, left + 14, top + 36);
    return;
  }
  if (!layout) {
    drawPlayerMarker(ctx, cx, cy, 'YOU');
    return;
  }

  if (lagrange || jumpHere) {
    ctx.strokeStyle = lagrange ? 'rgba(126, 196, 214, 0.95)' : '#d7b56a';
    ctx.beginPath();
    ctx.arc(cx, cy, 16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = lagrange ? '#d5e7f2' : '#d7c48a';
    ctx.textAlign = 'center';
    fillMapText(ctx, map.hereLabel || (lagrange && lagrange.name) || (jump && jump.name) || 'Local area', cx, cy + 36);
    ctx.textAlign = 'left';
    drawPlayerMarker(ctx, cx, cy, 'YOU');
    return;
  }

  if (!activeBody) {
    drawPlayerMarker(ctx, cx, cy, 'YOU');
    return;
  }

  const planet = (layout.bodies || []).find((body) => body.id === activeBody.id)
    || (layout.bodies || []).find((body) => body.id === map.activeMoonId);
  const planetRadius = map.activeMoonId ? 12 : 20;
  ctx.fillStyle = (planet && planet.color) || '#d5e4f2';
  ctx.beginPath();
  ctx.arc(cx, cy, planetRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#d5e7f2';
  ctx.textAlign = 'center';
  fillMapText(ctx, (activeBody.name || '').toUpperCase(), cx, cy + planetRadius + 16);
  ctx.textAlign = 'left';

  const companions = (layout.bodies || []).filter((body) => body.parentId === activeBody.id);
  const positions = { [activeBody.id]: { x: cx, y: cy } };
  let maxRel = 1;
  companions.forEach((moon) => {
    maxRel = Math.max(maxRel, Math.hypot(moon.x - planet.x, moon.y - planet.y));
  });
  companions.forEach((moon) => {
    const dx = moon.x - planet.x;
    const dy = moon.y - planet.y;
    const dist = 52 + (Math.hypot(dx, dy) / maxRel) * 26;
    const length = Math.hypot(dx, dy) || 1;
    const mx = cx + (dx / length) * dist;
    const my = cy - (dy / length) * dist;
    positions[moon.id] = { x: mx, y: my };
    ctx.strokeStyle = 'rgba(78, 196, 214, 0.28)';
    ctx.beginPath();
    ctx.arc(cx, cy, dist, 0, Math.PI * 2);
    ctx.stroke();
    const moonActive = moon.id === map.activeMoonId;
    const moonStroke = moon.color && moon.color !== '#d5e4f2' ? moon.color : '#c5d7e6';
    ctx.strokeStyle = moonActive ? '#9dffd0' : moonStroke;
    drawHex(ctx, mx, my, moonActive ? 5 : 3.5);
    ctx.stroke();
    ctx.fillStyle = moonActive ? '#f4fbff' : moonStroke;
    ctx.textAlign = mx >= cx ? 'left' : 'right';
    fillMapText(ctx, moon.name, mx + (mx >= cx ? 8 : -8), my + 3);
    ctx.textAlign = 'left';
  });

  const localPlaces = showNonPlanets ? (layout.places || []).filter((place) => {
    if (map.activeMoonId) return place.moonId === map.activeMoonId || place.bodyId === map.activeMoonId || place.name === map.hereLabel;
    return place.bodyId === activeBody.id || place.name === map.hereLabel;
  }) : [];
  localPlaces.forEach((place) => {
    const anchorBody = (layout.bodies || []).find((body) => body.id === (place.moonId || place.bodyId)) || planet;
    let px = cx;
    let py = cy;
    if (anchorBody) {
      const dx = place.x - anchorBody.x;
      const dy = place.y - anchorBody.y;
      const length = Math.hypot(dx, dy);
      if (length > 1) {
        const reach = place.moonId && positions[place.moonId] ? 0 : (map.activeMoonId ? 16 : 24);
        const anchor = place.moonId && positions[place.moonId] ? positions[place.moonId] : { x: cx, y: cy };
        px = anchor.x + (dx / length) * reach;
        py = anchor.y - (dy / length) * reach;
      }
    }
    positions[`place:${place.id}`] = { x: px, y: py };
    const current = place.name === map.hereLabel;
    ctx.fillStyle = current ? '#f0b429' : '#d5e7f2';
    ctx.beginPath();
    ctx.arc(px, py, current ? 3.2 : 2, 0, Math.PI * 2);
    ctx.fill();
    if (current) {
      ctx.fillStyle = current ? '#ffe7a3' : '#c5d7e6';
      ctx.font = '11px Segoe UI, sans-serif';
      ctx.textAlign = px >= cx ? 'left' : 'right';
      fillMapText(ctx, place.name, px + (px >= cx ? 7 : -7), py - 6);
      ctx.textAlign = 'left';
    }
  });

  const localStations = showNonPlanets ? (layout.stations || []).filter((station) => {
    if (map.activeMoonId) return station.moonId === map.activeMoonId || station.bodyId === map.activeMoonId || station.name === map.hereLabel;
    return station.bodyId === activeBody.id || station.name === map.hereLabel;
  }) : [];
  localStations.forEach((station) => {
    const anchor = station.moonId && positions[station.moonId] ? positions[station.moonId] : { x: cx, y: cy };
    const anchorBody = (layout.bodies || []).find((body) => body.id === (station.moonId || station.bodyId)) || planet;
    let px = anchor.x;
    let py = anchor.y;
    if (anchorBody) {
      const dx = station.x - anchorBody.x;
      const dy = station.y - anchorBody.y;
      const length = Math.hypot(dx, dy);
      if (length > 1) {
        const reach = station.moonId ? 16 : station.kind === 'terraformer' ? 28 : 38;
        px = anchor.x + (dx / length) * reach;
        py = anchor.y - (dy / length) * reach;
      }
    }
    positions[station.id] = { x: px, y: py };
    const current = stationForLocation(layout, { name: map.hereLabel }, map.hereLabel) === station;
    const selectedHere = view.selectedLocationId && locationForHitName(map, station.name)
      && locationForHitName(map, station.name).id === view.selectedLocationId;
    const contractHere = (view.contractPlaces || []).some((name) => String(name || '').toLowerCase() === String(station.name || '').toLowerCase());
    ctx.fillStyle = current ? '#f0b429' : station.kind === 'comm' || station.kind === 'terraformer' || station.kind === 'outpost' ? '#9eb6c6' : '#d7c48a';
    ctx.beginPath();
    ctx.arc(px, py, current ? 3.5 : station.kind === 'terraformer' || station.kind === 'outpost' ? 1.5 : 2.2, 0, Math.PI * 2);
    ctx.fill();
    if (current || selectedHere || contractHere || (Boolean(view.searching) && station.kind !== 'terraformer' && station.kind !== 'comm' && station.kind !== 'outpost')) {
      ctx.fillStyle = current || contractHere ? '#ffe7a3' : '#cbb98a';
      ctx.font = '11px Segoe UI, sans-serif';
      ctx.textAlign = px >= cx ? 'left' : 'right';
      fillMapText(ctx, station.name, px + (px >= cx ? 8 : -8), py + 3);
      ctx.textAlign = 'left';
    }
  });

  let marker = positions[map.activeMoonId] || positions[activeBody.id] || { x: cx, y: cy };
  const hereStation = stationForLocation(layout, { name: map.hereLabel }, map.hereLabel);
  const herePlace = placeForLocation(layout, map.hereLabel);
  if (hereStation && positions[hereStation.id]) marker = positions[hereStation.id];
  else if (herePlace && positions[`place:${herePlace.id}`]) marker = positions[`place:${herePlace.id}`];
  else if (map.playerPoint && map.playerPoint.kind === 'moon' && positions[map.playerPoint.moonId]) marker = positions[map.playerPoint.moonId];
  drawPlayerMarker(ctx, marker.x, marker.y, 'YOU');
}

function viewedStarMap(playerMap) {
  const playerSystem = playerMap && playerMap.systemId;
  const viewing = starSystemChoice === 'follow' ? (playerSystem || 'stanton') : starSystemChoice;
  if (playerMap && playerMap.known && playerMap.systemId === viewing && playerMap.path && playerMap.path.length) {
    return { ...playerMap, playerHere: true };
  }
  const overview = starCatalog.find((item) => item.systemId === viewing);
  return overview ? { ...overview, playerHere: false } : null;
}

function renderStarLocations(map, playerMap) {
  const list = $('star-locations');
  const hint = $('star-search-hint');
  const locations = map.locations || [];
  const filter = starLocationFilter.trim();
  const visible = starSearchMatches(map);
  const playerHere = Boolean(playerMap && playerMap.systemId === map.systemId);
  if (!filter) {
    $('star-location-count').textContent = '';
    if (hint) hint.textContent = 'Click a marker, or type a name to find locations. Matches are marked on the map.';
    list.innerHTML = '';
    list.classList.add('hidden');
    starLocationListKey = `${map.systemId}|idle`;
    return;
  }
  $('star-location-count').textContent = visible.length ? `(${visible.length})` : '(0)';
  if (hint) {
    hint.textContent = visible.length
      ? 'Pick a match to fill it in as the selected location. Magenta markers show every match.'
      : 'No locations match that search.';
  }
  list.classList.remove('hidden');
  const key = `${map.systemId}|${filter}|${locations.length}|${playerHere ? playerMap.activeLocationId : ''}|${visible.length}|${starSelectedLocationId}`;
  if (key === starLocationListKey && list.childElementCount) return;
  starLocationListKey = key;
  list.innerHTML = '';
  visible.forEach((location) => {
    const item = document.createElement('li');
    item.dataset.locationId = location.id;
    const classes = [];
    if (playerHere && (location.id === playerMap.activeLocationId || location.name === playerMap.hereLabel)) classes.push('active');
    if (location.id === starSelectedLocationId) classes.push('selected');
    if (classes.length) item.className = classes.join(' ');
    fillStarSearchItem(item, location);
    list.appendChild(item);
  });
}

function renderStarMap(playerMap) {
  lastStarPlayerMap = playerMap || null;
  const canvas = $('star-map');
  if (!canvas) return;
  const travelingNow = lastQuantum && (lastQuantum.state === 'ALIGNING' || lastQuantum.state === 'TRAVELING') && lastQuantum.destinationName;
  const playerLabel = travelingNow
    ? `Traveling to ${lastQuantum.destinationName}${lastQuantum.remainingDistanceM != null ? ` · ${(lastQuantum.remainingDistanceM / 1e9).toFixed(2)} Gm left` : ''}`
    : (playerMap && playerMap.path && playerMap.path.length
      ? playerMap.path.join('  ›  ')
      : 'Waiting for location telemetry.');
  $('star-player-location').textContent = playerLabel;

  const map = viewedStarMap(playerMap);
  const ctx = canvas.getContext('2d');
  const width = canvas.clientWidth || 0;
  const height = canvas.clientHeight || 0;
  if (width < 40 || height < 40) return;

  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);

  if (!map) {
    $('star-viewing').textContent = '—';
    $('star-here').textContent = '—';
    $('star-body').textContent = '—';
    $('star-where').textContent = '—';
    if ($('star-selected')) $('star-selected').textContent = 'None';
    $('star-path').textContent = 'Star map catalog is loading.';
    ctx.fillStyle = '#8ea0b8';
    ctx.font = '14px Segoe UI, sans-serif';
    ctx.fillText('Loading star map', 18, 28);
    return;
  }

  const playerHere = map.playerHere !== false;
  const activeBody = (map.bodies || []).find((body) => body.id === map.activeBodyId);
  $('star-viewing').textContent = map.systemName || '—';
  const traveling = playerHere && lastQuantum && (lastQuantum.state === 'ALIGNING' || lastQuantum.state === 'TRAVELING') && lastQuantum.destinationName;
  $('star-here').textContent = playerHere ? (traveling ? `Traveling to ${lastQuantum.destinationName}` : (map.hereLabel || '—')) : 'Not in this system';
  $('star-body').textContent = playerHere && activeBody ? activeBody.name : '—';
  $('star-where').textContent = playerHere
    ? (traveling ? `Quantum travel to ${lastQuantum.destinationName}` : whereLabel(map, activeBody))
    : `Viewing ${map.systemName}`;
  if ($('star-selected')) $('star-selected').textContent = selectedLocationLabel(map, starSelectedLocationId);
  const starMark = contractMarkText(map);
  if ($('star-contract-mark')) $('star-contract-mark').textContent = starMark.label;
  if ($('star-contract-note')) $('star-contract-note').classList.toggle('hidden', !starMark.note);
  $('star-path').textContent = playerHere
    ? map.path.join('  ›  ')
    : `${map.systemName} system. Your location stays marked only while you are in this system.`;
  renderQuantumReadout(lastQuantum);
  lastStarMap = map;
  applyMapSky(canvas, map.systemId);
  renderStarLocations(map, playerMap);

  const view = starMapViewOptions();
  if (playerHere) {
    const split = Math.max(360, width * 0.68);
    drawSystemPane(ctx, map, 0, 0, split, height, view);
    drawLocalPane(ctx, map, activeBody, split, 0, width - split, height, view);
  } else {
    drawSystemPane(ctx, map, 0, 0, width, height, view);
  }
}

function renderEconomy(economy) {
  if (!economy) return;
  $('eco-balance').textContent = fmtUec(economy.currentBalance);
  $('eco-net').textContent = fmtUec(economy.netProfit);
  $('eco-net').style.color = economy.netProfit < 0 ? '#ff5d6c' : '#3dd68c';
  if ($('eco-spent')) $('eco-spent').textContent = fmtUec(economy.spentTotal || 0);
  $('eco-rate').textContent = fmtRate(economy.auecPerHour);
  $('eco-elapsed').textContent = economy.clockPaused
    ? `${fmtDuration(economy.elapsedMs)} · paused`
    : fmtDuration(economy.elapsedMs);
  $('eco-contract').textContent = economy.activeContract ? economy.activeContract.title || 'Pending details' : 'None';
  $('eco-objective').textContent = economy.activeContract ? economy.activeContract.objective || '—' : '—';
  $('eco-accepted').textContent = economy.activeContract ? economy.activeContract.acceptedAt || '—' : '—';
  $('eco-contract-location').textContent = economy.activeContract ? economy.activeContract.objectiveLocation || 'Not named' : '—';
  if ($('eco-giver')) $('eco-giver').textContent = economy.activeContract ? economy.activeContract.giverName || '—' : '—';
  if ($('eco-objectives')) $('eco-objectives').textContent = economy.activeContract ? contractObjectives(economy.activeContract) : '—';
  if ($('eco-time-left')) $('eco-time-left').textContent = economy.activeContract ? contractTimeLeft(economy.activeContract) : '—';
  $('eco-contract-elapsed').textContent = economy.activeContract ? fmtDuration(economy.activeContract.elapsedMs) : '—';

  fillTable('contract-breakdown', economy.contractBreakdown || []);
  fillTable('location-breakdown', economy.locationBreakdown || []);

  const ledger = $('ledger');
  ledger.innerHTML = '';
  (economy.ledger || []).slice().reverse().slice(0, 40).forEach((entry) => {
    const li = document.createElement('li');
    const amount = entry.amount ? fmtUec(entry.amount) : entry.type;
    li.innerHTML = `<span>${new Date(entry.timestamp).toLocaleTimeString()} · ${entry.note || entry.type} · ${entry.contract || ''}${entry.location ? ` · ${entry.location}` : ''}</span><strong>${amount}</strong>`;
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

function ratioText(value) {
  if (value == null || Number.isNaN(value)) return '—';
  return value.toFixed(2);
}

function annunciatorStatusLabel(state) {
  const text = String(state || '');
  if (text.includes('MAJOR_FLASHING')) return 'Major warning (flashing)';
  if (text.includes('MAJOR_ON')) return 'Major warning';
  if (text.includes('MINOR_FLASHING')) return 'Minor warning (flashing)';
  if (text.includes('MINOR_ON')) return 'Minor warning';
  if (text.includes('OFF')) return 'Off';
  if (text.includes('NOMINAL')) return 'Nominal';
  return 'Unknown';
}

function setHealthEmpty(message) {
  $('health-empty').classList.remove('hidden');
  $('health-body').classList.add('hidden');
  $('health-empty-text').textContent = message;
}

function diagramShieldFaces(shields) {
  const faces = { front: null, back: null, left: null, right: null };
  if (!shields || !Array.isArray(shields.faces) || !shields.faces.length) return faces;
  const labels = Array.isArray(shields.faceLabels) ? shields.faceLabels : [];
  if (shields.faces.length === 1) {
    const bubble = Number(shields.faces[0]);
    faces.front = bubble;
    faces.back = bubble;
    faces.left = bubble;
    faces.right = bubble;
    return faces;
  }
  shields.faces.forEach((face, index) => {
    const label = String(labels[index] || '').toLowerCase();
    if (label === 'front' || (!label && index === 0)) faces.front = Number(face);
    else if (label === 'back' || (!label && index === 1)) faces.back = Number(face);
    else if (label === 'left' || (!label && index === 2)) faces.left = Number(face);
    else if (label === 'right' || (!label && index === 3)) faces.right = Number(face);
  });
  return faces;
}

function faceTone(percent) {
  if (percent == null || Number.isNaN(percent)) return 'missing';
  if (percent <= 25) return 'critical';
  if (percent <= 50) return 'low';
  return '';
}

function setDiagramFace(side, ratio) {
  const face = $(`diagram-face-${side}`);
  const pctEl = $(`diagram-${side}-pct`);
  const bar = $(`diagram-${side}-bar`);
  const arc = $(`diagram-arc-${side}`);
  const percent = ratio == null || Number.isNaN(ratio) ? null : Math.max(0, Math.min(100, ratio * 100));
  const tone = faceTone(percent);
  face.className = `ship-face ${side}${tone ? ` ${tone}` : ''}`;
  pctEl.textContent = pct(percent);
  bar.style.width = `${percent == null ? 0 : percent}%`;
  if (percent != null && percent <= 25) bar.style.background = '#ff5d6c';
  else if (percent != null && percent <= 50) bar.style.background = '#f0b429';
  else bar.style.background = '';
  if (arc) arc.setAttribute('class', `shield-arc${tone ? ` ${tone}` : ''}`);
}

function renderShipDiagram(snapshot) {
  const vehicle = snapshot && snapshot.vehicle ? snapshot.vehicle : {};
  $('diagram-ship-name').textContent = vehicle.name || '—';
  const faces = diagramShieldFaces(snapshot && snapshot.shields);
  setDiagramFace('front', faces.front);
  setDiagramFace('back', faces.back);
  setDiagramFace('left', faces.left);
  setDiagramFace('right', faces.right);
}

function flightGauges() {
  return window.FlightGauges || null;
}

function setMfdEmpty(message) {
  if (!$('mfd-empty') || !$('mfd-body') || !$('mfd-empty-text')) return;
  $('mfd-empty').classList.remove('hidden');
  $('mfd-body').classList.add('hidden');
  $('mfd-empty-text').textContent = message;
}

function svgNode(name, attrs) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', name);
  Object.keys(attrs || {}).forEach((key) => node.setAttribute(key, String(attrs[key])));
  return node;
}

function setPfdFma(id, text, active) {
  const el = $(id);
  if (!el) return;
  const missing = !text || text === '—';
  el.textContent = missing ? '—' : String(text).toUpperCase();
  el.classList.toggle('missing', missing);
  el.classList.toggle('active', Boolean(active) && !missing);
}

const pfdTrend = { speed: null, altitude: null };

function renderMovingTape(kind, value, missing) {
  const gauges = flightGauges();
  const tape = $(kind === 'speed' ? 'mfd-speed-tape' : 'mfd-altitude-tape');
  const strip = $(kind === 'speed' ? 'mfd-speed-strip' : 'mfd-altitude-strip');
  const windowEl = strip && strip.parentElement;
  if (!gauges || !tape || !strip || !windowEl) return null;
  tape.classList.toggle('missing', Boolean(missing));
  strip.innerHTML = '';
  if (missing || value == null) {
    strip.style.transform = 'translateY(0)';
    renderTrend(kind, null, true, 0, 1);
    return null;
  }
  const tapeHeight = windowEl.clientHeight || 430;
  const metrics = gauges.tapeMetrics(kind, value);
  const pxPerUnit = tapeHeight / metrics.window;
  const half = metrics.window * 0.85;
  let start = Math.floor((value - half) / metrics.minor) * metrics.minor;
  const end = Math.ceil((value + half) / metrics.minor) * metrics.minor;
  if (kind === 'speed' && value >= 0) start = Math.max(0, start);
  strip.style.height = `${Math.max(tapeHeight, (end - start) * pxPerUnit)}px`;
  for (let tickValue = start; tickValue <= end + metrics.minor / 2; tickValue += metrics.minor) {
    const major = Math.abs(tickValue / metrics.major - Math.round(tickValue / metrics.major)) < 1e-6;
    const tick = document.createElement('div');
    tick.className = major ? 'pfd-tick major' : 'pfd-tick';
    tick.style.top = `${(end - tickValue) * pxPerUnit}px`;
    const yInWindow = tapeHeight / 2 - (tickValue - value) * pxPerUnit;
    if (major && yInWindow >= 18 && yInWindow <= tapeHeight - 18) {
      const label = document.createElement('span');
      label.textContent = gauges.tapeLabel(kind, tickValue);
      tick.appendChild(label);
    }
    strip.appendChild(tick);
  }
  const valueFromTop = (end - value) * pxPerUnit;
  strip.style.transform = `translateY(${tapeHeight / 2 - valueFromTop}px)`;
  renderTrend(kind, value, false, tapeHeight, pxPerUnit);
  return { tapeHeight, pxPerUnit, metrics };
}

function renderTrend(kind, value, missing, tapeHeight, pxPerUnit) {
  const gauges = flightGauges();
  const el = $(kind === 'speed' ? 'mfd-speed-trend' : 'mfd-altitude-trend');
  if (!el || !gauges) return;
  const now = Date.now();
  const prev = pfdTrend[kind];
  if (missing || value == null || !prev || now - prev.at > 2500 || now - prev.at < 40) {
    el.style.opacity = '0';
    if (!missing && value != null) pfdTrend[kind] = { value, at: now };
    return;
  }
  const px = gauges.trendPixels(prev.value, value, (now - prev.at) / 1000, pxPerUnit, 6);
  pfdTrend[kind] = { value, at: now };
  const mag = Math.min(tapeHeight / 2 - 10, Math.abs(px));
  if (mag < 4) {
    el.style.opacity = '0';
    return;
  }
  el.style.opacity = '1';
  el.style.height = `${mag}px`;
  el.style.top = px >= 0 ? `calc(50% - ${mag}px)` : '50%';
}

function renderVsiScale(value, missing, display) {
  const gauges = flightGauges();
  const scaleEl = $('mfd-vsi-scale');
  const pointer = $('mfd-climb-pointer');
  const vsi = $('mfd-vsi');
  if (!gauges || !scaleEl || !pointer || !vsi) return;
  vsi.classList.toggle('missing', Boolean(missing));
  const scale = gauges.climbScale(missing ? 20 : value);
  scaleEl.innerHTML = '';
  const marks = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1];
  const vsiTop = (ratio) => 50 - ratio * 42;
  marks.forEach((ratio) => {
    const tick = document.createElement('div');
    tick.className = ratio === 0 || Math.abs(ratio) === 1 || Math.abs(ratio) === 0.5 ? 'pfd-vsi-tick major' : 'pfd-vsi-tick';
    tick.style.top = `${vsiTop(ratio)}%`;
    if (Math.abs(ratio) === 0.5 || Math.abs(ratio) === 1) {
      const label = document.createElement('span');
      label.textContent = String(Math.round(Math.abs(ratio) * scale));
      tick.appendChild(label);
    }
    scaleEl.appendChild(tick);
  });
  const zero = vsi.querySelector('.pfd-vsi-zero');
  if (zero) zero.style.top = '50%';
  const ratio = missing || value == null ? 0 : Math.max(-1, Math.min(1, value / scale));
  pointer.style.top = `${vsiTop(ratio)}%`;
  pointer.style.opacity = missing ? '0.35' : '1';
  if ($('mfd-climb-value')) $('mfd-climb-value').textContent = display || '---';
}

function renderHeadingArc(heading, missing) {
  const gauges = flightGauges();
  const svg = $('mfd-hsi');
  const box = document.querySelector('.pfd-hdg-box');
  if (!svg || !gauges) return;
  if (box) box.classList.toggle('missing', Boolean(missing));
  svg.innerHTML = '';
  const cx = 210;
  const cy = 222;
  const radius = 176;
  svg.appendChild(svgNode('circle', {
    cx, cy, r: radius,
    fill: '#080a0d',
    stroke: missing ? '#5c6570' : '#d7dee8',
    'stroke-width': 2,
  }));
  const current = missing || heading == null ? 0 : heading;
  const card = svgNode('g', {
    transform: `rotate(${missing ? 0 : -current} ${cx} ${cy})`,
  });
  gauges.headingMarks(0).forEach((mark) => {
    const rad = (mark.heading * Math.PI) / 180;
    const inner = mark.major ? radius - 18 : radius - 9;
    card.appendChild(svgNode('line', {
      x1: cx + Math.sin(rad) * radius,
      y1: cy - Math.cos(rad) * radius,
      x2: cx + Math.sin(rad) * inner,
      y2: cy - Math.cos(rad) * inner,
      stroke: missing ? '#5c6570' : '#f4f7fb',
      'stroke-width': mark.major ? 2.2 : 1.2,
    }));
    if (mark.label) {
      const cardinal = mark.label === 'N' || mark.label === 'E' || mark.label === 'S' || mark.label === 'W';
      const lx = cx + Math.sin(rad) * (radius - 42);
      const ly = cy - Math.cos(rad) * (radius - 42);
      const label = svgNode('g', {
        transform: `rotate(${missing ? 0 : current} ${lx} ${ly})`,
      });
      const text = svgNode('text', {
        x: lx,
        y: ly + 6,
        fill: missing ? '#5c6570' : (cardinal ? '#3ec7ff' : '#f4f7fb'),
        'font-size': cardinal ? 22 : 18,
        'font-weight': 700,
        'text-anchor': 'middle',
        'font-family': 'B612, Liberation Sans, sans-serif',
      });
      text.textContent = mark.label;
      label.appendChild(text);
      card.appendChild(label);
    }
  });
  svg.appendChild(card);
  svg.appendChild(svgNode('polygon', {
    points: `${cx},${cy - radius - 2} ${cx - 10},${cy - radius - 18} ${cx + 10},${cy - radius - 18}`,
    fill: missing ? '#5c6570' : '#f4f7fb',
  }));
  svg.appendChild(svgNode('line', {
    x1: cx,
    y1: cy - radius + 2,
    x2: cx,
    y2: cy - radius + 16,
    stroke: missing ? '#5c6570' : '#ff4dff',
    'stroke-width': 3,
  }));
  svg.appendChild(svgNode('path', {
    d: `M ${cx} ${cy - 28} L ${cx + 5} ${cy - 8} L ${cx + 40} ${cy - 2} L ${cx + 40} ${cy + 5} L ${cx + 7} ${cy + 8} L ${cx + 9} ${cy + 24} L ${cx + 18} ${cy + 28} L ${cx} ${cy + 26} L ${cx - 18} ${cy + 28} L ${cx - 9} ${cy + 24} L ${cx - 7} ${cy + 8} L ${cx - 40} ${cy + 5} L ${cx - 40} ${cy - 2} L ${cx - 5} ${cy - 8} Z`,
    fill: missing ? '#5c6570' : '#f4f7fb',
    stroke: '#050607',
    'stroke-width': 1.5,
  }));
}

function renderShipMfd(snapshot, connection) {
  if (!$('mfd-empty') || !$('mfd-body')) return;
  const connected = connection && connection.state === 'connected';
  if (!connected) {
    setMfdEmpty('Disconnected. Connect to Game Telemetry, or turn on Demo simulator, to see flight gauges.');
    return;
  }
  if (!snapshot || !snapshot.vehiclePresent) {
    setMfdEmpty('Connected, but no vehicle telemetry yet. Sit in a ship to see flight gauges.');
    return;
  }

  $('mfd-empty').classList.add('hidden');
  $('mfd-body').classList.remove('hidden');

  const vehicle = snapshot.vehicle || {};
  if ($('mfd-ship')) $('mfd-ship').textContent = vehicle.name || '—';
  const gauges = flightGauges();
  if (!gauges) return;

  const speed = gauges.speedBox(vehicle);
  const altitude = gauges.altitudeBox(vehicle);
  const climb = gauges.climbBox(vehicle);
  const heading = gauges.headingBox(vehicle);

  if ($('mfd-speed-value')) $('mfd-speed-value').textContent = speed.display;
  if ($('mfd-speed-unit')) $('mfd-speed-unit').textContent = speed.unit;
  if ($('mfd-altitude-value')) $('mfd-altitude-value').textContent = altitude.display;
  if ($('mfd-altitude-unit')) $('mfd-altitude-unit').textContent = altitude.unit;
  if ($('mfd-heading-value')) $('mfd-heading-value').textContent = heading.display;

  renderMovingTape('speed', speed.value, speed.missing);
  renderMovingTape('altitude', altitude.value, altitude.missing);
  renderVsiScale(climb.value, climb.missing, climb.display);
  renderHeadingArc(heading.value, heading.missing);

  const mode = masterModeLabel(vehicle);
  setPfdFma('mfd-mode', mode, mode !== '—');
  const gear = gearLabel(vehicle);
  setPfdFma('mfd-gear', gear === '—' ? '—' : `GEAR ${gear.replace(' · landed', '')}`, gear !== '—');
  const boost = boostLabel(vehicle);
  setPfdFma('mfd-boost', boost === '—' ? '—' : `BOOST ${boost}`, Boolean(vehicle.boost && vehicle.boost.engaged));
  if (vehicle.landed == null) setPfdFma('mfd-landed', '—', false);
  else setPfdFma('mfd-landed', vehicle.landed ? 'LANDED' : 'IN FLIGHT', !vehicle.landed);

  setPfdBar('mfd-hfuel', 'mfd-hfuel-bar', vehicle.hydrogenFuel != null ? vehicle.hydrogenFuel * 100 : null);
  setPfdBar('mfd-qfuel', 'mfd-qfuel-bar', vehicle.quantumFuel != null ? vehicle.quantumFuel * 100 : null);
  setPfdBar('mfd-shields', 'mfd-shields-bar', snapshot.shields && snapshot.shields.percent != null ? snapshot.shields.percent : null);
  setPfdBar('mfd-hull', 'mfd-hull-bar', vehicle.health != null ? vehicle.health * 100 : null);
  if ($('mfd-radar')) $('mfd-radar').textContent = vehicle.radarAltitude != null ? meters(vehicle.radarAltitude) : '—';
  if ($('mfd-location')) {
    $('mfd-location').textContent = snapshot.location && snapshot.location.label ? snapshot.location.label : '—';
  }
}

function setPfdBar(valueId, barId, percent) {
  if ($(valueId)) $(valueId).textContent = percent == null || Number.isNaN(percent) ? '—' : pct(percent);
  const bar = $(barId);
  if (!bar) return;
  const clamped = percent == null || Number.isNaN(percent) ? 0 : Math.max(0, Math.min(100, percent));
  bar.style.height = `${clamped}%`;
  if (percent != null && percent <= 25) bar.style.background = '#ff5d6c';
  else if (percent != null && percent <= 50) bar.style.background = '#f0b429';
  else bar.style.background = '';
}

function renderShipHealth(snapshot, connection) {
  const connected = connection && connection.state === 'connected';
  if (!connected) {
    setHealthEmpty('Disconnected. Connect to Game Telemetry, or turn on Demo simulator, to see shields, hull, and system status.');
    return;
  }
  if (!snapshot || !snapshot.vehiclePresent) {
    setHealthEmpty('Connected, but no vehicle telemetry yet. Sit in a ship to see shields, hull, and system status.');
    return;
  }

  $('health-empty').classList.add('hidden');
  $('health-body').classList.remove('hidden');

  const vehicle = snapshot.vehicle || {};
  $('health-ship').textContent = vehicle.name || '—';
  renderShipDiagram(snapshot);

  const shieldPct = snapshot.shields ? snapshot.shields.percent : null;
  $('health-shields-kpi').textContent = pct(shieldPct);
  $('health-shield-pct').textContent = pct(shieldPct);
  setBar('health-shield-bar', shieldPct);
  const facesRoot = $('health-faces');
  facesRoot.innerHTML = '';
  if (snapshot.shields && Array.isArray(snapshot.shields.faces) && snapshot.shields.faces.length) {
    const labels = snapshot.shields.faceLabels || [];
    snapshot.shields.faces.forEach((face, index) => {
      const row = document.createElement('div');
      row.className = 'health-face';
      const name = document.createElement('span');
      name.textContent = labels[index] || `Face ${index + 1}`;
      const meter = document.createElement('div');
      meter.className = 'meter';
      const fill = document.createElement('div');
      fill.className = 'meter-fill shields';
      const facePct = Math.max(0, Math.min(100, (face || 0) * 100));
      fill.style.width = `${facePct}%`;
      if (facePct <= 25) fill.style.background = '#ff5d6c';
      else if (facePct <= 50) fill.style.background = '#f0b429';
      meter.appendChild(fill);
      const value = document.createElement('em');
      value.textContent = pct(facePct);
      row.appendChild(name);
      row.appendChild(meter);
      row.appendChild(value);
      facesRoot.appendChild(row);
    });
  } else {
    const empty = document.createElement('p');
    empty.className = 'muted';
    empty.textContent = snapshot.shields
      ? 'This vehicle reported an overall shield level with no per-face values.'
      : 'Shield telemetry is not in this vehicle frame.';
    facesRoot.appendChild(empty);
  }

  const hull = vehicle.health;
  const hullPct = hull == null ? null : hull * 100;
  const damagePct = hull == null ? null : (1 - hull) * 100;
  $('health-hull-kpi').textContent = pct(hullPct);
  $('health-hull-damage-kpi').textContent = pct(damagePct);
  $('health-hull-pct').textContent = pct(hullPct);
  setBar('health-hull-bar', hullPct);
  $('health-hull-ratio').textContent = hull == null
    ? 'Not in this telemetry frame'
    : `${ratioText(hull)} of 1.00`;
  $('health-hull-damage').textContent = hull == null
    ? 'Not in this telemetry frame'
    : `${pct(damagePct)} from undamaged`;

  const powerRoot = $('health-power');
  powerRoot.innerHTML = '';
  const groups = snapshot.power && Array.isArray(snapshot.power.groups) ? snapshot.power.groups : [];
  $('health-power-empty').classList.toggle('hidden', groups.length > 0);
  groups.forEach((group) => {
    const row = document.createElement('div');
    row.className = `health-row ${group.powered ? 'on' : 'off'}`;
    row.innerHTML = `<span>${group.label}</span><strong>${group.powered ? 'On' : 'Off'}</strong>`;
    powerRoot.appendChild(row);
  });
  const poweredCount = groups.filter((group) => group.powered).length;
  $('health-power-kpi').textContent = groups.length ? `${poweredCount} / ${groups.length}` : '—';

  const annRoot = $('health-annunciators');
  annRoot.innerHTML = '';
  const annunciators = snapshot.annunciators && Object.keys(snapshot.annunciators).length
    ? snapshot.annunciators
    : null;
  $('health-ann-empty').classList.toggle('hidden', Boolean(annunciators));
  if (annunciators) {
    Object.keys(ANN_FULL_LABELS).forEach((key) => {
      const value = annunciators[key] || '';
      const row = document.createElement('div');
      row.className = 'health-row';
      if (String(value).includes('MAJOR')) row.classList.add('major');
      else if (String(value).includes('MINOR')) row.classList.add('warn');
      else if (String(value).includes('OFF')) row.classList.add('off');
      else row.classList.add('on');
      row.innerHTML = `<span>${ANN_FULL_LABELS[key]}</span><strong>${annunciatorStatusLabel(value)}</strong>`;
      annRoot.appendChild(row);
    });
  }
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

function fillVoicePicker() {
  const select = $('voice-picker');
  if (!select || !window.speechSynthesis) return;
  const current = (state && state.settings && state.settings.voiceName) || select.value || '';
  const voices = AlphaAudio.voices();
  const key = voices.map((voice) => voice.name).join('|');
  if (select.dataset.voiceKey === key && select.value === current) return;
  select.dataset.voiceKey = key;
  select.innerHTML = '<option value="">System default</option>';
  voices.forEach((voice) => {
    const option = document.createElement('option');
    option.value = voice.name;
    option.textContent = voice.name;
    select.appendChild(option);
  });
  if (document.activeElement !== select) select.value = current;
}

function renderFlightView(snapshot, callouts) {
  if (!$('flight-view')) return;
  const vehicle = snapshot && snapshot.vehicle ? snapshot.vehicle : null;
  const shields = snapshot && snapshot.shields ? snapshot.shields : null;
  $('flight-shields').textContent = shields ? pct(shields.percent) : '—';
  $('flight-weak-face').textContent = weakFaceLabel(shields);
  $('flight-hull').textContent = vehicle && vehicle.health != null ? pct(vehicle.health * 100) : '—';
  $('flight-hydrogen').textContent = vehicle && vehicle.hydrogenFuel != null ? fuelPct(vehicle.hydrogenFuel) : '—';
  $('flight-qfuel').textContent = vehicle && vehicle.quantumFuel != null ? fuelPct(vehicle.quantumFuel) : '—';
  const quantum = vehicle && vehicle.quantumTravel ? vehicle.quantumTravel : null;
  $('flight-eta').textContent = quantum && quantum.etaSeconds != null ? `${Math.max(0, Math.round(quantum.etaSeconds))} s` : '—';
  $('flight-oxygen').textContent = snapshot && snapshot.vitals ? pct(snapshot.vitals.oxygenPct) : '—';
  $('flight-location').textContent = snapshot && snapshot.location ? snapshot.location.label || '—' : '—';
  $('flight-crime').textContent = snapshot && snapshot.crimeStat != null ? String(snapshot.crimeStat) : '0';
  $('flight-warning').textContent = currentWarningText(snapshot, callouts);
  if ($('flight-on-top') && state && document.activeElement !== $('flight-on-top')) {
    $('flight-on-top').checked = state.settings.flightViewOnTop !== false;
  }
}

function render(next) {
  state = next;
  const status = state.connection || { state: 'disconnected', message: '' };
  if ($('status-dot')) $('status-dot').className = `dot ${status.state || 'disconnected'}`;
  if ($('status-label')) $('status-label').textContent = (status.state || 'disconnected').replace(/^\w/, (c) => c.toUpperCase());
  if ($('status-detail')) {
    $('status-detail').textContent = status.message
      || 'Disconnected. The passphrase is copied from Options > Comms, FOIP, VR & Head Tracking.';
  }
  const connected = status.state === 'connected';
  if ($('connect-card')) $('connect-card').classList.toggle('hidden', connected);
  setIfIdle('demo-toggle', Boolean(state.settings.demoMode), 'checked');
  setIfIdle('master-volume', Math.round((state.settings.masterVolume || 0) * 100));
  setIfIdle('tts-enabled', Boolean(state.settings.ttsEnabled), 'checked');
  setIfIdle('chime-enabled', Boolean(state.settings.chimeEnabled), 'checked');
  setIfIdle('set-host', state.settings.host || '127.0.0.1');
  setIfIdle('set-port', state.settings.port || 2942);
  setIfIdle('set-pass', state.settings.passphrase || '');
  setIfIdle('front-pass', state.settings.passphrase || '');
  setIfIdle('set-reconnect', Boolean(state.settings.autoReconnect), 'checked');
  setIfIdle('set-auto-check', state.settings.autoCheckUpdates !== false, 'checked');
  setIfIdle('set-auto-download', state.settings.autoDownloadUpdates !== false, 'checked');
  setIfIdle('set-github-token', state.settings.githubToken || '');
  fillVoicePicker();
  if ($('data-dir')) $('data-dir').textContent = state.dataDir ? `Local data: ${state.dataDir}` : '';
  const companion = state.companion || {};
  setIfIdle('companion-toggle', Boolean(companion.enabled), 'checked');
  if ($('companion-code')) $('companion-code').textContent = companion.enabled ? (companion.pairingCode || '—') : 'Off';
  if ($('companion-urls')) {
    const urls = companion.enabled ? (companion.urls || []) : [];
    $('companion-urls').textContent = urls.length ? urls.join('  ') : (companion.enabled ? (companion.localUrl || 'No LAN address found') : '—');
  }
  if ($('companion-paired')) $('companion-paired').textContent = String(companion.pairedCount || 0);
  if ($('app-version')) $('app-version').textContent = `Star Citizen Alpha 5.0 companion · ${state.version || ''}`.trim();
  if (!rulesBuilt && $('alert-rules')) renderRules();
  if (!FLIGHT_VIEW) {
    renderCockpit(state.snapshot);
    renderShipHealth(state.snapshot, state.connection);
    renderShipMfd(state.snapshot, state.connection);
    renderEconomy(state.economy);
    renderCalloutLog(state.callouts);
    renderHistory(state.history);
    renderUpdate(state.update);
  }
  renderFlightView(state.snapshot, state.callouts);
}

function renderUpdate(update) {
  const info = update || {};
  $('update-current').textContent = info.currentVersion || (state && state.version) || '—';
  $('update-repo').textContent = info.repo || 'nevhub/alpha-board';
  $('update-status').textContent = info.message || 'Not checked yet';
  const banner = $('update-banner');
  const dismissed = info.state === 'error'
    ? updateDismissed === 'error'
    : Boolean(info.latestVersion) && info.latestVersion === updateDismissed;
  const show = ['available', 'downloading', 'ready', 'installing', 'error'].includes(info.state) && !dismissed;
  banner.classList.toggle('hidden', !show);
  if (!show) return;
  $('update-title').textContent = info.state === 'error'
    ? 'Update check'
    : info.state === 'ready'
      ? `Alpha Board ${info.latestVersion} is ready`
      : info.state === 'downloading'
        ? `Downloading Alpha Board ${info.latestVersion}`
        : `Alpha Board ${info.latestVersion} is available`;
  $('update-detail').textContent = info.message || '';
  const sourceRun = /running from source/i.test(info.message || '');
  $('update-download').hidden = info.state !== 'available';
  $('update-install').hidden = info.state !== 'ready' || sourceRun;
  $('update-folder').hidden = info.state !== 'ready';
}

async function savePartial(partial) {
  const next = await window.alphaBoard.updateSettings(partial);
  render(next);
}

function harvestHaystack(item) {
  if (!item) return '';
  const locationBits = (item.locations || []).flatMap((location) => [
    location.system,
    location.systemName,
    location.place,
    location.detail,
  ]);
  return [
    item.name,
    item.kind,
    item.where,
    ...(item.aliases || []),
    ...(item.systems || []),
    ...locationBits,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function filteredHarvestables() {
  const needle = harvestFilter.trim().toLowerCase();
  return harvestCatalog.filter((item) => {
    if (harvestSystemChoice !== 'all' && !(item.systems || []).includes(harvestSystemChoice)) return false;
    if (!needle) return true;
    return harvestHaystack(item).includes(needle);
  });
}

function renderHarvestables() {
  const rows = $('harvest-rows');
  const empty = $('harvest-empty');
  const count = $('harvest-count');
  if (!rows) return;
  const items = filteredHarvestables();
  rows.innerHTML = '';
  items.forEach((item) => {
    const tr = document.createElement('tr');
    const name = document.createElement('td');
    name.textContent = item.name;
    const kind = document.createElement('td');
    kind.textContent = item.kind || '—';
    const systems = document.createElement('td');
    systems.textContent = (item.locations || [])
      .map((location) => location.systemName)
      .filter((value, index, all) => all.indexOf(value) === index)
      .join(', ') || '—';
    const where = document.createElement('td');
    where.textContent = item.where || '—';
    tr.append(name, kind, systems, where);
    rows.appendChild(tr);
  });
  if (empty) empty.classList.toggle('hidden', items.length > 0);
  if (count) {
    count.textContent = `${items.length} of ${harvestCatalog.length}`;
  }
}

function bind() {
  document.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((el) => el.classList.remove('active'));
      document.querySelectorAll('.panel').forEach((el) => el.classList.remove('active'));
      tab.classList.add('active');
      $(`tab-${tab.dataset.tab}`).classList.add('active');
      const main = document.querySelector('main');
      if (main) main.scrollTop = 0;
      if (tab.dataset.tab === 'starmap') renderStarMap(lastStarPlayerMap);
      if (tab.dataset.tab === 'cockpit' && lastMap) renderSystemMap(lastMap);
      if (tab.dataset.tab === 'harvestables') renderHarvestables();
    });
  });

  document.querySelectorAll('#star-systems .star-system').forEach((button) => {
    button.addEventListener('click', () => {
      starSystemChoice = button.dataset.system || 'follow';
      document.querySelectorAll('#star-systems .star-system').forEach((el) => el.classList.toggle('active', el === button));
      clearStarSearch(true);
      renderStarMap(lastStarPlayerMap);
    });
  });

  $('star-location-filter').addEventListener('input', (event) => {
    starLocationFilter = event.target.value || '';
    starSelectedLocationId = '';
    starLocationListKey = '';
    if (!starLocationFilter.trim()) resetMapCamera('star');
    renderStarMap(lastStarPlayerMap);
  });

  $('star-locations').addEventListener('click', (event) => {
    const item = event.target.closest('li[data-location-id]');
    if (!item || !lastStarMap) return;
    const location = (lastStarMap.locations || []).find((entry) => entry.id === item.dataset.locationId);
    if (!location) return;
    starSelectedLocationId = location.id;
    starLocationFilter = locationDisplayName(location);
    fillSearchWithLocation('star-location-filter', location);
    starLocationListKey = '';
    focusStarLocation(lastStarMap, location);
    renderStarMap(lastStarPlayerMap);
  });

  $('star-zoom-in').addEventListener('click', () => {
    const canvas = $('star-map');
    const pane = starSystemPaneBounds(canvas);
    zoomMapCamera('star', 1.25, pane.left + pane.width / 2, pane.top + pane.height * 0.54, pane);
    renderStarMap(lastStarPlayerMap);
  });
  $('star-zoom-out').addEventListener('click', () => {
    const canvas = $('star-map');
    const pane = starSystemPaneBounds(canvas);
    zoomMapCamera('star', 0.8, pane.left + pane.width / 2, pane.top + pane.height * 0.54, pane);
    renderStarMap(lastStarPlayerMap);
  });
  $('star-zoom-reset').addEventListener('click', () => {
    resetMapCamera('star');
    starSelectedLocationId = '';
    starLocationListKey = '';
    renderStarMap(lastStarPlayerMap);
  });
  $('star-show-non-planets').addEventListener('change', (event) => {
    starShowNonPlanets = Boolean(event.target.checked);
    renderStarMap(lastStarPlayerMap);
  });

  $('system-zoom-in').addEventListener('click', () => {
    const canvas = $('system-map');
    const pane = cockpitSystemPaneBounds(canvas);
    zoomMapCamera('system', 1.25, pane.left + pane.width / 2, pane.top + pane.height * 0.54, pane);
    if (lastMap) renderSystemMap(lastMap);
  });
  $('system-zoom-out').addEventListener('click', () => {
    const canvas = $('system-map');
    const pane = cockpitSystemPaneBounds(canvas);
    zoomMapCamera('system', 0.8, pane.left + pane.width / 2, pane.top + pane.height * 0.54, pane);
    if (lastMap) renderSystemMap(lastMap);
  });
  $('system-zoom-reset').addEventListener('click', () => {
    resetMapCamera('system');
    locationSelectedId = '';
    locationListKey = '';
    if (lastMap) renderSystemMap(lastMap);
  });
  $('system-show-non-planets').addEventListener('change', (event) => {
    systemShowNonPlanets = Boolean(event.target.checked);
    if (lastMap) renderSystemMap(lastMap);
  });

  bindMapInteractions('star', 'star-map', () => renderStarMap(lastStarPlayerMap), starSystemPaneBounds);
  bindMapInteractions('system', 'system-map', () => { if (lastMap) renderSystemMap(lastMap); }, cockpitSystemPaneBounds);

  window.addEventListener('resize', () => {
    if ($('tab-starmap').classList.contains('active')) renderStarMap(lastStarPlayerMap);
    if ($('tab-cockpit').classList.contains('active') && lastMap) renderSystemMap(lastMap);
  });

  async function connectFromUi(passphrase) {
    const next = await window.alphaBoard.connect({
      host: ($('set-host') && $('set-host').value.trim()) || (state && state.settings.host) || '127.0.0.1',
      port: Number(($('set-port') && $('set-port').value) || (state && state.settings.port) || 2942) || 2942,
      passphrase,
      autoReconnect: $('set-reconnect') ? $('set-reconnect').checked : true,
      autoCheckUpdates: $('set-auto-check') ? $('set-auto-check').checked : true,
      autoDownloadUpdates: $('set-auto-download') ? $('set-auto-download').checked : true,
    });
    render(next);
  }

  $('connect-btn').addEventListener('click', async () => {
    const passphrase = ($('front-pass') && $('front-pass').value) || ($('set-pass') && $('set-pass').value) || '';
    await connectFromUi(passphrase);
  });
  if ($('front-connect-btn')) {
    $('front-connect-btn').addEventListener('click', async () => {
      await connectFromUi(($('front-pass') && $('front-pass').value) || '');
    });
  }
  if ($('front-pass')) {
    $('front-pass').addEventListener('change', async () => {
      const passphrase = $('front-pass').value;
      await savePartial({ passphrase });
      const connected = state && state.connection && state.connection.state === 'connected';
      if (!connected && String(passphrase || '').trim()) await connectFromUi(passphrase);
    });
  }
  if ($('flight-view-btn')) {
    $('flight-view-btn').addEventListener('click', async () => render(await window.alphaBoard.openFlightView()));
  }
  if ($('flight-on-top')) {
    $('flight-on-top').addEventListener('change', async (event) => {
      render(await window.alphaBoard.setFlightViewOnTop(event.target.checked));
    });
  }
  $('disconnect-btn').addEventListener('click', async () => render(await window.alphaBoard.disconnect()));
  $('demo-toggle').addEventListener('change', async (event) => {
    render(await window.alphaBoard.setDemo(event.target.checked));
  });
  if ($('companion-toggle')) {
    $('companion-toggle').addEventListener('change', async (event) => {
      render(await window.alphaBoard.setCompanion(event.target.checked));
    });
  }
  if ($('companion-rotate')) {
    $('companion-rotate').addEventListener('click', async () => render(await window.alphaBoard.rotateCompanionCode()));
  }
  if ($('companion-revoke')) {
    $('companion-revoke').addEventListener('click', async () => render(await window.alphaBoard.revokeCompanionTablets()));
  }
  $('save-settings').addEventListener('click', async () => {
    const passphrase = ($('set-pass') && $('set-pass').value) || ($('front-pass') && $('front-pass').value) || '';
    await savePartial({
      host: $('set-host').value.trim() || '127.0.0.1',
      port: Number($('set-port').value) || 2942,
      passphrase,
      autoReconnect: $('set-reconnect').checked,
      autoCheckUpdates: $('set-auto-check').checked,
      autoDownloadUpdates: $('set-auto-download').checked,
      githubToken: $('set-github-token').value.trim(),
    });
    const connected = state && state.connection && state.connection.state === 'connected';
    if (!connected && String(passphrase || '').trim()) await connectFromUi(passphrase);
  });
  $('set-auto-check').addEventListener('change', () => savePartial({ autoCheckUpdates: $('set-auto-check').checked }));
  $('set-auto-download').addEventListener('change', () => savePartial({ autoDownloadUpdates: $('set-auto-download').checked }));
  $('check-update').addEventListener('click', async () => {
    updateDismissed = '';
    const token = $('set-github-token').value.trim();
    if (token) await savePartial({ githubToken: token });
    render(await window.alphaBoard.checkUpdate());
  });
  $('clear-github-token').addEventListener('click', async () => {
    $('set-github-token').value = '';
    await savePartial({ githubToken: '' });
  });
  $('update-download').addEventListener('click', async () => render(await window.alphaBoard.downloadUpdate()));
  $('update-install').addEventListener('click', async () => {
    const result = await window.alphaBoard.installUpdate();
    if (result && result.state) render(result.state);
  });
  $('update-folder').addEventListener('click', () => window.alphaBoard.openUpdateFolder());
  $('update-later').addEventListener('click', () => {
    const info = state && state.update ? state.update : {};
    updateDismissed = info.state === 'error' ? 'error' : (info.latestVersion || 'error');
    $('update-banner').classList.add('hidden');
  });
  $('master-volume').addEventListener('change', () => savePartial({ masterVolume: Number($('master-volume').value) / 100 }));
  $('tts-enabled').addEventListener('change', () => savePartial({ ttsEnabled: $('tts-enabled').checked }));
  $('chime-enabled').addEventListener('change', () => savePartial({ chimeEnabled: $('chime-enabled').checked }));
  if ($('voice-picker')) {
    $('voice-picker').addEventListener('change', () => savePartial({ voiceName: $('voice-picker').value }));
  }
  if (window.speechSynthesis) {
    window.speechSynthesis.addEventListener('voiceschanged', fillVoicePicker);
  }
  $('test-voice').addEventListener('click', async () => {
    const preview = await window.alphaBoard.testVoice();
    playCallouts([preview]);
  });
  $('test-chime').addEventListener('click', async () => {
    const preview = await window.alphaBoard.testChime();
    playCallouts([preview]);
  });
  $('alert-rules').addEventListener('input', (event) => {
    const input = event.target;
    if (!input || !input.dataset || !input.dataset.rule) return;
    if (input.dataset.field === 'threshold') {
      const label = document.querySelector(`[data-threshold-value="${input.dataset.rule}"]`);
      if (label) label.textContent = `${input.value}${input.dataset.unit || ''}`;
    }
    if (input.dataset.field === 'cooldownMs') {
      const label = document.querySelector(`[data-cooldown-value="${input.dataset.rule}"]`);
      if (label) label.textContent = `${input.value}s`;
    }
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
  $('map-location-filter').addEventListener('input', (event) => {
    locationFilter = event.target.value || '';
    locationSelectedId = '';
    locationListKey = '';
    if (!locationFilter.trim()) resetMapCamera('system');
    if (lastMap) renderSystemMap(lastMap);
  });

  document.querySelectorAll('[data-harvest-system]').forEach((button) => {
    button.addEventListener('click', () => {
      harvestSystemChoice = button.dataset.harvestSystem || 'all';
      document.querySelectorAll('[data-harvest-system]').forEach((el) => el.classList.toggle('active', el === button));
      renderHarvestables();
    });
  });
  if ($('harvest-filter')) {
    $('harvest-filter').addEventListener('input', (event) => {
      harvestFilter = event.target.value || '';
      renderHarvestables();
    });
  }

  $('map-locations').addEventListener('click', (event) => {
    const item = event.target.closest('li[data-location-id]');
    if (!item || !lastMap) return;
    const location = (lastMap.locations || []).find((entry) => entry.id === item.dataset.locationId);
    if (!location) return;
    locationSelectedId = location.id;
    locationFilter = locationDisplayName(location);
    fillSearchWithLocation('map-location-filter', location);
    locationListKey = '';
    focusSystemLocation(lastMap, location);
    const liveMap = state && state.snapshot && state.snapshot.location ? state.snapshot.location.map : lastMap;
    renderSystemMap(liveMap);
  });
}

window.alphaBoard.onUpdate((payload) => render(payload));
window.alphaBoard.onCallouts((items) => {
  if (!FLIGHT_VIEW) playCallouts(items);
});
if (FLIGHT_VIEW) {
  document.body.classList.add('flight-mode');
  if ($('flight-view')) $('flight-view').classList.remove('hidden');
}
bind();
if (!FLIGHT_VIEW) {
  window.alphaBoard.getSystemCatalog().then((catalog) => {
    starCatalog = Array.isArray(catalog) ? catalog : [];
    renderStarMap(lastStarPlayerMap);
  });
  window.alphaBoard.getHarvestables().then((catalog) => {
    harvestCatalog = catalog && Array.isArray(catalog.items) ? catalog.items : [];
    renderHarvestables();
  });
}
window.alphaBoard.getState().then(render);
