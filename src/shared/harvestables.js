'use strict';

const catalog = require('./harvestables.json');

function searchNeedle(query) {
  return String(query || '').trim().toLowerCase();
}

function harvestableHaystack(item) {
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

function compareHarvestableNames(left, right) {
  return String(left && left.name || '').localeCompare(String(right && right.name || ''), 'en', { sensitivity: 'base' });
}

function listHarvestables() {
  return (catalog.items || [])
    .map((item) => ({ ...item, locations: [...(item.locations || [])] }))
    .sort(compareHarvestableNames);
}

function searchHarvestables(query, systemId) {
  const needle = searchNeedle(query);
  const system = String(systemId || 'all').toLowerCase();
  return listHarvestables().filter((item) => {
    if (system && system !== 'all' && !(item.systems || []).includes(system)) return false;
    if (!needle) return true;
    return harvestableHaystack(item).includes(needle);
  });
}

function harvestableSystems() {
  return (catalog.systems || []).map((system) => ({ ...system }));
}

const api = {
  catalogSource: catalog.source || '',
  searchNeedle,
  harvestableHaystack,
  listHarvestables,
  searchHarvestables,
  harvestableSystems,
};

if (typeof module === 'object' && module.exports) {
  module.exports = api;
}
if (typeof globalThis !== 'undefined') {
  globalThis.Harvestables = api;
}
