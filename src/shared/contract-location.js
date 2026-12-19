'use strict';

const { locationsFor } = require('./system-locations');

const SYSTEM_IDS = ['stanton', 'pyro', 'nyx'];

const EXTRA_PLACES = [
  { name: 'Stanton', aliases: [] },
  { name: 'Pyro', aliases: [] },
  { name: 'Nyx', aliases: [] },
  { name: 'Hurston', aliases: [] },
  { name: 'Crusader', aliases: [] },
  { name: 'ArcCorp', aliases: ['Arc Corp'] },
  { name: 'microTech', aliases: ['micro Tech'] },
  { name: 'Arial', aliases: [] },
  { name: 'Aberdeen', aliases: [] },
  { name: 'Magda', aliases: [] },
  { name: 'Ita', aliases: [] },
  { name: 'Cellin', aliases: [] },
  { name: 'Daymar', aliases: [] },
  { name: 'Yela', aliases: [] },
  { name: 'Lyria', aliases: [] },
  { name: 'Wala', aliases: [] },
  { name: 'Calliope', aliases: [] },
  { name: 'Clio', aliases: [] },
  { name: 'Euterpe', aliases: [] },
  { name: 'Lorville', aliases: [] },
  { name: 'Everus Harbor', aliases: [] },
  { name: 'Orison', aliases: [] },
  { name: 'Port Olisar', aliases: ['Olisar'] },
  { name: 'Seraphim Station', aliases: ['Seraphim'] },
  { name: 'Area18', aliases: ['Area 18'] },
  { name: 'Baijini Point', aliases: ['Baijini'] },
  { name: 'New Babbage', aliases: [] },
  { name: 'Port Tressler', aliases: ['Tressler'] },
  { name: 'Grim HEX', aliases: ['GrimHex', 'Grim Hex'] },
  { name: 'Levski', aliases: [] },
  { name: 'Delamar', aliases: [] },
  { name: 'Pyro I', aliases: [] },
  { name: 'Monox', aliases: [] },
  { name: 'Bloom', aliases: [] },
  { name: 'Pyro IV', aliases: [] },
  { name: 'Pyro V', aliases: [] },
  { name: 'Terminus', aliases: [] },
  { name: 'Checkmate', aliases: [] },
  { name: 'Ruin Station', aliases: ['Ruin'] },
  { name: 'Orbituary', aliases: [] },
];

// Whole-word matches that are also ordinary English and would fire on unrelated objective text.
const SKIP_NAMES = new Set(['green', 'fetch']);

function normalizePhrase(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function addCandidate(map, name, displayName) {
  const norm = normalizePhrase(name);
  if (!norm || norm.length < 3 || SKIP_NAMES.has(norm)) return;
  const current = map.get(norm);
  if (!current || displayName.length < current.name.length) {
    map.set(norm, { name: displayName || name, norm });
  }
}

function buildIndex() {
  const map = new Map();
  for (const place of EXTRA_PLACES) {
    addCandidate(map, place.name, place.name);
    for (const alias of place.aliases || []) addCandidate(map, alias, place.name);
  }
  for (const systemId of SYSTEM_IDS) {
    for (const location of locationsFor(systemId)) {
      addCandidate(map, location.name, location.name);
      if (location.label && location.label !== location.name) addCandidate(map, location.label, location.name);
      for (const alias of location.aliases || []) addCandidate(map, alias, location.name);
    }
  }
  return [...map.values()].sort((a, b) => b.norm.length - a.norm.length || a.name.localeCompare(b.name));
}

const PLACE_INDEX = buildIndex();

function findPlacesInText(text) {
  const hay = ` ${normalizePhrase(text)} `;
  if (hay.trim() === '') return [];
  const taken = [];
  const found = [];

  for (const place of PLACE_INDEX) {
    const needle = ` ${place.norm} `;
    let from = 0;
    while (from < hay.length) {
      const index = hay.indexOf(needle, from);
      if (index < 0) break;
      const start = index;
      const end = index + needle.length - 1;
      const overlaps = taken.some((span) => start < span.end && end > span.start);
      if (!overlaps) {
        taken.push({ start, end });
        found.push({ name: place.name, index: start });
      }
      from = index + 1;
    }
  }

  const ordered = [];
  const seen = new Set();
  for (const hit of found.sort((a, b) => a.index - b.index)) {
    if (seen.has(hit.name)) continue;
    seen.add(hit.name);
    ordered.push(hit.name);
  }
  return ordered;
}

function shortLocation(location) {
  if (!location) return '';
  if (location.map && location.map.hereLabel && location.map.hereLabel !== 'Location unknown') {
    return location.map.hereLabel;
  }
  const hierarchy = Array.isArray(location.hierarchy) ? location.hierarchy : [];
  for (let index = hierarchy.length - 1; index >= 0; index -= 1) {
    const entry = hierarchy[index] || {};
    const name = entry.displayName || entry.display_name || entry.id || '';
    if (name) return String(name);
  }
  return location.label || '';
}

function joinPlaces(names) {
  if (!names.length) return '';
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
}

function contractPlaces(contract) {
  if (!contract) return [];
  const fromObjective = findPlacesInText(contract.objective || '');
  if (fromObjective.length) return fromObjective;
  return findPlacesInText(contract.title || '');
}

class ContractPlaceTracker {
  constructor() {
    this.reset();
  }

  reset() {
    this.key = '';
    this.acceptedAt = '';
    this.acceptedAtShort = '';
  }

  apply(snapshot) {
    if (!snapshot) return snapshot;
    const contract = snapshot.contract;
    if (!contract) {
      this.reset();
      return snapshot;
    }

    const ready = Boolean(contract.title || contract.objective);
    const key = contract.contractId || contract.title || (ready ? `r${contract.revision}` : '');
    if (ready && key && key !== this.key) {
      this.key = key;
      this.acceptedAt = (snapshot.location && snapshot.location.label) || '';
      this.acceptedAtShort = shortLocation(snapshot.location);
    }

    const places = ready ? contractPlaces(contract) : [];
    snapshot.contract = {
      ...contract,
      acceptedAt: this.acceptedAt,
      acceptedAtShort: this.acceptedAtShort,
      objectiveLocations: places,
      objectiveLocation: joinPlaces(places),
    };
    return snapshot;
  }
}

function contractAcceptCallout(contract) {
  const here = (contract && (contract.acceptedAtShort || contract.acceptedAt)) || '';
  const dest = (contract && contract.objectiveLocation) || '';
  if (here && dest && normalizePhrase(here) !== normalizePhrase(dest)) {
    return `Contract accepted at ${here}. Objective location, ${dest}`;
  }
  if (dest) return `Contract accepted. Objective location, ${dest}`;
  if (here) return `Contract accepted at ${here}`;
  return 'Contract accepted';
}

module.exports = {
  normalizePhrase,
  findPlacesInText,
  shortLocation,
  joinPlaces,
  contractPlaces,
  contractAcceptCallout,
  ContractPlaceTracker,
};
