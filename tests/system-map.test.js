'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { resolveSystemMap, systemOverview, systemCatalog } = require('../src/shared/system-map');
const { normalizeFrame } = require('../src/shared/frame');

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
    assert.ok(pyro.locations.length >= 400);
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
});
