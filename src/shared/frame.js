'use strict';

const { resolveSystemMap, pointForName } = require('./system-map');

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
  const flight =
    vehicleState && vehicleState.flight && vehicleState.flight.instruments
      ? vehicleState.flight.instruments
      : null;

  const j = jurisdictionKey(location);
  const map = location ? resolveSystemMap(location.hierarchy || []) : null;

  return {
    sequence: frame && frame.header ? num(frame.header.sequence, 0) : 0,
    gameTimeUnixMs: frame && frame.header ? num(frame.header.gameTimeUnixMs, Date.now()) : Date.now(),
    gameState: frame && frame.game ? frame.game.state : null,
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
          heading: flight ? num(flight.heading, 0) : null,
          hydrogenFuel: flight ? num(flight.hydrogenFuel, 0) : null,
          quantumFuel: flight && flight.quantumFuel != null ? num(flight.quantumFuel) : null,
          quantumTravel: normalizeQuantumTravel(vehicleState, map && map.layout),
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
  };
}

module.exports = {
  num,
  gaugePercent,
  locationLabel,
  jurisdictionKey,
  enumTail,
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
  normalizeFrame,
};
