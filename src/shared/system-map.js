'use strict';

const { locationsFor, catalogSource } = require('./system-locations');
const SYSTEM_LAYOUT = require('./system-layout.json');
const SYSTEM_STATIONS = require('./system-stations.json');
const SYSTEM_PLACES = require('./system-places.json');

for (const systemId of Object.keys(SYSTEM_LAYOUT.systems || {})) {
  SYSTEM_LAYOUT.systems[systemId].stations = (SYSTEM_STATIONS.systems && SYSTEM_STATIONS.systems[systemId]) || [];
  SYSTEM_LAYOUT.systems[systemId].places = (SYSTEM_PLACES.systems && SYSTEM_PLACES.systems[systemId]) || [];
}

function normalizeName(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function namesOf(entry) {
  if (!entry) return [];
  if (typeof entry === 'string') return [entry];
  return [entry.name, entry.id, ...(entry.aliases || [])].filter(Boolean);
}

function matchesName(entry, value) {
  const needle = normalizeName(value);
  if (!needle) return false;
  return namesOf(entry).some((name) => {
    const hay = normalizeName(name);
    if (!hay) return false;
    if (hay === needle) return true;
    return hay.length >= 4 && needle.startsWith(hay);
  });
}

const SYSTEMS = [
  {
    id: 'stanton',
    name: 'Stanton',
    star: 'Stanton',
    aliases: ['stanton', 'stantonsystem', 'stantonstar'],
    bodies: [
      {
        id: 'hurston',
        name: 'Hurston',
        aliases: ['stanton1', 'lorville'],
        places: ['Lorville', 'Everus Harbor'],
        moons: [
          { id: 'arial', name: 'Arial', aliases: ['stanton1a'] },
          { id: 'aberdeen', name: 'Aberdeen', aliases: ['stanton1b'] },
          { id: 'magda', name: 'Magda', aliases: ['stanton1c'] },
          { id: 'ita', name: 'Ita', aliases: ['stanton1d'] },
        ],
      },
      {
        id: 'crusader',
        name: 'Crusader',
        aliases: ['stanton2', 'orison', 'portolisar', 'olisar', 'seraphim'],
        places: ['Orison', 'Port Olisar', 'Seraphim Station'],
        moons: [
          { id: 'cellin', name: 'Cellin', aliases: ['stanton2a'] },
          { id: 'daymar', name: 'Daymar', aliases: ['stanton2b'] },
          { id: 'yela', name: 'Yela', aliases: ['stanton2c', 'grimhex'] },
        ],
      },
      {
        id: 'arccorp',
        name: 'ArcCorp',
        aliases: ['stanton3', 'area18', 'area 18', 'baijinipoint'],
        places: ['Area18', 'Baijini Point'],
        moons: [
          { id: 'lyria', name: 'Lyria', aliases: ['stanton3a'] },
          { id: 'wala', name: 'Wala', aliases: ['stanton3b'] },
        ],
      },
      {
        id: 'microtech',
        name: 'microTech',
        aliases: ['stanton4', 'microtech', 'newbabbage', 'porttressler'],
        places: ['New Babbage', 'Port Tressler'],
        moons: [
          { id: 'calliope', name: 'Calliope', aliases: ['stanton4a'] },
          { id: 'clio', name: 'Clio', aliases: ['stanton4b'] },
          { id: 'euterpe', name: 'Euterpe', aliases: ['stanton4c'] },
        ],
      },
    ],
  },
  {
    id: 'pyro',
    name: 'Pyro',
    star: 'Pyro',
    aliases: ['pyro', 'pyrosystem', 'pyrostar'],
    bodies: [
      { id: 'pyro1', name: 'Pyro I', aliases: ['pyroi', 'pyro1'], places: [], moons: [] },
      { id: 'monox', name: 'Monox', aliases: ['pyro2', 'pyroii'], places: [], moons: [] },
      { id: 'bloom', name: 'Bloom', aliases: ['pyro3', 'pyroiii'], places: [], moons: [] },
      {
        id: 'pyro5',
        name: 'Pyro V',
        aliases: ['pyrov', 'pyro5'],
        places: [],
        moons: [
          { id: 'pyro4', name: 'Pyro IV', aliases: ['pyroiv', 'pyro4'] },
          { id: 'ignis', name: 'Ignis', aliases: ['pyro5a'] },
          { id: 'vatra', name: 'Vatra', aliases: ['pyro5b'] },
          { id: 'adir', name: 'Adir', aliases: ['pyro5c'] },
          { id: 'fairo', name: 'Fairo', aliases: ['pyro5d'] },
          { id: 'fuego', name: 'Fuego', aliases: ['pyro5e'] },
          { id: 'vuur', name: 'Vuur', aliases: ['pyro5f'] },
        ],
      },
      { id: 'terminus', name: 'Terminus', aliases: ['pyro6', 'pyrovi'], places: [], moons: [] },
    ],
  },
  {
    id: 'nyx',
    name: 'Nyx',
    star: 'Nyx',
    aliases: ['nyx', 'nyxsystem', 'nyxstar'],
    bodies: [
      { id: 'nyx1', name: 'Nyx I', aliases: ['nyxi', 'nyx1'], places: [], moons: [] },
      {
        id: 'delamar',
        name: 'Delamar',
        aliases: ['levski'],
        places: ['Levski'],
        moons: [],
      },
      { id: 'nyx2', name: 'Nyx II', aliases: ['nyxii', 'nyx2'], places: [], moons: [] },
      { id: 'nyx3', name: 'Nyx III', aliases: ['nyxiii', 'nyx3'], places: [], moons: [] },
    ],
  },
];

for (const system of SYSTEMS) {
  system.locations = locationsFor(system.id);
}

function matchesSystem(system, value) {
  const needle = normalizeName(value);
  if (!needle) return false;
  return namesOf(system).some((name) => normalizeName(name) === needle);
}

function locationScore(location, value) {
  const needle = normalizeName(value);
  if (!needle) return 0;
  let best = 0;
  for (const name of namesOf(location).concat(location.label ? [location.label] : [])) {
    const hay = normalizeName(name);
    if (!hay) continue;
    if (hay === needle) best = Math.max(best, 1000 + hay.length);
    else if (hay.length >= 5 && needle.startsWith(hay)) best = Math.max(best, 200 + hay.length);
    else if (needle.length >= 6 && hay.startsWith(needle)) best = Math.max(best, 80 + needle.length);
  }
  return best;
}

function findBestLocation(locations, entries, bodyId, moonId) {
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index];
    let best = null;
    let bestScore = 0;
    for (const location of locations || []) {
      const score = Math.max(locationScore(location, entry.name), locationScore(location, entry.id));
      if (!score) continue;
      const anchored = (moonId && location.moonId === moonId) || (bodyId && location.bodyId === bodyId) ? 15 : 0;
      const specific = location.kind === 'planet' || location.kind === 'moon' ? 0 : location.kind === 'anomaly' ? 2 : 8;
      const total = score + anchored + specific;
      if (total > bestScore) {
        best = location;
        bestScore = total;
      }
    }
    if (best) return best;
  }
  return null;
}

function hierarchyNames(hierarchy) {
  if (!Array.isArray(hierarchy)) return [];
  return hierarchy
    .map((entry) => ({
      id: entry && entry.id ? String(entry.id) : '',
      name: entry && (entry.displayName || entry.display_name || entry.id) ? String(entry.displayName || entry.display_name || entry.id) : '',
    }))
    .filter((entry) => entry.id || entry.name);
}

function findSystem(entries) {
  for (const entry of entries) {
    const found = SYSTEMS.find((system) => matchesSystem(system, entry.name) || matchesSystem(system, entry.id));
    if (found) return found;
  }
  for (const system of SYSTEMS) {
    for (const entry of entries) {
      if (system.bodies.some((body) => bodyMatches(body, entry))) return system;
    }
  }
  const locationHits = [];
  for (const system of SYSTEMS) {
    for (const entry of entries) {
      if ((system.locations || []).some((location) => locationScore(location, entry.name) >= 1000 || locationScore(location, entry.id) >= 1000)) {
        locationHits.push(system);
        break;
      }
    }
  }
  const unique = [...new Set(locationHits)];
  return unique.length === 1 ? unique[0] : null;
}

function bodyMatches(body, entry) {
  if (matchesName(body, entry.name) || matchesName(body, entry.id)) return true;
  if ((body.places || []).some((place) => matchesName(place, entry.name) || matchesName(place, entry.id))) return true;
  return (body.moons || []).some((moon) => matchesName(moon, entry.name) || matchesName(moon, entry.id));
}

function classifyLocation(path, activeMoonId, activePlace, activeBodyId, activeKind) {
  const last = String(path[path.length - 1] || '').toLowerCase();
  if (['city', 'station', 'outpost', 'gateway', 'poi', 'anomaly', 'asteroid', 'nav'].includes(activeKind)) return 'place';
  if (activeMoonId) return 'moon';
  if (/orbit|space|belt|lagrange|jump/.test(last)) return 'orbit';
  if (activePlace && activeBodyId && normalizeName(activePlace) !== normalizeName(activeBodyId)) {
    const placeName = normalizeName(activePlace);
    const bodyName = normalizeName(path.find((part) => normalizeName(part) === normalizeName(activeBodyId)) || '');
    if (placeName && placeName !== bodyName && !placeName.includes('orbit')) return 'place';
  }
  if (activeBodyId) return 'body';
  if (path.length) return 'system';
  return 'unknown';
}

function resolveSystemMap(hierarchy) {
  const entries = hierarchyNames(hierarchy);
  const path = entries.map((entry) => entry.name || entry.id);
  if (!entries.length) {
    return {
      known: false,
      systemId: '',
      systemName: '',
      starName: '',
      bodies: [],
      activeBodyId: '',
      activeMoonId: '',
      activePlace: '',
      path: [],
      hereLabel: 'Location unknown',
      locationKind: 'unknown',
      locations: [],
      activeLocationId: '',
      activeLocationKind: '',
    };
  }

  const system = findSystem(entries);
  if (!system) {
    return {
      known: false,
      systemId: '',
      systemName: path[0] || 'Unknown system',
      starName: path[0] || 'Unknown',
      bodies: path.slice(1).map((name, index) => ({
        id: `local-${index}`,
        name,
        moons: [],
        places: [],
      })),
      activeBodyId: path.length > 1 ? `local-${path.length - 2}` : '',
      activeMoonId: '',
      activePlace: path[path.length - 1] || '',
      path,
      hereLabel: path[path.length - 1] || path[0],
      locationKind: path.length > 1 ? 'body' : 'system',
      locations: path.map((name, index) => ({ id: `local-${index}`, name, label: name, kind: 'place', bodyId: '', moonId: '', parent: '', description: '' })),
      activeLocationId: path.length ? `local-${path.length - 1}` : '',
      activeLocationKind: path.length ? 'place' : '',
      locationSource: catalogSource || '',
      playerHere: true,
    };
  }

  let activeBodyId = '';
  let activeMoonId = '';
  let activePlace = '';
  let activeLocationId = '';
  let activeLocationKind = '';

  for (const entry of entries) {
    for (const body of system.bodies) {
      const moon = (body.moons || []).find((item) => matchesName(item, entry.name) || matchesName(item, entry.id));
      if (moon) {
        activeBodyId = body.id;
        activeMoonId = moon.id;
        activePlace = moon.name;
        activeLocationId = moon.id;
        activeLocationKind = 'moon';
        continue;
      }
      const place = (body.places || []).find((item) => matchesName(item, entry.name) || matchesName(item, entry.id));
      if (place) {
        activeBodyId = body.id;
        activePlace = place;
        continue;
      }
      if (matchesName(body, entry.name) || matchesName(body, entry.id)) {
        activeBodyId = body.id;
        if (!activeMoonId) activePlace = entry.name || body.name;
        activeLocationId = body.id;
        activeLocationKind = 'planet';
      }
    }
  }

  const matched = findBestLocation(system.locations, entries, activeBodyId, activeMoonId);
  const locations = (system.locations || []).map((location) => ({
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

  if (matched) {
    activeLocationId = matched.id;
    activeLocationKind = matched.kind;
    if (matched.bodyId) activeBodyId = matched.bodyId;
    if (matched.moonId) activeMoonId = matched.moonId;
    if (matched.kind !== 'planet' && matched.kind !== 'moon') activePlace = matched.name;
  }

  const layout = SYSTEM_LAYOUT.systems[system.id] || null;
  const nested = nestedMoonFor(layout, activeMoonId || activeBodyId);
  if (nested) {
    activeMoonId = nested.id;
    activeBodyId = nested.parentId;
  }

  const last = entries[entries.length - 1];
  const lastName = (last && (last.name || last.id)) || '';
  if (lastName && (!matched || normalizeName(matched.name) !== normalizeName(lastName))) {
    const already = locations.some((location) => normalizeName(location.name) === normalizeName(lastName) || normalizeName(location.label) === normalizeName(lastName));
    if (!already && !/orbit|belt|system/i.test(lastName)) {
      const liveId = `live-${normalizeName(lastName) || 'here'}`;
      locations.push({
        id: liveId,
        name: lastName,
        label: lastName,
        kind: 'place',
        bodyId: activeBodyId,
        moonId: activeMoonId,
        parent: activePlace || '',
        aliases: [],
        description: '',
      });
      activeLocationId = liveId;
      activeLocationKind = 'place';
      activePlace = lastName;
    }
  }

  return {
    known: true,
    systemId: system.id,
    systemName: system.name,
    starName: system.star,
    bodies: system.bodies.map((body) => ({
      id: body.id,
      name: body.name,
      places: body.places || [],
      moons: (body.moons || []).map((moon) => ({ id: moon.id, name: moon.name })),
    })),
    activeBodyId,
    activeMoonId,
    activePlace: activePlace || lastName,
    path,
    hereLabel: lastName || system.name,
    locationKind: classifyLocation(path, activeMoonId, activePlace, activeBodyId, activeLocationKind),
    locations,
    activeLocationId,
    activeLocationKind,
    locationSource: catalogSource || '',
    layout,
    playerHere: true,
    playerPoint: playerPointFor(layout, lastName, activeLocationId, locations, activeMoonId, activeBodyId),
  };
}

function nestedMoonFor(layout, bodyId) {
  if (!layout || !bodyId) return null;
  const body = (layout.bodies || []).find((item) => item.id === bodyId);
  if (!body || !body.parentId) return null;
  return body;
}

function stationPoint(station) {
  return {
    name: station.name,
    x: station.x,
    y: station.y,
    kind: station.kind || 'station',
    bodyId: station.bodyId || '',
    moonId: station.moonId || '',
    stationId: station.id,
  };
}

function placePoint(place) {
  return {
    name: place.name,
    x: place.x,
    y: place.y,
    kind: 'city',
    bodyId: place.bodyId || '',
    moonId: place.moonId || '',
    placeId: place.id,
  };
}

function lagrangePoint(point) {
  return {
    name: point.name,
    x: point.x,
    y: point.y,
    kind: 'lagrange',
    bodyId: point.bodyId || '',
    moonId: '',
  };
}

function jumpPoint(jump) {
  return {
    name: jump.name,
    x: jump.x,
    y: jump.y,
    kind: 'jump',
    bodyId: '',
    moonId: '',
  };
}

function bodyPoint(body) {
  if (!body) return null;
  if (body.parentId || body.kind === 'moon') {
    return {
      name: body.name,
      x: body.x,
      y: body.y,
      kind: 'moon',
      bodyId: body.parentId || '',
      moonId: body.id,
    };
  }
  return {
    name: body.name,
    x: body.x,
    y: body.y,
    kind: body.kind || 'planet',
    bodyId: body.id,
    moonId: '',
  };
}

function jumpForValue(layout, value) {
  const needle = normalizeName(value);
  if (!layout || !needle) return null;
  const jumps = layout.jumps || [];
  const exact = jumps.find((jump) => normalizeName(jump.name) === needle);
  if (exact) return exact;
  const text = String(value || '').toLowerCase();
  if (!/jump|gateway/.test(text) && !needle.includes('jump') && !needle.includes('gateway')) return null;
  const stripped = needle.replace(/jumppoint/g, '').replace(/gateway/g, '');
  return jumps.find((jump) => {
    const hay = normalizeName(jump.name);
    if (!hay || hay.length < 6) return false;
    return hay === stripped || needle.includes(hay) || (stripped.length >= 6 && stripped.includes(hay));
  }) || null;
}

function bodyForValue(layout, value) {
  const needle = normalizeName(value);
  if (!layout || !needle) return null;
  for (const system of SYSTEMS) {
    for (const body of system.bodies) {
      const names = [body.name, body.id, ...(body.aliases || []), ...(body.places || [])];
      if (names.some((name) => normalizeName(name) === needle)) {
        const plotted = (layout.bodies || []).find((item) => item.id === body.id);
        if (plotted) return bodyPoint(plotted);
      }
      for (const moon of body.moons || []) {
        const moonNames = [moon.name, moon.id, ...(moon.aliases || [])];
        if (moonNames.some((name) => normalizeName(name) === needle)) {
          const plotted = (layout.bodies || []).find((item) => item.id === moon.id);
          if (plotted) return bodyPoint(plotted);
        }
      }
    }
  }
  const plotted = (layout.bodies || []).find((body) => normalizeName(body.name) === needle || normalizeName(body.id) === needle);
  return plotted ? bodyPoint(plotted) : null;
}

function namedLayoutPoint(layout, value) {
  if (!layout || !value) return null;
  const station = exactNamedPoint(layout.stations, value);
  if (station) return stationPoint(station);
  const place = exactNamedPoint(layout.places, value);
  if (place) return placePoint(place);
  const lagrange = exactNamedPoint(layout.lagrange, value);
  if (lagrange) return lagrangePoint(lagrange);
  const jump = jumpForValue(layout, value);
  if (jump) return jumpPoint(jump);
  return bodyForValue(layout, value);
}

function isSystemName(value) {
  return SYSTEMS.some((system) => matchesSystem(system, value));
}

function exactNamedPoint(rows, value) {
  const needle = normalizeName(value);
  if (!needle) return null;
  return (rows || []).find((row) => normalizeName(row.name) === needle) || null;
}

function playerPointFor(layout, hereLabel, activeLocationId, locations, activeMoonId, activeBodyId) {
  if (!layout) return null;
  const active = (locations || []).find((location) => location.id === activeLocationId);
  const names = [hereLabel, active && active.name, active && active.label].filter(Boolean);

  for (const name of names) {
    const point = namedLayoutPoint(layout, name);
    if (point) return point;
  }

  const om = normalizeName(hereLabel).match(/^(.*?)om\d+$/);
  if (om && om[1]) {
    const anchor = namedLayoutPoint(layout, om[1]) || bodyForValue(layout, om[1]);
    if (anchor) return anchor;
  }

  if (active && active.parent && !isSystemName(active.parent)) {
    const parentPoint = namedLayoutPoint(layout, active.parent);
    if (parentPoint) return parentPoint;
  }

  if (activeMoonId) {
    const moon = (layout.bodies || []).find((body) => body.id === activeMoonId);
    if (moon) return bodyPoint(moon);
  }
  if (activeBodyId) {
    const body = (layout.bodies || []).find((item) => item.id === activeBodyId);
    if (body) return bodyPoint(body);
  }
  return null;
}

function systemOverview(systemId) {
  const system = SYSTEMS.find((item) => item.id === systemId);
  if (!system) return null;
  return {
    known: true,
    systemId: system.id,
    systemName: system.name,
    starName: system.star,
    bodies: system.bodies.map((body) => ({
      id: body.id,
      name: body.name,
      places: body.places || [],
      moons: (body.moons || []).map((moon) => ({ id: moon.id, name: moon.name })),
    })),
    activeBodyId: '',
    activeMoonId: '',
    activePlace: '',
    path: [system.name],
    hereLabel: '',
    locationKind: 'system',
    locations: (system.locations || []).map((location) => ({
      id: location.id,
      name: location.name,
      label: location.label || location.name,
      kind: location.kind,
      bodyId: location.bodyId || '',
      moonId: location.moonId || '',
      parent: location.parent || '',
      aliases: location.aliases || [],
      description: location.description || '',
    })),
    activeLocationId: '',
    activeLocationKind: '',
    locationSource: catalogSource || '',
    layout: SYSTEM_LAYOUT.systems[system.id] || null,
    playerHere: false,
    playerPoint: null,
  };
}

function systemCatalog() {
  return SYSTEMS.map((system) => systemOverview(system.id));
}

function pointForName(layout, value) {
  const needle = normalizeName(value);
  if (!layout || !needle) return null;

  const exact = namedLayoutPoint(layout, value);
  if (exact) return exact;

  const om = needle.match(/^(.*?)om\d+$/);
  if (om && om[1]) {
    const anchor = pointForName(layout, om[1]);
    if (anchor) return anchor;
  }

  if (needle.length >= 6) {
    const stations = layout.stations || [];
    let bestStation = null;
    let bestScore = 0;
    let ties = 0;
    for (const station of stations) {
      const hay = normalizeName(station.name);
      if (!hay) continue;
      let score = 0;
      if (hay.startsWith(needle) || needle.startsWith(hay)) score = 200 + Math.min(hay.length, needle.length);
      if (score > bestScore) {
        bestStation = station;
        bestScore = score;
        ties = 1;
      } else if (score && score === bestScore) {
        ties += 1;
      }
    }
    if (bestStation && ties === 1) return stationPoint(bestStation);

    const place = (layout.places || []).find((item) => {
      const hay = normalizeName(item.name);
      return hay.length >= 6 && (hay.startsWith(needle) || needle.startsWith(hay));
    });
    if (place) return placePoint(place);
  }

  return null;
}

module.exports = {
  SYSTEMS,
  normalizeName,
  resolveSystemMap,
  systemOverview,
  systemCatalog,
  pointForName,
  playerPointFor,
};
