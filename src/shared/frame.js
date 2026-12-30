'use strict';

const { resolveSystemMap, pointForName } = require('./system-map');
const { readControlTelemetry } = require('./control-states');

function num(value, fallback = null) {
  if (value == null || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function gaugePercent(gauge) {
  if (!gauge) return null;
  const current = num(gauge.current);
  const max = num(gauge.max);
  if (current == null || max == null || max === 0) return null;
  return (current / max) * 100;
}

function locationLabel(location) {
  if (!location || !Array.isArray(location.hierarchy) || location.hierarchy.length === 0) {
    return '';
  }
  return location.hierarchy
    .map((entry) => entry.displayName || entry.id || '')
    .filter(Boolean)
    .join(' / ');
}

function jurisdictionKey(location) {
  if (!location) return { id: '', name: '', armistice: false, present: false };
  const j = location.jurisdiction || null;
  return {
    id: j ? j.id || j.displayName || '' : '',
    name: j ? j.displayName || j.id || '' : '',
    armistice: Boolean(location.armisticeZone),
    present: true,
  };
}

function enumTail(value) {
  if (value == null) return '';
  const text = String(value);
  const parts = text.split('_');
  return parts[parts.length - 1];
}

function textField(value) {
  if (value == null) return '';
  return String(value).trim();
}

function readDebug(game) {
  return game && game.debug && typeof game.debug === 'object' ? game.debug : null;
}

function readShard(game) {
  const debug = readDebug(game);
  if (!debug) return '';
  const name = textField(debug.shardName != null ? debug.shardName : debug.shard_name);
  if (name) return name;
  return textField(debug.shardId != null ? debug.shardId : debug.shard_id);
}

function readPingMs(game) {
  const debug = readDebug(game);
  const network = debug && debug.network && typeof debug.network === 'object' ? debug.network : null;
  if (!network) return null;
  return num(network.pingMs != null ? network.pingMs : network.ping_ms);
}

function readServerFps(game) {
  const debug = readDebug(game);
  const server = debug && debug.server && typeof debug.server === 'object' ? debug.server : null;
  if (!server) return null;
  return num(server.fps);
}

function isAnnunciatorWarning(state) {
  const text = String(state || '');
  return (
    text.includes('MINOR_FLASHING') ||
    text.includes('MINOR_ON') ||
    text.includes('MAJOR_FLASHING') ||
    text.includes('MAJOR_ON')
  );
}

const ANNUNCIATOR_KEYS = ['pwr', 'wpn', 'thr', 'shld', 'cool', 'qdrv', 'radr', 'prox', 'hit', 'misl'];

const ANNUNCIATOR_LABELS = {
  pwr: 'Power',
  wpn: 'Weapons',
  thr: 'Thrusters',
  shld: 'Shields',
  cool: 'Coolers',
  qdrv: 'Quantum drive',
  radr: 'Radar',
  prox: 'Proximity',
  hit: 'Hit',
  misl: 'Missile',
};

const POWER_GROUPS = [
  { key: 'powerplants', snake: 'powerplants', label: 'Powerplants' },
  { key: 'engines', snake: 'engines', label: 'Engines' },
  { key: 'weapons', snake: 'weapons', label: 'Weapons' },
  { key: 'coolers', snake: 'coolers', label: 'Coolers' },
  { key: 'lifeSupport', snake: 'life_support', label: 'Life support' },
  { key: 'gravityGenerators', snake: 'gravity_generators', label: 'Gravity generators' },
  { key: 'sensors', snake: 'sensors', label: 'Sensors' },
  { key: 'shieldGenerators', snake: 'shield_generators', label: 'Shield generators' },
  { key: 'shieldEmitters', snake: 'shield_emitters', label: 'Shield emitters' },
];

function shieldFaceLabels(count) {
  if (count === 1) return ['Bubble'];
  if (count === 2) return ['Front', 'Back'];
  if (count === 4) return ['Front', 'Back', 'Left', 'Right'];
  return Array.from({ length: Math.max(0, count) }, (_, index) => `Face ${index + 1}`);
}

function diagramShieldFaces(shields) {
  const faces = {
    front: null,
    back: null,
    left: null,
    right: null,
  };
  if (!shields || !Array.isArray(shields.faces) || !shields.faces.length) return faces;
  const labels = Array.isArray(shields.faceLabels) && shields.faceLabels.length
    ? shields.faceLabels
    : shieldFaceLabels(shields.faces.length);
  if (shields.faces.length === 1) {
    const bubble = num(shields.faces[0]);
    faces.front = bubble;
    faces.back = bubble;
    faces.left = bubble;
    faces.right = bubble;
    return faces;
  }
  shields.faces.forEach((face, index) => {
    const label = String(labels[index] || '').toLowerCase();
    if (label === 'front') faces.front = num(face);
    else if (label === 'back') faces.back = num(face);
    else if (label === 'left') faces.left = num(face);
    else if (label === 'right') faces.right = num(face);
  });
  return faces;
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

function normalizePower(power) {
  if (!power || typeof power !== 'object') return null;
  const groups = POWER_GROUPS.map((group) => {
    const value = power[group.key] != null ? power[group.key] : power[group.snake];
    return {
      key: group.key,
      label: group.label,
      powered: Boolean(value),
    };
  });
  return { groups };
}

function quantumStateName(value) {
  const text = String(value || '');
  if (text.includes('TRAVELING') || text === '4') return 'TRAVELING';
  if (text.includes('ALIGNING') || text === '3') return 'ALIGNING';
  if (text.includes('COOLDOWN') || text === '5') return 'COOLDOWN';
  if (text.includes('IDLE') || text === '2') return 'IDLE';
  if (text.includes('OFF') || text === '1') return 'OFF';
  return '';
}

function deploymentName(value) {
  const text = String(value || '');
  if (text.includes('DEPLOYING') || text === '2') return 'DEPLOYING';
  if (text.includes('DEPLOYED') || text === '3') return 'DEPLOYED';
  if (text.includes('RETRACTING') || text === '4') return 'RETRACTING';
  if (text.includes('RETRACTED') || text === '1') return 'RETRACTED';
  return '';
}

function masterModeName(value) {
  const text = String(value || '');
  if (text.includes('NAVIGATION') || text === '1') return 'NAVIGATION';
  if (text.includes('STEALTH') || text === '3') return 'STEALTH';
  if (text.includes('SCM') || text === '2') return 'SCM';
  return '';
}

function normalizeBoost(boost) {
  if (!boost || typeof boost !== 'object') return null;
  return {
    engaged: Boolean(boost.engaged),
    output: num(boost.output, 0),
    reserves: num(boost.reserves),
    critical: Boolean(boost.critical),
  };
}

function normalizeWeapons(weapons) {
  if (!weapons || !Array.isArray(weapons.weapons) || !weapons.weapons.length) return null;
  const list = weapons.weapons.map((weapon) => ({
    name: weapon.name || '',
    isPowered: Boolean(weapon.isPowered != null ? weapon.isPowered : weapon.is_powered),
    readyToFire: Boolean(weapon.readyToFire != null ? weapon.readyToFire : weapon.ready_to_fire),
    containedInPreset: Boolean(
      weapon.containedInPreset != null ? weapon.containedInPreset : weapon.contained_in_preset
    ),
  }));
  const preset = list.filter((weapon) => weapon.containedInPreset);
  const scoped = preset.length ? preset : list;
  return {
    presetName: weapons.presetName || weapons.preset_name || '',
    weapons: list,
    ready: scoped.some((weapon) => weapon.readyToFire),
    readyCount: scoped.filter((weapon) => weapon.readyToFire).length,
    total: scoped.length,
  };
}

function normalizeQuantumTravel(vehicleState, layout) {
  const travel = vehicleState && vehicleState.quantumTravel ? vehicleState.quantumTravel : null;
  if (!travel) return null;
  const destination = travel.destination || null;
  const destinationName = destination ? destination.displayName || destination.display_name || destination.id || '' : '';
  const state = quantumStateName(travel.state);
  const showTarget = state === 'ALIGNING' || state === 'TRAVELING';
  return {
    state,
    spoolRatio: num(travel.spoolRatio, 0),
    calibrationRatio: num(travel.calibrationRatio, 0),
    destinationName: showTarget ? destinationName : '',
    destinationId: showTarget && destination ? destination.id || '' : '',
    etaSeconds: state === 'TRAVELING' && travel.etaSeconds != null ? num(travel.etaSeconds) : null,
    remainingDistanceM: state === 'TRAVELING' && travel.remainingDistanceM != null ? num(travel.remainingDistanceM) : null,
    destinationPoint: showTarget
      ? (pointForName(layout, destinationName) || pointForName(layout, destination && destination.id))
      : null,
  };
}

function normalizeEventType(type) {
  const text = String(type || '');
  if (text.includes('ACTOR_DOWNED') || text === '6') return 'ACTOR_DOWNED';
  if (text.includes('ACTOR_DEAD') || text === '2') return 'ACTOR_DEAD';
  if (text.includes('ACTOR_SPAWN') || text === '1') return 'ACTOR_SPAWN';
  if (text.includes('ACTOR_RESPAWN') || text === '5') return 'ACTOR_RESPAWN';
  if (text.includes('ENTER_SEAT') || text === '3') return 'ACTOR_ENTER_SEAT';
  if (text.includes('LEAVE_SEAT') || text === '4') return 'ACTOR_LEAVE_SEAT';
  return text;
}

function normalizeFrame(frame, latch) {
  const actor = frame && frame.actor ? frame.actor : null;
  const state = actor && actor.state ? actor.state : null;
  const vitals = actor && actor.vitals ? actor.vitals : null;
  const location = state && state.location ? state.location : null;
  const vehicleState = frame && frame.vehicle && frame.vehicle.state ? frame.vehicle.state : null;
  const weapons = frame && frame.weapons ? frame.weapons : null;
  const events = [];
  if (frame && frame.events && Array.isArray(frame.events.events)) {
    for (const event of frame.events.events) {
      events.push(normalizeEventType(event.type));
    }
  }

  if (latch) latch.absorb(frame || {});

  let decoy = 0;
  let noise = 0;
  let cmPresent = false;
  if (weapons && Array.isArray(weapons.countermeasures)) {
    cmPresent = true;
    for (const pod of weapons.countermeasures) {
      const amount = num(pod.amount, 0);
      const type = String(pod.type || '');
      if (type.includes('NOISE') || type === '2') noise += amount;
      else decoy += amount;
    }
  }

  const annunciators = {};
  const tripped = [];
  if (vehicleState && vehicleState.annunciators) {
    for (const key of ANNUNCIATOR_KEYS) {
      const value = vehicleState.annunciators[key];
      annunciators[key] = value || 'ANNUNCIATOR_STATE_UNSPECIFIED';
      if (isAnnunciatorWarning(value)) tripped.push(key);
    }
  }

  const shields = vehicleState && vehicleState.shields ? vehicleState.shields : null;
  const power = vehicleState ? normalizePower(vehicleState.power) : null;
  const flightBlock = vehicleState && vehicleState.flight ? vehicleState.flight : null;
  const flight = flightBlock && flightBlock.instruments ? flightBlock.instruments : null;
  const flightState = flightBlock && flightBlock.state ? flightBlock.state : null;
  const masterMode = vehicleState && (vehicleState.masterMode || vehicleState.master_mode)
    ? (vehicleState.masterMode || vehicleState.master_mode)
    : null;
  const weaponSummary = normalizeWeapons(weapons);

  const j = jurisdictionKey(location);
  const map = location ? resolveSystemMap(location.hierarchy || []) : null;

  return {
    sequence: frame && frame.header ? num(frame.header.sequence, 0) : 0,
    gameTimeUnixMs: frame && frame.header ? num(frame.header.gameTimeUnixMs, Date.now()) : Date.now(),
    gameState: frame && frame.game ? frame.game.state : null,
    shard: readShard(frame && frame.game),
    pingMs: readPingMs(frame && frame.game),
    serverFps: readServerFps(frame && frame.game),
    playerName: state ? state.playerName || '' : '',
    uecBalance: state && state.uecBalance != null ? num(state.uecBalance) : null,
    crimeStat: state && state.crimeStat != null ? num(state.crimeStat, 0) : null,
    location: location
      ? {
          hierarchy: location.hierarchy || [],
          label: locationLabel(location),
          jurisdictionId: j.id,
          jurisdictionName: j.name,
          armisticeZone: j.armistice,
          map,
        }
      : null,
    contract: latch ? latch.snapshot() : null,
    events,
    vehicle: vehicleState
      ? {
          name: vehicleState.name || vehicleState.className || '',
          className: vehicleState.className || '',
          health: vehicleState.health != null ? num(vehicleState.health) : null,
          speed: flight ? num(flight.speed, 0) : null,
          altitude: flight && flight.altitude != null ? num(flight.altitude) : null,
          radarAltitude: flight && (flight.radarAltitude != null || flight.radar_altitude != null)
            ? num(flight.radarAltitude != null ? flight.radarAltitude : flight.radar_altitude)
            : null,
          heading: flight ? num(flight.heading, 0) : null,
          verticalSpeedIndicator: flight && (flight.verticalSpeedIndicator != null || flight.vertical_speed_indicator != null)
            ? num(flight.verticalSpeedIndicator != null ? flight.verticalSpeedIndicator : flight.vertical_speed_indicator)
            : null,
          hydrogenFuel: flight ? num(flight.hydrogenFuel, 0) : null,
          quantumFuel: flight && flight.quantumFuel != null ? num(flight.quantumFuel) : null,
          boost: flight ? normalizeBoost(flight.boost) : null,
          landed: flightState ? Boolean(flightState.isLanded != null ? flightState.isLanded : flightState.is_landed) : null,
          gear: flightState ? deploymentName(flightState.gear) : '',
          masterMode: masterMode ? masterModeName(masterMode.mode) : '',
          masterModeSpooled: masterMode ? Boolean(masterMode.spooled) : null,
          quantumTravel: normalizeQuantumTravel(vehicleState, map && map.layout),
        }
      : null,
    weapons: weaponSummary,
    seat: state
      ? {
          name: state.seatName || state.seat_name || '',
          crewRole: enumTail(state.crewRole || state.crew_role || ''),
          locomotion: enumTail(state.locomotion || ''),
        }
      : null,
    shields: shields
      ? {
          level: num(shields.level, 0),
          percent: num(shields.level, 0) * 100,
          faces: Array.isArray(shields.faces) ? shields.faces.map((f) => num(f, 0)) : [],
          faceLabels: shieldFaceLabels(Array.isArray(shields.faces) ? shields.faces.length : 0),
        }
      : null,
    power,
    countermeasures: cmPresent
      ? {
          decoy,
          noise,
          total: decoy + noise,
        }
      : null,
    annunciators,
    trippedAnnunciators: tripped,
    vitals: vitals
      ? {
          healthPct: gaugePercent(vitals.health),
          oxygenPct: gaugePercent(vitals.oxygen),
          hungerPct: gaugePercent(vitals.hunger),
          thirstPct: gaugePercent(vitals.thirst),
          bodyTemp: vitals.bodyTemperature ? num(vitals.bodyTemperature.current) : null,
          heartRate: num(vitals.heartRate),
        }
      : null,
    actorPresent: Boolean(actor),
    vehiclePresent: Boolean(vehicleState),
    controlTelemetry: readControlTelemetry({
      vehicleState,
      actorState: state,
      weapons,
    }),
  };
}

module.exports = {
  num,
  gaugePercent,
  locationLabel,
  jurisdictionKey,
  enumTail,
  readShard,
  readPingMs,
  readServerFps,
  isAnnunciatorWarning,
  ANNUNCIATOR_KEYS,
  ANNUNCIATOR_LABELS,
  POWER_GROUPS,
  shieldFaceLabels,
  diagramShieldFaces,
  annunciatorStatusLabel,
  normalizePower,
  normalizeEventType,
  normalizeQuantumTravel,
  deploymentName,
  masterModeName,
  normalizeBoost,
  normalizeWeapons,
  normalizeFrame,
};
