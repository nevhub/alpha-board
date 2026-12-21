'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { resolveSystemMap, systemOverview, systemCatalog, pointForName } = require('../src/shared/system-map');
const { catalogSource, locationsFor } = require('../src/shared/system-locations');
const { normalizeFrame } = require('../src/shared/frame');
const { QuantumTrack } = require('../src/shared/quantum-track');
const { LocationHold } = require('../src/shared/location-hold');
const { FrameMerger } = require('../src/shared/frame-merge');

describe('system map location matching', () => {
  it('places Port Olisar in the Crusader area of Stanton', () => {
    const map = resolveSystemMap([
      { id: 'STANTON', displayName: 'Stanton' },
      { id: 'CRUSADER', displayName: 'Crusader' },
      { id: 'OLISAR', displayName: 'Port Olisar' },
    ]);
    assert.equal(map.systemId, 'stanton');
    assert.equal(map.activeBodyId, 'crusader');
    assert.equal(map.hereLabel, 'Port Olisar');
    assert.equal(map.activePlace, 'Port Olisar');
    assert.equal(map.locationKind, 'place');
  });

  it('highlights Yela as a Crusader moon', () => {
    const map = resolveSystemMap([
      { id: 'STANTON', displayName: 'Stanton' },
      { id: 'YELA', displayName: 'Yela' },
      { id: 'BELT', displayName: 'Yela asteroid belt' },
    ]);
    assert.equal(map.activeBodyId, 'crusader');
    assert.equal(map.activeMoonId, 'yela');
    assert.equal(map.locationKind, 'moon');
  });

  it('places Area18 on ArcCorp', () => {
    const map = resolveSystemMap([
      { id: 'STANTON', displayName: 'Stanton' },
      { id: 'ARCCORP', displayName: 'ArcCorp' },
      { id: 'AREA18', displayName: 'Area18' },
    ]);
    assert.equal(map.activeBodyId, 'arccorp');
    assert.equal(map.hereLabel, 'Area18');
  });

  it('builds a fallback map for an unknown system from the live hierarchy', () => {
    const map = resolveSystemMap([
      { id: 'CAStra', displayName: 'Castra' },
      { id: 'WORLD', displayName: 'Some Planet' },
    ]);
    assert.equal(map.known, false);
    assert.equal(map.systemName, 'Castra');
    assert.equal(map.hereLabel, 'Some Planet');
  });

  it('attaches the resolved map to normalized telemetry frames', () => {
    const snapshot = normalizeFrame({
      actor: {
        state: {
          location: {
            hierarchy: [
              { id: 'STANTON', displayName: 'Stanton' },
              { id: 'CRUSADER', displayName: 'Crusader' },
            ],
          },
        },
      },
    });
    assert.equal(snapshot.location.map.activeBodyId, 'crusader');
  });

  it('marks Crusader orbit as an in-system orbital position', () => {
    const map = resolveSystemMap([
      { id: 'STANTON', displayName: 'Stanton' },
      { id: 'CRUSADER', displayName: 'Crusader' },
      { id: 'ORBIT', displayName: 'Crusader orbit' },
    ]);
    assert.equal(map.activeBodyId, 'crusader');
    assert.equal(map.locationKind, 'orbit');
    assert.equal(map.hereLabel, 'Crusader orbit');
  });

  it('lists Stanton planets, stations, outposts, Lagrange points, and jump gates', () => {
    const map = resolveSystemMap([
      { id: 'STANTON', displayName: 'Stanton' },
      { id: 'CRUSADER', displayName: 'Crusader' },
      { id: 'SERAPHIM', displayName: 'Seraphim Station' },
    ]);
    const names = map.locations.map((location) => location.name);
    assert.ok(map.locations.length >= 800);
    for (const name of ['Hurston', 'Yela', 'Everus Harbor', 'ARC-L1 Wide Forest Station', 'Pyro Gateway', 'Seraphim Station', "Adair's Retreat", 'Grim HEX']) {
      assert.ok(names.includes(name), name);
    }
    assert.equal(map.activeLocationId, 'seraphim-station');
    assert.equal(map.activeBodyId, 'crusader');
    assert.equal(map.locationKind, 'place');
  });

  it('exposes location descriptions and catalog source for filter UI', () => {
    const map = resolveSystemMap([
      { id: 'STANTON', displayName: 'Stanton' },
      { id: 'CRUSADER', displayName: 'Crusader' },
    ]);
    assert.ok(catalogSource.includes('Star Citizen Wiki API locations'));
    assert.equal(map.locationSource, catalogSource);
    assert.ok(map.locations.every((location) => Object.prototype.hasOwnProperty.call(location, 'description')));
    const seraphim = map.locations.find((location) => location.id === 'seraphim-station');
    assert.ok(seraphim);
    assert.equal(seraphim.description, '');
    const overview = systemOverview('stanton');
    assert.equal(overview.locationSource, catalogSource);
    assert.equal(locationsFor('stanton')[0].description, '');
  });

  it('places Grim HEX on Yela and a surface outpost on its moon', () => {
    const grim = resolveSystemMap([
      { id: 'STANTON', displayName: 'Stanton' },
      { id: 'YELA', displayName: 'Yela' },
      { id: 'GRIMHEX', displayName: 'Grim HEX' },
    ]);
    assert.equal(grim.activeBodyId, 'crusader');
    assert.equal(grim.activeMoonId, 'yela');
    assert.equal(grim.activeLocationId, 'grim-hex');
    assert.equal(grim.locationKind, 'place');

    const outpost = resolveSystemMap([
      { id: 'STANTON', displayName: 'Stanton' },
      { id: 'EUTERPE', displayName: 'Euterpe' },
      { id: 'ADAIR', displayName: "Adair's Retreat" },
    ]);
    assert.equal(outpost.activeBodyId, 'microtech');
    assert.equal(outpost.activeMoonId, 'euterpe');
    assert.equal(outpost.hereLabel, "Adair's Retreat");
    assert.equal(outpost.locationKind, 'place');
  });

  it('lists Pyro and Nyx locations and keeps a Stanton gateway in Stanton', () => {
    const pyro = resolveSystemMap([
      { id: 'PYRO', displayName: 'Pyro' },
      { id: 'MONOX', displayName: 'Monox' },
      { id: 'CHECKMATE', displayName: 'Checkmate' },
    ]);
    assert.ok(pyro.locations.length >= 585);
    for (const name of ['Rustville', 'Arid Reach', 'RAB-BRAVO', 'Derelict Outpost #01', 'Rastar Location #25']) {
      assert.ok(pyro.locations.some((location) => location.name === name), name);
    }
    assert.equal(pyro.activeBodyId, 'monox');
    assert.equal(pyro.hereLabel, 'Checkmate');

    const nyx = resolveSystemMap([
      { id: 'NYX', displayName: 'Nyx' },
      { id: 'DELAMAR', displayName: 'Delamar' },
      { id: 'LEVSKI', displayName: 'Levski' },
    ]);
    assert.ok(nyx.locations.length >= 400);
    assert.equal(nyx.activeBodyId, 'delamar');
    assert.equal(nyx.activeLocationId, 'levski');

    const gateway = resolveSystemMap([
      { id: 'STANTON', displayName: 'Stanton' },
      { id: 'PYRO_GATE', displayName: 'Pyro Gateway' },
    ]);
    assert.equal(gateway.systemId, 'stanton');
    assert.equal(gateway.locationKind, 'place');
  });

  it('uses live orbital distances so Hurston sits inside microTech', () => {
    const map = resolveSystemMap([
      { id: 'STANTON', displayName: 'Stanton' },
      { id: 'CRUSADER', displayName: 'Crusader' },
    ]);
    const hurston = map.layout.bodies.find((body) => body.id === 'hurston');
    const microtech = map.layout.bodies.find((body) => body.id === 'microtech');
    assert.ok(hurston.orbitM < microtech.orbitM);
    assert.ok(map.layout.jumps.some((jump) => jump.name === 'Stanton - Pyro'));
    assert.ok(map.layout.jumps.some((jump) => jump.name === 'Stanton - Nyx'));
    assert.ok(map.layout.belts.some((belt) => belt.name === 'Aaron Halo'));
    const pyro = resolveSystemMap([{ id: 'PYRO', displayName: 'Pyro' }]);
    assert.ok(pyro.layout.jumps.some((jump) => jump.name === 'Pyro - Stanton'));
    const nyx = resolveSystemMap([{ id: 'NYX', displayName: 'Nyx' }]);
    assert.ok(nyx.layout.jumps.some((jump) => jump.name === 'Nyx - Stanton'));
  });

  it('builds a browsable overview for each system without placing the player there', () => {
    const live = resolveSystemMap([
      { id: 'STANTON', displayName: 'Stanton' },
      { id: 'CRUSADER', displayName: 'Crusader' },
    ]);
    assert.equal(live.playerHere, true);
    const catalog = systemCatalog();
    assert.deepEqual(catalog.map((item) => item.systemId), ['stanton', 'pyro', 'nyx']);
    const pyro = systemOverview('pyro');
    assert.equal(pyro.playerHere, false);
    assert.equal(pyro.systemName, 'Pyro');
    assert.equal(pyro.activeBodyId, '');
    assert.ok(pyro.bodies.some((body) => body.id === 'pyro5'));
    assert.ok(pyro.locations.length > 20);
    assert.ok(pyro.layout.bodies.length > 0);
  });

  it('plots every surveyed station at its live system position', () => {
    const stanton = resolveSystemMap([{ id: 'STANTON', displayName: 'Stanton' }]);
    const names = stanton.layout.stations.map((station) => station.name);
    for (const name of ['Baijini Point', 'Seraphim Station', 'Grim HEX', 'Port Tressler', 'HUR-L1 Green Glade Station', 'Comm Array ST2-55', 'Security Post Kareah', 'Wikelo Emporium Dasi Station']) {
      assert.ok(names.includes(name), name);
    }
    assert.equal(stanton.layout.stations.filter((station) => station.kind === 'comm').length, 16);
    const arccorp = stanton.layout.bodies.find((body) => body.id === 'arccorp');
    const baijini = stanton.layout.stations.find((station) => station.name === 'Baijini Point');
    const offset = Math.hypot(baijini.x - arccorp.x, baijini.y - arccorp.y);
    assert.ok(offset > 500000 && offset < 1500000);

    const pyro = systemOverview('pyro');
    const pyroNames = pyro.layout.stations.map((station) => station.name);
    for (const name of ['Checkmate', 'Orbituary', 'Patch City', 'Ruin Station', 'RAB-ALPHA', 'RAB-BRAVO', 'Cluster FSN-704', 'Rustville', 'Arid Reach', 'Ashland', 'Farro Data Center I']) {
      assert.ok(pyroNames.includes(name), name);
    }
    assert.equal(pyro.layout.stations.length, 127);
    const rustville = pointForName(pyro.layout, 'Rustville');
    const pyro1 = pyro.layout.bodies.find((body) => body.id === 'pyro1');
    assert.ok(Math.hypot(rustville.x - pyro1.x, rustville.y - pyro1.y) < 1000000);
    const checkmate = pointForName(pyro.layout, 'Checkmate');
    const lagrange = pyro.layout.lagrange.find((point) => point.name === 'PYR2 L4');
    assert.ok(Math.hypot(checkmate.x - lagrange.x, checkmate.y - lagrange.y) < 1000);

    const nyx = systemOverview('nyx');
    const nyxNames = nyx.layout.stations.map((station) => station.name);
    for (const name of ["People's Service Station Alpha", "People's Service Station Delta", 'QV Breaker Station BRK-204', 'Transit Point Glaciem Alpha', 'Terraformer #01']) {
      assert.ok(nyxNames.includes(name), name);
    }
    assert.equal(nyx.layout.stations.filter((station) => station.kind === 'terraformer').length, 62);
  });

  it('reads quantum travel destination, ETA, and remaining distance from telemetry', () => {
    const snapshot = normalizeFrame({
      actor: {
        state: {
          location: {
            hierarchy: [
              { id: 'STANTON', displayName: 'Stanton' },
              { id: 'YELA', displayName: 'Yela' },
            ],
          },
        },
      },
      vehicle: {
        state: {
          name: 'Hornet',
          quantumTravel: {
            state: 'QUANTUM_TRAVEL_STATE_TRAVELING',
            spoolRatio: 1,
            calibrationRatio: 1,
            destination: { id: 'AREA18', displayName: 'Area18' },
            etaSeconds: 42,
            remainingDistanceM: 12000000000,
          },
        },
      },
    });
    const travel = snapshot.vehicle.quantumTravel;
    assert.equal(travel.state, 'TRAVELING');
    assert.equal(travel.destinationName, 'Area18');
    assert.equal(travel.etaSeconds, 42);
    assert.equal(travel.remainingDistanceM, 12000000000);
    assert.equal(travel.destinationPoint.bodyId, 'arccorp');
    assert.equal(travel.destinationPoint.name, 'Area18');
  });

  it('leaves ETA and remaining distance unset unless telemetry reports them while traveling', () => {
    const aligning = normalizeFrame({
      vehicle: {
        state: {
          name: 'Hornet',
          quantumTravel: {
            state: 'QUANTUM_TRAVEL_STATE_ALIGNING',
            destination: { id: 'AREA18', displayName: 'Area18' },
            etaSeconds: 42,
            remainingDistanceM: 12000000000,
          },
        },
      },
    });
    assert.equal(aligning.vehicle.quantumTravel.state, 'ALIGNING');
    assert.equal(aligning.vehicle.quantumTravel.etaSeconds, null);
    assert.equal(aligning.vehicle.quantumTravel.remainingDistanceM, null);

    const travelingWithoutValues = normalizeFrame({
      vehicle: {
        state: {
          name: 'Hornet',
          quantumTravel: {
            state: 'QUANTUM_TRAVEL_STATE_TRAVELING',
            destination: { id: 'AREA18', displayName: 'Area18' },
          },
        },
      },
    });
    assert.equal(travelingWithoutValues.vehicle.quantumTravel.etaSeconds, null);
    assert.equal(travelingWithoutValues.vehicle.quantumTravel.remainingDistanceM, null);
  });

  it('puts the player marker on the named place instead of a nearby station', () => {
    const orbit = resolveSystemMap([
      { id: 'STANTON', displayName: 'Stanton' },
      { id: 'CRUSADER', displayName: 'Crusader' },
      { id: 'ORBIT', displayName: 'Crusader orbit' },
    ]);
    const crusader = orbit.layout.bodies.find((body) => body.id === 'crusader');
    assert.equal(orbit.playerPoint.kind, 'planet');
    assert.equal(orbit.playerPoint.x, crusader.x);
    assert.equal(orbit.playerPoint.y, crusader.y);

    const yela = resolveSystemMap([
      { id: 'STANTON', displayName: 'Stanton' },
      { id: 'YELA', displayName: 'Yela' },
      { id: 'BELT', displayName: 'Yela asteroid belt' },
    ]);
    const yelaBody = yela.layout.bodies.find((body) => body.id === 'yela');
    assert.equal(yela.playerPoint.kind, 'moon');
    assert.equal(yela.playerPoint.moonId, 'yela');
    assert.equal(yela.playerPoint.x, yelaBody.x);

    const seraphim = resolveSystemMap([
      { id: 'STANTON', displayName: 'Stanton' },
      { id: 'CRUSADER', displayName: 'Crusader' },
      { id: 'SERAPHIM', displayName: 'Seraphim Station' },
    ]);
    const station = seraphim.layout.stations.find((item) => item.name === 'Seraphim Station');
    assert.equal(seraphim.playerPoint.kind, 'station');
    assert.equal(seraphim.playerPoint.x, station.x);
    assert.equal(seraphim.playerPoint.y, station.y);

    const area = resolveSystemMap([
      { id: 'STANTON', displayName: 'Stanton' },
      { id: 'ARCCORP', displayName: 'ArcCorp' },
      { id: 'AREA18', displayName: 'Area18' },
    ]);
    const areaPlace = area.layout.places.find((place) => place.name === 'Area18');
    assert.equal(area.playerPoint.kind, 'city');
    assert.equal(area.playerPoint.name, 'Area18');
    assert.equal(area.playerPoint.x, areaPlace.x);
  });

  it('moves the tracked point from the departure moon toward the quantum destination', () => {
    const track = new QuantumTrack();
    const start = track.apply(normalizeFrame({
      actor: {
        state: {
          location: {
            hierarchy: [
              { id: 'STANTON', displayName: 'Stanton' },
              { id: 'YELA', displayName: 'Yela' },
              { id: 'BELT', displayName: 'Yela asteroid belt' },
            ],
          },
        },
      },
      vehicle: {
        state: {
          name: 'Hornet',
          quantumTravel: {
            state: 'QUANTUM_TRAVEL_STATE_TRAVELING',
            destination: { id: 'AREA18', displayName: 'Area18' },
            etaSeconds: 8,
            remainingDistanceM: 40000000000,
          },
        },
      },
    }));
    const later = track.apply(normalizeFrame({
      actor: {
        state: {
          location: {
            hierarchy: [
              { id: 'STANTON', displayName: 'Stanton' },
              { id: 'YELA', displayName: 'Yela' },
              { id: 'BELT', displayName: 'Yela asteroid belt' },
            ],
          },
        },
      },
      vehicle: {
        state: {
          name: 'Hornet',
          quantumTravel: {
            state: 'QUANTUM_TRAVEL_STATE_TRAVELING',
            destination: { id: 'AREA18', displayName: 'Area18' },
            etaSeconds: 4,
            remainingDistanceM: 20000000000,
          },
        },
      },
    }));
    const origin = start.location.map.playerPoint;
    const dest = start.vehicle.quantumTravel.destinationPoint;
    assert.equal(dest.name, 'Area18');
    assert.ok(later.vehicle.quantumTravel.trackPoint.progress > start.vehicle.quantumTravel.trackPoint.progress);
    const moved = Math.hypot(
      later.vehicle.quantumTravel.trackPoint.x - origin.x,
      later.vehicle.quantumTravel.trackPoint.y - origin.y,
    );
    const total = Math.hypot(dest.x - origin.x, dest.y - origin.y);
    assert.ok(moved > total * 0.3);
    assert.ok(moved < total * 0.8);
  });

  it('keeps tracking quantum travel after flight telemetry drops to the system name', () => {
    const hold = new LocationHold();
    const track = new QuantumTrack();
    const departure = hold.apply(normalizeFrame({
      actor: {
        state: {
          location: {
            hierarchy: [
              { id: 'STANTON', displayName: 'Stanton' },
              { id: 'YELA', displayName: 'Yela' },
              { id: 'BELT', displayName: 'Yela asteroid belt' },
            ],
          },
        },
      },
      vehicle: { state: { name: 'Hornet', quantumTravel: { state: 'QUANTUM_TRAVEL_STATE_IDLE' } } },
    }));
    assert.equal(departure.location.map.playerPoint.name, 'Yela');

    const start = track.apply(hold.apply(normalizeFrame({
      actor: { state: { location: { hierarchy: [{ id: 'STANTON', displayName: 'Stanton' }] } } },
      vehicle: {
        state: {
          name: 'Hornet',
          quantumTravel: {
            state: 'QUANTUM_TRAVEL_STATE_TRAVELING',
            destination: { id: 'AREA18', displayName: 'Area18' },
            etaSeconds: 8,
            remainingDistanceM: 40000000000,
          },
        },
      },
    })));
    const later = track.apply(hold.apply(normalizeFrame({
      actor: { state: { location: { hierarchy: [] } } },
      vehicle: {
        state: {
          name: 'Hornet',
          quantumTravel: {
            state: 'QUANTUM_TRAVEL_STATE_TRAVELING',
            destination: { id: 'AREA18', displayName: 'Area18' },
            etaSeconds: 4,
            remainingDistanceM: 20000000000,
          },
        },
      },
    })));

    assert.equal(start.location.map.hereLabel, 'Yela asteroid belt');
    assert.equal(start.location.map.playerPoint.name, 'Yela');
    assert.equal(start.vehicle.quantumTravel.destinationPoint.name, 'Area18');
    assert.ok(start.vehicle.quantumTravel.trackPoint);
    assert.ok(later.vehicle.quantumTravel.trackPoint.progress > start.vehicle.quantumTravel.trackPoint.progress);
    assert.equal(later.location.map.playerPoint.name, 'Yela');
  });

  it('does not replace a newly named place that has no plotted point', () => {
    const hold = new LocationHold();
    hold.apply(normalizeFrame({
      actor: {
        state: {
          location: {
            hierarchy: [
              { id: 'STANTON', displayName: 'Stanton' },
              { id: 'YELA', displayName: 'Yela' },
            ],
          },
        },
      },
    }));
    const named = hold.apply(normalizeFrame({
      actor: {
        state: {
          location: {
            hierarchy: [
              { id: 'STANTON', displayName: 'Stanton' },
              { id: 'CRUSADER', displayName: 'Crusader' },
              { id: 'UNKNOWNPAD', displayName: 'Unlisted Pad' },
            ],
          },
        },
      },
    }));
    assert.equal(named.location.map.hereLabel, 'Unlisted Pad');
    assert.equal(named.location.heldFromFlight, undefined);
  });
});
