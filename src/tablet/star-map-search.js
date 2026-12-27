'use strict';

function normalizeName(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function searchNeedle(query) {
  return String(query || '').trim().toLowerCase();
}

function locationSearchHaystack(location) {
  if (!location) return '';
  return [
    location.label,
    location.name,
    location.kind,
    location.parent,
    ...(location.aliases || []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function searchLocations(locations, query) {
  const needle = searchNeedle(query);
  if (!needle) return [];
  return (locations || []).filter((location) => locationSearchHaystack(location).includes(needle));
}

function namesOf(location) {
  if (!location) return [];
  return [location.label, location.name, ...(location.aliases || [])].filter(Boolean);
}

function exactNamedPoint(rows, names) {
  const needles = names.map(normalizeName).filter(Boolean);
  if (!needles.length) return null;
  return (rows || []).find((row) => needles.includes(normalizeName(row.name))) || null;
}

function bodyById(layout, id) {
  if (!layout || !id) return null;
  return (layout.bodies || []).find((body) => body.id === id) || null;
}

function pointFromBody(body) {
  if (!body) return null;
  return {
    name: body.name,
    x: body.x,
    y: body.y,
    kind: body.kind === 'moon' ? 'moon' : 'planet',
    bodyId: body.kind === 'moon' ? body.parentId || body.id : body.id,
    moonId: body.kind === 'moon' ? body.id : '',
  };
}

function jumpForNames(layout, names) {
  const jumps = (layout && layout.jumps) || [];
  for (const raw of names) {
    const name = String(raw || '').toLowerCase();
    if (!name) continue;
    const gateway = name.match(/\b(stanton|pyro|nyx|terra|magnus)\s+gateway\b/);
    if (gateway) {
      const dest = gateway[1] === 'magnus' ? 'nyx' : gateway[1];
      const jump = jumps.find((item) => item.name.toLowerCase().includes(dest));
      if (jump) return jump;
    }
    const compact = normalizeName(name);
    const jump = jumps.find((item) => {
      const jumpName = item.name.toLowerCase();
      const jumpCompact = normalizeName(item.name);
      return name.includes(jumpName)
        || jumpName.includes(name.replace(' jump point', '').trim())
        || (compact && jumpCompact && (compact.includes(jumpCompact) || jumpCompact.includes(compact.replace('jumppoint', ''))));
    });
    if (jump) return jump;
  }
  return null;
}

function catalogPointFor(layout, location, depth) {
  if (!layout || !location || depth > 3) return null;
  const names = namesOf(location);

  const station = exactNamedPoint(layout.stations, names);
  if (station) {
    return {
      name: station.name,
      x: station.x,
      y: station.y,
      kind: station.kind || 'station',
      bodyId: station.bodyId || '',
      moonId: station.moonId || '',
      stationId: station.id || '',
    };
  }

  const place = exactNamedPoint(layout.places, names);
  if (place) {
    return {
      name: place.name,
      x: place.x,
      y: place.y,
      kind: 'city',
      bodyId: place.bodyId || '',
      moonId: place.moonId || '',
      placeId: place.id || '',
    };
  }

  const lagrange = exactNamedPoint(layout.lagrange, names);
  if (lagrange) {
    return {
      name: lagrange.name,
      x: lagrange.x,
      y: lagrange.y,
      kind: 'lagrange',
      bodyId: lagrange.bodyId || '',
      moonId: '',
    };
  }

  const jump = jumpForNames(layout, names);
  if (jump) {
    return {
      name: jump.name,
      x: jump.x,
      y: jump.y,
      kind: 'jump',
      bodyId: '',
      moonId: '',
    };
  }

  if (location.kind === 'moon' || location.moonId) {
    const moon = bodyById(layout, location.moonId) || (layout.bodies || []).find((body) => names.some((name) => normalizeName(name) === normalizeName(body.name)));
    if (moon && moon.kind === 'moon') return pointFromBody(moon);
  }

  if (location.kind === 'planet' || (location.bodyId && !location.moonId && location.kind !== 'outpost' && location.kind !== 'poi' && location.kind !== 'station')) {
    const body = bodyById(layout, location.bodyId) || (layout.bodies || []).find((item) => names.some((name) => normalizeName(name) === normalizeName(item.name)));
    if (body) return pointFromBody(body);
  }

  const namedBody = (layout.bodies || []).find((body) => names.some((name) => normalizeName(name) === normalizeName(body.name)));
  if (namedBody) return pointFromBody(namedBody);

  if (location.parent) {
    const parentPoint = catalogPointFor(layout, { name: location.parent, label: location.parent }, (depth || 0) + 1);
    if (parentPoint) return { ...parentPoint, viaParent: true };
  }

  if (location.moonId) {
    const moon = bodyById(layout, location.moonId);
    if (moon) return { ...pointFromBody(moon), viaParent: true };
  }
  if (location.bodyId) {
    const body = bodyById(layout, location.bodyId);
    if (body) return { ...pointFromBody(body), viaParent: true };
  }
  return null;
}

function focusZoomFor(point) {
  if (!point) return 1.8;
  if (point.kind === 'planet') return 1.7;
  if (point.kind === 'moon') return 2.3;
  if (point.kind === 'jump' || point.kind === 'lagrange') return 2.1;
  return 2.8;
}

const api = {
  normalizeName,
  searchNeedle,
  locationSearchHaystack,
  searchLocations,
  catalogPointFor,
  focusZoomFor,
};

if (typeof module === 'object' && module.exports) {
  module.exports = api;
}
if (typeof globalThis !== 'undefined') {
  globalThis.StarMapSearch = api;
}
