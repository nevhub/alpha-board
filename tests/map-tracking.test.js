'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { resolveSystemMap, pointForName, systemOverview } = require('../src/shared/system-map');
const { normalizeFrame } = require('../src/shared/frame');
const { LocationHold } = require('../src/shared/location-hold');
const { QuantumTrack } = require('../src/shared/quantum-track');

function loc(id, displayName) {
  return { id, displayName };
}

describe('star map live position tracking', () => {
  it('keeps layout coordinates in metres on a star-centered x/y frame', () => {
    const map = resolveSystemMap([loc('STANTON', 'Stanton')]);
    const hurston = map.layout.bodies.find((body) => body.id === 'hurston');
    const crusader = map.layout.bodies.find((body) => body.id === 'crusader');
    assert.equal(hurston.y, 0);
    assert.ok(hurston.x > 1e10);
    assert.ok(crusader.x < 0);
    assert.ok(crusader.y < 0);
    assert.ok(Math.abs(Math.hypot(hurston.x, hurston.y) - hurston.orbitM) < 1);
    const seraphim = map.layout.stations.find((station) => station.name === 'Seraphim Station');
    assert.ok(Math.hypot(seraphim.x - crusader.x, seraphim.y - crusader.y) < crusader.radiusM * 2);
  });

  it('places the player on Lagrange points instead of the parent planet', () => {
    const arc = resolveSystemMap([
      loc('STANTON', 'Stanton'),
      loc('ARCL1', 'ARC L1'),
    ]);
    const point = arc.layout.lagrange.find((item) => item.name === 'ARC L1');
    const arccorp = arc.layout.bodies.find((body) => body.id === 'arccorp');
    assert.equal(arc.hereLabel, 'ARC L1');
    assert.equal(arc.playerPoint.kind, 'lagrange');
    assert.equal(arc.playerPoint.name, 'ARC L1');
    assert.equal(arc.playerPoint.x, point.x);
    assert.equal(arc.playerPoint.y, point.y);
    assert.ok(Math.hypot(arc.playerPoint.x - arccorp.x, arc.playerPoint.y - arccorp.y) > 1e9);

    const hyphen = resolveSystemMap([
      loc('STANTON', 'Stanton'),
      loc('ARCL1', 'ARC-L1'),
    ]);
    assert.equal(hyphen.playerPoint.kind, 'lagrange');
    assert.equal(hyphen.playerPoint.x, point.x);

    const cluster = resolveSystemMap([
      loc('STANTON', 'Stanton'),
      loc('ARCL1A', 'ARC L1-A'),
    ]);
    assert.equal(cluster.playerPoint.kind, 'lagrange');
    assert.equal(cluster.playerPoint.name, 'ARC L1');
    assert.equal(cluster.playerPoint.x, point.x);

    const pyro = resolveSystemMap([
      loc('PYRO', 'Pyro'),
      loc('PYR2L4', 'PYR2 L4'),
    ]);
    const pyr = pyro.layout.lagrange.find((item) => item.name === 'PYR2 L4');
    assert.equal(pyro.playerPoint.kind, 'lagrange');
    assert.equal(pyro.playerPoint.x, pyr.x);
    assert.equal(pyro.playerPoint.y, pyr.y);
  });

  it('places the player on jump points instead of the star', () => {
    const jump = resolveSystemMap([
      loc('STANTON', 'Stanton'),
      loc('JUMP', 'Stanton-Pyro Jump Point'),
    ]);
    const layoutJump = jump.layout.jumps.find((item) => item.name === 'Stanton - Pyro');
    assert.equal(jump.playerPoint.kind, 'jump');
    assert.equal(jump.playerPoint.x, layoutJump.x);
    assert.equal(jump.playerPoint.y, layoutJump.y);

    const wreck = resolveSystemMap([
      loc('STANTON', 'Stanton'),
      loc('WRECK', 'Stanton-Pyro Jump Point Wreck Site'),
    ]);
    assert.equal(wreck.playerPoint.kind, 'jump');
    assert.equal(wreck.playerPoint.x, layoutJump.x);
  });

  it('treats Pyro IV as a moon of Pyro V', () => {
    const map = resolveSystemMap([
      loc('PYRO', 'Pyro'),
      loc('PYROIV', 'Pyro IV'),
    ]);
    const moon = map.layout.bodies.find((body) => body.id === 'pyro4');
    assert.equal(map.activeBodyId, 'pyro5');
    assert.equal(map.activeMoonId, 'pyro4');
    assert.equal(map.locationKind, 'moon');
    assert.equal(map.playerPoint.kind, 'moon');
    assert.equal(map.playerPoint.moonId, 'pyro4');
    assert.equal(map.playerPoint.bodyId, 'pyro5');
    assert.equal(map.playerPoint.x, moon.x);
    assert.equal(map.playerPoint.y, moon.y);

    const beach = resolveSystemMap([
      loc('PYRO', 'Pyro'),
      loc('PYROIV', 'Pyro IV'),
      loc('BEACH', "Chawla's Beach"),
    ]);
    const station = beach.layout.stations.find((item) => item.name === "Chawla's Beach");
    assert.equal(beach.activeBodyId, 'pyro5');
    assert.equal(beach.activeMoonId, 'pyro4');
    assert.equal(beach.playerPoint.kind, 'outpost');
    assert.equal(beach.playerPoint.x, station.x);
    assert.equal(beach.playerPoint.y, station.y);
  });

  it('places a station clinic on its parent station', () => {
    const clinic = resolveSystemMap([
      loc('STANTON', 'Stanton'),
      loc('MICROTECH', 'microTech'),
      loc('CLINIC', 'Port Tressler Clinic'),
    ]);
    const station = clinic.layout.stations.find((item) => item.name === 'Port Tressler');
    assert.equal(clinic.playerPoint.name, 'Port Tressler');
    assert.equal(clinic.playerPoint.x, station.x);
    assert.equal(clinic.playerPoint.y, station.y);
  });

  it('does not invent a point for a named place with no layout coordinates', () => {
    const mining = resolveSystemMap([
      loc('STANTON', 'Stanton'),
      loc('MINE', 'Asteroid Mining Base'),
    ]);
    assert.equal(mining.hereLabel, 'Asteroid Mining Base');
    assert.equal(mining.playerPoint, null);

    const olisar = resolveSystemMap([
      loc('STANTON', 'Stanton'),
      loc('CRUSADER', 'Crusader'),
      loc('OLISAR', 'Port Olisar'),
    ]);
    const crusader = olisar.layout.bodies.find((body) => body.id === 'crusader');
    assert.equal(olisar.hereLabel, 'Port Olisar');
    assert.equal(olisar.playerPoint.kind, 'planet');
    assert.equal(olisar.playerPoint.x, crusader.x);
  });

  it('matches quantum destinations to Lagrange points, jumps, and exact stations', () => {
    const stanton = systemOverview('stanton');
    const lagrange = pointForName(stanton.layout, 'ARC L1');
    const station = stanton.layout.stations.find((item) => item.name === 'ARC-L1 Wide Forest Station');
    const jump = pointForName(stanton.layout, 'Stanton-Pyro Jump Point');
    assert.equal(lagrange.kind, 'lagrange');
    assert.equal(lagrange.name, 'ARC L1');
    assert.notEqual(lagrange.x, station.x);
    assert.equal(jump.kind, 'jump');
    assert.equal(jump.name, 'Stanton - Pyro');
    assert.equal(pointForName(stanton.layout, 'Stanton'), null);
    assert.equal(pointForName(stanton.layout, 'Area'), null);
    assert.equal(pointForName(stanton.layout, 'Area18').name, 'Area18');
  });

  it('updates the tracked point when telemetry names a new place', () => {
    const hold = new LocationHold();
    const first = hold.apply(normalizeFrame({
      actor: {
        state: {
          location: {
            hierarchy: [
              loc('STANTON', 'Stanton'),
              loc('CRUSADER', 'Crusader'),
              loc('SERAPHIM', 'Seraphim Station'),
            ],
          },
        },
      },
    }));
    const flying = hold.apply(normalizeFrame({
      actor: { state: { location: { hierarchy: [loc('STANTON', 'Stanton')] } } },
    }));
    const next = hold.apply(normalizeFrame({
      actor: {
        state: {
          location: {
            hierarchy: [
              loc('STANTON', 'Stanton'),
              loc('YELA', 'Yela'),
              loc('GRIMHEX', 'Grim HEX'),
            ],
          },
        },
      },
    }));
    assert.equal(first.location.map.playerPoint.name, 'Seraphim Station');
    assert.equal(flying.location.map.playerPoint.name, 'Seraphim Station');
    assert.equal(flying.location.heldFromFlight, true);
    assert.equal(next.location.map.playerPoint.name, 'Grim HEX');
    assert.equal(next.location.heldFromFlight, undefined);
    assert.notEqual(next.location.map.playerPoint.x, first.location.map.playerPoint.x);
  });

  it('tracks quantum travel from a Lagrange departure toward the destination', () => {
    const hold = new LocationHold();
    const track = new QuantumTrack();
    hold.apply(normalizeFrame({
      actor: {
        state: {
          location: {
            hierarchy: [loc('STANTON', 'Stanton'), loc('ARCL1', 'ARC L1')],
          },
        },
      },
    }));
    const start = track.apply(hold.apply(normalizeFrame({
      actor: { state: { location: { hierarchy: [loc('STANTON', 'Stanton')] } } },
      vehicle: {
        state: {
          name: 'Hornet',
          quantumTravel: {
            state: 'QUANTUM_TRAVEL_STATE_TRAVELING',
            destination: loc('AREA18', 'Area18'),
            etaSeconds: 8,
            remainingDistanceM: 40000000000,
          },
        },
      },
    })));
    const later = track.apply(hold.apply(normalizeFrame({
      actor: { state: { location: { hierarchy: [loc('STANTON', 'Stanton')] } } },
      vehicle: {
        state: {
          name: 'Hornet',
          quantumTravel: {
            state: 'QUANTUM_TRAVEL_STATE_TRAVELING',
            destination: loc('AREA18', 'Area18'),
            etaSeconds: 4,
            remainingDistanceM: 20000000000,
          },
        },
      },
    })));
    assert.equal(start.location.map.playerPoint.kind, 'lagrange');
    assert.equal(start.vehicle.quantumTravel.originPoint.name, 'ARC L1');
    assert.equal(start.vehicle.quantumTravel.destinationPoint.name, 'Area18');
    assert.ok(later.vehicle.quantumTravel.trackPoint.progress > start.vehicle.quantumTravel.trackPoint.progress);
  });
});
