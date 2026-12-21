'use strict';

const catalog = require('./system-locations.json');

function locationsFor(systemId) {
  const rows = (catalog.systems && catalog.systems[systemId]) || [];
  return rows.map((location) => ({
    id: location.id,
    name: location.name,
    label: location.label || location.name,
    kind: location.kind,
    bodyId: location.bodyId || '',
    moonId: location.moonId || '',
    parent: location.parent || '',
    aliases: location.aliases || [],
    description: location.description || '',
  }));
}

module.exports = {
  catalogSource: catalog.source || '',
  locationsFor,
};
